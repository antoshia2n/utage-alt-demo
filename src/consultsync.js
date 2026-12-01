// 個別相談の予約 → コンサルマネージャーの一覧（表 ic_persons）へ 1 行足す（2026-12-01 Naoki OK・依頼書「マーケくんで個別相談の予約が入ったら、コンサルマネージャーの一覧に自動で足す」）
//   予約メニューの after_actions に ic_person が入っているときだけ動く（予約メニューの画面のスイッチ）。
//   入れる値：名前・メール・状態＝ZOOM予定・初回日付＝予約の日（日本時間）・月＝0 始まり（12 月＝11）・経由＝マーケくん。
//   同じメール（大文字小文字は見ない・しまった人も含む）がもう一覧にいれば足さない（手で足した人と二重にしない）。
//   予約 1 件ごとに結果（added＝足した／exists＝もういた／failed＝失敗と理由）を控え inbound_log の channel consult_manager に残し、
//   list_consults の各予約の consult_manager に出す（道具 1 回で確かめられる）。取り消しても一覧からは消さない（段階の行き来は作らない）。

export const IC_STATUS = "ZOOM予定";
export const IC_SOURCE = "マーケくん";
const JST = 9 * 3600e3;

// 予約の時刻（UTC の ISO）→ 初回日付と月（日本時間）
export function icDates(slotIso) {
  const d = new Date(Date.parse(slotIso) + JST);
  return { first_date: d.toISOString().slice(0, 10), month_joined: d.getUTCMonth() };
}

export function icRow({ name, email, slot }) {
  const mail = String(email || "").trim();
  const nm = String(name || "").trim() || mail.split("@")[0] || "名前なし";
  return { name: nm.slice(0, 200), email: mail, status: IC_STATUS, source: IC_SOURCE, ...icDates(slot) };
}

export function makeConsultSync({ db, logInbound }) {
  // 1 人を足す。戻り値は { result: "added"|"exists"|"failed", id?, reason? }。失敗しても予約は止めない
  async function add(env, { customer_id, name, email, slot, type_slug }) {
    let out;
    try {
      const mail = String(email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) out = { result: "failed", reason: "no_email" };
      else if (!slot || Number.isNaN(Date.parse(slot))) out = { result: "failed", reason: "no_slot" };
      else {
        // ilike は _ を何でも 1 字として読むので、取ってきてから同じメールだけに絞る
        const rows = await db(env, "GET", `ic_persons?select=id,email&email=ilike.${encodeURIComponent(mail)}&limit=50`);
        const hit = (rows || []).find((r) => String(r.email || "").trim().toLowerCase() === mail);
        if (hit) out = { result: "exists", id: hit.id };
        else {
          const [row] = await db(env, "POST", "ic_persons", [icRow({ name, email: mail, slot })], "return=representation");
          out = row ? { result: "added", id: row.id } : { result: "failed", reason: "no_row" };
        }
      }
    } catch (e) {
      out = { result: "failed", reason: String((e && e.message) || e).slice(0, 300) };
    }
    if (logInbound) await logInbound(env, "consult_manager", { customer_id, slot, type_slug: type_slug || null }, out, out.result === "failed" ? 500 : 200);
    return out;
  }

  // 予約ごとの結果（customer_id|slot → 最後の結果）。読めなければ空
  async function results(env) {
    const rows = await db(env, "GET", "inbound_log?select=request,response,at&channel=eq.consult_manager&order=id.asc&limit=5000").catch(() => []);
    const map = {};
    for (const r of rows || []) {
      const q = r.request || {};
      if (!q.customer_id || !q.slot) continue;
      map[q.customer_id + "|" + q.slot] = { ...(r.response || {}), at: r.at };
    }
    return map;
  }

  return { add, results };
}
