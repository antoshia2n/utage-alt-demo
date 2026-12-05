// 調整くん（2026-12-03）：調整さん風の日程調整の試験。
//  作る・候補の id を残す・日付の読み取り・カレンダー・○ の多い日の印・答える／同じ端末で直す・締め切りと決定で閉じる・
//  いたずらの回答を隠す・上限・公式サイトの住所（/c/<token>・/api/p/chousei/<token>）・管理の画面の器
// 走らせ方：node --test tests/chousei.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeStore } from "./fake-store.mjs";
import { makeChousei, splitOptions, parseSlot, calendarOf, tally, parseDeadline, jstLabel, statusOf, noticeText, chouseiPageHtml, MAX_ANSWERS } from "../src/chousei.js";

function setup() {
  const s = fakeStore();
  const logs = [];
  const c = makeChousei({ db: s.db, logInbound: async (env, ch, req) => { logs.push([ch, req]); } });
  return { s, c, env: {}, logs };
}
const tokenOf = (s, id) => s.table("b_chousei").find((r) => r.id === id).token;
const all = (opts, v) => Object.fromEntries(opts.map((o) => [o.id, v]));

test("候補の文：1 行 1 候補・空行と重なりを外す・同じ文の候補は id を引き継ぐ", () => {
  const a = splitOptions("12/10(水) 19:00\n\n12/11(木) 10:00\n12/10(水) 19:00\n  ");
  assert.equal(a.length, 2);
  const b = splitOptions("12/11(木) 10:00\n12/12(金) 10:00", a);
  assert.equal(b[0].id, a[1].id, "残った候補は同じ id");
  assert.ok(!a.some((o) => o.id === b[1].id), "新しい候補は新しい id");
});

test("日付の読み取り：月日・時刻・終わりの時刻・年またぎ・読めない文", () => {
  const base = "2026-12-03T05:00:00Z";
  assert.deepEqual(parseSlot("12/10(水) 19:00〜21:00", base), { date: "2026-12-10", start: "19:00", end: "21:00" });
  assert.deepEqual(parseSlot("１２月１０日 １９時半", base), { date: "2026-12-10", start: "19:30", end: null });
  assert.deepEqual(parseSlot("1/8(木) 10:00", base), { date: "2027-01-08", start: "10:00", end: null }, "年が無く過去なら来年");
  assert.deepEqual(parseSlot("2026/12/24", base), { date: "2026-12-24", start: null, end: null });
  assert.equal(parseSlot("来週のどこか", base), null);
  assert.equal(parseSlot("2/30", base), null);
});

test("カレンダー：時刻あり（日本時間 → UTC）・終わりが無いときは所要時間・時刻なしは終日・.ics の中身", () => {
  const c1 = calendarOf({ id: "x", title: "打ち合わせ", label: "12/10(水) 19:00〜21:00", note: "Zoom", base: "2026-12-03T00:00:00Z", url: "https://lp.shia2n.jp/c/abc" });
  assert.match(c1.google, /dates=20261210T100000Z%2F20261210T120000Z/);
  assert.match(c1.ics, /DTSTART:20261210T100000Z\r\n/);
  assert.match(c1.ics, /SUMMARY:打ち合わせ\r\n/);
  const c2 = calendarOf({ id: "x", title: "t", label: "12/10 19:00", minutes: 30, base: "2026-12-03T00:00:00Z" });
  assert.match(c2.ics, /DTEND:20261210T103000Z/);
  const c3 = calendarOf({ id: "x", title: "t", label: "12/10(水)", base: "2026-12-03T00:00:00Z" });
  assert.equal(c3.all_day, true);
  assert.match(c3.ics, /DTSTART;VALUE=DATE:20261210/);
  assert.equal(calendarOf({ id: "x", title: "t", label: "未定" }), null);
});

test("数え：○ がいちばん多い日に印（並んだら △ の多いほう）・隠した回答は数えない・○ が 0 なら印なし", () => {
  const o = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const ans = [{ marks: { a: "o", b: "o", c: "x" } }, { marks: { a: "t", b: "o", c: "x" } }, { marks: { a: "o", b: "x", c: "o" } }, { hidden: true, marks: { a: "x", b: "x", c: "o" } }];
  const r = tally(o, ans);
  assert.deepEqual(r.counts.a, { o: 2, t: 1, x: 0 });
  assert.deepEqual(r.counts.c, { o: 1, t: 0, x: 2 });
  assert.deepEqual(r.best, ["a"]);
  assert.deepEqual(tally(o, [{ marks: { a: "x", b: "x", c: "t" } }]).best, []);
});

test("締め切りの入力：日本時間の datetime-local・空・形が違う", () => {
  assert.equal(parseDeadline("2026-12-08T23:59"), "2026-12-08T14:59:00.000Z");
  assert.equal(parseDeadline(""), null);
  assert.equal(parseDeadline("あした"), undefined);
  assert.equal(jstLabel("2026-12-08T14:59:00.000Z"), "12/8(火) 23:59");
});

test("作る：題名と候補は必須・回答の住所は 32 桁・主催者の住所は /admin#chousei/<番号>・記録が残る", async () => {
  const { s, c, env, logs } = setup();
  assert.equal((await c.create(env, { options_text: "12/10" }, "n")).error, "need_title");
  assert.equal((await c.create(env, { title: "x", options_text: "\n" }, "n")).error, "need_options");
  assert.equal((await c.create(env, { title: "x", options_text: "12/10", deadline: "x" }, "n")).error, "bad_deadline");
  assert.equal((await c.create(env, { title: "x", options_text: Array.from({ length: 31 }, (_, i) => `1/${i + 1}`).join("\n") }, "n")).error, "too_many_options");
  const r = await c.create(env, { title: "12 月の打ち合わせ", options_text: "12/10(水) 19:00\n12/11(木) 10:00", deadline: "2099-12-08T23:59" }, "n@example.com");
  assert.equal(r.ok, true);
  assert.match(r.url, /^https:[/][/]lp[.]shia2n[.]jp[/]c[/][0-9a-f]{32}$/);
  assert.equal(r.admin_url, `https://lab.shia2n.jp/admin#chousei/${r.id}`);
  assert.equal(s.table("b_chousei")[0].created_by, "n@example.com");
  assert.deepEqual(logs.at(-1)[1].kind, "create");
});

test("答える → 同じ端末の鍵で直す・鍵が違えば直せない・鍵はそのまま保存しない", async () => {
  const { s, c, env, logs } = setup();
  const { id } = await c.create(env, { title: "t", options_text: "12/10\n12/11" }, "n");
  const tk = tokenOf(s, id);
  const v = await c.publicView(env, tk);
  assert.equal(v.ok, true); assert.equal(v.status, "open");
  assert.equal((await c.answer(env, tk, { name: "", marks: all(v.options, "o") })).error, "need_name");
  const miss = await c.answer(env, tk, { name: "佐藤", marks: { [v.options[0].id]: "o" } });
  assert.equal(miss.error, "need_marks"); assert.equal(miss.option_id, v.options[1].id);
  const r = await c.answer(env, tk, { name: "佐藤", comment: "夜なら", marks: all(v.options, "o") });
  assert.equal(r.ok, true); assert.match(r.edit_key, /^[0-9a-f]{32}$/);
  const row = s.table("b_chousei_answers")[0];
  assert.notEqual(row.edit_hash, r.edit_key); assert.match(row.edit_hash, /^[0-9a-f]{64}$/);
  assert.equal((await c.answer(env, tk, { name: "他人", marks: all(v.options, "x"), answer_id: r.answer_id, edit_key: "0".repeat(32) })).error, "bad_key");
  const e = await c.answer(env, tk, { name: "佐藤 花子", marks: all(v.options, "t"), answer_id: r.answer_id, edit_key: r.edit_key });
  assert.equal(e.ok, true); assert.equal(e.edit_key, undefined);
  const v2 = await c.publicView(env, tk);
  assert.equal(v2.answers.length, 1); assert.equal(v2.answers[0].name, "佐藤 花子");
  assert.equal(v2.counts[v.options[0].id].t, 1);
  assert.equal(JSON.stringify(v2).includes("edit_hash"), false, "外へ鍵の形を返さない");
  assert.deepEqual(logs.filter((l) => l[0] === "chousei").map((l) => l[1].kind), ["create", "answer", "edit"]);
});

test("締め切りを過ぎた・決めた・しまったら答えられない。決めると同じ住所が決定の表示（カレンダーつき）になる", async () => {
  const { s, c, env } = setup();
  const { id } = await c.create(env, { title: "t", options_text: "12/10(水) 19:00〜20:00\n12/11(木) 10:00", note: "Zoom：https://zoom.us/j/1" }, "n");
  const tk = tokenOf(s, id);
  const v = await c.publicView(env, tk);
  assert.equal((await c.decide(env, { id, option_id: "nope" }, "n")).error, "bad_option");
  const d = await c.decide(env, { id, option_id: v.options[0].id }, "n");
  assert.equal(d.decided, "12/10(水) 19:00〜20:00");
  const v2 = await c.publicView(env, tk);
  assert.equal(v2.status, "decided");
  assert.equal(v2.decided.label, "12/10(水) 19:00〜20:00");
  assert.match(v2.decided.google, /^https:[/][/]calendar[.]google[.]com[/]/);
  assert.match(await c.ics(env, tk), /BEGIN:VEVENT/);
  assert.equal((await c.answer(env, tk, { name: "a", marks: all(v.options, "o") })).error, "closed");
  const g = await c.get(env, id);
  assert.match(g.notice, /日程が決まりました/); assert.match(g.notice, /Zoom/); assert.match(g.notice, /\/c\//);
  // 候補を直しても、決めた候補は消せない
  assert.equal((await c.save(env, { id, options_text: "12/11(木) 10:00" }, "n")).error, "decided_option_removed");
  // 取り消すと受付に戻る
  await c.decide(env, { id, option_id: null }, "n");
  assert.equal((await c.publicView(env, tk)).status, "open");
  // 締め切りを過ぎた
  await c.save(env, { id, deadline: "2020-01-01T00:00" }, "n");
  assert.equal((await c.publicView(env, tk)).status, "closed");
  assert.equal((await c.answer(env, tk, { name: "a", marks: all(v.options, "o") })).error, "closed");
  // しまうと住所は開けない
  await c.archive(env, { id }, "n");
  assert.equal((await c.publicView(env, tk)).error, "not_found");
  assert.equal(statusOf({ archived: true }), "archived");
});

test("候補を直しても、残った候補の ○△× は崩れない", async () => {
  const { s, c, env } = setup();
  const { id } = await c.create(env, { title: "t", options_text: "A\nB" }, "n");
  const tk = tokenOf(s, id);
  const v = await c.publicView(env, tk);
  await c.answer(env, tk, { name: "x", marks: { [v.options[0].id]: "x", [v.options[1].id]: "o" } });
  await c.save(env, { id, options_text: "B\nC" }, "n");
  const v2 = await c.publicView(env, tk);
  assert.equal(v2.options[0].id, v.options[1].id);
  assert.equal(v2.counts[v2.options[0].id].o, 1, "B の ○ はそのまま");
  assert.deepEqual(v2.counts[v2.options[1].id], { o: 0, t: 0, x: 0 }, "C はまだ誰も答えていない");
});

test("いたずらの回答を隠す（数えない・答える画面に出さない）・戻せる。管理の詳細には印つきで残る", async () => {
  const { s, c, env } = setup();
  const { id } = await c.create(env, { title: "t", options_text: "A" }, "n");
  const tk = tokenOf(s, id);
  const v = await c.publicView(env, tk);
  const r = await c.answer(env, tk, { name: "いたずら", marks: all(v.options, "o") });
  await c.hideAnswer(env, { answer_id: r.answer_id }, "n");
  const p = await c.publicView(env, tk);
  assert.equal(p.answers.length, 0); assert.equal(p.counts[v.options[0].id].o, 0);
  const g = await c.get(env, id);
  assert.equal(g.answers.length, 1); assert.equal(g.answers[0].hidden, true);
  assert.equal((await c.answer(env, tk, { name: "いたずら", marks: all(v.options, "x"), answer_id: r.answer_id, edit_key: r.edit_key })).error, "not_found", "隠した回答は直せない");
  await c.hideAnswer(env, { answer_id: r.answer_id, hidden: false }, "n");
  assert.equal((await c.publicView(env, tk)).answers.length, 1);
  const l = await c.list(env);
  assert.equal(l.items[0].answers, 1); assert.equal(l.counts.open, 1);
});

test("回答の数の上限（いっぱいなら full・記録に残る）", async () => {
  const { s, c, env, logs } = setup();
  const { id } = await c.create(env, { title: "t", options_text: "A" }, "n");
  for (let i = 0; i < MAX_ANSWERS; i++) s.table("b_chousei_answers").push({ id: crypto.randomUUID(), chousei_id: id, name: "x" + i, marks: {}, hidden: false, edit_hash: "0".repeat(64), created_at: new Date().toISOString() });
  const v = await c.publicView(env, tokenOf(s, id));
  assert.equal((await c.answer(env, tokenOf(s, id), { name: "y", marks: all(v.options, "o") })).error, "full");
  assert.equal(logs.at(-1)[1].kind, "full");
});

test("案内文と、答える 1 枚の HTML（名前は文字として出す・検索に載せない）", () => {
  assert.equal(noticeText({ title: "会", label: "12/10", note: "", url: "" }), "【会】日程が決まりました\n日時：12/10\nご回答ありがとうございました。");
  const h = chouseiPageHtml({ siteName: "シアニン", title: "<b>会</b>", token: "a".repeat(32) });
  assert.ok(h.includes("&lt;b&gt;会&lt;/b&gt;｜日程調整"));
  assert.ok(h.includes('content="noindex,nofollow"'));
  assert.ok(!h.includes("<b>会</b>"));
  // 画面の中で人の名前を描くところは esc を通す
  const client = h.slice(h.indexOf("<script>"));
  assert.ok(/esc\(a[.]name\)/.test(client) && !/[+] a[.]name [+]/.test(client));
});

test("管理の画面の器：左のメニュー（顧客の中）・画面・VIEWS・#chousei/<番号>・題の横の説明", () => {
  const html = readFileSync(new URL("../public/admin.html", import.meta.url), "utf8");
  assert.ok(html.includes('data-view="chousei"') && html.includes('id="view-chousei"') && html.includes('id="chousei-host"'));
  const people = html.slice(html.indexOf('data-grp="people"'), html.indexOf('data-grp="parts"'));
  assert.ok(people.includes('data-view="chousei"'), "顧客のまとまりの中");
  const js = readFileSync(new URL("../public/js/admin.js", import.meta.url), "utf8");
  assert.match(js, /const VIEWS = \[[^\]]*"chousei"/);
  assert.ok(js.includes('import { mountChousei } from "/js/chousei.js"') && js.includes("#chousei"));
  const g = readFileSync(new URL("../public/js/guide.js", import.meta.url), "utf8");
  assert.match(g, /\n\s+chousei: "/);
});

// 2026-12-05 Naoki OK：回答が来たら主催者へメール
function setupMail({ fail = false, fallback = "inbox@example.com" } = {}) {
  const s = fakeStore();
  const logs = [], sent = [];
  const c = makeChousei({ db: s.db, logInbound: async (env, ch, req) => { logs.push([ch, req]); },
    mail: async (env, m) => { sent.push(m); return fail ? { ok: false, error: "boom" } : { ok: true }; }, fallbackTo: async () => fallback });
  return { s, c, env: {}, logs, sent };
}
test("回答のメール通知：新しい回答と編集で 1 通ずつ・中身（○△×・○ の多い日・主催者用の住所）・記録", async () => {
  const { s, c, env, logs, sent } = setupMail();
  const { id } = await c.create(env, { title: "相談会", options_text: "12/17(木) 20:00\n12/18(金) 13:00" }, "naoki@example.com");
  const tk = tokenOf(s, id);
  const v = await c.publicView(env, tk);
  const r = await c.answer(env, tk, { name: "たみ", comment: "昼なら", marks: { [v.options[0].id]: "x", [v.options[1].id]: "o" } });
  assert.equal(r.notify, "answer");
  assert.deepEqual(await c.notifyAnswer(env, tk, r.answer_id, r.notify), { ok: true, to: "naoki@example.com" });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "naoki@example.com");
  assert.equal(sent[0].subject, "【調整くん】たみ さんが回答しました｜相談会");
  assert.match(sent[0].text, /12\/17\(木\) 20:00：×/);
  assert.match(sent[0].text, /12\/18\(金\) 13:00：○/);
  assert.match(sent[0].text, /コメント：昼なら/);
  assert.match(sent[0].text, /12\/18\(金\) 13:00（○ 1・△ 0・× 0）/);
  assert.match(sent[0].text, new RegExp(`/admin#chousei/${id}`));
  const e = await c.answer(env, tk, { name: "たみ", marks: { [v.options[0].id]: "o", [v.options[1].id]: "o" }, answer_id: r.answer_id, edit_key: r.edit_key });
  assert.equal(e.notify, "edit");
  await c.notifyAnswer(env, tk, e.answer_id, e.notify);
  assert.match(sent[1].subject, /回答を編集しました/);
  assert.equal(logs.filter((l) => l[1].kind === "notify_mail" && l[1].sent).length, 2);
});
test("回答のメール通知：届く先の順（notify_to → 作った人 → 返信先）・オフなら送らない・形の違うアドレスは断る", async () => {
  const { s, c, env, sent } = setupMail();
  const a = await c.create(env, { title: "AI が作った", options_text: "A" }, "mcp");
  const g = await c.get(env, a.id);
  assert.equal(g.notify, true); assert.equal(g.notify_to_effective, "inbox@example.com");
  assert.equal((await c.save(env, { id: a.id, notify_to: "あ" }, "n")).error, "bad_notify_to");
  await c.save(env, { id: a.id, notify_to: "Staff@Example.com" }, "n");
  assert.equal((await c.get(env, a.id)).notify_to_effective, "staff@example.com");
  const tk = tokenOf(s, a.id);
  const v = await c.publicView(env, tk);
  const r = await c.answer(env, tk, { name: "x", marks: all(v.options, "o") });
  await c.notifyAnswer(env, tk, r.answer_id);
  assert.equal(sent.at(-1).to, "staff@example.com");
  await c.save(env, { id: a.id, notify: false }, "n");
  const n = sent.length;
  assert.equal((await c.notifyAnswer(env, tk, r.answer_id)).skipped, "off");
  assert.equal(sent.length, n);
});
test("回答のメール通知：送れなくても回答は残り、記録に失敗が残る", async () => {
  const { s, c, env, logs } = setupMail({ fail: true });
  const { id } = await c.create(env, { title: "t", options_text: "A" }, "naoki@example.com");
  const tk = tokenOf(s, id);
  const v = await c.publicView(env, tk);
  const r = await c.answer(env, tk, { name: "x", marks: all(v.options, "o") });
  assert.equal((await c.notifyAnswer(env, tk, r.answer_id)).ok, false);
  assert.equal((await c.publicView(env, tk)).answers.length, 1);
  const l = logs.find((x) => x[1].kind === "notify_mail");
  assert.equal(l[1].sent, false); assert.equal(l[1].error, "boom");
});
