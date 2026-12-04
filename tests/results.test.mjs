// 実績の便 1（2026-11-13）：実績の棚の試験。
//  入れると AI が仕分ける・今あるフォルダ以外は受け箱・自信が無ければ受け箱・載せてよい範囲は AI が決めない・
//  フォルダを開いて入れたらそのフォルダ・自分の X のポストは「自分の実績」・フォルダの足す／名前を変える／空のときだけ消す
// 走らせ方：node --test tests/results.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeStore } from "./fake-store.mjs";
import { makeResults, matchFolder, okDropboxUrl, toClaudeContent, CLAUDE_MODEL, firstJson } from "../src/results.js";

function setup(answer) {
  const s = fakeStore();
  const r2 = new Map();
  const IMAGES = { put: async (k, b) => { r2.set(k, new Uint8Array(b)); }, get: async (k) => (r2.has(k) ? { body: r2.get(k), arrayBuffer: async () => r2.get(k).buffer } : null) };
  const calls = [];
  const AI = { run: async (model, input) => { calls.push(input); return { response: typeof answer === "function" ? answer(input) : answer }; } };
  const res = makeResults({ db: s.db, logInbound: async () => {} });
  return { s, r2, res, env: { IMAGES, AI }, calls };
}
const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])]).stream();

test("画像を入れると AI が仕分け、今あるフォルダに入る。載せてよい範囲は AI が決めない", async () => {
  const { res, env, s, calls } = setup(JSON.stringify({ whose: "person", folder: "X のフォロワー", title: "3 か月で X フォロワー 1,000 人", who_name: "@abc", achieved_on: "2026-11-10", labels: ["X", "フォロワー"], quote: "迷わず書ける", confident: true, publish: "name" }));
  const r = await res.upload(env, { name: "shot.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r.ok, true);
  assert.equal(r.item.folder, "X のフォロワー");
  assert.equal(r.item.ai, "done");
  assert.equal(r.item.title, "3 か月で X フォロワー 1,000 人");
  assert.equal(s.t.b_results[0].publish, "unknown", "AI の答えの publish は使わない");
  assert.ok(calls[0].messages[1].content.some((c) => c.type === "image_url"), "画像を AI に見せている");
});

test("今あるフォルダに無い名前や、自信が無いときは受け箱", async () => {
  const a = setup(JSON.stringify({ whose: "person", folder: "存在しない", title: "x 人", confident: true }));
  const r1 = await a.res.upload(a.env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r1.item.folder, ""); assert.equal(r1.item.ai, "unsure");
  const b = setup(JSON.stringify({ whose: "person", folder: "収益化", title: "初収益", confident: false, note: "数字がかすれている" }));
  const r2 = await b.res.upload(b.env, { name: "b.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r2.item.folder, ""); assert.equal(r2.item.ai, "unsure"); assert.equal(r2.item.ai_note, "数字がかすれている");
});

test("フォルダを開いて入れたものは、AI が別を言ってもそのフォルダ", async () => {
  const { res, env } = setup(JSON.stringify({ whose: "person", folder: "収益化", title: "初収益", confident: true }));
  const r = await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png(), whose: "me", folder: "売上・成約" }, "a");
  assert.equal(r.item.whose, "me"); assert.equal(r.item.folder, "売上・成約");
});

test("入れられないもの：種類・大きさ・空", async () => {
  const { res, env } = setup("{}");
  assert.equal((await res.upload(env, { name: "a.exe", size: "7", type: "x", body: png() }, "a")).error, "bad_type");
  assert.equal((await res.upload(env, { name: "a.png", size: String(30 * 1024 * 1024), type: "image/png", body: png() }, "a")).error, "too_big");
  assert.equal((await res.upload(env, { name: "a.png", size: "0", type: "image/png", body: new Blob([]).stream() }, "a")).error, "empty");
});

test("リンク：自分の X のポストは自分の実績・同じ住所は 2 回入れない・https だけ", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ author_name: "シアニン", author_url: "https://x.com/antoshia2n", html: "<p>言語化ポストが 52 万インプ</p>" }));
  try {
    const { res, env, calls } = setup(JSON.stringify({ whose: "person", folder: "X のポスト・数字", title: "52 万インプ", confident: true }));
    const r = await res.addLink(env, { url: "https://x.com/antoshia2n/status/123456789" }, "a");
    assert.equal(r.ok, true); assert.equal(r.item.whose, "me");
    assert.match(calls[0].messages[1].content[0].text, /52 万インプ/, "ポストの本文を AI に渡している");
    assert.equal((await res.addLink(env, { url: "https://x.com/antoshia2n/status/123456789" }, "a")).error, "already");
    assert.equal((await res.addLink(env, { url: "http://x.com/a" }, "a")).error, "bad_url");
  } finally { globalThis.fetch = realFetch; }
});

test("受け箱から人がフォルダを選ぶと AI の印は「仕分け済み」になる・載せてよい範囲は人が選ぶ", async () => {
  const { res, env } = setup(JSON.stringify({ title: "x", confident: false }));
  const r = await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  const s1 = await res.save(env, { id: r.item.id, folder: "収益化", publish: "anon" }, "a");
  assert.equal(s1.item.folder, "収益化"); assert.equal(s1.item.ai, "done"); assert.equal(s1.item.publish, "anon");
  assert.equal((await res.save(env, { id: r.item.id, publish: "yes" }, "a")).error, "bad_publish");
});

test("フォルダ：足す・名前を変えると中身も移る・中身があると消せない", async () => {
  const { res, env } = setup(JSON.stringify({ whose: "person", folder: "収益化", title: "初収益", confident: true }));
  assert.equal((await res.folderEdit(env, { action: "add", whose: "person", name: "収益化" }, "a")).error, "already");
  assert.equal((await res.folderEdit(env, { action: "add", whose: "person", name: "メンシプ" }, "a")).ok, true);
  const r = await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r.item.folder, "収益化");
  assert.equal((await res.folderEdit(env, { action: "remove", whose: "person", name: "収益化" }, "a")).error, "not_empty");
  assert.equal((await res.folderEdit(env, { action: "rename", whose: "person", name: "収益化", to: "マネタイズ" }, "a")).ok, true);
  const l = await res.list(env, { whose: "person", folder: "マネタイズ" });
  assert.equal(l.count, 1);
  assert.ok(l.folders.person.some((f) => f.name === "メンシプ"));
  assert.ok(!l.folders.person.some((f) => f.name === "収益化"));
});

test("ドライブの受け箱：取り込んで AI が仕分け、取り込んだ番号だけ知らせる・許可が無ければ止まる", async () => {
  const { res, env, s } = setup(JSON.stringify({ whose: "me", folder: "売上・成約", title: "35 回で 805,440 円の売上", confident: true }));
  const told = [];
  env.ZOOM = {
    results_inbox_take: async () => ({ ok: true, files: [{ file_id: "abcdefghijk1", name: "uriage.png", mime: "image/png", size: 7, data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]).buffer }, { file_id: "abcdefghijk2", name: "memo.txt", mime: "text/plain", size: 3, data: new Uint8Array([1, 2, 3]).buffer }], skipped: [] }),
    results_inbox_done: async (ids) => { told.push(...ids); return { ok: true }; },
  };
  const r = await res.drainDrive(env);
  assert.equal(r.taken, 2, "種類の合わないファイルも、2 回目に回さないよう取り込んだ扱い");
  assert.deepEqual(told, ["abcdefghijk1", "abcdefghijk2"]);
  assert.equal(s.t.b_results.length, 1);
  assert.equal(s.t.b_results[0].source, "drive");
  assert.equal(s.t.b_results[0].folder, "売上・成約");
  env.ZOOM.results_inbox_take = async () => ({ ok: false, error: "need_permit" });
  assert.equal((await res.drainDrive(env)).error, "need_permit");
});

test("AI の返したフォルダの名前の揺れ（中黒・全角半角・一部だけ）を、今あるフォルダに当てる", () => {
  const L = ["X のポスト・数字", "売上・成約"];
  assert.equal(matchFolder("売上･成約", L), "売上・成約");
  assert.equal(matchFolder("売上 成約", L), "売上・成約");
  assert.equal(matchFolder("売上", L), "売上・成約");
  assert.equal(matchFolder("Xのポスト", L), "X のポスト・数字");
  assert.equal(matchFolder("収益化", L), "");
  assert.equal(matchFolder("", L), "");
});

test("確かめ済みの実績は、AI がもう一度仕分けても成果を書き換えない・人が保存すると確かめ済み・実績でないものは受け箱", async () => {
  let ans = { whose: "me", folder: "売上・成約", title: "35 回で 805,440 円", confident: true };
  const { res, env } = setup(() => JSON.stringify(ans));
  const r = await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r.item.checked, false);
  const s1 = await res.save(env, { id: r.item.id, title: "35 回で 700,920 円" }, "a");
  assert.equal(s1.item.checked, true);
  ans = { whose: "me", folder: "X のポスト・数字", title: "35 回で 805,400 円", labels: ["売上"], confident: true };
  const s2 = await res.resort(env, r.item.id, "a");
  assert.equal(s2.item.title, "35 回で 700,920 円");
  assert.equal(s2.item.folder, "X のポスト・数字");
  ans = { is_result: false, whose: "me", folder: "売上・成約", title: "価格表", confident: true };
  const r3 = await res.upload(env, { name: "b.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r3.item.folder, ""); assert.match(r3.item.ai_note, /実績ではなさそう/);
});

// 実績の便 3（2026-11-13）：AI の道具は探す・開く・リンクで入れる。マーケくんのパネルからはリンクとスクショを入れる
test("探す：checked_only で人が確かめた行だけ・既定は 30 件まで。開く：AI が読んだ文も返す", async () => {
  const { res, env, s } = setup("{}");
  s.t.b_results = Array.from({ length: 35 }, (_, i) => ({ id: `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`, whose: "person", folder: "収益化", title: `初収益 ${i}`, publish: "unknown", ai: "done", labels: [], archived: false, checked: i < 2, created_at: `2026-11-13T09:${String(i).padStart(2, "0")}:00Z`, ai_text: i === 0 ? "読んだ文" : "" }));
  const all = await res.find(env, {});
  assert.equal(all.count, 35); assert.equal(all.items.length, 30);
  const ok = await res.find(env, { checked_only: true });
  assert.equal(ok.count, 2);
  const one = await res.one(env, s.t.b_results[0].id);
  assert.equal(one.item.ai_text, "読んだ文");
  assert.equal((await res.one(env, "nope")).ok, false);
});

test("画像だけのポスト（文が住所だけ）は AI に回さず、スクショも入れるよう受け箱で知らせる", async () => {
  const { res, env, calls } = setup(JSON.stringify({ is_result: false }));
  globalThis.fetch = async () => new Response(JSON.stringify({ author_name: "シアニン", author_url: "https://x.com/antoshia2n", html: '<p><a href="https://t.co/abc">https://t.co/abc</a></p>&mdash; シアニン (@antoshia2n) September 9, 2026' }), { status: 200 });
  const r = await res.addLink(env, { url: "https://x.com/antoshia2n/status/2097619575886254393", source: "panel" }, "a");
  assert.equal(r.item.ai, "unsure"); assert.match(r.item.ai_note, /スクショ/); assert.equal(r.item.whose, "me");
  assert.equal(calls.length, 0, "AI には回していない");
});

// 2026-12-01（スライド制作 便②）：Dropbox のスクショを AI（MCP）から画像で入れる
test("Dropbox の画像：1 回きりの住所だけ読み、同じ AI が仕分ける・同じ中身は 2 回入れない・入れた口は mcp", async () => {
  const { res, env, s, calls } = setup(JSON.stringify({ whose: "me", folder: "売上・成約", title: "note 売上 27,540 円", confident: true }));
  const seen = [];
  const fetcher = async (u) => { seen.push(u); return new Response(new Uint8Array([137, 80, 78, 71, 9, 9, 9])); };
  const url = "https://uc9f.dl.dropboxusercontent.com/cd/0/get/abc/file";
  const r = await res.addImage(env, { url, name: "スクリーンショット 2026-12-01 9.56.50.png" }, "ai", fetcher);
  assert.equal(r.ok, true);
  assert.equal(r.item.folder, "売上・成約"); assert.equal(r.item.whose, "me"); assert.equal(r.item.ai, "done");
  assert.equal(s.t.b_results[0].source, "mcp");
  assert.match(s.t.b_results[0].r2_key, /^results\/dbx-[0-9a-f]{24}\.png$/);
  assert.equal(s.t.b_results[0].publish, "unknown", "載せてよい範囲は AI が決めない");
  assert.ok(calls[0].messages[1].content.some((c) => c.type === "image_url"), "画像を AI に見せている");
  const again = await res.addImage(env, { url, name: "別の名前.png" }, "ai", fetcher);
  assert.equal(again.error, "already"); assert.equal(again.id, s.t.b_results[0].id);
  assert.equal(s.t.b_results.length, 1);
});

test("Dropbox の画像：よその住所は読みに行かない・種類が違えば読まない・読めなければ止まる", async () => {
  const { res, env, s } = setup("{}");
  let called = 0;
  const fetcher = async () => { called++; return new Response("", { status: 410 }); };
  assert.equal((await res.addImage(env, { url: "https://evil.com/x.png", name: "a.png" }, "ai", fetcher)).error, "bad_url");
  assert.equal((await res.addImage(env, { url: "https://dl.dropboxusercontent.com.evil.com/x", name: "a.png" }, "ai", fetcher)).error, "bad_url");
  assert.equal((await res.addImage(env, { url: "https://uc1.dl.dropboxusercontent.com/x", name: "a.exe" }, "ai", fetcher)).error, "bad_type");
  assert.equal(called, 0, "ここまでは読みに行っていない");
  const r = await res.addImage(env, { url: "https://uc1.dl.dropboxusercontent.com/x", name: "a.png" }, "ai", fetcher);
  assert.equal(r.error, "fetch_failed"); assert.equal(r.status, 410);
  assert.equal((s.t.b_results || []).length, 0);
  assert.equal(okDropboxUrl("http://uc1.dl.dropboxusercontent.com/x"), false);
  assert.equal(okDropboxUrl("https://dl.dropboxusercontent.com/x"), true);
});

// 2026-12-01（Naoki OK 19:00）：鍵 ANTHROPIC_API_KEY があれば仕分けは Claude Haiku。受け箱を AI から仕分け直せる
function setupClaude(answer) {
  const s = fakeStore();
  const r2 = new Map();
  const IMAGES = { put: async (k, b) => { r2.set(k, new Uint8Array(b)); }, get: async (k) => (r2.has(k) ? { body: r2.get(k), arrayBuffer: async () => r2.get(k).buffer } : null) };
  const sent = [];
  const fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body), headers: init.headers }); return new Response(JSON.stringify({ content: [{ type: "text", text: typeof answer === "function" ? answer(sent.length) : answer }] })); };
  const llama = { run: async () => { throw new Error("Workers AI は呼ばない"); } };
  const res = makeResults({ db: s.db, logInbound: async () => {}, fetch });
  return { s, res, env: { IMAGES, AI: llama, ANTHROPIC_API_KEY: "k" }, sent };
}

test("鍵があれば Claude Haiku で仕分ける（画像を base64 で先に渡す・Workers AI は呼ばない）", async () => {
  const { res, env, sent } = setupClaude(JSON.stringify({ is_result: true, whose: "me", folder: "売上・成約", title: "note 売上 27,540 円", confident: true }));
  const r = await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r.item.folder, "売上・成約"); assert.equal(r.item.ai, "done");
  assert.equal(sent[0].url, "https://api.anthropic.com/v1/messages");
  assert.equal(sent[0].body.model, CLAUDE_MODEL);
  assert.equal(sent[0].headers["x-api-key"], "k");
  const c = sent[0].body.messages[0].content;
  assert.equal(c[0].type, "image"); assert.equal(c[0].source.type, "base64"); assert.equal(c[0].source.media_type, "image/png");
  assert.equal(c[1].type, "text");
  assert.match(sent[0].body.system, /実績の棚の仕分け係/);
});

test("Claude が失敗したら AI が読めなかった（受け箱）・鍵が無ければ今までどおり Workers AI", async () => {
  const s = fakeStore();
  const res = makeResults({ db: s.db, logInbound: async () => {}, fetch: async () => new Response("no", { status: 400 }) });
  const IMAGES = { put: async () => {}, get: async () => null };
  const r = await res.upload({ IMAGES, ANTHROPIC_API_KEY: "k" }, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r.item.ai, "failed"); assert.equal(r.item.folder, "");
  const { res: res2, env, calls } = setup(JSON.stringify({ whose: "person", folder: "収益化", title: "初収益", confident: true }));
  await res2.upload(env, { name: "b.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(calls.length, 1, "鍵が無いので Workers AI を呼んだ");
  assert.deepEqual(toClaudeContent([{ type: "text", text: "t" }, { type: "image_url", image_url: { url: "data:image/png;base64,QUJD" } }]).map((x) => x.type), ["image", "text"]);
});

test("受け箱の仕分け直し：5 件まで・フォルダが決まった数を返す・フォルダのある行には触らない", async () => {
  let n = 0;
  const { res, env, s } = setupClaude(() => (++n <= 2 ? JSON.stringify({ is_result: false }) : JSON.stringify({ is_result: true, whose: "person", folder: "収益化", title: "初案件", confident: true })));
  await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  await res.upload(env, { name: "b.png", size: "7", type: "image/png", body: png() }, "a");
  await res.upload(env, { name: "c.png", size: "7", type: "image/png", body: png(), whose: "me", folder: "売上・成約" }, "a");
  assert.equal(s.t.b_results.filter((r) => !r.folder).length, 2, "2 件が受け箱");
  const r = await res.resortInbox(env, { limit: 50 }, "ai");
  assert.equal(r.ok, true); assert.equal(r.tried, 2, "受け箱は 2 件"); assert.equal(r.sorted, 2);
  assert.ok(r.items.every((x) => x.folder === "収益化"));
  assert.equal(s.t.b_results.find((x) => x.title === "c" || x.folder === "売上・成約").folder, "売上・成約");
});

test("受け箱の仕分け直しは、呼ぶたびに次の行へ回る（実績でない行が先頭に居座らない）", async () => {
  const { res, env, s } = setupClaude(JSON.stringify({ is_result: false }));
  for (const nm of ["a.png", "b.png", "c.png"]) { await res.upload(env, { name: nm, size: "7", type: "image/png", body: png() }, "a"); await new Promise((r) => setTimeout(r, 3)); }
  const first = await res.resortInbox(env, { limit: 2 }, "ai");
  await new Promise((r) => setTimeout(r, 3));
  const second = await res.resortInbox(env, { limit: 2 }, "ai");
  const seen = new Set([...first.items, ...second.items].map((x) => x.id));
  assert.equal(seen.size, 3, "2 回で 3 件とも回った");
  assert.equal((await res.resortInbox(env, {}, "ai")).tried, 3, "既定は 3 件");
});

test("仕分けの指示：実績に当たるもの・whose の決め方を AI に渡す・ファイル名を手がかりに渡す・ids で受け箱でない行も直せる", async () => {
  const { res, env, s, sent } = setupClaude(JSON.stringify({ is_result: true, whose: "me", folder: "売上・成約", title: "売上 1 万円", confident: true }));
  const r = await res.upload(env, { name: "ミレさん初X経由案件報告.png", size: "7", type: "image/png", body: png(), whose: "person", folder: "収益化" }, "a");
  assert.match(sent[0].body.system, /実績に当たるもの：/);
  assert.match(sent[0].body.system, /whose の決め方：/);
  assert.match(sent[0].body.messages[0].content.find((c) => c.type === "text").text, /ファイル名（または前の題）：ミレさん初X経由案件報告/);
  assert.equal(r.item.folder, "収益化", "フォルダを開いて入れたものはそのまま");
  const x = await res.resortInbox(env, { ids: [r.item.id, "だめな id"] }, "ai");
  assert.equal(x.tried, 1, "正しい id だけ");
  assert.equal(s.t.b_results[0].folder, "売上・成約", "受け箱でなくても仕分け直した");
});

// 2026-12-04：AI（MCP）から棚の行を直す（誰・フォルダ・しまう）
test("fix：誰とフォルダを直す・無いフォルダは断る・誰だけ変えると受け箱・しまう・成果と確かめ済みは触らない", async () => {
  const { res, env, s } = setup(JSON.stringify({ whose: "person", folder: "X のフォロワー", title: "インプ 154 万", confident: true }));
  const r = await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  const id = r.item.id;
  assert.equal(r.item.whose, "person"); assert.equal(r.item.folder, "X のフォロワー");
  // 誰だけ変える → 前のフォルダは合わないので受け箱
  const a = await res.fix(env, { id, whose: "me" }, "ai");
  assert.equal(a.ok, true); assert.equal(a.item.whose, "me"); assert.equal(a.item.folder, "");
  // 無いフォルダ
  const b = await res.fix(env, { id, folder: "存在しない" }, "ai");
  assert.equal(b.error, "bad_folder"); assert.ok(Array.isArray(b.folders) && b.folders.includes("X のポスト・数字"));
  // 本人のフォルダへ
  const c = await res.fix(env, { id, folder: "X のポスト・数字" }, "ai");
  assert.equal(c.ok, true); assert.equal(c.item.folder, "X のポスト・数字");
  assert.equal(c.item.title, "インプ 154 万", "成果の文は変えない");
  assert.equal(c.item.checked, false, "確かめ済みの印は付けない");
  // しまう
  const d = await res.fix(env, { id, archived: true }, "ai");
  assert.equal(d.ok, true); assert.equal(s.t.b_results[0].archived, true);
  // 何も無い・形の悪い id
  assert.equal((await res.fix(env, { id }, "ai")).error, "nothing");
  assert.equal((await res.fix(env, { id: "x" }, "ai")).error, "bad_id");
});

// 2026-12-04：AI の返事のあとに説明や 2 つ目の {} が続いても、最初の JSON だけ読む。前置きと声の扱いを AI に渡す
test("firstJson：最初の JSON の塊だけを読む・文字列の中の } は数えない", () => {
  assert.deepEqual(firstJson('はい。{"a":1,"b":"x}y"}\n補足 {"c":2}'), { a: 1, b: "x}y" });
  assert.deepEqual(firstJson('```json\n{"t":"a\\"b"}\n```'), { t: 'a"b' });
  assert.equal(firstJson("JSON なし"), null);
});
test("仕分けの指示：シアニンの棚だと前置きし、生徒の声は数字が無くても実績・題はファイル名のままにしない", async () => {
  const { res, env, sent } = setupClaude(JSON.stringify({ is_result: true, whose: "person", folder: "X のフォロワー", title: "声", confident: true }));
  await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  assert.match(sent[0].body.system, /シアニン（X 運用と言語化のコンサルタント・発信者）/);
  assert.match(sent[0].body.system, /数字が無くても実績/);
  assert.match(sent[0].body.system, /ファイル名をそのまま返さない/);
});
test("AI の返事のあとに説明が続いても読める", async () => {
  const { res, env } = setupClaude('{"is_result":true,"whose":"me","folder":"売上・成約","title":"売上 3 万円","confident":true}\n\n補足：{念のため}');
  const r = await res.upload(env, { name: "a.png", size: "7", type: "image/png", body: png() }, "a");
  assert.equal(r.item.folder, "売上・成約"); assert.equal(r.item.title, "売上 3 万円");
});
