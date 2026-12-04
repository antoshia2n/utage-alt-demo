// 実績の便 1（2026-11-13 Naoki OK 16:50）：実績の棚。自分の実績と、生徒・お客さんの実績を 1 か所に集める。
//  ・一覧は表 b_results（正本は supabase/b_results.sql）。画像の中身は R2（IMAGES の箱）の results/<番号>.<拡張子>
//  ・フォルダは 2 つのまとまり（me＝自分の実績／person＝生徒・お客さんの実績）の下に並べる。並び（空のフォルダも）は
//    表 b_settings の 1 行（key=results_folders・「me:名前」「person:名前」を 1 行ずつ）。フォルダが空の行は受け箱
//  ・入れると AI（Workers AI・chatai.js と同じモデル）が画像か投稿の文を読み、成果・誰の実績か・フォルダ・ラベルを付ける。
//    フォルダは今あるものからしか選ばせない。迷ったら受け箱（ai=unsure）。載せてよい範囲は AI に決めさせない（必ず unknown）
//  ・X のポストのリンクは、X の公開の埋め込みの口（publish.twitter.com/oembed）で本文を読んでから AI に渡す
//  ・Naoki の言葉（2026-11-13）：「フォルダ的に管理したい」「AI やドライブとかにスクショとかアップしたら自動で仕分けて欲しい」
//    「ポストリンクとか、自分の実績とかも管理したい」
import { AI_MODEL } from "./chatai.js";

const T = "b_results";
const FOLDER_KEY = "results_folders";
export const WHOSE = ["me", "person"];
export const PUBLISH = ["unknown", "name", "anon", "no"];
const DEFAULT_FOLDERS = { me: ["X のポスト・数字", "売上・成約"], person: ["X のフォロワー", "X記事・インプ", "note・メンシプ", "収益化", "コンサルの成約"] };
const EXT_TYPE = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", pdf: "application/pdf" };
export const MAX_UPLOAD = 20 * 1024 * 1024; // スクショと PDF だけなので 20MB まで
const AI_IMAGE_MAX = 4 * 1024 * 1024;       // AI に見せる画像の上限（大きいものは AI に回さず受け箱へ）
const UUID_RE = /^[0-9a-f-]{36}$/i;
const LINK_RE = /^https:[/][/][^\s]{4,490}$/;
const X_RE = /^https:[/][/](?:www[.])?(?:x|twitter)[.]com[/]([A-Za-z0-9_]{1,30})[/]status[/](\d{5,25})/;
const SELF_X = ["antoshia2n"]; // シアニンの X のアカウント（このアカウントのポストは「自分の実績」）

/** Dropbox の 1 回きりの住所（dl.dropboxusercontent.com・https）だけ受ける。よその住所は読みに行かない */
export function okDropboxUrl(u) {
  try { const x = new URL(String(u || "")); return x.protocol === "https:" && /(^|\.)dl\.dropboxusercontent\.com$/.test(x.hostname); } catch (_) { return false; }
}
async function sha(buf) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export const extOf = (name) => { const m = String(name || "").toLowerCase().match(/[.]([a-z0-9]{2,5})$/); return m ? m[1] : ""; };
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, n);
const cleanFolder = (s) => clean(String(s ?? "").replace(/[\n\r/:]/g, " "), 60);
const cleanLabels = (a) => [...new Set((Array.isArray(a) ? a : String(a || "").split(/[,、]/)).map((x) => clean(x, 30)).filter(Boolean))].slice(0, 12);
const dateOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : null;

function parseFolders(v) {
  if (!v) return { me: [...DEFAULT_FOLDERS.me], person: [...DEFAULT_FOLDERS.person] };
  const out = { me: [], person: [] };
  for (const line of String(v).split("\n")) { const m = line.match(/^(me|person):(.+)$/); if (m) { const n = cleanFolder(m[2]); if (n && !out[m[1]].includes(n)) out[m[1]].push(n); } }
  return out;
}
// AI が返したフォルダの名前を、今あるフォルダに当てる。中黒・空白・全角半角の違いは同じとみなし、
// そろえたうえで完全に同じものが無ければ、片方がもう片方を含むものが 1 つだけのときに当てる（2026-11-13：「売上・成約」があるのに「合うフォルダが無い」で受け箱へ入った）
const norm = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s・･/／:：、,，.。()（）「」『』\-ー_]/g, "");
export function matchFolder(name, list) {
  const n = norm(name); if (!n) return "";
  const exact = list.find((x) => norm(x) === n); if (exact) return exact;
  const part = list.filter((x) => { const m = norm(x); return m && (m.includes(n) || n.includes(m)); });
  return part.length === 1 ? part[0] : "";
}
const formatFolders = (f) => [...f.me.map((n) => `me:${n}`), ...f.person.map((n) => `person:${n}`)].join("\n");

// 2026-12-01（スライド制作 便②・Naoki OK 19:00）：仕分けの AI を Claude Haiku に替える（鍵 ANTHROPIC_API_KEY があるとき）。
// Workers AI（Llama）は画像の実績を「実績ではなさそう」と返すことが多く、受け箱 19 件のほとんどがそれだった。
// 同じ画像を shia2n-mcp の shots__look（Claude Haiku）は実績と見分けられた。鍵が無ければ今までどおり Workers AI
export const CLAUDE_MODEL = "claude-haiku-4-5-20251001";
export function toClaudeContent(content) {
  return content.map((c) => {
    if (c.type === "image_url") { const m = String(c.image_url?.url || "").match(/^data:([^;,]+);base64,(.*)$/); return m ? { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } } : null; }
    return { type: "text", text: String(c.text || "") };
  }).filter(Boolean).sort((a, b) => (a.type === "image" ? 0 : 1) - (b.type === "image" ? 0 : 1)); // 画像を先に
}

// 2026-12-04：AI の返事から最初の JSON の塊だけを取り出す。以前は最初の { から最後の } までを取っていたため、
// JSON のあとに説明や 2 つ目の {} が続くと読めず「AI が読めなかった」になっていた（b_inbound_log の results_ai に 5 件）
export function firstJson(raw) {
  const t = String(raw || "").replace(/```json|```/g, "");
  const start = t.indexOf("{"); if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === "{") depth++; else if (c === "}") { depth--; if (depth === 0) { try { return JSON.parse(t.slice(start, i + 1)); } catch { return null; } } }
  }
  return null;
}

export function makeResults(h) {
  const { db, logInbound } = h;
  const doFetch = h.fetch || ((...a) => fetch(...a));
  async function askModel(env, sys, content) {
    if (env.ANTHROPIC_API_KEY) {
      const r = await doFetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 500, temperature: 0.1, system: sys, messages: [{ role: "user", content: toClaudeContent(content) }] }) });
      if (!r.ok) throw new Error(`claude ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
      const j = await r.json();
      return (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    }
    const r = await env.AI.run(AI_MODEL, { messages: [{ role: "system", content: sys }, { role: "user", content }], max_tokens: 500, temperature: 0.1 });
    return typeof r?.response === "string" ? r.response : JSON.stringify(r?.response ?? r?.result?.response ?? "");
  }

  async function readFolders(env) {
    const rows = await db(env, "GET", `settings?select=value&key=eq.${FOLDER_KEY}`);
    return parseFolders(rows[0] && rows[0].value);
  }
  async function writeFolders(env, f, actor) {
    const v = formatFolders(f);
    if (v.length > 500) return { ok: false, error: "folders_full" };
    await db(env, "POST", "settings?on_conflict=key", [{ key: FOLDER_KEY, value: v, updated_at: new Date().toISOString(), updated_by: clean(actor || "admin", 200) }], "resolution=merge-duplicates,return=minimal");
    return { ok: true };
  }

  const view = (r) => ({ id: r.id, whose: r.whose, folder: r.folder || "", title: r.title || "", who_name: r.who_name || "", person_id: r.person_id || null,
    achieved_on: r.achieved_on || null, quote: r.quote || "", labels: r.labels || [], publish: r.publish, has_image: !!r.r2_key, content_type: r.content_type || "",
    link_url: r.link_url || null, source: r.source, ai: r.ai, ai_note: r.ai_note || "", checked: !!r.checked, created_at: r.created_at, updated_at: r.updated_at, updated_by: r.updated_by || "" });

  // 一覧。whose＋folder で 1 つのフォルダ、inbox=1 で受け箱（フォルダが空）、q は成果・誰・ラベル・本人の言葉の言葉
  async function list(env, { whose, folder, inbox, q, publish, limit } = {}) {
    let path = `${T}?select=*&archived=eq.false&order=created_at.desc&limit=${Math.min(Math.max(parseInt(limit, 10) || 500, 1), 2000)}`;
    if (whose) { if (!WHOSE.includes(whose)) return { ok: false, error: "bad_whose" }; path += `&whose=eq.${whose}`; }
    if (inbox === "1" || inbox === true) path += `&folder=eq.`;
    else if (folder != null && folder !== "") path += `&folder=eq.${encodeURIComponent(cleanFolder(folder))}`;
    if (publish) { if (!PUBLISH.includes(publish)) return { ok: false, error: "bad_publish" }; path += `&publish=eq.${publish}`; }
    let rows = await db(env, "GET", path);
    if (q) { const w = String(q).normalize("NFKC").toLowerCase(); rows = rows.filter((r) => `${r.title} ${r.who_name} ${(r.labels || []).join(" ")} ${r.quote} ${r.folder} ${r.link_url || ""}`.normalize("NFKC").toLowerCase().includes(w)); }
    const all = await db(env, "GET", `${T}?select=whose,folder&archived=eq.false&limit=10000`);
    const f = await readFolders(env);
    const count = (w, n) => all.filter((r) => r.whose === w && r.folder === n).length;
    // 表にあるのにフォルダの並びに無い名前（手で消した後など）も出す
    for (const w of WHOSE) for (const r of all) if (r.whose === w && r.folder && !f[w].includes(r.folder)) f[w].push(r.folder);
    return { ok: true, count: rows.length, total: all.length, inbox: all.filter((r) => !r.folder).length,
      folders: { me: f.me.map((n) => ({ name: n, count: count("me", n) })), person: f.person.map((n) => ({ name: n, count: count("person", n) })) },
      items: rows.map(view) };
  }

  async function get(env, id) {
    if (!UUID_RE.test(String(id || ""))) return null;
    return (await db(env, "GET", `${T}?select=*&id=eq.${id}`))[0] || null;
  }

  // ---------- AI の仕分け ----------
  async function classify(env, row, { image, text } = {}) {
    const f = await readFolders(env);
    if (!env.ANTHROPIC_API_KEY && (!env.AI || typeof env.AI.run !== "function")) return { ai: "failed", ai_note: "AI につながっていない" };
    const sys = [
      "あなたは実績の棚の仕分け係。渡されたスクショか投稿の文から、成果を読み取って JSON 1 つだけを返す。説明や前置きは書かない。",
      // 2026-12-04（Naoki OK 21:29）：受け箱の約 60 枚が「実績ではなさそう」で、題もファイル名のまま残った。
      // 同じ画像・同じモデルでも shots__look（シアニンのスクショだと前置きし、生徒の声を実績と明記）は正しく見分けたので、前置きと声の扱いを寄せる
      "この棚は、シアニン（X 運用と言語化のコンサルタント・発信者）が自分の実績と、生徒・お客さんの実績を貯める棚。スクショはシアニンが撮ったもの。",
      "生徒やお客さんから届いた DM・LINE・チャット・メールの成果報告・感想・お礼・近況は、数字が無くても実績（is_result は true）。感想や声だけなら、フォルダに「生徒の声」があればそこへ入れる。",
      "成果は画像や文に書いてある数字をそのまま写す。足し算・かけ算・合計・換算はしない（書いていない数字を作らない）。",
      // 2026-12-01（Naoki OK 19:44）：「成果の報告」だけだと、分析画面・売上の一覧・バズったポスト・感謝の DM まで「実績ではなさそう」になった。
      // shia2n-mcp の shots__look（同じ画像を正しく見分けた）の決め方に寄せて、実績に当たるものと当たらないものを並べる
      "実績に当たるもの：X や note の分析画面（フォロワー数・インプレッション・いいね・スキ）、売上・入金・申込の通知や一覧、セミナーの申込・参加の数、反応の多い（バズった）ポスト、生徒やお客さんからの成果の報告・感想・お礼・案件が取れた知らせの DM やポスト。",
      "実績でないもの（is_result を false）：価格表・商品の説明・アプリの設定や作業中の画面・他人の参考ポスト・成果の数字も声も写っていないもの。",
      "whose の決め方：名前やアイコンの写っていない分析画面・売上の画面・セミナーの集客の数字・シアニンのポストは me（シアニン本人の画面）。生徒・お客さんの名前やアイコンが写った DM・報告・ポストは person。ファイル名に人の名前があればその人（person）の実績の手がかりにする。",
      "形：{\"is_result\":true か false,\"whose\":\"me か person\",\"folder\":\"下のフォルダの名前のどれかを一字も変えずにそのまま写す。合うものが無ければ空\",\"title\":\"成果を 1 行（書いてある数字をそのまま。例：3 か月で X フォロワー 1,000 人）\",\"who_name\":\"誰の実績か（名前か @ID。分からなければ空）\",\"achieved_on\":\"YYYY-MM-DD（読めなければ空）\",\"labels\":[\"短いラベル 1〜4 個\"],\"quote\":\"本人の言葉があれば 1〜2 文（無ければ空）\",\"confident\":true か false,\"note\":\"迷った理由を 1 文（無ければ空）\"}",
      `me（自分の実績＝シアニン本人。X の @${SELF_X.join("・@")} やシアニンの売上）のフォルダ：${f.me.join("／") || "（なし）"}`,
      `person（生徒・お客さんの実績）のフォルダ：${f.person.join("／") || "（なし）"}`,
      "is_result が false のときも、title には何のスクショかを 30 字までで書く（ファイル名をそのまま返さない）。who_name と quote も読めたら書く。",
      "confident は「成果の数字が読めて、合うフォルダがある」なら true。誰の実績か・いつかが分からなくても true でよい（空のまま返す）。数字がかすれて読み違えそうなとき、どのフォルダにも合わないときだけ false。",
    ].join("\n");
    const content = [{ type: "text", text: [text ? `投稿の文：\n${clean(text, 3000)}` : "", row.link_url ? `住所：${row.link_url}` : "", row.r2_key && row.title ? `ファイル名（または前の題）：${clean(row.title, 200)}` : "", "この実績を仕分けて。"].filter(Boolean).join("\n\n") }];
    if (image) content.push({ type: "image_url", image_url: { url: image } });
    let out;
    try {
      const raw = await askModel(env, sys, content);
      out = firstJson(raw);
    } catch (e) {
      await logInbound(env, "results_ai", { id: row.id }, { error: String((e && e.message) || e).slice(0, 300) }, 500).catch(() => {});
      return { ai: "failed", ai_note: "AI が読めなかった" };
    }
    if (!out || typeof out !== "object") return { ai: "failed", ai_note: "AI の答えが読めなかった" };
    const whose = out.whose === "me" ? "me" : "person";
    const okFolder = matchFolder(out.folder, f[whose]);
    const notResult = out.is_result === false;
    const sure = !notResult && out.confident === true && !!okFolder && !!clean(out.title, 200);
    // 人が確かめた実績は、成果・誰・いつ・本人の言葉を書き換えない（AI が付け直すのはフォルダとラベルだけ）
    if (row.checked) return { whose: row.whose, folder: sure ? okFolder : row.folder, labels: cleanLabels(out.labels).length ? cleanLabels(out.labels) : row.labels, ai: sure ? "done" : row.folder ? "done" : "unsure", ai_note: sure || row.folder ? "" : clean(out.note || "合うフォルダが無い", 500) };
    return {
      whose, folder: sure ? okFolder : "", title: clean(out.title, 200) || row.title, who_name: clean(out.who_name, 80) || row.who_name,
      achieved_on: dateOk(out.achieved_on) || row.achieved_on, labels: cleanLabels(out.labels).length ? cleanLabels(out.labels) : row.labels, quote: clean(out.quote, 1000) || row.quote,
      ai: sure ? "done" : "unsure", ai_note: clean(sure ? "" : notResult ? "実績ではなさそう（価格表や説明の画面など）" : (out.note || (okFolder ? "自信が無い" : "合うフォルダが無い")), 500), ai_text: clean(text || "", 4000),
    };
  }
  const b64 = (buf) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

  async function sortOne(env, row, { buf, type } = {}) {
    let image = null, text = "";
    if (buf && /^image\/(png|jpeg|webp|gif)$/.test(type || "") && buf.byteLength <= AI_IMAGE_MAX) image = `data:${type};base64,${b64(buf)}`;
    if (row.link_url) text = await readPost(row.link_url);
    // 2026-11-13（パネルの初回で分かった）：画像だけのポストは、埋め込みの口では本文が住所 1 本しか取れず、AI は「実績ではない」と答えてしまう。
    // 文がほとんど無いときは AI に回さず、スクショも入れるよう受け箱で知らせる
    if (!image && text && postBody(text).length < 4) return { ai: "unsure", ai_note: "ポストに文がほとんど無く、画像は読めない。スクショも入れると AI が読める", ai_text: clean(text, 4000) };
    if (!image && !text) {
      const why = buf && buf.byteLength > AI_IMAGE_MAX ? "画像が大きくて AI に見せられなかった" : type === "application/pdf" ? "PDF は AI がまだ読めない" : "読めるものが無かった";
      return { ai: "unsure", ai_note: why };
    }
    return await classify(env, row, { image, text });
  }
  // 読んだ文から、書き手の行・住所・日付の行を外した本文
  const postBody = (t) => String(t).split("\n").slice(1).join(" ").replace(/https?:\/\/\S+/g, "").replace(/&mdash;.*$/, "").replace(/\s+/g, "").trim();
  // X のポストは公開の埋め込みの口で本文を読む（ログインは要らない・失敗しても空で続ける）
  async function readPost(url) {
    if (!X_RE.test(url)) return "";
    try {
      const r = await fetch(`https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(url)}`, { headers: { accept: "application/json" } });
      if (!r.ok) return "";
      const j = await r.json();
      const body = String(j.html || "").replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, " ").trim();
      return `${j.author_name || ""}（${j.author_url || ""}）\n${body}`.trim();
    } catch (_) { return ""; }
  }

  const BASE = { publish: "unknown", ai: "none", labels: [], archived: false, checked: false }; // 載せてよい範囲は必ず「まだ聞いていない」で入る
  const stamp = (actor) => ({ updated_at: new Date().toISOString(), updated_by: clean(actor || "admin", 200) });
  async function patch(env, id, p) { const r = await db(env, "PATCH", `${T}?id=eq.${id}`, p, "return=representation"); return r[0] || null; }

  // 画面から 1 つ上げる（20MB まで）。上げたらその場で AI が仕分ける
  async function upload(env, { name, size, type, body, whose, folder, source, key: fixedKey }, actor) {
    if (!env.IMAGES) return { ok: false, error: "no_store" };
    const ext = extOf(name);
    const ct = EXT_TYPE[ext] || "";
    if (!ct) return { ok: false, error: "bad_type" };
    const n = parseInt(size, 10) || 0;
    if (n > MAX_UPLOAD) return { ok: false, error: "too_big" };
    const buf = await new Response(body).arrayBuffer();
    if (!buf.byteLength) return { ok: false, error: "empty" };
    if (buf.byteLength > MAX_UPLOAD) return { ok: false, error: "too_big" };
    const id = crypto.randomUUID();
    const key = fixedKey || `results/${id}.${ext}`;
    await env.IMAGES.put(key, buf, { httpMetadata: { contentType: ct } });
    const w = WHOSE.includes(whose) ? whose : "person";
    const row = (await db(env, "POST", T, [{ id, whose: w, folder: cleanFolder(folder || ""), title: clean(String(name).replace(/[.][a-z0-9]{2,5}$/i, ""), 200), r2_key: key, content_type: ct, size: buf.byteLength, source: ["drive", "panel", "mcp"].includes(source) ? source : "upload", ...BASE, ...stamp(actor) }], "return=representation"))[0];
    const s = await sortOne(env, row, { buf, type: ct });
    const keepFolder = row.folder ? { folder: row.folder, whose: row.whose } : {}; // フォルダを開いて上げたときは、そのフォルダのまま
    const done = await patch(env, id, { ...s, ...keepFolder, ...stamp(actor) });
    return { ok: true, item: view(done || row) };
  }

  // ポストなどのリンクを入れる。X のポストは本文を読んで AI が仕分ける
  async function addLink(env, { url, whose, folder, source }, actor) {
    const u = clean(url, 500);
    if (!LINK_RE.test(u)) return { ok: false, error: "bad_url" };
    const dup = await db(env, "GET", `${T}?select=id&archived=eq.false&link_url=eq.${encodeURIComponent(u)}&limit=1`);
    if (dup[0]) return { ok: false, error: "already", id: dup[0].id };
    const xm = u.match(X_RE);
    const w = WHOSE.includes(whose) ? whose : xm && SELF_X.includes(xm[1].toLowerCase()) ? "me" : "person";
    const row = (await db(env, "POST", T, [{ whose: w, folder: cleanFolder(folder || ""), title: "", link_url: u, source: ["link", "panel", "mcp"].includes(source) ? source : "link", ...BASE, ...stamp(actor) }], "return=representation"))[0];
    return { ok: true, item: view(await sortLink(env, row, actor)) };
  }
  // リンクの行を AI に仕分けさせる。フォルダを決めて入れた行はそのまま・自分の X のポストは「自分の実績」のまま
  async function sortLink(env, row, actor) {
    const xm = String(row.link_url || "").match(X_RE);
    const s = await sortOne(env, row, {});
    const keep = row.folder ? { folder: row.folder, whose: row.whose } : xm && SELF_X.includes(xm[1].toLowerCase()) ? { whose: "me" } : {};
    return (await patch(env, row.id, { ...s, ...keep, ...stamp(actor) })) || row;
  }

  // ---------- 実績の便 3：AI（Claude）の道具 ----------
  // 探す：画面の一覧と同じ絞り込み＋checked_only（人が確かめた行だけ）。既定 30・最大 100
  async function find(env, { whose, folder, inbox, q, publish, checked_only, limit } = {}) {
    const r = await list(env, { whose, folder, inbox: inbox ? "1" : "", q, publish, limit: 2000 });
    if (!r.ok) return r;
    let items = r.items;
    if (checked_only) items = items.filter((x) => x.checked);
    const n = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
    return { ok: true, count: items.length, shown: Math.min(n, items.length), inbox: r.inbox, folders: r.folders, items: items.slice(0, n),
      note: "成果の数字は checked が true の行だけが人の確かめ済み。false は AI の案。載せてよい範囲 publish が name か anon の行だけを外へ出す" };
  }
  // 1 件を開く：一覧の欄に加えて、AI が読んだ文（ai_text）
  async function one(env, id) {
    const row = await get(env, id);
    if (!row) return { ok: false, error: "not_found" };
    return { ok: true, item: { ...view(row), ai_text: row.ai_text || "", archived: !!row.archived } };
  }

  // 直す（フォルダ・成果・誰・日付・本人の言葉・ラベル・載せてよい範囲・顧客への結び）と、しまう・戻す
  async function save(env, b, actor) {
    const row = await get(env, b.id);
    if (!row) return { ok: false, error: "not_found" };
    const p = {};
    if ("whose" in b) { if (!WHOSE.includes(b.whose)) return { ok: false, error: "bad_whose" }; p.whose = b.whose; }
    if ("folder" in b) p.folder = cleanFolder(b.folder);
    if ("title" in b) p.title = clean(b.title, 200);
    if ("who_name" in b) p.who_name = clean(b.who_name, 80);
    if ("achieved_on" in b) p.achieved_on = dateOk(b.achieved_on);
    if ("quote" in b) p.quote = clean(b.quote, 1000);
    if ("labels" in b) p.labels = cleanLabels(b.labels);
    if ("publish" in b) { if (!PUBLISH.includes(b.publish)) return { ok: false, error: "bad_publish" }; p.publish = b.publish; }
    if ("person_id" in b) { if (b.person_id && !UUID_RE.test(String(b.person_id))) return { ok: false, error: "bad_person" }; p.person_id = b.person_id || null; }
    if ("archived" in b) p.archived = !!b.archived;
    if (p.folder && p.folder !== row.folder && row.ai === "unsure") p.ai = "done"; // 受け箱から人が移した
    // 詳細の「保存」（成果の欄を送ってくる）で、人が確かめた印を付ける。しまう・戻すだけでは付けない
    if ("title" in b) p.checked = true;
    if (!Object.keys(p).length) return { ok: false, error: "nothing" };
    const done = await patch(env, row.id, { ...p, ...stamp(actor) });
    return { ok: true, item: view(done) };
  }

  // もう一度 AI に仕分けさせる（フォルダを足したあとなど）
  async function resort(env, id, actor) {
    const row = await get(env, id);
    if (!row) return { ok: false, error: "not_found" };
    let buf = null;
    if (row.r2_key && env.IMAGES) { const o = await env.IMAGES.get(row.r2_key); if (o) buf = await o.arrayBuffer(); }
    const s = await sortOne(env, row, { buf, type: row.content_type });
    const done = await patch(env, row.id, { ...s, ...stamp(actor) });
    return { ok: true, item: view(done) };
  }

  // 2026-12-01：受け箱（フォルダが空）の行を、古い順に AI にもう一度仕分けさせる（画面の「もう一度仕分け」を 1 件ずつ押すのと同じ）。
  // 人が確かめた行は成果を書き換えない（classify の決まりのまま）。
  // 2026-12-01 直し：古く作った順だと、実績でない行がいつまでも先頭に残り、先へ進まなかった。いちばん前に触った順（updated_at）にして、
  // 呼ぶたびに次の行へ回るようにした。1 回に 3 件まで（既定 3・AI を 1 件ずつ呼ぶので、shia2n-mcp から呼ぶときの待ち時間に収めるため）
  // ids を渡すと、受け箱でなくてもその行（5 件まで）を仕分け直す（AI が違うフォルダに入れた行を直すため。確かめ済みの行の成果は書き換えない）
  async function resortInbox(env, { limit, ids } = {}, actor) {
    const n = Math.min(Math.max(parseInt(limit, 10) || 3, 1), 5);
    const want = (Array.isArray(ids) ? ids : []).map(String).filter((x) => UUID_RE.test(x)).slice(0, 5);
    const rows = want.length ? want.map((id) => ({ id })) : await db(env, "GET", `${T}?select=id&archived=eq.false&folder=eq.&order=updated_at.asc&limit=${n}`);
    const out = [];
    for (const r of rows) {
      try { const x = await resort(env, r.id, actor); out.push(x.ok ? { id: r.id, whose: x.item.whose, folder: x.item.folder, title: x.item.title, ai: x.item.ai, ai_note: x.item.ai_note } : { id: r.id, error: x.error }); }
      catch (e) { out.push({ id: r.id, error: String((e && e.message) || e).slice(0, 120) }); }
    }
    return { ok: true, tried: out.length, sorted: out.filter((x) => x.folder).length, items: out };
  }

  async function file(env, id) {
    const row = await get(env, id);
    if (!row || !row.r2_key || !env.IMAGES) return null;
    const o = await env.IMAGES.get(row.r2_key);
    if (!o) return null;
    return new Response(o.body, { headers: { "content-type": row.content_type || "application/octet-stream", "cache-control": "private, no-store" } });
  }

  // フォルダ：足す・名前を変える（入っている実績も移る）・消す（空のときだけ）
  async function folderEdit(env, { action, whose, name, to }, actor) {
    if (!WHOSE.includes(whose)) return { ok: false, error: "bad_whose" };
    const f = await readFolders(env);
    const n = cleanFolder(name), t = cleanFolder(to);
    if (action === "add") {
      if (!n) return { ok: false, error: "need_name" };
      if (f[whose].includes(n)) return { ok: false, error: "already" };
      f[whose].push(n);
      return await writeFolders(env, f, actor);
    }
    if (!f[whose].includes(n)) return { ok: false, error: "not_found" };
    if (action === "rename") {
      if (!t) return { ok: false, error: "need_name" };
      if (f[whose].includes(t)) return { ok: false, error: "already" };
      f[whose] = f[whose].map((x) => (x === n ? t : x));
      const w = await writeFolders(env, f, actor); if (!w.ok) return w;
      await db(env, "PATCH", `${T}?whose=eq.${whose}&folder=eq.${encodeURIComponent(n)}`, { folder: t, ...stamp(actor) }, "return=minimal");
      return { ok: true };
    }
    if (action === "remove") {
      const left = await db(env, "GET", `${T}?select=id&archived=eq.false&whose=eq.${whose}&folder=eq.${encodeURIComponent(n)}&limit=1`);
      if (left[0]) return { ok: false, error: "not_empty" };
      f[whose] = f[whose].filter((x) => x !== n);
      return await writeFolders(env, f, actor);
    }
    return { ok: false, error: "bad_action" };
  }

  // ---------- 実績の便 2：ドライブの「実績の受け箱」（zoom-to-youtube が読む。結び ZOOM） ----------
  async function driveStatus(env) {
    if (!env.ZOOM || typeof env.ZOOM.results_inbox_status !== "function") return { ok: false, error: "no_binding" };
    try { return await env.ZOOM.results_inbox_status(); } catch (e) { return { ok: false, error: "zoom_failed", message: String((e && e.message) || e).slice(0, 200) }; }
  }
  // 古い順に 5 枚ずつ取り込み、AI に仕分けさせてから「取り込んだ」と知らせる（ドライブのファイルは動かさない）
  async function drainDrive(env) {
    if (!env.ZOOM || typeof env.ZOOM.results_inbox_take !== "function") return { ok: false, error: "no_binding" };
    const got = await env.ZOOM.results_inbox_take(5);
    if (!got || !got.ok) return { ok: false, error: (got && got.error) || "zoom_failed", message: got && got.message };
    const done = [], failed = [];
    for (const f of got.files || []) {
      try {
        const r = await upload(env, { name: f.name, size: String(f.size || f.data.byteLength), type: f.mime, body: f.data, source: "drive" }, "drive");
        if (r.ok || r.error === "bad_type") done.push(f.file_id); else failed.push({ name: f.name, error: r.error });
      } catch (e) { failed.push({ name: f.name, error: String((e && e.message) || e).slice(0, 120) }); }
    }
    if (done.length) await env.ZOOM.results_inbox_done(done);
    return { ok: true, taken: done.length, failed, skipped: got.skipped || [] };
  }

  // ---------- 2026-12-01（スライド制作 便②・Naoki OK 18:50）：Dropbox のスクショを AI（MCP）から実績の棚へ入れる ----------
  // 住所は Dropbox の道具 download_link が出す 1 回きりの住所だけ受ける。読んだら上と同じ upload に渡し、同じ AI が仕分ける。
  // 同じ画像は 2 回入れない：中身の指紋で置き場の名前（results/dbx-<指紋>.<拡張子>）を決め、もうあれば already とその id を返す
  async function addImage(env, { url, name, whose, folder }, actor, fetcher = fetch) {
    if (!okDropboxUrl(url)) return { ok: false, error: "bad_url" };
    const nm = clean(String(name || "").split("/").pop(), 200);
    const ext = extOf(nm);
    if (!EXT_TYPE[ext]) return { ok: false, error: "bad_type" };
    const r = await fetcher(url);
    if (!r.ok) return { ok: false, error: "fetch_failed", status: r.status };
    const buf = await r.arrayBuffer();
    if (!buf.byteLength) return { ok: false, error: "empty" };
    const key = `results/dbx-${(await sha(buf)).slice(0, 24)}.${ext}`;
    const dup = await db(env, "GET", `${T}?select=id&r2_key=eq.${encodeURIComponent(key)}&limit=1`);
    if (dup[0]) return { ok: false, error: "already", id: dup[0].id };
    return await upload(env, { name: nm, size: String(buf.byteLength), body: buf, whose, folder, source: "mcp", key }, actor);
  }

  // ---------- 2026-12-04（スライド制作 便②・Naoki OK 18:34）：AI（MCP）から棚の行を直す ----------
  // 受け箱に、本人の X の数字が「生徒の実績」で入ったまま残り、仕分け直し（resort）では誰の実績かが変わらず片づかなかった。
  // 直せるのは 誰（whose）・フォルダ（folder）・しまう／戻す（archived）だけ。成果の文や「確かめ済み」の印には触らない（確かめるのは Naoki の画面）。
  // フォルダは今あるフォルダの名前だけ（無い名前は bad_folder と、選べる名前を返す）。空にすると受け箱へ戻る。
  // 「消す」はしまう（archived）にする：一覧から消えるが、画面の「しまったもの」から戻せる。
  async function fix(env, { id, whose, folder, archived } = {}, actor) {
    if (!UUID_RE.test(String(id || ""))) return { ok: false, error: "bad_id" };
    const row = await get(env, id);
    if (!row) return { ok: false, error: "not_found" };
    const b = { id: row.id };
    if (whose !== undefined) { if (!WHOSE.includes(whose)) return { ok: false, error: "bad_whose" }; b.whose = whose; }
    const target = b.whose || row.whose;
    if (folder !== undefined) {
      const f = await readFolders(env);
      const name = String(folder || "").trim();
      if (name && !f[target].includes(name)) return { ok: false, error: "bad_folder", folders: f[target] };
      b.folder = name;
    } else if (b.whose && b.whose !== row.whose && row.folder) {
      b.folder = ""; // 誰を変えると、前のフォルダはもう合わないので受け箱へ
    }
    if (archived !== undefined) b.archived = !!archived;
    if (Object.keys(b).length === 1) return { ok: false, error: "nothing" };
    return await save(env, b, actor);
  }

  return { list, get, upload, addLink, addImage, save, resort, resortInbox, file, folderEdit, readFolders, driveStatus, drainDrive, find, one, fix };
}
