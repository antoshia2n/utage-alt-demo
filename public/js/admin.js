import { getClient, api as apiRaw, esc, fmtTime, SOURCE_LABEL, EVENT_LABEL, authImage, noticeHtml } from "/js/common.js";
import { correctionHtml, wireNotes } from "/js/correction.js";
import { makeBlueprint } from "/js/blueprint.js";
import { mountSite } from "/js/site.js";
import { mountRecordings } from "/js/recordings.js";
import { mountMedia } from "/js/media.js";
import { mountResults } from "/js/results.js";
import { mountSkillShelf } from "/js/skillshelf.js";
import { mountContracts } from "/js/contracts.js";
import { mountChousei } from "/js/chousei.js";
import { mountWeb } from "/js/web.js";
import { mountChat } from "/js/chat.js";
import { pickMedia } from "/js/mediapick.js";
import { mountUtageCopy } from "/js/utagecopy.js";
import { initGuide, setViewGuide } from "/js/guide.js";
import { watchEdges, revealSelected } from "/js/fbar-edges.js";

// ムダ 12（2026-10-29）：フォーム・人の項目・ページ・配信の一覧は、画面ごとに読み直さず 20 秒だけ使い回す（シナリオの一覧と同じ）。
// 何かを書いた（GET 以外を送った）ら、使い回しを全部捨てて次は必ず読み直す
const listCache = new Map();
const api = (path, opts = {}) => {
  if (opts.method && opts.method !== "GET") listCache.clear();
  return apiRaw(path, opts);
};
function getList(path) {
  const c = listCache.get(path);
  if (c && Date.now() - c.at < 20e3) return c.p;
  const p = apiRaw(path, { token }).then((r) => { if (!r.ok) listCache.delete(path); return r; });
  listCache.set(path, { at: Date.now(), p });
  return p;
}

const $ = (id) => document.getElementById(id);
const steps = ["step-login", "step-enroll", "step-mfa", "console"];
const show = (id) => {
  steps.forEach((s) => $(s).classList.toggle("hidden", s !== id));
  $("auth-wrap").classList.toggle("hidden", id === "console");
};
// 画面の中にいるときは上の欄、ログインの前はログインの欄に出す
const errBox = () => ($("console").classList.contains("hidden") ? $("err") : $("err2"));
const fail = (t) => { const b = errBox(); b.textContent = t; b.classList.remove("hidden"); };
const clearErr = () => { $("err").classList.add("hidden"); $("err2").classList.add("hidden"); };
let sb, token;
let homePre = null; // 2026-11-16：ホームの 2 つを whoami と同時に読み始めた分

async function start() {
  try { sb = await getClient(); } catch (e) { return fail(e.message); }
  const hashErr = new URLSearchParams(location.hash.slice(1)).get("error_description");
  if (hashErr) fail("リンクが使えませんでした：" + hashErr);
  const { data } = await sb.auth.getSession();
  if (location.hash.includes("access_token")) history.replaceState(null, "", "/admin");
  if (!data.session) return show("step-login");
  // 2026-10-08 Naoki の指示で認証アプリの 6 桁を外した。メールのリンクで入ったらそのまま一覧を開く
  await openConsole();
}

async function secondFactor() {
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel === "aal2") return openConsole();
  const { data: f } = await sb.auth.mfa.listFactors();
  const verified = (f.totp || []).find((x) => x.status === "verified");
  if (verified) {
    show("step-mfa");
    $("verify2").onclick = () => verify(verified.id, $("code2").value);
    return;
  }
  for (const x of f.all || []) if (x.status === "unverified") await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data: en, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "demo-admin-" + Date.now() });
  if (error) return fail("2 段目の準備ができませんでした：" + error.message);
  $("qr").src = en.totp.qr_code;
  $("secret").textContent = en.totp.secret;
  show("step-enroll");
  $("verify1").onclick = () => verify(en.id, $("code1").value);
}

async function verify(factorId, code) {
  clearErr();
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: String(code).trim() });
  if (error) return fail("6 桁が合いませんでした：" + error.message);
  await openConsole();
}

async function openConsole() {
  const { data } = await sb.auth.getSession();
  token = data.session.access_token;
  // 2026-11-16 マーケくんの重さ：管理者の確かめ（whoami）を待ってからホームを読むと、その分だけ遅れていた。
  // ホームで開くときは、確かめと同時にホームの 2 つを読み始める（受け口の側で管理者かを必ず確かめるので、先に読んでも漏れない）
  homePre = location.hash ? null : Promise.all([api("/api/admin/today?for=home", { token }), api("/api/admin/board", { token })]);
  const who = await api("/api/admin/whoami", { token });
  if (!who.ok) {
    // 2026-10-11：同じ住所の生徒の画面（/app）でログインしたままだと、ここで止まってログインの欄が出なかった。
    // 入れないときはログアウトしてログインの欄を出す（生徒の画面のログインも外れる）
    const em = (data.session.user && data.session.user.email) || "";
    await sb.auth.signOut();
    show("step-login");
    return fail(who.error === "not_admin"
      ? (em ? em + " は" : "このメールアドレスは") + "シアニン用の画面に入れません。ログアウトしたので、シアニン用のアドレスでログイン用のリンクを送ってください。"
      : "入れませんでした（" + (who.error || who.status) + "）。ログアウトしたので、もう一度ログイン用のリンクを送ってください。");
  }
  show("console");
  $("who-admin").textContent = who.email;
  // 2026-10-31：共通の外枠（？・アプリ一覧・アカウント）。生徒の画面（/app）と同じ部品。読めなかったときは今までの名前とログアウトのまま
  try {
    const { mountAdminShell } = await import("/js/admin-shell.js");
    mountAdminShell($("shell-slot"), { who, sb, session: data.session });
    $("shell-slot").classList.remove("hidden");
    $("who-admin").classList.add("hidden");
    $("logout").classList.add("hidden");
  } catch (e) { console.warn("shell", e); }
  // ムダ 1（2026-10-29）：開くときに読むのはホームに要るものだけ。顧客の一覧と数は「顧客管理」、
  // 決済・メール・通知・カレンダー・オプチャは「決済・メール・オプチャ」を開いたときに読む（setupViews）
  setupViews();
  initGuide(); // 2026-11-08 ガイドの「？」
  loadRooms();
  setupCommunity();
  setupMail();
  setupCalendar();
  setupPush();
  loadApprovalBadge();
  // AI から渡された承認の URL（/admin#approval/<番号>）で開いたときは、AI と承認のタブを開く
  // 便 8f-3：通知から開いたとき（#room/<人の番号>）は、その人の部屋を開く。開いたままの画面で通知を押したときも同じ
  // ムダ 1 の止める条件（顧客管理を開いてから一覧が出るまで 1 秒を超えた・10/29 実測 1.6 秒）：
  // 顧客の一覧だけは、ホームを出したあとに裏で読んでおく（数の箱は顧客管理を開いたとき）
  Promise.resolve(routeHash() ? null : loadHome()).finally(() => { if (!peopleLoaded) { peopleLoaded = true; search(); } });
  window.addEventListener("hashchange", routeHash);
  // ムダ 2（2026-10-29）：部屋の一覧の見張りは、添削ルームを開いているときだけ 30 秒ごと。ほかの画面では 5 分ごと、
  // ほかのタブから戻ったときはすぐ 1 回（生徒からのメッセージはスマホの通知でもすぐ届く）
  roomsAt = Date.now();
  const roomsTick = (force) => {
    if (document.hidden) return;
    const onRooms = $("view-rooms").style.display !== "none";
    if (force || Date.now() - roomsAt >= (onRooms ? 25e3 : 295e3)) { roomsAt = Date.now(); loadRooms(); }
  };
  // 見張りは 30 秒ごとに起き、前に読んでから 25 秒（ほかの画面は 295 秒）たっていれば読む。
  // 同じ 30 秒にすると、少しの遅れで 1 回飛ばして 60 秒ごとになる（10/29 本番で 82 秒あいたのを見た）
  setInterval(() => roomsTick(false), 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) roomsTick(true); });
  // ムダ 3（2026-10-29）：検索欄は上の帯の 1 つだけ。顧客管理を開いているときは、打つたびに手元の一覧から絞る。
  // 一覧が 2000 人に届いているとき（手元に全員がいない）だけ、今までどおりサーバーで探す
  let t;
  $("gq").addEventListener("input", () => {
    if ($("view-people").style.display === "none" || !peopleLoaded) return;
    if (custFull) { clearTimeout(t); t = setTimeout(search, 250); } else renderCustomers();
  });
  $("src").addEventListener("change", () => (custFull ? search() : renderCustomers()));
}

// チャットの便 C1：チャットの画面（public/js/chat.js）。開くたびに一覧を読み直す。左のメニューの数は要返信の数
let chatUi = null;
async function openChatView(id, focusId) {
  if (!chatUi) chatUi = mountChat($("chat-host"), { getToken: () => token, openPerson: (pid) => { openView("people"); detail(pid); }, openRoom: (pid, pane) => { openView("rooms"); openRoom(pid, null, pane); } });
  await chatUi.open(id, focusId);
  const n = chatUi.needCount(), b = $("chat-badge");
  if (b) { b.textContent = n > 0 ? String(n) : ""; b.classList.toggle("hidden", !(n > 0)); }
}
function routeHash() {
  const h = location.hash;
  if (h.startsWith("#approval/")) { document.querySelector('[data-view="ai"]').click(); return true; }
  // 便 15b：#room/<人の番号>/chat・/corr は、その枠を開く
  const rm = h.match(/^#room[/]([0-9a-f-]{36})(?:[/](chat|corr))?$/i);
  if (rm) { openView("rooms"); openRoom(rm[1], null, rm[2]); return true; }
  // 便 12a：Claude が下書きを置いたときに返す住所（/admin#page/番号）
  const pm = h.match(/^#page[/]([0-9a-f-]{36})$/i);
  if (pm) { openView("pages"); openPage(pm[1]); return true; }
  // 2026-11-02 シアニンパネルの「今日の動き」から（/admin#person/人の番号）：顧客管理のその人の画面を開く
  // チャットの便 C1：#chat/<人の番号>/<メッセージの番号>（TaskMaster のタスクのリンクから戻る）
  // C2a-2：#chat/<人の番号>/line で LINE のやりとりを開く（LINE の画面の「チャットで開く」）
  // C2b：#chat/group/<グループの番号>/<メッセージの番号>（タスクと通知から戻る）
  const gm = h.match(/^#chat[/]group[/]([0-9a-f-]{36})(?:[/](\d+))?$/i);
  if (gm) { openView("chat"); openChatView("group:" + gm[1], gm[2] ? Number(gm[2]) : null); return true; }
  const cm = h.match(/^#chat(?:[/]([0-9a-f-]{36})(?:[/](\d+|line))?)?$/i);
  if (cm) { openView("chat"); openChatView(cm[1], cm[2] === "line" ? "line" : cm[2] ? Number(cm[2]) : null); return true; }
  // 出し先のスイッチ（2026-11-12）：録画を会員サイトに入れた知らせのメールから（/admin#recording/録画の番号）
  const rc = h.match(/^#recording[/](.{4,200})$/);
  if (rc) { openView("recordings"); recUi && recUi.openRec(decodeURIComponent(rc[1])); return true; }
  // 毎週の確認（2026-11-15）：日曜のメールから（/admin#recordings-week）
  if (h === "#recordings-week") { openView("recordings"); recUi && recUi.openWeek(); return true; }
  // 実績の便 3（2026-11-13）：X攻略くんのパネルの「今日入れたもの」から（/admin#results）
  if (h === "#results") { openView("results"); return true; }
  // 調整くん（2026-12-03）：主催者用の住所（/admin#chousei/<番号>）でその調整を開く
  const ch = h.match(/^#chousei(?:[/]([0-9a-f-]{36}))?$/i);
  if (ch) { chouseiOpenId = ch[1] || null; openView("chousei"); return true; }
  // スキルの棚（2026-11-16）：/admin#skills・#skills/recipes・#skills/hypotheses
  const sk = h.match(/^#skills(?:[/](skills|recipes|hypotheses))?$/);
  if (sk) { openView("skills"); skillsUi && skillsUi.open(sk[1]); return true; }
  const ps = h.match(/^#person[/]([0-9a-f-]{36})$/i);
  if (ps) { openView("people"); detail(ps[1]); return true; }
  return false;
}


// ---------- 顧客管理（便 17：一覧の表 → 1 人の詳細。詳細は上に要点、下にタブ） ----------
let current = null;
let custRows = [], custSort = { key: "last_event_at", dir: -1 }, custTab = "overview";
const dayOf = (iso) => (iso ? fmtTime(iso).slice(0, 10) : "—");
function ago(iso) {
  if (!iso) return "—";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return d <= 0 ? "今日" : d === 1 ? "昨日" : d < 31 ? d + " 日前" : dayOf(iso);
}
const stageText = (p) => (p.member ? "会員" : p.stage || "");

// ---------- マーケくん便 2：権利（門番の表 member_entitlement の行） ----------
// 出どころは 3 つ：支払い（shr-webhook が付けた）・手で付けた・マーケくんで購入（支払いの行で理由が「B で購入」で始まる）
// 残す名前は 9 つ（商品と 1 対 1 の 7 つ＋先行＋ゲスト・2026-10-29 Naoki OK で古い名前を外した）
const KEY_LABEL = {
  shiarabo_basic: "しあらぼの基本（教材・Q&A・コミュニティ）", shiarabo_next_premium: "シアラボ NEXT プレミアム", shiarabo_next_standard: "シアラボ NEXT スタンダード",
  shiarabo_trial: "しあらぼ体験", shiarabo_monitor: "モニター", note_membership: "note メンシプ", shiarabo_paused: "休止",
  shiarabo_pilot: "先行で試す（アプリを先に開く生徒）", guest: "ゲスト（期限つきの試用）",
};
const entSrc = (r) => (r.source === "manual" ? "manual" : String(r.reason || "").startsWith("B で購入") ? "lab" : "payment");
const ENT_SRC_LABEL = { payment: "支払い", manual: "手で付けた", lab: "マーケくんで購入" };
const entLive = (r) => !r.expires_at || new Date(r.expires_at).getTime() > Date.now();
const entSoon = (r) => r.expires_at && entLive(r) && new Date(r.expires_at).getTime() - Date.now() <= 7 * 864e5;
const entDay = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
// 一覧の「期限」：生きている行のうち一番早い期限（期限なしだけなら空）
const entUntil = (p) => (p.gate || []).filter((r) => entLive(r) && r.expires_at).map((r) => r.expires_at).sort()[0] || "";
const entChip = (r) => `<span class="ent ent-${entSrc(r)}${entLive(r) ? "" : " ent-off"}" title="${esc(ENT_SRC_LABEL[entSrc(r)])}${r.reason ? "・" + esc(r.reason) : ""}${entLive(r) ? "" : "・期限切れ"}"><i></i>${esc(r.key)}</span>`;
const MEM_FILTER = {
  "1": (p) => p.member, "0": (p) => !p.member,
  manual: (p) => (p.gate || []).some((r) => r.source === "manual" && entLive(r)),
  soon: (p) => (p.gate || []).some(entSoon),
  none: (p) => !(p.gate || []).some(entLive),
};

// マーケくん便 3：広い画面では、一覧を残したまま右に詳細を開く。狭い画面は今までどおり詳細だけ
const WIDE = window.matchMedia("(min-width: 1180px)");
function layoutPeople() {
  const open = !!current, split = open && WIDE.matches;
  $("view-people").classList.toggle("split", split);
  $("cust-list").classList.toggle("hidden", open && !split);
  $("cust-detail").classList.toggle("hidden", !open);
  $("view-people-wrap").style.display = $("view-people").style.display === "none" ? "none" : (open && !split ? "none" : "");
  $("cust-back").textContent = split ? "閉じる" : "← 顧客の一覧へ";
  document.querySelectorAll("#people tr").forEach((tr) => tr.classList.toggle("sel", tr.dataset.id === current));
}
WIDE.addEventListener("change", () => { if ($("view-people").style.display !== "none") layoutPeople(); });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && current && WIDE.matches && !ev.target.closest("input, textarea, select")) custList(); });

function custList() {
  current = null;
  layoutPeople();
  setCrumbSub("");
}

let custFull = false;
const custQuery = () => $("gq").value.trim();
async function search() {
  const text = custQuery();
  const server = custFull && !!text;
  const r = await api(`/api/admin/people?q=${server ? encodeURIComponent(text) : ""}&source=${custFull ? $("src").value : ""}&limit=2000`, { token });
  if (!r.ok) { $("count").textContent = "読めませんでした（" + (r.error || r.status) + "）"; $("people").innerHTML = ""; return; }
  custRows = r.people;
  if (!server) custFull = r.people.length >= 2000;
  renderCustomers();
}
// ムダ 4（2026-10-29）：顧客管理の上の数の箱をやめ、手元の一覧で数えた数を選択肢に添える（数を取る読み込みもやめた）
function countOptions() {
  const label = (o) => (o.dataset.base ??= o.textContent);
  for (const o of $("src").options) {
    if (custFull && o.value) { o.textContent = label(o); continue; }
    const n = o.value ? custRows.filter((p) => p.source === o.value).length : custRows.length;
    o.textContent = `${label(o)}（${n}）`;
  }
  for (const o of $("mem").options) {
    const n = o.value === "" ? custRows.length : custRows.filter(MEM_FILTER[o.value] || (() => true)).length;
    o.textContent = `${label(o)}（${n}）`;
  }
}
// 手元で探す：名前（しあらぼ管理の呼び名）・マーケくんの中の名前・メールのどれかに含む人（サーバーで探すときと同じ範囲）
function textMatch(p, s) {
  if (!s || custFull) return true;
  const k = s.toLowerCase();
  return [p.name, p.profile_name, p.student_name, p.email].some((v) => String(v || "").toLowerCase().includes(k));
}

function renderCustomers() {
  const mem = $("mem").value;
  const text = custQuery(), src = $("src").value;
  countOptions();
  let rows = custRows.filter((p) => (mem === "" || (MEM_FILTER[mem] ? MEM_FILTER[mem](p) : true)) && textMatch(p, text) && (custFull || !src || p.source === src));
  const { key, dir } = custSort;
  const val = (p) => key === "stage" ? stageText(p) : key === "source" ? (SOURCE_LABEL[p.source] || p.source || "") : key === "until" ? (entUntil(p) || "9999") : (p[key] || "");
  rows = rows.slice().sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * dir);
  $("count").textContent = rows.length === 0 ? "当てはまる顧客は 0 人です" : `${rows.length} 人${custRows.length >= 2000 ? "（新しく動いた順に 2000 人まで。名前かメールで探すと全員から探します）" : ""}`;
  document.querySelectorAll(".cust-table [data-sort]").forEach((b) => b.dataset.dir = b.dataset.sort === key ? (dir > 0 ? "asc" : "desc") : "");
  $("people").innerHTML = rows.map((p) => `
    <tr data-id="${p.id}" tabindex="0"${p.id === current ? ' class="sel"' : ""}>
      <td><div class="c-name">${esc(p.name || "（名前なし）")}</div><div class="sub">${esc(p.email)}${p.student_name && p.profile_name && p.profile_name !== p.name ? "　·　" + esc(p.profile_name) : ""}</div></td>
      <td><span class="pill ${p.member ? "" : "gray"}">${esc(stageText(p))}</span>${p.deal_stage && p.deal_stage !== "none" ? ` <span class="pill warn">${esc(STAGE[p.deal_stage])}</span>` : ""}</td>
      <td class="c-ent"><div class="ents">${(p.gate || []).filter(entLive).map(entChip).join("")}</div></td>
      <td class="c-exp">${entUntil(p) ? `<span class="${(p.gate || []).some(entSoon) ? "ent-soon" : ""}">${esc(entDay(entUntil(p)))} まで</span>` : ""}</td>
      <td class="c-src">${esc(SOURCE_LABEL[p.source] || p.source || "")}${p.note_member ? "・note" : ""}</td>
      <td>${esc(ago(p.last_event_at))}</td>
      <td class="c-reg">${esc(dayOf(p.created_at))}</td>
    </tr>`).join("");
  document.querySelectorAll("#people tr").forEach((tr) => {
    tr.addEventListener("click", () => detail(tr.dataset.id));
    tr.addEventListener("keydown", (ev) => { if (ev.key === "Enter") detail(tr.dataset.id); });
  });
}

const CUST_TABS = [["overview", "概要"], ["ent", "権利"], ["values", "項目と回答"], ["events", "出来事"], ["deal", "商談と面談"], ["contracts", "契約"], ["mail", "メール"]];
let entKeys = null, entRm = null, entAddOpen = false;
async function loadEntKeys() {
  if (entKeys) return entKeys;
  const r = await api("/api/admin/entitlement-keys", { token });
  entKeys = r.ok ? r.keys : Object.keys(KEY_LABEL);
  return entKeys;
}
const ENT_ERR = {
  reason_required: "理由を書いてください", already_manual: "この権利はもう手で付けてあります。外してから付け直してください",
  unknown_key: "その名前の権利はありません", expires_in_past: "期限が今より前です", expires_required: "ゲストは期限を必ず入れてください", bad_expires_at: "期限の日付が読めません",
  not_manual: "支払いから付いた権利は、ここでは外せません", reason_too_long: "理由は 200 字までです",
};
// 「権利」のタブの中身（付ける窓と、手で付けた行の外す確かめを含む）
function entPane(rows, keys) {
  const has = new Set(rows.filter((r) => r.source === "manual").map((r) => r.key));
  return `${rows.length ? rows.map((r) => {
    const s = entSrc(r);
    return `<div class="er${entLive(r) ? "" : " er-off"}">
      <div style="min-width:0"><div class="k">${esc(r.key)}</div><div class="d">${esc(KEY_LABEL[r.key] || "")}</div></div>
      <span class="ent-src ent-${s}">${esc(ENT_SRC_LABEL[s])}</span>
      <div class="why">理由：${esc(r.reason || "（なし）")}　·　${r.granted_at ? esc(entDay(r.granted_at)) + " から" : ""}${r.expires_at ? `　·　<b class="${entSoon(r) ? "ent-soon" : ""}">${esc(entDay(r.expires_at))} まで${entLive(r) ? "" : "（期限切れ）"}</b>` : "　·　期限なし"}</div>
      <div class="er-act">${s === "manual"
        ? (entRm === String(r.id) ? "" : `<button class="btn ghost small" type="button" data-entrm="${esc(r.id)}">削除</button>`)
        : `<span class="note">${s === "payment" ? "解約で自動で外れます" : "返金・解約で自動で外れます"}</span>`}</div>
      ${entRm === String(r.id) ? `<div class="conf"><span>除外の理由</span><input id="ent-rm-why" type="text" maxlength="200" placeholder="例：退会の申し出（10/24）" aria-label="除外の理由"><button class="btn ghost small" type="button" data-entrmcancel>やめる</button><button class="btn small danger" type="button" data-entrmgo="${esc(r.id)}">削除</button></div>` : ""}
    </div>`;
  }).join("") : '<p class="note">権利はありません</p>'}
  <div class="addbox${entAddOpen ? " open" : ""}">${entAddOpen ? `
    <div class="f"><label for="ent-key">付ける権利</label><select id="ent-key" class="inline">${keys.map((k) => `<option value="${esc(k)}" ${has.has(k) ? "disabled" : ""}>${esc(k)}${KEY_LABEL[k] ? "　" + esc(KEY_LABEL[k]) : ""}${has.has(k) ? "（もう手で付けてある）" : ""}</option>`).join("")}</select></div>
    <div class="f"><label for="ent-why">理由（必須）</label><input id="ent-why" type="text" maxlength="200" placeholder="例：銀行振込（10/24 入金を確認）"><small>あとで「なぜこの人が入れるのか」を辿れるように残します</small></div>
    <div class="row2"><div class="f"><label for="ent-until">期限（空なら期限なし）</label><input id="ent-until" type="date"></div>
    <div class="f"><label>&nbsp;</label><div class="er-act"><button class="btn ghost small" type="button" data-entaddcancel>やめる</button><button class="btn small" type="button" data-entaddgo>付ける</button></div></div></div>
    <p class="note" id="ent-status"></p>`
    : `<button class="btn ghost small" type="button" data-entaddopen>＋ 権利を付ける</button><p class="note" id="ent-status"></p>`}</div>`;
}
function wireEnt(id, rows, keys) {
  const box = $("ent-box");
  const redraw = () => { box.innerHTML = entPane(rows, keys); wireEnt(id, rows, keys); };
  const say = (t) => { const s = $("ent-status"); if (s) s.textContent = t; };
  box.querySelectorAll("[data-entaddopen]").forEach((b) => b.addEventListener("click", () => { entAddOpen = true; entRm = null; redraw(); $("ent-why").focus(); }));
  box.querySelectorAll("[data-entaddcancel]").forEach((b) => b.addEventListener("click", () => { entAddOpen = false; redraw(); }));
  box.querySelectorAll("[data-entrm]").forEach((b) => b.addEventListener("click", () => { entRm = b.dataset.entrm; entAddOpen = false; redraw(); $("ent-rm-why").focus(); }));
  box.querySelectorAll("[data-entrmcancel]").forEach((b) => b.addEventListener("click", () => { entRm = null; redraw(); }));
  box.querySelectorAll("[data-entaddgo]").forEach((b) => b.addEventListener("click", async () => {
    const reason = $("ent-why").value.trim();
    if (!reason) { $("ent-why").focus(); return say("理由を書いてください"); }
    b.disabled = true; say("付けています…");
    const r = await api(`/api/admin/people/${id}/entitlements`, { method: "POST", token, body: { key: $("ent-key").value, reason, expires_at: $("ent-until").value || null } });
    b.disabled = false;
    if (!r.ok || !r.found) return say("付けられませんでした（" + (ENT_ERR[r.error] || r.error || r.status || "見つかりません") + "）");
    entAddOpen = false; custTab = "ent"; await detail(id); search();
  }));
  box.querySelectorAll("[data-entrmgo]").forEach((b) => b.addEventListener("click", async () => {
    const reason = $("ent-rm-why").value.trim();
    if (!reason) { $("ent-rm-why").focus(); return; }
    b.disabled = true;
    const r = await api(`/api/admin/people/${id}/entitlements/${encodeURIComponent(b.dataset.entrmgo)}/revoke`, { method: "POST", token, body: { reason } });
    b.disabled = false;
    if (!r.ok || !r.found) { return fail("外せませんでした（" + (ENT_ERR[r.error] || r.error || r.status || "見つかりません") + "）"); }
    entRm = null; custTab = "ent"; await detail(id); search();
  }));
}
async function detail(id) {
  if (current !== id) { custTab = "overview"; entRm = null; entAddOpen = false; }
  current = id;
  layoutPeople();
  const r = await api("/api/admin/people/" + id, { token });
  if (current !== id) return;
  if (!r.ok || !r.found) { $("detail").innerHTML = '<p class="note">読めませんでした。</p>'; return; }
  const p = r.person;
  setCrumbSub(p.name || p.email);
  const member = p.entitlement && p.entitlement.member;
  $("detail").innerHTML = `
    <div class="card cust-head">
      <div class="cust-head-top">
        <div style="min-width:0">
          <h2 style="margin:0 0 2px">${esc(p.name || "（名前なし）")}</h2>
          <div class="note ellip">${esc(p.email)}</div>
        </div>
        <div class="cust-actions">
          ${r.room ? `<button class="btn small" type="button" id="open-chat">チャットを開く</button>` : ""}
          <button class="btn ghost small" type="button" data-tabgo="mail">メールを送る</button>
        </div>
      </div>
      <div class="pill-row">
        ${r.stage ? `<span class="pill">段階 ${esc(r.stage.label)}</span>` : ""}
        ${member ? `<span class="pill">会員（${esc(p.entitlement.plan || "定期課金")}）</span>` : ""}
        ${p.deal && p.deal.stage !== "none" ? `<span class="pill warn">${esc(STAGE[p.deal.stage])}</span>` : ""}
        ${r.room && r.room.unreplied ? `<span class="pill warn">添削の未返信 ${r.room.unreplied}</span>` : ""}
      </div>
      <div class="pill-row" id="labels">${(r.labels || []).map((x) => `<span class="pill ${x.auto ? "gray" : "warn"}" title="${x.auto ? "自動で付いた" : "手で付けた"}">${esc(x.label)}${x.auto ? "" : ` <a href="#" data-unlabel="${esc(x.label)}" aria-label="削除">×</a>`}</span>`).join("") || '<span class="note">ラベルは無し</span>'}
        <form id="lb" class="lb-inline"><input id="lb-name" type="text" maxlength="40" placeholder="＋ ラベル" list="label-names" aria-label="ラベルを手で付ける"><button class="btn ghost small" type="submit">付ける</button><span class="note" id="lb-status"></span></form>
      </div>
    </div>
    <div class="tabs cust-tabs" role="tablist">${CUST_TABS.map(([k, v]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === custTab}">${v}${k === "events" ? ` <span class="note">${p.event_count}</span>` : k === "ent" ? ` <span class="note">${(r.entitlements || []).filter(entLive).length}</span>` : ""}</button>`).join("")}</div>
    <section class="card" data-pane="ent"><div id="ent-box" class="ent-box"></div></section>
    <section class="card" data-pane="overview">
      <dl class="kv">
        ${r.names ? `<dt>名前</dt><dd>本名 ${esc(r.names.real || "—")}・ニックネーム ${esc(r.names.nickname || "まだ無い")}${r.names.line.length ? "・LINE 名 " + r.names.line.map((l) => esc(l.name || "（読めない）")).join("、") : ""} <span class="note">（ニックネームはチャットの右のカードで編集できます）</span></dd>` : ""}
        <dt>登録した日</dt><dd>${esc(dayOf(p.created_at))}・流入元 ${esc(SOURCE_LABEL[p.source] || p.source)}</dd>
        <dt>最後に動いた</dt><dd>${esc(ago(p.last_event_at))}</dd>
        <dt>ログイン</dt><dd>${p.login_count || 0} 回・教材を開いた ${p.lesson_view_count || 0} 回</dd>
        <dt>チャット</dt><dd>${r.room && r.room.messages ? `シアニンが読んでいない ${r.room.unread_for_admin}・添削の未返信 ${r.room.unreplied}・相手が読んでいない ${r.room.unread_for_student}` : "まだやりとりはありません"}</dd>
        ${(r.entitlements || []).some(entLive) ? `<dt>権利</dt><dd><div class="ents">${r.entitlements.filter(entLive).map(entChip).join("")}</div></dd>` : ""}
        <dt>買ったもの</dt><dd>${r.purchases && r.purchases.length ? `<ul class="plain" style="margin:0;padding-left:18px">${r.purchases.map((x) => `<li>${esc(x.name)}${x.amount != null ? "・" + Number(x.amount).toLocaleString() + " 円" : ""}${x.mode === "test" ? "（テスト）" : ""} <span class="note">${fmtTime(x.at)}</span></li>`).join("")}</ul>` : "まだ無し"}</dd>
      </dl>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="nm" ${p.note_member ? "checked" : ""}> <span>note のメンバー（手で付ける印）</span></label>
    </section>
    <section class="card" data-pane="values"><div id="pv-box" class="note">読み込んでいます…</div></section>
    <section class="card" data-pane="events">
      <ol class="timeline">${r.events.map((e) => `
        <li><time>${fmtTime(e.occurred_at)}</time>${esc(EVENT_LABEL[e.type] || e.type)}${detailText(e)}<span class="note"> · ${esc(ACTOR_LABEL[e.actor] || e.actor)}</span></li>`).join("") || '<li class="note">まだありません</li>'}
      </ol>
    </section>
    <section class="card" data-pane="deal">
      <h4 style="margin-top:0">商談 ${p.deal && p.deal.stage !== "none" ? `<span class="pill warn">${esc(STAGE[p.deal.stage])}</span>` : '<span class="note">（まだ無し）</span>'}</h4>
      <dl class="kv">
        ${p.deal && p.deal.booking ? `<dt>予約</dt><dd>${fmtTime(p.deal.booking)}</dd>` : ""}
        ${p.deal && p.deal.memo ? `<dt>メモ</dt><dd class="pre">${esc(p.deal.memo)}</dd>` : ""}
        ${p.deal && p.deal.amount != null ? `<dt>成約額</dt><dd>${Number(p.deal.amount).toLocaleString()} 円</dd>` : ""}
      </dl>
      <form id="deal" class="stack" style="margin-top:10px">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <select id="d-stage" class="inline"><option value="done">面談した</option><option value="won">成約</option><option value="lost">失注</option></select>
          <input id="d-amount" type="text" inputmode="numeric" placeholder="成約額（円・成約のとき）" style="max-width:220px;min-height:40px">
        </div>
        <textarea id="d-memo" rows="2" placeholder="面談のメモ"></textarea>
        <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="submit">段階を進める</button><span class="note" id="d-status"></span></div>
      </form>
      ${p.contract ? `<h4 style="margin-top:14px">コンサルの契約と入金 <span class="note">（見本・sales-manager の形）</span></h4>
      <dl class="kv"><dt>プラン</dt><dd>${esc(p.contract.plan)}・${Number(p.contract.amount).toLocaleString()} 円</dd><dt>状態</dt><dd>${esc(p.contract.status)}</dd>
      <dt>入金</dt><dd>${p.contract.paid.map((x) => esc(x.month) + " " + esc(x.state)).join("・")}</dd></dl>` : ""}
      <details class="setup" id="meet-box"><summary>面談の記録（consult-manager）</summary><div id="meet" class="note" style="margin-top:8px">開くと読みます</div></details>
    </section>
    <!-- 契約の便 1（ShiaSign）：この人の契約（public/js/contracts.js を personId つきで出す） -->
    <section class="card" data-pane="contracts"><div id="ct-host"></div></section>
    <section class="card" data-pane="mail">
      <h4 style="margin-top:0">メールを送る <span class="note">（いまはテスト宛てだけに届く）</span></h4>
      <form id="mail" class="stack">
        <div><label for="m-sub">件名</label><input id="m-sub" type="text" maxlength="200"></div>
        <div><label for="m-body">本文</label><textarea id="m-body" rows="5"></textarea></div>
        <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="submit">送る</button><span class="note" id="m-status"></span></div>
      </form>
    </section>`;
  const showTab = (k) => {
    custTab = k;
    document.querySelectorAll(".cust-tabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === k)));
    document.querySelectorAll("#detail [data-pane]").forEach((s) => s.classList.toggle("hidden", s.dataset.pane !== k));
    if (k === "contracts" && $("ct-host") && !$("ct-host").shadowRoot) mountContracts($("ct-host"), { getToken: () => token, personId: id, personName: p.name || "", personEmail: p.email || "" }).open();
  };
  document.querySelectorAll(".cust-tabs [data-tab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  document.querySelectorAll("[data-tabgo]").forEach((b) => b.addEventListener("click", () => { showTab(b.dataset.tabgo); $("m-sub").focus(); }));
  showTab(custTab);
  // マーケくん便 2：権利のタブ（付けられる名前は 1 回だけ読む）
  const entRows = r.entitlements || [];
  $("ent-box").innerHTML = entPane(entRows, entKeys || Object.keys(KEY_LABEL));
  wireEnt(id, entRows, entKeys || Object.keys(KEY_LABEL));
  if (!entKeys) loadEntKeys().then((keys) => { if (current === id && !entAddOpen) { $("ent-box").innerHTML = entPane(entRows, keys); wireEnt(id, entRows, keys); } });
  loadPersonValues(id);
  loadLabelNames();
  // 便 8f-3：人の 1 枚からその人の部屋へ
  if ($("open-chat")) $("open-chat").addEventListener("click", () => { openView("rooms"); openRoom(id); });
  // 便 8e：ラベルを手で付ける・外す（画面からは承認なし。AI からは承認が要る）
  $("lb").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const label = $("lb-name").value.trim();
    if (!label) return;
    const lr = await api("/api/admin/labels", { method: "POST", token, body: { person_id: id, label } });
    if (!lr.ok) { $("lb-status").textContent = "付けられませんでした（" + (lr.error || lr.status) + "）"; return; }
    detail(id);
  });
  document.querySelectorAll("[data-unlabel]").forEach((x) => x.addEventListener("click", async (ev) => {
    ev.preventDefault();
    const lr = await api("/api/admin/labels", { method: "POST", token, body: { person_id: id, label: x.dataset.unlabel, remove: true } });
    if (!lr.ok) { fail("外せませんでした（" + (lr.error || lr.status) + "）"); return; }
    detail(id);
  }));
  // 便 6b：面談の記録は開いたときだけ読む（表をまたいで探すので重い）
  $("meet-box").addEventListener("toggle", async () => {
    if (!$("meet-box").open || $("meet").dataset.loaded) return;
    const mr = await api(`/api/admin/people/${id}/meetings`, { token });
    $("meet").dataset.loaded = "1";
    if (!mr.ok) { $("meet").textContent = "読めませんでした（" + (mr.error || mr.status) + "）"; return; }
    if (!mr.count) { $("meet").textContent = `この人の行は見つかりませんでした（見た表：${(mr.looked || []).map((t) => t.table + " " + t.rows + " 行").join("・") || "なし"}）`; return; }
    $("meet").innerHTML = mr.records.map((x) => `<div class="card" style="margin-top:8px"><div class="reply-h">${esc(x.table)}</div><dl>${Object.entries(x.row).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `<dt>${esc(k)}</dt><dd class="pre">${esc(typeof v === "object" ? JSON.stringify(v) : String(v))}</dd>`).join("")}</dl></div>`).join("");
  });
  $("deal").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const res = await api(`/api/admin/people/${id}/deal`, { method: "POST", token, body: { stage: $("d-stage").value, memo: $("d-memo").value, amount: $("d-amount").value.replace(/[^0-9]/g, "") || null } });
    if (!res.ok) { $("d-status").textContent = "進められませんでした（" + (res.error || res.status) + "）"; return; }
    await detail(id); search();
  });
  $("mail").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    $("m-status").textContent = "送っています…";
    const res = await api(`/api/admin/people/${id}/email`, { method: "POST", token, body: { subject: $("m-sub").value, body: $("m-body").value } });
    const why = { not_test_recipient: "テスト宛てではないので送りませんでした", unsubscribed: "配信停止中の人なので送りませんでした" };
    const msg = res.result === "sent" ? "送りました"
      : res.result === "blocked" ? (why[res.reason] || "送りませんでした") + "（記録には残しました）"
      : "送れませんでした（" + (res.error || res.status) + "）";
    await detail(id);
    $("m-status").textContent = msg;
  });
  $("nm").addEventListener("change", async (ev) => {
    const res = await api("/api/admin/people/" + id, { method: "PATCH", token, body: { note_member: ev.target.checked } });
    if (!res.ok) { ev.target.checked = !ev.target.checked; return fail("変えられませんでした（" + (res.error || res.status) + "）"); }
    detail(id); search();
  });
}
const ACTOR_LABEL = { site: "サイト", admin: "画面", mcp: "AI", system: "自動", cron: "定時", connector: "ステップ配信", student: "本人", univapay: "決済" };

// 上の帯：いまの場所の続き（顧客の名前など）
// マーケくん便 3：上の帯で機能を選ぶと、左にはその機能の項目だけが出る。項目が 1 つの機能（ファネル構築）は左を畳んで広く使う
const FUNCS = [], lastView = {};
function setupFuncBar() {
  document.querySelectorAll(".side .grp-box, .side .grp-solo").forEach((box) => {
    const solo = box.classList.contains("grp-solo");
    FUNCS.push({ key: box.dataset.grp || "funnel", label: (solo ? box.querySelector("[data-view]") : box.querySelector(".grp")).textContent.trim(), box });
  });
  $("fbar").innerHTML = FUNCS.map((f) => `<button type="button" role="tab" data-func="${f.key}" aria-selected="false">${esc(f.label)}</button>`).join("");
  $("fbar").querySelectorAll("[data-func]").forEach((b) => b.addEventListener("click", () => {
    const f = FUNCS.find((x) => x.key === b.dataset.func);
    (f.box.querySelector(`[data-view="${lastView[f.key]}"]`) || f.box.querySelector("[data-view]")).click();
  }));
  document.querySelectorAll(".side [data-view]").forEach((b) => b.addEventListener("click", () => setFunc(b)));
  watchEdges($("fbar"));
  const cur = document.querySelector('.side [data-view][aria-selected="true"]') || document.querySelector(".side [data-view]");
  if (cur) setFunc(cur);
}
function setFunc(item) {
  const f = FUNCS.find((x) => x.box === item.closest(".grp-box, .grp-solo"));
  if (!f) return;
  lastView[f.key] = item.dataset.view;
  FUNCS.forEach((x) => x.box.classList.toggle("on", x === f));
  $("fbar").querySelectorAll("[data-func]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.func === f.key)));
  revealSelected($("fbar"));
  $("side-title").textContent = f.label;
  $("console").classList.toggle("no-side", f.box.querySelectorAll("[data-view]").length < 2);
}

function setCrumbSub(t) { $("crumb-sub").textContent = t ? " › " + t : ""; }

// ムダ 5（2026-10-29）：左のメニューの開け閉め（便 17）は、左に 1 機能分だけ出す形（マーケくん便 3）にしてから押せなくなっていたので消した。
// 前にブラウザへ覚えさせた開け閉めの印も 1 回だけ消す
try { localStorage.removeItem("labos-closed-groups"); } catch { /* 消せなくても動く */ }

// 便 17：上の帯の検索と、待っているものの数
function setupTopbar() {
  $("gsearch").addEventListener("submit", (ev) => {
    ev.preventDefault();
    // 顧客管理を初めて開くときは、開いたところで読んで絞る（2 回読まない）
    const loaded = peopleLoaded;
    openView("people");
    if (loaded) { if (custFull) search(); else renderCustomers(); }
  });
  $("chip-ai").addEventListener("click", () => openView("ai"));
  $("chip-rooms").addEventListener("click", () => { $("only-unreplied").checked = true; openView("rooms"); });
}
function setChip(id, n) {
  $(id + "-n").textContent = n > 0 ? String(n) : "";
  $(id).classList.toggle("hidden", !(n > 0));
}

// ---------- 便 18：一覧 → 詳細の共通部品（顧客管理と同じ形をほかの画面でも使う） ----------
// 表：cols = [{ key, label, html(row), cls?, sortVal?(row), nosort? }]。見出しを押すと並べ替え、行を押すと onRow
const tableSort = {};
function table(hostId, cols, rows, onRow, empty) {
  const s = tableSort[hostId] || (tableSort[hostId] = { key: null, dir: 1 });
  let list = rows.slice();
  if (s.key) {
    const c = cols.find((x) => x.key === s.key) || {};
    const v = c.sortVal || ((r) => r[s.key] ?? "");
    list.sort((a, b) => (v(a) > v(b) ? 1 : v(a) < v(b) ? -1 : 0) * s.dir);
  }
  if (!rows.length) { $(hostId).innerHTML = `<p class="note" style="margin:8px 0 0">${esc(empty)}</p>`; return; }
  $(hostId).innerHTML = `<table class="cust-table"><thead><tr>${cols.map((c) => `<th class="${c.cls || ""}">${c.nosort ? esc(c.label) : `<button type="button" data-tsort="${c.key}" data-dir="${s.key === c.key ? (s.dir > 0 ? "asc" : "desc") : ""}">${esc(c.label)}</button>`}</th>`).join("")}</tr></thead>
    <tbody>${list.map((r) => `<tr tabindex="0" data-ti="${rows.indexOf(r)}">${cols.map((c) => `<td class="${c.cls || ""}">${c.html(r)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  $(hostId).querySelectorAll("[data-tsort]").forEach((b) => b.addEventListener("click", () => {
    s.dir = s.key === b.dataset.tsort ? -s.dir : 1; s.key = b.dataset.tsort;
    table(hostId, cols, rows, onRow, empty);
  }));
  if (onRow) $(hostId).querySelectorAll("tbody tr").forEach((tr) => {
    const go = (ev) => { if (ev.target.closest("button, a, input, select")) return; onRow(rows[Number(tr.dataset.ti)]); };
    tr.addEventListener("click", go);
    tr.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(ev); });
  });
}
// 一覧と詳細を入れ替える。詳細のときは上の帯に名前を足し、戻る道の文字を合わせる
function showPane(view, mode, sub, backText) {
  $(view + "-list").classList.toggle("hidden", mode !== "list");
  $(view + "-detail").classList.toggle("hidden", mode !== "detail");
  if (backText) $(view + "-detail").querySelector(".back-link").textContent = "← " + backText;
  setCrumbSub(mode === "detail" ? sub : "");
  if (mode === "detail") window.scrollTo(0, 0);
}
// 詳細の上の帯（名前・状態・よく使う操作）
function headHtml({ title, sub = "", pills = [], actions = "", foot = "" }) {
  return `<div class="card cust-head"><div class="cust-head-top"><div style="min-width:0"><h2 style="margin:0 0 2px">${esc(title)}</h2>${sub ? `<div class="note">${sub}</div>` : ""}</div><div class="cust-actions">${actions}</div></div>${pills.filter(Boolean).length ? `<div class="pill-row">${pills.filter(Boolean).join("")}</div>` : ""}${foot}</div>`;
}

// ---------- 便 19 → マーケくん便 4：データはフォルダ、まとまりはシナリオ（旧企画） ----------
//  ・フォルダ：一覧の左の列。種類ごとの 1 段で、1 つのデータは 1 つのフォルダに入る。押すとそのフォルダの中だけになる
//  ・シナリオ：一覧の上の「シナリオで絞る」と表の列。1 つのデータを何本のシナリオにも入れられる。詳細の上の帯で足す・外す
//  シナリオを作る・しまうのは設計図の画面
let campData = { campaigns: [], owners: [], folders: [], items: [], note: "" }, campAt = 0;
const campFilterVal = {}, folderVal = {}, folderEdit = {};
async function loadCampaigns(force) {
  if (!force && Date.now() - campAt < 20e3) return campData;
  const r = await api("/api/admin/campaigns/owners", { token });
  if (r.ok) { campData = { campaigns: r.campaigns || [], owners: r.owners || [], folders: r.folders || [], items: r.folder_items || [], note: r.folders_note || "" }; campAt = Date.now(); }
  return campData;
}
// 入っているシナリオの全部（しまっていないものだけ・名前の順）
function campsOf(type, id) {
  const ids = new Set(campData.owners.filter((x) => x.part_type === type && String(x.part_id) === String(id)).map((x) => x.campaign_id));
  return campData.campaigns.filter((c) => ids.has(c.id) && !c.archived_at);
}
const campOf = (type, id) => campsOf(type, id)[0] || null;
const liveCamps = () => campData.campaigns.filter((c) => !c.archived_at);
const foldersOf = (type) => campData.folders.filter((f) => f.part_type === type);
function folderOf(type, id) {
  const it = campData.items.find((x) => x.part_type === type && String(x.part_id) === String(id));
  return it ? campData.folders.find((f) => f.id === it.folder_id) || null : null;
}
// 表の左にフォルダの列を置く場所を作る（初めの 1 回だけ。表を右の欄へ移す）
function foldSide(slot, key) {
  const card = slot && slot.closest(".card");
  if (!card) return null;
  let side = card.querySelector(`.fold-side[data-fold="${key}"]`);
  if (side) return side;
  const wrap = card.querySelector(".table-wrap");
  if (!wrap) return null;
  const lay = document.createElement("div"); lay.className = "fold-layout";
  side = document.createElement("nav"); side.className = "fold-side"; side.dataset.fold = key; side.setAttribute("aria-label", "フォルダ");
  const main = document.createElement("div"); main.className = "fold-main";
  wrap.parentNode.insertBefore(lay, wrap); lay.appendChild(side); lay.appendChild(main); main.appendChild(wrap);
  return side;
}
const FOLDER_ERR = { name_taken: "同じ名前のフォルダがあります", bad_name: "名前は 1〜40 文字", need_sql: "フォルダの表がまだありません（SQL を流すと使えます）" };
function renderFolderSide(side, key, type, rows, idOf, rerender) {
  const v = folderVal[key] || "";
  const count = (fid) => rows.filter((r) => { const f = folderOf(type, idOf(r)); return fid === "none" ? !f : f && f.id === fid; }).length;
  const btn = (val, label, n) => `<button type="button" class="fold-btn" data-fold-val="${esc(val)}" aria-pressed="${v === val}"><span class="fold-name">${esc(label)}</span><span class="fold-n">${n}</span></button>`;
  const cur = foldersOf(type).find((f) => f.id === v);
  side.innerHTML = `<div class="fold-title">フォルダ</div>
    ${btn("", "すべて", rows.length)}
    ${foldersOf(type).map((f) => btn(f.id, f.name, count(f.id))).join("")}
    ${btn("none", "フォルダに入っていない", count("none"))}
    ${cur && folderEdit[key] ? `<form class="fold-form" data-fold-rename><input type="text" maxlength="40" value="${esc(cur.name)}" aria-label="フォルダの名前"><div class="fold-row"><button class="btn small" type="submit">名前を保存</button><button class="btn ghost small" type="button" data-fold-remove>削除</button></div><p class="note" style="margin:0">削除しても中のデータは削除されず、「フォルダに入っていない」に戻ります</p></form>`
      : cur ? `<button type="button" class="link-btn" data-fold-editopen>このフォルダの名前を変える・削除</button>` : ""}
    <form class="fold-form" data-fold-new><input type="text" maxlength="40" placeholder="新しいフォルダの名前" aria-label="新しいフォルダの名前"><button class="btn ghost small" type="submit">＋ フォルダを作る</button></form>
    <p class="note fold-status" style="margin:0">${campData.note === "need_sql" ? esc(FOLDER_ERR.need_sql) : ""}</p>`;
  const status = (t) => { side.querySelector(".fold-status").textContent = t; };
  side.querySelectorAll("[data-fold-val]").forEach((b) => b.addEventListener("click", () => { folderVal[key] = b.dataset.foldVal; folderEdit[key] = false; rerender(); }));
  const open = side.querySelector("[data-fold-editopen]");
  if (open) open.addEventListener("click", () => { folderEdit[key] = true; rerender(); });
  side.querySelector("[data-fold-new]").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const name = ev.target.querySelector("input").value.trim();
    if (!name) return;
    status("作っています…");
    const r = await api("/api/admin/folders", { method: "POST", token, body: { part_type: type, name } });
    if (!r.ok) { status("作れませんでした（" + (FOLDER_ERR[r.error] || r.error || r.status) + "）"); return; }
    await loadCampaigns(true); folderVal[key] = r.folder.id; rerender();
  });
  const ren = side.querySelector("[data-fold-rename]");
  if (ren) {
    ren.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      status("保存しています…");
      const r = await api("/api/admin/folders", { method: "POST", token, body: { id: cur.id, name: ren.querySelector("input").value.trim() } });
      if (!r.ok) { status("保存できませんでした（" + (FOLDER_ERR[r.error] || r.error || r.status) + "）"); return; }
      await loadCampaigns(true); folderEdit[key] = false; rerender();
    });
    ren.querySelector("[data-fold-remove]").addEventListener("click", async () => {
      status("削除しています…");
      const r = await api("/api/admin/folders", { method: "POST", token, body: { id: cur.id, remove: true } });
      if (!r.ok) { status("削除できませんでした（" + (FOLDER_ERR[r.error] || r.error || r.status) + "）"); return; }
      await loadCampaigns(true); folderVal[key] = ""; folderEdit[key] = false; rerender();
    });
  }
}
// 一覧の左の「フォルダ」と、上の「シナリオで絞る」を置き、選んだ行だけを返す。選び直すと rerender を呼ぶ
function campRows(key, type, rows, idOf, rerender) {
  const slot = document.querySelector(`[data-camp-slot="${key}"]`);
  const v = campFilterVal[key] || "";
  if (slot) {
    slot.innerHTML = `<select class="inline camp-filter" aria-label="シナリオで絞る"><option value="">シナリオ：すべて</option><option value="none" ${v === "none" ? "selected" : ""}>シナリオに入っていない</option>${liveCamps().map((c) => `<option value="${c.id}" ${v === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>`;
    slot.querySelector("select").addEventListener("change", (ev) => { campFilterVal[key] = ev.target.value; rerender(); });
    const side = foldSide(slot, key);
    if (side) renderFolderSide(side, key, type, rows, idOf, rerender);
  }
  const fv = folderVal[key] || "";
  let out = rows;
  if (fv) out = out.filter((r) => { const f = folderOf(type, idOf(r)); return fv === "none" ? !f : f && f.id === fv; });
  if (v) out = out.filter((r) => { const cs = campsOf(type, idOf(r)); return v === "none" ? !cs.length : cs.some((c) => c.id === v); });
  return out;
}
// 表の「シナリオ」の列（入っているシナリオを全部）
const campCol = (type, idOf) => ({ key: "_camp", label: "シナリオ", cls: "c-src", sortVal: (r) => campsOf(type, idOf(r)).map((c) => c.name).join("・"),
  html: (r) => { const cs = campsOf(type, idOf(r)); return cs.length ? cs.map((c) => esc(c.name)).join("<br>") : '<span class="sub">—</span>'; } });
// 詳細の上の帯の下に置く「フォルダ」と「シナリオ」（シナリオは足す・外す）
function campPicker(type, id) {
  const f = folderOf(type, id), cs = campsOf(type, id);
  const rest = liveCamps().filter((c) => !cs.some((x) => x.id === c.id));
  return `<div class="camp-pick" data-part="${esc(type)}|${esc(String(id))}">
    <label>フォルダ<select class="inline fold-set"><option value="">（フォルダに入っていない）</option>${foldersOf(type).map((x) => `<option value="${x.id}" ${f && f.id === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
    <span class="camp-label">シナリオ</span>${cs.map((c) => `<span class="pill camp-chip">${esc(c.name)}<button type="button" class="chip-x" data-camp-remove="${c.id}" aria-label="${esc(c.name)} から外す">×</button></span>`).join("") || '<span class="sub">入っていない</span>'}
    ${rest.length ? `<select class="inline camp-add" aria-label="シナリオに追加"><option value="">＋ シナリオに追加</option>${rest.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>` : ""}
    <span class="note camp-status"></span></div>`;
}
function wireCampPicker(root, after) {
  const box = root.querySelector(".camp-pick");
  if (!box) return;
  const [part_type, part_id] = box.dataset.part.split("|");
  const st = box.querySelector(".camp-status");
  const done = async (r, okText) => {
    if (!r.ok) {
      st.textContent = r.error === "part_not_found" ? "設計図に出ていない物（停止中の商品など）はシナリオに入れられません"
        : r.error === "need_sql" ? FOLDER_ERR.need_sql : "変えられませんでした（" + (r.error || r.status) + "）";
      return;
    }
    await loadCampaigns(true);
    // 詳細の帯も入れ直す（足したシナリオの札が出て、足す欄から消える）
    box.outerHTML = campPicker(part_type, part_id);
    wireCampPicker(root, after);
    const ns = root.querySelector(".camp-pick .camp-status");
    if (ns) ns.textContent = okText;
    if (after) after();
  };
  const fs = box.querySelector(".fold-set");
  fs.addEventListener("change", async () => {
    st.textContent = "変えています…";
    await done(await api("/api/admin/folders/assign", { method: "POST", token, body: { part_type, part_id, folder_id: fs.value || null } }), fs.value ? "フォルダを変えました" : "フォルダから出しました");
  });
  const add = box.querySelector(".camp-add");
  if (add) add.addEventListener("change", async () => {
    if (!add.value) return;
    st.textContent = "追加しています…";
    await done(await api("/api/admin/campaigns/assign", { method: "POST", token, body: { part_type, part_id, campaign_id: add.value } }), "シナリオに追加しました");
  });
  box.querySelectorAll("[data-camp-remove]").forEach((b) => b.addEventListener("click", async () => {
    st.textContent = "外しています…";
    await done(await api("/api/admin/campaigns/assign", { method: "POST", token, body: { part_type, part_id, campaign_id: b.dataset.campRemove, remove: true } }), "シナリオから外しました");
  }));
}
function tabsHtml(tabs, cur) {
  return `<div class="tabs cust-tabs" role="tablist">${tabs.map(([k, v]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === cur}">${v}</button>`).join("")}</div>`;
}
// root の中のタブ（data-tab）と中身（data-pane）を結ぶ。戻り値は表示を切り替える関数
function wireTabs(root, cur) {
  const show = (k) => {
    root.querySelectorAll(".cust-tabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === k)));
    root.querySelectorAll("[data-pane]").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== k));
  };
  root.querySelectorAll(".cust-tabs [data-tab]").forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
  show(cur);
  return show;
}
// 一覧の中のタブ（フォーム／人の項目 など、一覧の種類を切り替える）
function setupViewTabs() {
  document.querySelectorAll("[data-vtabs]").forEach((bar) => {
    const box = bar.parentElement;
    bar.querySelectorAll("[data-vtab]").forEach((b) => b.addEventListener("click", () => {
      bar.querySelectorAll("[data-vtab]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      box.querySelectorAll(":scope > [data-vpane]").forEach((p) => p.classList.toggle("hidden", p.dataset.vpane !== b.dataset.vtab));
    }));
  });
}
// 一覧のタブを外から選ぶ（ファネル構築の「自動の動き」など）
function selectVtab(view, key) {
  const b = document.querySelector(`#view-${view} [data-vtab="${key}"]`);
  if (b && b.getAttribute("aria-selected") !== "true") b.click();
}
const PANE_VIEWS = ["forms", "deliver", "blueprint", "products", "refer", "deals", "pages"];
const pill = (t, kind = "") => `<span class="pill ${kind}">${esc(t)}</span>`;

// ---------- 添削ルーム ----------
let currentRoom = null;
// 便 8c：左のメニュー。押した項目の画面だけを出し、上のナビにその名前を出す
const VIEWS = ["home", "blueprint", "people", "chat", "rooms", "deals", "ai", "products", "deliver", "settings", "refer", "guide", "forms", "pages", "line", "access", "invites", "site", "web", "recordings", "media", "results", "skills", "contracts", "utagecopy", "chousei"];
// 会員サイト（2026-10-29）：影の DOM の中に描く。顧客管理のその人の画面へは openPerson で移る
let siteUi = null;
// 録画（2026-11-06）：録画の棚も影の DOM の中に描く（public/js/recordings.js）
let recUi = null, mediaUi = null, resultsUi = null, skillsUi = null, webUi = null, contractsUi = null, chouseiUi = null, chouseiOpenId = null;
let ucUi = null;
// 便 20：コネクタだけの画面は無くした。"connect" は行き先の名前としてだけ残す。
// メールを送るコネクタ（ステップ配信）は メール、送らないもの（自動の動き）は ファネル構築 のタブで開く。part を渡すとその 1 件を開く
function openView(name, part) {
  if (name === "connect") {
    const mail = !!part && isMailStep(part);
    const home = mail ? "deliver" : "blueprint";
    openView(home);
    selectVtab(home, mail ? "step" : "auto");
    if (part && part.id != null) openStepById(part.id);
    return;
  }
  const b = document.querySelector(`.side [data-view="${name}"]`);
  if (b) b.click();
  // 便 12a：設計図のページの箱から開いたときは、その 1 枚を開く
  if (name === "pages" && part && part.lp && part.id) openPage(part.id);
}
let peopleLoaded = false, roomsAt = 0;
// 設定の画面を開くたびに読み直す（AI や承認で値が変わっていても、開いたときは新しい値）
function loadSettings() { if ($("setup").open) loadSetup(); loadCommunity(); reloadMail(); loadCalendar(); loadPush(); }
const settingsOpen = () => $("view-settings").style.display !== "none";
function setupViews() {
  document.querySelectorAll(".side [data-view]").forEach((b) => b.addEventListener("click", () => {
    clearErr();
    document.querySelectorAll(".side [data-view]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    for (const v of VIEWS) $("view-" + v).style.display = b.dataset.view === v ? "" : "none";
    $("view-people-wrap").style.display = b.dataset.view === "people" ? "" : "none";
    $("crumb").textContent = b.firstChild.textContent.trim();
    setCrumbSub("");
    setViewGuide(b.dataset.view, b.firstChild.textContent.trim()); // 2026-11-08 題の横の「？」
    // 便 17：顧客管理はメニューから開くと一覧に戻る。開いた画面のまとまりは閉じない
    if (b.dataset.view === "people") custList();
    // 便 18：一覧 → 詳細の画面は、メニューから開くと一覧に戻る
    if (PANE_VIEWS.includes(b.dataset.view)) showPane(b.dataset.view, "list");
    if (b.dataset.view === "home") loadHome();
    if (b.dataset.view === "rooms") { roomsAt = Date.now(); loadRooms(); }
    if (b.dataset.view === "people" && !peopleLoaded) { peopleLoaded = true; search(); }
    if (b.dataset.view === "settings") loadSettings();
    if (b.dataset.view === "blueprint") bp.load();
    if (b.dataset.view === "deliver" || b.dataset.view === "blueprint") loadDeliver();
    if (b.dataset.view === "products") loadProducts();
    if (b.dataset.view === "access") loadAccess();
    if (b.dataset.view === "invites") loadInvites();
    if (b.dataset.view === "deals") loadDeals();
    if (b.dataset.view === "ai") loadAi();
    if (b.dataset.view === "refer") loadReferrals();
    if (b.dataset.view === "guide") loadGuide();
    if (b.dataset.view === "forms") loadForms();
    if (b.dataset.view === "pages") loadPages();
    if (b.dataset.view === "line") loadLine();
    if (b.dataset.view === "utagecopy") {
      if (!ucUi) ucUi = mountUtageCopy($("uc-host"), { getToken: () => token });
      ucUi.open();
    }
    if (b.dataset.view === "chat") openChatView();
    if (b.dataset.view === "web") {
      if (!webUi) webUi = mountWeb($("web-host"), { getToken: () => token });
      webUi.open();
    }
    if (b.dataset.view === "contracts") {
      if (!contractsUi) contractsUi = mountContracts($("contracts-host"), { getToken: () => token });
      contractsUi.open();
    }
    if (b.dataset.view === "chousei") {
      if (!chouseiUi) chouseiUi = mountChousei($("chousei-host"), { getToken: () => token });
      const cid = chouseiOpenId; chouseiOpenId = null;
      chouseiUi.open(cid);
    }
    if (b.dataset.view === "results") {
      if (!resultsUi) resultsUi = mountResults($("results-host"), { getToken: () => token });
      resultsUi.open();
    }
    if (b.dataset.view === "skills") {
      if (!skillsUi) skillsUi = mountSkillShelf($("skills-host"), { getToken: () => token });
      skillsUi.open();
    }
    if (b.dataset.view === "media") {
      if (!mediaUi) mediaUi = mountMedia($("media-host"), { getToken: () => token });
      mediaUi.open();
    }
    if (b.dataset.view === "recordings") {
      if (!recUi) recUi = mountRecordings($("rec-host"), { getToken: () => token });
      recUi.open();
    }
    if (b.dataset.view === "site") {
      if (!siteUi) siteUi = mountSite($("site-host"), { getToken: () => token, openPerson: (id) => { openView("people"); detail(id); } });
      siteUi.open();
    }
  }));
  setupFuncBar();
  // ムダ 7：決済の設定は欄を開いたときに読み、閉じたら伏せ字に戻す
  $("setup").addEventListener("toggle", () => { if ($("setup").open) loadSetup(); else { setupReveal = false; $("setup-body").textContent = "読み込んでいます…"; } });
  $("cust-back").addEventListener("click", custList);
  document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => showPane(b.dataset.back, "list")));
  setupViewTabs();
  document.querySelectorAll(".cust-table [data-sort]").forEach((b) => b.addEventListener("click", () => {
    custSort = { key: b.dataset.sort, dir: custSort.key === b.dataset.sort ? -custSort.dir : (b.dataset.sort === "name" ? 1 : -1) };
    renderCustomers();
  }));
  $("mem").addEventListener("change", renderCustomers);
  setupTopbar();
  $("only-unreplied").addEventListener("change", loadRooms);
  setupLine();
}

// ---------- 便 14c：LINE ----------
let lineAccount = null, lineUser = null;
async function loadLine() {
  const r = await api("/api/admin/line", { token });
  if (!r.ok) { $("line-sum").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  if (!r.account) { $("line-sum").textContent = "LINE のアカウントがまだつながっていません"; $("line-friends").innerHTML = ""; return; }
  lineAccount = r.account;
  const q = r.quota ? `今月の送信 ${r.quota.used == null ? "？" : r.quota.used} 通${r.quota.limit ? ` ／ 上限 ${r.quota.limit} 通` : ""}` : "今月の送信数は読めませんでした";
  $("line-sum").innerHTML = `${esc(q)}・7 日に受けた通知 ${r.received_7d} 件・UTAGE への転送の失敗 ${r.forward_failed_7d > 0 ? `<span class="pill warn">${r.forward_failed_7d} 件</span>` : "0 件"}`;
  $("line-count").textContent = `友だち ${r.count} 人（メール登録で LINE 連携した人 ${r.linked} 人）` + (r.all_followers ? "" : "・Webhook を受けた人だけ（10/10 13:44 から）");
  $("line-friends").innerHTML = r.friends.map((x) => `
    <li data-user="${esc(x.user)}" ${x.user === lineUser ? 'aria-current="true"' : ""}>
      <div style="min-width:0"><div>${esc(x.name || "（名前を読めない）")}</div><div class="sub ellip">${x.last_from === "me" ? "送った：" : ""}${esc(x.last_text || "")}</div></div>
      <div style="text-align:right;flex-shrink:0">${x.blocked ? pill("ブロック", "gray") : x.excluded ? pill("除外", "gray") : x.linked ? pill("LINE 連携済み") : pill("メールなし", "gray")}<div class="sub">${x.last_at ? fmtTime(x.last_at) : ""}</div></div>
    </li>`).join("") || '<li class="note">まだいません。友だち追加かメッセージがあると出ます</li>';
  document.querySelectorAll("#line-friends li[data-user]").forEach((li) => li.addEventListener("click", () => openLine(li.dataset.user)));
}
async function openLine(user) {
  lineUser = user;
  document.querySelectorAll("#line-friends li[data-user]").forEach((li) => li.toggleAttribute("aria-current", li.dataset.user === user));
  const r = await api(`/api/admin/line/thread?account=${encodeURIComponent(lineAccount || "")}&user=${encodeURIComponent(user)}`, { token });
  if (!r.ok) { $("line-detail").innerHTML = '<p class="note">読めませんでした（' + esc(r.error || r.status) + "）</p>"; return; }
  setCrumbSub(r.name || "");
  const item = (m) => m.kind === "notice"
    ? `<div class="notice"><span class="n-d">${esc(m.text)}</span><time>${fmtTime(m.at)}</time></div>`
    : m.from === "them"
      ? `<div class="msg-them"><div class="bubble chat"><div class="pre">${esc(m.text)}</div></div><div class="meta"><time>${fmtTime(m.at)}</time></div></div>`
      : `<div class="msg-me"><div class="bubble chat mine"><div class="pre">${esc(m.text)}</div></div><div class="meta"><time>${fmtTime(m.at)}</time>${m.ok === false ? '<span class="pill warn">送れなかった</span>' : ""}${m.by === "AI" ? '<span class="pill gray">AI から</span>' : ""}</div></div>`;
  $("line-detail").innerHTML = `
    <h2 style="margin-bottom:2px">${esc(r.name || "（名前を読めない）")}</h2>
    <div class="note" style="margin-bottom:12px">${r.person ? `${esc(r.person.email)}・<button class="link" type="button" id="line-person">顧客一覧で開く</button>・<a href="#chat/${esc(r.person.id)}/line">チャットで開く</a>` : "メールの登録はまだ（LINE だけの人）。チャットの「LINE」から手で結べます"}${r.blocked ? "・ブロックされている" : ""}</div>
    <div class="room">${r.messages.map(item).join("") || '<p class="note">B が受けたやりとりはまだありません。</p>'}</div>
    ${r.blocked ? '<p class="note">ブロックされているので送れません。</p>' : `<form id="line-reply" class="stack reply-form">
      <label for="lr-text" class="sr">返す文</label><textarea id="lr-text" rows="3" maxlength="2000" placeholder="LINE で返す文（文字だけ・今月の送信数を 1 通使う）"></textarea>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn" type="submit" id="lr-send">送る</button><span class="note" id="lr-status"></span></div>
    </form>`}`;
  if ($("line-person")) $("line-person").addEventListener("click", () => { openView("people"); detail(r.person.id); });
  if ($("line-reply")) $("line-reply").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("lr-text").value.trim();
    if (!text) { $("lr-status").textContent = "文を入れてください"; return; }
    $("lr-send").disabled = true; $("lr-status").textContent = "送っています…";
    const res = await api("/api/admin/line/reply", { method: "POST", token, body: { account: lineAccount, user, text } });
    if (!res.ok) { $("lr-send").disabled = false; $("lr-status").textContent = "送れませんでした（" + (res.error || res.status) + "）"; return; }
    await openLine(user); loadLine();
  });
}
function lineBcBody(dry) {
  const mode = (document.querySelector('input[name="line-mode"]:checked') || {}).value || "all";
  const filter = {};
  const labels = splitList($("line-labels").value), notLabels = splitList($("line-nolabels").value);
  if (labels.length) filter.labels = labels;
  if (notLabels.length) filter.not_labels = notLabels;
  if ($("line-member").value) filter.member = $("line-member").value === "true";
  return { account: lineAccount, mode, filter, text: $("line-bc-text").value, dry };
}
const lineCountText = (r) => `送る相手 ${r.targets} 人（ブロック ${r.blocked}・除外 ${r.excluded}${r.not_linked ? `・メール未登録で LINE に送れない ${r.not_linked}` : ""}）`;
// ---------- 便 L2：キーワードの自動応答 ----------
let arAccount = null, arRows = [];
const arJoin = (msgs) => (msgs || []).map((m) => m.type === "image" ? "画像 " + m.url : m.text).join("\n---\n");
const arSplit = (t) => String(t || "").split(/\n-{3,}\n/).map((x) => x.trim()).filter(Boolean).map((x) => /^画像 https:[/][/]\S+$/.test(x) ? { type: "image", url: x.slice(3) } : { type: "text", text: x });
async function loadReplies() {
  const q = arAccount ? `?account=${encodeURIComponent(arAccount)}` : "";
  const r = await api("/api/admin/line/replies" + q, { token });
  if (!r.ok) { $("line-ar-sum").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  arAccount = r.account;
  if (r.accounts) $("line-ar-account").innerHTML = r.accounts.map((a) => `<option value="${esc(a)}" ${a === arAccount ? "selected" : ""}>${esc(a)}</option>`).join("");
  arRows = r.replies || [];
  $("line-ar-sum").textContent = `${r.count} 件（有効 ${r.active} 件）`;
  $("line-ar-rows").innerHTML = arRows.map((x) => `<tr>
    <td>${x.active ? pill("有効") : pill("下書き", "gray")}</td>
    <td>${esc(x.name)}${x.source ? `<div class="sub">${esc(x.source.startsWith("utage:") ? "UTAGE からコピーした" : x.source)}</div>` : ""}</td>
    <td>${x.keywords.map((k) => esc(k)).join("・")}<div class="sub">${x.match === "part" ? "文に入っている" : "同じ文"}</div></td>
    <td class="ellip" style="max-width:260px">${x.template_name ? "テンプレート「" + esc(x.template_name) + "」" : esc(arJoin(x.messages).slice(0, 80))}</td>
    <td>${x.hits} 回${x.last_hit_at ? `<div class="sub">${fmtTime(x.last_hit_at)}</div>` : ""}</td>
    <td style="white-space:nowrap"><button class="btn ghost small" type="button" data-ar-edit="${esc(x.id)}" aria-label="「${esc(x.name)}」を編集">編集</button>
      <button class="btn ${x.active ? "ghost " : ""}small" type="button" data-ar-toggle="${esc(x.id)}" aria-label="「${esc(x.name)}」を${x.active ? "停止" : "有効にする"}">${x.active ? "停止" : "有効にする"}</button></td>
  </tr>`).join("") || '<tr><td colspan="6" class="note">まだありません。「新規作成」から作れます</td></tr>';
  document.querySelectorAll("[data-ar-edit]").forEach((b) => b.addEventListener("click", () => arEdit(b.dataset.arEdit, b)));
  document.querySelectorAll("[data-ar-toggle]").forEach((b) => b.addEventListener("click", async () => {
    const x = arRows.find((y) => y.id === b.dataset.arToggle); if (!x) return;
    b.disabled = true;
    const res = await api("/api/admin/line/replies/active", { method: "POST", token, body: { account: arAccount, ids: [x.id], active: !x.active } });
    b.disabled = false;
    $("line-ar-sum").textContent = res.ok ? `「${x.name}」を${x.active ? "停止しました" : "有効にしました"}` : "変えられませんでした（" + (res.error || res.status) + "）";
    if (res.ok) await loadReplies();
    const again = document.querySelector(`[data-ar-toggle="${CSS.escape(x.id)}"]`); if (again) again.focus();
  }));
}
// M2b：LINE の画像の確かめ（サーバーの lineImageProblem と同じ名前）
const AR_IMG_ERR = {
  need_preview: (r) => `「${r.name}」は 1MB を超えるので、LINE 用のプレビューが要ります。「メディアから画像を選ぶ」で選び直してください`,
  line_image_type: (r) => `「${r.name}」は LINE で送れない形式です（png か jpg だけ）`,
  line_image_too_big: (r) => `「${r.name}」は 10MB を超えていて LINE で送れません`,
  line_image_link_closed: () => "画像の共有リンクが止まっているか期限切れです。メディアの画面で戻すか、選び直してください",
  line_image_no_file: () => "画像のファイルがまだ写し終わっていないか、消されています",
  line_image_unknown: () => "画像の住所がメディアの棚の共有リンクとして見つかりません。選び直してください",
  bad_image_url: () => "画像の住所は https:// から入れてください",
};
let arOpener = null;
function arEdit(id, opener) {
  arOpener = opener || null;
  const x = arRows.find((y) => y.id === id) || null;
  $("ar-id").value = x ? x.id : "";
  $("ar-name").value = x ? x.name : "";
  $("ar-keywords").value = x ? x.keywords.join("\n") : "";
  $("ar-match").value = x ? x.match : "all";
  $("ar-messages").value = x ? arJoin(x.messages) : "";
  $("ar-sort").value = x ? x.sort : 100;
  const tpl = x && x.template_name;
  $("ar-msg-wrap").classList.toggle("hidden", !!tpl);
  $("ar-tpl-note").classList.toggle("hidden", !tpl);
  $("ar-tpl-note").textContent = tpl ? `返す中身はテンプレート「${x.template_name}」です（AI の道具 save_line_template で編集できます）` : "";
  $("ar-remove").classList.toggle("hidden", !x);
  $("ar-status").textContent = "";
  $("line-ar-form").classList.remove("hidden");
  $("ar-name").focus();
}
function arClose() { $("line-ar-form").classList.add("hidden"); if (arOpener && document.body.contains(arOpener)) arOpener.focus(); }
function setupReplies() {
  $("line-ar-open").addEventListener("click", () => {
    const open = $("line-ar").classList.toggle("hidden") === false;
    $("line-ar-open").setAttribute("aria-expanded", String(open));
    $("line-ar-open").textContent = open ? "キーワードの自動応答 ▲" : "キーワードの自動応答 ▼";
    if (open) loadReplies();
  });
  $("line-ar-account").addEventListener("change", () => { arAccount = $("line-ar-account").value; arClose(); loadReplies(); });
  $("line-ar-new").addEventListener("click", (e) => arEdit(null, e.currentTarget));
  $("ar-cancel").addEventListener("click", arClose);
  // メディアの便 M2b：棚から画像を選んで「画像 住所」の吹き出しを足す（1MB を超える画像はプレビューを作る）
  $("ar-pick").addEventListener("click", async (e) => {
    const box = $("ar-messages");
    const n = arSplit(box.value).length;
    if (n >= 5) { $("ar-status").textContent = "吹き出しは 5 つまでです。どれかを削除してから追加してください"; box.focus(); return; }
    const got = await pickMedia({ getToken: () => token, mode: "line", label: "LINE 自動応答：" + ($("ar-name").value.trim() || "名前なし"), opener: e.currentTarget });
    if (!got) return;
    box.value = (box.value.trim() ? box.value.replace(/\s+$/, "") + "\n---\n" : "") + "画像 " + got.url;
    $("ar-status").textContent = `「${got.name}」の画像を追加しました。保存すると反映されます`;
    box.focus();
  });
  $("line-ar-form").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); arClose(); } });
  $("ar-remove").addEventListener("click", async () => {
    const id = $("ar-id").value; if (!id) return;
    const x = arRows.find((y) => y.id === id);
    if (x && x.active) { $("ar-status").textContent = "有効のままは削除できません。先に「停止」を押してください"; return; }
    if (!confirm(`「${x ? x.name : ""}」を削除します。よろしいですか？`)) return;
    const res = await api("/api/admin/line/replies", { method: "POST", token, body: { account: arAccount, id, remove: true } });
    if (!res.ok) { $("ar-status").textContent = "削除できませんでした（" + (res.error || res.status) + "）"; return; }
    arClose(); await loadReplies(); $("line-ar-sum").textContent = "削除しました";
  });
  $("line-ar-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("ar-id").value;
    const keywords = $("ar-keywords").value.split(/\n+/).map((k) => k.trim()).filter(Boolean);
    if (!keywords.length) { $("ar-status").textContent = "キーワードを 1 つ以上入れてください"; $("ar-keywords").focus(); return; }
    const x = arRows.find((y) => y.id === id);
    const body = { account: arAccount, id: id || undefined, name: $("ar-name").value, keywords, match: $("ar-match").value, sort: Number($("ar-sort").value) };
    if (!(x && x.template_id)) {
      body.messages = arSplit($("ar-messages").value);
      if (!body.messages.length) { $("ar-status").textContent = "返す文を入れてください"; $("ar-messages").focus(); return; }
    }
    $("ar-save").disabled = true; $("ar-status").textContent = "保存しています…";
    const res = await api("/api/admin/line/replies", { method: "POST", token, body });
    $("ar-save").disabled = false;
    if (!res.ok) { $("ar-status").textContent = AR_IMG_ERR[res.error] ? AR_IMG_ERR[res.error](res) : "保存できませんでした（" + (res.error || res.status) + (res.max ? `・${res.max} まで` : "") + "）"; return; }
    arClose(); await loadReplies();
    $("line-ar-sum").textContent = `「${body.name || keywords[0]}」を保存しました` + (res.overlap ? `（有効な「${res.overlap.join("・")}」とキーワードが重なっています）` : "");
  });
}
function setupLine() {
  setupReplies();
  $("line-bc-open").addEventListener("click", () => $("line-bc").classList.toggle("hidden"));
  document.querySelectorAll('input[name="line-mode"]').forEach((x) => x.addEventListener("change", () => $("line-bc-filter").classList.toggle("hidden", x.value !== "filter" || !x.checked)));
  $("line-bc-count").addEventListener("click", async () => {
    const r = await api("/api/admin/line/broadcast", { method: "POST", token, body: lineBcBody(true) });
    $("line-bc-status").textContent = r.ok ? lineCountText(r) : "数えられませんでした（" + (r.error || r.status) + "）";
  });
  $("line-bc").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!$("line-bc-text").value.trim()) { $("line-bc-status").textContent = "送る文を入れてください"; return; }
    const pre = await api("/api/admin/line/broadcast", { method: "POST", token, body: lineBcBody(true) });
    if (!pre.ok) { $("line-bc-status").textContent = "数えられませんでした（" + (pre.error || pre.status) + "）"; return; }
    if (!pre.targets) { $("line-bc-status").textContent = "送る相手が 0 人です"; return; }
    if (!confirm(`${lineCountText(pre)}\nLINE で送ります。今月の送信数を ${pre.targets} 通使います。送りますか？`)) return;
    $("line-bc-send").disabled = true; $("line-bc-status").textContent = "送っています…";
    const r = await api("/api/admin/line/broadcast", { method: "POST", token, body: lineBcBody(false) });
    $("line-bc-send").disabled = false;
    $("line-bc-status").textContent = r.ok ? `送りました：${r.sent} 人` : "送れませんでした（" + (r.error || r.status) + `・送れた ${r.sent || 0} 人）`;
    if (r.ok) $("line-bc-text").value = "";
    loadLine();
  });
}

async function loadRooms() {
  const r = await api("/api/admin/rooms" + ($("only-unreplied").checked ? "?only_unreplied=1" : ""), { token });
  if (!r.ok) { $("rooms-count").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  const badge = $("rooms-badge");
  badge.textContent = r.unreplied_total > 0 ? String(r.unreplied_total) : "";
  badge.classList.toggle("hidden", !(r.unreplied_total > 0));
  setChip("chip-rooms", r.unreplied_total);
  $("rooms-count").textContent = r.count === 0 ? "部屋は 0 件です" : `${r.count} 部屋・未返信 ${r.unreplied_total} 件`;
  $("rooms").innerHTML = r.rooms.map((x) => `
    <li data-id="${x.person_id}" ${x.person_id === currentRoom ? 'aria-current="true"' : ""}>
      <div style="min-width:0"><div>${esc(x.name || x.email)}</div><div class="sub ellip">${x.last_from === "cyanin" ? "返した：" : ""}${esc(x.last_text)}</div></div>
      <div style="text-align:right;flex-shrink:0">${x.lesson_open > 0 ? `<span class="pill warn">教材の質問 ${x.lesson_open}</span> ` : ""}${x.unreplied > 0 ? `<span class="pill warn">未返信 ${x.unreplied}</span>` : x.unread_for_admin > 0 ? `<span class="pill warn">未読 ${x.unread_for_admin}</span>` : x.lesson_open > 0 ? "" : '<span class="pill gray">読んだ</span>'}<div class="sub">${fmtTime(x.last_at)}</div></div>
    </li>`).join("");
  document.querySelectorAll("#rooms li").forEach((li) => li.addEventListener("click", () => openRoom(li.dataset.id)));
}

// 便 15b：部屋の枠（corr 添削／chat やり取り）。別の部屋を開くと、添削の未返信があれば添削、無ければやり取りから
let roomPane = "corr";
async function openRoom(id, focusId, pane) {
  const switched = currentRoom !== id;
  currentRoom = id;
  document.querySelectorAll("#rooms li").forEach((li) => li.toggleAttribute("aria-current", li.dataset.id === id));
  const r = await api("/api/admin/rooms/" + id, { token });
  if (!r.ok || !r.found) { $("room-detail").innerHTML = '<p class="note">読めませんでした。</p>'; return; }
  const subs = Object.fromEntries(r.messages.filter((m) => m.from === "student" && m.kind !== "chat").map((m) => [m.id, m]));
  const target = focusId && subs[focusId] && !subs[focusId].replied ? subs[focusId] : subs[r.unreplied[0]];
  const block = (label, text) => `<div class="rb"><div class="rb-l">${label}</div><div class="rb-t">${esc(text) || '<span class="note">（なし）</span>'}</div></div>`;
  const answered = new Set(r.messages.filter((m) => m.from === "cyanin" && m.reply_to != null).map((m) => String(m.reply_to)));
  const openQs = r.messages.filter((m) => m.kind === "chat" && m.from === "student" && m.lesson && !answered.has(String(m.id)));
  if (pane === "chat" || pane === "corr") roomPane = pane;
  else if (switched) roomPane = r.unreplied.length ? "corr" : "chat";
  const imgs = (m) => m.images.length ? `<div class="imgs">${m.images.map((k) => `<img data-key="${esc(k)}" alt="生徒の画像">`).join("")}</div>` : "";
  const corrHtml = (m) => m.from === "student"
    ? `<div class="msg-them"><div class="bubble">${m.text ? `<div class="pre">${esc(m.text)}</div>` : ""}${imgs(m)}</div>
        <div class="meta"><time>${fmtTime(m.at)}</time>${m.replied ? '<span class="pill gray">返信済み</span>' : `<button class="link" data-reply="${m.id}">${target && target.id === m.id ? "この投稿に返す（選択中）" : "この投稿に返す"}</button>`}</div></div>`
    : `<div class="msg-me"><div class="reply card"><div class="reply-h">返した添削${m.actor === "mcp" ? "（AI から）" : ""}</div>${correctionHtml(m)}</div>
        <div class="meta"><time>${fmtTime(m.at)}</time>${m.read_by_student ? '<span class="pill gray">既読</span>' : ""}</div></div>`;
  // 教材の質問は、そのカードの中で答える（下のメッセージの欄とは別。押し忘れで、ふつうのメッセージにならない）
  const questionHtml = (m) => {
    const done = answered.has(String(m.id));
    return `<div class="msg-them"><div class="qcard${done ? "" : " open"}">
        <div><span class="pill${done ? " gray" : " warn"}">教材の質問：${esc(m.lesson.title)}</span></div>
        ${m.text ? `<div class="pre">${esc(m.text)}</div>` : ""}${imgs(m)}
        ${done ? '<div><span class="pill gray">答えた</span></div>' : `<form class="qa-form" data-qa="${m.id}">
          <label class="sr" for="qa-${m.id}">この質問への答え</label><textarea id="qa-${m.id}" rows="3" maxlength="8000" placeholder="この質問への答え（生徒の教材の下にも出ます）"></textarea>
          <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="submit">答える</button><span class="note qa-st"></span></div>
        </form>`}
      </div><div class="meta"><time>${fmtTime(m.at)}</time></div></div>`;
  };
  const chatHtml = (m) => m.from === "student"
    ? (m.lesson ? questionHtml(m) : `<div class="msg-them"><div class="bubble chat">${m.text ? `<div class="pre">${esc(m.text)}</div>` : ""}${imgs(m)}</div>
        <div class="meta"><time>${fmtTime(m.at)}</time><span class="pill gray">メッセージ</span></div></div>`)
    : `<div class="msg-me"><div class="bubble chat mine"><div class="pre">${esc(m.text)}</div></div>
        <div class="meta"><time>${fmtTime(m.at)}</time>${m.lesson ? `<span class="pill gray">「${esc(m.lesson.title)}」への答え</span>` : ""}${m.actor === "mcp" ? '<span class="pill gray">AI から</span>' : ""}${m.read_by_student ? '<span class="pill gray">既読</span>' : ""}</div></div>`;
  const corrLine = (m) => `<div class="notice"><span class="pill gray">${m.from === "student" ? (m.replied ? "添削の依頼（返した）" : "添削の依頼") : "添削を返した"}</span><button class="link" type="button" data-rpane="corr">添削の枠で見る</button><time>${fmtTime(m.at)}</time></div>`;
  const corrMsgs = r.messages.filter((m) => m.kind !== "chat");
  const chatItems = [
    ...r.messages.filter((m) => m.kind === "chat").map((m) => ({ id: m.id, html: chatHtml(m) })),
    ...corrMsgs.map((m) => ({ id: m.id, html: corrLine(m) })),
    ...(r.notices || []).map((n) => ({ id: n.id, html: noticeHtml(n) })),
  ].sort((a, b) => a.id - b.id);
  const tab = (p, label, n) => `<button type="button" role="tab" data-rpane="${p}" aria-selected="${roomPane === p}">${label}${n > 0 ? `<span class="badge">${n}</span>` : ""}</button>`;
  $("room-detail").innerHTML = `
    <h2 style="margin-bottom:2px">${esc(r.person.name || "（名前なし）")}</h2>
    <div class="note" style="margin-bottom:12px">${esc(r.person.email)}</div>
    <div class="rtabs" role="tablist" aria-label="部屋の枠">${tab("corr", "添削", r.unreplied.length)}${tab("chat", "やり取り", openQs.length)}</div>
    ${roomPane === "corr" ? `
    <div class="room">${corrMsgs.map(corrHtml).join("") || '<p class="note">添削のやりとりはまだありません。</p>'}</div>
    ${target ? `
    <form id="reply" class="stack reply-form">
      <h3>3 欄で返す</h3>
      <div><label for="r-orig">原文</label><textarea id="r-orig" rows="4">${esc(target.text)}</textarea></div>
      <div><label for="r-corr">添削後</label><textarea id="r-corr" rows="5">${esc(target.text)}</textarea></div>
      <div><label for="r-com">コメント</label><textarea id="r-com" rows="3" placeholder="どこを、なぜ直したか"></textarea></div>
      <details class="notes-edit" id="r-notes-box"><summary class="note">長文の指摘を追加（原文の範囲に番号を付けて、生徒の画面で左右に並べる）</summary>
        <p class="note">原文の欄で範囲を選んでから「選んだ部分を引用にする」を押すか、引用の欄に原文の一部をそのままコピーしてください。</p>
        <div id="r-notes"></div>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn ghost small" type="button" id="r-quote">選んだ部分を引用にする</button><button class="btn ghost small" type="button" id="r-addnote">指摘を 1 つ追加</button></div>
      </details>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn" type="submit" id="r-send">返す</button><span class="note" id="r-status"></span></div>
    </form>` : '<p class="note" style="margin-top:12px">この部屋に添削の未返信はありません。</p>'}` : `
    <div class="room">${chatItems.map((x) => x.html).join("") || '<p class="note">やり取りはまだありません。</p>'}</div>
    <form id="chat" class="stack reply-form">
      <h3>メッセージを送る</h3>
      <label for="ch-text" class="sr">メッセージ</label><textarea id="ch-text" rows="3" maxlength="8000" placeholder="添削以外のやりとり（連絡など）。教材の質問には、その質問のカードの中で答えてください"></textarea>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn" type="submit" id="ch-send">送る</button><span class="note" id="ch-status"></span></div>
    </form>`}`;
  $("room-detail").querySelectorAll("[data-rpane]").forEach((b) => b.addEventListener("click", () => openRoom(id, focusId, b.dataset.rpane)));
  if ($("chat")) $("chat").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("ch-text").value.trim();
    if (!text) { $("ch-status").textContent = "メッセージを入れてください"; return; }
    $("ch-send").disabled = true;
    const res = await api(`/api/admin/rooms/${id}/message`, { method: "POST", token, body: { text } });
    if (!res.ok) { $("ch-send").disabled = false; $("ch-status").textContent = "送れませんでした（" + (res.error || res.status) + "）"; return; }
    await openRoom(id); if (current === id) detail(id);
  });
  $("room-detail").querySelectorAll("form[data-qa]").forEach((f) => f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = f.querySelector("textarea").value.trim();
    const st = f.querySelector(".qa-st");
    if (!text) { st.textContent = "答えを入れてください"; return; }
    f.querySelector("button").disabled = true;
    const res = await api(`/api/admin/rooms/${id}/message`, { method: "POST", token, body: { text, reply_to: Number(f.dataset.qa) } });
    if (!res.ok) { f.querySelector("button").disabled = false; st.textContent = "送れませんでした（" + (res.error || res.status) + "）"; return; }
    await openRoom(id); loadRooms(); if (current === id) detail(id);
  }));
  $("room-detail").querySelectorAll("img[data-key]").forEach(async (img) => {
    try { img.src = await authImage("/api/admin/image?key=" + encodeURIComponent(img.dataset.key), token); }
    catch (_) { img.alt = "画像を読めませんでした"; img.classList.add("broken"); }
  });
  $("room-detail").querySelectorAll("[data-reply]").forEach((b) => b.addEventListener("click", () => openRoom(id, Number(b.dataset.reply), "corr")));
  wireNotes($("room-detail"));
  if (target && $("reply")) {
    // 便 6a：長文の指摘の行（引用・指摘・外す）
    const addNote = (quote = "") => {
      const row = document.createElement("div");
      row.className = "nrow";
      row.innerHTML = `<textarea class="n-q" placeholder="引用（原文の一部）"></textarea><textarea class="n-t" placeholder="指摘"></textarea><button class="btn ghost small" type="button" aria-label="この指摘を削除">×</button>`;
      row.querySelector(".n-q").value = quote;
      row.querySelector("button").addEventListener("click", () => row.remove());
      $("r-notes").appendChild(row);
      $("r-notes-box").open = true;
      row.querySelector(quote ? ".n-t" : ".n-q").focus();
    };
    $("r-addnote").addEventListener("click", () => addNote());
    $("r-quote").addEventListener("click", () => {
      const ta = $("r-orig");
      const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
      if (!sel) { $("r-status").textContent = "原文の欄で範囲を選んでから押してください"; return; }
      addNote(sel);
    });
  }
  if (target && $("reply")) $("reply").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!$("r-corr").value.trim()) { $("r-status").textContent = "添削後を入れてください"; return; }
    $("r-send").disabled = true;
    const res = await api(`/api/admin/rooms/${id}/reply`, { method: "POST", token, body: {
      reply_to: target.id, original: $("r-orig").value, corrected: $("r-corr").value, comment: $("r-com").value,
      notes: [...document.querySelectorAll("#r-notes .nrow")].map((r) => ({ quote: r.querySelector(".n-q").value, text: r.querySelector(".n-t").value })),
    } });
    const why = { quote_not_in_original: "引用が原文に見つかりません", note_without_text: "指摘が空の行があります", too_many_notes: "指摘は 30 件までです" };
    if (!res.ok) { $("r-send").disabled = false; $("r-status").textContent = (why[res.error] ? why[res.error] + (res.index !== undefined ? `（上から ${res.index + 1} つ目）` : "") : "返せませんでした（" + (res.error || res.status) + "）"); return; }
    await openRoom(id); loadRooms(); if (current === id) detail(id);
  });
  loadRooms();
}

// ---------- 予約と商談（便 4・便 18 で一覧の表 → 詳細） ----------
const STAGE = { booked: "相談予約", done: "面談済", won: "成約", lost: "失注", none: "" };
let seminarsCache = [];
async function loadDeals(focusId, msg) {
  const c = await api("/api/admin/consults", { token });
  if (!c.ok) { $("consults-count").textContent = "読めませんでした（" + (c.error || c.status) + "）"; }
  else {
    $("consults-count").textContent = c.count === 0 ? "これからの予約は 0 件です。予約が入ると、ここに日時の順で並びます" : `これからの予約 ${c.count} 件。行を押すと顧客一覧でその人の詳細が開きます`;
    table("consults", [
      { key: "slot", label: "日時", html: (x) => esc(x.label) },
      { key: "name", label: "名前", sortVal: (x) => x.name || x.email, html: (x) => `<div class="c-name">${esc(x.name || x.email)}</div>` },
      { key: "topic", label: "相談したいこと", nosort: true, cls: "c-src", html: (x) => `<span class="sub">${esc(x.topic || "（未記入）")}</span>` },
      { key: "stage", label: "段階", html: (x) => pill(STAGE[x.stage] || x.stage, "warn") },
    ], c.consults, (x) => { openView("people"); detail(x.person_id); }, "これからの予約はありません");
  }
  await loadBookingTypes();
  const s = await api("/api/admin/seminars", { token });
  if (!s.ok) { $("sem-count").textContent = "読めませんでした"; return; }
  seminarsCache = s.seminars;
  $("sem-new").classList.remove("hidden");
  if (!semNewWired) { semNewWired = true; $("sem-new").addEventListener("click", () => seminarEditor(null)); }
  $("sem-count").textContent = `${s.seminars.length} 件・これから ${s.seminars.filter((x) => !x.past).length}`;
  await loadCampaigns();
  const smRows = campRows("seminars", "seminar", s.seminars, (x) => x.id, () => loadDeals());
  table("seminars", [
    { key: "starts_at", label: "日時", html: (x) => esc(x.label) },
    { key: "title", label: "題名", html: (x) => `<div class="c-name">${esc(x.title)}</div>` },
    { key: "registrants", label: "申込", html: (x) => `${x.registrants} 人` + (x.capacity ? `<div class="sub">定員 ${x.capacity}</div>` : "") },
    campCol("seminar", (x) => x.id),
    { key: "past", label: "状態", sortVal: (x) => (x.past ? 1 : 0), html: (x) => x.past ? pill("終了", "gray") : pill("これから") },
  ], smRows, (x) => openSeminar(x.id), s.seminars.length ? "ここに当たるセミナーはありません" : "まだありません。「新規作成」から回を作ります");
  if (focusId) openSeminar(focusId, { msg });
}

// ---------- 予約メニュー（旧 予約の種類・2026-11-05 デモ v5 に Naoki OK）。一覧 → 編集（左に設定の並び） ----------
// 用語は一般的なツールに寄せる（2026-11-05 Naoki）：予約メニュー・基本設定・公開範囲・受付時間・予約フォーム・リマインド・予約一覧
let btCache = [], btWired = false, currentBt = null, btEntCounts = {};
const WD_LABEL = ["日", "月", "火", "水", "木", "金", "土"];
const BT_WHY = {
  bad_audience: "公開範囲を選択してください", bad_entitlements: "会員プランの名前が正しくありません", bad_questions: "質問は 12 件までです", bad_question_label: "質問を入力してください（80 字まで）", bad_question_key: "質問の並びが正しくありません", bad_question_options: "選択肢を 2 つ以上入力してください（1 つ 60 字まで）", bad_after_actions: "予約後の連携先が正しくありません", bad_reminders: "通知の設定が正しくありません", staff_not_found: "その担当者は見つかりません", template_not_found: "そのテンプレートは見つかりません",
  bad_title: "タイトルを入力してください（80 字まで）", bad_slug: "URL 名は英小文字・数字・ハイフンの 2〜41 字（例 consult-30）", slug_taken: "その URL 名はほかのメニューで使われています",
  bad_minutes: "所要時間は 10〜240 分", bad_weekdays: "曜日を 1 つ以上選択してください", bad_times: "受付時間は「10:00-12:00,20:00-22:00」の形で入力してください",
  bad_days_ahead: "予約受付期間は 1〜90 日", bad_min_notice_hours: "予約締切は 0〜168 時間", bad_remind_minutes: "前日のリマインドは 1〜168 時間前（空欄で送らない）",
  bad_zoom_url: "Zoom の URL は https:// から入力してください", thanks_page_not_found: "そのページが見つかりません", bad_description: "説明は 1000 字までです", bad_color: "色が正しくありません", bad_allowed_members: "個別ユーザーは 200 人までです",
  bad_week_hours: "受付時間を 1 つ以上選択してください", bad_date_overrides: "特定日の時間は「10:00-12:00,15:00-16:00」の形で入力してください（5 分刻み・重ならない）", bad_durations: "所要時間は 10〜240 分（5 分刻み）を 6 つまで",
  bad_slot_step: "開始時刻の間隔が正しくありません", bad_buffer_before: "前のバッファは 0〜120 分", bad_buffer_after: "後のバッファは 0〜120 分", bad_max_per_day: "1 日の上限件数は 1〜50 件", bad_max_total: "先着の数は 1〜500 件", bad_max_per_person: "1 人あたりの予約上限は 1〜10 件", bad_cancel_hours: "キャンセル・変更の期限は 0〜168 時間前",
};
const BT_ENT = [["shiarabo_basic", "シアラボ"], ["shiarabo_pilot", "先行"], ["shiarabo_next_premium", "NEXT プレミアム"], ["shiarabo_next_standard", "NEXT スタンダード"], ["shiarabo_trial", "お試しライト"], ["shiarabo_monitor", "モニター"], ["note_membership", "メンシプ"], ["guest", "ゲスト"]];
const BT_COLORS = ["#5e5ce6", "#b45309", "#0d9488", "#be123c", "#2563eb", "#4d7c0f"];
const BT_DUR = [15, 30, 45, 60, 90, 120];
const btAud = (t) => ((t.audience || "public") === "member" ? "会員限定" : "一般公開");
async function loadBookingTypes() {
  const r = await api("/api/admin/booking-types", { token });
  if (!r.ok) { $("bt-count").textContent = "読み込めませんでした（" + (r.error || r.status) + "）"; return; }
  btCache = r.types || []; btEntCounts = r.ent_counts || {};
  await loadStaff(); wireStaff();
  const store = r.store === "production";
  $("bt-new").classList.toggle("hidden", !store);
  if (store && !btWired) { btWired = true; $("bt-new").addEventListener("click", () => bookingTypeEditor(null)); }
  $("bt-count").textContent = `${r.count} 件・受付中 ${btCache.filter((t) => t.active).length}`;
  await loadCampaigns();
  const rows = campRows("btypes", "booking", btCache, (t) => t.id, () => loadBookingTypes());
  table("btypes", [
    { key: "title", label: "タイトル", html: (t) => `<div class="c-name"><span class="bt-dot" style="background:${esc(t.color || "#b45309")}"></span>${esc(t.title)}</div><div class="sub">${t.minutes} 分</div>` },
    { key: "audience", label: "公開範囲", sortVal: (t) => btAud(t), html: (t) => `<span class="sub">${btAud(t)}</span>` },
    { key: "weekdays", label: "受付時間", nosort: true, cls: "c-src", html: (t) => `<span class="sub">${esc((t.weekdays || []).map((w) => WD_LABEL[w]).join("・"))}　${esc(t.times)}</span>` },
    { key: "upcoming", label: "今後の予約", html: (t) => `${t.upcoming} 件` },
    { key: "active", label: "状態", sortVal: (t) => (t.active ? 1 : 0), html: (t) => t.active ? pill("受付中") : pill("停止中", "gray") },
  ], rows, (t) => openBookingType(t.id), btCache.length ? "該当する予約メニューはありません" : "まだありません。「新規作成」から作成します");
}
const BT_NAV = [
  ["basic", "基本設定", "タイトル・所要時間・場所", '<path d="M4 6h16M4 12h10M4 18h7"/>'],
  ["who", "公開範囲", "会員プラン・個別ユーザー", '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c0-3 2.5-5.5 5.5-5.5s5.5 2.5 5.5 5.5M16 11l2 2 4-4"/>'],
  ["hours", "受付時間", "基本の受付時間・特定日", '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'],
  ["rules", "予約ルール", "締切・上限・バッファ", '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9.5 2.8h5"/>'],
  ["form", "予約フォーム", "予約時の質問", '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>'],
  ["remind", "リマインド", "通知のタイミング・テンプレート", '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4"/>'],
  ["list", "予約一覧", "今後・過去", '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'],
];
async function openBookingType(id, opts = {}) {
  currentBt = id;
  showPane("deals", "detail", "読み込んでいます…", "予約メニュー一覧へ");
  $("seminar-detail").innerHTML = '<p class="note">読み込んでいます…</p>';
  await Promise.all([loadCampaigns(true), loadPagesCache()]);
  const [r, sl] = await Promise.all([api("/api/admin/booking-types/" + id, { token }), api("/api/admin/booking-types/" + id + "/slots", { token })]);
  if (currentBt !== id) return;
  if (!r.ok || !r.found) { $("seminar-detail").innerHTML = `<p class="note">読み込めませんでした（${esc(r.error || "見つかりません")}）</p>`; return; }
  const t = r.type, pane = opts.tab || "basic";
  showPane("deals", "detail", t.title, "予約メニュー一覧へ");
  const upcoming = r.bookings.filter((b) => !b.past);
  $("seminar-detail").innerHTML = headHtml({
    title: t.title,
    sub: esc(`${t.minutes} 分・${btAud(t)}`),
    pills: [t.active ? pill("受付中") : pill("停止中", "gray"), pill(`今後の予約 ${upcoming.length}`, "gray"), pill(`現在の空き ${sl.ok ? sl.count : "—"}`, "gray")],
    actions: t.audience === "member" ? '<a class="btn ghost small" href="/app?ch=next#booking" target="_blank" rel="noopener">プレビュー ↗</a>' : "",
    foot: campPicker("booking", t.id),
  }) + `${opts.msg ? `<p class="msg ok" style="margin:12px 0 0" role="status">${esc(opts.msg)}</p>` : ""}
    <div class="bt-lay"><nav class="bt-nav" role="tablist" aria-label="設定">${BT_NAV.map(([k, n, d, ic]) => `<button type="button" role="tab" data-btp="${k}" aria-selected="${k === pane}"><span class="ico"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg></span><span><b>${n}${k === "list" ? ` <small class="cnt">${upcoming.length}</small>` : ""}</b><small>${d}</small></span></button>`).join("")}</nav>
    <div>${bookingTypeForm(t, r)}
      <section class="card hidden" data-btpane="remind">${btRemindHtml()}</section>
      <section class="card hidden" data-btpane="list"><h3 class="bt-h">予約一覧</h3><div class="seg" role="group" aria-label="期間"><button type="button" data-bl="up" aria-pressed="true">今後 ${upcoming.length}</button><button type="button" data-bl="past" aria-pressed="false">過去 ${r.bookings.length - upcoming.length}</button></div><div id="bb-table" class="table-wrap"></div></section>
    </div></div>`;
  const show = (k) => {
    document.querySelectorAll("#seminar-detail [data-btp]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.btp === k)));
    document.querySelectorAll("#seminar-detail [data-btpane]").forEach((p) => p.classList.toggle("hidden", p.dataset.btpane !== k));
  };
  document.querySelectorAll("#seminar-detail [data-btp]").forEach((b) => b.addEventListener("click", () => show(b.dataset.btp)));
  show(pane);
  wireCampPicker($("seminar-detail"), () => loadBookingTypes());
  wireBookingTypeForm(t, r);
  wireBtRemind(t);
  const drawList = (which) => table("bb-table", [
    { key: "slot", label: "日時", html: (b) => esc(b.label) },
    { key: "name", label: "予約者", sortVal: (b) => b.name || b.email, html: (b) => `<div class="c-name">${esc(b.name || b.email)}</div><div class="sub">${esc(b.email)}</div>` },
    { key: "topic", label: "回答", nosort: true, cls: "c-src", html: (b) => (b.answers && b.answers.length)
      ? b.answers.filter((x) => x.value).map((x) => `<div class="sub"><b>${esc(x.label)}</b>：${esc(x.value.length > 80 ? x.value.slice(0, 80) + "…" : x.value)}</div>`).join("") || '<span class="sub">（未入力）</span>'
      : `<span class="sub">${esc(b.topic || "（未入力）")}</span>` },
  ], r.bookings.filter((b) => (which === "up" ? !b.past : b.past)), (b) => { openView("people"); detail(b.person_id); }, which === "up" ? "今後の予約はありません" : "過去の予約はありません");
  drawList("up");
  document.querySelectorAll("#seminar-detail [data-bl]").forEach((b) => b.addEventListener("click", () => { document.querySelectorAll("#seminar-detail [data-bl]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); drawList(b.dataset.bl); }));
}
// 予約フォームの質問（1 行の一覧 → 押した 1 件だけ開いて編集）
// 予約フォームの質問（便③）：状態は btQS。行を押すと 1 行だけ開いて編集、⋮⋮ を引っぱって並べ替え
const BT_QT = { text: ["Aa", "短文"], textarea: ["¶", "長文"], radio: ["◉", "単一選択"], check: ["☑", "複数選択"], number: ["#", "数値"] };
const BT_CHOICE = new Set(["radio", "check"]);
let btQS = [], btQOpen = null;
function btQRow(q, i, open) {
  const [ic, kn] = BT_QT[q.kind] || BT_QT.textarea, choice = BT_CHOICE.has(q.kind);
  return `<div class="bt-qi${open ? " open" : ""}" data-qi="${i}"><div class="bt-qrow"><span class="grip" draggable="true" data-grip="${i}" title="引っぱって並べ替え" aria-hidden="true">⋮⋮</span><button type="button" class="bt-qh" data-qopen="${i}" aria-expanded="${open}"><span class="ty" aria-hidden="true">${ic}</span><span class="lb">${esc(q.label || "（未入力の質問）")}<small>${kn}${choice ? `・${(q.options || []).length} 択` : q.hint ? "・初期値あり" : ""}</small></span>${q.required ? '<span class="rq">必須</span>' : ""}</button></div>
    ${open ? `<div class="bt-qe"><div><label for="btq-l">質問</label><input id="btq-l" data-f="label" type="text" maxlength="80" value="${esc(q.label || "")}"></div>
      <div><span class="lbl">回答形式</span><div class="segs" role="group" aria-label="回答形式">${Object.entries(BT_QT).map(([k, [c, n]]) => `<button type="button" data-kind="${k}" aria-pressed="${q.kind === k}">${c} ${n}</button>`).join("")}</div></div>
      ${choice ? `<div><span class="lbl">選択肢</span><div class="bt-choices">${(q.options || []).map((o, j) => `<div class="bt-choice"><span class="mk" aria-hidden="true">${q.kind === "radio" ? "○" : "□"}</span><input type="text" data-ch="${j}" maxlength="60" value="${esc(o)}" aria-label="選択肢 ${j + 1}"><button type="button" class="bt-ic" data-rmch="${j}" aria-label="選択肢 ${j + 1} を削除"${(q.options || []).length <= 2 ? " disabled" : ""}>✕</button></div>`).join("")}</div><button type="button" class="btn ghost small" data-addch style="margin-top:6px">＋ 選択肢を追加</button></div>`
        : `<div><label for="btq-h">初期値（入力例・空欄可）</label>${q.kind === "textarea" ? `<textarea id="btq-h" data-f="hint" rows="${Math.max(2, Math.min(6, String(q.hint || "").split("\n").length + 1))}" maxlength="1000">${esc(q.hint || "")}</textarea>` : `<input id="btq-h" data-f="hint" type="text" maxlength="200" value="${esc(q.hint || "")}">`}</div>`}
      <div class="bt-qa"><label class="check" style="margin:0"><input type="checkbox" data-f="required"${q.required ? " checked" : ""}> <span>必須</span></label><span style="flex:1"></span>
        <button type="button" class="btn ghost small" data-qmove="-1" aria-label="この質問を上へ">↑ 上へ</button><button type="button" class="btn ghost small" data-qmove="1" aria-label="この質問を下へ">↓ 下へ</button><button type="button" class="btn ghost small" data-qdel>削除</button><button type="button" class="btn small" data-qdone>完了</button></div></div>` : ""}</div>`;
}
function btDrawQs(focusSel) {
  const aud = (document.querySelector('[name="bt-aud"]:checked') || {}).value;
  $("bt-qs").innerHTML = `<div class="bt-qi fixed"><div class="bt-qrow"><span class="grip" aria-hidden="true">🔒</span><div class="bt-qh" style="cursor:default"><span class="ty" aria-hidden="true">@</span><span class="lb">名前・メール<small>${aud === "member" ? "ログイン情報から自動入力（会員限定）" : "予約する人が入力（必須）"}</small></span></div></div></div>`
    + btQS.map((q, i) => btQRow(q, i, i === btQOpen)).join("");
  if (focusSel) { const f = document.querySelector("#bt-qs " + focusSel); if (f) f.focus(); }
  btDrawPv();
}
function btDrawPv() {
  const box = $("bt-pv"); if (!box) return;
  const aud = (document.querySelector('[name="bt-aud"]:checked') || {}).value;
  const qs = btQS.length ? btQS : [{ label: "相談したいこと", kind: "textarea", required: false, hint: "" }];
  box.innerHTML = `<h4>予約内容の入力</h4>${aud === "member" ? '<div class="who">予約者：<b>（ログイン中の名前）</b>・ログイン中のアカウントで予約します</div>' : '<div class="f"><label>名前<span class="req">必須</span></label><input type="text" disabled></div><div class="f"><label>メールアドレス<span class="req">必須</span></label><input type="text" disabled></div>'}`
    + qs.map((q) => `<div class="f"><label>${esc(q.label || "（未入力の質問）")}<span class="req">${q.required ? "必須" : "任意"}</span></label>${
      q.kind === "radio" || q.kind === "check" ? `<div class="opts">${(q.options || []).map((o) => `<label class="opt"><input type="${q.kind === "radio" ? "radio" : "checkbox"}" disabled> ${esc(o)}</label>`).join("")}</div>`
      : q.kind === "textarea" ? `<textarea rows="3" disabled>${esc(q.hint || "")}</textarea>` : `<input type="text" disabled value="${esc(q.hint || "")}"${q.kind === "number" ? ' inputmode="numeric" placeholder="数字"' : ""}>`}</div>`).join("")
    + '<button type="button" class="btn" disabled>予約を確定</button>';
}
// 受付時間の表（30 分 × 6:00〜24:00）。値は曜日ごとの [[開始分, 終了分]]
const BT_H0 = 6, BT_ROWS = 36, BT_ORDER = [1, 2, 3, 4, 5, 6, 0];
const btTm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const btCellMin = (i) => BT_H0 * 60 + i * 30;
function btGridFrom(wk) {
  const g = {};
  for (let w = 0; w <= 6; w++) g[w] = Array.from({ length: BT_ROWS }, (_, i) => (wk[w] || []).some(([a, b]) => a <= btCellMin(i) && btCellMin(i) + 30 <= b));
  return g;
}
function btRangesOf(col) { const out = []; let s = -1; for (let i = 0; i <= BT_ROWS; i++) { const on = i < BT_ROWS && col[i]; if (on && s < 0) s = i; if (!on && s >= 0) { out.push([btCellMin(s), btCellMin(i)]); s = -1; } } return out; }
const btRangesText = (rs) => rs.map(([a, b]) => `${btTm(a)}–${btTm(b)}`).join("・");
function btParseRanges(txt) {
  const out = [];
  for (const part of String(txt || "").split(/[,、・\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d{1,2}):(\d{2})[-–〜~](\d{1,2}):(\d{2})$/); if (!m) return null;
    const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4]; if (a >= b || b > 1440 || a % 5 || b % 5) return null; out.push([a, b]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}
const btOpt = (vals, cur, lab) => { const v = vals.includes(cur) ? vals : [...vals, cur].sort((a, b) => a - b); return v.map((x) => `<option value="${x}"${x === cur ? " selected" : ""}>${lab(x)}</option>`).join(""); };
const btSw = (id, on, label) => `<button type="button" class="sw" role="switch" id="${id}" aria-checked="${on}" aria-label="${label}"></button>`;
function btRulesHtml(t) {
  const notice = t ? t.min_notice_hours : 12, days = t ? t.days_ahead : 14, pre = t ? t.buffer_before || 0 : 0, post = t ? t.buffer_after || 0 : 0;
  const perDay = t ? t.max_per_day : null, total = t ? t.max_total || null : null, perPerson = t ? t.max_per_person || 1 : 1, step = t ? t.slot_step : null, cancel = t ? t.cancel_hours ?? null : null;
  const hLab = (h) => (h >= 24 && h % 24 === 0 ? `${h / 24} 日前` : `${h} 時間前`);
  const card = (title, desc, sw, body) => `<div class="bt-c2"><div class="h"><b>${title}</b>${sw || ""}</div><p>${desc}</p>${body}</div>`;
  return card("予約締切", "開始の何時間前まで受け付けるか", btSw("bt-r-notice", notice > 0, "予約締切"), `<select id="bt-notice" aria-label="予約締切"${notice > 0 ? "" : " disabled"}>${btOpt([1, 2, 3, 6, 12, 24, 48], notice || 12, hLab)}</select>`)
    + card("予約受付期間", "何日先まで受け付けるか", "", `<select id="bt-days" aria-label="予約受付期間">${btOpt([7, 14, 21, 30, 60, 90], days, (d) => `${d} 日先まで`)}</select>`)
    + card("前後のバッファ", "予約の前後に空き時間を確保する（ほかの予約・予定とのあいだ）", btSw("bt-r-buf", pre + post > 0, "前後のバッファ"), `<div class="bt-g2"><select id="bt-pre" aria-label="前のバッファ"${pre + post > 0 ? "" : " disabled"}>${btOpt([0, 5, 10, 15, 30, 60], pre, (m) => (m ? `前：${m} 分` : "前：なし"))}</select><select id="bt-post" aria-label="後のバッファ"${pre + post > 0 ? "" : " disabled"}>${btOpt([0, 5, 10, 15, 30, 60], post || (pre ? 0 : 15), (m) => (m ? `後：${m} 分` : "後：なし"))}</select></div>`)
    + card("1 日の上限件数", "このメニューで 1 日に受ける件数", btSw("bt-r-day", !!perDay, "1 日の上限件数"), `<select id="bt-perday" aria-label="1 日の上限件数"${perDay ? "" : " disabled"}>${btOpt([1, 2, 3, 4, 5, 8, 10], perDay || 3, (n) => `${n} 件まで`)}</select>`)
    + card("先着の数", "このメニューで受ける予約の合計（人数限定の募集）。数に届くと空きを出さない。取り消しは数えない", btSw("bt-r-total", !!total, "先着の数"), `<select id="bt-total" aria-label="先着の数"${total ? "" : " disabled"}>${btOpt([1, 3, 5, 10, 20, 30, 50], total || 5, (n) => `${n} 件まで`)}</select>`)
    + card("1 人あたりの予約上限", "同じ人が同時に持てる予約の件数", "", `<select id="bt-perperson" aria-label="1 人あたりの予約上限">${btOpt([1, 2, 3, 5], perPerson, (n) => `${n} 件`)}</select>`)
    + card("開始時刻の間隔", "予約枠を何分ごとに表示するか", "", `<select id="bt-step" aria-label="開始時刻の間隔"><option value=""${step ? "" : " selected"}>所要時間ごと</option>${[15, 30, 60].map((m) => `<option value="${m}"${m === step ? " selected" : ""}>${m} 分ごと</option>`).join("")}</select>`)
    + card("キャンセル・変更の期限", "期限を過ぎると、予約者は自分で変更・キャンセルできない（会員限定のメニュー）", btSw("bt-r-cancel", cancel != null, "キャンセル・変更の期限"), `<select id="bt-cancel" aria-label="キャンセル・変更の期限"${cancel != null ? "" : " disabled"}>${btOpt([1, 3, 6, 12, 24, 48, 72], cancel ?? 24, (h) => hLab(h) + "まで")}</select>`);
}
function bookingTypeForm(t, r = {}) {
  const wds = new Set((t ? t.weekdays : [1, 2, 3, 4, 5]).map(Number)), aud = t ? t.audience || "public" : "public", ents = new Set(t ? t.entitlements || [] : []);
  const thanksOpts = pagesCache.map((p) => `<option value="${esc(p.slug)}" ${t && t.thanks_page_slug === p.slug ? "selected" : ""}>${esc(p.title)}${p.status === "published" ? "" : "（非公開）"}</option>`).join("");
  const min = t ? t.minutes : 30, color = t && t.color ? t.color : BT_COLORS[0];
  const durs = t && (t.durations || []).length > 1 ? t.durations : [min], multi = durs.length > 1;
  return `<form id="bt" novalidate>
    <section class="card" data-btpane="basic"><h3 class="bt-h">基本設定</h3><p class="note bt-hint">予約する人に表示されるタイトル・所要時間・場所。</p>
      <div class="stack">
      <div><label for="bt-title">タイトル</label><input id="bt-title" type="text" maxlength="80" placeholder="例 しあらぼの個別相談" value="${esc(t ? t.title : "")}"></div>
      <div><span class="lbl">所要時間</span><div class="segs" role="group" aria-label="所要時間" id="bt-dur">${BT_DUR.map((m) => `<button type="button" data-min="${m}" aria-pressed="${multi ? durs.includes(m) : m === min}">${m} 分</button>`).join("")}<label class="bt-free${multi ? " hidden" : ""}" id="bt-free">ほか<input id="bt-min" type="number" min="10" max="240" step="5" value="${min}" aria-label="所要時間（分）"> 分</label></div>
        <label class="bt-tog"><button type="button" class="sw" role="switch" id="bt-multi" aria-checked="${multi}" aria-label="予約する人が所要時間を選べる"></button><span>予約する人が所要時間を選べる（選択した中から。いちばん短いものが最初に表示）</span></label></div>
      <div><label for="bt-desc">説明（予約画面の左に表示）</label><textarea id="bt-desc" rows="3" maxlength="1000" placeholder="例 月に 1 回の面談です。先月の振り返りと今月の目標を入力してから、日時を選択してください。">${esc(t ? t.description || "" : "")}</textarea></div>
      <div><label for="bt-zoom">場所（Zoom の URL）</label><input id="bt-zoom" type="url" inputmode="url" maxlength="500" placeholder="https://zoom.us/j/..." value="${esc(t ? t.zoom_url : "")}"></div>
      <div><label for="bt-staff">担当者（この人の Google カレンダーの空き時間で受け付け、予約はこの人のカレンダーに入る）</label><select id="bt-staff" class="inline"><option value="">（担当者なし）</option>${btStaff.map((x) => `<option value="${x.id}"${t ? (t.staff_id === x.id ? " selected" : "") : x === btStaff[0] ? " selected" : ""}>${esc(x.name)}${x.set ? "" : "（カレンダー未接続）"}</option>`).join("")}</select></div>
      <div><span class="lbl">色（一覧とカレンダーで区別）</span><div class="segs" role="group" aria-label="色" id="bt-color">${BT_COLORS.map((c, i) => `<button type="button" class="sw-c" data-color="${c}" aria-pressed="${c === color}" aria-label="色 ${i + 1}" style="background:${c}"></button>`).join("")}</div></div>
      <div><label for="bt-slug">URL 名（英小文字・数字・ハイフン）</label><input id="bt-slug" type="text" maxlength="41" autocapitalize="off" autocomplete="off" placeholder="例 consult-30" value="${esc(t ? t.slug : "")}"></div>
      <div><label for="bt-thanks">予約後に表示するページ（公開中のときだけ）</label><select id="bt-thanks" class="inline"><option value="">（表示しない・予約画面に完了メッセージ）</option>${thanksOpts}</select></div>
      ${t ? "" : `<div><label for="bt-camp">シナリオ</label><select id="bt-camp" class="inline"><option value="">（あとで決める）</option>${liveCamps().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>`}
      <label class="check"><input type="checkbox" id="bt-active" ${!t || t.active ? "checked" : ""}> <span>受付中にする（オフにすると停止中。会員限定のときは管理者だけに表示）</span></label>
      </div></section>
    <section class="card hidden" data-btpane="who"><h3 class="bt-h">公開範囲</h3><p class="note bt-hint">「一般公開」か「会員限定」を選びます。会員限定のときは条件を追加します。条件のどれか 1 つに当てはまれば予約できます。</p>
      <div class="bt-opts"><label class="bt-opt"><input type="radio" name="bt-aud" value="public"${aud === "public" ? " checked" : ""}><span><b>一般公開</b><small>ページに埋め込み、名前とメールで予約（見込み客・セミナー参加者など）</small></span></label>
        <label class="bt-opt"><input type="radio" name="bt-aud" value="member"${aud === "member" ? " checked" : ""}><span><b>会員限定</b><small>マイページの「予約」に表示。ログイン情報で予約</small></span></label></div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="bt-ic"${(t ? (t.after_actions || []).includes("ic_person") : aud === "public") ? " checked" : ""}> <span>予約したら、コンサルマネージャーの一覧に足す（状態「ZOOM予定」・同じメールの人がいれば足さない）</span></label>
      <div id="bt-member" class="${aud === "member" ? "" : "hidden"}">
        <div class="bt-rule"><b>次の会員プランのどれか</b><div class="chips">${BT_ENT.map(([k, n]) => `<label class="chipc"><input type="checkbox" data-ent="${k}"${ents.has(k) ? " checked" : ""}> ${esc(n)} <small>${btEntCounts[k] || 0} 人</small></label>`).join("")}</div></div>
        <div class="bt-or">または</div>
        <div class="bt-rule"><b>個別に許可するユーザー</b><div class="chips" id="bt-people">${(r.allowed_people || []).map((p) => `<span class="person" data-pid="${esc(p.id)}">${esc(p.name || p.email)}<button type="button" data-rmp aria-label="${esc((p.name || p.email) + " を削除")}">✕</button></span>`).join("")}</div>
          <div class="bt-search"><input type="search" id="bt-psearch" placeholder="名前かメールで検索" aria-label="個別に許可するユーザーを検索" autocomplete="off"><div id="bt-presults" class="bt-presults hidden" role="listbox"></div></div></div>
        <div class="bt-count">この条件で予約できるユーザー（目安）：<b id="bt-cnt">0</b> 人</div>
        <label class="check" style="margin-top:12px"><input type="checkbox" id="bt-shr"${t && (t.after_actions || []).includes("shr_next_mtg") ? " checked" : ""}> <span>予約したら、しあらぼ管理のその生徒の「次の面談」に日付を入れる</span></label>
      </div>
      <div id="bt-public" class="${aud === "public" ? "" : "hidden"}">${t && t.embed ? `<div class="stack" style="margin-top:12px"><label for="bt-embed">ページに埋め込むコード（Claude にページを依頼するときに伝える）</label><textarea id="bt-embed" rows="2" readonly style="font-size:13px">${esc(t.embed)}</textarea></div>` : '<p class="note">保存すると、ページに埋め込むコードが表示されます。</p>'}</div>
    </section>
    <section class="card hidden" data-btpane="hours"><h3 class="bt-h">基本の受付時間</h3><p class="note bt-hint">マスをドラッグして受付時間を選択します。選択済みの所をドラッグすると解除されます（キーボードは矢印キーと Space）。</p>
      <div class="bt-toolbar"><button type="button" class="btn ghost small" id="bt-cpweek">月曜を平日にコピー</button><button type="button" class="btn ghost small" id="bt-clrweek">すべてクリア</button><span class="sp"></span><span class="note">30 分ごと・${BT_H0}:00〜24:00（日本時間）</span></div>
      <div class="bt-wkwrap" id="bt-wkwrap"><div class="bt-wkg" id="bt-wkg" role="grid" aria-label="基本の受付時間"></div></div>
      <div class="bt-sum" id="bt-wksum"></div>
    </section>
    <section class="card hidden" data-btpane="hours" style="margin-top:16px"><h3 class="bt-h">特定日の設定</h3><p class="note bt-hint">日付をクリックすると、その日を休業日にできます（斜線＝休業日）。その日だけ受付時間を変えるときは、一覧の「編集」。</p>
      <div class="bt-two"><div><div class="bt-mhead"><button type="button" class="bt-ic" id="bt-mprev" aria-label="前の月">‹</button><b id="bt-mlabel"></b><button type="button" class="bt-ic" id="bt-mnext" aria-label="次の月">›</button></div><div class="bt-mini" id="bt-mini"></div></div>
        <div><div class="bt-ov" id="bt-ovlist"></div></div></div>
    </section>
    <section class="card hidden" data-btpane="hours" style="margin-top:16px"><h3 class="bt-h">Google カレンダー</h3>
      <div class="bt-gc">
        <label class="bt-tog"><input type="checkbox" id="bt-avoid" ${!t || t.avoid_calendar ? "checked" : ""}> <span>Google カレンダーの予定と重なる時間は表示しない</span></label>
        <label class="bt-tog"><input type="checkbox" id="bt-gwrite" ${!t || t.gcal_write !== false ? "checked" : ""}> <span>予約を Google カレンダーに入れる（日時の変更・キャンセルも反映）</span></label>
        <label class="bt-tog"><input type="checkbox" id="bt-ginvite" ${!t || t.gcal_invite !== false ? "checked" : ""}> <span>予約した人をゲストにして、Google から招待を送る</span></label>
        <div id="bt-gcst" class="bt-gcst"><span class="note">接続を確認しています…</span></div>
      </div>
    </section>
    <section class="card hidden" data-btpane="rules"><h3 class="bt-h">予約ルール</h3><p class="note bt-hint">予約の受け付け方を調整します。使わないものはオフにできます。</p>
      <div class="bt-lim">${btRulesHtml(t)}</div>
    </section>
    <section class="card hidden" data-btpane="form"><div class="bt-hrow"><h3 class="bt-h">予約フォーム</h3><div class="seg" role="group" aria-label="見方" style="margin:0"><button type="button" data-fv="edit" aria-pressed="true">編集</button><button type="button" data-fv="pv" aria-pressed="false">プレビュー</button></div></div>
      <p class="note bt-hint">時間を選んだあとに表示する質問。行をクリックすると編集、⋮⋮ を引っぱると並べ替えできます。質問がないときは「相談したいこと」だけ表示します。</p>
      <div id="bt-fedit"><div class="bt-qlist" id="bt-qs"></div>
        <div style="margin-top:12px"><button type="button" class="btn ghost small" id="bt-qadd" aria-expanded="false">＋ 質問を追加</button><div class="bt-typepick hidden" id="bt-typepick" role="group" aria-label="回答形式を選択">${Object.entries(BT_QT).map(([k, [c, n]]) => `<button type="button" data-new="${k}"><b aria-hidden="true">${c}</b>${n}</button>`).join("")}</div></div></div>
      <div id="bt-fpv" class="bt-pv hidden"><div class="bt-pvbox" id="bt-pv"></div></div></section>
    <div class="bt-save hidden" id="bt-savebar" role="region" aria-label="保存"><span id="bt-status">未保存の変更があります</span><button class="btn ghost small" type="button" id="bt-undo">元に戻す</button><button class="btn small" type="submit">${t ? "保存" : "作成"}</button></div>
    ${t ? "" : '<div style="margin-top:12px"><button class="btn" type="submit">作成</button> <span class="note">作成すると、確認メールと前日のリマインドの文が入ります。あとで編集できます。</span></div>'}
  </form>`;
}
function btReadQs() { return btQS.map(({ label, kind, required, hint, options }) => ({ label: String(label || "").trim(), kind, required: !!required, hint: hint || "", ...(BT_CHOICE.has(kind) ? { options: (options || []).map((o) => String(o).trim()).filter(Boolean) } : {}) })); }
function wireBookingTypeForm(t, r = {}) {
  const form = $("bt"); let dirty = false;
  const markDirty = () => { dirty = true; $("bt-savebar").classList.remove("hidden"); $("bt-status").textContent = "未保存の変更があります"; };
  form.addEventListener("input", markDirty); form.addEventListener("change", markDirty);
  // 所要時間（「予約する人が選べる」がオンのときは複数選択）
  const isMulti = () => $("bt-multi").getAttribute("aria-checked") === "true";
  $("bt-dur").addEventListener("click", (e) => { const b = e.target.closest("[data-min]"); if (!b) return;
    if (isMulti()) { const on = b.getAttribute("aria-pressed") === "true"; if (on && document.querySelectorAll('#bt-dur [data-min][aria-pressed="true"]').length < 2) return; b.setAttribute("aria-pressed", String(!on)); }
    else { $("bt-min").value = b.dataset.min; document.querySelectorAll("#bt-dur [data-min]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
    markDirty(); });
  $("bt-multi").addEventListener("click", () => { const on = !isMulti(); $("bt-multi").setAttribute("aria-checked", String(on)); $("bt-free").classList.toggle("hidden", on);
    if (!on) { const first = document.querySelector('#bt-dur [data-min][aria-pressed="true"]'); document.querySelectorAll("#bt-dur [data-min]").forEach((x) => x.setAttribute("aria-pressed", String(x === first))); if (first) $("bt-min").value = first.dataset.min; }
    markDirty(); });
  // 予約ルール：スイッチで欄を有効・無効に
  [["bt-r-notice", ["bt-notice"]], ["bt-r-buf", ["bt-pre", "bt-post"]], ["bt-r-day", ["bt-perday"]], ["bt-r-total", ["bt-total"]], ["bt-r-cancel", ["bt-cancel"]]].forEach(([sw, ids]) => $(sw).addEventListener("click", () => {
    const on = $(sw).getAttribute("aria-checked") !== "true"; $(sw).setAttribute("aria-checked", String(on)); ids.forEach((id) => { $(id).disabled = !on; }); markDirty(); }));
  // 基本の受付時間：引っぱって塗る
  const grid = btGridFrom(t ? t.week_hours || {} : { 1: [[600, 720], [1200, 1320]], 2: [[600, 720], [1200, 1320]], 3: [[600, 720], [1200, 1320]], 4: [[600, 720], [1200, 1320]], 5: [[600, 720], [1200, 1320]] });
  let focusCell = null;
  const drawWk = () => {
    let h = '<div class="hd"></div>' + BT_ORDER.map((w) => { const n = grid[w].filter(Boolean).length; return `<div class="hd">${WD_LABEL[w]}<small>${n ? n / 2 + " 時間" : "休業"}</small></div>`; }).join("");
    for (let i = 0; i < BT_ROWS; i++) {
      h += `<div class="tm">${i % 2 === 0 ? btTm(btCellMin(i)) : ""}</div>`;
      h += BT_ORDER.map((w, c) => `<button type="button" class="cell${grid[w][i] ? " on" : ""}${grid[w][i] && (i === 0 || !grid[w][i - 1]) ? " top" : ""}${i % 2 === 1 ? " hr" : ""}" data-w="${w}" data-i="${i}" data-c="${c}" aria-pressed="${grid[w][i]}" aria-label="${WD_LABEL[w]}曜 ${btTm(btCellMin(i))}–${btTm(btCellMin(i + 1))}" tabindex="${(focusCell ? focusCell[0] === c && focusCell[1] === i : i === 8 && c === 0) ? 0 : -1}"></button>`).join("");
    }
    $("bt-wkg").innerHTML = h;
    $("bt-wksum").innerHTML = BT_ORDER.map((w) => `<span><b>${WD_LABEL[w]}</b> ${btRangesText(btRangesOf(grid[w])) || "休業"}</span>`).join("");
  };
  let painting = null;
  const paintAt = (el) => { if (!el || !el.classList || !el.classList.contains("cell") || !el.closest("#bt-wkg")) return; const w = +el.dataset.w, i = +el.dataset.i; if (grid[w][i] !== painting) { grid[w][i] = painting; el.classList.toggle("on", painting); el.setAttribute("aria-pressed", String(painting)); } };
  $("bt-wkg").addEventListener("pointerdown", (e) => { const c = e.target.closest(".cell"); if (!c) return; e.preventDefault(); painting = !grid[c.dataset.w][c.dataset.i]; paintAt(c); });
  const onMove = (e) => { if (painting === null) return; paintAt(document.elementFromPoint(e.clientX, e.clientY)); };
  const onUp = () => { if (painting === null) return; painting = null; drawWk(); markDirty(); };
  if (window.__btPaint) { removeEventListener("pointermove", window.__btPaint[0]); removeEventListener("pointerup", window.__btPaint[1]); }
  window.__btPaint = [onMove, onUp]; addEventListener("pointermove", onMove); addEventListener("pointerup", onUp);
  $("bt-wkg").addEventListener("keydown", (e) => {
    const c = e.target.closest(".cell"); if (!c) return; let col = +c.dataset.c, i = +c.dataset.i;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); const w = +c.dataset.w; grid[w][i] = !grid[w][i]; focusCell = [col, i]; drawWk(); markDirty(); document.querySelector(`#bt-wkg .cell[data-c="${col}"][data-i="${i}"]`).focus(); return; }
    if (e.key === "ArrowDown") i = Math.min(BT_ROWS - 1, i + 1); else if (e.key === "ArrowUp") i = Math.max(0, i - 1);
    else if (e.key === "ArrowRight") col = Math.min(6, col + 1); else if (e.key === "ArrowLeft") col = Math.max(0, col - 1); else return;
    e.preventDefault(); const n = document.querySelector(`#bt-wkg .cell[data-c="${col}"][data-i="${i}"]`); if (n) { c.tabIndex = -1; n.tabIndex = 0; n.focus(); focusCell = [col, i]; } });
  $("bt-cpweek").addEventListener("click", () => { const was = JSON.stringify(grid); [2, 3, 4, 5].forEach((w) => { grid[w] = [...grid[1]]; }); drawWk(); markDirty(); btUndo("月曜の受付時間を火〜金にコピーしました", () => { Object.assign(grid, JSON.parse(was)); drawWk(); }); });
  $("bt-clrweek").addEventListener("click", () => { const was = JSON.stringify(grid); for (let w = 0; w <= 6; w++) grid[w].fill(false); drawWk(); markDirty(); btUndo("受付時間をすべてクリアしました", () => { Object.assign(grid, JSON.parse(was)); drawWk(); }); });
  drawWk();
  requestAnimationFrame(() => { const w = $("bt-wkwrap"); if (w) w.scrollTop = 22 * 6; });
  // 特定日：日付を押すと休業日。一覧の「編集」でその日だけの時間
  const ov = JSON.parse(JSON.stringify(t ? t.date_overrides || {} : {}));
  const todayK = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  let mon = todayK.slice(0, 7), editK = null;
  const dLab = (k) => { const [y, m, d] = k.split("-").map(Number); return `${m}月${d}日（${WD_LABEL[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}）`; };
  const drawOv = () => {
    const keys = Object.keys(ov).filter((k) => k >= todayK).sort();
    $("bt-ovlist").innerHTML = keys.length ? keys.map((k) => editK === k
      ? `<div class="ovr edit"><b>${dLab(k)}</b><input type="text" id="bt-ovin" value="${esc(ov[k].map(([a, b]) => `${btTm(a)}-${btTm(b)}`).join(","))}" placeholder="例 10:00-12:00（空欄で休業日）" aria-label="${dLab(k)} の受付時間"><button type="button" class="btn small" data-ovok="${k}">決定</button></div>`
      : `<div class="ovr"><b>${dLab(k)}</b><span>${ov[k].length ? btRangesText(ov[k]) + " だけ" : "休業日"}</span><button type="button" class="btn ghost small" data-ove="${k}">編集</button><button type="button" class="bt-ic" data-ovx="${k}" aria-label="${dLab(k)} の設定を削除">✕</button></div>`).join("")
      : '<div class="ovr"><span>特定日の設定はありません</span></div>';
    const [y, m] = mon.split("-").map(Number), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    $("bt-mlabel").textContent = `${y}年${m}月`;
    $("bt-mprev").disabled = mon <= todayK.slice(0, 7);
    let h = WD_LABEL.map((w) => `<div class="wd">${w}</div>`).join("") + '<div class="md blank"></div>'.repeat(first);
    for (let d = 1; d <= n; d++) { const k = `${mon}-${String(d).padStart(2, "0")}`, o = ov[k];
      h += k < todayK ? `<div class="md past">${d}</div>` : `<button type="button" class="md${o && !o.length ? " x" : ""}" data-k="${k}" aria-pressed="${!!(o && !o.length)}" aria-label="${dLab(k)} ${o && !o.length ? "休業日（クリックで解除）" : o ? "時間を変更中（クリックで休業日）" : "クリックで休業日にする"}">${d}${o && o.length ? "<small>変更</small>" : ""}</button>`; }
    $("bt-mini").innerHTML = h;
  };
  const shiftMon = (dlt) => { const [y, m] = mon.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + dlt, 1)); mon = d.toISOString().slice(0, 7); drawOv(); };
  $("bt-mprev").addEventListener("click", () => shiftMon(-1)); $("bt-mnext").addEventListener("click", () => shiftMon(1));
  $("bt-mini").addEventListener("click", (e) => { const b = e.target.closest(".md[data-k]"); if (!b) return; const k = b.dataset.k; if (ov[k] && !ov[k].length) delete ov[k]; else ov[k] = []; drawOv(); markDirty(); const f = document.querySelector(`#bt-mini [data-k="${k}"]`); if (f) f.focus(); });
  $("bt-ovlist").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.ovx) { const k = b.dataset.ovx, was = ov[k]; delete ov[k]; drawOv(); markDirty(); btUndo(`${dLab(k)} の設定を削除しました`, () => { ov[k] = was; drawOv(); }); }
    if (b.dataset.ove) { editK = b.dataset.ove; drawOv(); $("bt-ovin").focus(); }
    if (b.dataset.ovok) { const r = btParseRanges($("bt-ovin").value); if (!r) { $("bt-savebar").classList.remove("hidden"); $("bt-status").textContent = BT_WHY.bad_date_overrides; $("bt-ovin").focus(); return; } ov[b.dataset.ovok] = r; editK = null; drawOv(); markDirty(); } });
  $("bt-ovlist").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "bt-ovin") { e.preventDefault(); document.querySelector("#bt-ovlist [data-ovok]").click(); } if (e.key === "Escape" && e.target.id === "bt-ovin") { editK = null; drawOv(); } });
  drawOv();
  btGcal();
  $("bt-min").addEventListener("input", () => document.querySelectorAll("#bt-dur [data-min]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.min === $("bt-min").value))));
  $("bt-color").addEventListener("click", (e) => { const b = e.target.closest("[data-color]"); if (!b) return; document.querySelectorAll("#bt-color [data-color]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); markDirty(); });
  // 公開範囲
  const cnt = () => { const n = [...document.querySelectorAll("#bt [data-ent]:checked")].reduce((a, x) => a + (btEntCounts[x.dataset.ent] || 0), 0) + document.querySelectorAll("#bt-people .person").length; $("bt-cnt").textContent = n; };
  document.querySelectorAll('[name="bt-aud"]').forEach((x) => x.addEventListener("change", () => { const m = document.querySelector('[name="bt-aud"][value="member"]').checked; $("bt-member").classList.toggle("hidden", !m); $("bt-public").classList.toggle("hidden", m); }));
  form.addEventListener("change", (e) => { if (e.target.dataset.ent) cnt(); });
  cnt();
  let pTimer = null;
  $("bt-psearch").addEventListener("input", () => { clearTimeout(pTimer); const q = $("bt-psearch").value.trim(); if (q.length < 1) { $("bt-presults").classList.add("hidden"); return; }
    pTimer = setTimeout(async () => { const res = await api(`/api/admin/people?q=${encodeURIComponent(q)}&limit=8`, { token }); const list = (res.people || res.rows || []).slice(0, 8);
      $("bt-presults").innerHTML = list.length ? list.map((p) => `<button type="button" role="option" data-addp="${esc(p.id)}" data-n="${esc(p.name || p.email)}">${esc(p.name || "（名前なし）")} <small>${esc(p.email || "")}</small></button>`).join("") : '<p class="note" style="margin:8px">見つかりません</p>';
      $("bt-presults").classList.remove("hidden"); }, 250); });
  $("bt-presults").addEventListener("click", (e) => { const b = e.target.closest("[data-addp]"); if (!b) return; if (!document.querySelector(`#bt-people [data-pid="${CSS.escape(b.dataset.addp)}"]`))
    $("bt-people").insertAdjacentHTML("beforeend", `<span class="person" data-pid="${esc(b.dataset.addp)}">${esc(b.dataset.n)}<button type="button" data-rmp aria-label="${esc(b.dataset.n + " を削除")}">✕</button></span>`);
    $("bt-psearch").value = ""; $("bt-presults").classList.add("hidden"); $("bt-psearch").focus(); cnt(); markDirty(); });
  $("bt-people").addEventListener("click", (e) => { const b = e.target.closest("[data-rmp]"); if (!b) return; b.closest(".person").remove(); cnt(); markDirty(); $("bt-psearch").focus(); });
  // 予約フォーム
  btQS = JSON.parse(JSON.stringify(t ? t.questions || [] : [])); btQOpen = null; btDrawQs();
  document.querySelectorAll('[name="bt-aud"]').forEach((x) => x.addEventListener("change", () => btDrawQs()));
  const qPick = (show) => { $("bt-typepick").classList.toggle("hidden", !show); $("bt-qadd").setAttribute("aria-expanded", String(show)); };
  $("bt-qadd").addEventListener("click", () => { if (btQS.length >= 12) { $("bt-status").textContent = BT_WHY.bad_questions; $("bt-savebar").classList.remove("hidden"); return; } qPick($("bt-typepick").classList.contains("hidden")); if (!$("bt-typepick").classList.contains("hidden")) $("bt-typepick").querySelector("button").focus(); });
  $("bt-typepick").addEventListener("click", (e) => { const b = e.target.closest("[data-new]"); if (!b) return; const k = b.dataset.new;
    btQS.push({ label: "", kind: k, required: false, hint: "", ...(BT_CHOICE.has(k) ? { options: ["はい", "いいえ"] } : {}) }); btQOpen = btQS.length - 1; qPick(false); btDrawQs("#btq-l"); markDirty(); });
  $("bt-qs").addEventListener("input", (e) => { if (btQOpen == null) return; const q = btQS[btQOpen], f = e.target.dataset.f;
    if (f === "label" || f === "hint") { q[f] = e.target.value; if (f === "label") { const lb = document.querySelector(`#bt-qs [data-qi="${btQOpen}"] .lb`); if (lb) lb.firstChild.textContent = e.target.value || "（未入力の質問）"; } }
    if (f === "required") q.required = e.target.checked;
    if (e.target.dataset.ch != null) q.options[+e.target.dataset.ch] = e.target.value;
    btDrawPv(); });
  $("bt-qs").addEventListener("change", (e) => { if (btQOpen != null && e.target.dataset.f === "required") { btQS[btQOpen].required = e.target.checked; btDrawQs(`[data-f="required"]`); } });
  $("bt-qs").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.qopen != null) { const i = +b.dataset.qopen; btQOpen = btQOpen === i ? null : i; btDrawQs(btQOpen == null ? `[data-qopen="${i}"]` : "#btq-l"); return; }
    if (btQOpen == null) return;
    const i = btQOpen, q = btQS[i];
    if (b.dataset.kind) { q.kind = b.dataset.kind; if (BT_CHOICE.has(q.kind) && !(q.options || []).length) q.options = ["はい", "いいえ"]; btDrawQs(`[data-kind="${q.kind}"]`); markDirty(); return; }
    if (b.hasAttribute("data-addch")) { if ((q.options || []).length >= 20) return; q.options.push(""); btDrawQs(`[data-ch="${q.options.length - 1}"]`); markDirty(); return; }
    if (b.dataset.rmch != null) { if (q.options.length <= 2) return; q.options.splice(+b.dataset.rmch, 1); btDrawQs("[data-addch]"); markDirty(); return; }
    if (b.hasAttribute("data-qdone")) { btQOpen = null; btDrawQs(`[data-qopen="${i}"]`); return; }
    if (b.hasAttribute("data-qdel")) { const was = btQS[i]; btQS.splice(i, 1); btQOpen = null; btDrawQs(); markDirty(); btUndo(`質問「${was.label || "（未入力）"}」を削除しました`, () => { btQS.splice(i, 0, was); btDrawQs(); }); return; }
    if (b.dataset.qmove) { const j = i + Number(b.dataset.qmove); if (j < 0 || j >= btQS.length) return; [btQS[i], btQS[j]] = [btQS[j], btQS[i]]; btQOpen = j; btDrawQs(`[data-qmove="${b.dataset.qmove}"]`); markDirty(); }
  });
  let dragI = null;
  $("bt-qs").addEventListener("dragstart", (e) => { const g = e.target.closest("[data-grip]"); if (!g) return; dragI = +g.dataset.grip; g.closest(".bt-qi").classList.add("drag"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(dragI)); });
  $("bt-qs").addEventListener("dragover", (e) => { const r = e.target.closest(".bt-qi[data-qi]"); if (!r || dragI == null) return; e.preventDefault(); document.querySelectorAll("#bt-qs .over").forEach((x) => x.classList.remove("over")); r.classList.add("over"); });
  $("bt-qs").addEventListener("drop", (e) => { const r = e.target.closest(".bt-qi[data-qi]"); if (!r || dragI == null) return; e.preventDefault(); const to = +r.dataset.qi; if (to !== dragI) { const [m] = btQS.splice(dragI, 1); btQS.splice(to, 0, m); btQOpen = null; markDirty(); } dragI = null; btDrawQs(`[data-qopen="${to}"]`); });
  $("bt-qs").addEventListener("dragend", () => { dragI = null; document.querySelectorAll("#bt-qs .drag, #bt-qs .over").forEach((x) => x.classList.remove("drag", "over")); });
  document.querySelectorAll("#bt [data-fv]").forEach((b) => b.addEventListener("click", () => { document.querySelectorAll("#bt [data-fv]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); $("bt-fedit").classList.toggle("hidden", b.dataset.fv !== "edit"); $("bt-fpv").classList.toggle("hidden", b.dataset.fv !== "pv"); btDrawPv(); }));
  $("bt-undo").addEventListener("click", () => openBookingType(t ? t.id : null, { tab: document.querySelector("#seminar-detail [data-btp][aria-selected=true]")?.dataset.btp, msg: "変更を元に戻しました" }));
  if (!t) $("bt-undo").classList.add("hidden");
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const aud = document.querySelector('[name="bt-aud"]:checked').value;
    const body = {
      title: $("bt-title").value.trim(), slug: $("bt-slug").value.trim().toLowerCase(), minutes: Number($("bt-min").value || 30),
      description: $("bt-desc").value, color: (document.querySelector('#bt-color [aria-pressed="true"]') || {}).dataset?.color || "",
      days_ahead: Number($("bt-days").value || 14), min_notice_hours: $("bt-notice").disabled ? 0 : Number($("bt-notice").value || 0),
      week_hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((w) => [w, btRangesOf(grid[w])])), date_overrides: Object.fromEntries(Object.entries(ov).filter(([k]) => k >= todayK)),
      staff_id: $("bt-staff").value || null, gcal_write: $("bt-gwrite").checked, gcal_invite: $("bt-ginvite").checked,
      durations: isMulti() ? [...document.querySelectorAll('#bt-dur [data-min][aria-pressed="true"]')].map((x) => Number(x.dataset.min)).sort((a, b) => a - b) : [],
      buffer_before: $("bt-pre").disabled ? 0 : Number($("bt-pre").value), buffer_after: $("bt-post").disabled ? 0 : Number($("bt-post").value),
      max_per_day: $("bt-perday").disabled ? null : Number($("bt-perday").value), max_total: $("bt-total").disabled ? null : Number($("bt-total").value), max_per_person: Number($("bt-perperson").value),
      slot_step: $("bt-step").value ? Number($("bt-step").value) : null, cancel_hours: $("bt-cancel").disabled ? null : Number($("bt-cancel").value),
      avoid_calendar: $("bt-avoid").checked, zoom_url: $("bt-zoom").value.trim(), thanks_page_slug: $("bt-thanks").value, active: $("bt-active").checked,
      audience: aud, entitlements: [...document.querySelectorAll("#bt [data-ent]:checked")].map((x) => x.dataset.ent),
      allowed_members: [...document.querySelectorAll("#bt-people .person")].map((x) => x.dataset.pid),
      questions: btReadQs(),
      after_actions: [...(aud === "member" && $("bt-shr").checked ? ["shr_next_mtg"] : []), ...($("bt-ic").checked ? ["ic_person"] : [])],
    };
    const go = (pane, sel, msg) => { document.querySelector(`#seminar-detail [data-btp="${pane}"]`)?.click(); $("bt-savebar").classList.remove("hidden"); $("bt-status").textContent = msg; const f = document.querySelector(sel); if (f) f.focus(); };
    if (aud === "member" && !body.entitlements.length && !body.allowed_members.length) return go("who", "#bt [data-ent]", "会員限定のときは、会員プランか個別ユーザーを 1 つ以上選択してください");
    if (!body.title) return go("basic", "#bt-title", BT_WHY.bad_title);
    const badQ = body.questions.findIndex((q) => !q.label || (BT_CHOICE.has(q.kind) && q.options.length < 2));
    if (badQ >= 0) { btQOpen = badQ; document.querySelector('#bt [data-fv="edit"]').click(); btDrawQs(body.questions[badQ].label ? "[data-addch]" : "#btq-l"); return go("form", body.questions[badQ].label ? "#bt-qs [data-addch]" : "#btq-l", body.questions[badQ].label ? BT_WHY.bad_question_options : BT_WHY.bad_question_label); }
    if (!Object.values(body.week_hours).some((r) => r.length)) return go("hours", "#bt-wkg .cell[tabindex='0']", BT_WHY.bad_week_hours);
    if (body.durations.length) body.minutes = body.durations[0];
    if (t) body.id = t.id; else if ($("bt-camp") && $("bt-camp").value) body.campaign_id = $("bt-camp").value;
    const res = await api("/api/admin/booking-types", { method: "POST", token, body });
    if (!res.ok) { const where = { bad_title: ["basic", "#bt-title"], bad_slug: ["basic", "#bt-slug"], slug_taken: ["basic", "#bt-slug"], bad_minutes: ["basic", "#bt-min"], bad_zoom_url: ["basic", "#bt-zoom"], bad_description: ["basic", "#bt-desc"], bad_week_hours: ["hours", "#bt-wkg .cell[tabindex='0']"], bad_date_overrides: ["hours", "#bt-ovlist button"], bad_durations: ["basic", "#bt-dur button"], bad_days_ahead: ["rules", "#bt-days"], bad_min_notice_hours: ["rules", "#bt-notice"], bad_slot_step: ["rules", "#bt-step"], bad_buffer_before: ["rules", "#bt-pre"], bad_buffer_after: ["rules", "#bt-post"], bad_max_per_day: ["rules", "#bt-perday"], bad_max_total: ["rules", "#bt-total"], bad_max_per_person: ["rules", "#bt-perperson"], bad_cancel_hours: ["rules", "#bt-cancel"] }[res.error] || ["basic", "#bt-title"];
      return go(where[0], where[1], BT_WHY[res.error] || "保存できませんでした（" + (res.error || res.status) + "）"); }
    dirty = false;
    await loadBookingTypes();
    openBookingType(res.type.id, { tab: document.querySelector("#seminar-detail [data-btp][aria-selected=true]")?.dataset.btp || "basic", msg: t ? `「${res.type.title}」を保存しました` : "作成しました" });
  });
}
// 元に戻す帯（予約メニューの編集の中）
let btUndoTimer = null;
function btUndo(text, undo) {
  let el = $("bt-undo-toast");
  if (!el) { document.body.insertAdjacentHTML("beforeend", '<div class="bt-toast" id="bt-undo-toast" role="status"><span></span><button type="button">元に戻す</button></div>'); el = $("bt-undo-toast"); }
  el.querySelector("span").textContent = text; el.classList.remove("hidden");
  el.querySelector("button").classList.toggle("hidden", !undo);
  el.querySelector("button").onclick = () => { el.classList.add("hidden"); if (undo) undo(); };
  clearTimeout(btUndoTimer); btUndoTimer = setTimeout(() => el.classList.add("hidden"), 8000);
}
// 担当者（2026-11-06）：担当者ごとに Google カレンダーをつなぐ。予約メニューは担当者を選ぶ
let btStaff = [];
async function loadStaff() {
  const r = await api("/api/admin/staff", { token });
  btStaff = r.ok ? r.staff : [];
  const box = $("staff-list"); if (!box) return;
  $("staff-count").textContent = `${btStaff.length} 人・つながっている ${btStaff.filter((x) => x.set).length}`;
  box.innerHTML = btStaff.map((x) => `<div class="st-card" data-sid="${x.id}"><div class="st-h"><b>${esc(x.name)}</b><span class="note">${esc(x.email || "メール未設定")}</span><span class="st-${x.set ? "ok" : "ng"}">${x.set ? "● カレンダーとつながっています" : "○ カレンダー未接続"}</span></div>
    <p class="note" style="margin:6px 0 10px">${x.used.length ? "担当中：" + esc(x.used.join("・")) : "担当中の予約メニューはありません"}</p>
    <div class="st-a"><button type="button" class="btn small${x.set ? " ghost" : ""}" data-sconn="${x.id}">${x.set ? "再接続" : "カレンダーをつなぐ"}</button>${x.set ? `<button type="button" class="btn ghost small" data-sping="${x.id}">確認</button>` : ""}<button type="button" class="btn ghost small" data-sedit="${x.id}">編集</button><button type="button" class="btn ghost small" data-sdel="${x.id}">削除</button><span class="note" data-smsg="${x.id}" role="status"></span></div>
    <div class="st-steps hidden" data-ssteps="${x.id}"></div></div>`).join("") || '<p class="note">担当者はまだいません。</p>';
}
function staffSteps(id) {
  const box = document.querySelector(`[data-ssteps="${id}"]`);
  box.classList.remove("hidden");
  box.innerHTML = `<div class="bt-gcsteps"><b>この担当者の Google カレンダーにつなぐ（1 回だけ・約 5 分・担当者本人の Google で）</b>
    <ol><li><button type="button" class="btn small" data-scode="${id}">コードをコピー</button></li>
      <li><a href="https://script.google.com/create" target="_blank" rel="noopener">Google Apps Script を開く ↗</a> → 中身をすべて消してコードを貼る → 保存（「実行」は押さなくてよい）</li>
      <li>右上の「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」、アクセスできるユーザー「全員」→「デプロイ」→ 権限を許可</li>
      <li>表示された「ウェブアプリの URL」を貼る<div class="bt-gcin"><input type="url" data-surl="${id}" placeholder="https://script.google.com/macros/s/…/exec" aria-label="ウェブアプリの URL"><button type="button" class="btn small" data-sgo="${id}">つなぐ</button></div></li></ol></div>`;
  box.querySelector("[data-scode]").focus();
}
let staffWired = false;
function wireStaff() {
  if (staffWired) return; staffWired = true;
  const form = (x) => { $("staff-form").classList.remove("hidden"); $("staff-id").value = x ? x.id : ""; $("staff-name").value = x ? x.name : ""; $("staff-email").value = x ? x.email : ""; $("staff-fmsg").textContent = ""; $("staff-name").focus(); };
  $("staff-new").addEventListener("click", () => form(null));
  $("staff-cancel").addEventListener("click", () => $("staff-form").classList.add("hidden"));
  $("staff-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("staff-id").value, body = { name: $("staff-name").value.trim(), email: $("staff-email").value.trim(), ...(id ? { id } : {}) };
    if (!body.name) { $("staff-fmsg").textContent = "名前を入力してください"; $("staff-name").focus(); return; }
    const r = await api("/api/admin/staff", { method: "POST", token, body });
    if (!r.ok) { $("staff-fmsg").textContent = { bad_staff_email: "メールアドレスの形が正しくありません", bad_staff_name: "名前は 60 字まで" }[r.error] || "保存できませんでした（" + r.error + "）"; return; }
    $("staff-form").classList.add("hidden"); await loadStaff();
    if (id) btUndo("担当者を保存しました"); else { btUndo(`担当者「${r.staff.name}」を追加しました。次に「カレンダーをつなぐ」`); staffSteps(r.staff.id); }
  });
  $("staff-list").addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const msg = (id, v) => { const m = document.querySelector(`[data-smsg="${id}"]`); if (m) m.textContent = v; };
    if (b.dataset.sconn) staffSteps(b.dataset.sconn);
    if (b.dataset.scode) { const r = await api("/api/admin/staff/code", { method: "POST", token, body: { id: b.dataset.scode } }); try { await navigator.clipboard.writeText(r.code); msg(b.dataset.scode, "コードをコピーしました。次に Google Apps Script に貼ります"); } catch (_) { msg(b.dataset.scode, "コピーできませんでした"); } }
    if (b.dataset.sgo) { const id = b.dataset.sgo; msg(id, "つないでいます…"); const r = await api("/api/admin/staff/connect", { method: "POST", token, body: { id, url: document.querySelector(`[data-surl="${id}"]`).value } });
      if (r.ok) { await loadStaff(); btUndo(`Google カレンダー「${r.calendar}」とつながりました`); return; }
      msg(id, { bad_url: "「https://script.google.com/macros/s/…/exec」の形の URL を貼ってください", no_secret: "先に「コードをコピー」を押してください", bad_secret: "コードが古いようです。「コードをコピー」から貼り直して、デプロイし直してください", ping_failed: "つながりませんでした。アクセスできるユーザーが「全員」になっているか確かめてください" }[r.error] || "つながりませんでした（" + r.error + "）"); }
    if (b.dataset.sping) { msg(b.dataset.sping, "確認しています…"); const r = await api("/api/admin/staff/ping", { method: "POST", token, body: { id: b.dataset.sping } }); msg(b.dataset.sping, r.ok ? `つながっています（${r.calendar}）` : "つながりませんでした。「再接続」から貼り直してください"); }
    if (b.dataset.sedit) form(btStaff.find((y) => y.id === b.dataset.sedit));
    if (b.dataset.sdel) { const x = btStaff.find((y) => y.id === b.dataset.sdel); const r = await api("/api/admin/staff", { method: "POST", token, body: { id: x.id, archived: true } });
      if (!r.ok) { msg(x.id, r.error === "staff_in_use" ? `担当中のため削除できません（${(r.used || []).join("・")}）。先に予約メニューの担当者を変えてください` : "削除できませんでした"); return; }
      await loadStaff(); btUndo(`担当者「${x.name}」を削除しました`, async () => { await api("/api/admin/staff", { method: "POST", token, body: { id: x.id, archived: false } }); await loadStaff(); }); }
  });
}
// 予約メニューの「受付時間」：担当者のカレンダーのつながりを表示
function btGcal() {
  const box = $("bt-gcst"); if (!box) return;
  const draw = () => { const x = btStaff.find((y) => y.id === $("bt-staff").value);
    box.innerHTML = !x ? '<div class="bt-gcok"><span>担当者がいないため、カレンダーには入りません。「基本設定」で担当者を選択してください。</span></div>'
      : `<div class="bt-gcok"><b class="${x.set ? "" : "ng"}">${x.set ? "●" : "○"} ${esc(x.name)}</b><span>${x.set ? "この人の Google カレンダーで空き時間を確認し、予約を入れます。" : "この担当者はまだカレンダーとつながっていません。"}</span><button type="button" class="btn ghost small" id="bt-gc-staff">担当者の設定へ</button></div>`;
    const go = $("bt-gc-staff"); if (go) go.onclick = () => { showPane("deals", "list"); document.querySelector('#view-deals [data-vtab="staff"]').click(); scrollTo(0, 0); }; };
  draw(); $("bt-staff").addEventListener("change", draw);
}
// リマインド（便④）：通知の並び（いつ × どのテンプレート）は予約メニューごと、文はテンプレートでメニューをまたいで使い回す
const BT_WHEN = { booked: "予約した直後", before: "開始前", after: "終了後", canceled: "キャンセルされたとき" };
const BT_OFF = [10, 30, 60, 120, 180, 360, 720, 1440, 2880, 4320, 10080];
const btOffLab = (m) => (m % 1440 === 0 ? `${m / 1440} 日` : m % 60 === 0 ? `${m / 60} 時間` : `${m} 分`);
const btStaffEmail = (t) => { const x = btStaff.find((y) => y.id === t.staff_id); return x ? x.email : ""; };
const btWhenLab = (st) => (st.to === "staff" ? "担当者へ：" : "") + (st.when === "before" ? `開始 ${btOffLab(st.minutes)}前` : st.when === "after" ? `終了 ${btOffLab(st.minutes)}後` : BT_WHEN[st.when]);
const btWhenOrder = (st) => (st.when === "booked" ? -1e9 : st.when === "before" ? -st.minutes : st.when === "after" ? 1e6 + st.minutes : 1e9);
const BT_TOK = { name: "名前", title: "メニュー名", date: "日時", end: "終了時刻", zoom: "Zoom の URL", answers: "フォームの回答", booking_url: "予約ページ", sign: "署名", minutes: "所要時間", topic: "相談したいこと", email: "予約者のメール", staff: "担当者" };
const BT_SAMPLE = { name: "生徒 A", title: "しあらぼの個別相談（30 分）", date: "11月12日（木）20:00", end: "20:30", zoom: "https://us02web.zoom.us/j/…", answers: "■ X アカウント名\n@example\n■ 相談したいこと\nX 記事の構成", booking_url: "https://lab.shia2n.jp/app#booking", sign: "シアニン（シアラボ）", minutes: "30", topic: "X 記事の構成", email: "student@example.com", staff: "シアニン" };
const BT_PHRASES = [
  ["あいさつ", "{{name}} さん\n\nいつもありがとうございます。シアニンです。\n"],
  ["日時と場所", "■ 日時\n{{date}}〜{{end}}\n\n■ 参加の URL（Zoom）\n{{zoom}}\n"],
  ["準備してほしいこと", "当日までに、いまの課題を 1 つだけ決めておいてください。画面を共有できるようにしておくとスムーズです。\n"],
  ["変更・キャンセルの案内", "日時の変更・キャンセルは、マイページの「予約」からできます。\n{{booking_url}}\n"],
  ["いただいた回答", "■ いただいた回答\n{{answers}}\n"],
  ["結び", "当日お会いできるのを楽しみにしています。\n\n{{sign}}"],
];
let btTpls = [], btSteps = null;
function btRemindHtml() {
  return `<h3 class="bt-h">リマインド</h3><p class="note bt-hint">予約の前後に自動で送るメール。タイミングとテンプレートを選ぶだけで設定でき、テンプレートはほかの予約メニューでも使い回せます。変更はすぐに保存されます。</p>
    <div id="bt-tl" class="bt-tl"><p class="note">読み込んでいます…</p></div>
    <div class="bt-tladd"><button type="button" class="btn ghost small" id="bt-stadd">＋ 通知を追加</button></div>
    <h3 class="bt-h" style="margin-top:26px">テンプレート</h3><p class="note bt-hint">クリックすると編集できます。差し込み項目（名前・日時・Zoom・回答など）はボタンか「/」で入れられます。</p>
    <div class="bt-tpl" id="bt-tpl"></div>`;
}
async function wireBtRemind(t) {
  const r = await api("/api/admin/booking-templates", { token });
  if (!$("bt-tl")) return;
  btTpls = r.ok ? r.templates : [];
  btSteps = Array.isArray(t.reminders) ? JSON.parse(JSON.stringify(t.reminders)) : null;
  const tplName = (id) => (btTpls.find((x) => x.id === id) || {}).name || "（削除されたテンプレート）";
  const draw = () => {
    if (!btSteps) {
      $("bt-tl").innerHTML = `<div class="bt-legacy"><b>標準の通知を使っています</b><span>予約した直後の確認メール${t.remind_minutes != null ? `と、開始 ${btOffLab(t.remind_minutes)}前のメール` : ""}を送ります。</span><button type="button" class="btn small" id="bt-conv">テンプレートで編集する</button></div>`;
      $("bt-stadd").classList.add("hidden");
    } else {
      $("bt-stadd").classList.remove("hidden");
      const order = btSteps.map((st, i) => [st, i]).sort((x, y) => btWhenOrder(x[0]) - btWhenOrder(y[0]));
      $("bt-tl").innerHTML = order.map(([st, i]) => `<div class="bt-st${st.on ? " on" : " off"}">
        <div class="when"><select data-stw="${i}" aria-label="タイミング">${Object.entries({ booked: "予約した直後", before: "開始前", after: "終了後", canceled: "キャンセル時" }).map(([k, n]) => `<option value="${k}"${k === st.when ? " selected" : ""}>${n}</option>`).join("")}</select>
          ${st.when === "before" || st.when === "after" ? `<select data-stm="${i}" aria-label="どれだけ${st.when === "before" ? "前" : "後"}">${btOpt(BT_OFF, st.minutes, (m) => btOffLab(m) + (st.when === "before" ? "前" : "後"))}</select>` : ""}</div>
        <select data-stto="${i}" aria-label="送る相手"><option value="booker"${(st.to || "booker") === "booker" ? " selected" : ""}>予約した人へ</option><option value="staff"${st.to === "staff" ? " selected" : ""}>担当者へ</option></select>${st.to === "staff" && !btStaffEmail(t) ? '<span class="ch warn">担当者のメール未設定</span>' : ""}
        <div class="tp"><select data-stt="${i}" aria-label="${esc(btWhenLab(st))} のテンプレート">${btTpls.map((x) => `<option value="${x.id}"${x.id === st.template_id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}${btTpls.some((x) => x.id === st.template_id) ? "" : '<option selected value="">（テンプレートを選択）</option>'}</select><button type="button" class="btn ghost small" data-edt="${st.template_id}">編集</button></div>
        <button type="button" class="sw" role="switch" aria-checked="${st.on}" data-ston="${i}" aria-label="${esc(btWhenLab(st))} を送る"></button>
        <button type="button" class="bt-ic" data-stdel="${i}" title="削除" aria-label="${esc(btWhenLab(st))} の通知を削除">✕</button></div>`).join("") || '<p class="note">通知はありません。「＋ 通知を追加」から追加します。</p>';
    }
    $("bt-tpl").innerHTML = btTpls.map((x) => { const used = x.used || []; return `<button type="button" class="bt-tplc" data-edt="${x.id}"><b>${esc(x.name)}</b><span>件名：${esc(x.subject).replace(/\{\{(\w+)\}\}/g, (m, k) => `［${BT_TOK[k] || k}］`)}</span><small>${used.length ? "使用中：" + esc(used.join("・")) : "未使用"}</small></button>`; }).join("")
      + '<button type="button" class="bt-tplc new" data-edt="new">＋ テンプレートを作成</button>';
  };
  let saving = Promise.resolve();
  const save = (msg, undo) => { saving = saving.then(async () => {
    const res = await api("/api/admin/booking-types", { method: "POST", token, body: { id: t.id, reminders: btSteps } });
    if (!res.ok) { btUndo("保存できませんでした（" + (BT_WHY[res.error] || res.note || res.error) + "）"); return; }
    t.reminders = res.type.reminders; btSteps = JSON.parse(JSON.stringify(t.reminders || [])); draw();
    const rr = await api("/api/admin/booking-templates", { token }); if (rr.ok) { btTpls = rr.templates; draw(); }
    btUndo(msg, undo);
  }); };
  draw();
  const root = $("bt-tl").closest("[data-btpane]");
  root.addEventListener("change", (e) => {
    const x = e.target, i = +(x.dataset.stw ?? x.dataset.stm ?? x.dataset.stt ?? x.dataset.stto ?? -1); if (i < 0 || !btSteps) return;
    const was = JSON.stringify(btSteps), st = btSteps[i];
    if (x.dataset.stw != null) { st.when = x.value; if ((st.when === "before" || st.when === "after") && !st.minutes) st.minutes = st.when === "before" ? 1440 : 60; if (st.when === "booked" || st.when === "canceled") st.minutes = 0; }
    if (x.dataset.stm != null) st.minutes = Number(x.value);
    if (x.dataset.stto != null) st.to = x.value;
    if (x.dataset.stt != null) { if (!x.value) return; st.template_id = x.value; }
    save(`「${btWhenLab(st)}」を保存しました`, () => { btSteps = JSON.parse(was); save("元に戻しました"); });
  });
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "bt-conv") { b.disabled = true; await btConvert(t); btSteps = t.reminders; const rr = await api("/api/admin/booking-templates", { token }); if (rr.ok) btTpls = rr.templates; draw(); btUndo("テンプレートで編集できるようにしました"); return; }
    if (b.id === "bt-stadd") { if (!btTpls.length) { btOpenTpl("new", t, draw); return; } const was = JSON.stringify(btSteps); btSteps.push({ when: "before", minutes: 60, template_id: btTpls[0].id, on: true }); save("「開始 1 時間前」を追加しました。タイミングとテンプレートは選び直せます", () => { btSteps = JSON.parse(was); save("元に戻しました"); }); return; }
    if (b.dataset.ston != null) { const st = btSteps[+b.dataset.ston], was = JSON.stringify(btSteps); st.on = !st.on; save(`「${btWhenLab(st)}」を${st.on ? "オン" : "オフ"}にしました`, () => { btSteps = JSON.parse(was); save("元に戻しました"); }); return; }
    if (b.dataset.stdel != null) { const i = +b.dataset.stdel, was = JSON.stringify(btSteps), st = btSteps[i]; btSteps.splice(i, 1); save(`「${btWhenLab(st)}」の通知を削除しました`, () => { btSteps = JSON.parse(was); save("元に戻しました"); }); return; }
    if (b.dataset.edt) btOpenTpl(b.dataset.edt, t, async () => { const rr = await api("/api/admin/booking-templates", { token }); if (rr.ok) btTpls = rr.templates; draw(); });
  });
}
// 標準の通知（確認メール・前日）をテンプレートに移して、並びを作る
async function btConvert(t) {
  const mk = async (name, subject, body) => (await api("/api/admin/booking-templates", { method: "POST", token, body: { name, subject, body } })).template;
  const c = await mk(`${t.title.slice(0, 40)}：受付`, t.confirm_subject, t.confirm_body);
  const r = await mk(`${t.title.slice(0, 40)}：前日`, t.remind_subject, t.remind_body);
  const steps = [{ when: "booked", minutes: 0, template_id: c.id, on: true }, { when: "before", minutes: t.remind_minutes ?? 1440, template_id: r.id, on: t.remind_minutes != null }];
  const res = await api("/api/admin/booking-types", { method: "POST", token, body: { id: t.id, reminders: steps } });
  if (res.ok) t.reminders = res.type.reminders;
}
// テンプレートの編集（差し込み項目は札で表示。ボタン・「/」・定型文で入れる。右にプレビュー）
const btChip = (k) => `<span class="tok" contenteditable="false" data-k="${k}">${esc(BT_TOK[k] || k)}</span>`;
const btToHtml = (x) => esc(x).replace(/\{\{(\w+)\}\}/g, (m, k) => btChip(k)).replace(/\n/g, "<br>");
function btToText(el) {
  let out = "";
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3) out += n.textContent;
    else if (n.classList && n.classList.contains("tok")) out += `{{${n.dataset.k}}}`;
    else if (n.nodeName === "BR") out += "\n";
    else { if (out && !out.endsWith("\n") && (n.nodeName === "DIV" || n.nodeName === "P")) out += "\n"; out += btToText(n); }
  });
  return out.replace(/​/g, "");
}
const btRanges = new WeakMap();
document.addEventListener("selectionchange", () => {
  const sel = getSelection(); if (!sel.rangeCount) return;
  const ed = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest(".bt-ed");
  if (ed) btRanges.set(ed, sel.getRangeAt(0).cloneRange());
});
function btInsert(ed, html) {
  ed.focus();
  const sel = getSelection();
  let r = btRanges.get(ed);
  if (!r || !ed.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); }
  const host = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest(".tok");
  if (host) { r = document.createRange(); r.setStartAfter(host); r.collapse(true); }
  sel.removeAllRanges(); sel.addRange(r); r.deleteContents();
  const frag = r.createContextualFragment(html), last = frag.lastChild; r.insertNode(frag);
  if (last) { r.setStartAfter(last); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); btRanges.set(ed, r.cloneRange()); }
}
function btOpenTpl(id, t, after) {
  const x = id === "new" ? { id: null, name: "", subject: "", body: "", used: [] } : btTpls.find((y) => y.id === id);
  if (!x) return;
  const back = document.activeElement;
  let bg = $("bt-mbg");
  if (!bg) { document.body.insertAdjacentHTML("beforeend", '<div class="bt-mbg hidden" id="bt-mbg"><div class="bt-modal" role="dialog" aria-modal="true" aria-labelledby="bt-m-title" id="bt-modal"></div></div>'); bg = $("bt-mbg"); }
  const fill = (v) => v.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in BT_SAMPLE ? BT_SAMPLE[k] : m));
  $("bt-modal").innerHTML = `<div class="mh"><h3 id="bt-m-title">${x.id ? "テンプレートを編集" : "テンプレートを作成"}</h3><button type="button" class="bt-ic" id="bt-m-x" aria-label="閉じる">✕</button></div>
    <div class="bt-mcols"><div class="stack">
      <div><label for="bt-m-n">テンプレート名</label><input id="bt-m-n" type="text" maxlength="60" value="${esc(x.name)}" placeholder="例 前日のお知らせ"></div>
      <div><span class="lbl">件名</span><div class="bt-ed one" id="bt-m-s" contenteditable="true" role="textbox" aria-label="件名" data-ph="件名を入力">${btToHtml(x.subject)}</div></div>
      <div><span class="lbl">本文</span>
        <div class="bt-edbar"><span class="note">差し込み項目</span>${Object.entries(BT_TOK).map(([k, n]) => `<button type="button" class="tokbtn" data-ins="${k}">＋ ${esc(n)}</button>`).join("")}</div>
        <div class="bt-ed" id="bt-m-b" contenteditable="true" role="textbox" aria-multiline="true" aria-label="本文" data-ph="本文を入力。「/」で差し込み項目を入れられます">${btToHtml(x.body)}</div>
        <div class="bt-slash hidden" id="bt-slash" role="listbox" aria-label="差し込み項目">${Object.entries(BT_TOK).map(([k, n], i) => `<button type="button" role="option" data-sl="${k}" aria-selected="${i === 0}">${esc(n)}</button>`).join("")}</div>
        <div class="bt-edfoot"><span id="bt-m-cnt"></span><span style="flex:1"></span><button type="button" class="btn ghost small" id="bt-m-ai">Claude への指示文をコピー</button></div></div>
      <div><span class="lbl">定型文（クリックでカーソル位置に入れる）</span><div class="bt-phr">${BT_PHRASES.map(([n], i) => `<button type="button" data-ph="${i}">${esc(n)}</button>`).join("")}</div></div>
    </div>
    <div><div class="bt-toolbar"><span class="lbl" style="margin:0">プレビュー</span><span class="sp"></span><button type="button" class="btn ghost small" id="bt-m-test">テスト送信</button></div>
      <div class="bt-phone"><div class="ph-h"><b id="bt-pv-s"></b><span>シアラボ → 生徒 A</span></div><div class="ph-b" id="bt-pv-b"></div></div>
      <p class="note" style="margin-top:8px" id="bt-m-note">差し込み項目は見本（生徒 A・11月12日 20:00〜20:30）で表示しています。</p></div></div>
    <div class="bt-mfoot">${x.id ? '<button type="button" class="btn ghost small danger" id="bt-m-del">このテンプレートを削除</button>' : ""}<span style="flex:1"></span><span class="note" id="bt-m-msg" role="status"></span><button type="button" class="btn ghost" id="bt-m-c">キャンセル</button><button type="button" class="btn" id="bt-m-ok">保存</button></div>`;
  const S = $("bt-m-s"), B = $("bt-m-b");
  const pv = () => { const sv = btToText(S), bv = btToText(B); $("bt-pv-s").textContent = fill(sv) || "（件名なし）"; $("bt-pv-b").textContent = fill(bv) || "（本文なし）"; $("bt-m-cnt").textContent = `${bv.length} 字`; B.classList.toggle("empty", !bv.trim()); S.classList.toggle("empty", !sv.trim()); };
  bg.classList.remove("hidden"); pv(); (x.id ? B : $("bt-m-n")).focus();
  let lastEd = B;
  [S, B].forEach((ed) => { ed.addEventListener("focus", () => { lastEd = ed; }); ed.addEventListener("input", pv); });
  S.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
  const sl = $("bt-slash"); let slI = 0;
  const opts = () => [...sl.querySelectorAll("[data-sl]")];
  const slShow = (on) => { sl.classList.toggle("hidden", !on); if (on) { slI = 0; opts().forEach((o, i) => o.setAttribute("aria-selected", String(i === 0))); } };
  B.addEventListener("keydown", (e) => {
    if (!sl.classList.contains("hidden")) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); slI = (slI + (e.key === "ArrowDown" ? 1 : -1) + opts().length) % opts().length; opts().forEach((o, i) => o.setAttribute("aria-selected", String(i === slI))); return; }
      if (e.key === "Enter") { e.preventDefault(); opts()[slI].click(); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); slShow(false); return; }
      slShow(false);
    }
    if (e.key === "/") { e.preventDefault(); slShow(true); }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); btInsert(B, "<br>​"); pv(); }
  });
  sl.addEventListener("click", (e) => { const o = e.target.closest("[data-sl]"); if (!o) return; slShow(false); btInsert(B, btChip(o.dataset.sl) + "​"); pv(); });
  $("bt-modal").onclick = (e) => {
    const ins = e.target.closest("[data-ins]"); if (ins) { btInsert(lastEd, btChip(ins.dataset.ins) + "​"); pv(); return; }
    const ph = e.target.closest("[data-ph]"); if (ph && ph.tagName === "BUTTON") { btInsert(B, btToHtml(BT_PHRASES[+ph.dataset.ph][1])); pv(); }
  };
  const msg = (v) => { $("bt-m-msg").textContent = v; };
  $("bt-m-test").onclick = async () => { msg("テスト送信しています…"); const res = await api("/api/admin/booking-templates/test", { method: "POST", token, body: { subject: btToText(S), body: btToText(B), type_id: t.id } }); msg(res.ok ? `${res.to} にテスト送信しました` : "送れませんでした（" + (res.note || res.error || res.result) + "）"); };
  $("bt-m-ai").onclick = async () => {
    const txt = `「${t.title}」の予約の「${$("bt-m-n").value || "通知"}」メールの下書きを書いてください。\n・送る人：シアニン → 予約した人\n・使える差し込み：${Object.entries(BT_TOK).map(([k, n]) => `{{${k}}}＝${n}`).join("、")}\n・やわらかく、短く。件名と本文を分けて。\n・いまの件名：${btToText(S)}\n・いまの本文：\n${btToText(B)}`;
    try { await navigator.clipboard.writeText(txt); msg("指示文をコピーしました。Claude に貼り付けると下書きが返ってきます"); } catch (_) { msg("コピーできませんでした"); }
  };
  const close = () => { bg.classList.add("hidden"); document.removeEventListener("keydown", onKey); if (back && back.focus) back.focus(); };
  const onKey = (e) => { if (e.key === "Escape" && sl.classList.contains("hidden")) close(); };
  document.addEventListener("keydown", onKey);
  bg.onclick = (e) => { if (e.target === bg) close(); };
  $("bt-m-x").onclick = close; $("bt-m-c").onclick = close;
  if ($("bt-m-del")) $("bt-m-del").onclick = async () => {
    const res = await api("/api/admin/booking-templates", { method: "POST", token, body: { id: x.id, archived: true } });
    if (!res.ok) { msg(res.error === "template_in_use" ? `使用中のため削除できません（${(res.used || []).join("・")}）。先に通知のテンプレートを変えてください` : "削除できませんでした"); return; }
    close(); await after();
    btUndo(`テンプレート「${x.name}」を削除しました`, async () => { await api("/api/admin/booking-templates", { method: "POST", token, body: { id: x.id, archived: false } }); await after(); });
  };
  $("bt-m-ok").onclick = async () => {
    const body = { name: $("bt-m-n").value.trim(), subject: btToText(S).trim(), body: btToText(B).trim() };
    if (!body.name) { msg("テンプレート名を入力してください"); $("bt-m-n").focus(); return; }
    if (!body.subject) { msg("件名を入力してください"); S.focus(); return; }
    if (!body.body) { msg("本文を入力してください"); B.focus(); return; }
    const res = await api("/api/admin/booking-templates", { method: "POST", token, body: x.id ? { id: x.id, ...body } : body });
    if (!res.ok) { msg("保存できませんでした（" + res.error + "）"); return; }
    close(); await after(); btUndo(x.id ? "テンプレートを保存しました" : "テンプレートを作成しました。通知のテンプレートで選べます");
  };
}
async function bookingTypeEditor() {
  currentBt = null;
  await Promise.all([loadCampaigns(true), loadPagesCache()]);
  showPane("deals", "detail", "新しい予約メニュー", "予約メニュー一覧へ");
  $("seminar-detail").innerHTML = headHtml({ title: "新しい予約メニュー", sub: "タイトル・所要時間・受付時間を入力して「作成」を押します。Google カレンダーの予定と重なる時間は自動で除外します" })
    + `<div class="bt-lay"><nav class="bt-nav" role="tablist" aria-label="設定">${BT_NAV.slice(0, 5).map(([k, n, d, ic]) => `<button type="button" role="tab" data-btp="${k}" aria-selected="${k === "basic"}"><span class="ico"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg></span><span><b>${n}</b><small>${d}</small></span></button>`).join("")}</nav><div>${bookingTypeForm(null)}</div></div>`;
  const show = (k) => { document.querySelectorAll("#seminar-detail [data-btp]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.btp === k))); document.querySelectorAll("#seminar-detail [data-btpane]").forEach((p) => p.classList.toggle("hidden", p.dataset.btpane !== k)); };
  document.querySelectorAll("#seminar-detail [data-btp]").forEach((b) => b.addEventListener("click", () => show(b.dataset.btp)));
  show("basic");
  wireBookingTypeForm(null);
}

// ---------- 便 13：セミナーの回（本番の置き場）。一覧 → 詳細（中身・知らせ・申込者）。作るは一覧の「新しく作る」 ----------
let semNewWired = false, currentSeminar = null;
const SEM_WHY = {
  bad_title: "題名を入れてください（80 字まで）", bad_starts_at: "日時は「2026-11-01 21:00」の形で入れてください", bad_minutes: "長さは 10〜600 分",
  bad_capacity: "定員は 1 以上の数（空なら無制限）", bad_zoom_url: "Zoom の住所は https:// から", bad_archive_url: "アーカイブの住所は https:// から",
  form_not_found: "そのフォームが見つかりません", form_used_by_another_seminar: "そのフォームは別の回に結んであります", thanks_page_not_found: "そのページが見つかりません",
  bad_key: "通知の名前は英小文字・数字・ハイフン（例 three-days-before）", bad_offset_minutes: "いつ送るかの数を確かめてください", bad_subject: "件名を入れてください", bad_body: "本文を入れてください",
};
// 日本時間の「2026-11-01T21:00」（日時の欄に入れる形）
const jstInput = (iso) => { const d = new Date(new Date(iso).getTime() + 9 * 3600e3); return d.toISOString().slice(0, 16); };
// 開催の何分前を「1 日前」「2 時間あと」などに。欄は「数・単位・前／あと」の 3 つ
function offsetParts(m) {
  if (m == null) return { n: "", unit: "now", dir: "before" };
  const a = Math.abs(m), dir = m < 0 ? "after" : "before";
  if (a % 1440 === 0 && a) return { n: a / 1440, unit: "day", dir };
  if (a % 60 === 0 && a) return { n: a / 60, unit: "hour", dir };
  return { n: a, unit: "min", dir };
}
function offsetFrom(n, unit, dir) {
  if (unit === "now") return null;
  const k = { day: 1440, hour: 60, min: 1 }[unit] || 1;
  const v = Math.round(Number(n) * k);
  return dir === "after" ? -v : v;
}
async function openSeminar(id, opts = {}) {
  currentSeminar = id;
  showPane("deals", "detail", "読んでいます…", "セミナーの一覧へ");
  $("seminar-detail").innerHTML = '<p class="note">読んでいます…</p>';
  await Promise.all([loadCampaigns(true), loadFieldOptions(), loadPagesCache()]);
  const r = await api("/api/admin/seminars/" + id, { token });
  if (currentSeminar !== id) return;
  if (!r.ok || !r.found) { $("seminar-detail").innerHTML = `<p class="note">読めませんでした（${esc(r.error || "見つかりません")}）</p>`; return; }
  renderSeminar(r, opts);
}
function renderSeminar(r, { tab = "notices", msg } = {}) {
  const x = r.seminar;
  showPane("deals", "detail", x.title, "セミナーの一覧へ");
  $("seminar-detail").innerHTML = headHtml({
    title: x.title,
    sub: esc(`${x.label}（${x.minutes} 分）`),
    pills: [x.past ? pill("終了", "gray") : pill("これから"), pill(`申込 ${x.registrants} 人` + (x.capacity ? ` / 定員 ${x.capacity}` : ""), "gray"), x.form_slug ? pill("申込のフォームあり", "gray") : pill("申込のフォームが無い", "warn")],
    foot: campPicker("seminar", x.id),
  }) + `${msg ? `<p class="msg ok" style="margin:12px 0 0">${esc(msg)}</p>` : ""}`
    + tabsHtml([["notices", `通知 ${r.notices.length}`], ["people", `申込者 ${r.registrants.length}`], ["edit", "中身"]], tab)
    + `<section class="card" data-pane="notices">
      <p class="note" style="margin-top:0">申込者に届く順に並びます。名前を押すと編集できます。定時の処理（毎時 7 分）で送るので、送る時刻から最大 1 時間遅れます。送る時刻より後に申し込んだ人には、その通知は送りません。</p>
      <div id="sn-table" class="table-wrap"></div>
      <div style="margin-top:12px"><button class="btn small" type="button" id="sn-new">通知を追加</button></div>
      <div id="sn-edit"></div>
      <p class="note" style="margin:12px 0 0">この回の申込者には自動のラベル「${esc(x.label_name)}」が付きます。一斉配信やステップ配信の配信対象でこのラベルを選ぶと、あとからこの回の申込者だけに送れます。</p>
    </section>
    <section class="card" data-pane="people"><div id="sp-table" class="table-wrap"></div></section>
    <section class="card" data-pane="edit">${seminarForm(x)}</section>`;
  wireTabs($("seminar-detail"), tab);
  wireCampPicker($("seminar-detail"), () => loadDeals());
  wireSeminarForm(x);
  const sorted = r.notices.slice().sort((a, b) => (a.send_at || "0") < (b.send_at || "0") ? -1 : 1);
  table("sn-table", [
    { key: "when", label: "いつ", sortVal: (n) => n.send_at || "0", html: (n) => esc(n.when) + (n.send_at ? `<div class="sub">${esc(fmtTime(n.send_at))}</div>` : "") },
    { key: "subject", label: "件名", html: (n) => `<div class="c-name">${esc(n.subject)}</div>` },
    { key: "active", label: "状態", cls: "c-src", sortVal: (n) => (n.active ? 1 : 0), html: (n) => n.active ? pill("使う") : pill("停止中", "gray") },
    { key: "sent", label: "送った", html: (n) => `${n.sent} 人` },
  ], sorted, (n) => noticeEditor(x, n, r.placeholders), "まだありません。「通知を追加」から追加します");
  $("sn-new").addEventListener("click", () => noticeEditor(x, null, r.placeholders));
  table("sp-table", [
    { key: "name", label: "名前", sortVal: (p) => p.name || p.email, html: (p) => `<div class="c-name">${esc(p.name || p.email)}</div><div class="sub">${esc(p.email)}</div>` },
    { key: "registered_at", label: "申込", html: (p) => esc(fmtTime(p.registered_at)) },
  ], r.registrants, (p) => { openView("people"); detail(p.person_id); }, "まだ申込はありません。申込のフォームに答えた人がここに並びます");
}
function seminarForm(x) {
  const formOpts = formsCache.map((f) => `<option value="${esc(f.slug)}" ${x && x.form_slug === f.slug ? "selected" : ""}>${esc(f.title)}${f.active ? "" : "（公開していない）"}</option>`).join("");
  const thanksOpts = pagesCache.map((p) => `<option value="${esc(p.slug)}" ${x && x.thanks_page_slug === p.slug ? "selected" : ""}>${esc(p.title)}${p.status === "published" ? "" : "（公開していない）"}</option>`).join("");
  return `<form id="se" class="stack">
      <div><label for="se-title">題名（申込者に届くメールに出る名前）</label><input id="se-title" type="text" maxlength="80" placeholder="例 2026年11月 図解セミナー" value="${esc(x ? x.title : "")}"></div>
      <div style="display:flex;gap:12px;flex-wrap:wrap">
        <div style="flex:2 1 200px"><label for="se-start">日時（日本時間）</label><input id="se-start" type="datetime-local" value="${x ? esc(jstInput(x.starts_at)) : ""}"></div>
        <div style="flex:1 1 100px"><label for="se-min">長さ（分）</label><input id="se-min" type="number" min="10" max="600" value="${x ? x.minutes : 60}"></div>
        <div style="flex:1 1 100px"><label for="se-cap">定員（空なら無制限）</label><input id="se-cap" type="number" min="1" value="${x && x.capacity ? x.capacity : ""}"></div>
      </div>
      <div><label for="se-zoom">参加の URL（Zoom）</label><input id="se-zoom" type="url" inputmode="url" maxlength="500" placeholder="https://zoom.us/j/..." value="${esc(x ? x.zoom_url : "")}"></div>
      <div><label for="se-form">申込のフォーム（答えた人がこの回の申込者になる）</label><select id="se-form" class="inline"><option value="">（まだ結ばない）</option>${formOpts}</select></div>
      <div><label for="se-thanks">サンクスページ（答えたあとに移るページ。公開中のときだけ移る）</label><select id="se-thanks" class="inline"><option value="">（移さない・フォームの「送ったあとに出す文」を出す）</option>${thanksOpts}</select></div>
      <div><label for="se-arc">アーカイブの URL（開催後の通知で使う）</label><input id="se-arc" type="url" inputmode="url" maxlength="500" placeholder="https://www.youtube.com/watch?v=..." value="${esc(x ? x.archive_url : "")}"></div>
      ${x ? "" : `<div><label for="se-camp">シナリオ</label><select id="se-camp" class="inline"><option value="">（あとで決める）</option>${liveCamps().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>`}
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn small" type="submit">${x ? "保存" : "作る"}</button>${x ? `<button class="btn ghost small" type="button" id="se-arch">${x.archived ? "戻す" : "しまう"}</button>` : ""}<span class="note" id="se-status"></span></div>
      ${x ? "" : '<p class="note" style="margin:0">作ると、リマインド 3 本（申込の直後・前日・1 時間前）が入ります。あとで編集・追加できます。</p>'}
    </form>`;
}
function wireSeminarForm(x) {
  $("se").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const start = $("se-start").value;
    const body = {
      title: $("se-title").value.trim(), starts_at: start ? start.replace("T", " ") : "", minutes: Number($("se-min").value || 60),
      capacity: $("se-cap").value ? Number($("se-cap").value) : null, zoom_url: $("se-zoom").value.trim(), archive_url: $("se-arc").value.trim(),
      form_slug: $("se-form").value, thanks_page_slug: $("se-thanks").value,
    };
    if (x) body.id = x.id; else if ($("se-camp") && $("se-camp").value) body.campaign_id = $("se-camp").value;
    const r = await api("/api/admin/seminars", { method: "POST", token, body });
    if (!r.ok) { $("se-status").textContent = SEM_WHY[r.error] || "保存できませんでした（" + (r.error || r.status) + "）"; return; }
    await loadDeals();
    openSeminar(r.seminar.id, { tab: x ? "edit" : "notices", msg: x ? "保存しました" : "作りました。リマインド 3 本が入っています" });
  });
  if ($("se-arch")) $("se-arch").addEventListener("click", async () => {
    const r = await api("/api/admin/seminars", { method: "POST", token, body: { id: x.id, archived: !x.archived } });
    if (!r.ok) { $("se-status").textContent = "変えられませんでした（" + (r.error || r.status) + "）"; return; }
    await loadDeals();
    openSeminar(x.id, { tab: "edit", msg: r.seminar.archived ? "しまいました。通知は送りません" : "戻しました" });
  });
}
// 新しく作る（一覧の上のボタン）
async function seminarEditor() {
  currentSeminar = null;
  await Promise.all([loadCampaigns(true), loadFieldOptions(), loadPagesCache()]);
  showPane("deals", "detail", "新しいセミナー", "セミナーの一覧へ");
  $("seminar-detail").innerHTML = headHtml({ title: "新しいセミナー", sub: "題名と日時を入れて「作る」を押します。申込のフォームを結ぶと、そのフォームに答えた人がこの回の申込者になります" })
    + `<section class="card" style="margin-top:16px">${seminarForm(null)}</section>`;
  wireSeminarForm(null);
}
async function loadPagesCache() {
  if (pagesCache.length) return;
  const l = await getList("/api/admin/pages");
  if (l.ok) { pagesCache = l.pages; pagesOrigin = l.pages_origin || ""; }
}
// 知らせを足す・直す（名前は自動で付ける。画面に英字を出さないため）
function noticeEditor(x, n, placeholders) {
  const o = offsetParts(n ? n.offset_minutes : 1440);
  $("sn-edit").innerHTML = `<div class="card" style="margin-top:12px"><form id="sn" class="stack">
      <b>${n ? "通知を編集" : "通知を追加"}</b>
      <div class="note" style="margin:0">いつ送るか</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label for="sn-unit" class="sr">いつ</label>
        <input id="sn-n" type="number" min="1" style="width:90px" value="${esc(o.n)}" aria-label="数">
        <select id="sn-unit" class="inline"><option value="day" ${o.unit === "day" ? "selected" : ""}>日</option><option value="hour" ${o.unit === "hour" ? "selected" : ""}>時間</option><option value="min" ${o.unit === "min" ? "selected" : ""}>分</option><option value="now" ${o.unit === "now" ? "selected" : ""}>（申込の直後に送る）</option></select>
        <select id="sn-dir" class="inline" aria-label="前かあとか"><option value="before" ${o.dir === "before" ? "selected" : ""}>開催の前</option><option value="after" ${o.dir === "after" ? "selected" : ""}>開催のあと</option></select></div>
      <div><label for="sn-sub">件名</label><input id="sn-sub" type="text" maxlength="200" value="${esc(n ? n.subject : "")}"></div>
      <div><label for="sn-body">本文</label><textarea id="sn-body" rows="8" maxlength="8000">${esc(n ? n.body : "")}</textarea></div>
      <p class="note" style="margin:0">差し込み：${esc((placeholders || []).join("　"))}（名前・題名・日時・長さ・参加の URL・アーカイブの URL）</p>
      <label class="check"><input type="checkbox" id="sn-active" ${!n || n.active ? "checked" : ""}> <span>使う（チェックを外すと送らない）</span></label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn small" type="submit">${n ? "保存" : "追加"}</button>${n ? `<button class="btn ghost small" type="button" id="sn-send">まだ受け取っていない申込者へいま送る</button>` : ""}<span class="note" id="sn-status"></span></div>
    </form></div>`;
  const sync = () => { const now = $("sn-unit").value === "now"; $("sn-n").classList.toggle("hidden", now); $("sn-dir").classList.toggle("hidden", now); };
  $("sn-unit").addEventListener("change", sync); sync();
  $("sn-edit").scrollIntoView({ behavior: "smooth", block: "nearest" });
  $("sn").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const unit = $("sn-unit").value;
    if (unit !== "now" && !(Number($("sn-n").value) > 0)) { $("sn-status").textContent = "いつ送るかの数を入れてください"; return; }
    const body = { key: n ? n.key : "n-" + Date.now().toString(36), offset_minutes: offsetFrom($("sn-n").value, unit, $("sn-dir").value), subject: $("sn-sub").value.trim(), body: $("sn-body").value, active: $("sn-active").checked };
    const r = await api(`/api/admin/seminars/${x.id}/notices`, { method: "POST", token, body });
    if (!r.ok) { $("sn-status").textContent = SEM_WHY[r.error] || "保存できませんでした（" + (r.error || r.status) + "）"; return; }
    openSeminar(x.id, { tab: "notices", msg: (r.created ? "追加しました" : "保存しました") + (r.warnings && r.warnings.length ? "。" + r.warnings.join("。") : "") });
  });
  if ($("sn-send")) $("sn-send").addEventListener("click", async () => {
    if (!confirm(`「${n.subject}」を、まだ受け取っていない申込者へいま送ります。よいですか`)) return;
    $("sn-status").textContent = "送っています…";
    const r = await api(`/api/admin/seminars/${x.id}/send`, { method: "POST", token, body: { key: n.key } });
    if (!r.ok) { $("sn-status").textContent = "送れませんでした（" + (r.error || r.status) + "）"; return; }
    openSeminar(x.id, { tab: "notices", msg: `送った ${r.sent}・送らなかった ${r.blocked}・失敗 ${r.failed}・受け取り済み ${r.skipped}` });
  });
}

// ---------- B の便 3：AI と承認 ----------
const MODE_LABEL = { auto: "自動", approve: "承認", deny: "禁止" };
const AP_LABEL = { pending: "承認待ち", approved: "承認して実行した", rejected: "却下した", expired: "期限切れ", failed: "実行に失敗" };

async function loadApprovalBadge() {
  const r = await api("/api/admin/approvals?status=pending", { token });
  const n = r.ok ? r.count : 0;
  $("ai-badge").textContent = n > 0 ? String(n) : "";
  $("ai-badge").classList.toggle("hidden", !(n > 0));
  setChip("chip-ai", n);
}

// 便 8g-4：承認の中身。まとめて動かす（publish_block）は、動かす部品の一覧（種類・名前・宛先の人数）を表で並べる
function approvalBody(x) {
  const args = x.args || {};
  if (Array.isArray(args._preview)) {
    const rest = Object.fromEntries(Object.entries(args).filter(([k]) => !["_preview", "step_ids"].includes(k)));
    return `<div class="note" style="margin:0 0 4px">${esc(args.campaign_name || "")}・ブロック「${esc(args.block_name || "")}」の下書き ${args._preview.length} 個を配信開始します（承認した時点のものだけが対象）</div>
      <div class="bp-table-wrap"><table class="bp-table" style="min-width:0"><thead><tr><th>種類</th><th>名前</th><th>トリガー → アクション</th><th class="r">配信対象の人数</th></tr></thead>
      <tbody>${args._preview.map((p) => `<tr><td>${esc(p.type)}</td><td>${esc(p.name)}</td><td>${esc(p.trigger)} → ${esc(p.action)}</td><td class="r num">${p.audience == null ? "—" : p.audience}</td></tr>`).join("")}</tbody></table></div>
      <p class="note" style="margin:4px 0 0">配信対象の人数は、いま配信対象の条件に当たる人の数。配信開始より後のトリガーだけが対象。</p>
      <details style="margin-top:4px"><summary class="note">中身（そのまま）</summary><pre class="note" style="white-space:pre-wrap;margin:0">${esc(JSON.stringify(rest, null, 2))}</pre></details>`;
  }
  return `<details><summary class="note">中身（そのまま）</summary><pre class="note" style="white-space:pre-wrap;margin:0">${esc(JSON.stringify(args, null, 2))}</pre></details>`;
}

// 便 T4：配信タイミング（時間の数 → 「2日後」「1日 6時間後」「3時間後」）。一般的なツールの言い方にそろえる
function delayText(h) {
  const n = Number(h) || 0, d = Math.floor(n / 24), r = n % 24;
  return d && r ? `${d}日 ${r}時間後` : d ? `${d}日後` : `${r}時間後`;
}

// 便 9：承認の中身を読める言葉で並べる（誰に・件名・宛先・本文など）。番号のままの中身は下の「中身（そのまま）」に残す
function approvalRef(x) {
  const a = x.args || {}, ref = x.ref || {};
  const rows = [];
  if (ref.person) rows.push(["誰に", `${ref.person.name || "（名前なし）"}・${ref.person.email}`]);
  else if (a.person_id) rows.push(["誰に", "（この人は見つかりませんでした）"]);
  if (ref.broadcast) {
    rows.push(["件名", ref.broadcast.subject]);
    rows.push(["配信対象", filterText(ref.broadcast.filter || {}) + (ref.broadcast.target_count != null ? `・${ref.broadcast.target_count} 人` : "")]);
  }
  if (a.subject && !ref.broadcast) rows.push(["件名", a.subject]);
  if (a.filter) rows.push(["配信対象", filterText(a.filter)]);
  if (a.label) rows.push(["ラベル", a.label]);
  if (a.text) rows.push(["本文", a.text]);
  if (a.body) rows.push(["本文", a.body]);
  if (a.corrected) rows.push(["添削後", a.corrected]);
  if (a.comment) rows.push(["コメント", a.comment]);
  if (a.url !== undefined) rows.push(["住所", a.url === "" ? "（削除）" : "入れる（住所は画面に出しません）"]);
  if (a.amount !== undefined) rows.push(["金額", Number(a.amount).toLocaleString("ja-JP") + " 円"]);
  if (a.decision) rows.push(["決めること", a.decision]);
  // 便 13：セミナーの回と知らせ
  if (a.title) rows.push(["題名", a.title]);
  if (a.starts_at) rows.push(["日時", a.starts_at]);
  if (a.zoom_url !== undefined) rows.push(["参加の URL", a.zoom_url || "（空）"]);
  if (a.form_slug !== undefined) rows.push(["申込のフォーム", a.form_slug || "（結ばない）"]);
  if (a.thanks_page_slug !== undefined) rows.push(["サンクスページ", a.thanks_page_slug || "（移さない）"]);
  if (a.key && a.seminar_id) rows.push(["通知", a.key + (a.offset_minutes === undefined ? "" : a.offset_minutes === null ? "・申込の直後" : a.offset_minutes >= 0 ? `・開催の ${a.offset_minutes} 分前` : `・開催の ${-a.offset_minutes} 分あと`)]);
  // 目標達成くん 6 便目：生徒の設計の下書き（生徒の名前と週の並びは頼んだ時点で足してある）
  if (a.draft && typeof a.draft === "object") {
    const d = a.draft, n = (v) => Number(v || 0).toLocaleString("ja-JP");
    rows.push(["生徒", `${a.student_name || "（名前なし）"}（しあらぼ管理の番号 ${a.student_id}）`]);
    if (a.source) rows.push(["もとにしたもの", a.source]);
    rows.push(["① 理想", (d.ideal || "（空）") + (d.idealWhen ? `（${d.idealWhen}）` : "")]);
    rows.push(["② KGI", (d.kgi || []).length ? d.kgi.map((k) => `${k.n} ${n(k.v)}→${n(k.to)}${k.u || ""}`).join("\n") : "（空）"]);
    rows.push(["③ 13 週", `${d.start} から・状態 ${(d.ms || []).length} 個・予備の週 ${(d.spare || []).length} つ${(d.spare || []).length ? `（第 ${d.spare.join("・")} 週）` : ""}${d.goal13 ? "\n13 週の目標：" + d.goal13 : ""}`]);
    if (Array.isArray(a.weeks)) rows.push(["週ごとの状態と KPI", a.weeks.join("\n")]);
    rows.push(["入れないもの", "リソース予算（生活の時間は生徒が入れる）・④ 戦術。生徒が「この設計で始める」を押すまで、生徒の設計は変わらない"]);
  }
  if (!rows.length) return "";
  return `<dl class="ap-ref">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd class="pre">${esc(v)}</dd>`).join("")}</dl>`;
}

async function loadAi() {
  const focus = location.hash.startsWith("#approval/") ? location.hash.slice(10) : "";
  const [r] = await Promise.all([api("/api/admin/approvals?status=all", { token }), ensureSay()]);
  if (!r.ok) { $("ap-count").textContent = "読めませんでした（" + (r.error || r.status) + "）"; }
  else {
    const pending = r.approvals.filter((x) => x.status === "pending");
    $("ap-count").textContent = pending.length === 0 ? "承認待ちは 0 件です" : `承認待ち ${pending.length} 件（頼まれてから 24 時間で期限切れ）`;
    // ムダ 9（2026-10-29）：欄には待っているものだけ。済んだもの（直近 20 件）は「済んだ依頼を見る ▼」の中。
    // 通知から開いた依頼（#approval/番号）が済んだ側なら、その欄を開いて枠で示す
    const done = r.approvals.filter((x) => x.status !== "pending").slice(0, 20);
    const card = (x) => `
      <div class="deal-box" data-apid="${esc(x.id)}" ${x.id === focus ? 'style="outline:2px solid var(--accent)"' : ""}>
        <div class="note">${fmtTime(x.created_at)}・AI が頼んだ・<span class="pill ${x.status === "pending" ? "warn" : "gray"}">${esc(AP_LABEL[x.status] || x.status)}</span></div>
        <h4 style="margin:4px 0">${esc(sayOf(x.tool))}</h4>
        ${approvalRef(x)}
        ${approvalBody(x)}
        ${x.status === "pending" ? `<div class="stage-btns" style="margin-top:8px">
          <button class="btn small" data-ap="${x.id}" data-d="approve" type="button">承認して実行</button>
          <button class="btn ghost small" data-ap="${x.id}" data-d="reject" type="button">却下</button></div>`
        : (x.decided_by ? `<div class="note">${esc(x.decided_by)}・${fmtTime(x.decided_at)}</div>` : "")}
      </div>`;
    const doneOpen = done.some((x) => x.id === focus);
    $("approvals").innerHTML = pending.map(card).join("")
      + (done.length ? `<details class="ap-done"${doneOpen ? " open" : ""}><summary>済んだ依頼を見る ▼（直近 ${done.length} 件）</summary><div class="stack" style="margin-top:8px">${done.map(card).join("")}</div></details>` : "");
    if (focus) document.querySelector(`#approvals [data-apid="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: "center" });
    document.querySelectorAll("[data-ap]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      const d = await api(`/api/admin/approvals/${b.dataset.ap}`, { method: "POST", token, body: { decision: b.dataset.d } });
      if (!d.ok) fail("できませんでした（" + (d.error || d.status) + "）");
      loadAi(); loadApprovalBadge();
    }));
  }
  const p = await api("/api/admin/permissions", { token });
  if (p.ok) {
    $("perms").innerHTML = p.permissions.map((x) => `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <div style="min-width:0"><div>${esc(sayOf(x.tool))}</div><div class="sub">${esc(x.note || "")}</div></div>
        <select data-tool="${esc(x.tool)}" style="min-height:40px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink)">
          ${["auto", "approve", "deny"].map((m) => `<option value="${m}" ${m === x.mode ? "selected" : ""}>${MODE_LABEL[m]}</option>`).join("")}
        </select>
      </div>`).join("") || '<p class="note">権限の表がまだありません</p>';
    document.querySelectorAll("[data-tool]").forEach((sel) => sel.addEventListener("change", async () => {
      const r2 = await api("/api/admin/permissions", { method: "POST", token, body: { tool: sel.dataset.tool, mode: sel.value } });
      if (!r2.ok) fail("変えられませんでした（" + (r2.error || r2.status) + "）");
      loadAi();
    }));
  }
  const l = await api("/api/admin/ai-log", { token });
  if (l.ok) {
    $("ailog").innerHTML = l.items.slice(0, 50).map((x) => {
      const q = x.request || {};
      const what = x.channel === "mcp" ? `AI：${q.tool || ""}${q.approved_by ? "（承認して実行）" : ""}`
        : x.channel === "approval" ? `承認：${q.action === "requested" ? "頼まれた" : q.action === "approve" ? "承認した" : "却下した"}・${q.tool || ""}`
        : `権限：${q.tool || ""} を ${MODE_LABEL[q.from] || "なし"} → ${MODE_LABEL[q.to] || q.to}`;
      return `<li><div style="min-width:0"><div>${esc(what)}</div><div class="sub">${esc(q.by || q.approved_by || (x.channel === "mcp" ? "AI" : ""))}</div></div>
        <div class="sub" style="flex-shrink:0">${fmtTime(x.at)}${x.status >= 400 ? "・失敗" : ""}</div></li>`;
    }).join("") || '<li class="note">まだありません</li>';
  }
}

// ---------- 配信（B の便 5） ----------
const BC_LABEL = { draft: "下書き", queued: "送る列", sending: "送っている", done: "送り終えた", canceled: "停止中" };
let stepsCache = [];
function bfFilter() {
  const f = {};
  const src = [...document.querySelectorAll("#bf-src input:checked")].map((x) => x.value);
  if (src.length) f.source = src;
  const bought = $("bf-bought").value.split(",").map((x) => x.trim()).filter(Boolean);
  if (bought.length) f.purchased = bought;
  if ($("bf-member").value) f.member = $("bf-member").value === "true";
  const emails = $("bf-emails").value.split(",").map((x) => x.trim()).filter(Boolean);
  if (emails.length) f.emails = emails;
  const labels = splitList($("bf-labels").value), notLabels = splitList($("bf-nolabels").value);
  if (labels.length) f.labels = labels;
  if (notLabels.length) f.not_labels = notLabels;
  // 便 11a：人の項目で絞る（1 つ）
  const fk = $("bf-fkey").value, fop = $("bf-fop").value, fv = $("bf-fval").value.trim();
  if (fk && (fv || fop === "empty" || fop === "not_empty")) f.fields = [{ key: fk, op: fop, value: fv }];
  addOpenCond(f, $("bf-open").value);
  return f;
}
// 便 11b：「メールを開いたか」の選ぶ欄。値は "opened|broadcast:番号" の形
function addOpenCond(f, v) {
  const [k, ref] = String(v || "").split("|");
  if ((k === "opened" || k === "not_opened") && ref) f[k] = [ref];
}
const openValue = (f) => (f.opened && f.opened[0] ? "opened|" + f.opened[0] : f.not_opened && f.not_opened[0] ? "not_opened|" + f.not_opened[0] : "");
let mailNames = {};
function fillMailOpenOptions(r) {
  mailNames = {};
  for (const b of r.broadcasts || []) mailNames["broadcast:" + b.id] = b.subject || "（件名なし）";
  for (const s of (r.steps || []).filter(isMailStep)) mailNames["step:" + s.id] = s.subject || s.name;
  const opts = '<option value="">（使わない）</option>' + Object.entries(mailNames).map(([k, n]) =>
    `<option value="opened|${esc(k)}">開いた：${esc(n)}</option><option value="not_opened|${esc(k)}">開いていない：${esc(n)}</option>`).join("");
  document.querySelectorAll("select.mail-open").forEach((sel) => { const keep = sel.value; sel.innerHTML = opts; sel.value = keep; });
}
function fillActionOptions(r) {
  const keepS = $("sf-astep").value, keepF = $("sf-afield").value;
  $("sf-astep").innerHTML = '<option value="">（選ぶ）</option>' + (r.steps || []).filter((s) => s.trigger === "moved").map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  $("sf-afield").innerHTML = '<option value="">（選ぶ）</option>' + (fieldsCache || []).filter((f) => !f.archived_at).map((f) => `<option value="${esc(f.key)}">${esc(f.label)}</option>`).join("");
  $("sf-astep").value = keepS; $("sf-afield").value = keepF;
}
const splitList = (v) => String(v || "").split(/[,、]/).map((x) => x.trim()).filter(Boolean);
let triggerNames = {}, actionNames = {};
function showConnectorFields() {
  const tr = $("sf-trigger").value, ac = $("sf-action").value;
  document.querySelectorAll("[data-tr]").forEach((x) => x.classList.toggle("hidden", !x.dataset.tr.split(" ").includes(tr)));
  document.querySelectorAll("[data-ac]").forEach((x) => x.classList.toggle("hidden", !x.dataset.ac.split(" ").includes(ac)));
}
function connectorText(s) {
  const ta = s.trigger_args || {};
  const when = (triggerNames[s.trigger] || s.trigger) + (s.product_id ? "（" + s.product_id + "）" : "") + (ta.label ? "「" + ta.label + "」" : "") + (ta.url ? "（" + String(ta.url).slice(0, 30) + "）" : "") + (ta.form ? "「" + (formNames[ta.form] || ta.form) + "」" : "") + (ta.page ? "「" + (pageNames[ta.page] || ta.page) + "」" : "") + (ta.button ? "のボタン " + ta.button : "") + (ta.account ? "（LINE " + ta.account + "）" : "") + (s.delay_hours ? `から ${delayText(s.delay_hours)}` : "の直後");
  const who = filterText(s.selector || {});
  const aa = s.action_args || {};
  const target = s.action === "move_to" && aa.step_id ? (stepsCache.find((x) => x.id === aa.step_id) || {}).name || "番号 " + aa.step_id : "";
  const what = (actionNames[s.action] || s.action) + (s.action === "add_label" && aa.label ? "「" + aa.label + "」" : "")
    + (target ? "「" + target + "」" : "") + (s.action === "set_field" && aa.field ? "「" + (fieldNames[aa.field] || aa.field) + " ＝ " + (aa.value || "（空）") + "」" : "") + (s.action === "send_line" && aa.account ? "（" + aa.account + "）" : "");
  return { when, who, what };
}
function filterText(f) {
  const parts = [];
  if (f.source) parts.push("流入元 " + f.source.map((x) => SOURCE_LABEL[x] || x).join("・"));
  if (f.purchased) parts.push("買った " + f.purchased.join("・"));
  if ("member" in f) parts.push(f.member ? "会員だけ" : "会員でない人");
  if (f.emails) parts.push("メール指定 " + f.emails.length + " 件");
  if (f.labels) parts.push("ラベル " + f.labels.join("・"));
  if (f.not_labels) parts.push("ラベルなし " + f.not_labels.join("・"));
  for (const c of f.fields || []) parts.push("項目 " + (fieldNames[c.key] || c.key) + " " + (OP_LABEL[c.op] || c.op) + (["empty", "not_empty"].includes(c.op) ? "" : " " + c.value));
  for (const k of f.opened || []) parts.push("開いた「" + (mailNames[k] || k) + "」");
  for (const k of f.not_opened || []) parts.push("開いていない「" + (mailNames[k] || k) + "」");
  return parts.join("／") || "全員";
}
let deliverReady = false, deliverData = null, bfTabs = null, sfTabs = null;
async function loadDeliver() {
  await loadFieldOptions();
  if (!deliverReady) {
    deliverReady = true;
    $("bf-src").innerHTML = ["x", "note", "youtube", "direct", "other"].map((s) => `<label class="check" style="margin:0"><input type="checkbox" value="${s}"> <span>${esc(SOURCE_LABEL[s] || s)}</span></label>`).join("");
    bfTabs = wireTabs($("bf"), "body");
    sfTabs = wireTabs($("sf"), "tr");
    $("bf-count").addEventListener("click", async () => {
      const r = await api("/api/admin/audience", { method: "POST", token, body: { filter: bfFilter() } });
      $("bf-status").textContent = r.ok ? `配信対象 ${r.count} 人（配信停止中の人 ${r.unsubscribed}）${r.open_to_all ? "" : "・いまはテスト宛てにだけ届く"}` : "数えられませんでした（" + (r.error || r.status) + "）";
    });
    $("bf").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const r = await api("/api/admin/broadcasts", { method: "POST", token, body: { subject: $("bf-subject").value, body: $("bf-body").value, filter: bfFilter() } });
      if (!r.ok) { $("bf-status").textContent = "保存できませんでした（" + (r.error || r.status) + "）"; return; }
      await loadDeliver();
      const b = (deliverData.broadcasts || []).find((x) => x.id === (r.broadcast && r.broadcast.id)) || deliverData.broadcasts[0];
      if (b) openBroadcast(b, `下書きにしました（配信対象 ${r.audience.count} 人）。送るときは上の「送る」を押します`);
    });
    $("bc-new").addEventListener("click", () => {
      $("bf").reset(); $("bf-status").textContent = ""; bfTabs("body");
      $("bc-detail").innerHTML = ""; $("bf-wrap").classList.remove("hidden"); $("sf-wrap").classList.add("hidden");
      showPane("deliver", "detail", "新しい一斉配信", "メールの一覧へ");
    });
    $("dv-run").addEventListener("click", async () => {
      $("dv-run").disabled = true;
      const r = await api("/api/admin/deliver/run", { method: "POST", token });
      $("dv-run").disabled = false;
      $("dv-run-status").classList.remove("hidden");
      $("dv-run-status").textContent = r.ok ? `ステップ配信：配信済み ${r.steps.sent}・通知した ${r.steps.notified || 0}・ラベル ${r.steps.labeled || 0}・条件外 ${r.steps.skipped || 0}・送らなかった ${r.steps.blocked}・失敗 ${r.steps.failed}／一斉：送った ${r.broadcasts.sent}・送らなかった ${r.broadcasts.blocked}・失敗 ${r.broadcasts.failed}` : "動かせませんでした（" + (r.error || r.status) + "）";
      loadDeliver();
    });
    $("sf").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const tr = $("sf-trigger").value, ac = $("sf-action").value;
      const selector = {};
      const sl = splitList($("sf-labels").value), sn = splitList($("sf-nolabels").value);
      if (sl.length) selector.labels = sl;
      if (sn.length) selector.not_labels = sn;
      addOpenCond(selector, $("sf-open").value);
      const body = {
        name: $("sf-name").value, trigger: tr, product_id: tr === "purchase" ? ($("sf-product").value.trim() || null) : null,
        trigger_args: tr === "label_added" ? { label: $("sf-tlabel").value.trim() } : tr === "clicked" && $("sf-turl").value.trim() ? { url: $("sf-turl").value.trim() } : tr === "form_submitted" && $("sf-tform").value ? { form: $("sf-tform").value }
          : tr === "line_linked" && $("sf-taccount").value ? { account: $("sf-taccount").value }
          : tr === "page_viewed" || tr === "page_clicked" ? { ...($("sf-tpage").value ? { page: $("sf-tpage").value } : {}), ...(tr === "page_clicked" && $("sf-tbutton").value.trim() ? { button: $("sf-tbutton").value.trim() } : {}) } : {},
        delay_hours: Number($("sf-delay-d").value.replace(/[^0-9]/g, "") || 0) * 24 + Number($("sf-delay").value.replace(/[^0-9]/g, "") || 0), selector,
        action: ac, action_args: ac === "add_label" ? { label: $("sf-alabel").value.trim() }
          : ac === "move_to" ? { step_id: Number($("sf-astep").value) || null }
          : ac === "set_field" ? { field: $("sf-afield").value, value: $("sf-avalue").value.trim() }
          : ac === "send_line" ? { account: $("sf-aaccount").value } : {},
        subject: $("sf-subject").value, body: $("sf-body").value,
        active: $("sf-active").checked,
      };
      if ($("sf-id").value) body.id = Number($("sf-id").value);
      const r = await api("/api/admin/steps", { method: "POST", token, body });
      if (!r.ok) { $("sf-status").textContent = "保存できませんでした（" + (r.error || r.status) + "）"; return; }
      await loadDeliver();
      const s = stepsCache.find((x) => x.id === r.step.id);
      if (s) openConnector(s, true);
      $("sf-status").textContent = "保存しました";
    });
    $("sf-new").addEventListener("click", () => openConnector(null, false, "auto"));
    $("ms-new").addEventListener("click", () => openConnector(null, false, "mail"));
    $("sf-trigger").addEventListener("change", showConnectorFields);
    $("sf-action").addEventListener("change", showConnectorFields);
  }
  const r = await getList("/api/admin/deliver");
  if (!r.ok) { $("dv-warm").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  deliverData = r;
  fillMailOpenOptions(r);
  $("dv-warm").textContent = (r.warm ? `今日の上限 ${r.warm.cap} 通（送り始めて ${r.warm.day + 1} 日目・今日 ${r.warm.sent_today} 通）` : "送る上限は読めませんでした") + (r.open_to_all ? "" : "・いまはテスト宛てにだけ届く");
  await loadCampaigns();
  const bcRows = campRows("deliver", "broadcast", r.broadcasts, (b) => b.id, () => loadDeliver());
  // 便 20：メールを送るコネクタはステップ配信（メールの画面）、送らないものは自動の動き（ファネル構築の画面）
  const mailSteps = r.steps.filter(isMailStep), autoSteps = r.steps.filter((s) => !isMailStep(s));
  const msRows = campRows("mailsteps", "step", mailSteps, (s) => s.id, () => loadDeliver());
  const stRows = campRows("connect", "step", autoSteps, (s) => s.id, () => loadDeliver());
  table("broadcasts", [
    { key: "subject", label: "件名", html: (b) => `<div class="c-name">${esc(b.subject)}</div><div class="sub">${esc(filterText(b.filter || {}))}</div>` },
    { key: "status", label: "状態", html: (b) => pill(BC_LABEL[b.status] || b.status, b.status === "draft" || b.status === "canceled" ? "gray" : b.status === "done" ? "" : "warn") },
    { key: "sent", label: "送った", sortVal: (b) => b.sent || 0, html: (b) => `${b.sent}${b.target_count != null ? ` <span class="sub">／${b.target_count}</span>` : ""}` },
    { key: "opened_people", label: "開いた人", cls: "c-src", sortVal: (b) => b.opened_people || 0, html: (b) => String(b.opened_people || 0) },
    { key: "clicked_people", label: "押した人", cls: "c-src", sortVal: (b) => b.clicked_people || 0, html: (b) => String(b.clicked_people || 0) },
    campCol("broadcast", (b) => b.id),
    { key: "created_at", label: "作った日", cls: "c-reg", html: (b) => esc(dayOf(b.created_at)) },
  ], bcRows, (b) => openBroadcast(b), r.broadcasts.length ? "ここに当たるメールはありません" : "まだありません。「新規作成」から作ります");
  stepsCache = r.steps;
  fillActionOptions(r);
  if (r.triggers && !$("sf-trigger").options.length) {
    triggerNames = r.triggers; actionNames = r.actions || {};
    $("sf-trigger").innerHTML = Object.entries(triggerNames).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
    $("sf-action").innerHTML = Object.entries(actionNames).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
    showConnectorFields();
  }
  loadLabelNames();
  table("mail-steps", [
    { key: "subject", label: "件名", html: (s) => { const c = connectorText(s); return `<div class="c-name">${esc(s.subject || s.name)}</div><div class="sub">${esc(c.when)} → ${esc(c.who)}</div>`; } },
    { key: "active", label: "状態", sortVal: (s) => (s.active ? 1 : 0), html: (s) => s.active ? pill("配信中") : pill("停止中", "gray") },
    { key: "delay_hours", label: "配信タイミング", cls: "c-src", sortVal: (s) => s.delay_hours || 0, html: (s) => esc(s.delay_hours ? delayText(s.delay_hours) : "直後") },
    { key: "sent", label: "送った", sortVal: (s) => s.sent || 0, html: (s) => `${s.sent || 0} <span class="sub">開いた ${s.opened_people || 0}・押した ${s.clicks || 0}</span>` },
    campCol("step", (s) => s.id),
  ], msRows, (s) => openConnector(s), mailSteps.length ? "ここに当たるステップ配信はありません" : "まだありません。「新規作成」から作ります");
  table("steps", [
    { key: "name", label: "名前", html: (s) => { const c = connectorText(s); return `<div class="c-name">${esc(s.name)}</div><div class="sub">${esc(c.when)} → ${esc(c.who)} → ${esc(c.what)}</div>`; } },
    { key: "active", label: "状態", sortVal: (s) => (s.active ? 1 : 0), html: (s) => s.active ? pill("配信中") : pill("停止中", "gray") },
    campCol("step", (s) => s.id),
    { key: "result", label: "結果", nosort: true, cls: "c-reg", html: (s) => esc(stepResult(s)) },
  ], stRows, (s) => openConnector(s), autoSteps.length ? "該当するステップ配信はありません" : "まだありません。「新規作成」から作ります");
}
const isMailStep = (s) => !s.action || s.action === "send_email";
async function openStepById(id) {
  await loadDeliver();
  const s = stepsCache.find((x) => String(x.id) === String(id));
  if (s) openConnector(s);
}
const stepResult = (s) => (s.action === "notify_admin" ? `通知した ${s.notified || 0}` : s.action === "add_label" ? `付けた ${s.labeled || 0}`
  : s.action === "move_to" ? `移した ${s.moved || 0}` : s.action === "set_field" ? `書いた ${s.fields_set || 0}`
  : s.action === "send_line" ? `LINE 送った ${s.line_sent || 0}` + (s.line_failed ? `・失敗 ${s.line_failed}` : "")
  : `送った ${s.sent}・開いた ${s.opened_people || 0} 人・押した ${s.clicks} 回`) + (s.skipped ? `・条件外 ${s.skipped}` : "");

function openBroadcast(b, msg) {
  const r = deliverData || {};
  $("bf-wrap").classList.add("hidden"); $("sf-wrap").classList.add("hidden");
  showPane("deliver", "detail", b.subject, "メールの一覧へ");
  $("bc-detail").innerHTML = headHtml({
    title: b.subject,
    sub: `作った日 ${esc(dayOf(b.created_at))}`,
    pills: [pill(BC_LABEL[b.status] || b.status, b.status === "draft" || b.status === "canceled" ? "gray" : b.status === "done" ? "" : "warn"), r.open_to_all ? pill("誰にでも届く", "warn") : pill("いまはテスト宛てにだけ届く", "gray")],
    actions: `${b.status === "draft" ? `<button class="btn small" type="button" id="bc-queue">送る</button>` : ""}${["draft", "queued", "sending"].includes(b.status) ? `<button class="btn ghost small" type="button" id="bc-cancel">停止</button>` : ""}`,
    foot: campPicker("broadcast", b.id),
  }) + `${msg ? `<p class="msg ok" style="margin:12px 0 0">${esc(msg)}</p>` : ""}`
    + tabsHtml([["result", "結果"], ["body", "中身"], ["who", "配信対象"]], "result")
    + `<section class="card" data-pane="result"><dl class="kv">
        <dt>配信対象</dt><dd>${b.target_count ?? "送る列に入れたときに数える"}${b.target_count != null ? " 人" : ""}</dd>
        <dt>送った</dt><dd>${b.sent}・送らなかった ${b.blocked}・失敗 ${b.failed}</dd>
        <dt>開いた（目安）</dt><dd>${b.opened_people || 0} 人<span class="note">　iPhone のメールは受け取っただけで開いたことになる場合があります</span></dd>
        <dt>リンクを押した</dt><dd>${b.clicked_people} 人（${b.clicks} 回）</dd>
      </dl></section>
      <section class="card" data-pane="body"><div class="note" style="margin-bottom:6px">件名：${esc(b.subject)}</div><div class="pre">${esc(b.body || "")}</div></section>
      <section class="card" data-pane="who"><p style="margin:0">${esc(filterText(b.filter || {}))}</p><p class="note" style="margin:8px 0 0">${r.open_to_all ? "いまは条件に当たった人に本当に届きます" : "いまはテスト宛てにだけ届きます"}</p></section>`;
  wireTabs($("bc-detail"), "result");
  wireCampPicker($("bc-detail"), () => loadDeliver());
  if ($("bc-queue")) $("bc-queue").addEventListener("click", async () => {
    // 便 9：確認の文に、件名・宛先・いま誰に届くかを出す（「使い方」の送る前に見ることと同じ中身）
    if (!confirm(`この一斉配信を送る列に入れます。\n\n件名：${b.subject || ""}\n配信対象：${filterText(b.filter || {})}\n${r.open_to_all ? "いまは誰にでも届きます" : "いまはテスト宛てにだけ届きます"}\n\n毎時の定時の処理で、今日の上限の中から送ります。`)) return;
    const q = await api(`/api/admin/broadcasts/${b.id}/queue`, { method: "POST", token });
    if (!q.ok) return fail("送る列に入れられませんでした（" + (q.error || q.status) + "）");
    await loadDeliver();
    const nb = deliverData.broadcasts.find((x) => x.id === b.id); if (nb) openBroadcast(nb, "送る列に入れました。毎時の定時の処理で送ります");
  });
  if ($("bc-cancel")) $("bc-cancel").addEventListener("click", async () => {
    const q = await api(`/api/admin/broadcasts/${b.id}/cancel`, { method: "POST", token });
    if (!q.ok) return fail("停止できませんでした（" + (q.error || q.status) + "）");
    await loadDeliver();
    const nb = deliverData.broadcasts.find((x) => x.id === b.id); if (nb) openBroadcast(nb, "停止しました");
  });
}

// 便 20：同じ欄（#sf-wrap）を、メールを送るものはメールの画面、送らないものはファネル構築の画面の詳細へ移して出す
function openConnector(s, keepStatus, kind) {
  const mail = s ? isMailStep(s) : kind === "mail";
  const home = mail ? "deliver" : "blueprint";
  const cur = document.querySelector('.side [data-view][aria-selected="true"]');
  if (!cur || cur.dataset.view !== home) openView(home);
  selectVtab(home, mail ? "step" : "auto");
  $(home + "-detail").appendChild($("sf-wrap"));
  $("sf-wrap").classList.remove("hidden");
  if (mail) { $("bc-detail").innerHTML = ""; $("bf-wrap").classList.add("hidden"); }
  const what = mail ? "ステップ配信" : "ステップ配信";
  showPane(home, "detail", s ? (mail ? s.subject || s.name : s.name) : "新しい" + what, what + "の一覧へ");
  if (!s) {
    $("sf").reset(); $("sf-id").value = "";
    const ac = mail ? "send_email" : ([...$("sf-action").options].find((o) => o.value !== "send_email") || {}).value;
    if (ac) $("sf-action").value = ac;
    $("sf-head").innerHTML = headHtml({ title: "新しい" + what, sub: mail ? "① 何をした人に → ② 誰に → ③ トリガーから何日・何時間後にこのメールを送る、の順に決めて保存します。「配信開始」に印を付けると、その時刻より後のトリガーから配信されます" : "① 〜したら → ② 誰に → ③ 〜する の順に決めて保存します。「配信開始」に印を付けると、その時刻より後のトリガーから配信されます" });
  } else {
    const ta = s.trigger_args || {}, sel = s.selector || {}, c = connectorText(s);
    $("sf-id").value = s.id; $("sf-name").value = s.name; $("sf-trigger").value = s.trigger; $("sf-product").value = s.product_id || "";
    $("sf-tlabel").value = ta.label || ""; $("sf-turl").value = ta.url || ""; $("sf-tform").value = ta.form || ""; $("sf-tpage").value = ta.page || ""; $("sf-tbutton").value = ta.button || ""; $("sf-taccount").value = ta.account || "";
    $("sf-labels").value = (sel.labels || []).join(","); $("sf-nolabels").value = (sel.not_labels || []).join(",");
    $("sf-action").value = s.action || "send_email"; $("sf-alabel").value = (s.action_args || {}).label || "";
    $("sf-astep").value = (s.action_args || {}).step_id || ""; $("sf-afield").value = (s.action_args || {}).field || ""; $("sf-avalue").value = (s.action_args || {}).value || ""; $("sf-aaccount").value = (s.action_args || {}).account || "shianin";
    $("sf-open").value = openValue(sel);
    $("sf-delay-d").value = Math.floor((s.delay_hours || 0) / 24); $("sf-delay").value = (s.delay_hours || 0) % 24; $("sf-subject").value = s.subject; $("sf-body").value = s.body; $("sf-active").checked = s.active;
    $("sf-head").innerHTML = headHtml({ title: s.name, sub: `${esc(c.when)} → ${esc(c.who)} → ${esc(c.what)}`, pills: [s.active ? pill("配信中") : pill("停止中", "gray"), pill(stepResult(s), "gray")], foot: campPicker("step", s.id) });
    wireCampPicker($("sf-head"), () => loadDeliver());
  }
  if (!keepStatus) $("sf-status").textContent = "";
  sfTabs("tr");
  showConnectorFields();
}

// ---------- フォームと人の項目（便 11a） ----------
const OP_LABEL = { eq: "＝", contains: "を含む", gte: "以上", lte: "以下", empty: "答えがない", not_empty: "答えがある" };
const TYPE_LABEL = { text: "1 行の文字", textarea: "長い文", number: "数", date: "日付", select: "選ぶ" };
let fieldNames = {}, formNames = {}, fieldsCache = [], formsCache = [], fieldsAt = 0, pageNames = {};
async function loadFieldOptions(force) {
  if (!force && Date.now() - fieldsAt < 30e3) return;
  fieldsAt = Date.now();
  const [fr, fo, pg] = await Promise.all([getList("/api/admin/fields"), getList("/api/admin/forms"), getList("/api/admin/pages")]);
  // 便 12a：コネクタのきっかけ「ページを見た／ボタンを押した」で選ぶページ
  if (pg.ok) {
    pageNames = Object.fromEntries(pg.pages.map((x) => [x.slug, x.title]));
    const keep = $("sf-tpage").value;
    $("sf-tpage").innerHTML = '<option value="">どれでも</option>' + pg.pages.map((x) => `<option value="${esc(x.slug)}">${esc(x.title)}</option>`).join("");
    $("sf-tpage").value = keep;
  }
  if (fr.ok) {
    fieldsCache = fr.fields; fieldNames = Object.fromEntries(fr.fields.map((f) => [f.key, f.label]));
    const keep = $("bf-fkey").value;
    $("bf-fkey").innerHTML = '<option value="">（使わない）</option>' + fr.fields.map((f) => `<option value="${esc(f.key)}">${esc(f.label)}</option>`).join("");
    $("bf-fkey").value = keep;
  }
  if (fo.ok) {
    formsCache = fo.forms; formNames = Object.fromEntries(fo.forms.map((f) => [f.slug, f.title]));
    const keep = $("sf-tform").value;
    $("sf-tform").innerHTML = '<option value="">どれでも</option>' + fo.forms.map((f) => `<option value="${esc(f.slug)}">${esc(f.title)}</option>`).join("");
    $("sf-tform").value = keep;
  }
}

async function loadPersonValues(id) {
  const r = await api(`/api/admin/people/${id}/values`, { token });
  if (current !== id || !$("pv-box")) return;
  if (!r.ok) { $("pv-box").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  if (!r.values.length && !r.answers.length) { $("pv-box").textContent = "フォームの答えはまだありません。答えると、ここに項目と回答の履歴が並びます。"; return; }
  $("pv-box").classList.remove("note");
  $("pv-box").innerHTML = `
    <div class="note" style="margin:0 0 8px">項目（フォームの答えの新しい方）</div>
    <dl class="kv" style="margin:0 0 12px">${r.values.map((v) => `<dt>${esc(v.label)}</dt><dd class="pre">${esc(v.value)}</dd>`).join("") || "<dd class=\"note\">（無し）</dd>"}</dl>
    <details class="setup"><summary>回答の履歴 ${r.answers.length} 件</summary>
      ${r.answers.map((a) => `<div class="card" style="margin-top:8px"><div class="reply-h">${esc(a.form.title)}・${fmtTime(a.submitted_at)}</div><dl>${a.items.map((i) => `<dt>${esc(i.label)}</dt><dd class="pre">${esc(i.value) || '<span class="note">（空）</span>'}</dd>`).join("")}</dl></div>`).join("")}
    </details>`;
}

let formsReady = false, currentForm = null, fieldsAll = [];
async function loadForms() {
  if (!formsReady) {
    formsReady = true;
    $("fm-new").addEventListener("click", () => formEditor(null));
    $("fd-new").addEventListener("click", () => fieldEditor(null));
  }
  const [fr, fo] = await Promise.all([getList("/api/admin/fields?all=1"), getList("/api/admin/forms")]);
  if (!fr.ok || !fo.ok) { $("fm-count").textContent = "読めませんでした（" + ((fr.ok ? fo : fr).error || "") + "）"; return; }
  fieldsAt = 0;
  fieldsAll = fr.fields;
  fieldsCache = fr.fields.filter((f) => !f.archived_at);
  fieldNames = Object.fromEntries(fr.fields.map((f) => [f.key, f.label]));
  formsCache = fo.forms;
  $("fm-count").textContent = `${fo.count} 件・公開中 ${fo.forms.filter((f) => f.active).length}`;
  await loadCampaigns();
  const fmRows = campRows("forms", "form", fo.forms, (f) => f.id, () => loadForms());
  table("forms-table", [
    { key: "title", label: "題名", html: (f) => `<div class="c-name">${esc(f.title)}</div><div class="sub">/form?f=${esc(f.slug)}</div>` },
    { key: "active", label: "状態", sortVal: (f) => (f.active ? 1 : 0), html: (f) => f.active ? pill("公開中") : pill("停止中", "gray") },
    { key: "answers", label: "回答", html: (f) => String(f.answers) },
    campCol("form", (f) => f.id),
    { key: "last_answer_at", label: "最後の回答", cls: "c-reg", html: (f) => esc(f.last_answer_at ? ago(f.last_answer_at) : "—") },
  ], fmRows, (f) => formEditor(f), fo.forms.length ? "ここに当たるフォームはありません" : "まだありません。「新規作成」から作ります");
  table("fields-table", [
    { key: "label", label: "項目の名前", html: (f) => `<div class="c-name">${esc(f.label)}</div>${f.type === "select" ? `<div class="sub">${esc((f.options || []).join("・"))}</div>` : ""}` },
    { key: "type", label: "型", html: (f) => esc(TYPE_LABEL[f.type] || f.type) },
    { key: "archived_at", label: "状態", sortVal: (f) => (f.archived_at ? 1 : 0), html: (f) => f.archived_at ? pill("しまった", "gray") : pill("使っている") },
  ], fr.fields, (f) => fieldEditor(f), "まだありません。「新規作成」から追加します");
}

// 人の項目の詳細（足す・名前や選択肢を直す・しまう）。中の名前は自動で付ける（画面に英字を出さないため）
function fieldEditor(f, msg) {
  showPane("forms", "detail", f ? f.label : "新しい項目", "人の項目の一覧へ");
  $("form-detail").innerHTML = headHtml({
    title: f ? f.label : "新しい項目",
    sub: f ? esc(TYPE_LABEL[f.type] || f.type) : "フォームで聞く欄を足します。型（文字・数・日付・選ぶ）はあとから変えられません",
    pills: f ? [f.archived_at ? pill("しまった", "gray") : pill("使っている")] : [],
    actions: f ? `<button class="btn ghost small" type="button" id="fd-arch">${f.archived_at ? "戻す" : "しまう"}</button>` : "",
  }) + `${msg ? `<p class="msg ok" style="margin:12px 0 0">${esc(msg)}</p>` : ""}
    <section class="card" style="margin-top:16px"><form id="fd" class="stack">
      <div><label for="fd-label">項目の名前</label><input id="fd-label" type="text" maxlength="40" placeholder="例 X アカウント名" value="${esc(f ? f.label : "")}"></div>
      <div><label for="fd-type">型</label><select id="fd-type" class="inline" ${f ? "disabled" : ""}>${Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}" ${f && f.type === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div id="fd-opts-wrap" class="${f && f.type === "select" ? "" : "hidden"}"><label for="fd-opts">選択肢（カンマ区切り）</label><input id="fd-opts" type="text" placeholder="例 はい,いいえ" value="${esc(f ? (f.options || []).join(",") : "")}"></div>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="submit">${f ? "保存" : "追加"}</button><span class="note" id="fd-status"></span></div>
    </form></section>`;
  $("fd-type").addEventListener("change", () => $("fd-opts-wrap").classList.toggle("hidden", $("fd-type").value !== "select"));
  $("fd").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const type = f ? f.type : $("fd-type").value;
    const body = { key: f ? f.key : "f_" + Date.now().toString(36), label: $("fd-label").value.trim() };
    if (!f) body.type = type;
    if (type === "select") body.options = $("fd-opts").value;
    const r = await api("/api/admin/fields", { method: "POST", token, body });
    const why = { bad_label: "項目の名前を入れてください（40 字まで）", need_options: "選択肢を入れてください", bad_options: "選択肢は 30 個・各 60 字まで" };
    if (!r.ok) { $("fd-status").textContent = why[r.error] || "保存できませんでした（" + (r.error || r.status) + "）"; return; }
    await loadForms();
    fieldEditor(r.field, r.created ? "追加しました。フォームの詳細の「聞く項目」に出ます" : "保存しました");
  });
  if ($("fd-arch")) $("fd-arch").addEventListener("click", async () => {
    const r = await api("/api/admin/fields", { method: "POST", token, body: { key: f.key, archived: !f.archived_at } });
    if (!r.ok) return fail("変えられませんでした（" + (r.error || r.status) + "）");
    await loadForms();
    fieldEditor(r.field, r.field.archived_at ? "しまいました。フォームには出ません（これまでの答えは残ります）" : "戻しました");
  });
}

function formEditor(f, msg) {
  currentForm = f ? f.id : null;
  showPane("forms", "detail", f ? f.title : "新しいフォーム", "フォームの一覧へ");
  const items = new Map(((f && f.items) || []).map((it) => [it.key, it]));
  const url = f ? location.origin + "/form?f=" + f.slug : "";
  $("form-detail").innerHTML = headHtml({
    title: f ? f.title : "新しいフォーム",
    sub: f ? `/form?f=${esc(f.slug)}` : "題名と聞く項目を決めて保存します。「公開する」に印を付けると住所が開きます",
    pills: f ? [f.active ? pill("公開中") : pill("停止中", "gray"), pill(`回答 ${f.answers}`, "gray")] : [],
    actions: f && f.active ? `<a class="btn ghost small" href="${esc(url)}" target="_blank" rel="noopener">公開のページを開く</a><button class="btn ghost small" type="button" id="fe-copy">住所をコピー</button>` : "",
    foot: f ? campPicker("form", f.id) : "",
  }) + `${msg ? `<p class="msg ok" style="margin:12px 0 0">${esc(msg)}</p>` : ""}`
    + (f ? tabsHtml([["edit", "中身"], ["answers", `回答 ${f.answers}`]], "edit") : `<div style="height:16px"></div>`)
    + `<section class="card" data-pane="edit"><form id="fe" class="stack">
      <div><label for="fe-title">題名</label><input id="fe-title" type="text" maxlength="80" value="${esc(f ? f.title : "")}"></div>
      <div><label for="fe-slug">住所の名前（英小文字・数字・ハイフン。/form?f= のあと）</label><input id="fe-slug" type="text" maxlength="41" autocapitalize="off" autocomplete="off" placeholder="例 monthly" value="${esc(f ? f.slug : "")}"></div>
      <div><label for="fe-intro">最初の説明</label><textarea id="fe-intro" rows="3">${esc(f ? f.intro : "")}</textarea></div>
      <div><label for="fe-thanks">送ったあとに出す文</label><textarea id="fe-thanks" rows="2" placeholder="空なら「受け取りました。ありがとうございます。」">${esc(f ? f.thanks : "")}</textarea></div>
      <div class="note">聞く項目（上から並ぶ）</div>
      <div class="fm-items">${fieldsCache.map((x) => `<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <label class="check"><input type="checkbox" data-item="${esc(x.key)}" ${items.has(x.key) ? "checked" : ""}> <span>${esc(x.label)} <span class="note">${esc(TYPE_LABEL[x.type] || x.type)}</span></span></label>
        <label class="check"><input type="checkbox" data-req="${esc(x.key)}" ${items.get(x.key) && items.get(x.key).required ? "checked" : ""}> <span class="note">必須</span></label></div>`).join("") || '<p class="note">人の項目がまだありません。一覧の「人の項目」のタブで先に足します</p>'}</div>
      <label class="check"><input type="checkbox" id="fe-askname" ${!f || f.ask_name ? "checked" : ""}> <span>お名前も聞く</span></label>
      <label class="check"><input type="checkbox" id="fe-active" ${f && f.active ? "checked" : ""}> <span>公開する（チェックを外すと URL を開いても「公開されていません」と出る）</span></label>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="submit">保存</button><span class="note" id="fe-status"></span></div>
    </form></section>`
    + (f ? `<section class="card" data-pane="answers"><div id="fe-answers" class="note">読んでいます…</div></section>` : "");
  if (f) wireTabs($("form-detail"), "edit");
  wireCampPicker($("form-detail"), () => loadForms());
  if ($("fe-copy")) $("fe-copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); $("fe-copy").textContent = "コピーしました"; } catch { $("fe-copy").textContent = "コピーできませんでした"; } });
  $("fe").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const order = fieldsCache.map((x) => x.key);
    const picked = [...document.querySelectorAll("[data-item]:checked")].map((x) => x.dataset.item);
    const body = {
      title: $("fe-title").value.trim(), slug: $("fe-slug").value.trim().toLowerCase(), intro: $("fe-intro").value, thanks: $("fe-thanks").value,
      items: order.filter((k) => picked.includes(k)).map((k) => ({ key: k, required: !!document.querySelector(`[data-req="${k}"]:checked`) })),
      ask_name: $("fe-askname").checked, active: $("fe-active").checked,
    };
    if (f) body.id = f.id;
    const r = await api("/api/admin/forms", { method: "POST", token, body });
    const why = { bad_title: "題名を入れてください", bad_slug: "住所の名前は英小文字・数字・ハイフンの 2〜41 字", slug_taken: "その住所の名前はほかのフォームで使っています", need_items: "聞く項目を 1 つ以上選んでください" };
    if (!r.ok) { $("fe-status").textContent = why[r.error] || "保存できませんでした（" + (r.error || r.status) + "）"; return; }
    await loadForms();
    const nf = formsCache.find((x) => x.id === r.form.id);
    if (nf) formEditor(nf, body.active ? "保存しました（公開中）" : "保存しました（まだ公開していません）");
  });
  if (f) loadFormAnswers(f.id);
}

async function loadFormAnswers(id) {
  const r = await api(`/api/admin/forms/${id}/answers`, { token });
  if (currentForm !== id || !$("fe-answers")) return;
  if (!r.ok) { $("fe-answers").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  $("fe-answers").innerHTML = r.answers.map((a) => `<div class="card" style="margin-top:8px">
    <div class="reply-h"><a href="#" data-pp="${esc(a.person.id)}">${esc(a.person.name || a.person.email || "（名前なし）")}</a>・${fmtTime(a.submitted_at)}</div>
    <dl>${a.items.map((i) => `<dt>${esc(i.label)}</dt><dd class="pre">${esc(i.value) || '<span class="note">（空）</span>'}</dd>`).join("")}</dl></div>`).join("") || "まだありません";
  document.querySelectorAll("[data-pp]").forEach((x) => x.addEventListener("click", (ev) => { ev.preventDefault(); openView("people"); detail(x.dataset.pp); }));
}

// ---------- 便 12a：ページ。中身は Claude が書く。ここでは依頼文を出す・見る・公開する・数を見る ----------
const PAGE_PURPOSE = { signup: "無料登録", seminar: "セミナーの申込", sale: "販売", news: "お知らせ", thanks: "サンクス（申込のあとに出す）" };
const PAGE_STATE = { draft: ["下書き", "gray"], published: ["公開中", ""], stopped: ["停止中", "gray"] };
const ROUTE_NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}_\-ー・]{0,39}$/u;
const pageState = (p) => { const [t, k] = PAGE_STATE[p.status] || [p.status, "gray"]; return pill(t, k); };
const madeBy = (by) => (by === "mcp" ? "Claude" : String(by || "").includes("@") ? "Naoki" : by || "—");
let pagesReady = false, pagesCache = [], pagesOrigin = "", currentPage = null;
// 依頼文の箱（コピーのボタンつき）
function promptBox(prompt, id) {
  return `<section class="card stack" style="margin-top:16px">
    <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap"><b>依頼文</b><button class="btn small" type="button" id="${id}-copy">コピー</button></div>
    <textarea id="${id}" rows="12" readonly style="font-size:13px">${esc(prompt)}</textarea>
    <p class="note" style="margin:0">Claude のチャット（claude.ai）に貼ります。下書きが届くと、このページの「版」に出ます</p></section>`;
}
function wirePromptBox(id) {
  const b = $(id + "-copy");
  if (!b) return;
  b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($(id).value); b.textContent = "コピーしました"; }
    catch { $(id).select(); b.textContent = "選びました（⌘C でコピー）"; }
  });
}
async function loadPages() {
  if (!pagesReady) {
    pagesReady = true;
    $("pg-new").addEventListener("click", () => newPageRequest());
    $("rt-make").addEventListener("submit", (ev) => { ev.preventDefault(); makeRouteUrl("rt"); });
    $("rt-copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("rt-url").textContent); $("rt-copy").textContent = "コピーしました"; } catch { $("rt-copy").textContent = "コピーできませんでした"; } });
  }
  const r = await getList("/api/admin/pages");
  if (!r.ok) { $("pg-count").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  pagesCache = r.pages; pagesOrigin = r.pages_origin || "";
  $("pg-count").textContent = `${r.count} 枚・公開中 ${r.pages.filter((p) => p.status === "published").length}` + (r.open_new_requests ? `・下書き待ちの新しい依頼 ${r.open_new_requests}` : "");
  await loadCampaigns();
  const rows = campRows("pages", "page", r.pages, (p) => p.id, () => loadPages());
  table("pages-table", [
    { key: "title", label: "ページ", html: (p) => `<div class="c-name">${esc(p.title)}</div><div class="sub">${esc(p.purpose_label)}・/${esc(p.slug)}</div>` },
    { key: "status", label: "状態", html: (p) => pageState(p) + (p.open_requests ? " " + pill(`依頼 ${p.open_requests}`, "gray") : "") + (p.closes_label ? `<div class="sub">${p.closed_now ? "期限切れ" : "期限"} ${esc(String(p.closes_label).replace("（日本時間）", ""))}${p.closed_to ? " → /" + esc(p.closed_to) : ""}</div>` : "") },
    { key: "week_viewers", label: "先週見た人", html: (p) => String(p.week_viewers) },
    { key: "latest_version", label: "版", html: (p) => `最新 ${p.latest_version}${p.published_version ? `<div class="sub">公開 ${p.published_version}</div>` : ""}` },
    campCol("page", (p) => p.id),
  ], rows, (p) => openPage(p.id), r.pages.length ? "ここに当たるページはありません" : "まだありません。「新規作成」から依頼文を出します");
  $("rt-page").innerHTML = r.pages.map((p) => `<option value="${esc(p.slug)}">${esc(p.title)}</option>`).join("") || '<option value="">（ページがまだありません）</option>';
  loadRoutes();
}
// 経路の住所を作る（prefix は一覧の rt か詳細の pd）
function makeRouteUrl(prefix, slugFixed) {
  const slug = slugFixed || $(prefix + "-page").value, name = $(prefix + "-name").value.trim();
  $(prefix + "-msg").textContent = "";
  if (!slug) { $(prefix + "-msg").textContent = "先にページを作ります"; return; }
  if (!ROUTE_NAME_RE.test(name)) { $(prefix + "-msg").textContent = "経路の名前は 1〜40 字（空白・記号は使えません。例 x-固定ポスト）"; return; }
  $(prefix + "-url").textContent = `${pagesOrigin}/${slug}?r=${encodeURIComponent(name)}`;
  $(prefix + "-out").classList.remove("hidden");
  $(prefix + "-copy").textContent = "コピー";
}
async function loadRoutes() {
  const r = await api("/api/admin/pages/routes?days=30", { token });
  if (!r.ok) { $("rt-count").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  $("rt-count").textContent = `直近 30 日・経路 ${r.count} 本`;
  table("routes-table", [
    { key: "route", label: "経路", html: (x) => `<div class="c-name">${esc(x.route)}</div>` },
    { key: "viewers", label: "見た人", html: (x) => String(x.viewers) },
    { key: "registered", label: "登録", html: (x) => String(x.registered) },
    { key: "bought", label: "買った", html: (x) => String(x.bought) },
  ], r.routes, null, "まだありません。上でページと経路の名前を選んで住所を作り、X などに貼ります");
}
// 新しく作る：依頼の欄を埋めて依頼文を出す
function newPageRequest() {
  showPane("pages", "detail", "新しいページ", "ページの一覧へ");
  $("page-detail").innerHTML = headHtml({ title: "新しいページ", sub: "目的と材料を書いて「依頼文を出す」を押します。出た依頼文を Claude に貼ると、下書きがこの一覧に届きます" })
    + `<section class="card" style="margin-top:16px"><form id="pr" class="stack">
      <div><label for="pr-purpose">目的</label><select id="pr-purpose" class="inline">${Object.entries(PAGE_PURPOSE).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>
      <div><label for="pr-title">ページの名前（お客さんに見える名前）</label><input id="pr-title" type="text" maxlength="80" placeholder="例 図解セミナー 11 月の申込"></div>
      <div><label for="pr-camp">シナリオ</label><select id="pr-camp" class="inline"><option value="">（あとで決める）</option>${liveCamps().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>
      <div><label for="pr-ref">参考にする構成（ページの住所や、どのページの作りを真似るか）</label><textarea id="pr-ref" rows="2" placeholder="例 UTAGE の「シアラボ4~2ヶ月LPファネル」のページ"></textarea></div>
      <div><label for="pr-mat">材料（Google ドライブのファイル名・フォルダ名・中身のメモ）</label><textarea id="pr-mat" rows="3" placeholder="例 ドライブの「図解セミナー 構成メモ」と「受講者の声 2026」"></textarea></div>
      <div><label for="pr-com">ほかに伝えたいこと</label><textarea id="pr-com" rows="3" placeholder="例 申込の枠は図解セミナーのフォームを使う。ボタンを押したら通知してほしい"></textarea></div>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="submit">依頼文を出す</button><span class="note" id="pr-status"></span></div>
    </form></section><div id="pr-out"></div>`;
  $("pr").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const body = { purpose: $("pr-purpose").value, title: $("pr-title").value.trim(), campaign_id: $("pr-camp").value || null, reference: $("pr-ref").value, materials: $("pr-mat").value, comment: $("pr-com").value };
    const r = await api("/api/admin/pages/requests", { method: "POST", token, body });
    const why = { bad_title: "ページの名前を入れてください（80 字まで）", too_long: "長すぎる欄があります（2,000 字まで）" };
    if (!r.ok) { $("pr-status").textContent = why[r.error] || "出せませんでした（" + (r.error || r.status) + "）"; return; }
    $("pr-status").textContent = `依頼番号 ${r.request.id} で残しました`;
    $("pr-out").innerHTML = promptBox(r.prompt, "pr-prompt");
    wirePromptBox("pr-prompt");
    loadPages();
  });
}
async function openPage(id, opts = {}) {
  currentPage = id;
  showPane("pages", "detail", "読んでいます…", "ページの一覧へ");
  $("page-detail").innerHTML = '<p class="note">読んでいます…</p>';
  if (!pagesOrigin) { const l = await getList("/api/admin/pages"); if (l.ok) { pagesOrigin = l.pages_origin || ""; pagesCache = l.pages; } }
  // Claude が下書きを置いたときに依頼のシナリオへ入れるので、入り先は毎回読み直す
  await loadCampaigns(true);
  const r = await api("/api/admin/pages/" + id, { token });
  if (currentPage !== id) return;
  if (!r.ok || !r.found) { $("page-detail").innerHTML = `<p class="note">読めませんでした（${esc(r.error || "見つかりません")}）</p>`; return; }
  renderPage(r, opts);
}
function renderPage(r, { tab = "view", version: wantV, msg } = {}) {
  const p = r.page, vers = r.versions || [];
  let curV = wantV || p.latest_version || null;
  showPane("pages", "detail", p.title, "ページの一覧へ");
  const live = p.status === "published";
  $("page-detail").innerHTML = headHtml({
    title: p.title,
    sub: `${esc(p.purpose_label)}・<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url.replace(/^https:[/][/]/, ""))}</a>`,
    pills: [pageState(p), p.latest_version ? pill(`最新 版 ${p.latest_version}`, "gray") : pill("下書きはまだ", "gray"), live ? pill(`公開中 版 ${p.published_version}`) : ""],
    actions: (curV ? `<button class="btn small" type="button" id="pd-pub">版 ${curV} を公開する</button>` : "")
      + (live ? `<a class="btn ghost small" href="${esc(p.url)}" target="_blank" rel="noopener">公開のページを開く</a><button class="btn ghost small" type="button" id="pd-stop">公開を停止</button>` : ""),
    foot: campPicker("page", p.id),
  }) + (msg ? `<p class="msg ok" style="margin:12px 0 0">${esc(msg)}</p>` : "")
    + tabsHtml([["view", "見た目"], ["versions", `版 ${vers.length}`], ["requests", "依頼とコメント"], ["numbers", "数と経路"]], tab)
    + `<section class="card stack" data-pane="view">${curV ? `
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <select id="pd-ver" class="inline">${vers.map((v) => `<option value="${v.version}" ${v.version === curV ? "selected" : ""}>版 ${v.version}${v.version === p.published_version && live ? "（公開中）" : ""}・${esc(fmtTime(v.created_at))}</option>`).join("")}</select>
          <div class="tabs" role="tablist" style="margin:0"><button type="button" data-w="100%" aria-selected="true">パソコン</button><button type="button" data-w="390px" aria-selected="false">スマホ</button></div>
          <div class="tabs" role="group" aria-label="だれの見え方" style="margin:0"><button type="button" data-as="member" aria-pressed="true">登録した人の見え方</button><button type="button" data-as="guest" aria-pressed="false">登録前の見え方</button></div>
          <a class="btn ghost small" id="pd-open" href="#" target="_blank" rel="noopener">別の窓で見る</a>
        </div>
        <p class="note" id="pd-vnote" style="margin:0"></p>
        <div style="border:1px solid var(--line, #ddd);border-radius:8px;overflow:hidden;background:#fff"><iframe id="pd-frame" title="ページの見た目" style="display:block;width:100%;height:70vh;border:0;margin:0 auto" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe></div>
        <p class="note" style="margin:0">見本では申込の枠から送れず、見た数にも入りません</p>`
      : `<p class="note">まだ下書きが届いていません。「依頼とコメント」の依頼文を Claude に貼ると、ここに出ます</p>`}</section>
      <section class="card" data-pane="versions"><div id="pd-versions" class="table-wrap"></div></section>
      <section class="card stack" data-pane="requests">
        <div><label for="pd-com">編集してほしいところ</label><textarea id="pd-com" rows="4" placeholder="例 1 つ目のボタンの文を「無料で申し込む」に。実績の段を上へ"></textarea></div>
        <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="button" id="pd-fix" ${curV ? "" : "disabled"}>直しの依頼文を出す</button><span class="note" id="pd-fix-status"></span></div>
        <div id="pd-prompt-out"></div>
        <div id="pd-requests" class="table-wrap"></div>
      </section>
      <section class="card stack" data-pane="numbers">
        <div class="stats" style="display:flex;gap:12px;flex-wrap:wrap">
          <div class="stat"><b>${r.stats.viewers}</b>先週見た人</div><div class="stat"><b>${r.stats.views}</b>見た回数</div><div class="stat"><b>${r.stats.form_people}</b>このページから答えた人</div>
        </div>
        <div><b>ボタン</b><div id="pd-clicks" class="table-wrap"></div></div>
        <div><b>経路（先週の見た人）</b><div id="pd-routes" class="table-wrap"></div></div>
        <form id="pd-rt" class="stack" style="margin:0">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><div style="flex:1 1 200px"><label for="pd-name">経路の名前</label><input id="pd-name" type="text" maxlength="40" placeholder="例 x-固定ポスト"></div><button class="btn small" type="submit">このページの住所を作る</button></div>
          <div id="pd-out" class="hidden" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><code id="pd-url" style="word-break:break-all"></code><button class="btn ghost small" type="button" id="pd-copy">コピー</button></div>
          <p class="note" id="pd-msg" style="margin:0"></p>
        </form>
      </section>`;
  const root = $("page-detail");
  const showTab = wireTabs(root, tab);
  wireCampPicker(root, () => loadPages());
  // 見た目：版を選ぶと見本の住所を差し替える
  let asGuest = false;
  const setV = (v) => {
    curV = Number(v);
    const src = (r.previews || {})[curV];
    // 公式サイトの作り直し 便 6：登録前の人の見え方（会員限定の所を閉じ、登録の枠を出す）に切り替えられる
    const shown = src ? src + (asGuest ? (src.includes("?") ? "&" : "?") + "as=guest" : "") : "";
    if ($("pd-frame")) { $("pd-frame").src = shown || "about:blank"; $("pd-open").href = shown || "#"; }
    const meta = vers.find((x) => x.version === curV) || {};
    if ($("pd-vnote")) $("pd-vnote").textContent = [meta.note, meta.made_by ? `作った：${madeBy(meta.made_by)}` : "", meta.request_id ? `依頼 ${meta.request_id}` : "",
      meta.parts && (meta.parts.forms || []).length ? `申込の枠 ${(meta.parts.forms || []).join("・")}` : "", meta.parts && (meta.parts.buttons || []).length ? `ボタン ${(meta.parts.buttons || []).join("・")}` : ""].filter(Boolean).join("　");
    if ($("pd-pub")) $("pd-pub").textContent = live && curV === p.published_version ? `版 ${curV} を公開中` : `版 ${curV} を公開する`;
    if ($("pd-pub")) $("pd-pub").disabled = live && curV === p.published_version;
    if ($("pd-fix")) $("pd-fix").textContent = `版 ${curV} の直しの依頼文を出す`;
  };
  if (curV && $("pd-ver")) {
    $("pd-ver").addEventListener("change", (ev) => setV(ev.target.value));
    root.querySelectorAll("[data-w]").forEach((b) => b.addEventListener("click", () => {
      root.querySelectorAll("[data-w]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      $("pd-frame").style.width = b.dataset.w;
    }));
    root.querySelectorAll("[data-as]").forEach((b) => b.addEventListener("click", () => {
      asGuest = b.dataset.as === "guest";
      root.querySelectorAll("[data-as]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      setV(curV);
    }));
    setV(curV);
  }
  table("pd-versions", [
    { key: "version", label: "版", html: (v) => `版 ${v.version}${live && v.version === p.published_version ? " " + pill("公開中") : ""}` },
    { key: "created_at", label: "いつ", cls: "c-reg", html: (v) => esc(fmtTime(v.created_at)) },
    { key: "made_by", label: "作った", html: (v) => esc(madeBy(v.made_by)) },
    { key: "note", label: "メモ", html: (v) => `<span class="sub">${esc(v.note || "—")}</span>` },
  ], vers, (v) => { showTab("view"); if ($("pd-ver")) { $("pd-ver").value = String(v.version); setV(v.version); } }, "まだありません");
  table("pd-requests", [
    { key: "id", label: "依頼", html: (q) => `${q.kind === "fix" ? "編集" : "新規作成"}<div class="sub">番号 ${q.id}${q.base_version ? `・版 ${q.base_version} から` : ""}</div>` },
    { key: "created_at", label: "いつ", cls: "c-reg", html: (q) => esc(fmtTime(q.created_at)) },
    { key: "comment", label: "中身", html: (q) => `<span class="sub">${esc(String(q.comment || "—").slice(0, 80))}</span>` },
    { key: "done_version", label: "状態", sortVal: (q) => q.done_version || 0, html: (q) => q.done_version ? pill(`版 ${q.done_version} ができた`) : pill("下書き待ち", "gray") },
  ], r.requests || [], null, "まだありません");
  table("pd-clicks", [
    { key: "button", label: "ボタン", html: (x) => esc(x.button.startsWith("checkout:") ? "申し込む（" + x.button.slice(9) + "）" : x.button) },
    { key: "n", label: "先週押した数", html: (x) => String(x.n) },
  ], r.stats.clicks || [], null, "先週はまだ押されていません");
  table("pd-routes", [
    { key: "route", label: "経路", html: (x) => esc(x.route) },
    { key: "viewers", label: "見た人", html: (x) => String(x.viewers) },
  ], r.stats.routes || [], null, "先週はまだ見られていません");
  $("pd-rt").addEventListener("submit", (ev) => { ev.preventDefault(); makeRouteUrl("pd", p.slug); });
  $("pd-copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("pd-url").textContent); $("pd-copy").textContent = "コピーしました"; } catch { $("pd-copy").textContent = "コピーできませんでした"; } });
  $("pd-fix").addEventListener("click", async () => {
    const comment = $("pd-com").value.trim();
    if (!comment) { $("pd-fix-status").textContent = "編集してほしいところを書いてください"; return; }
    const q = await api("/api/admin/pages/requests", { method: "POST", token, body: { page_id: p.id, comment, base_version: curV } });
    if (!q.ok) { $("pd-fix-status").textContent = "出せませんでした（" + (q.error || q.status) + "）"; return; }
    $("pd-fix-status").textContent = `依頼番号 ${q.request.id} で残しました`;
    $("pd-prompt-out").innerHTML = promptBox(q.prompt, "pd-prompt");
    wirePromptBox("pd-prompt");
  });
  if ($("pd-pub")) $("pd-pub").addEventListener("click", async () => {
    $("pd-pub").disabled = true;
    const q = await api(`/api/admin/pages/${p.id}/publish`, { method: "POST", token, body: { version: curV } });
    if (!q.ok) { $("pd-pub").disabled = false; return fail("公開できませんでした（" + (q.error || q.status) + "）"); }
    await loadPages();
    openPage(p.id, { version: curV, msg: `版 ${curV} を公開しました。住所 ${p.url}` });
  });
  if ($("pd-stop")) $("pd-stop").addEventListener("click", async () => {
    if (!confirm("公開を停止しますか？　住所を開くと「ページが見つかりません」と出ます")) return;
    const q = await api(`/api/admin/pages/${p.id}/publish`, { method: "POST", token, body: { stop: true } });
    if (!q.ok) return fail("停止できませんでした（" + (q.error || q.status) + "）");
    await loadPages();
    openPage(p.id, { msg: "公開を停止しました" });
  });
}

// 便 8e：ラベルの名前の候補（入力欄の下に出す）
let labelNamesAt = 0;
async function loadLabelNames() {
  if (Date.now() - labelNamesAt < 60e3) return;
  labelNamesAt = Date.now();
  const r = await api("/api/admin/labels", { token });
  if (!r.ok) return;
  $("label-names").innerHTML = r.labels.map((x) => `<option value="${esc(x.label)}">${x.people} 人${x.auto ? "" : "・手"}</option>`).join("");
}

// ---------- 紹介（便 8g-2・便 18 で一覧の表 → 詳細） ----------
let referCache = [];
const yen = (n) => Number(n || 0).toLocaleString() + " 円";
async function loadReferrals(focusId, msg) {
  const r = await api("/api/admin/referrals", { token });
  if (!r.ok) { $("rf-count").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  referCache = r.referrers;
  $("rf-count").textContent = r.count ? `紹介した人 ${r.count} 人・まだ払っていない報酬 ${yen(r.unpaid_total)}（紹介から ${r.days} 日以内の購入だけ）` : "紹介のリンクから登録した人はまだいません";
  table("referrers", [
    { key: "name", label: "紹介した人", sortVal: (x) => x.name || x.email, html: (x) => `<div class="c-name">${esc(x.name || x.email)}</div><div class="sub">${esc(x.email)}</div>` },
    { key: "referred", label: "紹介で登録", html: (x) => `${x.referred} 人` },
    { key: "purchases", label: "購入", cls: "c-src", html: (x) => `${x.purchases} 件` },
    { key: "reward_total", label: "報酬", cls: "c-reg", html: (x) => esc(yen(x.reward_total)) },
    { key: "unpaid", label: "未払い", html: (x) => x.unpaid ? pill(yen(x.unpaid), "warn") : pill("0 円", "gray") },
  ], r.referrers, (x) => referrerDetail(x.referrer_id), "紹介のリンクから登録した人はまだいません");
  if (focusId) referrerDetail(focusId, msg);
}
function referrerDetail(id, msg) {
  const x = referCache.find((y) => y.referrer_id === id);
  if (!x) return;
  showPane("refer", "detail", x.name || x.email, "紹介の一覧へ");
  $("referrer-detail").innerHTML = headHtml({
    title: x.name || x.email,
    sub: `${esc(x.email)}・紹介の番号 ${esc(x.code)}`,
    pills: [pill(`報酬 ${yen(x.reward_total)}`, "gray"), pill(`払った ${yen(x.paid_total)}`, "gray"), x.unpaid ? pill(`まだ払っていない ${yen(x.unpaid)}`, "warn") : ""],
    actions: `<button class="btn ghost small" type="button" id="rf-copy">紹介のリンクをコピー</button>`,
  }) + `${msg ? `<p class="msg ok" style="margin:12px 0 0">${esc(msg)}</p>` : ""}`
    + tabsHtml([["people", `紹介で来た人 ${x.people.length}`], ["pay", "払った記録"]], "people")
    + `<section class="card" data-pane="people">
        <p class="note" style="word-break:break-all;margin:0 0 8px">紹介のリンク：<code>${esc(x.link)}</code></p>
        <div id="rf-people" class="table-wrap"></div>
      </section>
      <section class="card" data-pane="pay">
        ${x.unpaid ? `<form id="rf-pay" class="stack">
          <div><label for="rf-amount">払った金額（円）</label><input id="rf-amount" type="text" inputmode="numeric" value="${x.unpaid}"></div>
          <div><label for="rf-note">メモ（任意・例 10/31 振込）</label><input id="rf-note" type="text" maxlength="200"></div>
          <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="submit">払ったことを記録する</button><span class="note" id="rf-status"></span></div>
          <p class="note" style="margin:0">払う作業（振込など）は B の外で行い、ここには記録だけを残します</p>
        </form>` : `<p class="note" style="margin:0">まだ払っていない報酬はありません。紹介で来た人が報酬の付く商品を買うと、ここで払った記録を付けられます</p>`}
      </section>`;
  wireTabs($("referrer-detail"), "people");
  table("rf-people", [
    { key: "name", label: "名前", sortVal: (q) => q.name || q.email || "", html: (q) => `<div class="c-name">${esc(q.name || q.email || "（名前なし）")}</div>` },
    { key: "at", label: "登録した日", html: (q) => esc(dayOf(q.at)) },
    { key: "bought", label: "購入", html: (q) => `${q.bought} 件` },
    { key: "reward", label: "報酬", html: (q) => esc(q.reward ? yen(q.reward) : "—") },
  ], x.people, (q) => { if (q.id) { openView("people"); detail(q.id); } }, "まだいません");
  $("rf-copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(x.link); $("rf-copy").textContent = "コピーしました"; } catch { $("rf-copy").textContent = "コピーできませんでした"; } });
  if (!x.unpaid) return;
  $("rf-pay").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const amount = Number(String($("rf-amount").value).replace(/[^0-9]/g, ""));
    $("rf-status").textContent = "記録しています…";
    const r = await api("/api/admin/referrals/paid", { method: "POST", token, body: { referrer_id: x.referrer_id, amount, note: $("rf-note").value } });
    if (!r.ok) { $("rf-status").textContent = r.error === "over_unpaid" ? "まだ払っていない分（" + yen(r.unpaid) + "）を超えています" : "記録できませんでした（" + (r.error || r.status) + "）"; return; }
    await loadReferrals(x.referrer_id, "払ったことを記録しました");
  });
}

// ---------- 商品（B の便 4） ----------
const KIND_LABEL = { one_time: "単発", subscription: "定期", installment: "分割" };
let productsCache = [];
function priceOf(p) {
  const yen = Number(p.amount).toLocaleString() + " 円";
  if (p.kind === "subscription") return (p.period === "annually" ? "年 " : "月 ") + yen;
  if (p.kind === "installment") return yen + " × " + p.installments + " 回";
  return yen + (p.grant_days ? "（" + p.grant_days + " 日）" : "");
}
let productsShowOff = false;
async function loadProducts(focusId, msg) {
  const r = await api("/api/admin/products", { token });
  if (!r.ok) { $("pr-count").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  productsCache = r.products;
  const sellable = r.products.filter((p) => p.active).length, shown = r.products.filter((p) => p.public).length;
  $("pr-count").textContent = `${r.count} 件・売っている ${sellable}・サイトに出している ${shown}`;
  await loadCampaigns();
  // マーケくん便 4：売っていない商品は普段は出さない（左の列の下で出せる）
  const off = r.products.filter((p) => !p.active).length;
  const base = productsShowOff ? r.products : r.products.filter((p) => p.active);
  const prRows = campRows("products", "product", base, (p) => p.id, () => loadProducts());
  const side = document.querySelector('.fold-side[data-fold="products"]');
  if (side && off) {
    side.insertAdjacentHTML("beforeend", `<label class="check fold-off"><input type="checkbox" ${productsShowOff ? "checked" : ""}> <span>売っていない商品も出す（${off}）</span></label>`);
    side.querySelector(".fold-off input").addEventListener("change", (ev) => { productsShowOff = ev.target.checked; loadProducts(); });
  }
  table("products", [
    { key: "name", label: "名前", html: (p) => `<div class="c-name">${esc(p.name)}</div>${p.list_price_of ? `<div class="sub">紹介用の価格</div>` : ""}` },
    { key: "kind", label: "種類", cls: "c-src", sortVal: (p) => KIND_LABEL[p.kind] || p.kind, html: (p) => esc(KIND_LABEL[p.kind] || p.kind) },
    { key: "amount", label: "値段", sortVal: (p) => Number(p.amount) || 0, html: (p) => esc(priceOf(p)) },
    { key: "sold", label: "売れた", sortVal: (p) => p.sold || 0, html: (p) => String(p.sold) },
    campCol("product", (p) => p.id),
    { key: "active", label: "状態", sortVal: (p) => (p.active ? 2 : 0) + (p.public ? 1 : 0), html: (p) => (p.active ? pill("売る") : pill("売らない", "gray")) + (p.public ? " " + pill("サイト") : "") },
  ], prRows, (p) => productDetail(p.id), r.products.length ? "ここに当たる商品はありません" : "まだありません");
  loadSubscriptions();
  if (focusId) productDetail(focusId, msg);
}

// ---------- 便 12c：継続課金（定期と回数を決めた分割）の一覧と解約 ----------
let subsWired = false;
async function loadSubscriptions() {
  if (!subsWired) { subsWired = true; $("sub-filter").addEventListener("change", () => loadSubscriptions()); }
  const st = $("sub-filter").value;
  const r = await api("/api/admin/subscriptions" + (st ? "?status=" + st : ""), { token });
  if (!r.ok) { $("sub-count").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  const c = r.counts || {};
  $("sub-count").textContent = `${r.count} 件・続いている ${c.active || 0}・失敗 ${c.failed || 0}・解約 ${c.canceled || 0}${c.ending ? `・停止中（期限まで） ${c.ending}` : ""}`;
  const tone = { active: "", completed: "", failed: "warn", canceled: "gray", suspended: "gray", ending: "warn" };
  table("subs", [
    { key: "name", label: "名前", sortVal: (s) => s.name || s.email, html: (s) => `<div class="c-name">${esc(s.name || s.email)}</div><div class="sub">${esc(s.email)}</div>` },
    { key: "product_name", label: "商品", cls: "c-src", html: (s) => `${esc(s.product_name)}${s.mode === "test" ? ' <span class="sub">（試し）</span>' : ""}` },
    { key: "payments", label: "入金", sortVal: (s) => s.payments, html: (s) => s.installments ? `${s.payments} / ${s.installments} 回` : `${s.payments} 回${s.failures ? `・失敗 ${s.failures}` : ""}` },
    { key: "last_at", label: "最後のアクション", html: (s) => esc(fmtTime(s.last_at)) },
    { key: "status", label: "状態", sortVal: (s) => s.status, html: (s) => pill(s.status_label, tone[s.status] || "") + (s.status === "ending" && s.keep_until ? ` <span class="sub">${esc(fmtTime(s.keep_until).slice(0, 10))} まで</span>` : "") + (["active", "failed", "suspended"].includes(s.status) ? ` <button class="btn ghost small" type="button" data-cancel="${esc(s.subscription_id)}">解約</button>` : "") },
  ], r.subscriptions, null, st ? "この状態の継続課金はありません" : "まだありません");
  $("subs").querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", async (ev) => {
    ev.stopPropagation();
    const s = r.subscriptions.find((x) => x.subscription_id === b.dataset.cancel);
    if (!confirm(`${s.name || s.email} さんの「${s.product_name}」を解約します。UnivaPay の課金は止まり、もとに戻せません。よいですか`)) return;
    b.disabled = true; b.textContent = "解約しています…";
    const res = await api("/api/admin/subscriptions/cancel", { method: "POST", token, body: { subscription_id: s.subscription_id } });
    if (!res.ok) { b.disabled = false; b.textContent = "解約"; alert("解約できませんでした（" + (res.error || res.status) + "）"); return; }
    loadSubscriptions();
  }));
}
function productDetail(id, msg) {
  const p = productsCache.find((x) => x.id === id);
  if (!p) return;
  showPane("products", "detail", p.name, "商品の一覧へ");
  const link = location.origin + "/register?product=" + encodeURIComponent(p.id);
  const ro = p.kind === "installment" ? "disabled" : "";
  $("product-detail").innerHTML = headHtml({
    title: p.name,
    sub: `${esc(KIND_LABEL[p.kind] || p.kind)}・${esc(priceOf(p))}・売れた ${p.sold}${p.list_price_of ? "・紹介用（元：" + esc(p.list_price_of) + "）" : ""}`,
    pills: [p.active ? pill("売る") : pill("売らない", "gray"), p.public ? pill("サイトに出す") : pill("サイトに出さない", "gray")],
    actions: `<button class="btn ghost small" id="pf-copy" type="button">申し込みのリンクをコピー</button>`,
    foot: campPicker("product", p.id),
  }) + `${msg ? `<p class="msg ok" style="margin:12px 0 0">${esc(msg)}</p>` : ""}`
    + tabsHtml([["edit", "設定"], ["link", "申し込みのリンク"]], "edit")
    + `<section class="card" data-pane="edit">
      ${p.note ? `<p class="note" style="margin-top:0">${esc(p.note)}</p>` : ""}
      <form id="pf" class="stack">
      <div><label for="pf-name">名前</label><input id="pf-name" type="text" maxlength="120" value="${esc(p.name)}"></div>
      <div><label for="pf-amount">金額（円）</label><input id="pf-amount" type="text" inputmode="numeric" value="${p.amount}"></div>
      ${p.kind === "subscription" ? `<div><label for="pf-period">周期</label><select id="pf-period" class="inline"><option value="monthly" ${p.period === "monthly" ? "selected" : ""}>毎月</option><option value="annually" ${p.period === "annually" ? "selected" : ""}>毎年</option></select></div>` : ""}
      ${p.kind === "one_time" ? `<div><label for="pf-days">権利の日数（空なら期限なし）</label><input id="pf-days" type="text" inputmode="numeric" value="${p.grant_days ?? ""}"></div>` : ""}
      ${p.kind === "installment" ? `<div><label for="pf-inst">支払いの回数（毎月 1 回・2〜60）</label><input id="pf-inst" type="text" inputmode="numeric" value="${p.installments ?? ""}"></div>` : ""}
      ${p.kind === "one_time" ? `<label class="check"><input type="checkbox" id="pf-card" ${p.card_installments ? "checked" : ""}> <span>カードの分割払いを選べるようにする（回数はお客さんが決済の画面で選ぶ・使える回数はカードによる）</span></label>` : ""}
      <div><label for="pf-limit">販売数の上限（空なら無し）</label><input id="pf-limit" type="text" inputmode="numeric" value="${p.sales_limit ?? ""}"></div>
      <div><label for="pf-rate">紹介の報酬（%・空なら払わない）</label><input id="pf-rate" type="text" inputmode="numeric" value="${p.affiliate_rate ?? ""}"></div>
      <div><label for="pf-grants">権利の印（カンマ区切り。例 shiarabo_basic）</label><input id="pf-grants" type="text" value="${esc((p.grants || []).join(","))}"></div>
      <div><label for="pf-desc">説明（生徒に見える）</label><textarea id="pf-desc" rows="2">${esc(p.description || "")}</textarea></div>
      <div><label for="pf-thanks">決済のあとに移るページ（公開中のときだけ移る）</label><select id="pf-thanks" class="inline"><option value="">（移さない・登録の画面に受付の文を出す）</option>${p.thanks_page_slug ? `<option value="${esc(p.thanks_page_slug)}" selected>${esc(p.thanks_page_slug)}</option>` : ""}</select></div>
      ${p.kind !== "one_time" ? `<div><label for="pf-fsub">課金が失敗したときのメールの件名（空なら最初の文）</label><input id="pf-fsub" type="text" maxlength="200" placeholder="【シアラボ】お支払いが確認できませんでした：{{product}}" value="${esc(p.failed_mail_subject || "")}"></div>
      <div><label for="pf-fbody">本文（{{name}}・{{product}}・{{amount}} が使える）</label><textarea id="pf-fbody" rows="4" maxlength="4000" placeholder="空なら最初の文（カードの期限や利用枠を確かめて返信してもらう文）">${esc(p.failed_mail_body || "")}</textarea></div>` : ""}
      <label class="check"><input type="checkbox" id="pf-multi" ${p.deny_multiple ? "checked" : ""}> <span>重ねて買えない</span></label>
      <label class="check"><input type="checkbox" id="pf-active" ${p.active ? "checked" : ""} ${ro}> <span>売る</span></label>
      <label class="check"><input type="checkbox" id="pf-public" ${p.public ? "checked" : ""} ${ro}> <span>サイトの一覧に出す（出さなくても、申し込みのリンクを渡した人は買える）</span></label>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn small" type="submit" ${ro}>保存</button><span class="note" id="pf-status"></span></div>
    </form></section>
    <section class="card" data-pane="link">
      <p class="note" style="margin-top:0">このリンクを開くと、登録のあとにこの商品の申し込みに進みます</p>
      <p style="word-break:break-all;margin:0"><code>${esc(link)}</code></p>
    </section>`;
  wireTabs($("product-detail"), "edit");
  wireCampPicker($("product-detail"), () => loadProducts());
  // 便 12b：ページの一覧を読んでから、移る先の選び肢を埋める
  loadPagesCache().then(() => {
    const sel = $("pf-thanks");
    if (!sel) return;
    sel.innerHTML = '<option value="">（移さない・登録の画面に受付の文を出す）</option>' + pagesCache.map((g) => `<option value="${esc(g.slug)}" ${g.slug === p.thanks_page_slug ? "selected" : ""}>${esc(g.title)}${g.status === "published" ? "" : "（公開していない）"}</option>`).join("");
  }).catch(() => {});
  $("pf-copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(link); $("pf-copy").textContent = "コピーしました"; } catch (_) { $("pf-copy").textContent = "コピーできませんでした"; } });
  $("pf").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const num = (v) => { const t = String(v || "").replace(/[^0-9]/g, ""); return t ? Number(t) : null; };
    const body = {
      id: p.id, name: $("pf-name").value, amount: num($("pf-amount").value),
      sales_limit: num($("pf-limit").value), description: $("pf-desc").value,
      grants: $("pf-grants").value.split(",").map((x) => x.trim()).filter(Boolean),
      deny_multiple: $("pf-multi").checked, active: $("pf-active").checked, public: $("pf-public").checked,
    };
    // 便 8g-2：紹介の報酬の率は、変えたときだけ送る
    if (num($("pf-rate").value) !== (p.affiliate_rate ?? null)) body.affiliate_rate = num($("pf-rate").value);
    if ($("pf-period")) body.period = $("pf-period").value;
    if ($("pf-days")) body.grant_days = num($("pf-days").value);
    if (($("pf-thanks").value || null) !== (p.thanks_page_slug || null)) body.thanks_page_slug = $("pf-thanks").value || null;
    // 便 12c
    if ($("pf-inst")) body.installments = num($("pf-inst").value);
    if ($("pf-card") && $("pf-card").checked !== !!p.card_installments) body.card_installments = $("pf-card").checked;
    if ($("pf-fsub")) { body.failed_mail_subject = $("pf-fsub").value; body.failed_mail_body = $("pf-fbody").value; }
    $("pf-status").textContent = "保存しています…";
    const r = await api("/api/admin/products", { method: "POST", token, body });
    if (!r.ok) { $("pf-status").textContent = "保存できませんでした（" + (r.error || r.status) + "）"; return; }
    await loadProducts(p.id, r.changed && Object.keys(r.changed).length ? "保存しました（変えたところ：" + Object.keys(r.changed).map((k) => PF_LABEL[k] || k).join("・") + "）" : "変わったところはありません");
  });
}
const PF_LABEL = { name: "名前", amount: "金額", period: "周期", grant_days: "権利の日数", sales_limit: "販売数の上限", affiliate_rate: "紹介の報酬", grants: "権利の印", description: "説明", deny_multiple: "重ねて買えない", active: "売る", public: "サイトに出す", thanks_page_slug: "決済のあとに移るページ", installments: "支払いの回数", card_installments: "カードの分割払い", failed_mail_subject: "失敗のメールの件名", failed_mail_body: "失敗のメールの本文" };

// 便 7a：オプチャの招待リンク。表 b_settings の 1 行を読み、差し替える（AI の set_community_link と同じ処理）
function communityStatus(r) {
  if (!r.url) return "いまはリンクが入っていません（会員の画面は「準備中」）";
  const when = r.updated_at ? new Date(r.updated_at).toLocaleString("ja-JP") : "";
  return "会員にだけ見えています" + (when ? "。最後に変えたのは " + esc(when) + (r.updated_by ? "（" + esc(r.updated_by) + "）" : "") : "");
}
async function loadCommunity() {
  const r = await api("/api/admin/community", { token });
  if (!r.ok) { $("cm-status").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  $("cm-url").value = r.url || "";
  $("cm-status").innerHTML = communityStatus(r);
}
function setupCommunity() {
  const save = async (url) => {
    $("cm-status").textContent = "変えています…";
    const r = await api("/api/admin/community", { method: "PUT", token, body: { url } });
    if (!r.ok) { $("cm-status").textContent = r.error === "bad_url" ? "https:// で始まるリンクを入れてください" : "変えられませんでした（" + (r.error || r.status) + "）"; return; }
    $("cm-url").value = r.url || "";
    $("cm-status").innerHTML = (r.changed ? (r.cleared ? "外しました。" : "差し替えました。") : "前と同じリンクです。") + communityStatus(r);
  };
  $("cm-save").addEventListener("click", () => save($("cm-url").value));
  $("cm-clear").addEventListener("click", () => { if (confirm("招待リンクを外します。会員の画面からも消えます。")) save(""); });
}

// ---------- 便 8f-1：ホームの今日の 1 枚と段階のボード ----------
const fmtHm = (iso) => new Date(iso).toLocaleTimeString("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" });
async function loadHome() {
  const pre = homePre; homePre = null;
  const [[r, b]] = await Promise.all([pre || Promise.all([api("/api/admin/today?for=home", { token }), api("/api/admin/board", { token })]), ensureSay()]);
  if (!r.ok) { $("hm-cal").textContent = "読めませんでした（" + (r.error || r.status) + "）"; $("hm-todo").textContent = ""; }
  else {
    $("hm-day").textContent = r.day;
    // 2026-11-04 Naoki OK：Google カレンダーの予定と TaskMaster の今日の分は haAku のホームで見る。ここは UTAGE のカレンダー（個別相談・セミナーの予約）だけ
    const c0 = r.calendar || {};
    const uSrc = (c0.sources || []).find((x) => x.which === "utage") || { state: "unset" };
    const c = { ...c0, state: uSrc.state, error: uSrc.error, events: (c0.events || []).filter((e) => e.source === "utage"), sources: [], not_expanded: 0 };
    $("hm-cal").innerHTML = c.state === "unset"
      ? `UTAGE のカレンダーがまだつながっていません。<a href="#" id="hm-cal-set">決済・メール・オプチャ</a> の「Google カレンダー」の中の「UTAGE のカレンダー」に非公開 URL を貼ると、ここに今日の予約が出ます`
      : c.state === "error" ? `カレンダーを読めませんでした（${esc(c.error)}）`
      : (c.events.length ? `<ul class="home-list">${c.events.map((e) => `<li><span class="tm">${e.all_day ? "終日" : esc(fmtHm(e.start)) + "–" + esc(fmtHm(e.end))}</span><span>${e.source === "utage" ? `<span class="src-tag">UTAGE</span>` : ""}${esc(e.title)}${e.location ? `<span class="sub">${esc(e.location)}</span>` : ""}</span></li>`).join("")}</ul>` : "今日の予約はありません")
        + (c.sources || []).filter((x) => x.state === "error").map((x) => `<p class="note">${esc(x.label)}を読めませんでした（${esc(x.error)}）</p>`).join("")
        + (c.sources || []).filter((x) => x.state === "unset").map((x) => `<p class="note">${esc(x.label)}はまだつながっていません</p>`).join("")
        + (c.not_expanded ? `<p class="note">広げられない繰り返しの予定が ${c.not_expanded} 件あります（${esc((c.not_expanded_shapes || []).join("・"))}）</p>` : "");
    const a = $("hm-cal-set"); if (a) a.addEventListener("click", (ev) => { ev.preventDefault(); openView("settings"); $("calendar-box").open = true; });
    const t = r.todo;
    const row = (n, label, view, items) => `<li class="todo"><button type="button" class="todo-h" data-open="${view}"><b>${n}</b> ${label}</button>${items}</li>`;
    $("hm-todo").innerHTML = `<ul class="home-list">`
      + row(t.approvals.count, "承認待ち", "ai", t.approvals.items.length ? `<span class="sub">${t.approvals.items.map((x) => esc(sayOf(x.tool))).join("・")}</span>` : "")
      + row(t.rooms.count, "未返信の添削", "rooms", t.rooms.items.length ? `<span class="sub">${t.rooms.items.map((x) => esc(x.name)).join("・")}</span>` : "")
      + row(t.consults.count, "今日の個別相談", "deals", t.consults.items.length ? `<span class="sub">${t.consults.items.map((x) => esc(fmtHm(x.slot)) + " " + esc(x.name)).join("・")}</span>` : "")
      + row(t.notices.count, "今日の通知", "connect", t.notices.items.length ? `<span class="sub">${t.notices.items.map((x) => esc(x.connector) + "：" + esc(x.name)).join("・")}</span>` : "")
      + `</ul>`;
    document.querySelectorAll("#hm-todo [data-open]").forEach((x) => x.addEventListener("click", () => openView(x.dataset.open)));
  }
  if (!b.ok) { $("hm-board").innerHTML = `<p class="note">読めませんでした（${esc(b.error || b.status)}）</p>`; return; }
  $("hm-total").textContent = `${b.total} 人`;
  $("hm-board").innerHTML = b.lanes.map((l) => `<div class="stage-col"><h4>${esc(l.label)} <span class="n">${l.count}</span></h4>${l.people.map((p) => `<button type="button" class="stage-card" data-person="${p.id}"><span class="nm">${esc(p.name || p.email)}</span>${p.name ? `<span class="sub">${esc(p.email)}</span>` : ""}</button>`).join("") || `<p class="note">${l.id === "meet" ? "まだ登録していない人は記録が無い" : l.id === "refer" ? "紹介した人はまだいない" : "0 人"}</p>`}</div>`).join("");
  document.querySelectorAll("#hm-board [data-person]").forEach((x) => x.addEventListener("click", () => { openView("people"); detail(x.dataset.person); }));
}
async function loadCalendar() {
  const r = await api("/api/admin/calendar", { token });
  for (const w of ["main", "utage"]) {
    const st = $("cal-status-" + w);
    if (!r.ok) { st.textContent = "読めませんでした（" + (r.error || r.status) + "）"; continue; }
    const c = (r.calendars || []).find((x) => x.which === w) || {};
    $("cal-url-" + w).value = "";
    st.textContent = c.set ? `つながっています（${c.shown}）` + (c.updated_at ? "。最後に変えたのは " + new Date(c.updated_at).toLocaleString("ja-JP") : "") : "まだつながっていません";
  }
}
function setupCalendar() {
  const ERR = { bad_url: "「iCal 形式の非公開アドレス」（https://calendar.google.com/calendar/ical/ で始まり .ics で終わる）を貼ってください" };
  const save = async (which, url) => {
    const st = $("cal-status-" + which);
    st.textContent = "変えています…";
    const r = await api("/api/admin/calendar", { method: "PUT", token, body: { url, which } });
    if (!r.ok) { st.textContent = ERR[r.error] || r.note || "変えられませんでした（" + (r.error || r.status) + "）"; return; }
    await loadCalendar();
  };
  document.querySelectorAll("[data-cal-save]").forEach((b) => b.addEventListener("click", () => save(b.dataset.calSave, $("cal-url-" + b.dataset.calSave).value.trim())));
  document.querySelectorAll("[data-cal-clear]").forEach((b) => b.addEventListener("click", () => { if (confirm("このカレンダーを外します。ホームにこのカレンダーの予定が出なくなります。")) save(b.dataset.calClear, ""); }));
}

// 便 7c-1：メールの送り方。表 b_settings の 4 行を読み、変える（AI の set_mail_settings と同じ処理）
const SCOPE_LABEL = { test: "テスト宛てだけ", login: "ログインと手続きは誰にでも・お知らせはテスト宛てだけ", all: "お知らせも誰にでも" };
function mailStatus(m) {
  const when = m.updated_at ? new Date(m.updated_at).toLocaleString("ja-JP") : "";
  return "いま：" + esc(SCOPE_LABEL[m.scope] || m.scope) + "。送り元 " + (m.from ? "<code>" + esc(m.from) + "</code>" : "まだ")
    + (m.reply_to ? "・返信先 <code>" + esc(m.reply_to) + "</code>" : "・返信先なし")
    + (when ? "。最後に変えたのは " + esc(when) + (m.updated_by ? "（" + esc(m.updated_by) + "）" : "") : "");
}
let mailShown = null; // 画面に出した値。保存のときは、ここから変えた欄だけを送る
function fillMail(m) {
  mailShown = { from: m.from || "", from_name: m.from_name || "", reply_to: m.reply_to || "", scope: m.scope || "test" };
  $("ml-from").value = mailShown.from; $("ml-name").value = mailShown.from_name; $("ml-reply").value = mailShown.reply_to; $("ml-scope").value = mailShown.scope;
  $("ml-status").innerHTML = mailStatus(m);
}
// 便 7c-1 の続き：承認や AI で値が変わっても、開いたままの欄は古いまま。開き直したとき・画面に戻ったときに読み直す
async function reloadMail() {
  const r = await api("/api/admin/mail", { token });
  if (!r.ok) { $("ml-status").textContent = "読めませんでした（" + (r.error || r.status) + "）"; return; }
  fillMail(r.settings);
}
function setupMail() {
  // ムダ 1：前は画面に戻るたびに（ホームにいても）読んでいた。設定の画面を開いているときだけ読む
  $("mail-box").addEventListener("toggle", () => { if ($("mail-box").open && settingsOpen()) reloadMail(); });
  window.addEventListener("focus", () => { if ($("mail-box").open && settingsOpen()) reloadMail(); });
  $("ml-save").addEventListener("click", async () => {
    const scope = $("ml-scope").value;
    const now = { from: $("ml-from").value.trim(), from_name: $("ml-name").value.trim(), reply_to: $("ml-reply").value.trim(), scope };
    const body = {};
    for (const k of Object.keys(now)) if (!mailShown || now[k] !== mailShown[k]) body[k] = now[k];
    if (!Object.keys(body).length) { $("ml-status").innerHTML = "前と同じです。" + mailStatus({ ...mailShown }); return; }
    if (body.scope === "all" && !confirm("お知らせ（一斉配信・ステップ）を誰にでも送る形にします。")) return;
    $("ml-status").textContent = "保存しています…";
    const r = await api("/api/admin/mail", { method: "PUT", token, body });
    const why = { sender_domain_not_allowed: "送り元は mail.shia2n.jp か demo.shia2n.jp の住所にしてください", bad_from: "送り元のメールの形が違います", bad_reply_to: "返信先のメールの形が違います", bad_from_name: "表示名は 40 文字まで、< > \" は使えません" };
    if (!r.ok) { $("ml-status").textContent = why[r.error] || "保存できませんでした（" + (r.error || r.status) + "）"; return; }
    fillMail(r.settings);
    $("ml-status").innerHTML = (r.changed.length ? "保存しました。" : "前と同じです。") + mailStatus(r.settings);
  });
}

// ---------- スマホの通知（便 8f-3） ----------
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const pushDevice = () => {
  const ua = navigator.userAgent;
  const os = /iphone|ipad|ipod/i.test(ua) ? "iPhone" : /android/i.test(ua) ? "Android" : /mac os/i.test(ua) ? "Mac" : /windows/i.test(ua) ? "Windows" : "端末";
  const br = /edg[/]/i.test(ua) ? "Edge" : /crios|chrome[/]/i.test(ua) ? "Chrome" : /fxios|firefox[/]/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "";
  const app = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone ? "・ホーム画面" : "";
  return `${os}${br ? " " + br : ""}${app}`;
};
const keyBytes = (b64) => { const t = b64.replace(/-/g, "+").replace(/_/g, "/"); const s = atob(t + "===".slice((t.length + 3) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
// 画面の裏の仕組み（sw.js）が 5 秒で用意できなければ、使えないものとして扱う（「読み込んでいます」のまま止まらないため）
async function pushSub() {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("sw_not_ready")), 5000))]);
  return { reg, sub: await reg.pushManager.getSubscription() };
}
// iPhone（Safari）は、ボタンを押した直後に間に通信を挟まず購読を頼まないと、許可の確認を出さない。
// そのため鍵と画面の裏の仕組み（sw.js）は開いたときに先に用意しておき、押したら最初に subscribe を呼ぶ
let pushReady = null;
async function loadPush() {
  const st = $("push-status");
  const r = await api("/api/admin/push", { token });
  if (!r.ok) { st.textContent = "読めませんでした（" + (r.error || r.status) + "）"; return null; }
  let here = "この端末では使えません（ブラウザが通知に対応していない）";
  if (pushSupported()) {
    const ps = await pushSub().catch(() => null);
    let sub = ps && ps.sub;
    // 前の鍵で購読したままなら先に外す（違う鍵のままでは新しく購読できない）
    if (sub && sub.options && sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey).join() !== keyBytes(r.public_key).join()) {
      await sub.unsubscribe().catch(() => {}); sub = null;
    }
    pushReady = ps ? { reg: ps.reg, key: keyBytes(r.public_key) } : null;
    const on = sub && r.devices.some((d) => sub.endpoint.endsWith(d.endpoint_tail));
    here = !ps ? "この端末では通知の準備ができませんでした（画面を開き直すと直ることがあります）" : on ? "この端末は受け取っています" : Notification.permission === "denied" ? "この端末は通知を止めています（端末の設定 → 通知 → マーケくんで許可にすると押せます）" : "この端末はまだ受け取っていません";
  } else if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone) {
    here = "iPhone は、共有ボタン →「ホーム画面に追加」でマーケくんを追加し、そこから開くと押せます";
  }
  st.innerHTML = `${esc(here)}<br>受け取る端末 ${r.count} 台${r.devices.length ? "：" + r.devices.map((d) => esc(d.device || d.service)).join("・") : ""}`;
  return r;
}
function setupPush() {
  $("push-on").addEventListener("click", () => {
    clearErr();
    const st = $("push-status");
    if (!pushSupported()) { loadPush(); return; }
    if (!pushReady) { st.textContent = "準備中です。数秒おいて、もう一度押してください"; loadPush(); return; }
    // 押した直後にここを呼ぶ（この前に await を置かない）
    let p;
    try { p = pushReady.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushReady.key }); }
    catch (e) { p = Promise.reject(e); }
    st.textContent = "許可の確認を待っています…";
    p.then(async (sub) => {
      const j = sub.toJSON();
      const res = await api("/api/admin/push", { method: "POST", token, body: { endpoint: j.endpoint, keys: j.keys, device: pushDevice() } });
      if (!res.ok) { st.textContent = "登録できませんでした（" + (res.error || res.status) + "）"; return; }
      await loadPush();
    }).catch((e) => {
      st.textContent = Notification.permission === "denied"
        ? "許可されなかったので受け取れません（端末の設定 → 通知 → マーケくんで許可にすると押せます）"
        : "受け取りの登録ができませんでした（" + String(e && (e.name || e.message) || e) + "）";
    });
  });
  $("push-test").addEventListener("click", async () => {
    const r = await api("/api/admin/push/test", { method: "POST", token });
    $("push-status").textContent = r.ok ? `${r.devices} 台に送り、届けた ${r.sent}・失敗 ${r.failed}${r.gone ? "・使えなくなった " + r.gone : ""}` : "送れませんでした（" + (r.error || r.status) + "）";
  });
  $("push-off").addEventListener("click", async () => {
    if (!pushSupported()) return;
    const ps = await pushSub().catch(() => null);
    const sub = ps && ps.sub;
    if (!sub) { $("push-status").textContent = "この端末は受け取っていません"; return; }
    await api("/api/admin/push", { method: "DELETE", token, body: { endpoint: sub.endpoint } });
    await sub.unsubscribe().catch(() => {});
    await loadPush();
  });
}

// ムダ 7：決済の知らせの合言葉はふだん伏せ字。「表示する」を押したときだけ読む。欄を開いたときだけ読む
let setupReveal = false;
async function loadSetup() {
  const s = await api("/api/admin/setup" + (setupReveal ? "?reveal=1" : ""), { token });
  if (!s.ok) { $("setup-body").textContent = "読めませんでした（" + (s.error || s.status) + "）"; return; }
  const yes = (b) => (b ? "入っている" : "まだ");
  $("setup-body").innerHTML = `<dl>
    <dt>UnivaPay の鍵</dt><dd>${yes(s.univapay.configured)}${s.univapay.mode ? "（" + esc(s.univapay.mode) + "）" : ""}</dd>
    <dt>Webhook の URL</dt><dd><code>${esc(s.webhook.url)}</code></dd>
    <dt>Webhook の認証</dt><dd><code>${s.webhook.auth_token ? esc(s.webhook.auth_token) : "••••••••" + esc(s.webhook.auth_tail || "")}</code> <button class="btn ghost small" type="button" id="setup-reveal" aria-pressed="${setupReveal}">${setupReveal ? "隠す" : "表示する"}</button></dd>
    <dt>メールの送り口</dt><dd>${yes(s.mail.binding)}</dd>
    <dt>送信元</dt><dd>${s.mail.from ? "<code>" + esc(s.mail.from) + "</code>" : "まだ"}</dd>
  </dl>`;
  $("setup-reveal").addEventListener("click", () => { setupReveal = !setupReveal; loadSetup().then(() => $("setup-reveal")?.focus()); });
}

function detailText(e) {
  const p = e.payload || {};
  if (e.type === "chat_note" || e.type === "chat_saved") return p.text ? `<span class="note">（${esc(String(p.text).slice(0, 30))}）</span>` : "";
  if (e.type === "consult_booked" || e.type === "consult_canceled") return `<span class="note">（${p.slot ? esc(fmtTime(p.slot)) : ""}${p.topic ? "・" + esc(String(p.topic).slice(0, 30)) : ""}）</span>`;
  if (e.type === "consult_done" || e.type === "deal_won" || e.type === "deal_lost") return `<span class="note">（${p.amount != null ? Number(p.amount).toLocaleString() + " 円・" : ""}${esc(String(p.memo || "").slice(0, 30))}）</span>`;
  if (e.type.startsWith("seminar_")) return `<span class="note">（${esc(p.title || p.seminar_id || "")}${p.key ? "・" + esc(p.key) : ""}${p.mail ? "・メール " + esc(p.mail) : ""}）</span>`;
  if (e.type === "purchase_completed") return `<span class="note">（${esc(p.product_name || p.product_id || "")}・${Number(p.amount || 0).toLocaleString()} 円${p.grant_until ? "・" + esc(fmtTime(p.grant_until).slice(0, 10)) + " まで" : ""}${p.over_limit ? "・上限を超えた：" + esc(p.over_limit) : ""}）</span>`;
  if (e.type.startsWith("subscription_")) return `<span class="note">（${esc(p.status || "")}${p.amount ? "・" + Number(p.amount).toLocaleString() + " 円" : ""}）</span>`;
  if (e.type === "email_clicked") return `<span class="note">（${esc(String(p.url || "").slice(0, 60))}）</span>`;
  if (e.type.startsWith("email_") && e.type !== "email_unsubscribed") return `<span class="note">（${esc(p.subject || "")}${p.reason ? "・" + esc(p.reason) : ""}${p.error ? "・" + esc(p.error) : ""}）</span>`;
  if (e.type === "correction_submitted") return `<span class="note">（${esc(String(p.text || "").slice(0, 30))}${(p.images || []).length ? " 画像" + p.images.length : ""}）</span>`;
  if (e.type === "correction_returned") return `<span class="note">（${esc(String(p.comment || p.corrected || "").slice(0, 30))}）</span>`;
  if (e.type === "room_chat") return `<span class="note">（${p.from === "student" ? "生徒から" : "シアニンから"}・${esc(String(p.text || "").slice(0, 30))}${(p.images || []).length ? " 画像" + p.images.length : ""}）</span>`;
  if (e.type === "push_subscribed" || e.type === "push_unsubscribed") return `<span class="note">（${esc(p.device || "")}${p.reason ? "・" + esc(p.reason) : ""}）</span>`;
  if (e.type === "referred") return `<span class="note">（紹介の番号 ${esc(p.code || "")}）</span>`;
  if (e.type === "referral_reward") return `<span class="note">（${esc(p.product_name || p.product_id || "")}・${Number(p.amount || 0).toLocaleString()} 円の ${esc(p.rate)}%＝${Number(p.reward || 0).toLocaleString()} 円）</span>`;
  if (e.type === "referral_paid") return `<span class="note">（${Number(p.amount || 0).toLocaleString()} 円${p.note ? "・" + esc(p.note) : ""}）</span>`;
  if (e.type === "room_read") return `<span class="note">（${p.by === "admin" ? "シアニン" : "生徒"}）</span>`;
  if (e.type === "entitlement_granted" || e.type === "entitlement_revoked") return `<span class="note">（${esc(p.key || "")}・${esc(String(p.reason || "").slice(0, 40))}${p.expires_at && e.type === "entitlement_granted" ? "・" + esc(fmtTime(p.expires_at).slice(0, 10)) + " まで" : ""}）</span>`;
  if (e.type === "label_added" || e.type === "label_removed") return `<span class="note">（${esc(p.label || "")}${p.step_id != null ? "・ステップ配信 " + esc(p.step_id) : ""}）</span>`;
  if (e.type === "admin_notified" || e.type === "admin_notify_failed" || e.type === "connector_skipped") return `<span class="note">（ステップ配信 ${esc(p.step_id)}${p.reason ? "・" + esc(p.reason) : ""}${p.error ? "・" + esc(p.error) : ""}）</span>`;
  if (p.lesson_id) return `<span class="note">（${esc(p.lesson_id)}）</span>`;
  if (p.source) return `<span class="note">（${esc(SOURCE_LABEL[p.source] || p.source)}）</span>`;
  if ("value" in p) return `<span class="note">（${p.value ? "付けた" : "外した"}）</span>`;
  return "";
}

$("send").addEventListener("click", async () => {
  clearErr();
  const email = $("email").value.trim();
  if (!email) return fail("メールアドレスを入れてください。");
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + "/admin", shouldCreateUser: true } });
  if (error) return fail("送れませんでした：" + error.message);
  $("sent").textContent = email + " にリンクを送りました。この画面で入るときは、メールの確認コードを下に入れてください。";
  $("sent").classList.remove("hidden");
  $("code-box").classList.remove("hidden");
});
// 便 8f-3：確認コードで入る（ホーム画面に足したマーケくんでは、メールのリンクがこの画面ではなくブラウザで開くため）
$("otp-go").addEventListener("click", async () => {
  clearErr();
  const email = $("email").value.trim(), token = $("otp").value.replace(/\s/g, "");
  if (!email || !/^[0-9]{6,10}$/.test(token)) return fail("メールアドレスと、メールにある数字の確認コードを入れてください。");
  const { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
  if (error) return fail("確認コードが合いませんでした：" + error.message);
  await openConsole();
});
$("logout").addEventListener("click", async (e) => { e.preventDefault(); await sb.auth.signOut(); location.reload(); });

const bp = makeBlueprint({ $, api, esc, getToken: () => token, fail, openView });

start().catch((e) => fail(e.message));

// ---------- 便 9：使い方 ----------
// できることリストは /api/admin/guide（道具の一覧の 2 欄と権限の表）から毎回組み立てる。画面の名前は左のメニューの文字を使う
let guideCache = null;
async function ensureSay(force) {
  if (guideCache && !force) return guideCache;
  const g = await api("/api/admin/guide", { token });
  if (g.ok) guideCache = g;
  return guideCache;
}
function sayOf(name) {
  const row = guideCache && guideCache.rows.find((x) => x.name === name);
  return row ? row.say : "（説明がまだ無い操作）";
}
const AI_SAY = { auto: ["そのまま動く", "gray"], approve: ["承認が要る", "warn"], deny: ["頼めない", "gray"], none: ["頼めない", "gray"] };
async function loadGuide() {
  const g = await ensureSay(true);
  if (!g) { $("gd-list").innerHTML = '<p class="note">読めませんでした。画面を開き直してください</p>'; return; }
  const order = [...document.querySelectorAll(".side [data-view]")].map((b) => b.dataset.view).filter((v) => v !== "guide");
  const title = (v) => v === "ai_only" ? "AI に頼むときだけ（画面には無い）" : (document.querySelector(`.side [data-view="${v}"]`)?.firstChild.textContent.trim() || "（どこにも無い画面）");
  const groups = [...order, "ai_only"].map((v) => [v, g.rows.filter((x) => x.screen === v)]).filter(([, rows]) => rows.length);
  $("gd-list").innerHTML = (g.missing ? `<p class="msg err">説明がまだ無い操作が ${g.missing} つあります。開発部に連絡してください</p>` : "")
    + groups.map(([v, rows]) => `
    <details class="gd-group">
      <summary class="gd-head"><span class="guide-h3">${esc(title(v))}</span><span class="note">${rows.length} 件${rows.some((x) => x.ai === "approve") ? `・AI に頼むと承認が要るもの ${rows.filter((x) => x.ai === "approve").length}` : ""}</span></summary>
      ${v === "ai_only" ? "" : `<div style="margin:6px 0"><button class="btn ghost small" type="button" data-gd-open="${esc(v)}">この画面を開く</button></div>`}
      <table class="gd-table"><thead><tr><th>できること</th><th class="gd-ai">AI に頼むと</th></tr></thead>
      <tbody>${rows.map((x) => `<tr><td>${esc(x.say)}</td><td class="gd-ai"><span class="pill ${AI_SAY[x.ai][1]}">${esc(AI_SAY[x.ai][0])}</span></td></tr>`).join("")}</tbody></table>
    </details>`).join("");
  document.querySelectorAll("[data-gd-open]").forEach((b) => b.addEventListener("click", () => openView(b.dataset.gdOpen)));
}

// ---------- マーケくん便 5：アプリの公開スイッチ ----------
// 先行で試すの権利 × 関門を通ったアプリの行を入れる・外す。切り替える前に 1 回確かめる
let accData = null, accAsk = null, accKey = "shiarabo_pilot";
const ACC_KEYS = [["shiarabo_pilot", "先行で試す"], ["guest", "ゲスト"]];
const ACC_ERR = { unknown_app: "このアプリはまだ公開の関門を通っていません", bad_on: "切り替えの指定が読めません", not_applied: "表に入りませんでした。開き直してもう一度試してください", unknown_key: "この権利は切り替えられません" };
function accPane(d) {
  return d.apps.map((a) => {
    const asking = accAsk === a.target;
    return `<div class="er acc-row">
      <div style="min-width:0"><div class="k">${esc(a.name)}</div><div class="d">${a.on ? (a.since ? esc(entDay(a.since)) + " から開いている" : "開いている") : "閉じている"}</div></div>
      <span class="acc-state${a.on ? " on" : ""}">${a.on ? "オン" : "オフ"}</span>
      <div class="why">ほかに開いている権利：${a.others.length ? a.others.map((k) => esc(KEY_LABEL[k] || k)).join("、") : "なし"}（ここでは変えません）</div>
      <div class="er-act">${asking ? "" : `<button class="btn ${a.on ? "ghost " : ""}small" type="button" data-accask="${esc(a.target)}" aria-label="${esc(a.name)}を${a.on ? "オフ" : "オン"}にする">${a.on ? "オフにする" : "オンにする"}</button>`}</div>
      ${asking ? `<div class="conf"><span>${a.on ? `${esc(accName())}の人は ${esc(a.name)} に入れなくなります。` : `${esc(accName())}の ${d.holders} 人が ${esc(a.name)} に入れるようになります。`}よいですか</span><button class="btn ghost small" type="button" data-acccancel>やめる</button><button class="btn small${a.on ? " danger" : ""}" type="button" data-accgo="${esc(a.target)}" data-accon="${a.on ? "0" : "1"}" aria-label="${esc(a.name)}を${a.on ? "オフ" : "オン"}にする（確定）">${a.on ? "オフにする" : "オンにする"}</button></div>` : ""}
    </div>`;
  }).join("");
}
const accName = () => (ACC_KEYS.find(([k]) => k === accKey) || [, accKey])[1];
function drawAccess(focusTarget) {
  const box = $("acc-list");
  if (!accData) return;
  const keyBar = `<div class="acc-keys" role="group" aria-label="切り替える権利">${ACC_KEYS.map(([k, n]) => `<button class="btn small${k === accKey ? "" : " ghost"}" type="button" data-acckey="${k}" aria-pressed="${k === accKey}">${n}</button>`).join(" ")}</div>`;
  $("acc-holders").innerHTML = `${keyBar}<div style="margin-top:8px">いま「${esc(accName())}」の権利を持つ人：${accData.holders} 人</div>`;
  // ムダ 8（2026-10-29）：見出しと説明の権利の名前を、選んでいるボタンに合わせる
  $("acc-h").textContent = `${accName()}${accKey === "guest" ? "" : "人"}に、アプリを開く`;
  $("acc-lead-name").textContent = accName();
  $("acc-holders").querySelectorAll("[data-acckey]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.acckey === accKey) return;
    accKey = b.dataset.acckey;
    loadAccess().then(() => document.querySelector(`#acc-holders [data-acckey="${accKey}"]`)?.focus());
  }));
  box.innerHTML = accPane(accData);
  // 描き直しても押した所へ戻す（確かめを開いたら確定のボタン、閉じたら元のボタン）
  if (focusTarget) (box.querySelector(`[data-accgo="${focusTarget}"]`) || box.querySelector(`[data-accask="${focusTarget}"]`))?.focus();
  box.querySelectorAll("[data-accask]").forEach((b) => b.addEventListener("click", () => { accAsk = b.dataset.accask; drawAccess(accAsk); }));
  box.querySelectorAll("[data-acccancel]").forEach((b) => b.addEventListener("click", () => { const t = accAsk; accAsk = null; drawAccess(t); }));
  box.querySelectorAll(".conf").forEach((c) => c.addEventListener("keydown", (e) => { if (e.key === "Escape") { const t = accAsk; accAsk = null; drawAccess(t); } }));
  box.querySelectorAll("[data-accgo]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true; $("acc-status").textContent = "切り替えています…";
    const r = await api("/api/admin/access", { method: "POST", token, body: { target: b.dataset.accgo, on: b.dataset.accon === "1", key: accKey } });
    b.disabled = false;
    if (!r.ok) { $("acc-status").textContent = "切り替えられませんでした（" + (ACC_ERR[r.error] || r.error || r.status || "") + "）"; return; }
    accAsk = null; accData = r;
    const a = r.apps.find((x) => x.target === b.dataset.accgo);
    $("acc-status").textContent = a ? `${a.name} を${a.on ? "オン" : "オフ"}にしました` : "";
    drawAccess(b.dataset.accgo);
  }));
}
async function loadAccess() {
  accAsk = null; $("acc-status").textContent = "";
  const r = await api("/api/admin/access?key=" + encodeURIComponent(accKey), { token });
  if (!r.ok) { $("acc-list").innerHTML = `<p class="note">読めませんでした（${esc(ACC_ERR[r.error] || r.error || r.status || "")}）</p>`; return; }
  accData = r; drawAccess();
}

// ---------- 招待リンク（2026-10-30） ----------
// 作る（権利・権利の期限・人数・リンクの期限）・リンクを写す・メールで送る・止める・使った人を見る
let invData = null, invOpen = false, invAsk = null, invSend = null, wsUndo = null;
const INV_STATE = { ok: "使える", stopped: "停止中", expired: "期限切れ", used_up: "人数を使い切った" };
const INV_ERR = {
  name_required: "名前を入れてください", name_too_long: "名前は 40 字までです", key_not_allowed: "その権利はリンクでは付けられません",
  bad_max_uses: "人数は 1〜100 で入れてください", link_until_required: "リンクの期限を入れてください", link_until_past: "リンクの期限が過ぎた日になっています",
  link_until_too_far: "リンクの期限は 180 日以内にしてください", grant_until_required: "この権利は期限が必要です", grant_until_past: "権利の期限が過ぎた日になっています",
  emails_required: "メールアドレスを入れてください", too_many: "一度に送れるのは 20 人までです", bad_email: "読めないメールアドレスがあります",
  mail_not_configured: "メールの送り元が決まっていません（決済・メール・オプチャ）",
  bad_workspace: "場所の選び方が正しくありません", workspace_not_found: "その場所が見つかりません", workspace_name_too_long: "場所の名前は 40 字までです",
  is_owner: "持ち主は外せません", not_member: "もうこの場所にいません", bad_uid: "除外する人の選び方が正しくありません", create_failed: "作れませんでした。もう一度お試しください",
  owner_not_bound: "あなたの Google のログインがまだ連携していないため、場所を作れません（一度 X攻略くんなどへ Google で入ってから）", stopped: "このリンクは停止中です", expired: "このリンクは期限切れです", used_up: "このリンクは人数を使い切っています",
};
const invErr = (r) => INV_ERR[r && r.error] || "時間をおいてもう一度お試しください";
const invDay = (iso) => iso ? new Date(iso).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" }) : "";
const invDateIn = (days) => new Date(Date.now() + days * 86400000).toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
function invSay(t) { $("inv-status").textContent = t; }
function invRow(i) {
  const asking = invAsk === i.id, sending = invSend === i.id;
  const uses = i.uses.length ? `<details><summary>使った人を見る ▼（${i.uses.length} 人）</summary><ul style="margin:6px 0 0;padding-left:1.2em">${i.uses.map((u) => `<li>${esc(u.name || "（名前なし）")}　${esc(u.email)}　${esc(invDay(u.used_at))}</li>`).join("")}</ul></details>` : "まだ誰も使っていません";
  return `<div class="er" data-invrow="${esc(i.id)}">
    <div style="min-width:0"><div class="k">${esc(i.name)}</div><div class="d">${esc(i.key_label)}${i.grant_until ? `・権利は ${esc(invDay(i.grant_until))} まで` : "・権利は期限なし"}・${i.used} / ${i.max_uses} 人・リンクは ${esc(invDay(i.link_until))} まで${i.workspace_name ? `・場所「${esc(i.workspace_name)}」に入る` : ""}</div></div>
    <span class="acc-state${i.state === "ok" ? " on" : ""}">${esc(INV_STATE[i.state] || i.state)}</span>
    <div class="why">${uses}</div>
    <div class="er-act">
      <button class="btn ghost small" type="button" data-invcopy="${esc(i.id)}" aria-label="『${esc(i.name)}』のリンクをコピー">リンクをコピー</button>
      ${i.state === "ok" ? `<button class="btn ghost small" type="button" data-invsend="${esc(i.id)}" aria-label="『${esc(i.name)}』をメールで送る">メールで送る</button>
      ${asking ? "" : `<button class="btn ghost small" type="button" data-invask="${esc(i.id)}" aria-label="『${esc(i.name)}』を停止">停止</button>`}` : ""}
    </div>
    ${asking ? `<div class="conf"><span>停止すると、このリンクからは登録できなくなります（付いた権利はそのまま）。よいですか</span><button class="btn ghost small" type="button" data-invcancel>やめる</button><button class="btn small danger" type="button" data-invstop="${esc(i.id)}" aria-label="『${esc(i.name)}』を停止（確定）">停止</button></div>` : ""}
    ${sending ? `<div class="conf" style="flex-direction:column;align-items:stretch"><label for="inv-to" style="font-size:12px;font-weight:700">送る相手のメール（改行かカンマで区切る・20 人まで）</label><textarea id="inv-to" rows="2" placeholder="例 a@example.com"></textarea>
      <label for="inv-note" style="font-size:12px;font-weight:700">ひとこと（なくてよい）</label><input id="inv-note" type="text" maxlength="500" placeholder="例 11/4 の定例でお話しした件です">
      <div class="er-act"><button class="btn ghost small" type="button" data-invsendcancel>やめる</button><button class="btn small" type="button" data-invsendgo="${esc(i.id)}">送る</button></div></div>` : ""}
  </div>`;
}
function invAddBox(keys) {
  if (!invOpen) return `<div class="addbox"><button class="btn ghost small" type="button" data-invopen>＋ 招待リンクを作る</button></div>`;
  return `<div class="addbox open">
    <div class="f"><label for="inv-name">名前（相手には見出しで出ます）</label><input id="inv-name" type="text" maxlength="40" placeholder="例 おかぜりさん・るりさん（ゲスト）"></div>
    <div class="row2"><div class="f"><label for="inv-key">付ける権利</label><select id="inv-key" class="inline">${keys.map((k) => `<option value="${esc(k.key)}">${esc(k.label)}</option>`).join("")}</select></div>
    <div class="f"><label for="inv-grant">権利の期限</label><input id="inv-grant" type="date" value="2026-12-31"><small id="inv-grant-note">ゲスト・モニターは必須です</small></div></div>
    <div class="row2"><div class="f"><label for="inv-ws">入る場所（任意）</label><select id="inv-ws" class="inline"><option value="">場所に入れない</option>${(invData.workspaces || []).map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("")}<option value="__new">＋ 新しい場所を作る</option></select><small>場所に入った人どうしで、X攻略くんのデータを一緒に見られます</small></div>
    <div class="f" id="inv-wsnew-f" hidden><label for="inv-wsnew">新しい場所の名前</label><input id="inv-wsnew" type="text" maxlength="40" placeholder="例 おかぜり案件"><small>作ったあなたが持ち主になります</small></div></div>
    <div class="row2"><div class="f"><label for="inv-max">使える人数</label><input id="inv-max" type="number" min="1" max="100" value="2" inputmode="numeric"></div>
    <div class="f"><label for="inv-until">リンクの期限</label><input id="inv-until" type="date" value="${esc(invDateIn(14))}"></div></div>
    <div class="er-act"><button class="btn ghost small" type="button" data-invclose>やめる</button><button class="btn small" type="button" data-invgo>作る</button></div>
  </div>`;
}
function drawInvites(focusSel) {
  const box = $("inv-list");
  if (!invData) return;
  // 場所ごとに入っている人。参加者には「外す」（持ち主は外せない）。外したら「元に戻す」の帯を出す（確かめの窓は増やさない）
  const wsWho = (m) => m.name || m.email || "（名前なし）";
  const wsMember = (w, m) => `<li class="ws-m"><span>${esc(wsWho(m))}${m.role === "owner" ? "（持ち主）" : ""}</span>${m.role === "owner" ? "" : `<button class="btn ghost small" type="button" data-wsrm="${esc(w.id)}" data-wsuid="${esc(m.uid)}" aria-label="『${esc(wsWho(m))}』を『${esc(w.name)}』から削除">削除</button>`}</li>`;
  const undoBar = wsUndo ? `<div class="conf" role="group" aria-label="元に戻す"><span>『${esc(wsUndo.who)}』を『${esc(wsUndo.wsName)}』から外しました（権利と場所のデータはそのまま）</span><button class="btn small" type="button" data-wsundo>元に戻す</button></div>` : "";
  const wsBox = (invData.workspaces || []).length ? `<div class="card" style="margin:0 0 12px"><h3 class="home-h" style="margin:0 0 6px">みんなの場所</h3>${undoBar}${invData.workspaces.map((w) => `<div class="er"><div style="min-width:0"><div class="k">${esc(w.name)}</div>${w.members.length ? `<ul class="ws-ms">${w.members.map((m) => wsMember(w, m)).join("")}</ul>` : '<div class="d">まだ誰もいません</div>'}</div></div>`).join("")}</div>` : "";
  box.innerHTML = wsBox + invAddBox(invData.keys) + (invData.invites.length ? invData.invites.map(invRow).join("") : '<p class="note">まだ招待リンクはありません</p>');
  const redraw = (sel) => drawInvites(sel);
  box.querySelector("[data-invopen]")?.addEventListener("click", () => { invOpen = true; redraw("#inv-name"); });
  box.querySelector("[data-invclose]")?.addEventListener("click", () => { invOpen = false; redraw("[data-invopen]"); });
  box.querySelector("#inv-ws")?.addEventListener("change", (e) => { const nw = e.target.value === "__new"; $("inv-wsnew-f").hidden = !nw; if (nw) $("inv-wsnew").focus(); });
  box.querySelector("[data-invgo]")?.addEventListener("click", async (e) => {
    const wsSel = $("inv-ws").value, wsNew = $("inv-wsnew").value.trim();
    const body = { name: $("inv-name").value.trim(), key: $("inv-key").value, grant_until: $("inv-grant").value || null, max_uses: Number($("inv-max").value), link_until: $("inv-until").value,
      ...(wsSel === "__new" ? { workspace_name: wsNew } : wsSel ? { workspace_id: wsSel } : {}) };
    if (!body.name) { $("inv-name").focus(); return invSay("名前を入れてください"); }
    if (wsSel === "__new" && !wsNew) { $("inv-wsnew").focus(); return invSay("新しい場所の名前を入れてください"); }
    e.target.disabled = true; invSay("作っています…");
    const r = await api("/api/admin/invites", { method: "POST", token, body });
    e.target.disabled = false;
    if (!r.ok) return invSay("作れませんでした（" + invErr(r) + "）");
    invOpen = false;
    try { await navigator.clipboard.writeText(r.invite.url); invSay(`『${r.invite.name}』を作り、リンクをコピーしました`); } catch { invSay(`『${r.invite.name}』を作りました`); }
    await loadInvites(`[data-invcopy="${r.invite.id}"]`);
  });
  box.querySelectorAll("[data-wsrm]").forEach((b) => b.addEventListener("click", async () => {
    const w = invData.workspaces.find((x) => x.id === b.dataset.wsrm), m = w && w.members.find((x) => x.uid === b.dataset.wsuid);
    if (!m) return;
    b.disabled = true; invSay("外しています…");
    const r = await api(`/api/admin/workspaces/${w.id}/members/remove`, { method: "POST", token, body: { uid: m.uid } });
    if (!r.ok) { b.disabled = false; return invSay("外せませんでした（" + invErr(r) + "）"); }
    wsUndo = { ws: w.id, wsName: w.name, who: wsWho(m), removed: r.removed };
    invSay(`『${wsWho(m)}』を『${w.name}』から外しました`);
    await loadInvites("[data-wsundo]");
  }));
  box.querySelector("[data-wsundo]")?.addEventListener("click", async (e) => {
    const u = wsUndo; if (!u) return;
    e.target.disabled = true; invSay("元に戻しています…");
    const r = await api(`/api/admin/workspaces/${u.ws}/members/restore`, { method: "POST", token, body: u.removed });
    if (!r.ok) { e.target.disabled = false; return invSay("元に戻せませんでした（" + invErr(r) + "）"); }
    wsUndo = null; invSay(`『${u.who}』を『${u.wsName}』に戻しました`);
    await loadInvites(`[data-wsuid="${u.removed.uid}"]`);
  });
  box.querySelectorAll("[data-invcopy]").forEach((b) => b.addEventListener("click", async () => {
    const i = invData.invites.find((x) => x.id === b.dataset.invcopy);
    try { await navigator.clipboard.writeText(i.url); invSay(`『${i.name}』のリンクをコピーしました`); } catch { invSay("コピーできませんでした。リンク：" + i.url); }
  }));
  box.querySelectorAll("[data-invask]").forEach((b) => b.addEventListener("click", () => { invAsk = b.dataset.invask; invSend = null; redraw(`[data-invstop="${invAsk}"]`); }));
  box.querySelectorAll("[data-invcancel]").forEach((b) => b.addEventListener("click", () => { const id = invAsk; invAsk = null; redraw(`[data-invask="${id}"]`); }));
  box.querySelectorAll("[data-invstop]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true; invSay("停止しています…");
    const r = await api(`/api/admin/invites/${b.dataset.invstop}/stop`, { method: "POST", token, body: {} });
    if (!r.ok) { b.disabled = false; return invSay("停止できませんでした（" + invErr(r) + "）"); }
    const id = invAsk; invAsk = null; invSay("停止しました"); await loadInvites(`[data-invcopy="${id}"]`);
  }));
  box.querySelectorAll("[data-invsend]").forEach((b) => b.addEventListener("click", () => { invSend = b.dataset.invsend; invAsk = null; redraw("#inv-to"); }));
  box.querySelectorAll("[data-invsendcancel]").forEach((b) => b.addEventListener("click", () => { const id = invSend; invSend = null; redraw(`[data-invsend="${id}"]`); }));
  box.querySelectorAll("[data-invsendgo]").forEach((b) => b.addEventListener("click", async () => {
    const emails = $("inv-to").value.trim();
    if (!emails) { $("inv-to").focus(); return invSay("送る相手のメールを入れてください"); }
    b.disabled = true; invSay("送っています…");
    const r = await api(`/api/admin/invites/${b.dataset.invsendgo}/send`, { method: "POST", token, body: { emails, note: $("inv-note").value } });
    b.disabled = false;
    if (!r.ok) return invSay("送れませんでした（" + invErr(r) + (r.bad ? "：" + r.bad.join("、") : "") + "）");
    const id = invSend; invSend = null;
    invSay(`${r.sent} 人に送りました${r.failed ? `（${r.failed} 人は送れませんでした）` : ""}`);
    redraw(`[data-invsend="${id}"]`);
  }));
  box.querySelectorAll(".conf").forEach((c) => c.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const id = invAsk || invSend, sel = invAsk ? `[data-invask="${id}"]` : `[data-invsend="${id}"]`;
    invAsk = null; invSend = null; redraw(sel);
  }));
  if (focusSel) box.querySelector(focusSel)?.focus();
}
async function loadInvites(focusSel) {
  invAsk = null; invSend = null;
  const r = await api("/api/admin/invites", { token });
  if (!r.ok) { $("inv-list").innerHTML = `<p class="note">読めませんでした（${esc(invErr(r))}）</p>`; return; }
  invData = r; drawInvites(focusSel);
}
