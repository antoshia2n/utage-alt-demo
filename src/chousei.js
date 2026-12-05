// 調整くん（2026-12-03 統括依頼・Naoki OK 15:50）：調整さん風の日程調整。ログインなしで、名前を入れて ○△× で答える。
//  ・作る・見る・決めるはシアニン用の画面（/admin の「調整くん」・public/js/chousei.js）。主催者用の住所は /admin#chousei/<番号>（ログインした人だけ）
//  ・答えるのは公式サイトの上の 1 枚 lp.shia2n.jp/c/<token>（token は推測できない 32 桁）。守りは公開の口と同じ回数の上限（src/shield.js）
//  ・調整さんの不便を直す 6 つ：広告なし・主催者の画面はどの端末でも /admin で開ける・受付の締め切り・候補の数の目安（画面側）・
//    決定の表示（同じ住所が決定の表示になる・カレンダーに追加）と案内文・同じ端末なら自分の回答を編集できる（○ の多い順・いちばん多い日に印）
//  ・作らないもの：Google カレンダーとの自動連携・会員とのつなぎ込み・パスワード
//  ・回答のメール通知（2026-12-05 Naoki OK）：新しい回答・編集のたびに主催者へ 1 通（調整ごとに notify で入切）。
//    届く先は notify_to → 作った人のメール → メールの返信先（事業の受信箱）の順。送れなくても回答は保存される
//  ・表は b_chousei・b_chousei_answers（supabase/b_chousei.sql）。答え・直し・決定は inbound_log の channel=chousei に 1 件ずつ残す
export const MAX_OPTIONS = 30;
export const MAX_ANSWERS = 200;
export const MARKS = ["o", "t", "x"];
export const MARK_LABEL = { o: "○", t: "△", x: "×" };
const T = "b_chousei";
const A = "b_chousei_answers";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TOKEN_RE = /^[0-9a-f]{32}$/;
const KEY_RE = /^[0-9a-f]{32}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, n);
const oneLine = (s, n) => clean(String(s ?? "").replace(/[\r\n\t]+/g, " "), n);
export const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function sha256Hex(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const pad = (n) => String(n).padStart(2, "0");

// 日本時間の「12/8(月) 23:59」
export function jstLabel(iso) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const d = new Date(t + 9 * 3600e3);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WEEK[d.getUTCDay()]}) ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

// 締め切りの入力（画面の datetime-local は日本時間の「2026-12-08T23:59」）。空は null。形が違えば undefined
export function parseDeadline(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (m) {
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5]);
    return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) && /^\d{4}-\d{2}-\d{2}T/.test(s) ? new Date(t).toISOString() : undefined;
}

// 候補日の文（1 行 1 候補）を [{id, label}] にする。前の並び prev と同じ文の候補は id を引き継ぐ（回答の ○△× を崩さない）
export function splitOptions(text, prev = []) {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => oneLine(l, 60)).filter(Boolean);
  const seen = new Set(), out = [];
  const pool = new Map();
  for (const p of Array.isArray(prev) ? prev : []) if (p && p.label && p.id && !pool.has(p.label)) pool.set(p.label, p.id);
  const used = new Set();
  for (const label of lines) {
    if (seen.has(label)) continue;
    seen.add(label);
    let id = pool.get(label);
    if (!id || used.has(id)) { do { id = "o" + randomHex(4); } while (used.has(id)); }
    used.add(id);
    out.push({ id, label });
  }
  return out;
}

// 候補の文から日付と時刻を読む（「12/10(水) 19:00〜21:00」「2026/12/10 19時」「12月10日」）。読めなければ null。
// 年が無いときは、作った日から見て 60 日より前なら来年とみなす
export function parseSlot(label, baseIso) {
  const s = String(label ?? "").normalize("NFKC");
  const dm = s.match(/(?:(\d{4})\s*[/\-.年]\s*)?(\d{1,2})\s*[/\-.月]\s*(\d{1,2})\s*日?/);
  if (!dm) return null;
  const base = Number.isFinite(Date.parse(baseIso || "")) ? Date.parse(baseIso) : Date.now();
  const bj = new Date(base + 9 * 3600e3);
  const mo = +dm[2], da = +dm[3];
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  let y = dm[1] ? +dm[1] : bj.getUTCFullYear();
  if (!dm[1] && Date.UTC(y, mo - 1, da) < Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate()) - 60 * 86400e3) y += 1;
  const chk = new Date(Date.UTC(y, mo - 1, da));
  if (chk.getUTCMonth() !== mo - 1) return null;
  const rest = s.slice(dm.index + dm[0].length);
  const times = [];
  for (const m of rest.matchAll(/(\d{1,2})\s*(?::\s*(\d{2})|時\s*(?:(\d{1,2})\s*分|半)?)/g)) {
    const h = +m[1], mi = m[2] != null ? +m[2] : m[3] != null ? +m[3] : /半/.test(m[0]) ? 30 : 0;
    if (h > 24 || mi > 59) continue;
    times.push(`${pad(h)}:${pad(mi)}`);
    if (times.length === 2) break;
  }
  return { date: `${y}-${pad(mo)}-${pad(da)}`, start: times[0] || null, end: times[1] || null };
}

// 決まった日の「カレンダーに追加」。Google の住所と、iPhone・Outlook 用の .ics の中身。日付が読めなければ null
export function calendarOf({ id, title, label, note, minutes = 60, base, url }) {
  const slot = parseSlot(label, base);
  if (!slot) return null;
  const [y, mo, d] = slot.date.split("-").map(Number);
  const utc = (t) => { const x = new Date(t); return `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}T${pad(x.getUTCHours())}${pad(x.getUTCMinutes())}00Z`; };
  const day = (t) => { const x = new Date(t); return `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}`; };
  let s, e, allDay = false;
  if (slot.start) {
    const [h, mi] = slot.start.split(":").map(Number);
    s = Date.UTC(y, mo - 1, d, h - 9, mi);
    if (slot.end) {
      const [h2, m2] = slot.end.split(":").map(Number);
      e = Date.UTC(y, mo - 1, d, h2 - 9, m2);
      if (e <= s) e += 86400e3; // 日をまたぐ
    } else e = s + Math.max(5, Number(minutes) || 60) * 60e3;
  } else { allDay = true; s = Date.UTC(y, mo - 1, d); e = s + 86400e3; }
  const details = [note, url].filter(Boolean).join("\n");
  const g = new URL("https://calendar.google.com/calendar/render");
  g.searchParams.set("action", "TEMPLATE");
  g.searchParams.set("text", title);
  g.searchParams.set("dates", allDay ? `${day(s)}/${day(e)}` : `${utc(s)}/${utc(e)}`);
  if (details) g.searchParams.set("details", details);
  g.searchParams.set("ctz", "Asia/Tokyo");
  const ie = (t) => String(t ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//shia2n//chousei-kun//JA", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:chousei-${id}@lp.shia2n.jp`, `DTSTAMP:${utc(Date.now())}`,
    allDay ? `DTSTART;VALUE=DATE:${day(s)}` : `DTSTART:${utc(s)}`, allDay ? `DTEND;VALUE=DATE:${day(e)}` : `DTEND:${utc(e)}`,
    `SUMMARY:${ie(title)}`, details ? `DESCRIPTION:${ie(details)}` : "", url ? `URL:${url}` : "", "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n") + "\r\n";
  return { google: g.toString(), ics, all_day: allDay };
}

// 候補ごとの ○△× の数と、○ がいちばん多い候補（並んだら △ の多いほう。○ が 0 なら印なし）
export function tally(options, answers) {
  const counts = {};
  for (const o of options) counts[o.id] = { o: 0, t: 0, x: 0 };
  for (const a of answers) {
    if (a.hidden) continue;
    const m = a.marks || {};
    for (const o of options) if (MARKS.includes(m[o.id])) counts[o.id][m[o.id]]++;
  }
  let top = null;
  for (const o of options) {
    const c = counts[o.id];
    if (c.o === 0) continue;
    if (!top || c.o > top.o || (c.o === top.o && c.t > top.t)) top = c;
  }
  const best = top ? options.filter((o) => counts[o.id].o === top.o && counts[o.id].t === top.t).map((o) => o.id) : [];
  return { counts, best };
}

export function statusOf(row, now = Date.now()) {
  if (row.archived) return "archived";
  if (row.decided_option) return "decided";
  if (row.deadline && Date.parse(row.deadline) <= now) return "closed";
  return "open";
}
export const STATUS_LABEL = { open: "受付中", closed: "締め切り後", decided: "決定済み", archived: "しまったもの" };

export function noticeText({ title, label, note, url }) {
  return [`【${title}】日程が決まりました`, `日時：${label}`, note || "", "ご回答ありがとうございました。", url ? `詳しくはこちら：${url}` : ""].filter(Boolean).join("\n");
}

export function makeChousei({ db, logInbound, pagesOrigin = () => "https://lp.shia2n.jp", labOrigin = () => "https://lab.shia2n.jp", mail = null, fallbackTo = async () => "" }) {
  const trim = (s) => String(s || "").replace(/[/]+$/, "");
  const answerUrl = (env, token) => `${trim(pagesOrigin(env))}/c/${token}`;
  const adminUrl = (env, id) => `${trim(labOrigin(env))}/admin#chousei/${id}`;
  const log = (env, req, res = { ok: true }, st = 200) => logInbound(env, "chousei", req, res, st);

  async function one(env, id) {
    if (!UUID_RE.test(String(id || ""))) return null;
    const [r] = await db(env, "GET", `${T}?select=*&id=eq.${id}`);
    return r || null;
  }
  async function byToken(env, token) {
    if (!TOKEN_RE.test(String(token || ""))) return null;
    const [r] = await db(env, "GET", `${T}?select=*&token=eq.${token}`);
    return r && !r.archived ? r : null;
  }
  async function answersOf(env, id) {
    return await db(env, "GET", `${A}?select=id,name,comment,marks,hidden,created_at,updated_at&chousei_id=eq.${id}&order=created_at.asc`) || [];
  }

  // 入力を表の行へ（作るときと編集で同じ）。prev は編集の前の行
  function shape(b, prev = null) {
    const row = {};
    if (!prev || "title" in b) { row.title = oneLine(b.title, 120); if (!row.title) return { ok: false, error: "need_title" }; }
    if ("memo" in b) row.memo = clean(b.memo, 1000);
    if (!prev || "options_text" in b) {
      row.options = splitOptions(b.options_text, prev ? prev.options : []);
      if (!row.options.length) return { ok: false, error: "need_options" };
      if (row.options.length > MAX_OPTIONS) return { ok: false, error: "too_many_options" };
      if (prev && prev.decided_option && !row.options.some((o) => o.id === prev.decided_option)) return { ok: false, error: "decided_option_removed" };
    }
    if ("deadline" in b) { const d = parseDeadline(b.deadline); if (d === undefined) return { ok: false, error: "bad_deadline" }; row.deadline = d; }
    if ("minutes" in b && b.minutes !== "" && b.minutes != null) {
      const m = Math.round(Number(String(b.minutes).normalize("NFKC")));
      if (!Number.isFinite(m) || m < 5 || m > 1440) return { ok: false, error: "bad_minutes" };
      row.minutes = m;
    }
    if ("note" in b) row.note = clean(b.note, 500);
    if ("notify" in b) row.notify = b.notify !== false && b.notify !== "false";
    if ("notify_to" in b) {
      const t = String(b.notify_to ?? "").trim().toLowerCase();
      if (t && !EMAIL_RE.test(t)) return { ok: false, error: "bad_notify_to" };
      row.notify_to = t;
    }
    return { ok: true, row };
  }

  function view(env, r, answers, { admin = false } = {}) {
    const st = statusOf(r);
    const visible = answers.filter((a) => !a.hidden);
    const { counts, best } = tally(r.options, visible);
    const dec = r.decided_option ? r.options.find((o) => o.id === r.decided_option) : null;
    const url = answerUrl(env, r.token);
    const cal = dec ? calendarOf({ id: r.id, title: r.title, label: dec.label, note: r.note, minutes: r.minutes, base: r.created_at, url }) : null;
    const out = {
      ok: true, title: r.title, memo: r.memo || "", options: r.options.map((o) => ({ id: o.id, label: o.label })),
      deadline: r.deadline || null, deadline_label: r.deadline ? jstLabel(r.deadline) : "", status: st === "archived" ? "closed" : st,
      counts, best,
      decided: dec ? { id: dec.id, label: dec.label, note: r.note || "", google: cal ? cal.google : null, ics: !!cal } : null,
      answers: (admin ? answers : visible).map((a) => ({ id: a.id, name: a.name, comment: a.comment || "", marks: a.marks || {}, updated_at: a.updated_at, ...(admin ? { hidden: !!a.hidden, created_at: a.created_at } : {}) })),
    };
    if (admin) {
      Object.assign(out, {
        id: r.id, status: st, status_label: STATUS_LABEL[st], archived: !!r.archived, minutes: r.minutes, note: r.note || "",
        options_text: r.options.map((o) => o.label).join("\n"), url, admin_url: adminUrl(env, r.id), created_at: r.created_at, updated_at: r.updated_at,
        decided_at: r.decided_at || null, notice: dec ? noticeText({ title: r.title, label: dec.label, note: r.note, url }) : "",
        notify: r.notify !== false, notify_to: r.notify_to || "",
      });
    }
    return out;
  }

  // ---------- シアニン用の画面（呼ぶ側で requireAdmin） ----------
  async function list(env, { status = "" } = {}) {
    const rows = await db(env, "GET", `${T}?select=id,token,title,options,deadline,decided_option,archived,created_at,updated_at&order=created_at.desc&limit=300`) || [];
    const ids = rows.map((r) => r.id);
    const ans = ids.length ? await db(env, "GET", `${A}?select=chousei_id&hidden=eq.false&chousei_id=in.(${ids.join(",")})`) || [] : [];
    const n = {};
    for (const a of ans) n[a.chousei_id] = (n[a.chousei_id] || 0) + 1;
    const counts = { open: 0, closed: 0, decided: 0, archived: 0 };
    const items = rows.map((r) => {
      const st = statusOf(r);
      counts[st]++;
      const dec = r.decided_option ? r.options.find((o) => o.id === r.decided_option) : null;
      return { id: r.id, title: r.title, options: r.options.length, answers: n[r.id] || 0, deadline: r.deadline, deadline_label: r.deadline ? jstLabel(r.deadline) : "",
        status: st, status_label: STATUS_LABEL[st], decided_label: dec ? dec.label : "", created_at: r.created_at, url: answerUrl(env, r.token) };
    });
    const shown = status ? items.filter((x) => x.status === status) : items.filter((x) => x.status !== "archived");
    return { ok: true, items: shown, counts, total: items.length - counts.archived };
  }
  async function get(env, id) {
    const r = await one(env, id);
    if (!r) return { ok: false, error: "not_found" };
    const out = view(env, r, await answersOf(env, r.id), { admin: true });
    out.notify_to_effective = await recipient(env, r);
    return out;
  }
  async function create(env, b, actor) {
    const s = shape(b || {});
    if (!s.ok) return s;
    const id = crypto.randomUUID(), now = new Date().toISOString();
    const row = { id, token: randomHex(16), memo: "", deadline: null, minutes: 60, note: "", notify: true, notify_to: "", ...s.row, created_at: now, updated_at: now, created_by: String(actor || "").slice(0, 200) };
    await db(env, "POST", T, [row], "return=minimal");
    await log(env, { kind: "create", chousei_id: id, title: row.title, options: row.options.length, by: actor || null });
    return { ok: true, id, url: answerUrl(env, row.token), admin_url: adminUrl(env, id) };
  }
  async function save(env, b, actor) {
    const r = await one(env, b && b.id);
    if (!r) return { ok: false, error: "not_found" };
    const s = shape(b, r);
    if (!s.ok) return s;
    await db(env, "PATCH", `${T}?id=eq.${r.id}`, { ...s.row, updated_at: new Date().toISOString() }, "return=minimal");
    await log(env, { kind: "save", chousei_id: r.id, fields: Object.keys(s.row), by: actor || null });
    return { ok: true, id: r.id };
  }
  // 決める（option_id）・取り消す（option_id が null か空）
  async function decide(env, b, actor) {
    const r = await one(env, b && b.id);
    if (!r) return { ok: false, error: "not_found" };
    const oid = b.option_id ? String(b.option_id) : null;
    if (oid && !r.options.some((o) => o.id === oid)) return { ok: false, error: "bad_option" };
    const patch = { decided_option: oid, decided_at: oid ? new Date().toISOString() : null, updated_at: new Date().toISOString() };
    if ("note" in b) patch.note = clean(b.note, 500);
    await db(env, "PATCH", `${T}?id=eq.${r.id}`, patch, "return=minimal");
    const label = oid ? r.options.find((o) => o.id === oid).label : null;
    await log(env, { kind: oid ? "decide" : "undecide", chousei_id: r.id, option: label, by: actor || null });
    return { ok: true, id: r.id, decided: label };
  }
  async function archive(env, b, actor) {
    const r = await one(env, b && b.id);
    if (!r) return { ok: false, error: "not_found" };
    const on = b.archived !== false;
    await db(env, "PATCH", `${T}?id=eq.${r.id}`, { archived: on, updated_at: new Date().toISOString() }, "return=minimal");
    await log(env, { kind: on ? "archive" : "unarchive", chousei_id: r.id, by: actor || null });
    return { ok: true, id: r.id, archived: on };
  }
  // いたずらの回答を隠す・戻す（消さない）
  async function hideAnswer(env, b, actor) {
    if (!UUID_RE.test(String(b && b.answer_id || ""))) return { ok: false, error: "not_found" };
    const [a] = await db(env, "GET", `${A}?select=id,chousei_id,name&id=eq.${b.answer_id}`);
    if (!a) return { ok: false, error: "not_found" };
    const on = b.hidden !== false;
    await db(env, "PATCH", `${A}?id=eq.${a.id}`, { hidden: on }, "return=minimal");
    await log(env, { kind: on ? "hide_answer" : "show_answer", chousei_id: a.chousei_id, name: a.name, by: actor || null });
    return { ok: true, answer_id: a.id, hidden: on };
  }

  // ---------- 公式サイトの 1 枚（ログインなし） ----------
  async function publicView(env, token) {
    const r = await byToken(env, token);
    if (!r) return { ok: false, error: "not_found" };
    return view(env, r, await answersOf(env, r.id));
  }
  // 答える（新しく）・直す（answer_id と edit_key）。返事の edit_key はその端末だけが持つ
  async function answer(env, token, b) {
    const r = await byToken(env, token);
    if (!r) return { ok: false, error: "not_found" };
    if (statusOf(r) !== "open") return { ok: false, error: "closed" };
    b = b || {};
    const name = oneLine(b.name, 40);
    if (!name) return { ok: false, error: "need_name" };
    const comment = oneLine(b.comment, 200);
    const given = b.marks && typeof b.marks === "object" && !Array.isArray(b.marks) ? b.marks : {};
    const marks = {};
    for (const o of r.options) {
      const v = given[o.id];
      if (!MARKS.includes(v)) return { ok: false, error: "need_marks", option_id: o.id };
      marks[o.id] = v;
    }
    const now = new Date().toISOString();
    if (b.answer_id) {
      if (!UUID_RE.test(String(b.answer_id)) || !KEY_RE.test(String(b.edit_key || ""))) return { ok: false, error: "bad_key" };
      const [a] = await db(env, "GET", `${A}?select=id,edit_hash,hidden&id=eq.${b.answer_id}&chousei_id=eq.${r.id}`);
      if (!a || a.hidden) return { ok: false, error: "not_found" };
      if (a.edit_hash !== await sha256Hex(b.edit_key)) return { ok: false, error: "bad_key" };
      await db(env, "PATCH", `${A}?id=eq.${a.id}`, { name, comment, marks, updated_at: now }, "return=minimal");
      await log(env, { kind: "edit", chousei_id: r.id, name });
      return { ok: true, answer_id: a.id, notify: "edit" };
    }
    const have = await db(env, "GET", `${A}?select=id&chousei_id=eq.${r.id}`) || [];
    if (have.length >= MAX_ANSWERS) { await log(env, { kind: "full", chousei_id: r.id }, { ok: false }, 409); return { ok: false, error: "full" }; }
    const key = randomHex(16), id = crypto.randomUUID();
    await db(env, "POST", A, [{ id, chousei_id: r.id, name, comment, marks, edit_hash: await sha256Hex(key), hidden: false, created_at: now, updated_at: now }], "return=minimal");
    await log(env, { kind: "answer", chousei_id: r.id, name });
    return { ok: true, answer_id: id, edit_key: key, notify: "answer" };
  }

  // ---------- 回答のメール通知（2026-12-05） ----------
  async function recipient(env, r) {
    if (r.notify_to && EMAIL_RE.test(r.notify_to)) return r.notify_to;
    if (EMAIL_RE.test(String(r.created_by || ""))) return String(r.created_by).toLowerCase();
    const f = String(await fallbackTo(env).catch(() => "") || "").trim().toLowerCase();
    return EMAIL_RE.test(f) ? f : "";
  }
  // 答えた・直した直後に呼ぶ（呼ぶ側は ctx.waitUntil で返事のあとに回す）。送れなくても回答はもう保存されている
  async function notifyAnswer(env, token, answerId, kind = "answer") {
    try {
      const r = await byToken(env, token);
      if (!r || r.notify === false || !mail) return { ok: true, skipped: !r ? "not_found" : r.notify === false ? "off" : "no_mail" };
      const to = await recipient(env, r);
      if (!to) { await log(env, { kind: "notify_mail", chousei_id: r.id, sent: false, error: "no_recipient" }, { ok: false }, 500); return { ok: false, error: "no_recipient" }; }
      const answers = (await answersOf(env, r.id)).filter((a) => !a.hidden);
      const a = answers.find((x) => x.id === answerId);
      if (!a) return { ok: true, skipped: "no_answer" };
      const m = mailOf(env, r, a, answers, kind);
      const res = await mail(env, { to, subject: m.subject, text: m.text });
      await log(env, { kind: "notify_mail", chousei_id: r.id, name: a.name, to, sent: !!(res && res.ok), error: res && !res.ok ? res.error : null }, res && res.ok ? { ok: true } : { ok: false }, res && res.ok ? 200 : 500);
      return res && res.ok ? { ok: true, to } : { ok: false, error: (res && res.error) || "send_failed" };
    } catch (e) {
      await log(env, { kind: "notify_mail", sent: false, error: String(e && e.message || e).slice(0, 200) }, { ok: false }, 500).catch(() => {});
      return { ok: false, error: "send_failed" };
    }
  }
  function mailOf(env, r, a, answers, kind) {
    const { counts, best } = tally(r.options, answers);
    const lines = r.options.map((o) => `${o.label}：${MARK_LABEL[a.marks[o.id]] || "－"}`);
    const top = best.length ? best.map((id) => { const o = r.options.find((x) => x.id === id); const c = counts[id]; return `${o.label}（○ ${c.o}・△ ${c.t}・× ${c.x}）`; }).join("\n") : "まだ ○ の付いた日はありません";
    const did = kind === "edit" ? "回答を編集しました" : "回答しました";
    return {
      subject: `【調整くん】${a.name} さんが${did}｜${r.title}`,
      text: [`「${r.title}」に ${a.name} さんが${did}。`, "", `▼ ${a.name} さんの回答`, ...lines, a.comment ? `コメント：${a.comment}` : "",
        "", `▼ いまの集まり具合（回答 ${answers.length} 人）`, "○ がいちばん多い日：", top, r.deadline ? `回答の締め切り：${jstLabel(r.deadline)}` : "",
        "", "▼ 回答を見る・決める（主催者用・ログインが要ります）", adminUrl(env, r.id), "", "このメールは、調整くんの「回答をメールで知らせる」がオンの調整で届きます。"].filter((x, i, arr) => x !== "" || (arr[i - 1] !== "" && i > 0)).join("\n"),
    };
  }
  async function ics(env, token) {
    const r = await byToken(env, token);
    if (!r || !r.decided_option) return null;
    const dec = r.options.find((o) => o.id === r.decided_option);
    const cal = dec ? calendarOf({ id: r.id, title: r.title, label: dec.label, note: r.note, minutes: r.minutes, base: r.created_at, url: answerUrl(env, r.token) }) : null;
    return cal ? cal.ics : null;
  }
  async function pageMeta(env, token) {
    const r = await byToken(env, token);
    return r ? { title: r.title } : null;
  }

  return { list, get, create, save, decide, archive, hideAnswer, publicView, answer, ics, pageMeta, notifyAnswer, mailOf };
}

// ---------- 公式サイトの 1 枚の HTML（中身は画面の中で /api/p/chousei/<token> を読んで描く） ----------
const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export function chouseiPageHtml({ siteName = "シアニン", title = "日程調整", token }) {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="strict-origin-when-cross-origin">
<title>${escHtml(title)}｜日程調整</title>
<meta property="og:title" content="${escHtml(title)}｜日程調整"><meta property="og:description" content="ご都合のよい日に ○・△・× を付けてください。ログインや登録は要りません。">
<style>${CHOUSEI_CSS}</style></head><body>
<a class="skip" href="#main">本文へ移動</a>
<header class="sh"><div><span class="logo">${escHtml(siteName)}</span><span class="kind">日程調整</span></div></header>
<main id="main" tabindex="-1" class="cw"><p class="lead">読み込んでいます…</p></main>
<div id="live" class="sr" role="status" aria-live="polite"></div>
<footer class="bf"><div><span>${escHtml(siteName)}</span><a href="https://lab.shia2n.jp/legal/privacy">プライバシーポリシー</a><span>© 株式会社Best Life Consulting</span></div></footer>
<script>var __name=window.__name||function(f){return f};(${chouseiClient.toString()})(${JSON.stringify({ token }).replace(/</g, "\\u003c")});</script>
</body></html>`;
}

const CHOUSEI_CSS = `[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0;background:#fcfbf8;color:#1a1a1a;font-family:"Noto Sans JP","Hiragino Kaku Gothic ProN",sans-serif;line-height:1.7;font-size:16px}
a{color:#1a1a1a}:focus-visible{outline:3px solid #1a1a1a;outline-offset:3px}@media (prefers-reduced-motion: reduce){*{transition:none!important}}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.skip{position:absolute;left:8px;top:-60px;background:#1a1a1a;color:#fff;padding:8px 16px;border-radius:8px;z-index:30}.skip:focus{top:8px}
.sh{border-bottom:1px solid #d9d6cf;background:#fff}.sh>div{max-width:960px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;gap:12px}
.sh .logo{font-weight:700;font-size:20px;letter-spacing:.04em}.sh .kind{font-size:13px;color:#555;border-left:1px solid #d9d6cf;padding-left:12px}
.cw{max-width:960px;margin:0 auto;padding:24px 20px 64px}
h1{font-size:26px;line-height:1.4;margin:0 0 8px}h2{font-size:20px;margin:40px 0 12px}
.lead{color:#555;margin:0 0 8px}.memo{white-space:pre-wrap;background:#fff;border:1px solid #d9d6cf;border-radius:12px;padding:12px 16px;margin:12px 0}
.meta{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:14px;color:#444;margin:8px 0}.pill{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:2px 12px;font-size:13px;font-weight:700;background:#f3f1eb}
.pill.open{background:#e7f6ec;color:#14532d}.pill.closed{background:#f3f1eb;color:#444}.pill.decided{background:#1a1a1a;color:#fff}
.dec{border:2px solid #1a1a1a;border-radius:14px;background:#fff;padding:20px;margin:20px 0}.dec .k{font-size:14px;font-weight:700;color:#555;margin:0}.dec .v{font-size:24px;font-weight:800;margin:4px 0 8px}.dec .n{white-space:pre-wrap;margin:0 0 12px}
.btns{display:flex;flex-wrap:wrap;gap:8px}.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 18px;border-radius:8px;border:1px solid #8a867d;background:#fff;color:#1a1a1a;font:inherit;font-size:15px;font-weight:700;text-decoration:none;cursor:pointer}
.btn.pri{background:#1a1a1a;border-color:#1a1a1a;color:#fff}.btn.sm{min-height:36px;padding:0 12px;font-size:14px}
.seg{display:inline-flex;border:1px solid #8a867d;border-radius:8px;overflow:hidden;margin:4px 0 8px}.seg button{border:0;background:#fff;font:inherit;font-size:14px;padding:0 14px;min-height:40px;cursor:pointer;color:#1a1a1a}.seg button+button{border-left:1px solid #8a867d}.seg button[aria-pressed=true]{background:#1a1a1a;color:#fff;font-weight:700}
.tw{overflow-x:auto;background:#fff;border:1px solid #d9d6cf;border-radius:12px}table{border-collapse:collapse;width:100%;font-size:15px}
th,td{padding:10px 12px;border-bottom:1px solid #e6e2da;text-align:center;white-space:nowrap}th{font-size:13px;color:#555;background:#f7f5f0;font-weight:700}tr:last-child td{border-bottom:0}
th.opt,td.opt{text-align:left;position:sticky;left:0;background:#fff;z-index:1;white-space:normal;min-width:170px;max-width:260px}th.opt{background:#f7f5f0}
td.num{font-variant-numeric:tabular-nums;color:#333}td.num.o{font-weight:800}
tr.best td{background:#fff8e6}tr.best td.opt{background:#fff8e6}tr.picked td,tr.picked td.opt{background:#eef6ff}
.tag{display:inline-block;font-size:12px;font-weight:700;border-radius:6px;padding:0 6px;margin-left:6px;vertical-align:middle;background:#c8102e;color:#fff}.tag.dk{background:#1a1a1a}
th.me,td.me{background:#fffbea}.mk{font-size:18px;font-weight:700}.mk.x{color:#777}
.cm{list-style:none;padding:0;margin:12px 0 0}.cm li{padding:8px 0;border-bottom:1px solid #e6e2da;font-size:14px}.cm b{margin-right:8px}
.mine{background:#fff;border:1px solid #d9d6cf;border-radius:12px;padding:14px 16px;margin:16px 0;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
form.af{background:#fff;border:1px solid #d9d6cf;border-radius:14px;padding:20px;margin:12px 0}
.lb{display:block;font-weight:700;margin:12px 0 4px}.af input[type=text],.af textarea{width:100%;font:inherit;font-size:16px;padding:10px 12px;border:1px solid #8a867d;border-radius:8px;background:#fff}
fieldset.op{border:0;border-bottom:1px solid #eee;margin:0;padding:10px 0;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}fieldset.op legend{float:left;font-weight:600;min-width:200px;flex:1 1 200px;padding:0}
.rg{display:inline-flex;gap:6px}.rg label{position:relative}.rg input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}
.rg span{display:inline-flex;align-items:center;justify-content:center;min-width:56px;min-height:44px;border:1px solid #8a867d;border-radius:8px;background:#fff;font-size:20px;font-weight:700}
.rg input:checked+span{background:#1a1a1a;color:#fff;border-color:#1a1a1a}.rg input:focus-visible+span{outline:3px solid #1a1a1a;outline-offset:2px}
fieldset.miss legend{color:#c8102e}fieldset.miss .rg span{border-color:#c8102e}
.hint{font-size:13px;color:#555;margin:8px 0 0}.err{color:#c8102e;font-weight:700;margin:8px 0}.ok{color:#14532d;font-weight:700;margin:8px 0}
.bf{border-top:1px solid #d9d6cf;margin-top:40px}.bf>div{max-width:960px;margin:0 auto;padding:16px 20px;display:flex;flex-wrap:wrap;gap:8px 20px;font-size:13px;color:#555}.bf a{color:#555}
@media (max-width:640px){h1{font-size:22px}.dec .v{font-size:20px}th.opt,td.opt{min-width:140px}fieldset.op legend{min-width:100%}}`;

// 画面の中で動く部分（toString で 1 枚に埋め込む。外の名前を使わない）
function chouseiClient(cfg) {
  var T = cfg.token, KEY = "chousei:" + T;
  var MK = { o: "○", t: "△", x: "×" }, MKN = { o: "参加できる", t: "未定", x: "参加できない" };
  var S = null, mine = null, editing = false, sortBy = "order", formOpen = false;
  var main = document.getElementById("main"), live = document.getElementById("live");
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function say(t) { live.textContent = ""; setTimeout(function () { live.textContent = t; }, 30); }
  function readMine() { try { var v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && v.id && v.key ? v : null; } catch (e) { return null; } }
  function writeMine(v) { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) { /* 覚えられなくても答えられる */ } }
  var ERR = {
    need_name: "お名前を入れてください", need_marks: "○・△・× をまだ選んでいない日があります", closed: "受付は終わっています",
    full: "回答の数がいっぱいになりました。主催者にご連絡ください", too_many: "短い時間に何度も送られました。1 分ほど待ってからもう一度お試しください",
    bad_key: "この端末からは、この回答を編集できません", not_found: "この日程調整は見つかりませんでした。住所をお確かめください",
  };
  function load(after) {
    mine = readMine();
    fetch("/api/p/chousei/" + T, { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return { ok: false, error: "net" }; }).then(function (j) {
      if (!j.ok) { main.innerHTML = '<h1>日程調整</h1><p class="err">' + esc(ERR[j.error] || "読み込めませんでした。少し待ってから開き直してください") + "</p>"; return; }
      S = j;
      if (mine && !S.answers.some(function (a) { return a.id === mine.id; })) { mine = null; writeMine(null); }
      if (S.status !== "open") { editing = false; formOpen = false; }
      render();
      if (after) after();
    });
  }
  function myAnswer() { return mine && S.answers.filter(function (a) { return a.id === mine.id; })[0]; }
  function rows() {
    var list = S.options.slice();
    if (sortBy === "o") list.sort(function (a, b) { var x = S.counts[a.id], y = S.counts[b.id]; return (y.o - x.o) || (y.t - x.t); });
    return list;
  }
  function table() {
    var me = myAnswer();
    var people = S.answers;
    var head = '<tr><th class="opt" scope="col">候補日</th><th scope="col"><span aria-hidden="true">○</span><span class="sr">参加できる人数</span></th><th scope="col"><span aria-hidden="true">△</span><span class="sr">未定の人数</span></th><th scope="col"><span aria-hidden="true">×</span><span class="sr">参加できない人数</span></th>' +
      people.map(function (a) { return '<th scope="col"' + (me && a.id === me.id ? ' class="me"' : "") + ">" + esc(a.name) + (me && a.id === me.id ? "（あなた）" : "") + "</th>"; }).join("") + "</tr>";
    var body = rows().map(function (o) {
      var c = S.counts[o.id], best = S.best.indexOf(o.id) >= 0, picked = S.decided && S.decided.id === o.id;
      return '<tr class="' + (picked ? "picked" : best ? "best" : "") + '"><th class="opt" scope="row">' + esc(o.label) + (picked ? '<span class="tag dk">決定</span>' : best ? '<span class="tag">◎ ○が最多</span>' : "") + "</th>" +
        '<td class="num o">' + c.o + '</td><td class="num">' + c.t + '</td><td class="num">' + c.x + "</td>" +
        people.map(function (a) { var m = a.marks[o.id]; return "<td" + (me && a.id === me.id ? ' class="me"' : "") + '><span class="mk ' + (m || "") + '" aria-label="' + esc(m ? MKN[m] : "未回答") + '">' + (m ? MK[m] : "－") + "</span></td>"; }).join("") + "</tr>";
    }).join("");
    var cm = people.filter(function (a) { return a.comment; });
    return '<div class="seg" role="group" aria-label="並べ方"><button type="button" data-sort="order" aria-pressed="' + (sortBy === "order") + '">候補の順</button><button type="button" data-sort="o" aria-pressed="' + (sortBy === "o") + '">○が多い順</button></div>' +
      '<div class="tw"><table><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>" +
      (people.length ? "" : '<p class="hint">まだ回答はありません。</p>') +
      (cm.length ? '<ul class="cm">' + cm.map(function (a) { return "<li><b>" + esc(a.name) + "</b>" + esc(a.comment) + "</li>"; }).join("") + "</ul>" : "");
  }
  function form() {
    var me = editing ? myAnswer() : null;
    return '<form class="af" id="af" novalidate><h2 style="margin-top:0">' + (me ? "回答を編集" : "回答する") + "</h2>" +
      '<label class="lb" for="a-name">お名前（必須）</label><input type="text" id="a-name" maxlength="40" autocomplete="name" value="' + esc(me ? me.name : "") + '">' +
      '<p class="lb" id="a-mk">ご都合（○ 参加できる・△ 未定・× 参加できない）</p>' +
      S.options.map(function (o) {
        var v = me ? me.marks[o.id] : "";
        return '<fieldset class="op" data-oid="' + esc(o.id) + '"><legend>' + esc(o.label) + '</legend><span class="rg">' +
          ["o", "t", "x"].map(function (k) { return '<label><input type="radio" name="m-' + esc(o.id) + '" value="' + k + '"' + (v === k ? " checked" : "") + ' aria-label="' + esc(o.label + "：" + MKN[k]) + '"><span aria-hidden="true">' + MK[k] + "</span></label>"; }).join("") + "</span></fieldset>";
      }).join("") +
      '<label class="lb" for="a-cm">コメント（任意）</label><textarea id="a-cm" rows="2" maxlength="200">' + esc(me ? me.comment : "") + "</textarea>" +
      '<p class="err" id="a-err" hidden></p><div class="btns" style="margin-top:12px"><button class="btn pri" type="submit">' + (me ? "編集を保存" : "回答する") + "</button>" +
      (me || formOpen ? '<button class="btn" type="button" id="a-cancel">キャンセル</button>' : "") + "</div>" +
      '<p class="hint">ログインや登録は要りません。この端末で開き直すと、ご自分の回答を編集できます。⌘／Ctrl＋Enter でも送れます。</p></form>';
  }
  function render() {
    var me = myAnswer();
    var st = S.status;
    var pill = st === "decided" ? '<span class="pill decided">決定しました</span>' : st === "closed" ? '<span class="pill closed">受付は終わりました</span>' : '<span class="pill open">受付中</span>';
    var dec = S.decided ? '<section class="dec" aria-labelledby="d-h"><p class="k" id="d-h">日程が決まりました</p><p class="v">' + esc(S.decided.label) + "</p>" +
      (S.decided.note ? '<p class="n">' + esc(S.decided.note) + "</p>" : "") +
      (S.decided.google ? '<div class="btns"><a class="btn pri" href="' + esc(S.decided.google) + '" target="_blank" rel="noopener">Google カレンダーに追加 ↗</a>' + (S.decided.ics ? '<a class="btn" href="/c/' + T + '/ics" download="schedule.ics">iPhone・Outlook のカレンダーに追加</a>' : "") + "</div>" : "") + "</section>" : "";
    var showForm = st === "open" && (editing || formOpen || !me);
    var mineBox = st === "open" && me && !editing ? '<div class="mine"><span>あなたの回答（' + esc(me.name) + "）：" +
      ["o", "t", "x"].map(function (k) { return MK[k] + " " + S.options.filter(function (o) { return me.marks[o.id] === k; }).length; }).join("・") + "</span>" +
      '<button class="btn sm pri" type="button" id="m-edit">編集</button>' + (formOpen ? "" : '<button class="btn sm" type="button" id="m-add">別の人の回答を追加</button>') + "</div>" : "";
    main.innerHTML = "<h1>" + esc(S.title) + "</h1>" + '<div class="meta">' + pill + (S.deadline_label ? "<span>回答の締め切り：" + esc(S.deadline_label) + "</span>" : "") + "<span>回答 " + S.answers.length + " 人</span></div>" +
      (S.memo ? '<div class="memo">' + esc(S.memo) + "</div>" : "") + dec + mineBox + (showForm ? form() : "") +
      '<h2 id="h-res">' + (S.decided ? "みなさんの回答" : "回答の一覧") + "</h2>" + table();
    wire();
  }
  function wire() {
    Array.prototype.forEach.call(main.querySelectorAll("[data-sort]"), function (b) { b.addEventListener("click", function () { sortBy = b.getAttribute("data-sort"); render(); var x = main.querySelector('[data-sort="' + sortBy + '"]'); if (x) x.focus(); }); });
    var ed = document.getElementById("m-edit"); if (ed) ed.addEventListener("click", function () { editing = true; formOpen = false; render(); document.getElementById("a-name").focus(); });
    var ad = document.getElementById("m-add"); if (ad) ad.addEventListener("click", function () { editing = false; formOpen = true; render(); document.getElementById("a-name").focus(); });
    var cn = document.getElementById("a-cancel"); if (cn) cn.addEventListener("click", function () { var wasEdit = editing; editing = false; formOpen = false; render(); var b = document.getElementById(wasEdit ? "m-edit" : "m-add"); if (b) b.focus(); });
    var f = document.getElementById("af"); if (!f) return;
    f.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
      if (e.metaKey || e.ctrlKey) { e.preventDefault(); submit(); return; }
      if (e.target && e.target.tagName === "INPUT") e.preventDefault(); // 名前の欄の Enter では送らない（変換の確定と区別するため）
    });
    f.addEventListener("submit", function (e) { e.preventDefault(); submit(); });
  }
  var sending = false;
  function submit() {
    if (sending) return;
    var err = document.getElementById("a-err"); err.hidden = true;
    Array.prototype.forEach.call(main.querySelectorAll("fieldset.miss"), function (x) { x.classList.remove("miss"); });
    var name = document.getElementById("a-name").value.trim();
    if (!name) { show("need_name"); document.getElementById("a-name").focus(); return; }
    var marks = {}, miss = null;
    S.options.forEach(function (o) {
      var c = main.querySelector('input[name="m-' + o.id + '"]:checked');
      if (c) marks[o.id] = c.value; else { var fs = main.querySelector('fieldset[data-oid="' + o.id + '"]'); fs.classList.add("miss"); if (!miss) miss = fs; }
    });
    if (miss) { show("need_marks", miss.querySelector("legend").textContent); miss.querySelector("input").focus(); return; }
    var me = editing ? myAnswer() : null;
    var body = { name: name, comment: document.getElementById("a-cm").value, marks: marks };
    if (me && mine) { body.answer_id = mine.id; body.edit_key = mine.key; }
    sending = true;
    fetch("/api/p/chousei/" + T, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).catch(function () { return { ok: false, error: "net" }; }).then(function (j) {
        sending = false;
        if (!j.ok) {
          if (j.error === "need_marks" && j.option_id) { var fs = main.querySelector('fieldset[data-oid="' + j.option_id + '"]'); if (fs) { fs.classList.add("miss"); fs.querySelector("input").focus(); } }
          if (j.error === "closed") { load(function () { say(ERR.closed); }); return; }
          show(j.error); return;
        }
        // 「別の人の回答を追加」で送ったときは、この端末の「あなた」を前のまま残す
        if (j.edit_key && !(formOpen && mine)) writeMine({ id: j.answer_id, key: j.edit_key });
        var was = editing; editing = false; formOpen = false;
        load(function () { var t = was ? "回答を編集しました" : "回答しました。ありがとうございます"; say(t); var h = document.getElementById("h-res"); var p = document.createElement("p"); p.className = "ok"; p.textContent = t; main.insertBefore(p, main.querySelector(".mine") || h); });
      });
  }
  function show(code, extra) {
    var err = document.getElementById("a-err");
    var t = (ERR[code] || "送れませんでした。少し待ってからもう一度お試しください") + (extra ? "（" + extra + "）" : "");
    err.textContent = t; err.hidden = false; say(t);
  }
  load();
}
