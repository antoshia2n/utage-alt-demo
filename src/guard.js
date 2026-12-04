// B の便 3：AI（MCP）の道具ごとの権限（自動・承認・禁止）と、承認待ちの台帳。
// 権限の表は b_permissions、承認待ちは b_approvals（本番の置き場だけにある。デモの置き場では今までどおり全部「自動」）。
// AI は自分の権限を変えられない：権限を変える道具は MCP に出さず、シアニン用の画面（b_admins のメールで入る）だけが変える。
// 権限の変更・承認・却下は b_inbound_log に「誰がやったか」付きで 1 件ずつ残す。
// 承認の形は Pay-kun の「承認を頼む」に合わせる：AI は承認待ちを作って URL を返す → Naoki が画面で中身を見て「承認して実行」。

export const MODES = ["auto", "approve", "deny"];

// 便 8d から：表に行が無い道具のうち、下の一覧にあるものは、最初に使うとき（または権限の一覧を開いたとき）にこの値で表へ入れる。
// 新しい道具の最初の値は、プルリクの中のこの一覧で決まり、Naoki の Merge で入る（SQL Editor に貼る手を減らすため）。入れたあとは画面で変えられる。
// 一覧に無い道具は今までどおり「禁止」。表にある行は上書きしない。
// （以前の決まり）表に行が無い道具は「禁止」。新しい道具を足したら、ここと SQL（b3_permissions.sql・b4_products.sql・b5_delivery.sql・b6a_learn.sql・b6b_bridge.sql・b7a_settings.sql・b8c_plan.sql）の最初の値を両方足す
export const DEFAULT_MODES = {
  find_person: "auto", get_timeline: "auto", stats: "auto",
  list_rooms: "auto", get_room: "auto", list_consults: "auto", list_seminars: "auto",
  list_approvals: "auto", get_approval: "auto", list_permissions: "auto",
  send_seminar_reminder: "auto",
  // 録画（2026-11-06）：リンクを出す・止める・名前を直すは Naoki の手元の整理で、人へは届かない（渡すのは Naoki）
  // 実績の便 3（2026-11-13）：実績の棚は Naoki の手元の整理で、人へは届かない（外へ出すのは Naoki）
  find_results: "auto", get_result: "auto", add_result_link: "auto", add_result_image: "auto", resort_results_inbox: "auto", fix_result: "auto",
  list_recordings: "auto", issue_recording_link: "auto", set_recording_link: "auto", set_recording_meta: "auto", edit_recording_label: "auto", suggest_recording_kai: "auto", recording_site_places: "auto", put_recording_in_site: "auto", set_recording_route: "auto", recording_route_settings: "auto", set_recording_route_settings: "auto", run_recording_route: "auto", recording_week_check: "auto", set_recording_thumb: "auto", recording_transcript: "auto",
  // ジャンルの仕分け（2026-11-15）：一覧と AI の案は手元だけ。承認は生徒の教材が変わるので「承認」
  site_genres: "auto", suggest_site_genres: "auto", approve_site_genres: "approve",
  send_email: "approve", return_correction: "approve", set_deal_stage: "approve",
  set_note_member: "approve", send_seminar_archive: "approve",
  list_products: "auto", set_product: "approve",
  // 便 12c：継続課金の一覧は自動、解約は承認（UnivaPay の課金を永久に止めるため）
  list_subscriptions: "auto", cancel_subscription: "approve",
  // 決済受け口 便 1：今の定期の引き継ぎは承認（売上管理を書き、権利を合わせ直すため）
  takeover_subscriptions: "approve",
  preview_audience: "auto", list_broadcasts: "auto", draft_broadcast: "auto", cancel_broadcast: "auto", list_steps: "auto",
  queue_broadcast: "approve", set_step: "approve",
  list_lessons: "auto", list_corrections: "auto",
  get_meetings: "auto", list_tables: "auto",
  get_community_link: "auto", set_community_link: "approve",
  // 便 14a：LINE の受け口
  get_line_settings: "auto", list_line_inbound: "auto", set_line_forward: "approve", get_line_invite: "auto", get_ai_draft: "auto", put_ai_draft: "auto", set_line_invite: "approve",
  // 便 14b：LINE で送る
  list_line_friends: "auto", get_line_quota: "auto", send_line: "approve",
  // 便 L2：自動応答。読む・下書きを作る・直すは自動（まだ返さない）。有効にする・テンプレートを直すは承認（友だちに届く文が変わる）
  list_line_replies: "auto", save_line_reply: "auto", set_line_reply_active: "approve", list_line_templates: "auto", save_line_template: "approve",
  // 便 L3：リッチメニューを読むだけ
  list_line_richmenus: "auto",
  // メディアの便 M1：棚を読む・写す・スライドのリンク・名前を直すは自動（人へは届かない）。消すのは承認（ファイルが戻らない）
  get_web: "auto", set_web_look: "approve", save_web_part: "approve", get_site_home: "auto", save_site_home: "approve", get_blog: "auto", list_blog_sources: "auto", copy_to_blog: "auto", save_blog_post: "approve", // 便 S1・S2：公開サイトの見た目と部品（読者の画面が変わるものは承認）
  // 契約の便 1（ShiaSign）：台帳を読む・入れる・直す・状態・確かめは自動（人へは届かない）。しまうのは承認
  list_contracts: "auto", get_contract: "auto", create_contract: "auto", save_contract: "auto", set_contract_status: "auto", add_contract_doc_link: "auto", verify_contract_file: "auto", archive_contract: "approve",
  // 調整くん（2026-12-03）：作る・編集は相手へ何も届かないので自動。決定は相手の見る画面が変わるので承認
  list_chousei: "auto", get_chousei: "auto", create_chousei: "auto", save_chousei: "auto", decide_chousei: "approve",
  // 契約の便 2：署名の依頼は承認（外の人にメールが届く）。取り消しは自動
  request_contract_signature: "approve", cancel_contract_signature: "auto",
  // 契約の便 3：履歴を読む・更新・解約は自動（台帳の中だけで、人へは届かない）
  get_contract_history: "auto", renew_contract: "auto", cancel_contract: "auto",
  list_media: "auto", import_utage_media: "auto", media_import_status: "auto", add_media_slide: "auto", save_media: "auto", remove_media: "approve",
  list_media_links: "auto", create_media_link: "approve", stop_media_link: "auto",
  // 便 16a：UTAGE の取り込みの様子
  get_utage_import: "auto",
  list_campaigns: "auto", get_blueprint: "auto", create_campaign: "auto", set_part_campaign: "auto",
  archive_campaign: "approve",
  // 便 8g-3：一言の下書きは動かない下書きだけを作るので自動（動かすのは set_step の承認）
  draft_flow: "auto",
  // 便 8g-4：読む・テンプレの保存・下書きを作るのは自動（何も動かない）。ブロックをまとめて動かすのは承認
  list_blocks: "auto", list_templates: "auto", save_template: "auto", use_template: "auto", copy_campaign: "auto", publish_block: "approve",
  get_mail_settings: "auto", set_mail_settings: "approve",
  // マーケくん便 4：フォルダは置き場だけ（何も動かない）なので自動
  list_folders: "auto", save_folder: "auto", set_folder: "auto",
  get_tidy_plan: "auto", apply_tidy: "approve", list_changes: "auto", undo_change: "approve",
  // 便 8e：ラベルを読むのは自動、人の行を変える手のラベルは承認（B の原則 3 の最初の値に合わせる）
  get_labels: "auto", add_label: "approve", remove_label: "approve",
  // 便 11a：項目とフォームを読む・項目を足すのは自動（何も送らない）。フォームを作る・公開するのは承認（外の人が見る面のため）
  list_fields: "auto", set_field: "auto", list_forms: "auto", list_answers: "auto", set_form: "approve",
  // 便 8f-1：読むのは自動、カレンダーの非公開 URL を変えるのは承認
  get_today: "auto", get_stage_board: "auto", set_calendar_url: "approve",
  // 便 8f-3：生徒へのメッセージは承認（添削の返信と同じ）、Naoki への通知と端末の一覧は自動
  send_chat: "approve", notify_naoki: "auto",
  // チャットの便 C1：読む・探す・メモ・後で・メモとして転送・タスクへは自動（生徒へは何も届かない）。生徒へ送るのは今までどおり send_chat の承認
  get_chat: "auto", list_chats: "auto", search_chats: "auto", add_chat_note: "auto", set_chat_later: "auto", forward_chat: "auto", add_chat_task: "auto",
  // チャットの便 C2a：フォルダ・資料・顧客管理に残すも自動（生徒へは何も届かない）
  save_chat_folder: "auto", set_chat_folder: "auto", keep_chat_item: "auto",
  // C2a-2：LINE の友だちと結ぶのは承認（人違いだと別の人に LINE が届く）。画面からは Naoki 本人なので承認なし
  link_chat_line: "approve",
  // C2b：グループを読む・作る・直すは自動（作っただけでは知らせない）。送るのは生徒に届くので承認
  get_chat_group: "auto", set_nickname: "auto", save_chat_group: "auto", send_chat_group: "approve",
  // 目標達成くん 6 便目：生徒の画面に出るので承認
  set_goal_draft: "approve", get_push_status: "auto",
  // 版と入口の守りを読むだけ（統括 2026-10-11 の決め 2）
  get_health: "auto",
  // 便 8g-2：紹介の集計を読むのは自動、払った記録はお金の記録なので承認
  list_referrals: "auto", mark_referral_paid: "approve",
  // 便 12a：ページ。読む・依頼を読む・下書きを置く・経路を数えるのは自動（外の人には何も見えない）。公開と止めるのは承認
  list_pages: "auto", get_page: "auto", list_page_requests: "auto", get_page_request: "auto", save_page_draft: "auto", list_routes: "auto",
  publish_page: "approve", set_page_close: "approve", create_page_request: "auto",
  // 便 13：セミナーの回を読むのは自動。回を作る・知らせを足す・いま送るは承認（申込者へ届くもの・外から申し込める回が増えるため）
  get_seminar: "auto", set_seminar: "approve", set_seminar_notice: "approve", send_seminar_notice: "approve",
  // 便 13b：予約の種類を読む・空き時間を見るのは自動。種類を作る・直すのは承認（外から予約できる枠が増えるため）
  list_booking_types: "auto", get_booking_type: "auto", get_booking_slots: "auto", set_booking_type: "approve",
  // 2026-11-06 画面だけだった機能を AI からも（Naoki OK）：読む・下書き・自分への試しは自動。生徒や外の人に見える・届く・権利が動くものは承認
  list_booking_templates: "auto", save_booking_template: "approve", test_booking_template: "auto",
  list_staff: "auto", save_staff: "approve", check_staff_calendar: "auto",
  get_mypage: "auto", save_mypage_draft: "auto", publish_mypage: "approve", set_site_look: "approve",
  list_news: "auto", save_news: "approve",
  list_invites: "auto", save_invite: "approve", set_workspace_member: "approve",
  list_app_access: "auto", set_app_access: "approve", test_push: "auto",
  list_entitlement_keys: "auto", set_entitlement: "approve", get_person_values: "auto",
  get_site: "auto", save_site: "approve",
};

// 権限を問わず通す道具（承認待ちを見るための道具が承認待ちになると回らないため）
const ALWAYS = new Set(["list_approvals", "get_approval", "list_permissions"]);

const APPROVAL_STATUS = ["pending", "approved", "rejected", "expired", "failed"];

export function makeGuard(h) {
  const { db, logInbound } = h;

  // 一覧にあって表に無い道具を、一覧の値で表へ入れる（ある行は触らない）
  async function seedDefaults(env, only) {
    const have = new Set((await db(env, "GET", "b_permissions?select=tool")).map((r) => r.tool));
    const missing = Object.keys(DEFAULT_MODES).filter((t) => !have.has(t) && (!only || t === only));
    if (!missing.length) return [];
    await db(env, "POST", "b_permissions?on_conflict=tool",
      missing.map((tool) => ({ tool, mode: DEFAULT_MODES[tool], note: "最初の値（コードの一覧）", updated_at: new Date().toISOString(), updated_by: "default" })),
      "resolution=ignore-duplicates,return=minimal");
    await logInbound(env, "permission_default", { tools: missing.map((t) => ({ tool: t, mode: DEFAULT_MODES[t] })) }, { ok: true }, 200);
    return missing;
  }

  async function modeOf(env, tool) {
    if (ALWAYS.has(tool)) return "auto";
    const rows = await db(env, "GET", `b_permissions?select=mode&tool=eq.${encodeURIComponent(tool)}`);
    if (rows.length) return rows[0].mode;
    if (DEFAULT_MODES[tool]) { await seedDefaults(env, tool); return DEFAULT_MODES[tool]; }
    return "deny";
  }

  async function listPermissions(env) {
    await seedDefaults(env);
    const rows = await db(env, "GET", "b_permissions?select=tool,mode,note,updated_at,updated_by&order=tool.asc");
    return { ok: true, count: rows.length, permissions: rows, unknown_tool_mode: "deny" };
  }

  async function setPermission(env, { tool, mode }, adminEmail) {
    if (!/^[a-z_]{2,40}$/.test(String(tool || ""))) return { ok: false, error: "bad_tool" };
    if (!MODES.includes(mode)) return { ok: false, error: "bad_mode" };
    const before = await db(env, "GET", `b_permissions?select=mode&tool=eq.${tool}`);
    await db(env, "POST", "b_permissions?on_conflict=tool",
      [{ tool, mode, updated_at: new Date().toISOString(), updated_by: adminEmail }], "resolution=merge-duplicates,return=minimal");
    await logInbound(env, "permission", { tool, from: before.length ? before[0].mode : null, to: mode, by: adminEmail }, { ok: true }, 200);
    return { ok: true, tool, mode };
  }

  async function requestApproval(env, tool, args, origin) {
    const [row] = await db(env, "POST", "b_approvals",
      [{ tool, args: args || {}, requested_by: "mcp" }], "return=representation");
    await logInbound(env, "approval", { action: "requested", id: row.id, tool }, { ok: true }, 200);
    return {
      ok: true,
      pending_approval: true,
      approval_id: row.id,
      // 承認の画面は Naoki がログインしている住所（lab.shia2n.jp）で開く。呼ばれた住所（workers.dev）だとログイン画面になり押せない（2026-11-15）
      approval_url: `${env.PUBLIC_ORIGIN || origin}/admin#approval/${row.id}`,
      expires_at: row.expires_at,
      note: "この道具は承認が要る。Naoki が画面で「承認して実行」を押すまで実行されない。approval_url を Naoki に渡して待つこと",
    };
  }

  function shape(r) {
    const expired = r.status === "pending" && new Date(r.expires_at).getTime() < Date.now();
    return { ...r, status: expired ? "expired" : r.status };
  }

  async function listApprovals(env, { status = "pending", limit = 50 } = {}) {
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    let q = `b_approvals?select=*&order=created_at.desc&limit=${lim}`;
    if (status && status !== "all") {
      if (!APPROVAL_STATUS.includes(status)) return { ok: false, error: "bad_status" };
      q += `&status=eq.${status === "expired" ? "pending" : status}`;
    }
    let rows = (await db(env, "GET", q)).map(shape);
    if (status && status !== "all") rows = rows.filter((r) => r.status === status);
    return { ok: true, count: rows.length, approvals: rows };
  }

  async function getApproval(env, { approval_id }) {
    if (!/^[0-9a-f-]{36}$/i.test(String(approval_id || ""))) return { ok: false, error: "bad_approval_id" };
    const [row] = await db(env, "GET", `b_approvals?select=*&id=eq.${approval_id}`);
    if (!row) return { ok: true, found: false };
    return { ok: true, found: true, approval: shape(row) };
  }

  // 承認なら、頼まれたときの中身のまま道具を実行する（実行は AI の操作として actor=mcp で残る）
  async function decide(env, { approval_id, decision }, adminEmail, run) {
    if (!["approve", "reject"].includes(decision)) return { ok: false, error: "bad_decision" };
    const g = await getApproval(env, { approval_id });
    if (!g.ok || !g.found) return { ok: false, error: "not_found" };
    const a = g.approval;
    if (a.status !== "pending") return { ok: false, error: "already_" + a.status };
    // 先に印を付けて、2 回押しても 2 回実行されないようにする（pending の行だけが変わる）
    const nextStatus = decision === "approve" ? "approved" : "rejected";
    const claimed = await db(env, "PATCH", `b_approvals?id=eq.${a.id}&status=eq.pending`,
      { status: nextStatus, decided_at: new Date().toISOString(), decided_by: adminEmail }, "return=representation");
    if (claimed.length === 0) return { ok: false, error: "already_decided" };
    let result = null;
    if (decision === "approve") {
      try { result = await run(a.tool, a.args || {}); }
      catch (e) { result = { ok: false, error: "failed", detail: String(e.message).slice(0, 300) }; }
      await db(env, "PATCH", `b_approvals?id=eq.${a.id}`,
        { status: result && result.ok === false ? "failed" : "approved", result }, "return=minimal");
    }
    await logInbound(env, "approval", { action: decision, id: a.id, tool: a.tool, by: adminEmail },
      { ok: !(result && result.ok === false) }, 200);
    return { ok: true, approval_id: a.id, status: decision === "approve" ? (result && result.ok === false ? "failed" : "approved") : "rejected", result };
  }

  async function aiLog(env, { limit = 100 } = {}) {
    const lim = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 300);
    const rows = await db(env, "GET", `inbound_log?select=id,channel,request,response,status,at&channel=in.(mcp,approval,permission)&order=at.desc&limit=${lim}`);
    return { ok: true, count: rows.length, items: rows };
  }

  return { modeOf, listPermissions, setPermission, requestApproval, listApprovals, getApproval, decide, aiLog, ALWAYS };
}
