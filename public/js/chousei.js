// 調整くん（2026-12-03 統括依頼・Naoki OK 15:50）：調整さん風の日程調整の、作る・見る・決める画面
//  ・契約（contracts.js）と同じ見た目（recordings.css）と影の DOM。一覧 → 詳細 → 新規作成。中身は /api/admin/chousei*
//  ・答えるのは公式サイトの 1 枚（lp.shia2n.jp/c/<token>）。この画面の住所（/admin#chousei/<番号>）が主催者用の住所
//  ・候補の数の目安（5〜7 個）を入れながら出す。決めると、同じ回答の住所が決定の表示に変わる。案内文はここでコピー
//  ・消すボタンは無い。調整は「しまう」、いたずらの回答は「非表示」（どちらも元に戻すの帯）
import { api } from "/js/common.js";

const ST = { open: "受付中", closed: "締め切り後", decided: "決定済み", archived: "しまったもの" };
const MK = { o: "○", t: "△", x: "×" };
const MKN = { o: "参加できる", t: "未定", x: "参加できない" };
const ERR = {
  need_title: "題名を入れてください", need_options: "候補日を 1 つ以上入れてください", too_many_options: "候補日は 30 個までです",
  bad_deadline: "締め切りの日時を選び直してください", bad_minutes: "所要時間は 5〜1440 分の数で入れてください",
  decided_option_removed: "決定した候補日は消せません。先に決定を取り消してください", bad_notify_to: "通知の届く先のメールアドレスを確かめてください", bad_option: "候補日を選び直してください", not_found: "見つかりませんでした",
};
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
const day = (s) => { if (!s) return ""; const d = new Date(s); return isNaN(d) ? "" : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
// 締め切りの欄（datetime-local・日本時間）に入れる形
const toLocal = (iso) => { const t = Date.parse(iso || ""); if (!isFinite(t)) return ""; const d = new Date(t + 9 * 3600e3); return d.toISOString().slice(0, 16); };

// 候補の数の目安（多いと票が割れる）
export function countHint(n) {
  if (n === 0) return { level: "warn", text: "候補日を入れてください（1 行に 1 つ）" };
  if (n === 1) return { level: "warn", text: "候補は 1 つです。2 つ以上あると選んでもらいやすくなります" };
  if (n <= 4) return { level: "ok", text: `候補 ${n} 個` };
  if (n <= 7) return { level: "good", text: `候補 ${n} 個（目安の 5〜7 個です）` };
  if (n <= 30) return { level: "warn", text: `候補 ${n} 個：多めです。5〜7 個にしぼると票が割れにくくなります` };
  return { level: "bad", text: `候補 ${n} 個：30 個までです` };
}
const countLines = (t) => new Set(String(t || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)).size;

export function mountChousei(host, { getToken }) {
  const root = host.shadowRoot || host.attachShadow({ mode: "open" });
  root.innerHTML = `<link rel="stylesheet" href="/css/recordings.css">
  <style>
    .fgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px 14px;margin:8px 0 12px}
    .fgrid label,.flab{display:block;font-size:12px;color:var(--muted);margin-bottom:3px}
    .fgrid input,.fgrid textarea,.fgrid select,.helper input{width:100%;padding:7px 9px;border:1px solid var(--field);border-radius:8px;background:var(--panel);color:inherit;font:inherit}
    .fgrid .wide{grid-column:1/-1}
    .helper{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:6px}.helper>div{min-width:120px}
    .hint{font-size:13px;margin:6px 0 0;font-weight:700}.hint.good{color:var(--on)}.hint.ok{color:var(--muted)}.hint.warn{color:var(--ink)}.hint.bad{color:var(--warn)}
    .urls{display:grid;gap:8px}.url{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.url code{font-size:13px;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:6px 10px;word-break:break-all;flex:1;min-width:240px}
    .url b{min-width:9em;font-size:13px}
    .flow{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px;padding:0;list-style:none;font-size:13px}.flow li{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:2px 12px}
    .flow li+li::before{content:"→ ";color:var(--faint)}
    .rtbl td,.rtbl th{text-align:center}.rtbl th.opt,.rtbl td.opt{text-align:left;position:sticky;left:0;background:var(--panel);min-width:180px;white-space:normal}
    .rtbl tr.best td{background:var(--abg)}.rtbl tr.picked td{background:var(--onbg)}
    .tag{display:inline-block;font-size:11px;font-weight:800;border-radius:6px;padding:0 6px;margin-left:6px;background:#b45309;color:#fff;white-space:nowrap}.tag.dk{background:var(--on)}
    .mk{font-weight:800;font-size:15px}.mk.x{color:var(--faint)}
    .seg{display:inline-flex;border:1px solid var(--field);border-radius:8px;overflow:hidden;margin:0 0 8px}.seg button{border:0;background:var(--panel);padding:4px 12px;min-height:32px;cursor:pointer;font-size:13px}
    .seg button+button{border-left:1px solid var(--field)}.seg button[aria-pressed=true]{background:#b45309;color:#fff;font-weight:700}
    textarea.notice{width:100%;min-height:130px;padding:8px 10px;border:1px solid var(--field);border-radius:8px;background:var(--panel);color:inherit;font:inherit}
    .hid td{opacity:.55}
    details.ed{margin-top:16px}details.ed summary{cursor:pointer;font-weight:700;min-height:36px;display:flex;align-items:center}
  </style>
  <div class="top"><span class="tab" aria-current="page" style="cursor:default">調整くん</span><span class="grow"></span><span class="note-top" id="note-top"></span>
    <button class="btn sm pri" type="button" id="new">新規作成</button></div>
  <div class="wrap"><nav class="side" id="side" aria-label="状態"></nav><main id="main" tabindex="-1"><p class="lead">読み込んでいます…</p></main></div>
  <div class="undo" id="undo" hidden><span id="undo-t"></span><button type="button" id="undo-b">元に戻す</button></div>
  <div id="live" class="sr" aria-live="polite"></div>`;
  const $ = (s) => root.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const say = (t) => { $("#note-top").textContent = t; $("#live").textContent = ""; setTimeout(() => ($("#live").textContent = t), 30); };
  const errText = (r) => ERR[r.error] || `うまくいきませんでした（${r.error || r.status}）`;
  const tok = () => getToken();
  let L = null, F = "", cur = null, sortBy = "order", undoFn = null, undoTimer = null;

  function undo(text, fn) {
    undoFn = fn; $("#undo-t").textContent = text; $("#undo").hidden = false; say(text);
    clearTimeout(undoTimer); undoTimer = setTimeout(() => { $("#undo").hidden = true; undoFn = null; }, 8000);
  }
  $("#undo-b").addEventListener("click", async () => { const f = undoFn; $("#undo").hidden = true; undoFn = null; if (f) await f(); });
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); say(done); }
    catch (_) { say("コピーできませんでした。文字を選んでコピーしてください"); }
  }

  // ---------- 一覧 ----------
  async function load() {
    const r = await api("/api/admin/chousei" + (F ? "?status=" + F : ""), { token: tok() });
    if (!r.ok) { $("#main").innerHTML = `<p class="lead">${esc(errText(r))}</p>`; return; }
    L = r; cur = null; drawList();
  }
  function drawSide() {
    const c = L.counts || {};
    const btn = (label, n, v) => `<button type="button" data-st="${v}" ${F === v ? 'aria-current="page"' : ""}><span>${esc(label)}</span><span class="c">${n || 0}</span></button>`;
    $("#side").innerHTML = `<h4>状態</h4>${btn("すべて", L.total, "")}${btn(ST.open, c.open, "open")}${btn(ST.closed, c.closed, "closed")}${btn(ST.decided, c.decided, "decided")}<h4>そのほか</h4>${btn(ST.archived, c.archived, "archived")}`;
    $("#side").querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { F = b.dataset.st; load(); }));
  }
  function drawList() {
    drawSide();
    const rows = L.items.map((x) => `<tr class="rw" data-id="${esc(x.id)}" tabindex="0" aria-label="「${esc(x.title)}」の詳細を開く">
      <td class="nm">${esc(x.title)}${x.decided_label ? `<small>決定：${esc(x.decided_label)}</small>` : ""}</td>
      <td class="num">${x.options}</td><td class="num">${x.answers}</td>
      <td class="date">${esc(x.deadline_label || "なし")}</td>
      <td><span class="st ${x.status === "open" ? "on" : x.status === "decided" ? "on" : "off"}">${x.status === "decided" ? "✓ " : ""}${esc(x.status_label)}</span></td>
      <td class="date">${day(x.created_at)}</td></tr>`).join("");
    $("#main").innerHTML = `<h1>調整くん</h1>
      <p class="lead">日程の候補を出して、URL を送るだけで ○・△・× を集めます。答える人はログインも登録も要りません。</p>
      <ol class="flow" aria-label="使う流れ"><li>新規作成</li><li>回答用の URL を送る</li><li>○△× が集まる</li><li>この日に決定</li><li>案内文を送る</li></ol>
      ${L.items.length ? `<div class="tbl"><table><thead><tr><th>題名</th><th class="num">候補</th><th class="num">回答</th><th>締め切り</th><th>状態</th><th>作成日</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<p class="lead">${F ? "この状態の調整はありません。" : "まだ調整はありません。右上の「新規作成」から作れます。"}</p>`}`;
    $("#main").querySelectorAll("tr[data-id]").forEach((tr) => {
      tr.addEventListener("click", () => openDetail(tr.dataset.id));
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter") openDetail(tr.dataset.id); });
    });
  }

  // ---------- 入力欄（新規作成と編集で同じ） ----------
  function fields(x = {}) {
    const v = (k) => esc(x[k] ?? "");
    return `<div class="fgrid">
      <div class="wide"><label for="c-title">題名（必須）</label><input id="c-title" maxlength="120" value="${v("title")}" placeholder="例：12 月の打ち合わせ"></div>
      <div class="wide"><label for="c-memo">説明（任意・答える人に見えます）</label><textarea id="c-memo" rows="2" maxlength="1000" placeholder="例：1 時間ほど、Zoom で行います">${v("memo")}</textarea></div>
      <div class="wide"><label for="c-opts">候補日（必須・1 行に 1 つ）</label><textarea id="c-opts" rows="6" maxlength="2000" placeholder="12/10(水) 19:00〜20:00&#10;12/11(木) 10:00〜11:00">${v("options_text")}</textarea>
        <p class="hint" id="c-hint" aria-live="polite"></p>
        <div class="helper" role="group" aria-label="日付から候補を追加">
          <div><label class="flab" for="h-date">日付</label><input type="date" id="h-date"></div>
          <div><label class="flab" for="h-s">開始</label><input type="time" id="h-s" step="300"></div>
          <div><label class="flab" for="h-e">終了（任意）</label><input type="time" id="h-e" step="300"></div>
          <button class="btn sm" type="button" id="h-add">候補に追加</button>
        </div></div>
      <div><label for="c-deadline">回答の締め切り（任意・日本時間）</label><input type="datetime-local" id="c-deadline" value="${toLocal(x.deadline)}"></div>
      <div><label for="c-min">所要時間（分）</label><input id="c-min" inputmode="numeric" value="${x.minutes ?? 60}"><small class="flab" style="margin-top:3px">終了時刻の無い候補を、カレンダーに入れるときの長さ</small></div>
      <div class="wide"><label for="c-note">決定の案内に添える文（任意・場所や Zoom の URL など）</label><textarea id="c-note" rows="2" maxlength="500">${v("note")}</textarea></div>
      <div class="wide"><label class="chk" for="c-notify" style="display:flex;align-items:center;gap:8px;font-size:14px;color:inherit;min-height:32px"><input type="checkbox" id="c-notify" style="width:auto;min-width:18px;min-height:18px" ${x.notify === false ? "" : "checked"}> 回答が来たらメールで知らせる</label></div>
      <div class="wide"><label for="c-notify-to">通知の届く先（任意）</label><input id="c-notify-to" type="email" inputmode="email" autocomplete="email" value="${v("notify_to")}" placeholder="${esc(x.notify_to_effective ? "空なら：" + x.notify_to_effective : "空なら：作った人のメール")}"></div>
    </div>`;
  }
  function wireFields() {
    const upd = () => { const h = countHint(countLines($("#c-opts").value)); const p = $("#c-hint"); p.textContent = h.text; p.className = "hint " + h.level; };
    $("#c-opts").addEventListener("input", upd); upd();
    $("#h-add").addEventListener("click", () => {
      const d = $("#h-date").value;
      if (!d) { say("日付を選んでください"); $("#h-date").focus(); return; }
      const [y, m, dd] = d.split("-").map(Number), w = WEEK[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
      const s = $("#h-s").value, e = $("#h-e").value;
      const line = `${m}/${dd}(${w})${s ? " " + s : ""}${s && e ? "〜" + e : ""}`;
      const ta = $("#c-opts"); ta.value = (ta.value.replace(/\s+$/, "") ? ta.value.replace(/\s+$/, "") + "\n" : "") + line;
      upd(); say(`「${line}」を候補に追加しました`); $("#h-date").focus();
    });
  }
  const readFields = () => ({ title: $("#c-title").value, memo: $("#c-memo").value, options_text: $("#c-opts").value, deadline: $("#c-deadline").value, minutes: $("#c-min").value, note: $("#c-note").value, notify: $("#c-notify").checked, notify_to: $("#c-notify-to").value });
  const FIELD_OF = { need_title: "#c-title", need_options: "#c-opts", too_many_options: "#c-opts", decided_option_removed: "#c-opts", bad_deadline: "#c-deadline", bad_minutes: "#c-min", bad_notify_to: "#c-notify-to" };
  const focusErr = (r) => { const f = FIELD_OF[r.error]; if (f && $(f)) $(f).focus(); };

  function openNew() {
    cur = null;
    $("#main").innerHTML = `<p><button class="btn sm" type="button" id="back">← 一覧へ</button></p><h1>新規作成</h1>
      <p class="lead">作ると「回答用の URL」が出ます。LINE やメールでその URL を送ってください。</p>
      <form id="cf">${fields({})}<div class="bar"><button class="btn sm pri" type="submit">作成</button><span class="lead" style="margin:0">⌘／Ctrl＋Enter でも作成できます</span></div></form>`;
    $("#back").addEventListener("click", load);
    wireFields();
    $("#c-title").focus();
    const send = async () => {
      const r = await api("/api/admin/chousei", { method: "POST", token: tok(), body: readFields() });
      if (!r.ok) { say(errText(r)); focusErr(r); return; }
      say("作成しました。回答用の URL を送ってください"); openDetail(r.id);
    };
    $("#cf").addEventListener("submit", (e) => { e.preventDefault(); send(); });
    $("#cf").addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
      if (e.metaKey || e.ctrlKey) { e.preventDefault(); send(); return; }
      if (e.target.tagName === "INPUT") e.preventDefault();
    });
  }

  // ---------- 詳細 ----------
  // 主催者用の住所から直接開いたときも、左の状態の数を出す
  async function ensureSide() {
    if (L) return;
    const r = await api("/api/admin/chousei" + (F ? "?status=" + F : ""), { token: tok() });
    if (r.ok) { L = r; drawSide(); }
  }
  async function openDetail(id) {
    ensureSide();
    const r = await api("/api/admin/chousei/one?id=" + encodeURIComponent(id), { token: tok() });
    if (!r.ok) { say(errText(r)); if (!L) load(); return; }
    cur = r; drawDetail();
  }
  function resultTable(x) {
    const people = x.answers.filter((a) => !a.hidden);
    const list = x.options.slice();
    if (sortBy === "o") list.sort((a, b) => (x.counts[b.id].o - x.counts[a.id].o) || (x.counts[b.id].t - x.counts[a.id].t));
    const canDecide = x.status !== "archived";
    const body = list.map((o) => {
      const c = x.counts[o.id], best = x.best.includes(o.id), picked = x.decided && x.decided.id === o.id;
      return `<tr class="${picked ? "picked" : best ? "best" : ""}"><td class="opt">${esc(o.label)}${picked ? '<span class="tag dk">✓ 決定</span>' : best ? '<span class="tag">◎ ○が最多</span>' : ""}</td>
        <td class="num">${c.o}</td><td class="num">${c.t}</td><td class="num">${c.x}</td>
        ${people.map((a) => { const m = a.marks[o.id]; return `<td><span class="mk ${m || ""}" aria-label="${esc(a.name)}：${m ? MKN[m] : "未回答"}">${m ? MK[m] : "－"}</span></td>`; }).join("")}
        <td style="white-space:nowrap">${picked ? "" : canDecide ? `<button class="btn sm${best ? " pri" : ""}" type="button" data-decide="${esc(o.id)}" aria-label="「${esc(o.label)}」に決定">この日に決定</button>` : ""}</td></tr>`;
    }).join("");
    return `<div class="seg" role="group" aria-label="並べ方"><button type="button" data-sort="order" aria-pressed="${sortBy === "order"}">候補の順</button><button type="button" data-sort="o" aria-pressed="${sortBy === "o"}">○が多い順</button></div>
      <div class="tbl rtbl"><table><thead><tr><th class="opt">候補日</th><th>○</th><th>△</th><th>×</th>${people.map((a) => `<th>${esc(a.name)}</th>`).join("")}<th><span class="sr">決定</span></th></tr></thead><tbody>${body}</tbody></table></div>`;
  }
  function drawDetail() {
    const x = cur;
    const ans = x.answers.map((a) => `<tr class="${a.hidden ? "hid" : ""}"><td class="nm">${esc(a.name)}${a.hidden ? "<small>非表示（答える画面に出ていません）</small>" : ""}</td>
      <td>${esc(a.comment)}</td><td class="date">${day(a.updated_at)} ${new Date(a.updated_at).toTimeString().slice(0, 5)}</td>
      <td style="text-align:right"><button class="btn sm" type="button" data-hide="${esc(a.id)}" data-on="${a.hidden ? "0" : "1"}" aria-label="${esc(a.name)} さんの回答を${a.hidden ? "表示に戻す" : "非表示にする"}">${a.hidden ? "表示に戻す" : "非表示にする"}</button></td></tr>`).join("");
    $("#main").innerHTML = `<p><button class="btn sm" type="button" id="back">← 一覧へ</button></p>
      <h1>${esc(x.title)}</h1>
      <p class="lead"><span class="st ${x.status === "open" || x.status === "decided" ? "on" : "off"}">${x.status === "decided" ? "✓ " : ""}${esc(x.status_label)}</span>
        ${x.deadline_label ? `・回答の締め切り ${esc(x.deadline_label)}` : "・締め切りなし"}・回答 ${x.answers.filter((a) => !a.hidden).length} 人・作成 ${day(x.created_at)}</p>
      <div class="card"><div class="urls">
        <div class="url"><b>回答用の URL</b><code>${esc(x.url)}</code><button class="btn sm pri" type="button" id="cp-url">コピー</button><a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener">別タブで開く ↗</a></div>
        <div class="url"><b>主催者用の URL</b><code>${esc(x.admin_url)}</code><button class="btn sm" type="button" id="cp-admin">コピー</button></div>
        <p style="margin:0">${x.notify ? `回答が来たら <b>${esc(x.notify_to_effective || "（届く先がありません）")}</b> にメールが届きます。` : "回答のメール通知はオフです（設定を編集で切り替え）。"}</p>
        <p style="margin:0">回答用の URL を LINE やメールで送ってください。主催者用の URL はこの画面で、マーケくんにログインした人だけが開けます。スマホでも同じ画面です。</p>
      </div></div>
      ${x.decided ? `<h3>決定</h3><div class="card"><p style="color:inherit;font-size:16px;font-weight:800;margin:0 0 6px">✓ ${esc(x.decided.label)}</p>
        <p>回答用の URL は、決定の表示と「カレンダーに追加」のボタンに変わっています。下の案内文を送ってください（ここで直してからコピーできます）。</p>
        <textarea class="notice" id="notice" aria-label="案内文">${esc(x.notice)}</textarea>
        <div class="bar" style="margin-top:8px"><button class="btn sm pri" type="button" id="cp-notice">案内文をコピー</button><button class="btn sm" type="button" id="undecide">決定を取り消す</button></div></div>` : ""}
      <h3>${x.decided ? "みなさんの回答" : "回答の一覧"}</h3>
      ${x.options.length ? resultTable(x) : ""}
      ${x.answers.length ? `<h3>回答した人</h3><div class="tbl"><table><thead><tr><th>名前</th><th>コメント</th><th>回答日時</th><th></th></tr></thead><tbody>${ans}</tbody></table></div>` : '<p class="lead">まだ回答はありません。</p>'}
      <details class="ed"><summary>設定を編集 ▼</summary><form id="ef">${fields(x)}<div class="bar"><button class="btn sm pri" type="submit">保存</button></div></form></details>
      <div class="bar" style="margin-top:16px">${x.archived ? '<button class="btn sm" type="button" id="unarch">一覧に戻す</button>' : '<button class="btn sm" type="button" id="arch">しまう</button>'}</div>`;
    $("#back").addEventListener("click", load);
    $("#cp-url").addEventListener("click", () => copy(x.url, "回答用の URL をコピーしました"));
    $("#cp-admin").addEventListener("click", () => copy(x.admin_url, "主催者用の URL をコピーしました"));
    if ($("#cp-notice")) $("#cp-notice").addEventListener("click", () => copy($("#notice").value, "案内文をコピーしました"));
    if ($("#undecide")) $("#undecide").addEventListener("click", async () => {
      const prev = x.decided.id;
      const r = await api("/api/admin/chousei/decide", { method: "POST", token: tok(), body: { id: x.id, option_id: null } });
      if (!r.ok) { say(errText(r)); return; }
      await openDetail(x.id);
      undo("決定を取り消しました（回答の受付に戻りました）", async () => { await api("/api/admin/chousei/decide", { method: "POST", token: tok(), body: { id: x.id, option_id: prev } }); await openDetail(x.id); say("決定を戻しました"); });
    });
    $("#main").querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => { sortBy = b.dataset.sort; drawDetail(); const f = $(`[data-sort="${sortBy}"]`); if (f) f.focus(); }));
    $("#main").querySelectorAll("[data-decide]").forEach((b) => b.addEventListener("click", async () => {
      const prev = x.decided ? x.decided.id : null;
      const r = await api("/api/admin/chousei/decide", { method: "POST", token: tok(), body: { id: x.id, option_id: b.dataset.decide } });
      if (!r.ok) { say(errText(r)); return; }
      await openDetail(x.id);
      undo(`「${r.decided}」に決定しました`, async () => { await api("/api/admin/chousei/decide", { method: "POST", token: tok(), body: { id: x.id, option_id: prev } }); await openDetail(x.id); say("決定を元に戻しました"); });
      const n = $("#notice"); if (n) n.focus();
    }));
    $("#main").querySelectorAll("[data-hide]").forEach((b) => b.addEventListener("click", async () => {
      const on = b.dataset.on === "1", aid = b.dataset.hide;
      const r = await api("/api/admin/chousei/answer-hide", { method: "POST", token: tok(), body: { answer_id: aid, hidden: on } });
      if (!r.ok) { say(errText(r)); return; }
      await openDetail(x.id);
      if (on) undo("回答を非表示にしました", async () => { await api("/api/admin/chousei/answer-hide", { method: "POST", token: tok(), body: { answer_id: aid, hidden: false } }); await openDetail(x.id); say("回答を表示に戻しました"); });
      else say("回答を表示に戻しました");
    }));
    wireFields();
    $("#ef").addEventListener("submit", async (e) => {
      e.preventDefault();
      const r = await api("/api/admin/chousei/save", { method: "POST", token: tok(), body: { id: x.id, ...readFields() } });
      if (!r.ok) { say(errText(r)); focusErr(r); return; }
      await openDetail(x.id); say("設定を保存しました");
    });
    const arch = async (on) => {
      const r = await api("/api/admin/chousei/archive", { method: "POST", token: tok(), body: { id: x.id, archived: on } });
      if (!r.ok) { say(errText(r)); return; }
      if (on) { await load(); undo("しまいました（回答用の URL は開けなくなります）", async () => { await api("/api/admin/chousei/archive", { method: "POST", token: tok(), body: { id: x.id, archived: false } }); await openDetail(x.id); say("一覧に戻しました"); }); }
      else { await openDetail(x.id); say("一覧に戻しました"); }
    };
    if ($("#arch")) $("#arch").addEventListener("click", () => arch(true));
    if ($("#unarch")) $("#unarch").addEventListener("click", () => arch(false));
  }

  $("#new").addEventListener("click", openNew);
  return {
    // id を渡すと、その調整の詳細を開く（/admin#chousei/<番号>）
    open: (id) => (id ? openDetail(id) : load()),
  };
}
