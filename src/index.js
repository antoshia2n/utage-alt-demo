// utage-alt-demo — UTAGE の代わりのサイト兼アプリ（B）。本番の置き場は htzadzpckcpdrmpjvaut（便 2〜）。デモの置き場の分は架空のデータ
// 入口は 1 つ：シアニン用の画面（/api/admin/*）と AI（/mcp）が同じ処理（core）を呼ぶ。
// 表の読み書きはこの Worker だけが秘密の鍵で行う。ブラウザからは表に触れない。
// 便 2：添削ルーム（1 対 1）。やりとりは新しい表を作らず、出来事の記録（events）に積む。
//   correction_submitted … 生徒が出した文章と画像
//   correction_returned  … 原文・添削後・コメントの 3 欄で返したもの（reply_to で出した側を指す）
//   room_read            … どこまで読んだか（by：student / admin、upto：最後に読んだ出来事の番号）
// 画像は R2（IMAGES）に置き、ログインした本人とシアニンだけが読める。
// 便 3：決済（UnivaPay のテスト）とメール（Cloudflare Email Service）。中身は src/bin3.js。
// B の便 4：売る（商品の台帳・単発・定期・年払い・紹介用の価格）。中身は src/sell.js。権利の計算もこちらへ移した。
// B の便 5：届ける（ステップ配信・一斉配信・クリックの計測・送信元を温める・ログインのメール）。中身は src/deliver.js。
// B の便 6a：寄せる（見る側）。学ぶくんの本物の教材・公開の面・添削の振り返り・長文の指摘。中身は src/learn.js。
// B の便 6b：寄せる（裏側）。会員の権利を門番の表（member_entitlement）と 1 つにする・面談の記録を読む・表の目録。中身は src/bridge.js。
// B の便 7a：オプチャの招待リンクは会員とシアニンにだけ返す。リンクは表 b_settings の 1 行（key=community_url）に置き、
//   シアニン用の画面と AI の道具（set_community_link・承認が要る）で差し替える。ログイン無しの /api/config からは外した。
// B の便 8c：企画と設計図。部品の持ち主は b_campaign_parts、設計図は部品どうしのつながりから毎回組み立てる。中身は src/plan.js。
// B の便 7c-1：メールの送り元・表示名・返信先・誰に送るか（test／login／all）を表 b_settings に置く（Cloudflare の値から移した）。
//   変えるのはシアニン用の画面か、承認が要る AI の道具 set_mail_settings。中身は src/mailcfg.js。生徒に見える文と法定の頁を本物にした。
// B の便 8e：コネクタ（トリガー → セレクタ → アクション）・自動で付くラベル・Naoki への知らせ。表は増やさず b_steps を広げた。中身は src/connect.js と src/deliver.js。
// B の便 8f-1：シアニン用のホーム「今日の 1 枚」（Google カレンダーの予定・やること・段階ごとの人数）と段階のボード。表は増やさない。中身は src/today.js。
// B の便 8f-2：ホームの仕上げ。UTAGE のカレンダーを 2 つ目の読み元に・繰り返しの予定の形を広げた・タスクマスターの今日の分（shia2n-mcp の TaskmasterReader をサービスの結びで読む）。表は増やさない。
// B の便 8f-3：人の 1 枚（段階・ラベル・買ったもの・部屋の状態・時系列）とチャット、Naoki のスマホへの通知。表も Cloudflare の値も増やさない。
//   チャット … 添削ルームと同じ部屋に、出来事 room_chat（payload.from：student／cyanin）として積む。添削の未返信には数えない
//   通知     … Web Push。中身は src/push.js。知らせるのは、コネクタの「Naoki に知らせる」・生徒からのメッセージ・AI の承認待ち
// B の便 8g-1：生徒のスマホへの通知と、生徒のログインの確認コード。表も Cloudflare の値も増やさない。
//   購読 … 8f-3 と同じ出来事 push_subscribed／push_unsubscribed に aud=student を付けて積む（aud の無い古いものはシアニン用）
//   知らせるもの … シアニンからのメッセージ・添削が返ってきたこと（押すと生徒の画面の添削ルーム）
// B の便 12a：ページ作成。中身（HTML）は Claude が道具 save_page_draft で置き、Naoki が Lab OS で見て公開する。中身は src/pages.js。
//   公開のページは会員の画面と別の住所（PAGES_ORIGIN・lp.shia2n.jp）で出す。その住所ではページと /api/p/ の下だけを返し、ほかは何も返さない
//   ページの中の印（申込の枠・決済の枠・ボタン）に、B が /_lab/embed.js で中身を差し込む。見た・押したは b_page_hits と出来事に積む
//   経路（?r=名前）：初めて登録したときの経路を registered の payload.route に残し、自動ラベル「経路:名前」になる
// B の便 13：セミナーの回と知らせ（b_seminars・b_seminar_notices）。中身は src/seminars.js。本番の置き場ではこちらを使い、
//  回のフォームに答えた人が申込者になり、受付のメール・
//   開催の何分前の知らせ（定時の処理）・サンクスページへの移動が付く。申込者には自動のラベル「セミナー:題名」
// B の便 12b：売るページ。商品に「決済のあとに移るページ」（b_products.thanks_page_slug）を持たせ、決済が通ったらそこへ移す。
//   売るページ（目的 sale）と移る先のページはファネル構築のオファーの段に置く
// B の便 12c：カード会社の分割（単発の商品で回数をお客さんが選ぶ・決済の枠を埋め込む形）、回数を決めた分割（UnivaPay の回数指定の定期課金）、
//   継続課金の一覧と解約（UnivaPay の DELETE）、課金が失敗した人へのメール（kind=billing_failed）
// B の便 13b：個別相談の予約。予約の種類は b_booking_types、予約は今までどおり出来事 consult_booked。中身は src/booking.js。
//   空き時間は Naoki の Google カレンダーの予定を避けて出す。窓口はページの中の印 data-lab-part="booking:slug"（lp の住所・ログイン不要）

import { appChannel, serveApp } from "./channel.js";
import { makeBin3 } from "./bin3.js";
import { makeBin4 } from "./bin4.js";
import { makeConsultSync } from "./consultsync.js";
import { makeGuard } from "./guard.js";
import { makeSell } from "./sell.js";
import { makeDeliver } from "./deliver.js";
import { makeLearn, normalizeNotes, LESSON_ID_RE } from "./learn.js";
import { makeBridge, appAccess, memberWaiting, studentTier, siteOnly, PUBLISH_APPS } from "./bridge.js";
import { makePlan } from "./plan.js";
import { makeMailCfg } from "./mailcfg.js";
import { makeChanges } from "./changes.js";
import { makeConnect } from "./connect.js";
import { makeToday, stageOf } from "./today.js";
import { buildGuide, sayOf, makeExplain } from "./guide.js";
import { makeForms } from "./forms.js";
import { makePush } from "./push.js";
import { makeRefer } from "./refer.js";
import { makeBlocks } from "./blocks.js";
import { LANES } from "./plan.js";
import { makeSeminars } from "./seminars.js";
import { makeGcal } from "./gcal.js";
import { makeBooking } from "./booking.js";
import { makePages, EMBED_JS, personToken, readPersonToken, previewToken, readPreviewToken, readGateToken, siteToken, readSiteToken, siteCodeHash, SITE_TOKEN_TTL_MS, PURPOSES, ROUTE_RE as ROUTE_OK } from "./pages.js";
import { makeSiteLogin, siteLoginHtml, safeNext } from "./sitelogin.js";
import { makeSiteHome } from "./sitehome.js";
import { makeSiteChat, chatPageHtml } from "./sitechat.js";
import { kotobaPageHtml, KOTOBA_PATH } from "./kotoba.js";
import { makeWeb } from "./web.js";
import { makeBlog } from "./blog.js";
import { makeLessonQA, openLessonQuestions, QUESTION_MAX } from "./lessonqa.js";
import { roomNotices } from "./roomview.js";
import { makeLine, inviteOnFollow } from "./line.js";
import { makeFlow } from "./flow.js";
import { makeUtageImport } from "./utageimport.js";
import { makeSalesMark } from "./salesmark.js";
import { makeFolders } from "./folders.js";
import { makeStudents, applyNames } from "./students.js";
import { makeSite } from "./site.js";
import { makeGenres } from "./genres.js";
import { makeMypage, APP_URLS } from "./mypage.js";
import { makeInvite } from "./invite.js";
import { makeGoals } from "./goals.js";
import { mailText, mailHtml } from "./mailhtml.js";
import { makeXkMail } from "./xkmail.js";
import { makeNkMail } from "./nkmail.js";
import { makeNews, newsQuery } from "./news.js";
import { recordings } from "./recordings.js";
import { utageCopy } from "./utagecopy.js";
import { makeRecToken, handleRecPlay } from "./recplay.js";
import { makeMarks } from "./marks.js";
import { makeMedia } from "./media.js";
import { makeResults, MAX_UPLOAD as RESULTS_MAX } from "./results.js";
import { makeContracts } from "./contracts.js";
// 調整くん（2026-12-03）：調整さん風の日程調整。作る・決めるは /admin、答えるは公式サイトの /c/<token>
import { makeChousei, chouseiPageHtml } from "./chousei.js";
import { makeContractSign } from "./contractsign.js";
import { makeContractLife } from "./contractlife.js";
import { clientIp } from "./shield.js";
import { makeChat } from "./chat.js";
import { makeGroups } from "./groups.js";
import { makeNames } from "./names.js";
import { makeChatAi, AI_MODEL } from "./chatai.js";
import { makeShield, botSiteKey, botCheckOn, isPrivatePath, stripDetail, IP_LIMITS, EMAIL_LIMITS } from "./shield.js";

const VERSION = "0.95.0-bchouseimail";
const SOURCES = ["x", "note", "youtube", "direct", "other"];
const MEMBER_EVENT_TYPES = ["lesson_viewed", "announcement_opened"];
const ROOM_TYPES = ["correction_submitted", "correction_returned", "room_chat", "room_read"];
// 出来事の種類と中身から、どちらが出したか（生徒／シアニン）
const fromOf = (e) => e.type === "correction_submitted" ? "student" : e.type === "correction_returned" ? "cyanin" : (e.payload && e.payload.from === "student" ? "student" : "cyanin");
const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const TEXT_MAX = 8000;
const UUID_RE = /^[0-9a-f-]{36}$/i;

export default {
  async fetch(request, env, ctx) {
    env = withStore(env);
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      const res = await route(request, env, ctx, url, path);
      // 便 R1：外から誰でも呼べる口では、エラーの中身（detail）を外へ返さない。中身は受け口の記録（channel=error_detail）にだけ残す
      if (!isPrivatePath(path) && path.startsWith("/api/") && res.status >= 400) {
        return await stripDetail(res, (detail) => logInbound(env, "error_detail", { path, method: request.method, status: res.status }, { detail: String(detail).slice(0, 300) }, res.status));
      }
      return res;
    } catch (err) {
      const detail = String(err && err.message || err);
      // 便 R1：外には種類だけを返し、中身は記録にだけ残す（Naoki の画面と AI の窓口には今までどおり中身も返す）
      await logInbound(env, "error_detail", { path, method: request.method, status: 500 }, { detail: detail.slice(0, 300) }, 500);
      return json(isPrivatePath(path) ? { ok: false, error: "internal_error", detail } : { ok: false, error: "internal_error" }, 500);
    }
  },

  // 定時の処理（1 時間ごと）：添削が返って 1 時間読まれていない人へメールを 1 通
  async scheduled(event, env, ctx) {
    env = withStore(env);
    // 実績の便 2（2026-11-13）：5 分ごとの合図は、ドライブの「実績の受け箱」を取り込むだけ（毎時の処理は走らせない）
    if (event.cron === RESULTS_CRON) {
      ctx.waitUntil((async () => {
        if (missingConfig(env).length) return;
        try { const r = await results.drainDrive(env); if (r.taken || r.error) await logInbound(env, "results_drive", { cron: event.cron }, r, r.ok === false ? 500 : 200); }
        catch (e) { await logInbound(env, "results_drive", { cron: event.cron }, { ok: false, error: String(e.message).slice(0, 200) }, 500); }
      })());
      return;
    }
    ctx.waitUntil((async () => {
      if (missingConfig(env).length) return;
      try {
        const r = await bin3.remindUnread(env, roomEvents, roomState);
        // 便 13：表のセミナーの知らせ
        const s = await seminars.run(env);
        const bk = await booking.run(env); // 便 13b：個別相談の前日の知らせ
        const d = await deliver.run(env);
        await logInbound(env, "cron", { cron: event.cron }, { room: r, seminars: s, booking: bk, deliver: d }, 200);
        // 便 16a：UTAGE の読者と予約者の取り込み（失敗しても上の処理には響かない。結果は utage_import の記録）
        await utageImport.run(env);
        // メディアの便 M1：UTAGE の置き場から写す待ちを写す（1 回に 60 個まで）
        const md = await media.drain(env, { limit: 60, budgetMs: 600000 });
        if (md.copied || md.failed) await logInbound(env, "media_drain", { cron: event.cron }, md, 200);
        // 出し先のスイッチ（2026-11-12）：「会員サイトに入れる」がオンの録画を下書きで入れ、Naoki にメールで知らせる
        // 契約の便 3：9 時台（日本時間）に契約の終了日を見る（30 日前の通知・自動更新・期間満了）
        try { await contractLife.daily(env); } catch (e) { await logInbound(env, "contract_daily", {}, { ok: false, error: String(e.message).slice(0, 200) }, 500); }
        const rt = await recordings.routeRun(env, site, connect.notifyAdmins);
        try { await xkMail.run(env); } catch (e) { await logInbound(env, "xk_mail", {}, { ok: false, error: String(e.message).slice(0, 200) }, 500); }
        try { await nkMail.run(env); } catch (e) { await logInbound(env, "nk_mail", {}, { ok: false, error: String(e.message).slice(0, 200) }, 500); }
        if (rt.put || rt.already || rt.failed || rt.ok === false) await logInbound(env, "recording_route", { cron: event.cron }, rt, rt.ok === false ? 500 : 200);
        // ジャンルの仕分け（2026-11-15）：会員サイトに入った新しいセミナーに、毎時 AI がジャンルの案を付ける（承認は Naoki）
        try { const gs = await genres.suggest(env, 6); if (gs.made || gs.failed) await logInbound(env, "site_genres", { cron: event.cron }, gs, 200); }
        catch (e) { await logInbound(env, "site_genres", {}, { ok: false, error: String(e.message).slice(0, 200) }, 500); }
        // 毎週の確認（2026-11-15）：日曜の 20 時台に、録画が 2 か所にそろったかを Naoki へメールで 1 通
        try { const wk = await recordings.weeklyMail(env, connect.notifyAdmins); if (!wk.skipped) await logInbound(env, "recording_week", { cron: event.cron }, wk, wk.ok === false ? 500 : 200); }
        catch (e) { await logInbound(env, "recording_week", {}, { ok: false, error: String(e.message).slice(0, 200) }, 500); }
      } catch (e) {
        await logInbound(env, "cron", { cron: event.cron }, { ok: false, error: String(e.message).slice(0, 200) }, 500);
      }
    })());
  },
};

// 便 R1：入口の振り分け（前は fetch の中にあった。外へ返す前にエラーの中身を外すため、ここへ分けた）
async function route(request, env, ctx, url, path) {
  // 便 14a：LINE の受け口（ログイン不要・署名で確かめる。転送は ctx.waitUntil）
  const lw = path.match(/^[/]api[/]line[/]webhook[/]([a-z_]{2,20})$/);
  if (lw && request.method === "POST") return await line.handleWebhook(request, env, ctx, lw[1]);
  // ログインのメールのフック（Supabase が 5 秒だけ待つ）。記録を返事のあとに回すため ctx を渡す
  if (path === "/api/auth/send-email" && request.method === "POST") return await deliver.handleAuthEmail(request, env, ctx);
  // 便 12a：公開のページの住所（lp.shia2n.jp）では、ページと /api/p/ の下だけを返す（シアニン用の画面や API はこの住所では開かない）
  if (isPagesHost(env, url)) return await handlePagesHost(request, env, url, ctx);
  if (path === "/mcp" || path.startsWith("/mcp/")) return await handleMcp(request, env, url, ctx);
  // 便B（2026-11-06）：会員サイトの中で録画を流す（合言葉つきの住所。合言葉は下の /api/me/rec/ が渡す）
  if (path === "/learn/rec/video") return await handleRecPlay(request, env, url);
  // メディアの便 M2（2026-11-07）：メディアの共有リンク（ログイン不要・止める・期限・開かれた数）
  const mlk = path.match(/^[/]m[/]([0-9a-f]{24})$/);
  if (mlk && !missingConfig(env).length) return await serveMediaLink(request, env, mlk[1]);
  if (path.startsWith("/api/")) return await handleApi(request, env, url);
  // B の便 5：メールの中のリンク（押したら記録して元の住所へ）
  const rl = path.match(/^[/]r[/]([0-9a-f]{12})$/);
  if (rl && !missingConfig(env).length) return await deliver.handleClick(env, url, rl[1]);
  // B の便 11b：メールを開いたかを数える画像
  const ro = path.match(/^[/]o[/](step|broadcast)[/]([0-9a-f-]{36}|[0-9]{1,9})$/);
  if (ro && !missingConfig(env).length) return await deliver.handleOpen(env, url, ro[1], ro[2]);
  // 生徒の画面は版を出し分ける（src/channel.js）
  const ch = appChannel(path, url.search, request.headers.get("cookie"));
  if (ch) return await serveApp(request, env, url, ch);
  return env.ASSETS.fetch(request);
}

const changes = makeChanges({ db, logInbound });
// 便 R1：公開の入口の守り（ロボット判定・回数の上限）。中身は src/shield.js
const shield = makeShield({ db, logInbound });
// 止めるときの返事を作る。通すときは null
async function guardPublic(request, env, mouth, opts) {
  const stop = await shield.check(env, request, mouth, opts);
  return stop ? json(stop.body, stop.status) : null;
}
const mailcfg = makeMailCfg({ db, logInbound, changes });
// 決済受け口 便 1：今の定期の引き継ぎと、課金が通った月を売上管理で入金済みにする（中身は src/salesmark.js）
const salesmark = makeSalesMark({ db, addEvent, logInbound, notify: (env, m) => push.send(env, m), syncGrants: (env, id) => sell.syncGrants(env, id) });
const bin3 = makeBin3({ db, addEvent, logInbound, json, mailcfg, onCharge: (env, event, data) => sell.onCharge(env, event, data), onSubEvent: async (env, id, type, subId, data) => {
  const g = (await sell.syncGrants(env, id)) || {};
  // 便 12c：課金が失敗したら、その人へメール（1 日 1 通まで）
  if (type === "subscription_failed") { try { g.failed_mail = (await sell.onSubscriptionFailed(env, id, subId)).mail; } catch (e) { g.failed_mail = "error"; } }
  // 決済受け口 便 1：入金が通ったら、結んだ売上管理の契約のその月を入金済みにする
  if (type === "subscription_payment") { try { g.sales = await salesmark.markMonth(env, id, subId, { at: new Date().toISOString(), amount: data && data.amount }); } catch (e) { g.sales = { ok: false, error: String((e && e.message) || e).slice(0, 120) }; } }
  return g;
}, onUnknownPayment: async (env, subId, data) => {
  const r = await push.send(env, { title: "定期の入金：B が知らない定期", body: `${data && data.amount != null ? Number(data.amount).toLocaleString() + " 円の" : ""}定期の入金の知らせが届きましたが、B に始まりの記録がありません。売上管理に入っていない可能性があります。定期の番号 ${String(subId).slice(0, 8)}…`, url: "/admin", tag: "sales" });
  return !!(r && r.ok);
} });
const bin4 = makeBin4({ db, addEvent, bin3, consultResults: (env) => consultSync.results(env) });
const guard = makeGuard({ db, logInbound });
const explainApprovals = makeExplain({ db });
const bridge = makeBridge({ db, rawDb, addEvent, secretHeaders });
// 目標タブ（2026-10-30）：しあらぼの生徒が自分の目標を見ながら日報・週報を付ける（目標の正本はしあらぼ管理）
const goals = makeGoals({ rawDb });
// 招待リンク（2026-10-30）：お金を払わずに入る権利（ゲスト・モニター・先行）を、リンクから自分で登録して受け取る
const invite = makeInvite({
  db, addEvent, logInbound, mailcfg, mailText, mailHtml, appUrls: APP_URLS,
  rpc: (env, name, args) => rawDb(env, "POST", `rpc/${name}`, args),
  grantManual: (env, args, actor) => bridge.grantManual(env, args, actor),
  origin: (env) => env.PUBLIC_ORIGIN || "https://lab.shia2n.jp",
});
const sell = makeSell({ db, addEvent, bin3, bridge, logInbound });
// B の便 8g-2：紹介。紹介者の表は作らず、出来事 referred・referral_reward・referral_paid に積む。率は商品の台帳の affiliate_rate（%）。中身は src/refer.js
const refer = makeRefer({ db, addEvent, logInbound });
sell.onPurchased = (env, buyerId, ev, product, actor) => refer.onPurchase(env, buyerId, ev, product, actor);
const push = makePush({ db, addEvent, logInbound });
const connect = makeConnect({ db, addEvent, logInbound, sell, mailcfg, push });
// 便 11a：人の項目とフォーム。答えた人は無料登録と同じ道（registerPerson）で台帳に入る
const forms = makeForms({ db, addEvent, logInbound, registerPerson: (env, a) => registerPerson(env, a) });
const deliver = makeDeliver({ db, addEvent, logInbound, bin3, sell, mailcfg, connect, forms, decorateClick: (env, u, cid) => pagesLinkFor(env, u, cid), line: () => line });
const learn = makeLearn({ db });
// B の便 15：教材の質問とメモ（中身は src/lessonqa.js）
const lessonqa = makeLessonQA({ db, addEvent, learn });
const marks = makeMarks({ db, addEvent });
const pages = makePages({ db, addEvent, logInbound, forms, sell });
// マイページ（中身は src/mypage.js・仕組みはページと同じ表）
const mypage = makeMypage({ db, pages, learn, names: (env) => students.load(env) });
// お知らせ（会員サイト › お知らせ・中身は src/news.js）
const news = makeNews({ db });
const seminars = makeSeminars({ db, addEvent, logInbound, bin3, pagesOrigin: (env) => pages.pagesOrigin(env) });
forms.hooks.onSubmitted = (env, cid, slug) => seminars.onForm(env, cid, slug);
const gcal = makeGcal({ db, logInbound });
const booking = makeBooking({ gcal, db, addEvent, logInbound, bin3, registerPerson: (env, a) => registerPerson(env, a), busyBetween: (env, a, b) => today.busyBetween(env, a, b), pagesOrigin: (env) => pages.pagesOrigin(env), afterBooked: (env, id, acts, ev) => afterBooked(env, id, acts, ev) });

// 予約のあとに書く先（2026-11-05 Naoki OK）：shr_next_mtg＝しあらぼ管理のその生徒の「次の面談」（日本時間の日付）。
//   予約したらその日を入れ、取り消したら、その日が入っているときだけ空にする。しあらぼ管理の生徒に結ばれていない人は何もしない
// 2026-12-01 Naoki OK：ic_person＝コンサルマネージャーの一覧（ic_persons）に足す（中身は src/consultsync.js）。予約したときだけ動き、取り消しでは消さない。
//   2 つは別々に動かし、片方が失敗してももう片方は止めない
export function jstDate(iso) { return new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10); }
const consultSync = makeConsultSync({ db, logInbound });
async function afterBooked(env, customerId, acts, ev) {
  const out = {};
  if ((acts || []).includes("shr_next_mtg")) {
    const r = await afterShrNextMtg(env, customerId, ev).catch((e) => ({ shr_next_mtg: "failed", error: String(e.message || e) }));
    if (r) Object.assign(out, r);
  }
  if ((acts || []).includes("ic_person") && ev.booked) {
    let { name, email } = ev;
    if (!email) {
      const [p] = await db(env, "GET", `customers?select=name,email&id=eq.${customerId}`).catch(() => []);
      if (p) { name = name || p.name; email = p.email; }
    }
    out.ic_person = await consultSync.add(env, { customer_id: customerId, name, email, slot: ev.booked, type_slug: ev.type_slug });
  }
  return Object.keys(out).length ? out : null;
}
async function afterShrNextMtg(env, customerId, ev) {
  const [a] = await rawDb(env, "GET", `member_alias?select=value&member_id=eq.${customerId}&kind=eq.shr_student_id&limit=1`);
  if (!a) return { shr_next_mtg: "not_linked" };
  const sid = encodeURIComponent(a.value);
  if (ev.booked) {
    await rawDb(env, "PATCH", `shr_students?id=eq.${sid}`, { next_mtg: jstDate(ev.booked), updated_at: new Date().toISOString() }, "return=minimal");
    return { shr_next_mtg: "set" };
  }
  if (ev.canceled) {
    const day = jstDate(ev.canceled);
    await rawDb(env, "PATCH", `shr_students?id=eq.${sid}&next_mtg=eq.${day}`, { next_mtg: "", updated_at: new Date().toISOString() }, "return=minimal");
    return { shr_next_mtg: "cleared_if_same" };
  }
  return null;
}
// マーケくん便 4：データのフォルダ（中身は src/folders.js）。シナリオ（旧企画）の一覧と同じ 1 回で画面へ返す
const folders = makeFolders({ db, logInbound });
// マーケくん便 6：しあらぼ管理の呼び名を顧客管理に出す（中身は src/students.js・読むだけ）
const students = makeStudents({ db });
// 会員サイトの管理（中身は src/site.js・表の正本は supabase/b21_site_shape.sql と b22_site_publish.sql）
const site = makeSite({ db });
const genres = makeGenres({ db });
const plan = makePlan({ db, logInbound, communityLink, changes, pages, seminars, booking, folders });
// B の便 8g-4：ブロックとテンプレ。中身は src/blocks.js（draftFlow は下の関数）
const blocks = makeBlocks({ db, logInbound, plan, deliver, draftFlow: (env, a, actor) => draftFlow(env, a, actor) });
// B の便 14a：LINE の受け口（中身は src/line.js）
// メディアの便 M1（2026-11-07）：メディアの棚（R2 の IMAGES の箱の media/ と表 b_media）
const media = makeMedia({ db, logInbound });
// 実績の便 1（2026-11-13）：実績の棚（R2 の IMAGES の箱の results/ と表 b_results）
const results = makeResults({ db, logInbound });
const RESULTS_CRON = "*/5 * * * *"; // wrangler.jsonc の triggers.crons と同じ文字
const contracts = makeContracts({ db, logInbound });
// AI の道具から：候補は並び（options）でも 1 行 1 候補の文（options_text）でも受ける
const chouseiArgs = (a) => { const b = { ...a }; if (Array.isArray(a.options)) b.options_text = a.options.map(String).join("\n"); delete b.options; return b; };
// 調整くんの回答のメール通知（2026-12-05）：主催者への知らせ。届く先が決まっていない調整は、メールの返信先（事業の受信箱）へ
async function chouseiMail(env, { to, subject, text }) {
  try {
    const cfg = await mailcfg.get(env);
    if (!env.EMAIL || !cfg.from) return { ok: false, error: "mail_not_configured" };
    if (!mailcfg.openFor(cfg, "chousei_notice") && !(await bin3.mailAllowed(env, to, "chousei_notice"))) return { ok: false, error: "not_test_recipient" };
    const r = await env.EMAIL.send({ to, from: mailcfg.fromField(cfg), subject, text: mailText(text), html: mailHtml(String(text), { brand: "調整くん" }), ...(cfg.reply_to ? { replyTo: cfg.reply_to } : {}) });
    return { ok: true, message_id: r && r.messageId || null };
  } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 200) }; }
}
const chousei = makeChousei({ db, logInbound, pagesOrigin: (env) => env.PAGES_ORIGIN || "https://lp.shia2n.jp", labOrigin: (env) => env.PUBLIC_ORIGIN || "https://lab.shia2n.jp",
  mail: chouseiMail, fallbackTo: async (env) => (await mailcfg.get(env)).reply_to || "" });
// 契約の便 2（ShiaSign）：署名ページ（src/contractsign.js）。メールは契約の知らせとして送る（一斉配信ではない）
async function contractMail(env, { to, subject, text }) {
  try {
    const cfg = await mailcfg.get(env);
    if (!env.EMAIL || !cfg.from) return { ok: false, error: "mail_not_configured" };
    if (!mailcfg.openFor(cfg, "contract") && !(await bin3.mailAllowed(env, to, "contract"))) return { ok: false, error: "not_test_recipient" };
    const r = await env.EMAIL.send({ to, from: mailcfg.fromField(cfg), subject, text: mailText(text), html: mailHtml(String(text), { brand: "シアニン" }), ...(cfg.reply_to ? { replyTo: cfg.reply_to } : {}) });
    return { ok: true, message_id: r && r.messageId || null };
  } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 200) }; }
}
// 公式サイトの作り直し 便 1：公式サイトのログインの確認コードのメール（手続きのメール）
async function siteMail(env, { to, subject, text }) {
  try {
    const cfg = await mailcfg.get(env);
    if (!env.EMAIL || !cfg.from) return { ok: false, error: "mail_not_configured" };
    if (!mailcfg.openFor(cfg, "site_login") && !(await bin3.mailAllowed(env, to, "site_login"))) return { ok: false, error: "not_test_recipient" };
    const r = await env.EMAIL.send({ to, from: mailcfg.fromField(cfg), subject, text: mailText(text), html: mailHtml(String(text), { brand: "シアニン" }), ...(cfg.reply_to ? { replyTo: cfg.reply_to } : {}) });
    return { ok: true, message_id: r && r.messageId || null };
  } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 200) }; }
}
// X攻略くんの知らせのメール（2026-11-12）：日曜 20 時台と月曜 7 時台に、メールをオンにした人へ。宛先は member のログインのアドレスだけ
async function xkSend(env, { to, subject, text }) {
  try {
    const cfg = await mailcfg.get(env);
    if (!env.EMAIL || !cfg.from) return { ok: false, error: "mail_not_configured" };
    if (!(await bin3.mailAllowed(env, to, "xkoryaku"))) return { ok: false, error: "not_test_recipient" };
    const r = await env.EMAIL.send({ to, from: mailcfg.fromField(cfg), subject, text: mailText(text), html: mailHtml(String(text), { brand: "X攻略くん" }), ...(cfg.reply_to ? { replyTo: cfg.reply_to } : {}) });
    return { ok: true, message_id: r && r.messageId || null };
  } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 200) }; }
}
const xkMail = makeXkMail({ rawDb, logInbound, send: xkSend });
// note攻略くんの知らせのメール（2026-11-12 攻略の8段 便4）：毎月 2 日と月末の 20 時台に、メールをオンにした人へ。宛先は member のログインのアドレスだけ
async function nkSend(env, { to, subject, text }) {
  try {
    const cfg = await mailcfg.get(env);
    if (!env.EMAIL || !cfg.from) return { ok: false, error: "mail_not_configured" };
    if (!(await bin3.mailAllowed(env, to, "notekoryaku"))) return { ok: false, error: "not_test_recipient" };
    const r = await env.EMAIL.send({ to, from: mailcfg.fromField(cfg), subject, text: mailText(text), html: mailHtml(String(text), { brand: "note攻略くん" }), ...(cfg.reply_to ? { replyTo: cfg.reply_to } : {}) });
    return { ok: true, message_id: r && r.messageId || null };
  } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 200) }; }
}
const nkMail = makeNkMail({ rawDb, logInbound, send: nkSend });
const siteLogin = makeSiteLogin({ db, addEvent: (env, cid, type, payload, actor) => addEvent(env, cid, type, payload, actor), mail: siteMail, codeHash: siteCodeHash, siteToken });
// cookie の中の値を 1 つ読む
function cookieValue(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}
const SITE_COOKIE = "lab_site";
const contractSign = makeContractSign({
  db, logInbound, contracts, mail: contractMail,
  hasLine: async (env, pid) => (await line.personLinks(env, pid)).links.length > 0,
  line: async (env, pid, text) => { const l = (await line.personLinks(env, pid)).links[0]; if (!l) return { sent: false }; const r = await line.send(env, { account: l.account, person_id: pid, text }, "contract"); return { sent: !!(r && r.sent) }; },
  admins: async (env) => (await db(env, "GET", "admins?select=email")).map((a) => a.email).filter(Boolean),
  notify: (env, m) => push.send(env, m),
  origin: (env) => env.PUBLIC_ORIGIN || "https://lab.shia2n.jp",
});
// 契約の便 3：期限の通知・更新・解約の履歴・まとめてダウンロード（src/contractlife.js）
const contractLife = makeContractLife({
  db, logInbound, contracts, mail: contractMail,
  admins: async (env) => (await db(env, "GET", "admins?select=email")).map((x) => x.email).filter(Boolean),
  notify: (env, m) => push.send(env, m),
  origin: (env) => env.PUBLIC_ORIGIN || "https://lab.shia2n.jp",
});
// 便 S1・S2（2026-11-07）：公開サイトの見た目と部品。部品の出し分けの段階は設計図のレーンと同じ決め方（getTimeline と同じ材料）
const web = makeWeb({
  db, logInbound, readPersonToken,
  laneOf: async (env, cid) => {
    const [person] = await db(env, "GET", `customer_summary?select=id,login_count&id=eq.${cid}`);
    if (!person) return null;
    const deal = await bin4.deal(env, cid);
    const labels = (await connect.getLabels(env, { person_id: cid })).labels || [];
    return stageOf({ labels: labels.map((x) => x.label), deal: deal ? deal.stage : "none", logins: person.login_count || 0 });
  },
});
// 便 S3（2026-11-07）：公開サイトのブログ（コンテンツくんの記事を写して lp の /blog に出す）
// 公式サイトの作り直し 便 3：記事の画面に本棚・残り枠を出し、会員限定の続きを登録した人にだけ返す
const blog = makeBlog({
  db, logInbound, web, pagesOrigin: (env) => pages.pagesOrigin(env), previewToken, readPreviewToken,
  home: (env) => siteHome.publicHome(env),
  canOpen: async (env, { u, g, site }) => (await readGateToken(env, g)) || !!(await readPersonToken(env, u).catch(() => null)) || !!(await readSiteToken(env, site).catch(() => null)),
});
// 公式サイトの作り直し 便 2：ホームの中身（スライダー・本棚・サイドバー）。R2 の site/home.json
const siteHome = makeSiteHome({ db, logInbound, seatsLeft: (env, slug) => booking.seatsLeft(env, slug) });
const mediaOrigin = (env) => String(env.PUBLIC_ORIGIN || "https://lab.shia2n.jp").replace(/[/]+$/, "");
const MEDIA_GONE = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>開けません</title></head><body style="font-family:system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 16px;color:#333"><h1 style="font-size:20px">このリンクは開けません</h1><p>配布が終わったか、住所が違います。送ってくれた人に確かめてください。</p></body></html>`;
async function serveMediaLink(request, env, token) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("", { status: 405 });
  const stop = await guardPublic(request, env, "media_link", { ip: "hit" });
  if (stop) return stop;
  const r = await media.serveLink(env, token, request, { preview: new URL(request.url).searchParams.get("p") === "1" });
  return r || new Response(MEDIA_GONE, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
const line = makeLine({ db, logInbound, changes, addEvent, checkImage: (env, url) => media.lineImageProblem(env, url), registerPerson: (env, a) => registerPerson(env, a), audience: (env, f) => deliver.audience(env, f), excluded: (env) => connect.excludedIds(env) });
// 便 T5：シナリオの「流れ」と AI と作る（中身は src/flow.js）
const flowApi = makeFlow({ db, plan, guard, line, pages, setStepBody: (env, id, body, by) => deliver.setStep(env, { id, body }, by) });
// B の便 16a：UTAGE の読者と予約者の取り込み（中身は src/utageimport.js）。新しい人は関数 b_register で入れる
const utageImport = makeUtageImport({ db, addEvent, logInbound, register: async (env, email, name) => {
  const r = await rawDb(env, "POST", "rpc/b_register", { p_email: email, p_name: name || "", p_source: "other" });
  return { id: r.id, is_new: r.is_new };
} });
const today = makeToday({ db, logInbound, connect, bin4, guard, listRooms: (env, a) => core.listRooms(env, a) });

// ---------- 共通 ----------

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

// B の便 2：置き場をいまの本番のプロジェクトへ移す。
// B_SUPABASE_SECRET_KEY（Cloudflare の秘密の値）が入っているときだけ本番のプロジェクトを使い、
// 入っていなければデモのプロジェクトのまま動く（入れる前に組み立てが走っても止まらないため）。
// 本番では表の名前に b_ を付け、顧客の台帳は作らずに member（門番の表）へ寄せる。
const B_TABLES = {
  events: "b_events", inbound_log: "b_inbound_log", lessons: "b_lessons",
  announcements: "b_announcements", admins: "b_admins",
  customer_summary: "b_customer_summary", customers: "b_customers",
  // 便 6a：学ぶくんの表を読む見る表（デモの置き場には無い）
  // 便 20（2026-10-29）：読む先を会員サイトの表へ替えた。名前（mn_lessons・mn_access）と欄の形は前のまま。
  // curriculum_id の欄にはコースの番号が入る（見られるかは権利 × コースの表 b_site_access で決まる）。正本は supabase/b20_site.sql
  mn_lessons: "b_site_rows", mn_access: "b_site_member_access",
  // 便 7a：サイト全体の設定（いまはオプチャの招待リンクだけ）
  settings: "b_settings",
};

// ムダ 10 の 1 段目（2026-10-29）：本番の Supabase の値が 1 つでも欠けたら、旧デモ（10/14 から止まっている）へ黙って戻らず、
// 「設定が足りない」として止める。欠けた名前は missingConfig → /api/health の missing_settings に出る
const B_NEED = ["B_SUPABASE_URL", "B_SUPABASE_PUBLISHABLE_KEY", "B_SUPABASE_SECRET_KEY"];
function withStore(env) {
  const lack = B_NEED.filter((k) => !env[k]);
  if (lack.length) return Object.assign(Object.create(env), { SUPABASE_URL: "", SUPABASE_PUBLISHABLE_KEY: "", SUPABASE_SECRET_KEY: "", B_MISSING: lack });
  return Object.assign(Object.create(env), {
    SUPABASE_URL: env.B_SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: env.B_SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: env.B_SUPABASE_SECRET_KEY,
  });
}

function missingConfig(env) {
  const need = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "MCP_SECRET"];
  return [...(env.B_MISSING || []), ...need.filter((k) => !env[k] || String(env[k]).startsWith("SET_"))];
}

function secretHeaders(env) {
  const key = env.SUPABASE_SECRET_KEY;
  const h = { apikey: key, "content-type": "application/json" };
  // 旧形式の鍵（JWT）のときだけ Authorization にも入れる。新形式（sb_secret_）は apikey だけで通る。
  if (key && key.startsWith("eyJ")) h.authorization = `Bearer ${key}`;
  return h;
}

// PostgREST を秘密の鍵で呼ぶ。失敗は投げる（0 件と失敗を混ぜない）
// 本番の置き場では表の名前を b_ に読み替える。顧客の台帳への書き込みだけは別の道（storeCustomerWrite）を通る
async function db(env, method, pathAndQuery, body, prefer) {
  const i = pathAndQuery.search(/[?]/);
  const table = i < 0 ? pathAndQuery : pathAndQuery.slice(0, i);
  if (table === "customers" && method !== "GET") return await storeCustomerWrite(env, method, pathAndQuery, body);
  if (B_TABLES[table]) pathAndQuery = B_TABLES[table] + (i < 0 ? "" : pathAndQuery.slice(i));
  return await rawDb(env, method, pathAndQuery, body, prefer);
}

// 本番の置き場の顧客の台帳は「member（門番の表）＋ b_profile（B だけが使う欄）」を合わせた見る表 b_customers。
// 見る表へは書けないので、新規は関数 b_register、直しは b_profile への書き込みに置き換える。
// 返す形はデモの customers と同じ（呼ぶ側を変えないため）。
async function storeCustomerWrite(env, method, pathAndQuery, body) {
  if (method === "POST") {
    const row = Array.isArray(body) ? body[0] : body;
    const r = await rawDb(env, "POST", "rpc/b_register", { p_email: row.email, p_name: row.name || "", p_source: row.source || "direct" });
    return await rawDb(env, "GET", `b_customers?select=*&id=eq.${r.id}`);
  }
  const m = pathAndQuery.match(/^customers[?]id=eq[.]([0-9a-f-]{36})$/i);
  if (method === "PATCH" && m) {
    const patch = { member_id: m[1] };
    if ("note_member" in body) patch.note_member = !!body.note_member;
    if ("auth_user_id" in body) patch.sb_auth_uid = body.auth_user_id;
    const exists = await rawDb(env, "GET", `b_customers?select=id,source&id=eq.${m[1]}`);
    if (exists.length === 0) return [];
    // B の行がまだ無い人に行を作るとき、流入元が既定の direct に変わらないよう、いまの値を入れる（便 3 の通しで見つけた件）
    patch.source = exists[0].source;
    await rawDb(env, "POST", "b_profile?on_conflict=member_id", [patch], "resolution=merge-duplicates,return=minimal");
    return await rawDb(env, "GET", `b_customers?select=*&id=eq.${m[1]}`);
  }
  throw new Error(`db ${method} customers: 本番の置き場では使えない書き方`);
}

async function rawDb(env, method, pathAndQuery, body, prefer) {
  const headers = secretHeaders(env);
  if (prefer) headers.prefer = prefer;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`db ${method} ${pathAndQuery.split("?")[0]} ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

// 無料登録と同じ道（登録フォーム・便 11a のフォームの両方から呼ぶ）。台帳にいなければ入れ、いれば register_again を積む
async function registerPerson(env, body = {}) {
  const email = String(body.email || "").trim().toLowerCase();
  const name = String(body.name || "").trim().slice(0, 60);
  const source = SOURCES.includes(body.source) ? body.source : "direct";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "bad_email" };
  if (body.consent !== true) return { ok: false, error: "need_consent" };
  const via = body.via ? String(body.via).slice(0, 60) : undefined;
  // 便 12a：経路（ページの住所の ?r=名前）と、来たページ。初めて登録したときの経路がその人の経路になる
  const route = ROUTE_OK.test(String(body.route || "")) ? String(body.route) : undefined;
  const page_id = UUID_RE.test(String(body.page_id || "")) ? String(body.page_id) : undefined;
  const existing = await db(env, "GET", `customers?select=id&email=eq.${encodeURIComponent(email)}`);
  let id, isNew = false;
  if (existing.length) {
    id = existing[0].id;
    await addEvent(env, id, "register_again", { source, via, route, page_id }, "site");
  } else {
    const rows = await db(env, "POST", "customers", [{ email, name, source, consent_at: new Date().toISOString() }], "return=representation");
    id = rows[0].id; isNew = true;
    await addEvent(env, id, "registered", { source, via, route, page_id }, "site");
  }
  // 便 8g-2：紹介のリンク（/register?ref=番号）から来たら、紹介された印を積む（1 人 1 回・自分の番号は積まない）
  let referred = false;
  if (body.ref) referred = (await refer.onRegister(env, id, String(body.ref), isNew)).referred === true;
  // 無料会員（2026-11-24）：メール登録した時点で権利 free を付ける。付けられなくても登録は止めず、free: "failed" で返す
  const fg = await bridge.grantFree(env, id, { via });
  const free = fg.ok ? (fg.granted ? "granted" : "already") : "failed";
  if (!fg.ok) await logInbound(env, "free_grant_failed", { id, via }, { ok: false, error: fg.error, detail: fg.detail }, 500);
  await logInbound(env, "register", { email, source, via, route, ref: body.ref ? String(body.ref).slice(0, 20) : undefined }, { ok: true, isNew, referred, free }, 200);
  return { ok: true, id, is_new: isNew, free };
}

async function addEvent(env, customerId, type, payload = {}, actor = "site") {
  const rows = await db(env, "POST", "events", [{ customer_id: customerId, type, payload, actor }], "return=representation");
  return rows[0];
}

async function logInbound(env, channel, request, response, status) {
  try {
    await db(env, "POST", "inbound_log", [{ channel, request, response, status }], "return=minimal");
  } catch (_) { /* 控えの失敗で本体を止めない */ }
}

// ---------- 便 12a：公開のページの住所（lp.shia2n.jp） ----------
function pagesHostname(env) {
  try { return new URL(String(env.PAGES_ORIGIN || "https://lp.shia2n.jp")).hostname; } catch (_) { return ""; }
}
function isPagesHost(env, url) {
  const h = pagesHostname(env);
  return !!h && url.hostname === h;
}
// メールのリンクの行き先が公開のページなら、押した人の印（u）を付ける。ページの中で押したボタンがその人の出来事になる
async function pagesLinkFor(env, target, cid) {
  try {
    const u = new URL(target);
    if (u.hostname !== pagesHostname(env) || !UUID_RE.test(String(cid || ""))) return target;
    u.searchParams.set("u", await personToken(env, cid));
    return u.toString();
  } catch (_) { return target; }
}
const PAGE_404 = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>ページが見つかりません</title></head><body style="font-family:system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 16px;color:#333"><h1 style="font-size:20px">ページが見つかりません</h1><p>住所が違うか、公開を止めています。</p></body></html>`;
// デザインフィードバック：公式サイトのログインか、登録したその端末の印で、無料会員の本人を見分ける
async function dfPerson(request, env) {
  const cid = (await readSiteToken(env, cookieValue(request, SITE_COOKIE)).catch(() => null)) || (await readPersonToken(env, request.headers.get("x-lab-u") || "").catch(() => null));
  const [c] = cid ? await db(env, "GET", `customers?select=id&id=eq.${cid}`) : [];
  return c ? { id: c.id } : null;
}
async function handlePagesHost(request, env, url, ctx) {
  const path = url.pathname, method = request.method;
  const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", ...extra } });
  if (path === "/_lab/embed.js" && method === "GET") {
    return new Response(EMBED_JS, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=300" } });
  }
  if (path === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
  // 便 S1：公開サイトの見た目（テーマ・色・記事の装飾・部品）。embed.js が head の先頭に読ませる
  if (path === "/_lab/look.css" && method === "GET") {
    if (missingConfig(env).length) return new Response("", { headers: { "content-type": "text/css; charset=utf-8" } });
    return new Response(await web.css(env), { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=60" } });
  }
  if (missingConfig(env).length) return html(PAGE_404, 503, { "cache-control": "no-store" });
  if (path === "/api/p/hit" && method === "POST") {
    const stop = await guardPublic(request, env, "lp_hit", { ip: "hit" });
    if (stop) return stop;
    const body = await request.json().catch(() => ({}));
    let r = await pages.hit(env, body);
    // 便 S3：ページで無ければブログの記事（embed.js は記事でも同じ口へ「見た」を送る）
    if (!r.ok && r.error === "not_found") r = await blog.hit(env, body, await readPersonToken(env, body.u).catch(() => null));
    return json(r, r.ok ? 200 : 400);
  }
  // 便 S2：公開サイトの部品（中身を読む＝見たを数える・押した／登録を数える）
  const wpm = path.match(/^[/]api[/]p[/]part[/]([a-z0-9-]{2,31})$/);
  if (wpm && method === "GET") {
    const r = await web.publicPart(env, wpm[1], { u: url.searchParams.get("u") || "", vid: url.searchParams.get("vid") || "", page: url.searchParams.get("page") || "" });
    return json(r, r.ok ? 200 : 404);
  }
  if (path === "/api/p/part-hit" && method === "POST") {
    const stop = await guardPublic(request, env, "lp_hit", { ip: "hit" });
    if (stop) return stop;
    const r = await web.partHit(env, await request.json().catch(() => ({})));
    return json(r, r.ok ? 200 : 400);
  }
  const pf = path.match(/^[/]api[/]p[/]form[/]([a-z0-9-]{2,41})$/);
  if (pf && method === "GET") { const r = await forms.publicForm(env, pf[1]); return json(r.ok ? { ...r, bot_site_key: botSiteKey(env) } : r, r.ok ? 200 : 404); }
  if (pf && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const stop = await guardPublic(request, env, "lp_form", { ip: "public", bot: true, token: body.turnstile, email: body.email || "" });
    if (stop) return stop;
    const r = await pages.submitForm(env, pf[1], body);
    return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400);
  }
  // 便 13b：予約の枠（空き時間を読む・予約する）
  const pb = path.match(/^[/]api[/]p[/]booking[/]([a-z0-9-]{2,41})$/);
  if (pb && method === "GET") { const r = await booking.publicSlots(env, pb[1]); return json(r.ok ? { ...r, bot_site_key: botSiteKey(env) } : r, r.ok ? 200 : 404); }
  if (pb && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const stop = await guardPublic(request, env, "lp_booking", { ip: "public", bot: true, token: body.turnstile, email: body.email || "" });
    if (stop) return stop;
    const r = await pages.submitBooking(env, booking, pb[1], body);
    return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400);
  }
  const mlk = path.match(/^[/]m[/]([0-9a-f]{24})$/);
  if (mlk) return await serveMediaLink(request, env, mlk[1]);
  // 公式サイトの作り直し 便 1：公式サイトだけで効くログイン（会員サイトのログインとは別）
  if (path === "/login" && method === "GET") return html(siteLoginHtml({ next: url.searchParams.get("next") || "/", lab: env.PUBLIC_ORIGIN || "https://lab.shia2n.jp" }), 200, { "cache-control": "no-store", "x-robots-tag": "noindex" });
  if (path === "/api/p/login/code" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const stop = await guardPublic(request, env, "site_login", { ip: "public" });
    if (stop) return stop;
    const r = await siteLogin.sendCode(env, body);
    return json(r, r.ok ? 200 : r.error === "too_many" ? 429 : 400);
  }
  if (path === "/api/p/login/verify" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const stop = await guardPublic(request, env, "site_login", { ip: "public" });
    if (stop) return stop;
    const r = await siteLogin.verify(env, body);
    if (!r.ok) return json(r, r.error === "too_many_tries" ? 429 : 400);
    const cookie = `${SITE_COOKIE}=${encodeURIComponent(r.token)}; Path=/; Max-Age=${Math.floor(SITE_TOKEN_TTL_MS / 1000)}; HttpOnly; Secure; SameSite=Lax`;
    return json({ ok: true }, 200, { "set-cookie": cookie });
  }
  if (path === "/api/p/logout" && method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": `${SITE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
  }
  if (path === "/api/p/me" && method === "GET") {
    const cid = await readSiteToken(env, cookieValue(request, SITE_COOKIE)).catch(() => null);
    if (!cid) return json({ ok: true, logged_in: false });
    const [c] = await db(env, "GET", `customers?select=name&id=eq.${cid}`);
    return json(c ? { ok: true, logged_in: true, name: c.name || "" } : { ok: true, logged_in: false });
  }
  // 公式サイトの作り直し 便 5：チャット（/chat）。公式サイトのログインか、登録したその端末の印（x-lab-u）で見分ける
  if (path === "/chat" && method === "GET") {
    const h = await siteHome.read(env).catch(() => null);
    const j = h && h.sidebar && h.sidebar.join && /^[/](?![/])/.test(h.sidebar.join.href || "") ? h.sidebar.join.href : "/xmas-gift";
    const name = ((await web.getLook(env).catch(() => ({ look: {} }))).look || {}).name || "シアニン";
    return html(chatPageHtml({ siteName: name, join: j }), 200, { "cache-control": "no-store", "x-robots-tag": "noindex" });
  }
  if (path.startsWith("/api/p/chat")) {
    const cid = (await readSiteToken(env, cookieValue(request, SITE_COOKIE)).catch(() => null)) || (await readPersonToken(env, request.headers.get("x-lab-u") || "").catch(() => null));
    const [person] = cid ? await db(env, "GET", `customers?select=id,name,email&id=eq.${cid}`) : [];
    if (!person) return json({ ok: false, error: "need_login" }, 401, { "cache-control": "no-store" });
    if (method === "POST") { const stop = await guardPublic(request, env, "site_chat", { ip: "hit" }); if (stop) return stop; }
    const body = method === "POST" ? await request.json().catch(() => ({})) : {};
    if (path === "/api/p/chat" && method === "GET") return json(await siteChat.state(env, person), 200, { "cache-control": "no-store" });
    if (path === "/api/p/chat" && method === "POST") { const r = await siteChat.send(env, person, body); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/p/chat/read" && method === "POST") return json(await siteChat.read(env, person));
    if (path === "/api/p/chat/nickname" && method === "POST") { const r = await nicks.setNickname(env, person.id, body.nickname); return json(r, r.ok === false ? 400 : 200); }
    const cg = path.match(/^[/]api[/]p[/]chat[/]groups[/]([0-9a-f-]{36})(?:[/](read))?$/i);
    if (cg && method === "GET" && !cg[2]) { const r = await groups.view(env, { group_id: cg[1] }, person.id); return json(r, r.ok === false ? 404 : 200, { "cache-control": "no-store" }); }
    if (cg && method === "POST" && cg[2] === "read") return json(await groups.markRead(env, { group_id: cg[1] }, person.id));
    if (cg && method === "POST") { const r = await groups.post(env, { group_id: cg[1], text: body.text, images: [] }, person.id, "site"); return json(r, r.ok === false ? 400 : 200); }
    return json({ ok: false, error: "not_found" }, 404);
  }
  // デザインの指示集 便 1（2026-11-27）：画面は誰でも読める。コピーできるか（無料会員か）は公式サイトのログインか、登録したその端末の印で見分ける
  if (path === KOTOBA_PATH && (method === "GET" || method === "HEAD")) {
    const h = await siteHome.read(env).catch(() => null);
    const j = h && h.sidebar && h.sidebar.join && /^[/](?![/])/.test(h.sidebar.join.href || "") ? h.sidebar.join.href : "/xmas-gift";
    const name = ((await web.getLook(env).catch(() => ({ look: {} }))).look || {}).name || "シアニン";
    return html(kotobaPageHtml({ siteName: name, join: j }), 200, { "cache-control": "public, max-age=60" });
  }
  if (path === "/api/p/kotoba/me" && method === "GET") {
    const c = await dfPerson(request, env);
    return json({ ok: true, member: !!c }, 200, { "cache-control": "no-store" });
  }
  // 調整くん（2026-12-03）：答える 1 枚（ログインなし）。読む・答える／直す・決まった日のカレンダー（.ics）
  const chm = path.match(/^[/]c[/]([0-9a-f]{32})(?:[/](ics))?[/]?$/);
  if (chm && (method === "GET" || method === "HEAD")) {
    const noidx = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
    if (chm[2] === "ics") {
      const t = await chousei.ics(env, chm[1]);
      if (!t) return html(PAGE_404, 404, noidx);
      return new Response(t, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": "attachment; filename=\"schedule.ics\"", ...noidx } });
    }
    const meta = await chousei.pageMeta(env, chm[1]);
    if (!meta) return html(PAGE_404, 404, noidx);
    const name = ((await web.getLook(env).catch(() => ({ look: {} }))).look || {}).name || "シアニン";
    return html(chouseiPageHtml({ siteName: name, title: meta.title, token: chm[1] }), 200, noidx);
  }
  const chp = path.match(/^[/]api[/]p[/]chousei[/]([0-9a-f]{32})$/);
  if (chp && method === "GET") { const r = await chousei.publicView(env, chp[1]); return json(r, r.ok ? 200 : 404, { "cache-control": "no-store" }); }
  if (chp && method === "POST") {
    const stop = await guardPublic(request, env, "chousei", { ip: "public" });
    if (stop) return stop;
    const r = await chousei.answer(env, chp[1], await request.json().catch(() => ({})));
    // 回答のメール通知は返事のあとに回す（送れなくても回答は保存済み）
    if (r.ok && r.notify) { const p = chousei.notifyAnswer(env, chp[1], r.answer_id, r.notify); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; }
    if (r.ok) delete r.notify;
    return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : r.error === "bad_key" ? 403 : r.error === "closed" || r.error === "full" ? 409 : 400);
  }
  // 公式サイトの作り直し 便 2：ホームの中身（スライダー・本棚・サイドバー）
  if (path === "/api/p/home" && method === "GET") return json(await siteHome.publicHome(env), 200, { "cache-control": "public, max-age=60" });
  // 公式サイトの作り直し 便 1：記事のカテゴリと本数（公開中の記事だけ）
  if (path === "/api/p/categories" && method === "GET") return json(await blog.categories(env), 200, { "cache-control": "public, max-age=60" });
  // 便 X2：登録した人だけの中身（ページの <template data-lab-gate>）
  if (path === "/api/p/gate" && method === "GET") {
    const ga = { page: url.searchParams.get("page"), u: url.searchParams.get("u") || "", g: url.searchParams.get("g") || "", site: cookieValue(request, SITE_COOKIE), preview: url.searchParams.get("preview") || "" };
    let r = await pages.gate(env, ga);
    if (!r.ok && r.error === "not_found") r = await blog.gate(env, ga); // 便 3：ページで無ければブログの記事の会員限定の続き
    return json(r, r.ok ? 200 : 404, { "cache-control": "no-store" });
  }
  // 便 X1：ブログの新着（ページの印 blog:latest-n）
  if (path === "/api/p/blog-latest" && method === "GET") return json(await blog.latest(env, url.searchParams.get("n")), 200, { "cache-control": "public, max-age=60" });
  const pp = path.match(/^[/]api[/]p[/]product[/]([a-z0-9-]{2,40})$/);
  if (pp && method === "GET") { const r = await pages.publicProduct(env, pp[1]); return json(r, r.ok ? 200 : 404); }
  if (path.startsWith("/api/")) return json({ ok: false, error: "not_found" }, 404);
  // 便 S3：ブログ（一覧・記事）と検索向けの地図
  if (method === "GET" || method === "HEAD") {
    if (path === "/blog" || path === "/blog/") return html(await blog.publicIndex(env, { cat: url.searchParams.get("cat") || "" }), 200, { "cache-control": "public, max-age=60" });
    // 便 C（2026-11-24）：公式サイトの頭のページ。公開中のページ home があればそれ、無ければブログの一覧
    if (path === "/") {
      const home = await pages.serve(env, "home", url.searchParams.get("preview")).catch(() => null);
      if (home) return html(home.html, 200, home.preview ? { "cache-control": "no-store", "x-robots-tag": "noindex" } : { "cache-control": "public, max-age=60" });
      return html(await blog.publicIndex(env), 200, { "cache-control": "public, max-age=60" });
    }
    const bm = path.match(/^[/]blog[/]([a-z0-9][a-z0-9-]{1,60})[/]?$/);
    if (bm) {
      const r = await blog.publicArticle(env, bm[1], url.searchParams.get("preview"), { s: url.searchParams.get("s") || "" });
      if (r) return html(r.html, 200, r.preview ? { "cache-control": "no-store", "x-robots-tag": "noindex" } : { "cache-control": "public, max-age=60" });
      return html(PAGE_404, 404, { "cache-control": "no-store" });
    }
    if (path === "/sitemap.xml") return new Response(await blog.sitemap(env), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" } });
  }
  const sm = path.match(/^[/]([a-z0-9][a-z0-9-]{1,40})[/]?$/);
  if (sm && (method === "GET" || method === "HEAD")) {
    const r = await pages.serve(env, sm[1], url.searchParams.get("preview"));
    if (r) return html(r.html, 200, r.preview ? { "cache-control": "no-store", "x-robots-tag": "noindex" } : { "cache-control": "public, max-age=60" });
  }
  return html(PAGE_404, 404, { "cache-control": "no-store" });
}

function decodeJwtPayload(token) {
  try {
    const part = token.split(".")[1];
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4);
    return JSON.parse(atob(b64));
  } catch (_) { return null; }
}

// ブラウザから来たログインの印を Supabase に確かめてもらう
// 2026-11-16 マーケくんの重さ：どの受け口も、毎回 Supabase にログインの確かめ（/auth/v1/user）と管理者の表を聞きに行っていて、
// 1 回の読み込みごとに 0.2〜1 秒かかっていた。同じ券（token）の確かめは 60 秒（券の期限より前まで）同じ Worker の手元で使い回す。
// ログアウトや管理者から外したときは、最大 60 秒だけ前の答えが残る（券そのものの期限は今までどおり Supabase が決める）
const USER_TTL = 60e3;
const userSeen = new Map();
const adminSeen = new Map();
function seen(m, k, now) { const v = m.get(k); if (!v) return null; if (v.until <= now) { m.delete(k); return null; } return v.value; }
function keep(m, k, value, until) { if (m.size > 500) m.delete(m.keys().next().value); m.set(k, { value, until }); }

async function verifyUser(request, env) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { error: "no_token" };
  const now = Date.now();
  const hit = seen(userSeen, token, now);
  if (hit) return hit;
  const r = await verifyUserFresh(token, env);
  if (!r.error) {
    const exp = Number(r.claims && r.claims.exp) * 1000;
    const until = Math.min(now + USER_TTL, Number.isFinite(exp) && exp > 0 ? exp : now + USER_TTL);
    if (until > now) keep(userSeen, token, r, until);
  }
  return r;
}
async function verifyUserFresh(token, env) {
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { error: "invalid_token" };
  const user = await res.json();
  const claims = decodeJwtPayload(token) || {};
  return { user, claims, email: String(user.email || "").toLowerCase() };
}

// B の便 7a：オプチャの招待リンク。本番の置き場では表 b_settings の 1 行、デモの置き場では Cloudflare の値 COMMUNITY_URL。
const COMMUNITY_KEY = "community_url";
const COMMUNITY_URL_RE = /^https:[/][/][^\s<>"']{4,490}$/;
async function communityLink(env) {
  const rows = await db(env, "GET", `settings?select=value,updated_at,updated_by&key=eq.${COMMUNITY_KEY}`);
  return rows.length ? { url: rows[0].value || "", updated_at: rows[0].updated_at, updated_by: rows[0].updated_by } : { url: "", updated_at: null, updated_by: null };
}
// 差し替える。空の文字は「リンクを外す（入口を閉じる）」。actor は画面ならメール、AI なら mcp
async function setCommunityLink(env, { url }, actor) {
  const v = String(url == null ? "" : url).trim();
  if (v && !COMMUNITY_URL_RE.test(v)) return { ok: false, error: "bad_url", note: "https:// で始まる 500 文字までのリンク。外すときは空にする" };
  const before = await communityLink(env);
  const rows = await db(env, "POST", "settings?on_conflict=key",
    [{ key: COMMUNITY_KEY, value: v, updated_at: new Date().toISOString(), updated_by: String(actor).slice(0, 200) }],
    "resolution=merge-duplicates,return=representation");
  await logInbound(env, "community_set", { actor, cleared: !v, changed: before.url !== v }, { ok: true }, 200);
  await changes.record(env, { kind: "setting", target: COMMUNITY_KEY, before: before.url, after: v, summary: v ? "オプチャの招待リンクを差し替えた" : "オプチャの招待リンクを外した", actor });
  return { ok: true, url: rows[0].value, cleared: !v, changed: before.url !== v, updated_at: rows[0].updated_at, updated_by: rows[0].updated_by };
}
// 渡してよいか。会員（門番の表を含む）とシアニン（b_admins）だけ。state：open（渡す）／locked（会員でない）／unset（リンクが未設定）
async function communityFor(env, ent, email) {
  const allowed = !!(ent && ent.member) || await learn.isAdminEmail(env, email);
  if (!allowed) return { state: "locked", url: null };
  const link = await communityLink(env);
  if (!link.url) return { state: "unset", url: null };
  return { state: "open", url: link.url };
}

async function requireAdmin(request, env) {
  const v = await verifyUser(request, env);
  if (v.error) return { error: v.error, status: 401 };
  let isAdmin = seen(adminSeen, v.email, Date.now());
  if (isAdmin === null) {
    const rows = await db(env, "GET", `admins?select=email&email=eq.${encodeURIComponent(v.email)}`);
    isAdmin = rows.length > 0;
    if (isAdmin) keep(adminSeen, v.email, true, Date.now() + USER_TTL);
  }
  if (!isAdmin) return { error: "not_admin", status: 403 };
  // 2026-10-08 Naoki の指示で認証アプリの 6 桁（aal2）を外した。入れるのは b_admins に載ったメールでリンクを受け取った人だけ
  return { ok: true, email: v.email };
}

// ---------- 芯（シアニン用の画面と MCP が同じものを呼ぶ） ----------

const core = {
  // マーケくん便 3：画面の一覧は全員を読む（上限 2000）。AI の道具（find_person）は今までどおり 200 まで
  async findPeople(env, { query = "", source = "", limit = 50 } = {}, { max = 200 } = {}) {
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), max);
    let q = `customer_summary?select=*&order=last_event_at.desc.nullslast&limit=${lim}`;
    const s = String(query).trim().replace(/[(),*]/g, " ").trim();
    if (s) q += `&or=(name.ilike.*${encodeURIComponent(s)}*,email.ilike.*${encodeURIComponent(s)}*)`;
    const srcQ = source && SOURCES.includes(source) ? `&source=eq.${source}` : "";
    q += srcQ;
    let people = await db(env, "GET", q);
    // マーケくん便 6：しあらぼ管理の呼び名でも探す（呼び名に含む生徒のメールで、もう 1 回引いて足す）
    const st = await students.load(env);
    const stEmails = s ? students.emailsForQuery(st, s) : [];
    if (stEmails.length) {
      const seen = new Set(people.map((p) => p.id));
      const more = await db(env, "GET", `customer_summary?select=*&email=in.(${stEmails.map((e) => encodeURIComponent(e)).join(",")})${srcQ}&limit=${lim}`);
      people = people.concat(more.filter((p) => !seen.has(p.id)))
        .sort((a, b) => (b.last_event_at ? Date.parse(b.last_event_at) : 0) - (a.last_event_at ? Date.parse(a.last_event_at) : 0))
        .slice(0, lim);
    }
    applyNames(people, st.byEmail);
    const ent = await sell.entitlementMap(env);
    const dm = await bin4.dealMap(env);
    const gate = await bridge.gateAll(env); // マーケくん便 2：一覧の「権利」と「期限」の列
    for (const p of people) {
      p.member = !!(ent[p.id] && ent[p.id].member);
      p.deal_stage = dm[p.id] ? dm[p.id].stage : "none";
      p.gate = (gate[p.id] || []).map((r) => ({ id: r.id, key: r.key, source: r.source, reason: r.reason, granted_at: r.granted_at, expires_at: r.expires_at }));
    }
    // 探していないときだけ、しあらぼ管理と結べなかった生徒の呼び名を添える（連絡先は返さない）
    const extra = st.error ? { students_error: st.error } : (!s ? { students_unmatched: await students.unmatched(env, st) } : {});
    return { ok: true, count: people.length, people, ...extra };
  },

  // 便 8f-3：人の 1 枚。段階（設計図のレーンと同じ決め方）・買ったもの・部屋の状態を足した。
  // 通知の購読（push_*）の中身は端末の宛先なので、時系列には種類と端末の名前だけを出す
  async getTimeline(env, { person_id }) {
    if (!/^[0-9a-f-]{36}$/i.test(String(person_id || ""))) return { ok: false, error: "bad_person_id" };
    const [person] = await db(env, "GET", `customer_summary?select=*&id=eq.${person_id}`);
    if (!person) return { ok: true, found: false };
    applyNames([person], (await students.load(env)).byEmail); // マーケくん便 6：生徒は呼び名で出す
    const events = (await db(env, "GET", `events?select=id,type,payload,actor,occurred_at&customer_id=eq.${person_id}&order=occurred_at.desc&limit=200`))
      .map((e) => String(e.type).startsWith("push_") ? { ...e, payload: { device: (e.payload && e.payload.device) || "", reason: (e.payload && e.payload.reason) || undefined } } : e);
    const deal = await bin4.deal(env, person_id);
    const labels = (await connect.getLabels(env, { person_id })).labels || [];
    const lane = stageOf({ labels: labels.map((x) => x.label), deal: deal ? deal.stage : "none", logins: person.login_count || 0 });
    const purchases = (await db(env, "GET", `events?select=id,payload,occurred_at&customer_id=eq.${person_id}&type=eq.purchase_completed&order=occurred_at.desc&limit=50`))
      .map((e) => ({ at: e.occurred_at, product_id: e.payload.product_id || null, name: e.payload.product_name || e.payload.product_id || "", amount: e.payload.amount ?? null, kind: e.payload.kind || null, mode: e.payload.mode || null }));
    const rs = roomState(await roomEvents(env, person_id));
    return {
      ok: true, found: true,
      person: { ...person, entitlement: await sell.entitlement(env, person_id), deal, contract: null },
      stage: { id: lane, label: (LANES.find((l) => l.id === lane) || {}).label || lane },
      labels,
      entitlements: await bridge.gateFull(env, person_id), // マーケくん便 2：「権利」のタブ
      purchases,
      room: { messages: rs.lastMessageId ? true : false, unread_for_admin: rs.unreadForAdmin, unreplied: rs.unreplied.length, unread_for_student: rs.unreadForStudent },
      // C2b-2：名前の 3 種類（本名は person.name・ニックネーム・LINE 名）
      names: { real: person.name || "", nickname: await nicks.nickname(env, person_id), line: (await line.personLinks(env, person_id)).links.map((l) => ({ account: l.account, name: l.name || "" })) },
      events,
    };
  },

  // 便 8f-3：シアニンからチャットを 1 通（添削の 3 欄ではない、ふつうのやりとり）。生徒の画面の部屋に新着として出る
  // 便 15：reply_to に教材の質問の番号を渡すと、その質問への答えになる（教材の下にも出る）
  async sendChat(env, { person_id, text, reply_to }, actor) {
    if (!UUID_RE.test(String(person_id || ""))) return { ok: false, error: "bad_person_id" };
    const t = String(text ?? "").trim();
    if (!t) return { ok: false, error: "empty" };
    if (t.length > TEXT_MAX) return { ok: false, error: "too_long", max: TEXT_MAX };
    const [person] = await db(env, "GET", `customers?select=id&id=eq.${person_id}`);
    if (!person) return { ok: true, found: false };
    const payload = { from: "cyanin", text: t };
    if (reply_to != null && reply_to !== "") {
      const [q] = await db(env, "GET", `events?select=id,payload&id=eq.${Number(reply_to)}&customer_id=eq.${person_id}&type=eq.room_chat`);
      if (!q || !q.payload || q.payload.from !== "student" || !q.payload.lesson) return { ok: false, error: "bad_reply_to" };
      payload.reply_to = q.id;
      payload.lesson = q.payload.lesson;
    }
    const ev = await addEvent(env, person_id, "room_chat", payload, actor === "mcp" ? "mcp" : "admin");
    // 便 8g-1：生徒のスマホへ（端末が無ければ何もしない・失敗しても送ったことは取り消さない）
    const pushed = await push.sendTo(env, person_id, { title: payload.lesson ? "質問への答え：" + String(payload.lesson.title || "").slice(0, 40) : "シアニンからメッセージ", body: t.replace(/\s+/g, " ").slice(0, 120), url: "/app#room/chat", tag: "room" });
    return { ok: true, found: true, id: ev.id, pushed: pushed.sent || 0 };
  },

  async setNoteMember(env, { person_id, value }, actor) {
    if (!/^[0-9a-f-]{36}$/i.test(String(person_id || ""))) return { ok: false, error: "bad_person_id" };
    const rows = await db(env, "PATCH", `customers?id=eq.${person_id}`, { note_member: !!value }, "return=representation");
    if (rows.length === 0) return { ok: true, found: false };
    await addEvent(env, person_id, "note_member_set", { value: !!value }, actor);
    return { ok: true, found: true, note_member: rows[0].note_member };
  },

  // 便 7c-1 の続き：段階は会員かどうかを先に見る。会員は find_person と同じ entitlementMap（B で買った権利＋門番の表）で決める。
  // 会員でない人だけ、出来事から計算した段階（受講中・ログイン済・登録のみ）に分ける。出来事だけの段階は by_activity に残す
  async stats(env) {
    const people = await db(env, "GET", "customer_summary?select=id,stage,source");
    const ent = await sell.entitlementMap(env);
    const isMember = (p) => !!(ent[p.id] && ent[p.id].member);
    for (const p of people) p.member_stage = isMember(p) ? "会員" : p.stage;
    const by = (k) => people.reduce((m, p) => ((m[p[k]] = (m[p[k]] || 0) + 1), m), {});
    const recent = await db(env, "GET", "events?select=type&occurred_at=gte." + encodeURIComponent(new Date(Date.now() - 7 * 864e5).toISOString()));
    return {
      ok: true,
      customers: people.length,
      members: people.filter(isMember).length,
      by_stage: by("member_stage"),
      by_activity: by("stage"),
      by_source: by("source"),
      events_last_7_days: recent.reduce((m, e) => ((m[e.type] = (m[e.type] || 0) + 1), m), {}),
    };
  },

  // 添削ルームの一覧：未返信のある部屋が上、その中は待たせている時間が長い順
  async listRooms(env, { only_unreplied = false } = {}) {
    const evs = await roomEvents(env);
    const byCustomer = new Map();
    for (const e of evs) {
      if (!byCustomer.has(e.customer_id)) byCustomer.set(e.customer_id, []);
      byCustomer.get(e.customer_id).push(e);
    }
    const ids = [...byCustomer.keys()];
    const people = ids.length
      ? await db(env, "GET", `customers?select=id,name,email&id=in.(${ids.join(",")})`)
      : [];
    const pmap = Object.fromEntries(people.map((p) => [p.id, p]));
    let rooms = ids.map((id) => {
      const s = roomState(byCustomer.get(id));
      const msgs = byCustomer.get(id).filter((e) => e.type !== "room_read");
      const last = msgs[msgs.length - 1];
      return {
        person_id: id,
        name: pmap[id] ? pmap[id].name : "",
        email: pmap[id] ? pmap[id].email : "",
        unreplied: s.unreplied.length,
        oldest_unreplied_at: s.unreplied.length ? s.unreplied[0].occurred_at : null,
        unread_for_admin: s.unreadForAdmin,
        // 便 15：まだ答えていない教材の質問の数
        lesson_open: openLessonQuestions(byCustomer.get(id)).length,
        last_at: last ? last.occurred_at : null,
        last_from: last ? fromOf(last) : null,
        last_text: last ? snippet(last) : "",
      };
    }).filter((r) => r.last_at);
    if (only_unreplied === true || only_unreplied === "true") rooms = rooms.filter((r) => r.unreplied > 0);
    rooms.sort((a, b) =>
      (b.unreplied > 0) - (a.unreplied > 0)
      || (a.unreplied > 0 ? String(a.oldest_unreplied_at).localeCompare(String(b.oldest_unreplied_at)) : 0)
      || (b.unread_for_admin > 0) - (a.unread_for_admin > 0)
      || String(b.last_at).localeCompare(String(a.last_at)));
    return { ok: true, count: rooms.length, unreplied_total: rooms.reduce((n, r) => n + r.unreplied, 0), rooms };
  },

  // 1 部屋のやりとり。mark_read が真なら、シアニンが読んだ印を積む（新しいものがあるときだけ）
  async getRoom(env, { person_id, mark_read = false }, actor = "admin") {
    if (!UUID_RE.test(String(person_id || ""))) return { ok: false, error: "bad_person_id" };
    const [person] = await db(env, "GET", `customers?select=id,name,email&id=eq.${person_id}`);
    if (!person) return { ok: true, found: false };
    const evs = await roomEvents(env, person_id);
    const s = roomState(evs);
    const messages = evs.filter((e) => e.type !== "room_read").map((e) => toMessage(e, s));
    if ((mark_read === true || mark_read === "true") && messages.length && s.lastMessageId > s.adminReadUpto) {
      await addEvent(env, person_id, "room_read", { by: "admin", upto: s.lastMessageId }, actor);
    }
    return {
      ok: true, found: true, person,
      unreplied: s.unreplied.map((e) => e.id),
      count: messages.length,
      messages,
      // 便 15b：やり取りの枠に出す 1 行の知らせ（予約・申込・申し込み・フォームの回答）
      notices: await roomNotices(db, env, person_id),
    };
  },

  // 3 欄で返す。reply_to を省くと、いちばん古い未返信に返す
  async returnCorrection(env, { person_id, reply_to, original, corrected, comment = "", notes }, actor) {
    if (!UUID_RE.test(String(person_id || ""))) return { ok: false, error: "bad_person_id" };
    const corr = String(corrected ?? "").trim();
    if (!corr) return { ok: false, error: "need_corrected" };
    if (corr.length > TEXT_MAX || String(comment).length > TEXT_MAX || String(original ?? "").length > TEXT_MAX) {
      return { ok: false, error: "too_long", max: TEXT_MAX };
    }
    const [person] = await db(env, "GET", `customers?select=id&id=eq.${person_id}`);
    if (!person) return { ok: true, found: false };
    const evs = await roomEvents(env, person_id);
    const s = roomState(evs);
    let target;
    if (reply_to !== undefined && reply_to !== null && reply_to !== "") {
      target = evs.find((e) => e.type === "correction_submitted" && String(e.id) === String(reply_to));
      if (!target) return { ok: false, error: "reply_to_not_found" };
    } else {
      target = s.unreplied[0];
      if (!target) return { ok: false, error: "nothing_to_return" };
    }
    const orig = String(original ?? "").trim() || String((target.payload && target.payload.text) || "");
    // 便 6a：長文の指摘。引用は原文に必ずある文字列（無ければ返さずに止める）
    const nn = normalizeNotes(notes, orig);
    if (!nn.ok) return nn;
    const ev = await addEvent(env, person_id, "correction_returned", {
      reply_to: target.id,
      original: orig,
      corrected: corr,
      comment: String(comment || "").trim(),
      ...(nn.notes.length ? { notes: nn.notes } : {}),
    }, actor);
    const pushed = await push.sendTo(env, person_id, { title: "添削が返ってきました", body: "添削ルームで、原文・添削後・コメントを見られます", url: "/app#room/corr", tag: "room" });
    return { ok: true, found: true, id: ev.id, reply_to: target.id, remaining_unreplied: s.unreplied.filter((e) => e.id !== target.id).length, pushed: pushed.sent || 0 };
  },
};

// チャットの便 C1（2026-11-07）：人ごとのチャット（部屋＋メモ・後で・タスク・履歴）。中身は src/chat.js
// チャットの便 C2b（2026-11-07）：グループチャット。中身は src/groups.js・表は supabase/c2b_chat_groups.sql
// C2b-2：名前の 3 種類（本名・ニックネーム・LINE 名）。中身は src/names.js
const nicks = makeNames({ db });
const groups = makeGroups({ db, push, logInbound, names: (env) => students.load(env), nicks });
// 公式サイトの作り直し 便 5：公式サイトのチャット（1 対 1 は会員サイトのやり取りと同じ部屋・グループは入っている所だけ）
const siteChat = makeSiteChat({ db, addEvent, roomEvents, roomState, groups, nicks, push, logInbound, siteHome });
const chat = makeChat({ db, addEvent, core, logInbound, line, groups, nicks });
// チャットの便 C3：右の「AI」タブ（Workers AI・結び AI）。中身は src/chatai.js
const chatAi = makeChatAi({ chat, groups, logInbound });

// 便 8g-3：一言の下書き。AI が組んだコネクタ（1〜10 本）を、動かさない下書きのまま 1 回で作り、企画に入れる。
// 企画は campaign_id（いまある企画）か campaign_title（新しく作る）。動かすのは set_step で active true（承認）。
// 途中で 1 本でも形が合わなければそこで止め、それまでに作った下書きの番号を返す（下書きは動かないので害は無い）
const DRAFT_MAX = 10;
async function draftFlow(env, { campaign_id = null, campaign_title = "", starts_on = null, connectors } = {}, actor = "mcp") {
  const list = Array.isArray(connectors) ? connectors : [];
  if (!list.length || list.length > DRAFT_MAX) return { ok: false, error: "need_connectors", min: 1, max: DRAFT_MAX };
  let cid = campaign_id || null, cname = null;
  if (!cid && String(campaign_title || "").trim()) {
    const c = await plan.createCampaign(env, { title: campaign_title, starts_on }, actor);
    if (!c.ok) return c;
    cid = c.campaign.id; cname = c.campaign.name;
  }
  const created = [];
  for (let i = 0; i < list.length; i++) {
    const c = { ...(list[i] || {}) };
    const role = String(c.role || "").slice(0, 60);
    // 便 8g-4：コネクタごとにブロック名を付けられる（企画に入れるときだけ効く）
    const blockName = c.block_name;
    delete c.id; delete c.role; delete c.sort; delete c.block_name;
    c.active = false;
    const r = await deliver.setStep(env, c, actor);
    if (!r.ok) return { ok: false, error: r.error, index: i, created, campaign_id: cid, note: "ここまでの下書きは作ってある（動いていない）" };
    created.push(r.step.id);
    if (cid) {
      const a = await plan.setPartCampaign(env, { part_type: "step", part_id: r.step.id, campaign_id: cid, role, ...(blockName !== undefined ? { block_name: blockName } : {}) }, actor);
      if (!a.ok) return { ok: false, error: a.error, index: i, created, campaign_id: cid };
      cname = a.campaign_name;
    }
  }
  const bp = cid ? await plan.blueprint(env, { campaign_id: cid }) : null;
  return {
    ok: true, created: created.length, step_ids: created, campaign_id: cid, campaign_name: cname,
    note: "すべて下書き（動いていない）。画面の「配信」で直し、動かすのは set_step で active true（承認）",
    blueprint: bp && bp.ok ? { parts: bp.parts.map((p) => ({ key: p.key, name: p.name, inner_name: p.inner_name, state: p.state, outside: !!p.outside })), edges: bp.edges } : null,
  };
}

// 便 6a：返した添削を新しい順に（生徒の振り返りと同じ中身）
async function listCorrections(env, { person_id, limit } = {}) {
  if (!UUID_RE.test(String(person_id || ""))) return { ok: false, error: "bad_person_id" };
  const [person] = await db(env, "GET", `customers?select=id&id=eq.${person_id}`);
  if (!person) return { ok: true, found: false };
  const evs = await roomEvents(env, person_id);
  const s = roomState(evs);
  const n = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const items = evs.filter((e) => e.type === "correction_returned").reverse().slice(0, n).map((e) => toMessage(e, s));
  return { ok: true, found: true, count: items.length, total: evs.filter((e) => e.type === "correction_returned").length, corrections: items };
}

// 添削ルームの出来事を古い順に読む（person_id を省くと全部屋）
async function roomEvents(env, personId) {
  let q = `events?select=id,customer_id,type,payload,actor,occurred_at&type=in.(${ROOM_TYPES.join(",")})&order=id.asc&limit=5000`;
  if (personId) q += `&customer_id=eq.${personId}`;
  return await db(env, "GET", q);
}

// 1 部屋の状態を出来事から計算する（未返信・どこまで読んだか）
function roomState(evs) {
  const replied = new Set(evs.filter((e) => e.type === "correction_returned").map((e) => String(e.payload && e.payload.reply_to)));
  const msgs = evs.filter((e) => e.type !== "room_read");
  const readUpto = (by) => evs.filter((e) => e.type === "room_read" && e.payload && e.payload.by === by)
    .reduce((m, e) => Math.max(m, Number(e.payload.upto) || 0), 0);
  const studentReadUpto = readUpto("student");
  const adminReadUpto = readUpto("admin");
  return {
    unreplied: msgs.filter((e) => e.type === "correction_submitted" && !replied.has(String(e.id))),
    studentReadUpto,
    adminReadUpto,
    lastMessageId: msgs.length ? msgs[msgs.length - 1].id : 0,
    unreadForAdmin: msgs.filter((e) => fromOf(e) === "student" && e.id > adminReadUpto).length,
    unreadForStudent: msgs.filter((e) => fromOf(e) === "cyanin" && e.id > studentReadUpto).length,
    replied,
  };
}

function toMessage(e, s) {
  const p = e.payload || {};
  // 便 8f-3：チャット（添削以外のやりとり）。kind で添削と分ける
  if (e.type === "room_chat") {
    const from = fromOf(e);
    return {
      id: e.id, kind: "chat", from, at: e.occurred_at, actor: e.actor,
      text: p.text || "", images: Array.isArray(p.images) ? p.images : [],
      // 便 15：教材の質問と、その答え
      ...(p.lesson ? { lesson: { id: p.lesson.id, title: p.lesson.title || "" } } : {}), ...(p.reply_to != null ? { reply_to: p.reply_to } : {}),
      ...(from === "student" ? { read_by_cyanin: e.id <= s.adminReadUpto } : { read_by_student: e.id <= s.studentReadUpto }),
    };
  }
  if (e.type === "correction_submitted") {
    return {
      id: e.id, kind: "correction", from: "student", at: e.occurred_at,
      text: p.text || "", images: Array.isArray(p.images) ? p.images : [],
      replied: s.replied.has(String(e.id)),
      read_by_cyanin: e.id <= s.adminReadUpto,
    };
  }
  return {
    id: e.id, kind: "correction", from: "cyanin", at: e.occurred_at, actor: e.actor,
    reply_to: p.reply_to, original: p.original || "", corrected: p.corrected || "", comment: p.comment || "",
    notes: Array.isArray(p.notes) ? p.notes : [],
    read_by_student: e.id <= s.studentReadUpto,
  };
}

function snippet(e) {
  const p = e.payload || {};
  const t = e.type === "correction_submitted" || e.type === "room_chat"
    ? (p.text || (p.images && p.images.length ? "（画像）" : ""))
    : (p.comment || p.corrected || "");
  return String(t).replace(/\s+/g, " ").slice(0, 60);
}

// 関門 1：生徒の画面で開けるのは full（先行で試す・ゲスト・シアニン）か contract（ご契約だけ）。
// 便 B（2026-11-24）：無料会員（権利 free だけ）は free（チャット・グループ・free に開いた会員サイトの棚）
async function studentAccess(env, customer, email) {
  const [ent, admin] = await Promise.all([sell.entitlement(env, customer.id), learn.isAdminEmail(env, email)]);
  return { ent, admin, access: studentTier(ent, admin) };
}
// 便 2（関門 5）：右上の「アプリ一覧」に出す、この人が開けるアプリの名前（権利 × 開くものの表 member_access）。共通の外枠の門番の答えと同じ形
// 生徒のホームの版（2026-11-04）。権利の名前は門番の member_entitlement のキー
export function homeTier(admin, ent) {
  if (admin) return "lab";
  const g = new Set((ent && ent.grants) || []);
  if ([...g].some((k) => /^shiarabo_(basic|pilot|next_)/.test(k) || k === "guest")) return "lab";
  if (g.has("shiarabo_monitor")) return "mon";
  if (g.has("note_membership")) return "mem";
  return "lab";
}
async function openAppTargets(env, ent) {
  const keys = (ent && ent.grants) || [];
  if (!keys.length) return [];
  const rows = await db(env, "GET", `member_access?select=target&entitlement_key=in.(${keys.map(encodeURIComponent).join(",")})&limit=1000`);
  return [...new Set(rows.map((r) => r.target))];
}
const NOT_MEMBER = { ok: false, error: "not_member", note: "この画面はしあらぼの会員向けです" };
// スキルを見せる権利のキー。false＝見せない／null＝シアニン（全部）／配列＝その人の門番のキー（会員は shiarabo_basic として数える）
export function skillKeys(sa) {
  if (sa.admin) return null;
  const waiting = memberWaiting(sa.ent);
  if (sa.access !== "full" && !waiting) return false;
  const keys = [...((sa.ent && sa.ent.gate_keys) || [])];
  if (waiting && !keys.includes("shiarabo_basic")) keys.push("shiarabo_basic");
  return keys;
}

async function customerByEmail(env, email) {
  const [c] = await db(env, "GET", `customers?select=id,name,email&email=eq.${encodeURIComponent(email)}`);
  return c || null;
}

// 画像の置き場の名前：room/<顧客の番号>/<ばらばらの番号>.<種類>
function imageOwner(key) {
  const m = String(key || "").match(/^room\/([0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/i);
  return m ? m[1] : null;
}

async function serveImage(env, key) {
  if (!env.IMAGES) return json({ ok: false, error: "no_image_store" }, 503);
  const obj = await env.IMAGES.get(key);
  if (!obj) return json({ ok: false, error: "not_found" }, 404);
  return new Response(obj.body, {
    headers: {
      "content-type": (obj.httpMetadata && obj.httpMetadata.contentType) || "application/octet-stream",
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}

// ---------- /api ----------

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/health") {
    const missing = missingConfig(env);
    let dbOk = null;
    if (!missing.includes("SUPABASE_URL") && !missing.includes("SUPABASE_SECRET_KEY")) {
      try { await db(env, "GET", "lessons?select=id&limit=1"); dbOk = true; } catch (e) { dbOk = String(e.message).slice(0, 200); }
    }
    // 便 6a：学ぶくんの教材を読めるか（本番の置き場だけ）
    let manabu = null;
    if (dbOk === true) {
      try { await db(env, "GET", "mn_lessons?select=lesson_id&limit=1"); manabu = true; } catch (e) { manabu = String(e.message).slice(0, 200); }
    }
    const pay = bin3.univapayState(env);
    let mail;
    try { mail = await bin3.mailState(env); } catch (e) { mail = { binding: !!env.EMAIL, from: null, scope: null, error: String(e.message).slice(0, 200) }; }
    return json({
      ok: missing.length === 0 && dbOk === true, version: VERSION, missing_settings: missing, db: dbOk, images: !!env.IMAGES,
      store: env.B_MISSING ? "missing" : "production", manabu, public_origin: env.PUBLIC_ORIGIN || null,
      // 便 R1：公開の入口の守り。bot_check は両方の鍵がそろったときだけ on。ip_limit は Cloudflare の回数制限の結び
      shield: { bot_check: botCheckOn(env), site_key: !!env.TURNSTILE_SITE_KEY, secret_key: !!env.TURNSTILE_SECRET_KEY, ip_limit: !!(env.PUBLIC_LIMIT && env.HIT_LIMIT) },
      univapay: { configured: pay.configured, mode: pay.mode, store: !!pay.store_id },
      mail: { binding: mail.binding, from: mail.from, from_name: mail.from_name || null, reply_to: mail.reply_to || null, scope: mail.scope, open_to_all: mail.scope === "all", auth_hook: !!env.B_AUTH_HOOK_SECRET, ...(mail.error ? { error: mail.error } : {}) },
    });
  }

  if (path === "/api/config") {
    return json({
      supabaseUrl: env.SUPABASE_URL || null,
      supabaseKey: env.SUPABASE_PUBLISHABLE_KEY || null,
      univapayAppId: bin3.univapayState(env).app_id,
      univapayMode: bin3.univapayState(env).mode || null,
      // 便 R1：ロボット判定の表示用の鍵（判定を掛けるときだけ。公開してよい値）
      botSiteKey: botSiteKey(env),
      version: VERSION,
    });
  }

  const missing = missingConfig(env);
  if (missing.length) return json({ ok: false, error: "not_configured", missing_settings: missing }, 503);

  // 登録（公開の面）
  // 便 7c-1 の続き：台帳（member）にいるのに、まだ Supabase のログインの番号が無い人（ポータル時代の会員）が、ログインの頁でリンクを受け取れるようにする。
  // 台帳にいる人だけ、ログインの番号を先に作る（メールは確かめ済みにする）。台帳にいない人には何も作らない。返事はどちらも同じ形
  if (path === "/api/login/prepare" && method === "POST") {
    const stop = await guardPublic(request, env, "login_prepare", { ip: "public" });
    if (stop) return stop;
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: "bad_email" }, 400);
    const [c] = await db(env, "GET", `customers?select=id,auth_user_id&email=eq.${encodeURIComponent(email)}`);
    let created = false;
    // 2026-11-25 Naoki：無料会員（free だけの人）には会員サイトのログインを渡さない。公式サイトのログインを使う
    const memberLike = c && !c.auth_user_id ? !siteOnly(await sell.entitlement(env, c.id).catch(() => null)) : false;
    if (c && !c.auth_user_id && memberLike) {
      const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users`, { method: "POST", headers: secretHeaders(env), body: JSON.stringify({ email, email_confirm: true }) });
      created = res.ok; // 既にある（422）ときは作らずに進む
      if (!res.ok && res.status !== 422) await logInbound(env, "login_prepare", { email }, { ok: false, status: res.status, body: (await res.text()).slice(0, 200) }, res.status);
    }
    if (created) await logInbound(env, "login_prepare", { email }, { ok: true, created: true }, 200);
    return json({ ok: true });
  }

  // 契約の便 2（ShiaSign）：相手が署名するページの口（ログイン不要・鍵はリンクのハッシュ部分で受け取る・本文の POST だけ）
  if (path.startsWith("/api/sign/") && method === "POST") {
    const stop = await guardPublic(request, env, "sign", { ip: "public" }); if (stop) return stop;
    const b = await request.json().catch(() => ({}));
    const SIGN_ST = { bad_link: 404, cancelled: 410, expired: 410, already_signed: 409, need_code: 401, no_file: 404 };
    if (path === "/api/sign/open") { const r = await contractSign.open(env, b); return json(r, r.ok ? 200 : SIGN_ST[r.error] || 400); }
    if (path === "/api/sign/code") { const r = await contractSign.sendCode(env, b); return json(r, r.ok ? 200 : SIGN_ST[r.error] || 400); }
    if (path === "/api/sign/verify") { const r = await contractSign.verify(env, b); return json(r, r.ok ? 200 : SIGN_ST[r.error] || 400); }
    if (path === "/api/sign/pdf") { const r = await contractSign.pdf(env, b); return r.response || json({ ok: false, error: r.error }, SIGN_ST[r.error] || 400); }
    if (path === "/api/sign/submit") { const r = await contractSign.submit(env, b, { ip: clientIp(request), ua: request.headers.get("user-agent") || "", country: request.cf && request.cf.country || null }); return json(r, r.ok ? 200 : SIGN_ST[r.error] || 400); }
    if (path === "/api/sign/receipt") { const r = await contractSign.receipt(env, b); return r.response || json({ ok: false, error: r.error }, SIGN_ST[r.error] || 400); }
    return json({ ok: false, error: "not_found" }, 404);
  }

  if (path === "/api/register" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const stop = await guardPublic(request, env, "register", { ip: "public", bot: true, token: body.turnstile, email: body.email || "" });
    if (stop) return stop;
    const r = await registerPerson(env, body);
    return json(r.ok ? { ok: true, is_new: r.is_new, free: r.free } : r, r.ok ? 200 : 400);
  }

  // 招待リンク（2026-10-30）：リンクの中身を見る・Google で登録して受け取る（ログイン不要。Google の印をサーバーで確かめる）
  if (path === "/api/invite" && method === "GET") {
    const stop = await guardPublic(request, env, "invite", { ip: "public" });
    if (stop) return stop;
    const r = await invite.publicView(env, url.searchParams.get("t") || "");
    return json(r, r.ok ? 200 : 404);
  }
  if (path === "/api/invite/accept" && method === "POST") {
    const stop = await guardPublic(request, env, "invite", { ip: "public" });
    if (stop) return stop;
    const body = await request.json().catch(() => ({}));
    const r = await invite.accept(env, { token: body.t, id_token: body.id_token });
    return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400);
  }

  // 便 14b：LINE の友だちが「メールを登録」のリンクの頁から送る（ログイン不要・リンクの印で確かめる）
  if (path === "/api/line/link" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const stop = await guardPublic(request, env, "line_link", { ip: "public", email: body.email || "" });
    if (stop) return stop;
    const r = await line.link(env, body);
    // 便 T3：結ばれたら、登録直後の LINE（待ち 0 時間のステップ）をすぐ送る。失敗しても毎時の定時で送り直す
    if (r.ok && !r.already && r.person_id) { try { await deliver.runNow(env, { trigger: "line_linked", customer_id: r.person_id }); } catch (e) { await logInbound(env, "line_link_now", { }, { ok: false, error: String(e && e.message || e).slice(0, 200) }, 500); } }
    const { person_id, ...pub } = r;
    return json(pub, r.ok ? 200 : 400);
  }

  // 便 11a：公開のフォーム（ログイン不要）。/form?f=slug の頁がここを読む・送る
  const pf = path.match(/^[/]api[/]forms[/]([a-z0-9-]{2,41})$/);
  if (pf && method === "GET") { const r = await forms.publicForm(env, pf[1]); return json(r.ok ? { ...r, bot_site_key: botSiteKey(env) } : r, r.ok ? 200 : 404); }
  if (pf && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const stop = await guardPublic(request, env, "form", { ip: "public", bot: true, token: body.turnstile, email: body.email || "" });
    if (stop) return stop;
    const r = await forms.submit(env, pf[1], body);
    if (r.ok) delete r.id; // 台帳の番号は外へ出さない
    return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400);
  }

  // B の便 6a：公開の面（公式サイトの公開中の記事と教材の数。ログイン不要・中身や動画は出さない）
  if (path === "/api/public/front" && method === "GET") {
    return json(await learn.publicFront(env), 200, { "cache-control": "public, max-age=300" });
  }

  // B の便 4：商品の一覧（サイトに出すものだけ。?id= を付けると、出していなくても売っているもの 1 つ＝紹介用のリンク）
  if (path === "/api/products" && method === "GET") {
    return json(await sell.listForSite(env, url.searchParams.get("id") || ""));
  }
  // 窓を開く前の確かめ（登録済みか・売っているか・売り切れ・重ねて買えない商品をもう持っていないか）
  if (path === "/api/checkout/prepare" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const r = await sell.prepare(env, body);
    return json(r, r.ok ? 200 : 400);
  }
  // 決済の確かめ（ウィジェットのあと。ログインの前でも来る）。商品を指定したら便 4 の道、無ければ便 3 の見本のプラン
  if (path === "/api/checkout/confirm" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const r = body.product_id ? await sell.confirm(env, body) : { ok: false, error: "product_id_required" };
    await logInbound(env, "checkout", { email: body.email || null, product_id: body.product_id || null, charge_id: body.charge_id || null, subscription_id: body.subscription_id || null, raw_keys: body.raw && typeof body.raw === "object" ? Object.keys(body.raw) : null }, { ok: r.ok, error: r.error || null, detail: r.detail || null }, r.ok ? 200 : 400);
    return json(r, r.ok ? 200 : 400);
  }
  if (path === "/api/webhooks/univapay" && method === "POST") return await bin3.handleWebhook(request, env);
  if (path === "/api/unsubscribe") return await bin3.handleUnsubscribe(request, env, url);
  // B の便 5：Supabase の「メールを送る引き金」。ログインのリンクを Cloudflare から送る（署名で Supabase からと確かめる）

  // ログイン画面の見た目（ロゴの文字・色・ひとこと）。ログインの前に読むので鍵は要らない
  if (path === "/api/site-look" && method === "GET") return json(await mypage.publicLook(env), 200, { "cache-control": "public, max-age=60" });
  // 生徒：マイページ（公開中の版に、その人の中身を入れた HTML。生徒の画面は区切った枠に出す）
  if (path === "/api/mypage" && method === "GET") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const [customer] = await db(env, "GET", `customers?select=*&email=eq.${encodeURIComponent(v.email)}`);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if ((await studentAccess(env, customer, v.email)).access !== "full") return json(NOT_MEMBER, 403);
    return json(await mypage.forStudent(env, customer, v.email));
  }
  // 便B（2026-11-06）：録画のコンテンツを開く。ログインとそのコンテンツを見られるかを確かめてから、6 時間の住所を渡す
  const mr = path.match(/^[/]api[/]me[/]rec[/]([A-Za-z0-9-]{8,64})$/);
  if (mr && method === "GET") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if ((await studentAccess(env, customer, v.email)).access === "contract") return json(NOT_MEMBER, 403); // 無料会員も、free に開いた棚の録画は見られる（見られるかは learn.recFor が権利で決める）
    const l = await learn.recFor(env, customer, v.email, mr[1]);
    if (!l) return json({ ok: false, error: "not_found" }, 404);
    if (!env.ZOOM) return json({ ok: false, error: "no_binding" }, 503);
    // 便 B2：見る画面はマーケくんで組む。文字起こし・目次・要約と、映像の置き場を入れた合言葉の住所を返す
    const d = await env.ZOOM.member_data(l.rec_id);
    if (!d || !d.ok) return json({ ok: false, error: "not_found" }, 404);
    const t = await makeRecToken(env.MCP_SECRET, { lesson: mr[1], key: d.video_key });
    return json({ ok: true, video: "/learn/rec/video?t=" + encodeURIComponent(t), date: d.date || null, summary: d.summary || "", chapters: d.chapters || [], cues: d.cues || [] }, 200, { "cache-control": "no-store" });
  }
  // スキルズの管理 3便目（2026-11-15 Naoki OK 15:45）：生徒に出しているスキル（正本 shia2n-skills の public の枝）の並びと zip。
  // 開けるのは会員（マイページの準備中の人も）と、マイページの全部が開く人。読むのは shia2n-mcp の SkillsReader（GitHub の鍵はあちらだけ）
  if ((path === "/api/me/skills" || /^[/]api[/]me[/]skills[/][A-Za-z0-9_-]{2,80}[.]zip$/.test(path)) && method === "GET") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    const sa = await studentAccess(env, customer, v.email);
    const keys = skillKeys(sa);
    if (keys === false) return json(NOT_MEMBER, 403);
    if (!env.SKILLS) return json({ ok: false, error: "no_binding" }, 503);
    if (path === "/api/me/skills") {
      const r = await env.SKILLS.list(keys);
      if (!r || !r.ok) return json({ ok: false, error: "skills_unavailable" }, 502);
      return json({ ok: true, skills: r.skills }, 200, { "cache-control": "no-store" });
    }
    const name = path.slice("/api/me/skills/".length, -".zip".length);
    const z = await env.SKILLS.zip(name, keys);
    if (!z || !z.ok) return json({ ok: false, error: z && z.error === "not_found" ? "not_found" : "skills_unavailable" }, z && z.error === "not_found" ? 404 : 502);
    return new Response(z.bytes, { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${String(z.filename).replace(/[^A-Za-z0-9._-]/g, "")}"`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  // 生徒：自分の情報・教材・お知らせ
  if (path === "/api/me" && method === "GET") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    let [customer] = await db(env, "GET", `customers?select=*&email=eq.${encodeURIComponent(v.email)}`);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if (!customer.auth_user_id) {
      [customer] = await db(env, "PATCH", `customers?id=eq.${customer.id}`, { auth_user_id: v.user.id }, "return=representation");
    }
    if (url.searchParams.get("fresh") === "1") await addEvent(env, customer.id, "login", {}, "site");
    const sa = await studentAccess(env, customer, v.email);
    if (sa.access === "contract") {
      return json({ ok: true, access: "contract", member_waiting: memberWaiting(sa.ent), site_member: siteOnly(sa.ent), site_login_url: `${pages.pagesOrigin(env)}/login`, admin: false, apps: [], me: { name: customer.name, email: customer.email, source: customer.source },
        lessons: [], announcements: [], viewed: [], library: { source: "manabu", member: false, lesson_count: 0, programs: [] },
        room_unread: 0, entitlement: sa.ent, community: null, community_url: null, referral: null,
        // 2026-11-05：個別相談の予約は、マイページを開く前の生徒（ご契約だけの画面）でも、種類の権利が合えば出す
        booking_ready: await booking.readyFor(env, customer, sa.ent, sa.admin).catch(() => false) });
    }
    // 2026-11-15 Naoki「生徒側の会員サイトが重い」：ここまで 1 つずつ順に待っていた読み込みを、互いに関係しないものは同時に読む。
    // かかった時間は Server-Timing に出す（ブラウザの開発ツールで、どれが重いかを見るため）
    const T = {};
    const timed = (name, p) => { const t0 = Date.now(); return Promise.resolve(p).then((x) => { T[name] = Date.now() - t0; return x; }); };
    const ent = sa.ent;
    const tier = homeTier(sa.admin, ent);
    const [lib, announcements, viewed, roomEv, community, openTargets, markList, homeRows, referral, bookingReady, goalsReady] = await Promise.all([
      timed("lessons", learn.lessonsFor(env, customer, v.email)),
      timed("news", db(env, "GET", newsQuery(env, 20))), // 便 25：下書き・取り下げ・まだ日時の来ていないものは出さない
      timed("viewed", db(env, "GET", `events?select=payload,occurred_at&customer_id=eq.${customer.id}&type=eq.lesson_viewed&order=occurred_at.desc&limit=3000`)),
      timed("room", roomEvents(env, customer.id)),
      timed("community", communityFor(env, ent, v.email)),
      timed("apps", sa.admin ? null : openAppTargets(env, ent)),
      timed("marks", marks.all(env, customer.id)), // 便 B2：お気に入り・視聴済み・自分のラベル
      timed("home_rows", (async () => { try { const h = await site.homeRows(env); return (h.rows && h.rows[tier]) || null; } catch { return null; } })()),
      timed("referral", refer.mine(env, customer, url.origin)), // 便 8g-2：自分の紹介のリンクと数（紹介した人の名前は出さない）
      timed("booking", booking.readyFor(env, customer, ent, sa.admin).catch(() => false)),
      timed("goals", goals.isStudent(env, customer.id).catch(() => false)),
    ]);
    const viewedIds = [...new Set(viewed.map((e) => e.payload && e.payload.lesson_id).filter(Boolean))];
    // 生徒のホーム（2026-11-04）：見た記録を新しい順に（学びの記録・続きから・おすすめに使う）
    const views = viewed.filter((e) => e.payload && e.payload.lesson_id).slice(0, 1000).map((e) => ({ id: e.payload.lesson_id, at: e.occurred_at }));
    const room = roomState(roomEv);
    const open = sa.admin ? null : new Set(openTargets || []);
    const isFree = sa.access === "free"; // 無料会員：アプリ・目標・紹介は出さない
    return json({
      ok: true, access: sa.access, admin: sa.admin, apps: sa.admin || isFree ? [] : openTargets,
      // 生徒の画面の「アプリ」（2026-11-04）：公開しているアプリの全部と、その人が開けるか。管理者は全部開ける
      app_catalog: isFree ? [] : PUBLISH_APPS.filter((a) => APP_URLS[a.target]).map((a) => ({ target: a.target, name: a.name, url: APP_URLS[a.target], open: !open || open.has(a.target) })),
      me: { name: customer.name, email: customer.email, source: customer.source },
      lessons: lib.flat, announcements, viewed: viewedIds, views,
      marks: markList,
      // 版（ホームの段の並びを決める）：メンシプだけの人は mem、モニターは mon、ほかは lab
      tier,
      // 版ごとのホームの段（管理画面で決めた並び。空なら決まった並び）
      home_rows: homeRows,
      library: { source: lib.source, member: lib.member, lesson_count: lib.lesson_count, programs: lib.programs },
      room_unread: room.unreadForStudent,
      entitlement: ent,
      community: community.state,
      community_url: community.url,
      referral: isFree ? null : referral,
      // 予約（2026-11-05）：その人の権利で予約できる個別相談の種類（audience=member）が 1 つでもあれば、左のメニューに出る
      booking_ready: bookingReady,
      // 目標タブ（2026-10-30）：しあらぼ管理の生徒に結ばれた人だけ（ゲストには出ない）
      goals_ready: isFree ? false : goalsReady,
    }, 200, { "server-timing": Object.entries(T).map(([k, ms]) => `${k};dur=${ms}`).join(", ") });
  }

  // 目標タブ（2026-10-30）：自分の目標を読む・日報と週報を書く。マイページの全部が開く人で、しあらぼ管理の生徒に結ばれた人だけ
  // 目標達成くん 3 便目（2026-11-05）：週報を出す（生徒が自分の分だけ）
  if (path === "/api/me/goals/review" && method === "POST") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if ((await studentAccess(env, customer, v.email)).access !== "full") return json(NOT_MEMBER, 403);
    const body = await request.json().catch(() => ({}));
    const r = await goals.submitReview(env, customer.id, body);
    if (r.ok) await addEvent(env, customer.id, "goal_review_submitted", { week_no: r.review.week_no, week_start: r.review.week_start }, "site");
    return json(r, r.ok ? 200 : r.error === "not_student" ? 404 : 400);
  }
  // 目標達成くん（2026-11-05）：13 週の設計を保存する（生徒が自分の分だけ）
  if (path === "/api/me/goals/plan" && method === "PUT") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if ((await studentAccess(env, customer, v.email)).access !== "full") return json(NOT_MEMBER, 403);
    const body = await request.json().catch(() => ({}));
    const r = await goals.savePlan(env, customer.id, body);
    return json(r, r.ok ? 200 : r.error === "not_student" ? 404 : 400);
  }
  // 目標達成くん 6 便目（2026-11-05）：シアニンと決めた下書きを、始める・今のままにする・元に戻す（生徒が自分の分だけ）
  if (path === "/api/me/goals/draft" && method === "POST") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if ((await studentAccess(env, customer, v.email)).access !== "full") return json(NOT_MEMBER, 403);
    const body = await request.json().catch(() => ({}));
    const r = await goals.draftAction(env, customer.id, body);
    if (r.ok && body.action !== "undo") await addEvent(env, customer.id, body.action === "start" ? "goal_draft_started" : "goal_draft_kept", {}, "site");
    return json(r, r.ok ? 200 : r.error === "not_student" ? 404 : 400);
  }
  if (path === "/api/me/goals" && method === "GET") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if ((await studentAccess(env, customer, v.email)).access !== "full") return json(NOT_MEMBER, 403);
    const r = await goals.view(env, customer.id);
    return json(r, r.ok ? 200 : 404);
  }

  // 便 8g-1：生徒のスマホの通知（自分の端末だけ）。GET＝公開の鍵と自分の端末の数／POST＝購読／DELETE＝やめる
  if (path === "/api/me/push") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if (method === "GET") { const r = await push.studentStatus(env, customer.id); return json(r, r.ok === false ? 400 : 200); }
    const body = await request.json().catch(() => ({}));
    if (method === "POST") { const r = await push.subscribe(env, v.email, body, "student"); return json(r, r.ok === false ? 400 : 200); }
    if (method === "DELETE") return json(await push.unsubscribe(env, v.email, body, "student"));
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  // 便 R3：生徒が自分の契約を見て、定期を止める（自分の分だけ。分割は止めない）
  if (path === "/api/me/subscriptions" || path === "/api/me/subscriptions/cancel") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if (path === "/api/me/subscriptions" && method === "GET") return json(await sell.mySubscriptions(env, customer));
    if (path === "/api/me/subscriptions/cancel" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await sell.cancelOwnSubscription(env, customer, body);
      await logInbound(env, "self_cancel", { customer_id: customer.id, subscription_id: body.subscription_id || null }, { ok: r.ok, error: r.error || null, keep_until: r.keep_until || null }, r.ok ? 200 : 400);
      return json(r, r.ok ? 200 : 400);
    }
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  // 生徒：個別相談の予約とセミナー（便 4）
  if (path === "/api/booking" || path.startsWith("/api/booking/") || path.startsWith("/api/seminars/")) {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    // 2026-11-05：個別相談はマーケくんの予約の種類（audience=member）で受ける。セミナーの申し込みは準備中のまま
    if (path === "/api/booking" || path === "/api/booking/cancel") {
      // 予約できるかは種類ごとの権利で決める（マイページを開く前の生徒＝ご契約だけの画面の人も、権利が合えば予約できる）
      const sa = await studentAccess(env, customer, v.email);
      if (method === "GET" && path === "/api/booking") {
        const r = await booking.forMember(env, customer, sa.ent, sa.admin);
        return json({ ...r, seminars: [], note: r.ready ? "" : "いま予約できる個別相談はありません" });
      }
      const body = await request.json().catch(() => ({}));
      if (method === "POST" && path === "/api/booking") { const r = await booking.memberBook(env, { id: customer.id, name: customer.name, email: customer.email }, sa.ent, sa.admin, body); return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400); }
      if (method === "POST" && path === "/api/booking/cancel") { const r = await booking.memberCancel(env, { id: customer.id, name: customer.name, email: customer.email }, body); return json(r, r.ok ? 200 : r.error === "too_late" ? 400 : 404); }
    }
    return json({ ok: false, error: "not_ready" }, 403);
  }

  // 生徒：教材の下の質問と答え・自分のメモ（便 15）
  if (path === "/api/lesson/notes" || path === "/api/lesson/memo" || path === "/api/lesson/mark" || path === "/api/lesson/labels") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    if ((await studentAccess(env, customer, v.email)).access === "contract") return json(NOT_MEMBER, 403);
    if (path === "/api/lesson/notes" && method === "GET") {
      const r = await lessonqa.notes(env, customer, v.email, url.searchParams.get("lesson_id"), roomEvents);
      return json(r, r.ok ? 200 : 404);
    }
    if (path === "/api/lesson/memo" && method === "POST") {
      const r = await lessonqa.setMemo(env, customer, v.email, await request.json().catch(() => ({})));
      return json(r, r.ok ? 200 : 400);
    }
    // 便 B2（2026-11-06）：お気に入り・視聴済み・自分のラベル
    if (path === "/api/lesson/mark" && method === "POST") {
      const r = await marks.set(env, customer, await request.json().catch(() => ({})));
      return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/lesson/labels" && method === "POST") {
      const r = await marks.editLabel(env, customer, await request.json().catch(() => ({})));
      return json(r, r.ok ? 200 : 400);
    }
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  // 生徒：添削ルーム（自分の部屋だけ）
  if (path.startsWith("/api/room")) {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const customer = await customerByEmail(env, v.email);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    const roomAccess = (await studentAccess(env, customer, v.email)).access;
    if (roomAccess === "contract") return json(NOT_MEMBER, 403);

    if (path === "/api/room" && method === "GET") {
      const evs = await roomEvents(env, customer.id);
      const s = roomState(evs);
      const messages = evs.filter((e) => e.type !== "room_read").map((e) => toMessage(e, s));
      const gs = await groups.mine(env, customer.id);
      return json({ ok: true, count: messages.length, unread: s.unreadForStudent, messages, notices: await roomNotices(db, env, customer.id), images_enabled: !!env.IMAGES, groups: gs.groups, groups_unread: gs.unread });
    }

    if (path === "/api/room" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const text = String(body.text || "").trim();
      const images = Array.isArray(body.images) ? body.images.map(String) : [];
      if (!text && images.length === 0) return json({ ok: false, error: "empty" }, 400);
      if (text.length > TEXT_MAX) return json({ ok: false, error: "too_long", max: TEXT_MAX }, 400);
      if (images.length > 4) return json({ ok: false, error: "too_many_images", max: 4 }, 400);
      if (images.some((k) => imageOwner(k) !== customer.id)) return json({ ok: false, error: "bad_image" }, 400);
      // 便 8f-3：kind が chat なら添削の依頼ではなくメッセージ（未返信に数えない）。省くと今までどおり添削の依頼
      // 便 15：lesson_id を付けると、その教材への質問（メッセージとして積み、どの教材かを残す）
      let lesson = null;
      if (body.lesson_id != null && body.lesson_id !== "") {
        lesson = await lessonqa.lessonInfo(env, customer, v.email, body.lesson_id);
        if (!lesson) return json({ ok: false, error: "lesson_not_found" }, 400);
        if (text.length > QUESTION_MAX) return json({ ok: false, error: "too_long", max: QUESTION_MAX }, 400);
      }
      const isChat = body.kind === "chat" || !!lesson;
      // 無料会員はやり取り（チャット）だけ。添削の依頼は受けない（2026-11-24 作らないもの「free の人への添削」）
      if (!isChat && roomAccess === "free") return json({ ok: false, error: "correction_members_only", note: "添削はしあらぼの会員向けです" }, 403);
      const ev = await addEvent(env, customer.id, isChat ? "room_chat" : "correction_submitted", isChat ? { from: "student", text, images, ...(lesson ? { lesson } : {}) } : { text, images }, "site");
      await logInbound(env, "room", { customer_id: customer.id, kind: isChat ? "chat" : "correction", chars: text.length, images: images.length }, { ok: true, id: ev.id }, 200);
      // 生徒からのメッセージはすぐ Naoki のスマホへ（添削の依頼はコネクタの知らせで届く）
      if (isChat) await push.send(env, { title: `${lesson ? "教材の質問" : "メッセージ"}：${customer.name || customer.email}`, body: (lesson ? `「${String(lesson.title).slice(0, 30)}」` : "") + (text ? text.replace(/\s+/g, " ").slice(0, 120) : "（画像）"), url: `/admin#room/${customer.id}/chat`, tag: `room-${customer.id}` });
      return json({ ok: true, id: ev.id });
    }

    if (path === "/api/room/read" && method === "POST") {
      const evs = await roomEvents(env, customer.id);
      const s = roomState(evs);
      if (s.lastMessageId > s.studentReadUpto) {
        await addEvent(env, customer.id, "room_read", { by: "student", upto: s.lastMessageId }, "site");
      }
      return json({ ok: true, upto: s.lastMessageId });
    }

    if (path === "/api/room/images" && method === "POST") {
      if (!env.IMAGES) return json({ ok: false, error: "no_image_store" }, 503);
      const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const ext = IMAGE_TYPES[type];
      if (!ext) return json({ ok: false, error: "bad_type", allowed: Object.keys(IMAGE_TYPES) }, 400);
      const buf = await request.arrayBuffer();
      if (buf.byteLength === 0) return json({ ok: false, error: "empty" }, 400);
      if (buf.byteLength > IMAGE_MAX_BYTES) return json({ ok: false, error: "too_large", max_bytes: IMAGE_MAX_BYTES }, 400);
      const key = `room/${customer.id}/${crypto.randomUUID()}.${ext}`;
      await env.IMAGES.put(key, buf, { httpMetadata: { contentType: type } });
      return json({ ok: true, key, bytes: buf.byteLength });
    }

    // チャットの便 C2b：入っているグループ（一覧・読む・読んだ印・送る・スタンプ・画像）
    if (path === "/api/room/groups" && method === "GET") return json(await groups.mine(env, customer.id));
    // C2b-2：グループで使うニックネーム（自分のだけ）
    if (path === "/api/room/nickname" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await nicks.setNickname(env, customer.id, body.nickname); return json(r, r.ok === false ? 400 : 200); }
    const sg = path.match(/^[/]api[/]room[/]groups[/]([0-9a-f-]{36})(?:[/](read|react|image))?$/i);
    if (sg && method === "GET" && !sg[2]) { const r = await groups.view(env, { group_id: sg[1] }, customer.id); return json(r, r.ok === false ? 404 : 200); }
    if (sg && method === "GET" && sg[2] === "image") {
      const key = url.searchParams.get("key") || "";
      if (!imageOwner(key) || !(await groups.imageAllowed(env, { group_id: sg[1], key }, customer.id))) return json({ ok: false, error: "not_found" }, 404);
      return await serveImage(env, key);
    }
    if (sg && method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (sg[2] === "read") return json(await groups.markRead(env, { group_id: sg[1] }, customer.id));
      if (sg[2] === "react") { const r = await groups.react(env, { group_id: sg[1], message_id: body.message_id, emoji: body.emoji }, customer.id); return json(r, r.ok === false ? 400 : 200); }
      const images = Array.isArray(body.images) ? body.images.map(String) : [];
      if (images.some((k) => imageOwner(k) !== customer.id)) return json({ ok: false, error: "bad_image" }, 400);
      const r = await groups.post(env, { group_id: sg[1], text: body.text, images, thread_of: body.thread_of }, customer.id, "site");
      return json(r, r.ok === false ? 400 : 200);
    }

    if (path === "/api/room/image" && method === "GET") {
      const key = url.searchParams.get("key") || "";
      if (imageOwner(key) !== customer.id) return json({ ok: false, error: "not_found" }, 404);
      return await serveImage(env, key);
    }

    return json({ ok: false, error: "not_found" }, 404);
  }

  if (path === "/api/events" && method === "POST") {
    const v = await verifyUser(request, env);
    if (v.error) return json({ ok: false, error: v.error }, 401);
    const body = await request.json().catch(() => ({}));
    if (!MEMBER_EVENT_TYPES.includes(body.type)) return json({ ok: false, error: "bad_type" }, 400);
    const [customer] = await db(env, "GET", `customers?select=id&email=eq.${encodeURIComponent(v.email)}`);
    if (!customer) return json({ ok: false, error: "not_registered" }, 404);
    const payload = {};
    // 便 6a：学ぶくんの教材の番号は 36 文字（uuid）。切らずに入れ、形が違えば受け付けない
    if (body.lesson_id !== undefined) {
      if (!LESSON_ID_RE.test(String(body.lesson_id))) return json({ ok: false, error: "bad_lesson_id" }, 400);
      payload.lesson_id = String(body.lesson_id);
    }
    if (body.announcement_id) payload.announcement_id = Number(body.announcement_id) || null;
    const ev = await addEvent(env, customer.id, body.type, payload, "site");
    return json({ ok: true, id: ev.id });
  }

  // シアニン用（2 段階の確認を通ったときだけ）
  if (path.startsWith("/api/admin/")) {
    const a = await requireAdmin(request, env);
    if (a.error) return json({ ok: false, error: a.error }, a.status);
    if (path === "/api/admin/whoami") return json({ ok: true, email: a.email });
    // メディアの便 M1（2026-11-07）：メディアの棚
    // 便 S1・S2：公開サイトの見た目と部品
    if (path === "/api/admin/web" && method === "GET") return json(await web.get(env));
    if (path === "/api/admin/web/look" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await web.setLook(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/blog" && method === "GET") return json(await blog.get(env));
    if (path === "/api/admin/blog/sources" && method === "GET") { const r = await blog.sources(env, { account: url.searchParams.get("account") || "acc_1", q: url.searchParams.get("q") || "" }); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/blog/copy" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await blog.copy(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/blog/post" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await blog.save(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    // 公式サイトの作り直し 便 2：ホームの中身
    if (path === "/api/admin/site/home" && method === "GET") return json(await siteHome.get(env));
    if (path === "/api/admin/site/home" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await siteHome.save(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/web/part" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await web.savePart(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    // 契約の便 1（2026-11-12・ShiaSign）：契約の台帳と書類（src/contracts.js）
    if (path === "/api/admin/contracts" && method === "GET") { const sp = url.searchParams; const r = await contracts.list(env, { q: sp.get("q") || "", status: sp.get("status") || "", kind: sp.get("kind") || "", from: sp.get("from") || "", to: sp.get("to") || "", min: sp.get("min") ?? "", max: sp.get("max") ?? "", person_id: sp.get("person_id") || "", archived: sp.get("archived") === "1" }); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/one" && method === "GET") { const r = await contracts.get(env, url.searchParams.get("id")); return json(r, r.ok ? 200 : 404); }
    if (path === "/api/admin/contracts" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contracts.create(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/save" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contracts.update(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/status" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contracts.setStatus(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/archive" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contracts.archive(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/file" && method === "POST") {
      const sp = url.searchParams;
      const r = await contracts.addFile(env, { contract_id: sp.get("contract_id"), role: sp.get("role"), name: sp.get("name"), source: sp.get("source"), size: request.headers.get("content-length"), type: request.headers.get("content-type"), body: request.body }, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/admin/contracts/doclink" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contracts.addDocLink(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/file" && method === "GET") { const r = await contracts.file(env, url.searchParams.get("id"), a.email); return r || json({ ok: false, error: "not_found" }, 404); }
    if (path === "/api/admin/contracts/history" && method === "GET") { const r = await contractLife.history(env, url.searchParams.get("id")); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/renew" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contractLife.renew(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/cancel" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contractLife.cancel(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/export" && method === "GET") {
      const r = await contractLife.exportZip(env, a.email);
      if (!r.ok) return json(r, 400);
      return new Response(r.body, { headers: { "content-type": "application/zip", "cache-control": "private, no-store", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(r.name)}` } });
    }
    if (path === "/api/admin/contracts/sign-request" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contractSign.request(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    // 調整くん（2026-12-03）：一覧・詳細・作る・編集・決める／取り消す・しまう・回答を隠す
    if (path === "/api/admin/chousei" && method === "GET") return json(await chousei.list(env, { status: url.searchParams.get("status") || "" }));
    if (path === "/api/admin/chousei" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await chousei.create(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/chousei/one" && method === "GET") { const r = await chousei.get(env, url.searchParams.get("id")); return json(r, r.ok ? 200 : 404); }
    if (path === "/api/admin/chousei/save" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await chousei.save(env, b, a.email); return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400); }
    if (path === "/api/admin/chousei/decide" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await chousei.decide(env, b, a.email); return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400); }
    if (path === "/api/admin/chousei/archive" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await chousei.archive(env, b, a.email); return json(r, r.ok ? 200 : 404); }
    if (path === "/api/admin/chousei/answer-hide" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await chousei.hideAnswer(env, b, a.email); return json(r, r.ok ? 200 : 404); }
    if (path === "/api/admin/contracts/sign-cancel" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await contractSign.cancel(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/contracts/verify" && method === "GET") { const r = await contracts.verify(env, url.searchParams.get("id")); return json(r, r.ok ? 200 : 400); }
    // スキルの棚の便 1（2026-11-16 Naoki OK 00:36）：スキル・レシピ・仮説。正本は GitHub の shia2n-skills、読む・書くのは shia2n-mcp の SkillsReader（鍵はあちらだけ）
    if (path === "/api/admin/skills" || path.startsWith("/api/admin/skills/")) {
      if (!env.SKILLS || typeof env.SKILLS.shelf !== "function") return json({ ok: false, error: "no_binding" }, 503);
      if (path === "/api/admin/skills" && method === "GET") { const r = await env.SKILLS.shelf(url.searchParams.get("at") || null); return json(r, r && r.ok ? 200 : 502, { "cache-control": "no-store" }); }
      if (path === "/api/admin/skills/recipe" && method === "POST") {
        const b = await request.json().catch(() => ({}));
        const uses = Array.isArray(b.uses) ? b.uses.slice(0, 12).map((u) => ({ skill: String(u && u.skill || ""), pin: ["keep", "now", "latest"].includes(u && u.pin) ? u.pin : "keep", strength: u && u.strength ? String(u.strength).slice(0, 10) : null })) : [];
        // 便 3（2026-11-16）：表示名 title と流れ flow（手順：題・説明・スキル・確認・プロンプト）も渡す。形の確かめは shia2n-mcp の renderFlow
        const flow = Array.isArray(b.flow) ? b.flow.slice(0, 20).map((x) => ({ title: String(x && x.title || "").slice(0, 80), detail: x && x.detail ? String(x.detail).slice(0, 1000) : null, skill: x && x.skill ? String(x.skill).slice(0, 80) : null, check: x && x.check ? String(x.check).slice(0, 200) : null, prompt: x && x.prompt ? String(x.prompt).slice(0, 4000) : null })) : null;
        const r = await env.SKILLS.saveRecipe({ name: String(b.name || ""), create: !!b.create, purpose: b.purpose == null ? null : String(b.purpose), title: b.title == null ? null : String(b.title), uses, flow }, a.email);
        return json(r, r && r.ok ? 200 : 400);
      }
      // 便 3：レシピの表示名から ID の案（英小文字とハイフン）。Workers AI に英語の短い名前にしてもらい、だめなら英数字だけ拾う
      if (path === "/api/admin/skills/slug" && method === "GET") {
        const title = String(url.searchParams.get("title") || "").slice(0, 60).trim();
        const pick = (s) => { const t = String(s || "").toLowerCase().normalize("NFKC").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 40); return t.length >= 2 ? t : null; };
        let slug = null, by = "none";
        if (title && env.AI && typeof env.AI.run === "function") {
          try {
            const r = await env.AI.run(AI_MODEL, { temperature: 0, max_tokens: 30, messages: [
              { role: "system", content: "Translate the Japanese title into a short English identifier: 2 to 4 lowercase words joined by hyphens, letters and digits only. Answer with the identifier only." },
              { role: "user", content: title },
            ] });
            slug = pick(typeof r?.response === "string" ? r.response.split("\n")[0] : ""); if (slug) by = "ai";
          } catch (_) { /* 下へ */ }
        }
        if (!slug) { slug = pick(title); if (slug) by = "letters"; }
        return json({ ok: true, slug: slug ? (slug.startsWith("shia2n-") ? slug : `shia2n-${slug}`) : null, by }, 200, { "cache-control": "no-store" });
      }
      // 2026-11-16 Naoki OK 15:40：棚から生徒に出す・引っ込める。点検（入れてはいけないファイル・内部の言葉・呼ぶスキル・相手のキー）は shia2n-mcp の側で必ず通る
      if ((path === "/api/admin/skills/publish" || path === "/api/admin/skills/unpublish") && method === "POST") {
        if (typeof env.SKILLS.publish !== "function") return json({ ok: false, error: "no_binding" }, 503);
        const b = await request.json().catch(() => ({}));
        const names = Array.isArray(b.names) ? b.names.slice(0, 10).map((n) => String(n || "")) : [];
        const r = path.endsWith("/publish")
          ? await env.SKILLS.publish({ names, keys: Array.isArray(b.keys) ? b.keys.slice(0, 10).map((k) => String(k || "")) : [], accept_hits: b.accept_hits === true, check_only: b.check_only === true })
          : await env.SKILLS.unpublish({ names, check_only: b.check_only === true });
        return json(r, 200);
      }
      if (path === "/api/admin/skills/hypothesis" && method === "POST") {
        const b = await request.json().catch(() => ({}));
        const r = b.action === "add" ? await env.SKILLS.addHypothesis({ title: String(b.title || ""), words: String(b.words || ""), target: b.target ? String(b.target) : undefined })
          : b.action === "update" ? await env.SKILLS.updateHypothesis({ id: String(b.id || ""), status: b.status ? String(b.status) : undefined, note: b.note ? String(b.note) : undefined })
          : { ok: false, error: "bad_action" };
        return json(r, r && r.ok ? 200 : 400);
      }
      return json({ ok: false, error: "not_found" }, 404);
    }
    // 実績の便 1（2026-11-13 Naoki OK 16:50）：実績の棚
    if (path === "/api/admin/results" && method === "GET") return json(await results.list(env, { whose: url.searchParams.get("whose") || "", folder: url.searchParams.get("folder"), inbox: url.searchParams.get("inbox") || "", q: url.searchParams.get("q") || "", publish: url.searchParams.get("publish") || "" }));
    if (path === "/api/admin/results/upload" && method === "POST") {
      if ((parseInt(request.headers.get("content-length"), 10) || 0) > RESULTS_MAX) return json({ ok: false, error: "too_big" }, 400);
      const r = await results.upload(env, { name: url.searchParams.get("name"), whose: url.searchParams.get("whose") || "", folder: url.searchParams.get("folder") || "", source: url.searchParams.get("source") === "panel" ? "panel" : "", size: request.headers.get("content-length"), type: request.headers.get("content-type"), body: request.body }, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/admin/results/link" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await results.addLink(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/results/save" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await results.save(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/results/resort" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await results.resort(env, b.id, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/results/folder" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await results.folderEdit(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/results/drive" && method === "GET") return json(await results.driveStatus(env));
    if (path === "/api/admin/results/drive" && method === "POST") { const r = await results.drainDrive(env); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/results/file" && method === "GET") { const r = await results.file(env, url.searchParams.get("id")); return r || json({ ok: false, error: "not_found" }, 404); }
    if (path === "/api/admin/media" && method === "GET") return json(await media.list(env, { kind: url.searchParams.get("kind") || "", folder: url.searchParams.get("folder") || "", q: url.searchParams.get("q") || "", limit: url.searchParams.get("limit") || "" }));
    if (path === "/api/admin/media/upload" && method === "POST") {
      const r = await media.upload(env, { name: url.searchParams.get("name"), folder: url.searchParams.get("folder"), size: request.headers.get("content-length"), type: request.headers.get("content-type"), body: request.body }, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/admin/media/slide" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await media.addSlide(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/media/save" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await media.save(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/media/links" && method === "GET") return json(await media.links(env, { media_id: url.searchParams.get("media_id") || "" }, mediaOrigin(env)));
    if (path === "/api/admin/media/links" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await media.makeLink(env, b, a.email, mediaOrigin(env)); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/media/links/stop" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await media.stopLink(env, b, a.email); return json(r, r.ok ? 200 : 400); }
    // メディアの便 M2b：LINE のプレビュー（画面が作った 1MB までの jpg）を置く
    if (path === "/api/admin/media/preview" && method === "POST") {
      const r = await media.savePreview(env, { id: url.searchParams.get("id"), size: request.headers.get("content-length"), type: request.headers.get("content-type"), body: request.body }, a.email);
      return json(r, r.ok ? 200 : r.error === "not_found" ? 404 : 400);
    }
    if (path === "/api/admin/media/file" && method === "GET") { const r = await media.file(env, url.searchParams.get("id")); return r || json({ ok: false, error: "not_found" }, 404); }
    // 招待リンク（2026-10-30）：作る・一覧（使った人つき）・止める・メールで送る
    if (path === "/api/admin/invites" && method === "GET") return json(await invite.list(env));
    if (path === "/api/admin/invites" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await invite.create(env, body, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    const inv = path.match(/^[/]api[/]admin[/]invites[/]([0-9a-f-]{36})[/](stop|send)$/i);
    if (inv && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = inv[2] === "stop" ? await invite.stop(env, inv[1]) : await invite.send(env, inv[1], body, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    // 場所から人を外す・元に戻す（2026-11-02 後始末）
    const wsm = path.match(/^[/]api[/]admin[/]workspaces[/](ws_[0-9a-f]{32})[/]members[/](remove|restore)$/);
    if (wsm && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = wsm[2] === "remove" ? await invite.removeMember(env, wsm[1], body.uid, a.email) : await invite.restoreMember(env, wsm[1], body, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    // 録画（2026-11-06）：録画の棚。中身と共有リンクの正本は zoom-to-youtube（結び ZOOM）
    // UTAGE の写し（2026-11-06 便 U1）：読むだけ。正本は shia2n-mcp
    if (path === "/api/admin/utage-copy" && method === "GET") { const r = await utageCopy.status(env); return json(r, r.ok ? 200 : 502); }
    if (path === "/api/admin/utage-copy/doc" && method === "GET") { const r = await utageCopy.doc(env, url.searchParams.get("name")); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/utage-copy/search" && method === "GET") { const r = await utageCopy.search(env, url.searchParams.get("q"), url.searchParams.get("kind")); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/utage-copy/item" && method === "GET") { const r = await utageCopy.item(env, url.searchParams.get("ref")); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings" && method === "GET") { const r = await recordings.list(env); return json(r, r.ok ? 200 : 502); }
    if (path === "/api/admin/recordings/thumb" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.thumbSet(env, b.id, b); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/week" && method === "GET") { const r = await recordings.weekly(env, url.searchParams.get("days")); return json(r, r.ok ? 200 : 502); }
    if (path === "/api/admin/recordings/week-mail" && method === "POST") { const r = await recordings.weeklyMail(env, connect.notifyAdmins, { force: true }); return json(r, r.ok ? 200 : 502); }
    // 2026-12-01：録画 1 本の文字起こし（詳細の「文字起こし」タブ）
    if (path === "/api/admin/recordings/transcript" && method === "GET") { const r = await recordings.transcript(env, url.searchParams.get("id")); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/search" && method === "GET") { const r = await recordings.search(env, url.searchParams.get("q")); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/link" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.issue(env, b.id); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/share" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.setLink(env, b.id, b); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/meta" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.setMeta(env, b.items); return json(r, r.done ? 200 : 400); }
    if (path === "/api/admin/recordings/labels" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.labels(env, b); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/member" && method === "GET") { const r = await recordings.member(env, site, url.searchParams.get("id")); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/member" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.putInSite(env, site, "admin:" + a.email, b); return json(r, r.ok ? 200 : 400); }
    // 便 C（2026-11-06）：手で上げる。1 片は 16MB（本文はそのまま録画の保管へ流す）
    if (path === "/api/admin/recordings/upload/start" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.uploadStart(env, b, "admin:" + a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/upload/part" && method === "PUT") {
      const len = Number(request.headers.get("content-length") || 0);
      if (len > 17 * 1024 * 1024) return json({ ok: false, error: "too_large_part" }, 413);
      const r = await recordings.uploadPart(env, url.searchParams.get("id"), url.searchParams.get("n"), request.body);
      return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/admin/recordings/upload/complete" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.uploadComplete(env, b.id); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/upload/abort" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.uploadAbort(env, b.id); return json(r, r.ok ? 200 : 400); }
    // 出し先のスイッチ（2026-11-12 Naoki OK）：録画ごとの YouTube・会員サイト、会の種類ごとの入れ先、今すぐ通す、公開
    if (path === "/api/admin/recordings/route" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.routeSet(env, b.id, b); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/route-config" && method === "GET") { const r = await recordings.routeConfig(env, site); return json(r, r.ok ? 200 : 502); }
    if (path === "/api/admin/recordings/route-config" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.routeConfigSet(env, b.courses); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/route-run" && method === "POST") { const r = await recordings.routeRun(env, site, connect.notifyAdmins); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/publish" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await site.setStatus(env, { ids: [String(b.content_id || "")], status: b.status === "draft" ? "draft" : "published" }, "admin:" + a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/recordings/suggest" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await recordings.suggest(env, b.limit); return json(r, r.ok ? 200 : 400); }
    // 便 7a：オプチャの招待リンク（読む・差し替える）
    if (path === "/api/admin/community" && method === "GET") return json({ ok: true, store: "production", ...(await communityLink(env)) });
    if (path === "/api/admin/community" && method === "PUT") {
      const body = await request.json().catch(() => ({}));
      const r = await setCommunityLink(env, { url: body.url }, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    // 便 7c-1：メールの送り方（送り元・表示名・返信先・誰に送るか）
    if (path === "/api/admin/mail" && method === "GET") return json({ ok: true, settings: mailcfg.view(await mailcfg.get(env)) });
    if (path === "/api/admin/mail" && method === "PUT") {
      const body = await request.json().catch(() => ({}));
      const patch = {};
      for (const k of ["from", "from_name", "reply_to", "scope"]) if (k in body) patch[k] = body[k];
      const r = await mailcfg.set(env, patch, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    // 便 11a：人の項目・フォーム・回答（画面から作るときは承認なし。AI の set_form は承認が要る）
    if (path === "/api/admin/fields" && method === "GET") return json(await forms.listFields(env, { include_archived: url.searchParams.get("all") === "1" }));
    if (path === "/api/admin/fields" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await forms.setField(env, body, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/admin/forms" && method === "GET") return json(await forms.listForms(env, { origin: url.origin }));
    if (path === "/api/admin/forms" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await forms.setForm(env, body, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    // 便 12a：ページ（一覧・1 枚・依頼文・公開と止める・経路）
    if (path === "/api/admin/pages" && method === "GET") return json(await pages.listPages(env));
    if (path === "/api/admin/pages/routes" && method === "GET") { const r = await pages.routeStats(env, { days: url.searchParams.get("days") || 30 }); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/pages/requests" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await pages.createRequest(env, body, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    const pg = path.match(/^[/]api[/]admin[/]pages[/]([0-9a-f-]{36})$/i);
    if (pg && method === "GET") { const r = await pages.getPage(env, { page_id: pg[1], version: url.searchParams.get("v") || undefined, include_html: false }, { forAdmin: true }); return json(r, r.ok === false ? 400 : 200); }
    const pgp = path.match(/^[/]api[/]admin[/]pages[/]([0-9a-f-]{36})[/]publish$/i);
    if (pgp && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await pages.publish(env, { page_id: pgp[1], version: body.version, stop: body.stop === true }, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    const fa = path.match(/^[/]api[/]admin[/]forms[/]([0-9a-f-]{36})[/]answers$/i);
    if (fa && method === "GET") return json(await forms.listAnswers(env, { form_id: fa[1], limit: 200 }));
    const pv = path.match(/^[/]api[/]admin[/]people[/]([0-9a-f-]{36})[/]values$/i);
    if (pv && method === "GET") return json(await forms.personValues(env, pv[1]));
    if (path === "/api/admin/people" && method === "GET") {
      return json(await core.findPeople(env, { query: url.searchParams.get("q") || "", source: url.searchParams.get("source") || "", limit: url.searchParams.get("limit") || 50 }, { max: 2000 }));
    }
    const m = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})$/i);
    if (m && method === "GET") return json(await core.getTimeline(env, { person_id: m[1] }));
    // 便 6b：面談の記録（consult-manager の ic_ の表）
    const mm = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})\/meetings$/i);
    if (mm && method === "GET") return json(await bridge.meetings(env, { person_id: mm[1] }));
    if (m && method === "PATCH") {
      const body = await request.json().catch(() => ({}));
      return json(await core.setNoteMember(env, { person_id: m[1], value: body.note_member }, "admin"));
    }
    // マーケくん便 2：権利を手で付ける・外す（source=manual の行だけ。理由は必須。出来事に残す）
    if (path === "/api/admin/entitlement-keys" && method === "GET") return json(await bridge.entitlementKeys(env));
    const eg = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})\/entitlements$/i);
    if (eg && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await bridge.grantManual(env, { person_id: eg[1], key: body.key, reason: body.reason, expires_at: body.expires_at }, "admin");
      return json(r, r.ok === false ? 400 : 200);
    }
    const er = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})\/entitlements\/([0-9a-z-]{1,40})\/revoke$/i);
    if (er && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await bridge.revokeManual(env, { person_id: er[1], entitlement_id: er[2], reason: body.reason }, "admin");
      return json(r, r.ok === false ? 400 : 200);
    }
    // マーケくん便 5：アプリの公開スイッチ（先行で試すの権利 × 関門を通ったアプリの行だけ入れる・外す）
    if (path === "/api/admin/access" && method === "GET") return json(await bridge.accessList(env, { key: url.searchParams.get("key") }));
    if (path === "/api/admin/access" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await bridge.setAccess(env, { target: body.target, on: body.on, key: body.key });
      return json(r, r.ok === false ? 400 : 200);
    }
    // お知らせ（会員サイト › お知らせ）
    if (path.startsWith("/api/admin/news")) {
      const by = "admin:" + a.email;
      let r = null;
      if (path === "/api/admin/news" && method === "GET") r = await news.list(env);
      else if (path === "/api/admin/news" && method === "PUT") r = await news.save(env, await request.json().catch(() => ({})), by);
      else if (path === "/api/admin/news/status" && method === "PUT") r = await news.setStatus(env, await request.json().catch(() => ({})), by);
      else return json({ ok: false, error: "not_found" }, 404);
      return json(r, r.ok === false ? 400 : 200);
    }
    // マイページの作成画面（会員サイト › マイページ）
    if (path.startsWith("/api/admin/mypage")) {
      const by = "admin:" + a.email;
      let r = null;
      if (path === "/api/admin/mypage" && method === "GET") r = await mypage.adminGet(env, { version: url.searchParams.get("v") }, by);
      else if (path === "/api/admin/mypage" && method === "PUT") r = await mypage.save(env, await request.json().catch(() => ({})), by);
      else if (path === "/api/admin/mypage/publish" && method === "POST") r = await mypage.publish(env, await request.json().catch(() => ({})), by);
      else if (path === "/api/admin/mypage/preview" && method === "POST") r = await mypage.preview(env, await request.json().catch(() => ({})), by, a.email);
      else if (path === "/api/admin/mypage/config" && method === "PUT") r = await mypage.publishConfig(env, await request.json().catch(() => ({})), by);
      else if (path === "/api/admin/mypage/to-html" && method === "POST") r = await mypage.toHtml(env, await request.json().catch(() => ({})), by);
      else if (path === "/api/admin/mypage/look" && method === "PUT") r = await mypage.saveSiteLook(env, await request.json().catch(() => ({})), by);
      else return json({ ok: false, error: "not_found" }, 404);
      return json(r, r.ok === false ? 400 : 200);
    }
    // 会員サイトの管理（2026-10-29）：サイト › カリキュラム › プログラム › コース › コンテンツ
    if (path.startsWith("/api/admin/site/")) {
      const sub = path.slice("/api/admin/site/".length);
      const body = method === "GET" ? {} : await request.json().catch(() => ({}));
      const by = "admin:" + a.email;
      let r = null;
      if (sub === "tree" && method === "GET") r = await site.tree(env);
      else if (sub === "content" && method === "GET") r = await site.content(env, url.searchParams.get("id"));
      else if (sub === "home" && method === "GET") r = await site.homeRows(env);
      else if (method === "PUT" && sub === "home") r = await site.saveHomeRows(env, body, by);
      else if (sub === "students" && method === "GET") r = await site.studentsOf(env, { names: (await students.load(env)).byEmail });
      else if (method === "PUT" && sub === "site") r = await site.saveSite(env, body, by);
      else if (method === "PUT" && sub === "curriculum") r = await site.saveCurriculum(env, body, by);
      else if (method === "PUT" && sub === "program") r = await site.saveProgram(env, body, by);
      else if (method === "PUT" && sub === "course") r = await site.saveCourse(env, body, by);
      else if (method === "PUT" && sub === "course-order") r = await site.orderCourses(env, body);
      else if (method === "PUT" && sub === "course-contents") r = await site.setCourseContents(env, body);
      else if (method === "PUT" && sub === "content") r = await site.saveContent(env, body, by);
      else if (method === "PUT" && sub === "content-status") r = await site.setStatus(env, body, by);
      else if (method === "PUT" && sub === "content-from-videos") r = await site.fromVideos(env, body, by);
      // ジャンルの仕分け（2026-11-15）：仕分け前の一覧・AI の案・承認
      else if (sub === "genres" && method === "GET") r = await genres.list(env);
      else if (method === "POST" && sub === "genres-suggest") r = await genres.suggest(env, body.limit);
      else if (method === "POST" && sub === "genres-approve") r = await genres.approve(env, body.items);
      else return json({ ok: false, error: "not_found" }, 404);
      return json(r, r.ok === false ? 400 : 200);
    }
    if (path === "/api/admin/stats") return json(await core.stats(env));
    if (path === "/api/admin/setup" && method === "GET") {
      const pay = bin3.univapayState(env);
      return json({
        ok: true,
        univapay: { configured: pay.configured, mode: pay.mode, store: !!pay.store_id },
        // ムダ 7（2026-10-29）：合言葉はふだん末尾 4 文字だけ。画面の「表示する」（?reveal=1）のときだけそのものを返す
        webhook: await (async () => {
          const t = await bin3.webhookAuth(env);
          return { url: url.origin + "/api/webhooks/univapay", auth_tail: t.slice(-4), ...(url.searchParams.get("reveal") === "1" ? { auth_token: t } : {}) };
        })(),
        mail: await bin3.mailState(env),
      });
    }
    if (path === "/api/admin/consults" && method === "GET") {
      return json(await bin4.listConsults(env, { include_past: url.searchParams.get("past") === "1" }));
    }
    const dl = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})\/deal$/i);
    if (dl && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await bin4.setDealStage(env, { ...body, person_id: dl[1] }, "admin");
      return json(r, r.ok === false ? 400 : 200);
    }
    // 便 13b：予約の種類（一覧・作る・直す・1 つ）
    if (path === "/api/admin/booking-types" && method === "GET") {
      const r = await booking.list(env, { include_archived: url.searchParams.get("all") === "1" });
      // 公開範囲の画面：会員プランごとの人数（期限の切れていない行）
      const ents = await rawDb(env, "GET", "member_entitlement?select=key,member_id,expires_at&limit=10000").catch(() => []);
      const now = Date.now(), ent_counts = {};
      for (const e of ents) if (!e.expires_at || Date.parse(e.expires_at) > now) (ent_counts[e.key] = ent_counts[e.key] || new Set()).add(e.member_id);
      return json({ ...r, ent_counts: Object.fromEntries(Object.entries(ent_counts).map(([k, v]) => [k, v.size])) });
    }
    if (path === "/api/admin/booking-types" && method === "POST") {
      const r = await booking.set(env, await request.json().catch(() => ({})), a.email);
      return json(r, r.ok ? 200 : 400);
    }
    // 便④：リマインドのテンプレート（一覧・作る・直す・消す・テスト送信）
    if (path === "/api/admin/booking-templates" && method === "GET") return json(await booking.listTemplates(env));
    if (path === "/api/admin/booking-templates" && method === "POST") { const r = await booking.setTemplate(env, await request.json().catch(() => ({})), a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/booking-templates/test" && method === "POST") { const r = await booking.testTemplate(env, await request.json().catch(() => ({})), a.email); return json(r, r.ok ? 200 : 400); }
    const bt = path.match(/^[/]api[/]admin[/]booking-types[/]([0-9a-f-]{36})(?:[/](slots))?$/i);
    if (bt && method === "GET") return json(bt[2] ? await booking.getSlots(env, { type_id: bt[1] }) : await booking.get(env, { type_id: bt[1] }));
    // 便 13：本番の置き場は表のセミナー（作る・直す・知らせを足す・いま送る）
    if (path.startsWith("/api/admin/seminars")) {
      const actor = a.email;
      if (path === "/api/admin/seminars" && method === "GET") return json(await seminars.list(env, { include_archived: url.searchParams.get("all") === "1" }));
      if (path === "/api/admin/seminars" && method === "POST") {
        const r = await seminars.set(env, await request.json().catch(() => ({})), actor);
        return json(r, r.ok ? 200 : 400);
      }
      const sd = path.match(/^[/]api[/]admin[/]seminars[/]([0-9a-f-]{36})(?:[/](notices|send))?$/i);
      if (sd && !sd[2] && method === "GET") return json(await seminars.get(env, { seminar_id: sd[1] }));
      if (sd && sd[2] && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const r = sd[2] === "notices" ? await seminars.setNotice(env, { ...body, seminar_id: sd[1] }, actor) : await seminars.sendNotice(env, { seminar_id: sd[1], key: body.key }, actor);
        return json(r, r.ok ? 200 : 400);
      }
      return json({ ok: false, error: "not_found" }, 404);
    }
    const em = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})\/email$/i);
    if (em && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await bin3.sendMailTo(env, { person_id: em[1], subject: body.subject, body: body.body }, "admin");
      return json(r, r.ok === false ? 400 : 200);
    }
    // チャットの便 C1：チャットの画面（一覧・1 人・メモ・後で・メモとして転送・タスクへ）。送るのは今までどおり /api/admin/rooms/<人>/message
    if (path === "/api/admin/chat" && method === "GET") return json(await chat.list(env));
    if (path === "/api/admin/chat/search" && method === "GET") { const r = await chat.search(env, { q: url.searchParams.get("q"), person_id: url.searchParams.get("person_id") || undefined, folder_id: url.searchParams.get("folder_id") || undefined }); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/chat/people" && method === "GET") return json(await chat.people(env, { q: url.searchParams.get("q") }));
    // チャットの便 C3：AI タブ（要約・返信の下書き・見落とし・自由な質問・メッセージの分析）と、言い換えて探す
    if (path === "/api/admin/chat/ai" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await chatAi.ask(env, body); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/chat/ai-search" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await chatAi.search(env, body); return json(r, r.ok === false ? 400 : 200); }
    // チャットの便 C2b：グループ（作る・読む・送る・スタンプ・名前・人を入れる／抜けてもらう・閉じる）
    if (path === "/api/admin/chat/groups" && method === "GET") return json(await groups.list(env));
    if (path === "/api/admin/chat/groups" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await groups.create(env, body, a.email); return json(r, r.ok === false ? 400 : 200); }
    const gm = path.match(/^[/]api[/]admin[/]chat[/]groups[/]([0-9a-f-]{36})(?:[/](message|react|task))?$/i);
    if (gm && method === "GET" && !gm[2]) { const r = await groups.get(env, { group_id: gm[1], mark_read: true }); return json(r, r.ok === false ? 400 : r.found === false ? 404 : 200); }
    if (gm && method === "POST") {
      const body = await request.json().catch(() => ({}));
      // グループのメッセージから TaskMaster へ（リンクはグループのそのメッセージへ戻る）
      if (gm[2] === "task") {
        if (!env.TASKS || typeof env.TASKS.add !== "function") return json({ ok: false, error: "no_taskmaster" }, 400);
        const mid = Number(body.message_id) || null;
        const r = await env.TASKS.add({ title: body.title, deadline: body.deadline || null, link_url: `${url.origin}/admin#chat/group/${gm[1]}${mid ? "/" + mid : ""}`, link_title: "マーケくんのグループ" });
        return json(r && r.ok ? { ok: true, task_id: r.id, url: r.url } : { ok: false, error: (r && r.error) || "task_failed" }, r && r.ok ? 200 : 400);
      }
      const r = gm[2] === "message" ? await groups.post(env, { ...body, group_id: gm[1] }, groups.CYANIN, "admin")
        : gm[2] === "react" ? await groups.react(env, { ...body, group_id: gm[1] }, groups.CYANIN)
        : await groups.update(env, { ...body, group_id: gm[1] }, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // チャットの便 C2a：フォルダを作る・名前を変える・並べ替える・消す
    if (path === "/api/admin/chat/folders" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await chat.saveFolder(env, body, a.email); return json(r, r.ok === false ? 400 : 200); }
    const cm = path.match(/^[/]api[/]admin[/]chat[/]([0-9a-f-]{36})(?:[/](note|later|forward|task|folder|keep|line|nickname))?$/i);
    // チャットの便 C2a-2：その人に結ばれた LINE のやりとり（account を省くと結ばれた最初のもの）
    if (cm && method === "GET" && cm[2] === "line") {
      const ln = await line.personLinks(env, cm[1]); const acc = url.searchParams.get("account");
      const l = ln.links.find((x) => !acc || x.account === acc);
      if (!l) return json({ ok: true, linked: false, accounts: ln.accounts });
      const r = await line.thread(env, { account: l.account, user: l.user }); return json({ ...r, linked: true }, r.ok === false ? 400 : 200);
    }
    if (cm && method === "GET" && !cm[2]) { const r = await chat.get(env, { person_id: cm[1] }); return json(r, r.ok === false ? 400 : r.found === false ? 404 : 200); }
    if (cm && method === "POST" && cm[2]) {
      const body = await request.json().catch(() => ({}));
      const r = cm[2] === "note" ? await chat.addNote(env, { person_id: cm[1], text: body.text }, "admin")
        : cm[2] === "later" ? await chat.setLater(env, { person_id: cm[1], until: body.until }, "admin")
        : cm[2] === "forward" ? await chat.forward(env, { person_id: cm[1], event_id: body.event_id, to_person_id: body.to_person_id }, "admin")
        : cm[2] === "folder" ? await chat.setFolder(env, { person_id: cm[1], folder_id: body.folder_id }, "admin")
        : cm[2] === "keep" ? await chat.keep(env, { person_id: cm[1], event_id: body.event_id, off: body.off }, "admin")
        : cm[2] === "nickname" ? await nicks.setNickname(env, cm[1], body.nickname)
        : cm[2] === "line" ? await line.linkManual(env, { person_id: cm[1], account: body.account, user: body.user, unlink: body.unlink }, a.email)
        : await chat.addTask(env, { person_id: cm[1], event_id: body.event_id, title: body.title, deadline: body.deadline }, "admin", url.origin);
      return json(r, r.ok === false ? 400 : 200);
    }
    if (path === "/api/admin/rooms" && method === "GET") {
      return json(await core.listRooms(env, { only_unreplied: url.searchParams.get("only_unreplied") === "1" }));
    }
    const rm = path.match(/^\/api\/admin\/rooms\/([0-9a-f-]{36})$/i);
    if (rm && method === "GET") return json(await core.getRoom(env, { person_id: rm[1], mark_read: true }, "admin"));
    // 便 8f-3：シアニンからチャットを送る（画面からは承認なし。AI の send_chat は承認が要る）
    const rmsg = path.match(/^[/]api[/]admin[/]rooms[/]([0-9a-f-]{36})[/]message$/i);
    if (rmsg && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await core.sendChat(env, { person_id: rmsg[1], text: body.text, reply_to: body.reply_to }, "admin");
      return json(r, r.ok === false ? 400 : 200);
    }
    // 便 14c：LINE の画面。相手のアカウントは省くと、送る鍵の入った最初のもの（いまは college_ops）
    if (path.startsWith("/api/admin/line")) {
      const pick = async (v) => { if (v) return String(v); const st = await line.settings(env); const list = st.accounts || []; const x = list.find((y) => y.token_set) || list[0]; return x ? x.account : ""; };
      const lb = method === "POST" ? await request.json().catch(() => ({})) : {};
      const account = await pick(method === "POST" ? lb.account : url.searchParams.get("account"));
      if (!account) return json({ ok: true, account: null, count: 0, friends: [] });
      let r = null;
      if (path === "/api/admin/line" && method === "GET") r = await line.board(env, { account });
      else if (path === "/api/admin/line/thread" && method === "GET") r = await line.thread(env, { account, user: url.searchParams.get("user") });
      else if (path === "/api/admin/line/reply" && method === "POST") r = await line.reply(env, { account, user: lb.user, text: lb.text }, a.email);
      else if (path === "/api/admin/line/broadcast" && method === "POST") r = await line.broadcast(env, { account, mode: lb.mode, filter: lb.filter, text: lb.text, dry: lb.dry === true }, a.email);
      // 便 L2：自動応答とテンプレート（画面は Naoki 本人の操作なので承認は通さない）
      else if (path === "/api/admin/line/replies" && method === "GET") { r = await line.listReplies(env, { account }); if (r.ok) r.accounts = ((await line.settings(env)).accounts || []).map((x) => x.account); }
      else if (path === "/api/admin/line/replies" && method === "POST") r = await line.saveReply(env, { ...lb, account }, a.email);
      else if (path === "/api/admin/line/replies/active" && method === "POST") r = await line.setReplyActive(env, { account, ids: lb.ids, active: lb.active === true }, a.email);
      else if (path === "/api/admin/line/templates" && method === "GET") r = await line.listTemplates(env, { account });
      else if (path === "/api/admin/line/templates" && method === "POST") r = await line.saveTemplate(env, { ...lb, account }, a.email);
      if (r) return json(r, r.ok === false ? 400 : 200);
    }
    // 便 8g-2：紹介（紹介者ごとの集計・払ったことの記録）
    if (path === "/api/admin/referrals" && method === "GET") { const r = await refer.list(env, { origin: url.origin }); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/referrals/paid" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await refer.markPaid(env, body, "admin");
      return json(r, r.ok === false ? 400 : 200);
    }
    // 便 8f-3：スマホの通知（鍵の公開の半分・購読の一覧・購読する／やめる・試しに送る）
    if (path === "/api/admin/push" && method === "GET") { const r = await push.status(env); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/push" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await push.subscribe(env, a.email, body);
      return json(r, r.ok === false ? 400 : 200);
    }
    if (path === "/api/admin/push" && method === "DELETE") {
      const body = await request.json().catch(() => ({}));
      return json(await push.unsubscribe(env, a.email, body));
    }
    if (path === "/api/admin/push/test" && method === "POST") {
      const r = await push.send(env, { title: "マーケくんの通知の試し", body: "この知らせが見えたら、スマホへの通知は届いています", url: "/admin", tag: "test" });
      return json(r, r.ok === false ? 400 : 200);
    }
    const rr = path.match(/^\/api\/admin\/rooms\/([0-9a-f-]{36})\/reply$/i);
    if (rr && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await core.returnCorrection(env, { ...body, person_id: rr[1] }, "admin");
      return json(r, r.ok === false ? 400 : 200);
    }
    // B の便 3：承認待ち・権限の表・AI の操作の記録（入れるのは b_admins のメールだけ）
    if (path === "/api/admin/approvals" && method === "GET") {
      const r = await guard.listApprovals(env, { status: url.searchParams.get("status") || "pending" });
      // 便 9：中身の番号を、人の名前・一斉配信の件名と宛先に引き当てて返す（承認の画面で読める言葉にするため）
      if (r.ok && r.approvals) r.approvals = await explainApprovals(env, r.approvals);
      return json(r);
    }
    const ap = path.match(/^[/]api[/]admin[/]approvals[/]([0-9a-f-]{36})$/i);
    if (ap && method === "GET") return json(await guard.getApproval(env, { approval_id: ap[1] }));
    if (ap && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await guard.decide(env, { approval_id: ap[1], decision: body.decision }, a.email, async (tool, args) => {
        const out = await runTool(env, tool, args);
        await logInbound(env, "mcp", { tool, arguments: args, approved_by: a.email, approval_id: ap[1] }, summarize(out), out.ok === false ? 500 : 200);
        return out;
      });
      return json(r, r.ok === false ? 400 : 200);
    }
    if (path === "/api/admin/permissions" && method === "GET") return json(await guard.listPermissions(env));
    if (path === "/api/admin/permissions" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await guard.setPermission(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    if (path === "/api/admin/ai-log" && method === "GET") return json(await guard.aiLog(env, {}));
    // B の便 8c：設計図と企画（シアニン用の画面からは承認なしで変えられる。AI からは「しまう・戻す」だけ承認が要る）
    if (path === "/api/admin/blueprint" && method === "GET") {
      const r = await plan.blueprint(env, { campaign_id: url.searchParams.get("campaign") || "all" });
      return json(r, r.ok === false ? 400 : 200);
    }
    if (path === "/api/admin/campaigns" && method === "GET") return json(await plan.listCampaigns(env, { include_archived: url.searchParams.get("archived") === "1" }));
    // 便 19：部品ごとの持ち主の企画（一覧の「企画」の列と絞り込み用）
    if (path === "/api/admin/campaigns/owners" && method === "GET") return json(await plan.owners(env));
    if (path === "/api/admin/campaigns" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await plan.createCampaign(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // マーケくん便 4：データのフォルダ（作る・名前を変える・消す・入れる）
    if (path === "/api/admin/folders" && method === "GET") return json(await folders.list(env, { part_type: url.searchParams.get("type") || undefined }));
    if (path === "/api/admin/folders" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await folders.save(env, body, a.email); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/folders/assign" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await folders.assign(env, body, a.email); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/campaigns/assign" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await plan.setPartCampaign(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // 便 8g-4：ブロックとテンプレ（画面から。まとめて動かすのは、一覧を見せて確かめてから）
    if (path === "/api/admin/blocks" && method === "GET") { const r = await blocks.listBlocks(env, { campaign_id: url.searchParams.get("campaign") || undefined }); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/templates" && method === "GET") return json(await blocks.listTemplates(env, { kind: url.searchParams.get("kind") || "" }));
    if (path === "/api/admin/templates" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await blocks.saveTemplate(env, body, a.email); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/templates/use" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await blocks.useTemplate(env, body, a.email); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/campaigns/copy" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await blocks.copyCampaign(env, body, a.email); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/blocks/preview" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await blocks.preparePublish(env, body); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/blocks/publish" && method === "POST") {
      // 画面で一覧を見て押したもの：見せた番号だけを動かす
      const body = await request.json().catch(() => ({}));
      const r = await blocks.publishBlock(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    if (path === "/api/admin/campaigns/archive" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await plan.archiveCampaign(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // 便 8d：片付け案と、変えた記録・元に戻す（シアニン用の画面からは承認なし）
    if (path === "/api/admin/tidy" && method === "GET") { const r = await plan.tidyPlan(env); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/tidy" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      return json(await plan.applyTidy(env, body, a.email));
    }
    if (path === "/api/admin/changes" && method === "GET") { const r = await changes.list(env, { limit: url.searchParams.get("limit") || 50 }); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/changes/undo" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await changes.undo(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // B の便 5：配信（シアニン用の画面からは承認なしで送れる。AI からは一斉配信とステップの変更に承認が要る）
    if (path === "/api/admin/deliver" && method === "GET") {
      const [b, s, w] = await Promise.all([deliver.listBroadcasts(env, {}), deliver.listSteps(env), deliver.warmState(env)]);
      return json({ ok: true, broadcasts: b.broadcasts, steps: s.steps, warm: w, open_to_all: (await mailcfg.get(env)).scope === "all" });
    }
    if (path === "/api/admin/deliver/run" && method === "POST") return json(await deliver.run(env));
    if (path === "/api/admin/audience" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      return json(await deliver.previewAudience(env, body));
    }
    if (path === "/api/admin/broadcasts" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await deliver.draftBroadcast(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    const bq = path.match(/^[/]api[/]admin[/]broadcasts[/]([0-9a-f-]{36})[/](queue|cancel)$/i);
    if (bq && method === "POST") {
      const r = bq[2] === "queue" ? await deliver.queueBroadcast(env, { id: bq[1] }, a.email) : await deliver.cancelBroadcast(env, { id: bq[1] }, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // B の便 8f-1：ホームの今日の 1 枚・段階のボード・カレンダーの非公開 URL（画面からは承認なしで変えられる。AI からは承認が要る）
    // 便 9：「使い方」のできることリスト。道具の一覧（screen・say）と権限の表から毎回組み立てる
    if (path === "/api/admin/guide" && method === "GET") {
      const p = await guard.listPermissions(env);
      return json(buildGuide(TOOLS, p.permissions || []));
    }
    if (path === "/api/admin/today" && method === "GET") { const r = await today.today(env, Date.now(), { home: url.searchParams.get("for") === "home" }); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/board" && method === "GET") return json(await today.board(env));
    // シアニンパネルの細い画面（/panel・2026-11-02）：今日の動き。名前とメールは返さない
    if (path === "/api/admin/moves" && method === "GET") { const r = await today.moves(env); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/calendar" && method === "GET") return json({ ok: true, calendars: await today.calendarStatus(env) });
    // 担当者（2026-11-06）：担当者ごとに Google カレンダーをつなぐ（Apps Script のウェブアプリ）。一覧・作る・直す・消す・貼るコード・URL を入れてつなぐ・確認
    if (path === "/api/admin/staff" && method === "GET") return json(await gcal.list(env));
    if (path === "/api/admin/staff" && method === "POST") { const r = await gcal.set(env, await request.json().catch(() => ({})), a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/staff/code" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await gcal.makeCode(env, b.id, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/staff/connect" && method === "POST") { const b = await request.json().catch(() => ({})); const r = await gcal.connect(env, b.id, b.url, a.email); return json(r, r.ok ? 200 : 400); }
    if (path === "/api/admin/staff/ping" && method === "POST") { const b = await request.json().catch(() => ({})); return json(await gcal.ping(env, b.id)); }
    // B の便 8e：ラベル（自動の一覧と人数・手で付ける／外す）
    if (path === "/api/admin/labels" && method === "GET") { const r = await connect.getLabels(env, { person_id: url.searchParams.get("person_id") || undefined }); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/labels" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = body.remove ? await connect.removeLabel(env, body, a.email) : await connect.addLabel(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // 便 T5：シナリオの流れ・AI と作る・友だち追加の案内の文（画面から）
    const fl = path.match(/^[/]api[/]admin[/]campaigns[/]([0-9a-f-]{36})[/]flow$/i);
    if (fl && method === "GET") { const r = await flowApi.flow(env, { campaign_id: fl[1] }); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/ai-drafts" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await flowApi.createRequest(env, body, a.email); return json(r, r.ok === false ? 400 : 200); }
    const ad = path.match(/^[/]api[/]admin[/]ai-drafts[/]([0-9a-f-]{36})$/i);
    if (ad && method === "POST") { const body = await request.json().catch(() => ({})); const r = await flowApi.decide(env, { id: ad[1], action: body.action, body: body.body }, a.email); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/line/invite" && method === "POST") { const body = await request.json().catch(() => ({})); const r = await line.setInviteText(env, { account: body.account, text: body.text }, a.email); return json(r, r.ok === false ? 400 : 200); }
    if (path === "/api/admin/steps" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await deliver.setStep(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // B の便 4：商品の台帳（シアニン用の画面からは承認なしで変えられる。AI からは承認が要る）
    if (path === "/api/admin/products" && method === "GET") return json(await sell.listProducts(env, {}));
    if (path === "/api/admin/products" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await sell.setProduct(env, body, a.email);
      return json(r, r.ok === false ? 400 : 200);
    }
    // 便 12c：継続課金の一覧と解約（シアニン用の画面からは承認なし。AI からは承認が要る）
    if (path === "/api/admin/subscriptions" && method === "GET") return json(await sell.listSubscriptions(env, { status: url.searchParams.get("status") || "" }));
    if (path === "/api/admin/subscriptions/cancel" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const r = await sell.cancelSubscription(env, body, a.email);
      return json(r, r.ok ? 200 : 400);
    }
    if (path === "/api/admin/image" && method === "GET") {
      const key = url.searchParams.get("key") || "";
      if (!imageOwner(key)) return json({ ok: false, error: "not_found" }, 404);
      return await serveImage(env, key);
    }
  }

  return json({ ok: false, error: "not_found" }, 404);
}

// ---------- /mcp（AI の入口・JSON-RPC） ----------

// 便 9：道具ごとに 2 つの欄を足した。Lab OS の「使い方」の「できることリスト」はこの 2 欄と権限の表から毎回組み立てる（src/guide.js）。
//   screen … どの画面でできるか（Lab OS の左のメニューの data-view。画面に無く AI に頼むときだけのものは "ai_only"）
//   say    … 画面に出す言い方（中の仕組みの名前・道具の名前・英語の設定名を入れない）
// 道具を足すときは、この 2 欄も同じ直しの中で書く。空なら「使い方」に「説明がまだ無い」と出て、tests/guide.test.mjs も落ちる。
// AI へ返すとき（tools/list）は name・description・inputSchema だけを渡す。
const TOOLS = [
  {
    name: "find_person",
    screen: "people",
    say: "人を名前かメールで探す",
    description: "顧客の台帳から人を探す。名前かメールの一部で探し、段階・流入元・最後の出来事の時刻を返す。query を空にすると最近動いた順に返す。0 件は count: 0 で返す（失敗とは別）。",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "名前かメールの一部" },
        source: { type: "string", enum: SOURCES, description: "流入元で絞る" },
        limit: { type: "integer", minimum: 1, maximum: 200 },
      },
    },
  },
  {
    name: "get_timeline",
    screen: "people",
    say: "1 人の出来事・段階・買ったもの・部屋の様子を見る",
    description: "人の 1 枚。1 人の出来事を新しい順に返す（登録・ログイン・視聴など）に加えて、いまの段階 stage（集客・リストイン・アプローチ・個別相談・オファー・受講・紹介のどれか）・ラベル labels（auto が false は手かコネクタで付けたもの）・買ったもの purchases・部屋の状態 room（シアニンが読んでいない数・添削の未返信・生徒が読んでいない数）を返す。person_id は find_person の id。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" } }, required: ["person_id"] },
  },
  {
    name: "stats",
    screen: "people",
    say: "人数を段階や流入元ごとに数える",
    description: "台帳の件数を 1 回で数える。members は会員の人数（find_person の member と同じ判定：B で買った権利と門番の表 member_entitlement の shiarabo_basic）。by_stage は会員を先に数え、残りを出来事の段階（受講中・ログイン済・登録のみ）に分ける。by_activity は出来事だけの段階。ほかに流入元別・直近 7 日の出来事の種類別。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_rooms",
    screen: "rooms",
    say: "添削ルームの部屋の一覧を見る（未返信が上）",
    description: "添削ルームの部屋の一覧。未返信のある部屋が上（待たせている時間が長い順）。unreplied は返していない投稿の数。lesson_open はまだ答えていない教材の質問の数。0 件は count: 0。",
    inputSchema: {
      type: "object",
      properties: { only_unreplied: { type: "boolean", description: "真なら未返信のある部屋だけ" } },
    },
  },
  {
    name: "get_room",
    screen: "rooms",
    say: "1 人の添削ルームのやりとりを読む",
    description: "1 人の添削ルームのやりとりを古い順に返す。kind が correction は添削（生徒の投稿は text・images・replied、返したものは original・corrected・comment）、chat はふつうのメッセージ（from：student／cyanin・text。教材の質問には lesson（id・title）、その答えには reply_to と lesson が付く）。unreplied は添削の未返信の投稿の id（メッセージは数えない）。notices はその人の予約・取り消し・セミナーの申込・申し込み・フォームの回答の 1 行の知らせ（新しい 50 件・古い順）。読んだ印は付けない。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" } }, required: ["person_id"] },
  },
  {
    name: "return_correction",
    screen: "rooms",
    say: "添削を 3 欄（原文・添削後・コメント）で返す",
    description: "添削を 3 欄（原文・添削後・コメント）で返す。台帳に出来事として積まれ、生徒の画面に新着として出る。reply_to を省くといちばん古い未返信に返す。original を省くと投稿の文章をそのまま原文にする。",
    inputSchema: {
      type: "object",
      properties: {
        person_id: { type: "string" },
        reply_to: { type: "integer", description: "返す投稿の id（get_room の unreplied）" },
        original: { type: "string", description: "原文（省くと投稿の文章）" },
        corrected: { type: "string", description: "添削後（必須）" },
        comment: { type: "string", description: "コメント" },
        notes: {
          type: "array", maxItems: 30,
          description: "長文の指摘（任意）。quote は原文の一部をそのまま写したもの（原文に無いと quote_not_in_original で止まる）、text は指摘。番号は上から 1 から振られ、生徒の画面で原文の色の範囲と右の指摘が同じ番号で結ばれる",
          items: { type: "object", properties: { quote: { type: "string" }, text: { type: "string" } }, required: ["text"] },
        },
      },
      required: ["person_id", "corrected"],
    },
  },
  // チャットの便 C1（2026-11-07）
  {
    name: "get_chat",
    screen: "chat",
    say: "1 人のチャットを読む（やり取り・メモ・履歴・カード）",
    description: "シアニン用の画面の「チャット」の 1 人分を読む。person_id（find_person の id）。返すもの：messages（添削ルームのやり取りと同じ）・notes（シアニンだけのメモ）・tasks（メッセージから TaskMaster に足したタスク）・later_until（後で見る日時）・card（段階・権利・最後の購入・次の予約・最後の面談）・history（その人の出来事を種類 cat ごとに。購入・予約・セミナー・学習・メール・LINE・添削・フォーム・ページ・権利・登録とログイン・マーケ）・vault（資料：やり取りとメモのリンク link・画像 image と、資料に入れたもの saved）・folder_id と folders・line（accounts：つながった LINE のアカウント・links：この人に結ばれた LINE の account と user と name（LINE 名））・names（real：本名・nickname：ニックネーム・line：LINE 名）。読んだ印は付けない。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" } }, required: ["person_id"] },
  },
  {
    name: "list_chats",
    screen: "chat",
    say: "チャットの一覧（要返信・後で）",
    description: "チャットの一覧。部屋のある人ごとに、最後の発言・未返信・後で（later_until）・要返信（need：最後の発言が生徒か、添削の未返信か教材の質問があり、後でにしていない）を返す。need_count・later_count も返す。folders（フォルダの id・名前・数・要返信の数）と、チャットごとの folder_id も返す。groups（グループの id・名前・人数・シアニンが読んでいない数・最後の発言）も返す。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "search_chats",
    screen: "chat",
    say: "チャットを言葉で探す",
    description: "全員のチャット（やり取り・添削・シアニンのメモ）を言葉で探す。q（含む言葉）・person_id（1 人に絞る・省略可）・folder_id（フォルダに絞る・省略可）・limit（既定 30・100 まで）。返すもの：人・event_id・種類（メッセージ／添削／メモ）・誰の発言か・日時・本文の先頭 300 字。言い回しの違いを拾いたいときは、言葉を変えて何回か呼ぶか、get_chat で全文を読む。",
    inputSchema: { type: "object", properties: { q: { type: "string" }, person_id: { type: "string" }, folder_id: { type: "string" }, limit: { type: "integer" } }, required: ["q"] },
  },
  {
    name: "add_chat_note",
    screen: "chat",
    say: "チャットにメモを残す（生徒には見えない）",
    description: "1 人のチャットにシアニンだけのメモを残す（生徒の画面には出ない）。person_id・text（8000 字まで）。AI がまとめや分析を残すときに使う。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, text: { type: "string" } }, required: ["person_id", "text"] },
  },
  {
    name: "set_chat_later",
    screen: "chat",
    say: "チャットを後で見るにする・外す",
    description: "1 人のチャットを、until（日時・90 日先まで）まで「要返信」から外す。until を空にすると外す。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, until: { type: "string" } }, required: ["person_id"] },
  },
  {
    name: "forward_chat",
    screen: "chat",
    say: "メッセージを別のチャットへメモとして転送する",
    description: "person_id のチャットのメッセージ 1 つ（event_id）を、to_person_id のチャットへシアニンだけのメモとして写す（転送先の生徒には見えない）。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, event_id: { type: "integer" }, to_person_id: { type: "string" } }, required: ["person_id", "event_id", "to_person_id"] },
  },
  // チャットの便 C2a
  {
    name: "save_chat_folder",
    screen: "chat",
    say: "チャットのフォルダを作る・名前を変える・並べ替える・消す",
    description: "シアニン用の画面の「チャット」のフォルダ（1 段・30 個まで・名前は 20 字まで）。name だけで作る。id と name で名前を変える。id と move（up／down）で並べ替える。id と remove: true で消す（中のチャットは「フォルダなし」に戻り、チャットは消えない）。フォルダの一覧は list_chats の folders。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, move: { type: "string", enum: ["up", "down"] }, remove: { type: "boolean" } } },
  },
  {
    name: "set_chat_folder",
    screen: "chat",
    say: "チャットをフォルダに入れる・外す",
    description: "1 人のチャット（person_id）を folder_id のフォルダに入れる（1 つのチャットは 1 つのフォルダ）。folder_id を空にすると外す。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, folder_id: { type: "string" } }, required: ["person_id"] },
  },
  {
    name: "keep_chat_item",
    screen: "chat",
    say: "チャットのメッセージを資料に入れる・外す",
    description: "person_id のチャットのメッセージかメモ 1 つ（event_id）を右の「資料」に入れる。off: true で外す。送られたリンクと画像は入れなくても資料に自動で集まる（get_chat の vault）。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, event_id: { type: "integer" }, off: { type: "boolean" } }, required: ["person_id", "event_id"] },
  },
  // チャットの便 C2b：グループ
  {
    name: "set_nickname",
    screen: "chat",
    say: "人のニックネームを決める・直す",
    description: "person_id の人のニックネーム（20 字まで・空で消す）を決める。グループではほかの生徒にニックネームだけが出る（本名は出ない）。本名はしあらぼ管理、LINE 名は LINE が元なので、ここでは変えない。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, nickname: { type: "string" } }, required: ["person_id", "nickname"] },
  },
  {
    name: "get_chat_group",
    screen: "chat",
    say: "グループのチャットを読む",
    description: "グループ 1 つ（group_id・list_chats の groups）のやり取りを読む。返すもの：group・members（名前と、どこまで読んだか）・messages（本流のメッセージ。各メッセージに replies（スレッドの返信）・reactions（スタンプと押した人）・read（既読の人数））。読んだ印は付く。",
    inputSchema: { type: "object", properties: { group_id: { type: "string" } }, required: ["group_id"] },
  },
  {
    name: "save_chat_group",
    screen: "chat",
    say: "グループを新規作成・名前を変える・メンバーを招待・削除・アーカイブ",
    description: "group_id が無ければ新規作成（name・member_ids：人の番号の並び）。group_id があれば、name で名前を変える・add_ids でメンバーを招待・remove_ids でメンバーから削除・close: true でアーカイブ（やり取りは残る）。作成しただけでは生徒に知らせない。",
    inputSchema: { type: "object", properties: { group_id: { type: "string" }, name: { type: "string" }, member_ids: { type: "array", items: { type: "string" } }, add_ids: { type: "array", items: { type: "string" } }, remove_ids: { type: "array", items: { type: "string" } }, close: { type: "boolean" } } },
  },
  {
    name: "send_chat_group",
    screen: "chat",
    say: "グループにシアニンとして送る",
    description: "グループに文を送る（入っている生徒の画面とスマホに届く）。group_id・text（8000 字まで）・thread_of（スレッドで返すときの元のメッセージの id）・also_main（スレッドの返信を本流にも流す）。生徒に届くので承認が要る。",
    inputSchema: { type: "object", properties: { group_id: { type: "string" }, text: { type: "string" }, thread_of: { type: "integer" }, also_main: { type: "boolean" } }, required: ["group_id", "text"] },
  },
  {
    name: "link_chat_line",
    screen: "chat",
    say: "チャットの人と LINE の友だちを結ぶ・外す",
    description: "person_id の人と、account（get_line_settings のアカウント）の LINE の友だち user（U から始まる番号・list_line_friends）を結ぶ。結ぶと、チャットの「LINE」でその人の LINE のやりとりを読んで返せるようになる。unlink: true で外す。ほかの人に結ばれた番号は断る（linked_to_other）。人違いで結ぶと別の人に LINE が届くので承認が要る。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, account: { type: "string" }, user: { type: "string" }, unlink: { type: "boolean" } }, required: ["person_id", "account"] },
  },
  {
    name: "add_chat_task",
    screen: "chat",
    say: "チャットのメッセージからタスクを足す（タスクマスター）",
    description: "TaskMaster にタスクを 1 件足し、元のメッセージへ戻る住所をタスクのリンクに付ける。person_id・event_id（元のメッセージ・省略可）・title（300 字まで）・deadline（年-月-日・省略可）。プロジェクトには入れない（TaskMaster の画面で振り分ける）。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, event_id: { type: "integer" }, title: { type: "string" }, deadline: { type: "string" } }, required: ["person_id", "title"] },
  },
  {
    name: "send_chat",
    screen: "rooms",
    say: "生徒にメッセージを送る",
    description: "シアニンとして 1 人にメッセージを送る（添削の 3 欄ではない、ふつうのやりとり）。生徒の画面の添削ルームに新着として出る。文字だけ・8000 文字まで。reply_to に教材の質問の番号（get_room の messages で lesson が付いた生徒のメッセージの id）を渡すと、その質問への答えになり、生徒の教材の下にも出る。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, text: { type: "string" }, reply_to: { type: "integer" } }, required: ["person_id", "text"] },
  },
  {
    name: "set_goal_draft",
    screen: "ai_only",
    say: "生徒の目標達成くんに、設計の下書きを入れる",
    description: "面談の議事録から作った 13 週の設計の下書きを、しあらぼの生徒の目標達成くん（マイページの目標タブ）に入れる。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。Naoki が承認すると下書きが入り、生徒の画面に「シアニンと決めた下書きがあります」が出る。生徒が「この設計で始める」を押すまで生徒の設計は変わらない。同じ生徒の前の下書きは置き換える。student_id はしあらぼ管理の生徒の番号（shiarabo__list_students の id）。入れるのは ①理想 ②KGI ③13 週だけで、リソース予算と戦術は入れない（生徒が入れる）。start は始める週の月曜（YYYY-MM-DD・ほかの曜日はその週の月曜に直す）。ms は状態（マイルストーン）を週の順に最大 13 個、spare は予備の週の番号（1〜13）。状態は予備の週を飛ばして第 1 週から並ぶ。",
    inputSchema: {
      type: "object",
      properties: {
        student_id: { type: "integer", description: "しあらぼ管理の生徒の番号" },
        source: { type: "string", description: "もとにしたもの（例：10/30 の面談の議事録）" },
        draft: {
          type: "object",
          properties: {
            start: { type: "string", description: "13 週を始める週（YYYY-MM-DD）" },
            ideal: { type: "string", description: "① 理想（200 字まで）" },
            idealWhen: { type: "string", description: "理想の時期（例：2027 年 3 月）" },
            kgi: { type: "array", maxItems: 3, items: { type: "object", properties: { n: { type: "string" }, v: { type: "number", description: "今の値" }, to: { type: "number", description: "13 週で届く値" }, u: { type: "string", description: "単位" } }, required: ["n"] } },
            goal13: { type: "string", description: "13 週の目標（省くと KGI から作る）" },
            spare: { type: "array", items: { type: "integer" }, description: "予備の週の番号（例：[5,10,13]）" },
            ms: { type: "array", maxItems: 13, items: { type: "object", properties: { n: { type: "string", description: "状態の名前（〜ができている）" }, kpi: { type: "array", maxItems: 5, items: { type: "object", properties: { n: { type: "string" }, to: { type: "number" }, u: { type: "string" } }, required: ["n"] } } }, required: ["n"] } },
          },
        },
      },
      required: ["student_id", "draft"],
    },
  },
  {
    name: "notify_naoki",
    screen: "ai_only",
    say: "Naoki のスマホへ知らせを 1 つ送る",
    description: "Naoki のスマホへ通知を 1 つ送る（Web Push）。title は 120 文字・body は 300 文字まで。url は押したときに開くシアニン用の画面の場所（/admin で始まる。省くとホーム）。届けた端末の数 sent を返す。端末が 0 なら devices: 0。",
    inputSchema: { type: "object", properties: { title: { type: "string" }, body: { type: "string" }, url: { type: "string" } }, required: ["title"] },
  },
  {
    name: "list_referrals",
    screen: "refer",
    say: "紹介した人ごとに、来た人数と報酬を見る",
    description: "紹介の集計。紹介者ごとに、紹介の番号とリンク（/register?ref=番号）・紹介で登録した人の数 referred・その人たちの購入の数 purchases・報酬の合計 reward_total・払った合計 paid_total・まだ払っていない unpaid と、紹介した人の一覧を返す。報酬は商品の台帳の affiliate_rate（%）を買った時点の値で掛けたもの（紹介から 90 日以内の購入だけ・定期は最初の 1 回だけ）。referrer_id で 1 人に絞れる。0 件は count: 0。",
    inputSchema: { type: "object", properties: { referrer_id: { type: "string" } } },
  },
  {
    name: "mark_referral_paid",
    screen: "refer",
    say: "紹介の報酬を払ったことを記録する",
    description: "紹介者に報酬を払ったことを記録する（払う作業そのものは B の外の振込など）。amount は円の整数で、まだ払っていない分 unpaid を超えると over_unpaid で止まる。referrer_id は list_referrals の referrer_id。",
    inputSchema: { type: "object", properties: { referrer_id: { type: "string" }, amount: { type: "integer" }, note: { type: "string" } }, required: ["referrer_id", "amount"] },
  },
  {
    name: "get_health",
    screen: "ai_only",
    say: "版と入口の守りの設定を見る",
    description: "B の版・置き場（production／demo）・ロボット判定の入切（両方の鍵がそろったときだけ on）・同じ接続元の回数の上限（60 秒あたり）・同じ住所の受付の上限・決済の mode を返す。/api/health の一部と同じ中身で、鍵の値そのものは返さない。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_push_status",
    screen: "settings",
    say: "スマホの知らせを受け取る端末を見る",
    description: "スマホへの通知を受け取る端末の一覧（メール・端末の名前・通知の仕組みの住所の名前・いつから）。端末の宛先そのものと鍵は返さない。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_corrections",
    screen: "ai_only",
    say: "1 人に返した添削を振り返る",
    description: "1 人に返した添削を新しい順に返す（原文・添削後・コメント・指摘・返した日時・出した文章の id）。生徒の「振り返り」の画面と同じ中身。0 件は count: 0。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, limit: { type: "integer", description: "最大件数（既定 20・最大 100）" } }, required: ["person_id"] },
  },
  {
    name: "get_meetings",
    screen: "people",
    say: "1 人の面談の記録を見る",
    description: "1 人分の面談の記録を返す（consult-manager の ic_ の表から、その人の番号・旧の番号・メールのどれかがそのまま入っている行）。表の欄は決め打ちせず、行をそのまま返す。looked は見た表と行数。0 件は count: 0。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" } }, required: ["person_id"] },
  },
  {
    name: "list_tables",
    screen: "ai_only",
    say: "データの置き場の形を見る（開発用）",
    description: "本番の表の目録から、欄の名前と行数を返す（中身は返さない）。見られる頭の名前は ic_・mn_tensaku_・member・shr_billing_logs・b_ だけ。prefix で絞れる。",
    inputSchema: { type: "object", properties: { prefix: { type: "string" } } },
  },
  {
    name: "get_utage_import",
    screen: "people",
    say: "UTAGE の読者と予約者の取り込みの様子を見る",
    description: "UTAGE の読者と個別相談の予約者の取り込み（便 16a・毎時）の様子：読み口 source（binding＝shia2n-mcp の UtageReader・key＝B の UTAGE_API_KEY・null＝無い）・どこまで読んだか cursor（a＝何番目のアカウント・p＝ページ・sweep＝全部を読み終えた回数）・取り込んだ人の数 people とアカウントごとの数 by_account・UTAGE で配信停止だったので B でも止めた人 unsubscribed_from_utage・UTAGE の予約者として入れた人 consults_from_utage・直近 10 回の結果 last_runs（読んだ行・新しく入れた人・失敗の理由）。取り込んだ人は出来事 utage_imported（登録した、とは別）で、登録のきっかけの自動の動きは動かない。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_line_friends",
    screen: "line",
    say: "LINE の友だちと、台帳の人と結ばれているかを見る",
    description: "LINE の友だち（便 14b）をアカウントごとに返す：受け口が受けた知らせから分かる友だち（LINE の番号の頭だけ）・台帳の人と結ばれているか linked と、その人の名前・メール・person_id・ブロック blocked・送ってきたメッセージの数・最初と最後の時刻。送る鍵（Cloudflare の LINE_TOKEN_<アカウント>）が入っているか token_set。結ぶのは、友だち追加のときに B が送る「メールを登録」のリンクから。",
    inputSchema: { type: "object", properties: { account: { type: "string", description: "例 college_ops" } }, required: ["account"] },
  },
  {
    name: "send_line",
    screen: "line",
    say: "LINE でメッセージを送る（1 人へ、または絞った人たちへ）",
    description: "LINE で文字のメッセージを送る（便 14b）。person_id で 1 人、または filter（preview_audience と同じ形）で絞った人たち。台帳の人と LINE が結ばれていない人・ブロックした人・ラベル「除外」の人には送らず数だけ返す。text は 2000 文字まで。送った人ごとに出来事 line_sent が残る。LINE の無料の送信数を使う（get_line_quota で残りを見る）。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { account: { type: "string" }, person_id: { type: "string" }, filter: { type: "object" }, text: { type: "string" } }, required: ["account", "text"] },
  },
  {
    name: "get_line_quota",
    screen: "line",
    say: "LINE の今月の送れる数と使った数を見る",
    description: "LINE の今月の送信の上限 limit（決まりが無ければ null）と使った数 used（LINE の公式の数）。",
    inputSchema: { type: "object", properties: { account: { type: "string" } }, required: ["account"] },
  },
  {
    name: "get_line_settings",
    screen: "settings",
    say: "LINE の受け口の設定を見る",
    description: "LINE の受け口（便 14a）の設定をアカウントごとに返す：LINE Developers の Webhook URL に入れる B の住所 webhook_url・署名の鍵（Cloudflare の秘密の値 secret_name）が入っているか secret_set・UTAGE への転送先が入っているか forward_set と住所の頭 forward_host。account を渡すと、まだ設定の無いアカウントの住所も返す。戻し方 undo も返す。",
    inputSchema: { type: "object", properties: { account: { type: "string", description: "英小文字で始まる英小文字と下線の 2〜20 字（例 college_ops）" } } },
  },
  {
    name: "set_line_forward",
    screen: "settings",
    say: "LINE の知らせの転送先（UTAGE の住所）を入れる・外す",
    description: "LINE の受け口が受けた知らせを、同じ中身と署名のまま転送する先（UTAGE の Webhook の住所）を入れる。url を空にすると転送を外す（UTAGE に届かなくなる・UTAGE を止める日に使う）。https:// で始まる 500 文字まで。B 自身の住所は入れられない。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { account: { type: "string" }, url: { type: "string" } }, required: ["account", "url"] },
  },
  {
    name: "get_ai_draft",
    screen: "blueprint",
    say: "AI の案の依頼を読む",
    description: "マーケくんの「流れ」の「AI と作る」で Naoki が出した依頼を読む（便 T5）。id は依頼文に書いてある依頼の番号。返事：依頼（ひとこと note）・直すもの target（名前・配信タイミング when・今の本文 text）・同じシナリオの部品を相手が通る順に並べた flow（前後の配信の本文）・書き方の決まり rules。読んだら put_ai_draft で案を置く。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "put_ai_draft",
    screen: "blueprint",
    say: "AI の案を置く",
    description: "get_ai_draft で読んだ依頼に、AI の案（本文だけ）を置く（便 T5）。配信中の本文は変えない。画面の「流れ」のカードに今の本文と並べて出て、採用するかは Naoki が決める（AI からは採用できない）。LINE は 2000 字まで。同じ依頼に置き直すと上書き。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, body: { type: "string" } }, required: ["id", "body"] },
  },
  {
    name: "get_line_invite",
    screen: "settings",
    say: "LINE の友だち追加の案内の文を見る",
    description: "LINE の友だち追加のときに送る「メールを登録」の案内の文（便 T1）をアカウントごとに返す：text（空なら今までの決まった文）・送るアカウントか sends_on_follow（Cloudflare の LINE_INVITE_ACCOUNTS）・最後に変えた日時と人。",
    inputSchema: { type: "object", properties: { account: { type: "string" } }, required: ["account"] },
  },
  {
    name: "set_line_invite",
    screen: "settings",
    say: "LINE の友だち追加の案内の文を変える",
    description: "LINE の友だち追加のときに送る「メールを登録」の案内の文を変える（便 T1）。text は 1000 字まで。{{url}} の所にその人専用の登録のリンクが入る（無ければ文の最後に付く）。空にすると今までの決まった文に戻る。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { account: { type: "string" }, text: { type: "string" } }, required: ["account", "text"] },
  },
  {
    name: "list_line_inbound",
    screen: "line",
    say: "LINE の受け口が受けた数と転送の失敗を数える",
    description: "LINE の受け口が days 日（既定 7・最大 90）に受けた知らせを、アカウントごとに数える：受けた回数 received・UTAGE へ転送できた forwarded・転送の失敗 forward_failed（直近 5 件の時刻と理由 failures）・署名が合わなかった bad_signature・知らせの数 events（友だち追加 follows・ブロック unfollows・メッセージ messages）・LINE の人の数 people・最後に受けた時刻。account で 1 つに絞れる。0 件は count: 0。",
    inputSchema: { type: "object", properties: { account: { type: "string" }, days: { type: "integer" } } },
  },
  {
    name: "list_line_replies",
    screen: "line",
    say: "LINE のキーワードの自動応答を見る",
    description: "LINE のキーワードの自動応答（便 L2）をアカウントごとに並び順で返す：名前 name・キーワード keywords・合い方 match（all＝送られた文がキーワードと同じ／part＝文にキーワードが入っている）・有効か active・返す吹き出し messages（{type:'text',text}・{type:'image',url}）かテンプレート template_id・どこから写したか source（例 utage:3fnT…）・返した回数 hits と最後の時刻。有効なものを並び順に見て、最初に合った 1 件だけ返す。",
    inputSchema: { type: "object", properties: { account: { type: "string", description: "例 shianin" } }, required: ["account"] },
  },
  {
    name: "save_line_reply",
    screen: "line",
    say: "LINE の自動応答を作る・直す・消す（下書き）",
    description: "LINE のキーワードの自動応答を作る・直す・消す（便 L2）。新しく作ったものは下書き（active=false）で、まだ返さない。有効にするのは set_line_reply_active。欄：account・id（直す・消すとき）・name・keywords（1〜20 個・各 100 字まで）・match（all／part・既定 all）・messages（吹き出し 1〜5 つ。{type:'text',text}（5000 字まで）か {type:'image',url}（https））か template_id（list_line_templates の id）・sort（小さいほど先に見る・既定 100）・source（写した元・作るときだけ）・remove（true で消す。有効なものは消せない）。ほかの有効な応答とキーワードが重なると overlap で名前を返す。",
    inputSchema: { type: "object", properties: { account: { type: "string" }, id: { type: "string" }, name: { type: "string" }, keywords: { type: "array", items: { type: "string" } }, match: { type: "string", enum: ["all", "part"] }, messages: { type: "array", items: { type: "object" } }, template_id: { type: "string" }, sort: { type: "integer" }, source: { type: "string" }, remove: { type: "boolean" } }, required: ["account"] },
  },
  {
    name: "set_line_reply_active",
    screen: "line",
    say: "LINE の自動応答を有効にする・止める",
    description: "LINE の自動応答を有効にする（active true）・止める（false）。ids で何件でも 1 回で。有効にすると、合うキーワードを送ってきた友だちに返事が届く（返事の番号で返すので送信数は使わない。使えなかったときだけ push で 1 通使う）。UTAGE に同じキーワードが残っていると返事が 2 回届くことがあるので、有効にしたら UTAGE 側を消す。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { account: { type: "string" }, ids: { type: "array", items: { type: "string" } }, active: { type: "boolean" } }, required: ["account", "ids", "active"] },
  },
  {
    name: "list_line_templates",
    screen: "line",
    say: "LINE のテンプレートを見る",
    description: "LINE のテンプレート（便 L2・使い回す吹き出しのまとまり）をアカウントごとに返す：名前・吹き出し messages・写した元 source・使っている自動応答の名前 used_by。",
    inputSchema: { type: "object", properties: { account: { type: "string" } }, required: ["account"] },
  },
  {
    name: "save_line_template",
    screen: "line",
    say: "LINE のテンプレートを作る・直す・消す",
    description: "LINE のテンプレートを作る・直す・消す（便 L2）。欄：account・id（直す・消すとき）・name・messages（吹き出し 1〜5 つ。{type:'text',text} か {type:'image',url}）・source（写した元・作るときだけ）・remove（true で消す。自動応答が使っているものは消せない）。直すと、使っている有効な自動応答の返事もすぐ変わる。承認が要る道具：呼ぶと承認待ちになり approval_url が返る（有効な自動応答から友だちに届く文が変わるため）。",
    inputSchema: { type: "object", properties: { account: { type: "string" }, id: { type: "string" }, name: { type: "string" }, messages: { type: "array", items: { type: "object" } }, source: { type: "string" }, remove: { type: "boolean" } }, required: ["account"] },
  },
  {
    name: "list_line_richmenus",
    screen: "line",
    say: "LINE のリッチメニューを見る（読むだけ）",
    description: "LINE のリッチメニュー（便 L3）を LINE から読む。UTAGE が作ったものも同じアカウントなら読める。返すもの：id・名前・トークの下の文字 chat_bar・大きさ・いつも出るものか is_default・押せる場所 areas（場所 bounds・種類 type（uri／message／postback など）・行き先 target・UTAGE の住所か utage・押した知らせを受けて動くか needs_handler）・UTAGE の住所の数 utage_links・postback の数 postbacks。読むだけで何も変えない。",
    inputSchema: { type: "object", properties: { account: { type: "string", description: "例 shianin" } }, required: ["account"] },
  },
  {
    name: "get_web",
    screen: "web",
    say: "ブログ・公開ページの見た目と部品を見る",
    description: "公開サイト（ブログとファネルページ・lp の住所）の見た目と部品を読む（便 S1・S2）。look：テーマ（simple シンプル／magazine マガジン／note ノート風）・主の色 c・差し色 c2・本文の幅 width。parts：部品ごとに id（ページに書く印 <div data-lab-part=\"part:id\"></div> の名前）・name・place（mid 本文の途中／end 記事の下／side サイドバー／bar スマホの下の帯／free 印の所だけ）・rules（段ごとの中身：new まだ登録していない／list 登録済み／consult 個別相談まで／member 会員／_default 当たらない人。各段 title・text・btn・href または form）・week（先週 7 日の見た人・押した・登録と、段ごとの内訳 by）。forms は申込の枠に使えるフォーム。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "set_web_look",
    screen: "web",
    say: "ブログ・公開ページの見た目（テーマ・色・本文の幅）を変える",
    description: "公開サイトの見た目を変える（全ページに効く）。theme（simple／magazine／note。替えると色はそのテーマのものに戻る）・c（主の色 #rrggbb）・c2（差し色）・width（660／720／820）。渡した欄だけ変える。承認が要る道具（読者の画面が変わる）。",
    inputSchema: { type: "object", properties: { theme: { type: "string" }, c: { type: "string" }, c2: { type: "string" }, width: { type: "integer" }, name: { type: "string" } } },
  },
  {
    name: "save_web_part",
    screen: "web",
    say: "ブログ・公開ページの部品を作る・編集する・削除する",
    description: "公開サイトの部品を作る（id なし→slug に新しい名前）・編集する（id）・削除する（id・remove: true）。name（中の名前・60 字）・place（mid／end／side／bar／free）・rules（{ new, list, consult, member, _default } のうち使う段だけ。各段 { title（80 字）, text（400 字）, btn（30 字）, href（https の住所）か form（申込の枠に使うフォームの slug） }。href か form のどちらかは要る。空の段は出さず既定へ回る）・active。渡した rules は丸ごと置き換える。承認が要る道具（差し込んだ全ページの読者の画面が変わる）。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, slug: { type: "string" }, name: { type: "string" }, place: { type: "string" }, rules: { type: "object" }, active: { type: "boolean" }, remove: { type: "boolean" } } },
  },
  {
    name: "get_site_home",
    screen: "web",
    say: "公式サイトのホームの中身を見る",
    description: "公式サイトのホーム（スライダー・本棚・サイドバー）の中身を読む。home：slides（label・title・body・cta・href・img・alt・note）・shelves（name・who・posts＝記事の住所の名前 slug の並び）・sidebar（join：title・body・form＝フォームの住所の名前・cta・href／consult：title・body・booking＝予約のメニューの住所の名前（先着の数から残り枠を出す）・cta・href／membership：title・body・cta・href）。posts：選べる記事（slug・title・published）。is_default：まだ一度も保存していない（仮の中身）。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "save_site_home",
    screen: "web",
    say: "公式サイトのホームの中身を差し替える",
    description: "公式サイトのホームの中身を丸ごと差し替える（get_site_home の home と同じ形で渡す）。スライドは 8 枚まで（title は要る・画像を入れたら alt も要る・href は / か # か https で始める）。本棚は 3 つまで・1 つに 12 本まで（公開中の記事だけが出る）。承認が要る道具（読者の画面が変わる）。",
    inputSchema: { type: "object", properties: { slides: { type: "array" }, shelves: { type: "array" }, sidebar: { type: "object" } }, required: ["slides", "shelves", "sidebar"] },
  },
  {
    name: "get_blog",
    screen: "web",
    say: "ブログの記事を見る",
    description: "公開サイトのブログ（lp の住所の /blog・便 S3）を読む。posts：記事ごとに id・slug（住所 /blog/slug）・title・description・thumb_url・gift_part（本文の途中に出す特典の部品 id。空なら place=mid の部品）・status（draft 下書き／published 公開中）・published_at・source_post_id（写したコンテンツくんの記事）・copied_at・url・preview_url（下書きの見え方）・week_viewers（先週 7 日の見た人）。parts は特典に使える部品、accounts はコンテンツくんのアカウント。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_blog_sources",
    screen: "web",
    say: "ブログに写せるコンテンツくんの記事を探す",
    description: "コンテンツくんの公開済みの X記事・note・メンシプ記事（type membership）を新しい順に読む（ブログに写す前に選ぶため）。account（既定 acc_1 シアニン）・q（題の一部）。写したものには blog_id・blog_slug・blog_status が付く。読むだけ。",
    inputSchema: { type: "object", properties: { account: { type: "string" }, q: { type: "string" }, limit: { type: "integer" } } },
  },
  {
    name: "copy_to_blog",
    screen: "web",
    say: "コンテンツくんの記事をブログの下書きに写す",
    description: "コンテンツくんの記事（post_id）をブログの下書きに写す。slug（英小文字・数字・ハイフン 2〜61 字。住所 /blog/slug）が要る。本文は入れてよい形だけ残して写す。公開はしない（save_blog_post の action publish）。1 つの記事は 1 回だけ写せる（直しは refresh）。",
    inputSchema: { type: "object", properties: { post_id: { type: "string" }, slug: { type: "string" } }, required: ["post_id", "slug"] },
  },
  {
    name: "save_blog_post",
    screen: "web",
    say: "ブログの記事を直す・公開する・止める・写し直す・消す",
    description: "ブログの記事（id）を直す。title（120 字）・description（検索に出る説明 200 字）・thumb_url（https）・category（カテゴリ 20 字まで・空で外す。公式サイトのカテゴリの一覧になる）・gift_part（特典の部品 id。空で既定へ）・slug（下書きのときだけ）・link_url（メンシプ記事だけ：note の記事の住所。本文は写さず、このボタンだけを出す。住所が無いと公開できない）・members_from（会員限定にする所：N 番目の見出し h2 から後ろを、無料会員登録かログインをした人だけに出す。0 で外す。get_blog の headings が見出しの並び）。action：publish 公開／unpublish 止める／refresh コンテンツくんから本文を写し直す／remove 消す（下書きのときだけ）。承認が要る道具（読者の画面が変わる）。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, description: { type: "string" }, thumb_url: { type: "string" }, category: { type: "string" }, gift_part: { type: "string" }, slug: { type: "string" }, link_url: { type: "string" }, members_from: { type: "integer" }, action: { type: "string" } }, required: ["id"] },
  },
  {
    name: "list_contracts",
    screen: "contracts",
    say: "契約の一覧を見る・探す",
    description: "契約の台帳（契約の便 1・ShiaSign）を見る・探す。q（会社名・氏名・メール・契約内容・種別の言葉）・status（draft 下書き／ready 署名依頼前／waiting 署名待ち／signed 締結済み／ended 終了・解約）・kind（種別）・from／to（日付の範囲 YYYY-MM-DD。締結日、無ければ開始日）・min／max（金額の範囲・円）・person_id（顧客の id）・archived（true でしまった分も）。全部「かつ」で組み合わさる。返すもの：契約ごとの id・契約先・金額・開始日・終了日・締結日・残りの日数 days_left・自動更新・状態・書類の一覧（役目・名前・ハッシュ値 sha256）。状態ごとの数 counts。",
    inputSchema: { type: "object", properties: { q: { type: "string" }, status: { type: "string" }, kind: { type: "string" }, from: { type: "string" }, to: { type: "string" }, min: { type: "integer" }, max: { type: "integer" }, person_id: { type: "string" }, archived: { type: "boolean" } } },
  },
  {
    name: "get_contract",
    screen: "contracts",
    say: "契約を 1 件見る",
    description: "契約 1 件（id）の中身と書類の一覧。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "create_contract",
    screen: "contracts",
    say: "契約を台帳に入れる",
    description: "契約を 1 件、台帳に入れる。title（契約内容・必須）・kind（種別）・company（会社名）・signer_name（相手の氏名）・signer_email・amount（円）・start_date／end_date／signed_on（YYYY-MM-DD）・auto_renew（自動更新）・person_id（顧客の id）・sales_contract_id（売上管理の契約の番号）・note・status（既定は draft。DocuSign から移すときは signed）。書類（PDF）は画面の「契約」から入れる（ファイルは Naoki の手元にある）。",
    inputSchema: { type: "object", properties: { title: { type: "string" }, kind: { type: "string" }, company: { type: "string" }, signer_name: { type: "string" }, signer_email: { type: "string" }, amount: { type: "integer" }, start_date: { type: "string" }, end_date: { type: "string" }, signed_on: { type: "string" }, auto_renew: { type: "boolean" }, person_id: { type: "string" }, sales_contract_id: { type: "integer" }, note: { type: "string" }, status: { type: "string" } }, required: ["title"] },
  },
  {
    name: "save_contract",
    screen: "contracts",
    say: "契約の中身を直す",
    description: "契約 1 件（id）の欄を直す。送った欄だけ変わる（欄の名前は create_contract と同じ。status は set_contract_status で）。直す前の値は記録に残る。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, kind: { type: "string" }, company: { type: "string" }, signer_name: { type: "string" }, signer_email: { type: "string" }, amount: { type: "integer" }, start_date: { type: "string" }, end_date: { type: "string" }, signed_on: { type: "string" }, auto_renew: { type: "boolean" }, person_id: { type: "string" }, sales_contract_id: { type: "integer" }, note: { type: "string" } }, required: ["id"] },
  },
  {
    name: "set_contract_status",
    screen: "contracts",
    say: "契約の状態を変える",
    description: "契約 1 件（id）の状態 status を変える（draft／ready／waiting／signed／ended）。waiting にすると依頼した日と相手 requested_to（既定は signer_email）を残す。signed は締結日 signed_on（既定は今日）。署名済みの書類が無いまま signed にすると warnings に no_signed_file。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, status: { type: "string" }, requested_to: { type: "string" }, signed_on: { type: "string" } }, required: ["id", "status"] },
  },
  {
    name: "archive_contract",
    screen: "contracts",
    say: "契約をしまう・戻す",
    description: "契約 1 件（id）をしまう（archived=true）・戻す（false）。契約と書類は消さない（電子帳簿保存法の保存期間のため・消す道具は無い）。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, archived: { type: "boolean" } }, required: ["id", "archived"] },
  },
  // 調整くん（2026-12-03 Naoki OK 16:26）：AI から作る・見る・決める。決定は相手の見る画面が変わるので承認。URL を相手へ送るのは Naoki
  {
    name: "list_chousei",
    screen: "chousei",
    say: "調整くんの一覧を見る",
    description: "調整くん（調整さん風の日程調整）の一覧。status（open 受付中／closed 締め切り後／decided 決定済み／archived しまったもの。省くとしまったもの以外）。返すもの：調整ごとの id・題名・候補の数 options・回答の数 answers・締め切り・状態・決まった日 decided_label・回答用の住所 url。状態ごとの数 counts。",
    inputSchema: { type: "object", properties: { status: { type: "string" } } },
  },
  {
    name: "get_chousei",
    screen: "chousei",
    say: "調整くんの回答を見る",
    description: "調整 1 件（id）の中身。候補 options（id・label）・回答 answers（名前・コメント・marks＝候補の id ごとに o ○／t △／x ×・hidden は非表示にした回答）・候補ごとの数 counts（o・t・x。非表示は数えない）・○ がいちばん多い候補 best・決まった日 decided・回答用の住所 url・主催者用の住所 admin_url・決まったときの案内文 notice。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "create_chousei",
    screen: "chousei",
    say: "調整くんで日程調整を作る",
    description: "日程調整を 1 件作り、回答用の住所 url（公式サイトの /c/…・ログインなしで答えられる）と主催者用の住所 admin_url を返す。相手へは何も送らない（URL を送るのは Naoki）。title（必須・120 字まで）・options（候補の並び。1 つ 1 文字列で「12/10(水) 19:00〜20:00」の形にすると、決まったときにカレンダーへ入る。30 個まで・5〜7 個が目安）か options_text（1 行 1 候補）・memo（答える人に見える説明）・deadline（回答の締め切り。日本時間の YYYY-MM-DDTHH:MM）・minutes（終わりの時刻が無い候補をカレンダーに入れるときの長さ・既定 60）・note（決まったときの案内に添える文。場所や Zoom の URL）・notify（回答が来たら主催者へメールで知らせる・既定 true）・notify_to（その届く先。空なら作った人、AI から作ったときはメールの返信先）。",
    inputSchema: { type: "object", properties: { title: { type: "string" }, options: { type: "array", items: { type: "string" } }, options_text: { type: "string" }, memo: { type: "string" }, deadline: { type: "string" }, minutes: { type: "integer" }, note: { type: "string" }, notify: { type: "boolean" }, notify_to: { type: "string" } }, required: ["title"] },
  },
  {
    name: "save_chousei",
    screen: "chousei",
    say: "調整くんの設定を編集する",
    description: "調整 1 件（id）の設定を編集する。渡した欄だけ変わる：title・options か options_text（同じ文の候補は回答の ○△× をそのまま残す。決めた候補は消せない）・memo・deadline（空文字で締め切りなし）・minutes・note・notify（回答のメール通知の入切）・notify_to（届く先・空文字で既定に戻す）。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, options: { type: "array", items: { type: "string" } }, options_text: { type: "string" }, memo: { type: "string" }, deadline: { type: "string" }, minutes: { type: "integer" }, note: { type: "string" }, notify: { type: "boolean" }, notify_to: { type: "string" } }, required: ["id"] },
  },
  {
    name: "decide_chousei",
    screen: "chousei",
    say: "調整くんの日程を決める・取り消す",
    description: "調整 1 件（id）の日程を option_id（get_chousei の options の id）に決める。決めると回答用の住所が決定の表示（カレンダーに追加つき）に変わり、回答の受付を止める。option_id を空にすると取り消して受付に戻す。note を渡すと案内に添える文も変える。相手へ何かを送ることはしない（案内文は get_chousei の notice）。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, option_id: { type: "string" }, note: { type: "string" } }, required: ["id"] },
  },
  {
    name: "add_contract_doc_link",
    screen: "contracts",
    say: "Google ドキュメントの契約書を契約に結ぶ",
    description: "Google ドキュメント（https://docs.google.com/document/d/…）で作った契約書を、契約（contract_id）の下書きとしてリンクで入れる。name。",
    inputSchema: { type: "object", properties: { contract_id: { type: "string" }, url: { type: "string" }, name: { type: "string" } }, required: ["contract_id", "url"] },
  },
  {
    name: "verify_contract_file",
    screen: "contracts",
    say: "契約書が書き換えられていないか確かめる",
    description: "契約の書類 1 つ（id は get_contract の files の id）の中身のハッシュ値（SHA-256）を計算し直し、入れたときの値と比べる。match が false なら書き換えか、置き場から消えた（missing）。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "get_contract_history",
    screen: "contracts",
    say: "契約の更新・解約の履歴を見る",
    description: "契約 1 件（id）の更新・解約・期間満了・30 日前の通知の履歴（新しい順）。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "renew_contract",
    screen: "contracts",
    say: "契約を更新する（終了日を延ばす）",
    description: "締結済みの契約（id）を更新する。to_end（新しい終了日 YYYY-MM-DD・省くと同じ長さだけ延ばす）・note。履歴に残る。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, to_end: { type: "string" }, note: { type: "string" } }, required: ["id"] },
  },
  {
    name: "cancel_contract",
    screen: "contracts",
    say: "契約を解約する",
    description: "契約（id）を解約する。on（解約の日＝新しい終了日 YYYY-MM-DD・省くと今の終了日）・note。状態は「終了・解約」、自動更新は外れる。履歴に残る。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, on: { type: "string" }, note: { type: "string" } }, required: ["id"] },
  },
  {
    name: "request_contract_signature",
    screen: "contracts",
    say: "契約書の署名を相手に依頼する（メールが届く）",
    description: "契約（contract_id）の署名を相手に依頼する（契約の便 2・署名ページ）。相手のメール email（既定は契約の signer_email）へ署名のリンク（期限 7 日）を送り、契約を署名待ちにする。見せる PDF は file_id（既定は最新の下書きの PDF）。前の生きた依頼は使えなくなる。相手は確認コード（LINE でつながっていれば LINE、ほかはメール）を入れてから署名する。承認が要る道具（外の人にメールが届く）。",
    inputSchema: { type: "object", properties: { contract_id: { type: "string" }, file_id: { type: "string" }, email: { type: "string" } }, required: ["contract_id"] },
  },
  {
    name: "cancel_contract_signature",
    screen: "contracts",
    say: "署名の依頼を取り消す",
    description: "署名の依頼（id は get_contract の signs の id）を取り消す。リンクは使えなくなる。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "list_media",
    screen: "media",
    say: "メディアの棚を見る",
    description: "メディアの棚（メディアの便 M1）を見る。画像・PDF・Google スライド・動画・音声。kind（image／pdf／slide／video／audio／other）・folder・q（名前とフォルダの言葉）で絞る。返すもの：id・種類・名前・フォルダ・大きさ・元 source（upload／link／utage:<UTAGE のメディアの番号>）・スライドの住所 url と埋め込み embed。全体の数 total・種類ごとの数 kinds・フォルダの一覧 folders・合計の大きさ bytes。",
    inputSchema: { type: "object", properties: { kind: { type: "string" }, folder: { type: "string" }, q: { type: "string" }, limit: { type: "integer" } } },
  },
  {
    name: "import_utage_media",
    screen: "media",
    say: "UTAGE の置き場の画像と動画をメディアの棚へ写す",
    description: "UTAGE の置き場（utagesystem の S3・wasabi）にある画像と動画を、メディアの棚（R2）へ写す（解約で消える前に）。items：[{ url, name, folder?（既定「UTAGE から」）, utage_id?（UTAGE のメディアの番号。元 source になる）}]・1 回に 300 個まで。まず全部を「写す待ち」で一覧に入れ、8 秒の分だけその場で写し、残りは毎時の定時の処理が 60 個ずつ写す。進み具合は media_import_status。住所が UTAGE の置き場でないものは取りに行かない。同じ元はとばす（skipped）。元の一覧は shia2n-mcp の utage_archive__read（media）。",
    inputSchema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { url: { type: "string" }, name: { type: "string" }, folder: { type: "string" }, utage_id: { type: "string" } }, required: ["url"] } } }, required: ["items"] },
  },
  {
    name: "media_import_status",
    screen: "media",
    say: "UTAGE から写したメディアの進み具合を見る",
    description: "UTAGE の置き場から写したメディアの進み具合：全部 total・写せた copied・失敗 failed（理由つきで 20 件まで failures）・写す待ち waiting・写せた大きさ bytes。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "add_media_slide",
    screen: "media",
    say: "Google スライドをメディアの棚にリンクで置く",
    description: "Google スライド（https://docs.google.com/presentation/d/…）をメディアの棚にリンクで置く。name・url・folder。埋め込みの住所 embed を返す。スライドの共有設定（リンクを知っている人が見られる）は Google 側で。",
    inputSchema: { type: "object", properties: { name: { type: "string" }, url: { type: "string" }, folder: { type: "string" } }, required: ["url"] },
  },
  {
    name: "save_media",
    screen: "media",
    say: "メディアの名前とフォルダを直す",
    description: "メディアの棚の 1 つ（id）の名前 name・フォルダ folder を直す。消すのは remove_media。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, folder: { type: "string" } }, required: ["id"] },
  },
  {
    name: "remove_media",
    screen: "media",
    say: "メディアを消す（ファイルも消える）",
    description: "メディアの棚の 1 つ（id）を消す。R2 のファイルも消え、戻せない。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "list_media_links",
    screen: "media",
    say: "メディアの共有リンクと開かれた数を見る",
    description: "メディアの共有リンク（メディアの便 M2）を見る。media_id で 1 つのファイルの分だけ。返すもの：id・名前 label・住所 url（/m/<24 桁>・ログイン不要）・状態 state（live／stopped／expired）・期限 expires_at・開かれた数 opens（最初から読んだ回数。動画の続き読みは数えない）・最後に開かれた last_open_at。",
    inputSchema: { type: "object", properties: { media_id: { type: "string" } } },
  },
  {
    name: "create_media_link",
    screen: "media",
    say: "メディアの共有リンクを作る（ログインなしで開ける住所）",
    description: "メディアの棚の 1 つ（media_id）に共有リンクを作る。ログインなしで誰でも開ける住所 url が返る（LINE・メール・ページに貼る）。label（何に配ったか・60 字まで）・期限は days（1〜3650）か expires_at（日時）、どちらも無ければ期限なし。1 つのファイルに何本でも作れ、本ごとに止める・開かれた数を持つ。写し終わっていないファイルは no_file。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。LINE の画像に使うときは png か jpg・10MB まで。1MB を超える画像は、送る前にシアニン用の画面の「メディアから選ぶ」で選ぶとプレビューができる（無いと save_line_reply・save_line_template が need_preview で止める）。",
    inputSchema: { type: "object", properties: { media_id: { type: "string" }, label: { type: "string" }, days: { type: "integer" }, expires_at: { type: "string" } }, required: ["media_id"] },
  },
  {
    name: "stop_media_link",
    screen: "media",
    say: "メディアの共有リンクを止める",
    description: "共有リンク（id）を止める。止めると住所を開いても「このリンクは開けません」になる。止めたのを戻すのは画面だけ（AI からは create_media_link で作り直す）。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "get_community_link",
    screen: "settings",
    say: "オプチャの招待リンクを見る",
    description: "オプチャの招待リンク（会員にだけ見えるもの）と、最後に変えた日時・人を返す。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "set_community_link",
    screen: "settings",
    say: "オプチャの招待リンクを差し替える・外す",
    description: "オプチャの招待リンクを差し替える。url を空にするとリンクを外す（入口を閉じる）。https:// で始まる 500 文字まで。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
  {
    name: "get_mail_settings",
    screen: "settings",
    say: "メールの送り方を見る",
    description: "メールの送り方を返す：送り元（from）・表示名（from_name）・返信先（reply_to）・誰に送るか（scope：test＝テスト宛てだけ／login＝ログインと手続きのメールは誰にでも・お知らせはテスト宛てだけ／all＝お知らせも誰にでも）と、最後に変えた日時・人。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "set_mail_settings",
    screen: "settings",
    say: "メールの送り方（送り元・返信先・誰に送るか）を変える",
    description: "メールの送り方を変える。渡した欄だけ変わる。from は mail.shia2n.jp か demo.shia2n.jp の住所だけ。reply_to を空にすると返信先を外す。scope は test／login／all。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string" }, from_name: { type: "string" }, reply_to: { type: "string" },
        scope: { type: "string", enum: ["test", "login", "all"] },
      },
    },
  },
  {
    name: "list_lessons",
    screen: "ai_only",
    say: "教材の数をコースごとに見る",
    description: "学ぶくんの本物の教材の数を、プログラムとコースごとに返す（題名の一覧は返さない）。person_id を渡すと、その人に見える分だけ（受講の結びが無ければ member: false）。with_video は動画のある教材の数。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" } } },
  },
  {
    name: "send_email",
    screen: "people",
    say: "1 人にメールを送る",
    description: "1 人にメールを送る。届く相手は get_mail_settings の scope で決まる（test のときはテスト宛て＝シアニン用の画面に入れるメールとその + 付きの別名だけ。届かない相手には送らずに email_blocked を台帳に積む）。全メールの末尾に事業者の表記と配信停止のリンクが付く。結果は result: sent / blocked / failed。",
    inputSchema: {
      type: "object",
      properties: {
        person_id: { type: "string" },
        subject: { type: "string" },
        body: { type: "string", description: "本文（文字だけ）" },
      },
      required: ["person_id", "subject", "body"],
    },
  },
  {
    name: "list_consults",
    screen: "deals",
    say: "個別相談の予約を見る",
    description: "個別相談の予約の一覧（近い順）。各予約に人と商談の段階（booked・done・won・lost）が付く。consult_manager はコンサルマネージャーの一覧に足したか（result：added＝足した／exists＝同じメールの人がもういた／failed＝失敗・reason に理由。null はメニューのスイッチがオフか 2026-12-01 より前の予約）。0 件は count: 0。include_past で終わった枠も含める。",
    inputSchema: { type: "object", properties: { include_past: { type: "boolean" } } },
  },
  {
    name: "set_deal_stage",
    screen: "deals",
    say: "商談を進める（面談した・成約・失注）",
    description: "商談の段階を進める。stage は done（面談した）・won（成約）・lost（失注）。memo に面談のメモ、won のときは amount（円）。台帳に出来事として積まれ、シアニン用の画面の時系列に出る。",
    inputSchema: {
      type: "object",
      properties: {
        person_id: { type: "string" },
        stage: { type: "string", enum: ["done", "won", "lost"] },
        memo: { type: "string" },
        amount: { type: "integer", minimum: 0 },
      },
      required: ["person_id", "stage"],
    },
  },
  {
    name: "list_seminars",
    screen: "deals",
    say: "セミナーと申込者の数を見る",
    description: "セミナーの回の一覧（新しい順）。題名・日時（label は日本時間）・長さ・定員・申込者の数・Zoom の URL・申込のフォーム form_slug・サンクスページ・申込者に付く自動のラベル label_name。include_archived でしまった回も。0 件は count: 0。",
    inputSchema: { type: "object", properties: { include_archived: { type: "boolean" } } },
  },
  {
    name: "list_booking_types",
    screen: "deals",
    say: "個別相談の予約の種類を見る",
    description: "個別相談の予約の種類の一覧（名前・住所の名前 slug・長さ・受け付ける曜日 weekdays（0＝日〜6＝土）と時間帯 times・何日先まで・何時間前まで・Zoom・前日の知らせを何分前に送るか remind_minutes・これからの予約の数 upcoming・ページに埋め込む印 embed）。0 件は count: 0。",
    inputSchema: { type: "object", properties: { include_archived: { type: "boolean" } } },
  },
  {
    name: "get_booking_type",
    screen: "deals",
    say: "個別相談の予約と知らせの文を見る",
    description: "予約の種類 1 つ（type_id）の中身・受付と前日の知らせの文・予約の一覧（名前・メール・日時・相談したいこと）・本文で使える差し込みを返す。",
    inputSchema: { type: "object", properties: { type_id: { type: "string" } }, required: ["type_id"] },
  },
  {
    name: "get_booking_slots",
    screen: "deals",
    say: "個別相談の空き時間を見る",
    description: "予約の種類（type_id か slug）の、いま予約できる空き時間（日本時間の label つき・最大 200）。ほかの予約と、Naoki の Google カレンダーの予定（終日は除く）と重なる時間は出ない。calendar は ok／unset／error／off（避けない設定）。",
    inputSchema: { type: "object", properties: { type_id: { type: "string" }, slug: { type: "string" } } },
  },
  {
    name: "set_booking_type",
    screen: "deals",
    say: "個別相談の予約の種類を作る・直す",
    description: "予約の種類を作る・直す。承認が要る道具。作るときは title と slug が要る。ほかに minutes（長さ・既定 30）・weekdays（0＝日〜6＝土の配列・既定 月〜金）・times（例 10:00-12:00,20:00-22:00・日本時間）・days_ahead（何日先まで・既定 14）・min_notice_hours（何時間前まで・既定 12）・zoom_url・thanks_page_slug（予約のあとに移るページ）・avoid_calendar（Google カレンダーの予定を避けるか・既定 true）・remind_minutes（前日の知らせを何分前に・既定 1440・空で送らない）・confirm_subject・confirm_body・remind_subject・remind_body（{{name}}・{{title}}・{{date}}・{{minutes}}・{{zoom}}・{{topic}}）・active・archived・campaign_id（作るときのシナリオ）。2026-11-05 から：audience（public＝ページに置く・既定／member＝マイページでログインした会員が予約）・entitlements（member のとき予約できる権利のキーの配列。例 shiarabo_basic）・questions（予約のときに聞く質問の配列 [{key,label,kind:text|textarea,required,hint}]・12 問まで。答えは本文で {{answers}}）・after_actions（予約のあとに書く先。shr_next_mtg＝しあらぼ管理のその生徒の次の面談・ic_person＝コンサルマネージャーの一覧に足す（状態 ZOOM予定・同じメールがいれば足さない）。新しく作る一般公開のメニューは省くと ic_person が入る）・description（説明・予約画面の左に出る）・color（#rrggbb）・allowed_members（個別に許可するユーザーの顧客番号の配列）。2026-11-05 便②から：week_hours（曜日ごとの受付時間 {1:[[600,720]]}・分・日本時間。weekdays と times より優先）・date_overrides（特定日 {2026-11-20:[]＝休業日／[[600,660]]＝その日だけ}）・durations（予約する人が選べる所要時間の配列・先頭が既定）・slot_step（開始時刻の間隔・分）・buffer_before／buffer_after（前後のバッファ・分）・max_per_day（1 日の上限件数）・max_total（先着の数＝このメニューで受ける予約の合計・取り消しは数えない・届いたら空きを出さない・空で上限なし）・max_per_person（1 人あたりの予約上限・既定 1）・cancel_hours（予約者が自分で変更・キャンセルできるのは開始の何時間前まで）。2026-11-06 便④から：staff_id（担当者。空き時間はその人のカレンダーの予定とその人の予約を避け、予約はその人の Google カレンダーに入る。担当者とカレンダーのつなぎは管理画面「セミナーと予約 → 担当者」）・gcal_write（予約を担当者の Google カレンダーに入れるか・既定 true）・gcal_invite（予約した人を予定のゲストにして招待を送るか・既定 true）・reminders（通知の並び [{key, when: booked|before|after|canceled, minutes（before／after の分）, template_id, on}]。入っていると confirm_*・remind_* より優先。テンプレートは管理画面の「リマインド」で作る）。id を渡すと直す。ページに埋め込む印は <div data-lab-part=\"booking:slug\"></div>（public のときだけ）。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, slug: { type: "string" }, minutes: { type: "integer" }, weekdays: { type: "array", items: { type: "integer" } }, times: { type: "string" }, days_ahead: { type: "integer" }, min_notice_hours: { type: "integer" }, zoom_url: { type: "string" }, thanks_page_slug: { type: "string" }, avoid_calendar: { type: "boolean" }, remind_minutes: { type: ["integer", "null"] }, confirm_subject: { type: "string" }, confirm_body: { type: "string" }, remind_subject: { type: "string" }, remind_body: { type: "string" }, active: { type: "boolean" }, archived: { type: "boolean" }, campaign_id: { type: "string" }, audience: { type: "string", enum: ["public", "member"] }, entitlements: { type: "array", items: { type: "string" } }, description: { type: "string" }, color: { type: "string" }, allowed_members: { type: "array", items: { type: "string" } }, questions: { type: "array", items: { type: "object" } }, after_actions: { type: "array", items: { type: "string" } }, week_hours: { type: "object" }, date_overrides: { type: "object" }, durations: { type: "array", items: { type: "integer" } }, slot_step: { type: ["integer", "null"] }, buffer_before: { type: "integer" }, buffer_after: { type: "integer" }, max_per_day: { type: ["integer", "null"] }, max_total: { type: ["integer", "null"] }, max_per_person: { type: "integer" }, cancel_hours: { type: ["integer", "null"] }, reminders: { type: ["array", "null"], items: { type: "object" } }, gcal_write: { type: "boolean" }, gcal_invite: { type: "boolean" }, staff_id: { type: ["string", "null"] } } },
  },
  {
    name: "get_seminar",
    screen: "deals",
    say: "セミナーの回の知らせと申込者を見る",
    description: "セミナーの回 1 つ（seminar_id）の中身・知らせの一覧（key・いつ送るか when・送る時刻 send_at・件名・本文・送った数 sent）・申込者（名前・メール・申込の時刻）・本文で使える差し込み（{{name}} など）を返す。",
    inputSchema: { type: "object", properties: { seminar_id: { type: "string" } }, required: ["seminar_id"] },
  },
  {
    name: "set_seminar",
    screen: "deals",
    say: "セミナーの回を作る・直す",
    description: "セミナーの回を作る・直す。承認が要る道具。作るときは title と starts_at（例 2026-11-01 21:00・日本時間）が要る。ほかに minutes（長さ・分）・capacity（定員・空で無制限）・zoom_url・archive_url・form_slug（申込のフォームの住所の名前。そのフォームに答えた人がこの回の申込者になる）・thanks_page_slug（答えたあとに移るページ。公開中のときだけ移る）・campaign_id（作るときに入れるシナリオ）・archived（しまう）。id を渡すと直す。作ると知らせ 3 本（申込の直後・前日・1 時間前）が入る。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, starts_at: { type: "string" }, minutes: { type: "integer" }, capacity: { type: ["integer", "null"] }, zoom_url: { type: "string" }, archive_url: { type: "string" }, form_slug: { type: "string" }, thanks_page_slug: { type: "string" }, campaign_id: { type: "string" }, archived: { type: "boolean" } } },
  },
  {
    name: "set_seminar_notice",
    screen: "deals",
    say: "セミナーの知らせを足す・直す",
    description: "セミナーの回の知らせを 1 本足す・直す。承認が要る道具。key（英小文字・数字・ハイフン。例 three-days-before）で見分け、同じ key なら直す。offset_minutes は開催の何分前か（1440＝前日・60＝1 時間前・-120＝開催の 2 時間あと・空なら申込の直後）。subject・body（{{name}}・{{title}}・{{date}}・{{minutes}}・{{zoom}}・{{archive}} が置き換わる）・active・sort。送るのは定時の処理（毎時 7 分）で、送る時刻より前に申し込んだ人だけ。",
    inputSchema: { type: "object", properties: { seminar_id: { type: "string" }, key: { type: "string" }, offset_minutes: { type: ["integer", "null"] }, subject: { type: "string" }, body: { type: "string" }, active: { type: "boolean" }, sort: { type: "integer" } }, required: ["seminar_id", "key"] },
  },
  {
    name: "send_seminar_notice",
    screen: "deals",
    say: "セミナーの知らせをいま送る",
    description: "セミナーの回の知らせ 1 本（key）を、まだ受け取っていない申込者へいま送る（時刻は見ない）。承認が要る道具。試しと、送る時刻を過ぎてから足した知らせに使う。送った・送らなかった・失敗・受け取り済みの数を返す。",
    inputSchema: { type: "object", properties: { seminar_id: { type: "string" }, key: { type: "string" } }, required: ["seminar_id", "key"] },
  },
  {
    name: "set_note_member",
    screen: "people",
    say: "note のメンバーの印を付ける・外す",
    description: "note のメンバーかどうかの印を付ける・外す（シアニン用の画面のチェックと同じ）。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, value: { type: "boolean" } }, required: ["person_id", "value"] },
  },
  {
    name: "send_seminar_reminder",
    screen: "deals",
    say: "セミナーの前日の知らせを送る",
    description: "セミナーの前日の知らせを、まだ受け取っていない申込者に 1 人 1 回だけ送る（決まった型のリマインド）。seminar_id を指定する。",
    inputSchema: { type: "object", properties: { seminar_id: { type: "string" } }, required: ["seminar_id"] },
  },
  {
    name: "send_seminar_archive",
    screen: "deals",
    say: "セミナーのアーカイブを配る",
    description: "終わったセミナーのアーカイブを、まだ受け取っていない申込者に送る。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { seminar_id: { type: "string" } }, required: ["seminar_id"] },
  },
  {
    name: "list_approvals",
    screen: "ai",
    say: "承認待ちを見る",
    description: "承認待ちの一覧。status は pending（既定）・approved・rejected・expired・failed・all。承認の期限は頼んでから 24 時間。",
    inputSchema: { type: "object", properties: { status: { type: "string" }, limit: { type: "integer" } } },
  },
  {
    name: "get_approval",
    screen: "ai",
    say: "承認 1 件の結果を見る",
    description: "承認待ち 1 件の状態と、承認されて実行されたときの結果を返す。",
    inputSchema: { type: "object", properties: { approval_id: { type: "string" } }, required: ["approval_id"] },
  },
  {
    name: "list_permissions",
    screen: "ai",
    say: "AI に任せる範囲（自動・承認・禁止）を見る",
    description: "道具ごとの権限（auto＝自動・approve＝承認が要る・deny＝禁止）を返す。表に無い道具は禁止。権限を変えられるのは Naoki だけ（シアニン用の画面）で、AI からは変えられない。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_products",
    screen: "products",
    say: "商品の一覧を見る",
    description: "商品の台帳を返す（名前・種類 one_time／subscription／installment・金額・周期・権利の日数・重ねて買えるか・販売数の上限・紹介用の価格の元・売っているか active・サイトに出すか public・売れた数 sold）。UTAGE の商品の価格の行から写したもの。",
    inputSchema: { type: "object", properties: { include_inactive: { type: "boolean", description: "売っていないものも含める（省略時 true）" } } },
  },
  {
    name: "set_product",
    screen: "products",
    say: "商品の値段や、売る・売らないを変える",
    description: "商品を 1 つ変える、または足す。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。変えられる欄：name・amount（円）・period（monthly／annually・定期だけ）・grant_days（単発の権利の日数）・grants（権利の印の配列）・deny_multiple・sales_limit・list_price_of・description・active（売る）・public（サイトに出す）・sort・note・affiliate_rate（紹介の報酬の率 %・0〜100 の整数・null で払わない）・thanks_page_slug（決済のあとに移るページの住所の名前・公開中のときだけ移る・null で移さない）・installments（回数を決めた分割の回数 2〜60。kind=installment だけ。amount は 1 回あたり・毎月）・card_installments（単発の商品で、カード会社の分割払いをお客さんが選べるようにする）・failed_mail_subject／failed_mail_body（定期と分割で課金が失敗したときのメール。{{name}}・{{product}}・{{amount}}。空なら最初の文）。新しく足すときは id・kind・name・amount が要る（installment は installments も）。",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "商品の id（英小文字・数字・ハイフン）" },
        kind: { type: "string", enum: ["one_time", "subscription", "installment"], description: "新しく足すときだけ。installment は回数を決めた分割（毎月 amount 円 × installments 回）" },
        name: { type: "string" }, amount: { type: "integer" }, period: { type: "string", enum: ["monthly", "annually"] },
        grant_days: { type: ["integer", "null"] }, grants: { type: "array", items: { type: "string" } },
        deny_multiple: { type: "boolean" }, sales_limit: { type: ["integer", "null"] }, list_price_of: { type: ["string", "null"] },
        description: { type: "string" }, active: { type: "boolean" }, public: { type: "boolean" }, sort: { type: "integer" }, note: { type: "string" },
        affiliate_rate: { type: ["integer", "null"], description: "紹介の報酬の率（%）。null で払わない" },
        thanks_page_slug: { type: ["string", "null"], description: "決済のあとに移るページ（get_page の slug）。null で移さない" },
        installments: { type: ["integer", "null"], description: "回数を決めた分割の回数（2〜60）" },
        card_installments: { type: "boolean", description: "カード会社の分割払いを選べるようにする（単発だけ）" },
        failed_mail_subject: { type: ["string", "null"] }, failed_mail_body: { type: ["string", "null"] },
      },
      required: ["id"],
    },
  },
  {
    name: "list_subscriptions",
    screen: "products",
    say: "継続課金と分割の支払いの一覧を見る",
    description: "定期課金と回数を決めた分割を、契約（UnivaPay の定期課金の番号）ごとに返す。誰の（名前・メール）・商品・状態 status（active 続いている／failed 失敗／canceled 解約／ending 本人が止めて期限 keep_until まで使える／suspended 止まった／completed 回数どおり済み）・次の課金の時刻 paid_until・入金の回数 payments（分割は installments 回のうち）・失敗の回数・最後の動き・試しか mode。status で絞れる。件数は counts。",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["active", "failed", "canceled", "ending", "suspended", "completed"] } } },
  },
  {
    name: "cancel_subscription",
    screen: "products",
    say: "継続課金を解約する",
    description: "定期課金か回数を決めた分割を 1 つ解約する。承認が要る道具。UnivaPay の課金を永久に止め（戻せない）、出来事 subscription_canceled を積み、会員の権利を合わせ直す。subscription_id は list_subscriptions の番号。reason に理由を一言。",
    inputSchema: { type: "object", properties: { subscription_id: { type: "string" }, reason: { type: "string" } }, required: ["subscription_id"] },
  },
  {
    name: "takeover_subscriptions",
    screen: "products",
    say: "今の定期を B に引き継ぐ",
    description: "shr-webhook が受けてきた本番の定期を、B の定期として引き継ぐ（決済受け口 便 1）。承認が要る道具。items は [{ subscription_id（UnivaPay の定期の番号）, customer_id（find_person の id）, product_id（list_products の定期の商品）, sales_contract_id（売上管理の契約の番号。結ばないなら空） }]（10 件まで）。決済の記録（shr_billing_logs）にその定期の入金があり、その人のもので、金額が商品と同じときだけ積む（UnivaPay には聞き直さない）。始まりの時刻は記録の最後の入金の時刻。積んだら権利を合わせ直し、結んだ契約の最後の入金の月を売上管理で入金済みにする。そのあとの入金の知らせでも、課金の日の月を入金済みにする。もう引き継いだ定期は already で返す。",
    inputSchema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { subscription_id: { type: "string" }, customer_id: { type: "string" }, product_id: { type: "string" }, sales_contract_id: { type: "string" } }, required: ["subscription_id", "customer_id", "product_id"] } } }, required: ["items"] },
  },
  {
    name: "preview_audience",
    screen: "deliver",
    say: "一斉配信の宛先の人数を数える",
    description: "一斉配信の宛先を、条件で絞って数える（送らない）。filter の欄：source（流入元の配列 x／note／youtube／direct／other）・purchased（買った商品の id の配列）・not_purchased（買っていない商品の id の配列）・member（会員か true／false）・note_member（true／false）・registered_after／registered_before（日時）・emails（メールの配列。試しに送るとき）・labels（このラベルを全部持つ人。get_labels の名前）・not_labels（このラベルをどれも持たない人）・fields（人の項目の値で絞る [{ key, op, value }]。op は eq 等しい／contains 含む／gte 以上／lte 以下／empty 空／not_empty 空でない）・opened（このメールを全部開いた人。「broadcast:一斉配信の番号」か「step:ステップの番号」の配列）・not_opened（どれも開いていない人。同じ形）。開いたかは目安（iPhone のメールは受け取っただけで開いたことになる場合がある）。配信を止めている人の数も返す。ラベル「除外」の人は条件に書かなくても必ず外れ、その人数を excluded で返す（便 17）。コネクタのセレクタも同じ形。",
    inputSchema: { type: "object", properties: { filter: { type: "object" } } },
  },
  {
    name: "draft_broadcast",
    screen: "deliver",
    say: "一斉配信の下書きを作る・直す",
    description: "一斉配信の下書きを作る、または直す（送らない）。subject・body・filter（preview_audience と同じ形）。本文の {{name}} は名前に置き換わり、https のリンクは押したかを数える住所に置き換わる。[[ボタンの文字|https://…]] と書くと見た目の付いたボタンになる（文字だけのメールでは「ボタンの文字：住所」）。メールには開いたかを数える画像が付く。id を渡すと下書きのままのものを直す。宛先の人数も返す。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, subject: { type: "string" }, body: { type: "string" }, filter: { type: "object" } }, required: ["subject", "body"] },
  },
  {
    name: "queue_broadcast",
    screen: "deliver",
    say: "一斉配信を送る",
    description: "下書きの一斉配信を送る列に入れる。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。送るのは毎時の定時の処理で、送信元を温めるための 1 日の上限の中から少しずつ送る。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "cancel_broadcast",
    screen: "deliver",
    say: "一斉配信を止める",
    description: "一斉配信を止める（下書き・列の中・送っている途中のどれでも）。もう送った分は戻らない。",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "list_broadcasts",
    screen: "deliver",
    say: "一斉配信の一覧と結果を見る",
    description: "一斉配信の一覧と結果（状態・宛先の人数・送った・送らなかった・失敗・リンクを押した回数と人数・開いた人の数 opened_people（目安））。open_to_all が false の間は、テスト宛て以外へは送らない。",
    inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 100 } } },
  },
  {
    name: "list_steps",
    screen: "blueprint",
    say: "コネクタ（〜したら → 誰に → 〜する。ステップ配信も入る）の一覧を見る",
    description: "コネクタ（トリガー → セレクタ → アクション）の一覧。便 5 のステップ配信もここに入る。欄：trigger（きっかけ）・trigger_args・product_id・delay_hours（何時間後）・selector（誰に。preview_audience の filter と同じ形・空なら全員）・action（send_email／notify_admin／add_label／move_to／set_field）・action_args・subject・body・active。結果の数（sent・clicks・opened_people（開いた人・目安）・notified・labeled・moved・fields_set・skipped）と、選べるきっかけ triggers・アクション actions も返す。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "set_step",
    screen: "blueprint",
    say: "コネクタを足す・直す・動かす・止める",
    description: "コネクタを足す・直す・動かす・止める。承認が要る道具。欄：id（直すとき）・name・trigger（registered 登録した／purchase 買った／clicked メールのリンクを押した／lesson_viewed 教材を見た／correction_submitted 添削を出した／login ログインした／label_added ラベルが付いた／form_submitted フォームに答えた／page_viewed ページを見た／page_clicked ページのボタンを押した／moved ほかの自動の動きから移された／line_linked LINE と結ばれた）・trigger_args（label：label_added のときのラベル・url：clicked のときのリンク・form：form_submitted のときのフォームの slug・account：line_linked のときの LINE のアカウント）・product_id（purchase のとき。省くとどの購入でも）・delay_hours（何時間後）・selector（誰に。preview_audience の filter と同じ形）・action（send_email メールを送る／notify_admin Naoki に知らせる／add_label ラベルを付ける／move_to 別の自動の動きへ移す／set_field 人の項目に値を書く／send_line LINE を送る）・action_args（label：add_label のとき・step_id：move_to のとき。移す先はきっかけが moved の自動の動きだけ・field と value：set_field のとき。field は list_fields の key・account：send_line のときの LINE のアカウント）・subject・body（send_line は本文だけ・2000 字まで。台帳と LINE が結ばれていない人とブロックした人には送らず connector_skipped。LINE の今月の残りが 20 通以下になると送らずに待たせ、Naoki に 1 日 1 回知らせる）（{{name}}・{{email}}・{{product}}・{{label}}・{{url}} が置き換わる。[[ボタンの文字|https://…]] でボタン）・active。移す・移されるの連なりは 5 段まで。動かした時刻より後のきっかけだけが対象。セレクタに当たらない人は connector_skipped として残る。",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" }, name: { type: "string" },
        trigger: { type: "string", enum: ["registered", "purchase", "clicked", "lesson_viewed", "correction_submitted", "login", "label_added", "form_submitted", "page_viewed", "page_clicked", "moved", "line_linked"] },
        trigger_args: { type: "object" }, product_id: { type: ["string", "null"] }, delay_hours: { type: "integer" },
        selector: { type: "object" }, action: { type: "string", enum: ["send_email", "notify_admin", "add_label", "move_to", "set_field", "send_line"] }, action_args: { type: "object" },
        subject: { type: "string" }, body: { type: "string" }, active: { type: "boolean" }, sort: { type: "integer" },
      },
    },
  },
  {
    name: "get_today",
    screen: "home",
    say: "今日の予定・やること・タスクを見る",
    description: "シアニン用のホーム「今日の 1 枚」。今日（日本時間）の Google カレンダーの予定（既定のカレンダーと UTAGE のカレンダーをまとめたもの。calendar.sources に読み元ごとの状態。calendar.state が unset ならどちらも未設定）・タスクマスターの今日の分（tasks：期限が今日の due と過ぎている overdue）・やること（承認待ち・未返信の添削・今日の個別相談・今日の知らせ）・段階ごとの人数を返す。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_stage_board",
    screen: "home",
    say: "段階のボードを見る",
    description: "段階のボード。人をお客さんの段階（集客・リストイン・アプローチ・個別相談・オファー・受講・紹介）に振り分けて、段階ごとの人数と人（新しく動いた順に 50 人まで）を返す。段階は上から 受講（会員か教材を見た）→ オファー（買った）→ 個別相談 → アプローチ → リストイン の順に当てる。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "set_calendar_url",
    screen: "settings",
    say: "Google カレンダーをつなぐ・外す",
    description: "ホームに出す Google カレンダーの「iCal 形式の非公開 URL」を入れる・外す。承認が要る道具。which は main（既定のカレンダー・省略時）か utage（UTAGE のカレンダー）。url は https://calendar.google.com/calendar/ical/ で始まり .ics で終わる。空にすると外す。URL そのものは記録にも返事にも出さない。",
    inputSchema: { type: "object", properties: { url: { type: "string" }, which: { type: "string", enum: ["main", "utage"] } }, required: ["url"] },
  },
  {
    name: "get_labels",
    screen: "people",
    say: "ラベルを見る",
    description: "ラベル。person_id を渡すとその人のラベル（auto が true は出来事から自動で付いたもの・false は手かコネクタで付けたもの）、省くと全員のラベルの名前と人数。自動のラベル：流入元:X など・会員／会員でない・購入者・買った:商品の外の名前（生徒に見える名前）・リンクを押した・教材を見た・添削を出した・セミナーに申し込んだ・個別相談を予約した・企画:企画名・最後に動いた:7日以内／30日以内／30日より前。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" } } },
  },
  {
    name: "add_label",
    screen: "people",
    say: "ラベルを手で付ける",
    description: "ラベルを手で付ける。承認が要る道具。person_id で 1 人、または person_ids（番号の並び）か emails（メールの並び）で何人でも 1 回で（500 人まで。台帳に無いメールは not_found_emails で返す）。ラベルは空白・カンマ・山かっこ・引用符を含まない 1〜40 文字。もう付いていれば何もしない。付けると「ラベルが付いた」のコネクタのきっかけになる。ラベル「除外」を付けた人は、条件を書かなくても一斉配信・ステップのメール・LINE の送信から必ず外れる（ログイン・購入・予約・申し込んだセミナーの知らせは届く）。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, person_ids: { type: "array", items: { type: "string" } }, emails: { type: "array", items: { type: "string" } }, label: { type: "string" } }, required: ["label"] },
  },
  {
    name: "remove_label",
    screen: "people",
    say: "手で付けたラベルを外す",
    description: "手かコネクタで付けたラベルを外す。承認が要る道具。person_id で 1 人、または person_ids か emails の並びで何人でも 1 回で（500 人まで）。自動で付いたラベルは外せない（出来事から毎回計算するため）。「除外」を外すと、その人はまた配信の宛先に入る。",
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, person_ids: { type: "array", items: { type: "string" } }, emails: { type: "array", items: { type: "string" } }, label: { type: "string" } }, required: ["label"] },
  },
  {
    name: "get_blueprint",
    screen: "blueprint",
    say: "設計図（部品と線）を見る",
    description: "設計図を返す。部品（page・step・broadcast・seminar・booking・product・course・room・community）を集める・育てる・売る・届ける・紹介のレーンに並べ、実際の設定から引いたつながり（線）と、部品ごとの先週 7 日の数を返す。部品ごとに外の名前（name・生徒に見える）・中の名前（inner_name・シナリオ名｜種類｜役目）・入り先のシナリオ（campaigns に全部・campaign_id は代表の 1 つ）・線でつながる別のシナリオ（used_by）・どこともつながっていないか（isolated）が付く。campaign_id：all（しまったシナリオを除く全部）／unassigned（シナリオに入っていない部品）／シナリオの番号（そのシナリオの部品と、線でつながる外の部品 outside）。",
    inputSchema: { type: "object", properties: { campaign_id: { type: "string" } } },
  },
  {
    name: "list_blocks",
    screen: "blueprint",
    say: "ブロックの中身と入口・出口を見る",
    description: "ブロックの一覧。シナリオの中の部品のひとまとまり（ブロック名で束ねたもの）ごとに、部品・入口の線・出口の線（それぞれ先週の人数つき）を返す。入口か出口が 4 本を超えるものは too_many。campaign_id で 1 シナリオに絞れる（省くと全部）。",
    inputSchema: { type: "object", properties: { campaign_id: { type: "string" } } },
  },
  {
    name: "list_templates",
    screen: "ai_only",
    say: "テンプレの一覧を見る",
    description: "テンプレの一覧。kind（block＝ブロック 1 つ／campaign＝シナリオまるごと）・版 version・中のブロックとコネクタの数・元のシナリオに開催日があったか has_date。kind で絞れる。",
    inputSchema: { type: "object", properties: { kind: { type: "string", enum: ["block", "campaign"] }, include_archived: { type: "boolean" } } },
  },
  {
    name: "save_template",
    screen: "blueprint",
    say: "ブロックやシナリオをテンプレとして保存する",
    description: "シナリオのブロック 1 つ（kind block・block_name が要る）か、シナリオまるごと（kind campaign）をテンプレとして保存する。中身はコネクタの設定の写し。同じ名前で保存し直すと版が 1 つ上がる。保存しても何も動かない。テンプレを直しても、前に作った部品は変わらない。",
    inputSchema: { type: "object", properties: { name: { type: "string" }, kind: { type: "string", enum: ["block", "campaign"] }, campaign_id: { type: "string" }, block_name: { type: "string" }, note: { type: "string" } }, required: ["name", "kind", "campaign_id"] },
  },
  {
    name: "use_template",
    screen: "ai_only",
    say: "テンプレから下書きを作る",
    description: "テンプレから下書きを作る（動かない）。入れる先は campaign_id（いまあるシナリオ）か campaign_title（新しく作る・年月は頭に自動）と starts_on。シナリオまるごとのテンプレで元に開催日があったときは、新しく作るなら starts_on が要る。ブロックのテンプレは block_name で名前を変えて入れられる。作った部品に、どのテンプレのどの版から作ったかが残る。動かすのは publish_block（承認）。",
    inputSchema: { type: "object", properties: { template_id: { type: "string" }, campaign_id: { type: "string" }, campaign_title: { type: "string" }, starts_on: { type: "string" }, block_name: { type: "string" } }, required: ["template_id"] },
  },
  {
    name: "copy_campaign",
    screen: "blueprint",
    say: "シナリオを下書きで複製する",
    description: "シナリオを下書きで複製する。新しいシナリオ名 title と開催日 starts_on だけを入れる（元に開催日があれば starts_on が要る）。そのシナリオのもの（コネクタと一斉配信）はブロックと役目ごと写り、すべて動かない下書きになる。商品・ページ・フォーム・セミナー・予約などは写さず、同じものを新しいシナリオにも入れる（shared に数）。常設は複製できない。動かすのは publish_block（承認）。",
    inputSchema: { type: "object", properties: { campaign_id: { type: "string" }, title: { type: "string" }, starts_on: { type: "string" } }, required: ["campaign_id", "title"] },
  },
  {
    name: "publish_block",
    screen: "blueprint",
    say: "ブロックの下書きをまとめて動かす",
    description: "ブロックの中の下書きを、1 回の承認でまとめて動かす。承認が要る道具：呼ぶと、動かす下書きの番号と部品の一覧（種類・名前・宛先の人数）を中身に書き込んで承認待ちになり approval_url が返る。承認されたら、頼んだ時点の下書きだけが動く（あとから足したものは動かない）。複製やテンプレから作ったシナリオで、元に開催日があるのに開催日が空なら need_starts_on で止まる。",
    inputSchema: { type: "object", properties: { campaign_id: { type: "string" }, block_name: { type: "string" } }, required: ["campaign_id", "block_name"] },
  },
  {
    name: "draft_flow",
    screen: "ai_only",
    say: "一言で流れの下書きを作る",
    description: "一言の下書き。コネクタ（トリガー → セレクタ → アクション）を 1〜10 本、動かさない下書きのまま 1 回で作り、シナリオに入れる。connectors の 1 本の欄は set_step と同じ（name・trigger・trigger_args・product_id・delay_hours・selector・action・action_args・subject・body）に、シナリオの中の役目 role を足したもの。active は渡しても下書きになる。シナリオは campaign_id（いまあるシナリオ）か campaign_title（新しく作る・年月は頭に自動）と starts_on。返事に、作ったコネクタの番号と、そのシナリオの設計図（部品と線）が付く。動かすのは set_step で active true（承認）。途中で形が合わなければ止め、それまでに作った番号 created と止まった位置 index を返す。【呼び方の決まり（2026-11-09）】1 回に渡すのは 2 本まで（shia2n-mcp の窓口は 20 秒で待つのをやめるため、3 本ほどで途中で「つながらない」と返り、B の側では作り続けて重複ができる）。「つながらない」と返ったら同じ呼び出しを繰り返さず、get_blueprint か list_steps で作られた段を確かめてから、足りない段だけを次の呼び出しで足す。",
    inputSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" }, campaign_title: { type: "string" }, starts_on: { type: "string" },
        connectors: { type: "array", items: { type: "object" } },
      },
      required: ["connectors"],
    },
  },
  {
    name: "list_campaigns",
    screen: "blueprint",
    say: "シナリオの一覧を見る",
    description: "シナリオの一覧（名前・常設か・開催日・しまったか・持ち主の部品の数）と、シナリオに入っていない部品の数。include_archived が真ならしまったシナリオも返す。",
    inputSchema: { type: "object", properties: { include_archived: { type: "boolean" } } },
  },
  {
    name: "create_campaign",
    screen: "blueprint",
    say: "シナリオをつくる",
    description: "シナリオを作る（部品は動かない）。title は 1〜60 文字。名前の頭に年月が自動で付く（starts_on＝開催日 YYYY-MM-DD があればその月、無ければ今月）。しまっていないシナリオと同じ名前は作れない。",
    inputSchema: { type: "object", properties: { title: { type: "string" }, starts_on: { type: "string" } }, required: ["title"] },
  },
  {
    name: "set_part_campaign",
    screen: "blueprint",
    say: "部品のシナリオと役目を変える",
    description: "部品をシナリオに入れる・役目とブロックを変える（部品は動かない）。1 つの部品を何本のシナリオにも入れられる（ほかのシナリオからは外さない）。part_type・part_id は get_blueprint の type と id。role は 60 文字まで（中の名前の最後に入る。空なら外の名前・省くと今のまま）。block_name はそのシナリオの中のブロック。remove が真ならそのシナリオから外す。campaign_id を空にすると全部のシナリオから外す。しまったシナリオには入れられない。返り値の campaigns に今の入り先の全部。",
    inputSchema: { type: "object", properties: { part_type: { type: "string" }, part_id: { type: "string" }, campaign_id: { type: ["string", "null"] }, role: { type: "string" }, block_name: { type: "string" }, remove: { type: "boolean" } }, required: ["part_type", "part_id"] },
  },
  // マーケくん便 4：データのフォルダ（置き場だけ。何も動かない）
  {
    name: "list_folders",
    screen: "blueprint",
    say: "フォルダの一覧を見る",
    description: "データのフォルダの一覧。フォルダは種類ごとの 1 段（page・form・product・seminar・booking・broadcast・step など）。part_type を渡すとその種類のフォルダ（名前と中の数）と、データの番号 → フォルダの番号 items。省くと種類ごと。フォルダは置き場で、1 つのデータは 1 つのフォルダに入る（まとまりはシナリオ＝set_part_campaign）。",
    inputSchema: { type: "object", properties: { part_type: { type: "string" } } },
  },
  {
    name: "save_folder",
    screen: "blueprint",
    say: "フォルダを作る・名前を変える・消す",
    description: "フォルダを作る（part_type と name）・名前を変える（id と name）・消す（id と remove true）。名前は 40 文字まで・同じ種類で同じ名前は作れない。消すと中のデータは「フォルダに入っていない」に戻る（データは消えない）。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, part_type: { type: "string" }, name: { type: "string" }, remove: { type: "boolean" } } },
  },
  {
    name: "set_folder",
    screen: "blueprint",
    say: "データをフォルダに入れる",
    description: "データをフォルダに入れる（ほかのフォルダからは出る）。part_type と part_id（か part_ids の並び・200 件まで）と folder_id。folder_id を空にすると「フォルダに入っていない」に戻す。フォルダと同じ種類のデータだけ入れられる。",
    inputSchema: { type: "object", properties: { part_type: { type: "string" }, part_id: { type: "string" }, part_ids: { type: "array", items: { type: "string" } }, folder_id: { type: ["string", "null"] } }, required: ["part_type"] },
  },
  {
    name: "archive_campaign",
    screen: "blueprint",
    say: "シナリオをしまう・戻す",
    description: "シナリオをしまう（restore が真なら戻す）。承認が要る道具。常設はしまえない。このシナリオだけに入っている配信・ステップが動いていたら、しまわずに running で並べて返す。商品・ページ・フォーム・セミナー・予約などの借りているデータは止めない。しまうと一覧と設計図から消えるが、部品と数字は残る（ほかのシナリオにも入っている部品は、そちらで見える）。",
    inputSchema: { type: "object", properties: { campaign_id: { type: "string" }, restore: { type: "boolean" } }, required: ["campaign_id"] },
  },
  // 便 8d：片付けと元に戻す
  {
    name: "get_tidy_plan",
    screen: "blueprint",
    say: "片付け案を見る",
    description: "片付け案を返す（何も変えない）。シナリオに入っていない部品ごとに、入れる先のシナリオと役目の案（既定は常設・商品はまとまりの名前）と、部品が 1 つも無いシナリオをしまう案（archives）。別のシナリオへ入れたいものは campaign_id を変えて apply_tidy に渡す。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "apply_tidy",
    screen: "blueprint",
    say: "片付け案を当てる",
    description: "片付け案を当てる。承認が要る道具。assignments（part_type・part_id・campaign_id・role の並び・200 件まで）と archives（しまうシナリオの campaign_id の並び）を渡すとそのとおり、どちらも渡さなければ get_tidy_plan の案のまま。部品の振り分けは 1 件ずつ変えた記録に残り、list_changes の番号で undo_change すると戻せる。しまったシナリオは archive_campaign（restore true）で戻す。",
    inputSchema: { type: "object", properties: { assignments: { type: "array", items: { type: "object" } }, archives: { type: "array", items: { type: "string" } } } },
  },
  {
    name: "list_changes",
    screen: "blueprint",
    say: "変えた記録を見る",
    description: "変えた記録（新しい順）。設定（メールの送り方・オプチャの招待リンク）と部品の持ち主の変更を、前と後・誰が・いつ・戻したかで返す。",
    inputSchema: { type: "object", properties: { limit: { type: "integer" } } },
  },
  {
    name: "undo_change",
    screen: "blueprint",
    say: "変えた記録を 1 件元に戻す",
    description: "変えた記録の 1 件を元に戻す。承認が要る道具。前の値を書き戻す。同じ記録は 1 回だけ。同じ設定・部品にあとの変更があるときは newer_change で止まる（あとのほうを先に戻す）。",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
  },
  // 便 11a：人の項目とフォーム
  {
    name: "list_fields",
    screen: "forms",
    say: "人の項目の一覧を見る",
    description: "人の項目（フォームで集めて人の 1 枚に出す欄）の一覧。key・label（名前）・type（text 1 行／textarea 長い文／number 数／date 日付／select 選ぶ）・options（select の選択肢）・sort。include_archived でしまった項目も。",
    inputSchema: { type: "object", properties: { include_archived: { type: "boolean" } } },
  },
  {
    name: "set_field",
    screen: "forms",
    say: "人の項目を足す・直す・しまう",
    description: "人の項目を足す・直す。key は英小文字で始まり英小文字・数字・下線の 2〜31 字（例 x_account）。新しく足すときは label と type が要る（select なら options も）。型はあとから変えられない。archived true でしまう（答えは残る）。",
    inputSchema: { type: "object", properties: { key: { type: "string" }, label: { type: "string" }, type: { type: "string", enum: ["text", "textarea", "number", "date", "select"] }, options: { type: "array", items: { type: "string" } }, sort: { type: "integer" }, archived: { type: "boolean" } }, required: ["key"] },
  },
  {
    name: "list_forms",
    screen: "forms",
    say: "フォームの一覧と回答の数を見る",
    description: "フォームの一覧。題名・slug（公開の住所 /form?f=slug の名前）・並べる項目 items（key・required）・公開中か active・回答の数 answers・最後の回答の時刻・公開の住所 url。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "set_form",
    screen: "forms",
    say: "フォームを作る・直す・公開する",
    description: "フォームを作る・直す。承認が要る道具。新しく作るときは title・slug・items（[{ key, required }]。項目は先に set_field で作る）が要る。intro（上の説明）・thanks（答えたあとの文）・ask_name（名前も聞くか）・active（公開する）。id を渡すと直す。メールアドレスと同意は必ず聞き、答えた人は台帳に入る（いなければ無料登録と同じ扱い）。",
    inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, slug: { type: "string" }, intro: { type: "string" }, thanks: { type: "string" }, items: { type: "array", items: { type: "object" } }, ask_name: { type: "boolean" }, active: { type: "boolean" } } },
  },
  // 便 12a：ページ作成。中身（HTML）は Claude が書き、B は置き場・公開の承認・計測を持つ
  {
    name: "list_page_requests",
    screen: "pages",
    say: "ページの依頼を見る",
    description: "マーケくんの「ページ」で書かれた依頼（新しく作る／直す）を新しい順に返す。open: true でまだ下書きが届いていないものだけ。page_id でそのページの依頼だけ。中身と書き方の決まりは get_page_request で読む。",
    inputSchema: { type: "object", properties: { open: { type: "boolean" }, page_id: { type: "string" } } },
  },
  {
    name: "get_page_request",
    screen: "pages",
    say: "ページの依頼と書き方の決まりを読む",
    description: "依頼 1 件（request_id）の中身（目的・ページの名前・参考・材料・コメント・直すもとの版）と、HTML の書き方の決まり（使える申込の枠＝公開中のフォーム、決済の枠＝売っている商品、ボタンの印、差し込む枠の class、法定の頁の住所）を返す。ページを作る・直す前に必ず読む。",
    inputSchema: { type: "object", properties: { request_id: { type: "integer" } }, required: ["request_id"] },
  },
  {
    name: "save_page_draft",
    screen: "pages",
    say: "ページの下書きを置く",
    description: "ページの HTML を下書きとして置く（新しい版が 1 つ増える。公開はしない）。request_id（依頼番号）を必ず渡す。新しいページは slug（英小文字・数字・ハイフン。公開の住所 lp.shia2n.jp/slug）と title（外の名前）が要る。直すときは page_id。html は <!doctype html> からの 1 枚（400,000 字まで）。note に何を作った・直したかを 1 行。申込の枠は <div data-lab-part=\"form:フォームの住所の名前\"></div>、決済の枠は <div data-lab-part=\"checkout:商品の id\"></div>、ボタンは data-lab-button=\"名前\"。返事の warnings に使えない印が出たら直して置き直す。",
    inputSchema: { type: "object", properties: { request_id: { type: "integer" }, page_id: { type: "string" }, slug: { type: "string" }, title: { type: "string" }, purpose: { type: "string", enum: ["signup", "seminar", "sale", "news"] }, html: { type: "string" }, note: { type: "string" } }, required: ["html"] },
  },
  {
    name: "list_pages",
    screen: "pages",
    say: "ページの一覧を見る",
    description: "ページの一覧（外の名前・公開の住所・状態 draft／published／stopped・最新の版と公開中の版・先週見た人・先週ボタンが押された数・まだ下書きが届いていない依頼の数）。0 件は count: 0。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_page",
    screen: "pages",
    say: "ページの中身と数を見る",
    description: "ページ 1 枚（page_id か slug）の版の一覧・依頼の一覧・先週の数（見た人・ボタンごとの押した数・そのページからフォームに答えた人・経路ごとの見た人）と、version の HTML（省けば最新の版。include_html: false で HTML を省く）。",
    inputSchema: { type: "object", properties: { page_id: { type: "string" }, slug: { type: "string" }, version: { type: "integer" }, include_html: { type: "boolean" } } },
  },
  {
    name: "publish_page",
    screen: "pages",
    say: "ページを公開する・止める",
    description: "ページを公開する（version を省くと最新の版）。stop: true で公開を止める。承認が要る道具。公開の住所は lp.shia2n.jp/slug。",
    inputSchema: { type: "object", properties: { page_id: { type: "string" }, version: { type: "integer" }, stop: { type: "boolean" } }, required: ["page_id"] },
  },
  {
    name: "create_page_request",
    screen: "pages",
    say: "ページの依頼を書く（新しく作る・直す）",
    description: "マーケくんの「ページ」の依頼を AI から書く（便 T2・画面の「新しく作る」「直す」と同じ）。新しく作るときは purpose（signup／seminar／sale／news／thanks）と title（80 字まで）、直すときは page_id と comment。reference・materials・comment は 2000 字まで。campaign_id でシナリオに入れる。返事の request.id を save_page_draft の request_id に渡す。何も公開しない。",
    inputSchema: { type: "object", properties: { purpose: { type: "string", enum: ["signup", "seminar", "sale", "news", "thanks"] }, title: { type: "string" }, page_id: { type: "string" }, comment: { type: "string" }, reference: { type: "string" }, materials: { type: "string" }, campaign_id: { type: "string" } } },
  },
  {
    name: "set_page_close",
    screen: "pages",
    say: "ページの公開の期限を決める・外す",
    description: "ページの公開の期限を決める・外す（便 T2・期間限定の公開）。closes_at は日本時間の「2026-11-12 23:59」か時差つきの ISO。空で期限を外す。期限を過ぎると、closed_to（ほかのページの住所の名前・公開中のもの）か、決まった「公開は終了しました」の画面を出す。ページの中の data-lab-countdown の所に残りの時間が入る。承認が要る道具：呼ぶと承認待ちになり approval_url が返る。",
    inputSchema: { type: "object", properties: { page_id: { type: "string" }, closes_at: { type: "string" }, closed_to: { type: "string" } }, required: ["page_id"] },
  },
  {
    name: "list_routes",
    screen: "pages",
    say: "経路ごとの人数を見る",
    description: "経路（ページの住所の ?r=名前）ごとに、days 日（既定 30）の見た人・その経路で初めて登録した人・そのうち買った人を返す。経路はその人が初めて登録したときのもので固定。",
    inputSchema: { type: "object", properties: { days: { type: "integer" } } },
  },
  {
    name: "list_answers",
    screen: "forms",
    say: "フォームの回答を見る",
    description: "フォームの回答を新しい順に返す。form_id でフォームごと、person_id で 1 人の回答の履歴。答えは項目の名前つき。0 件は count: 0。",
    inputSchema: { type: "object", properties: { form_id: { type: "string" }, person_id: { type: "string" }, limit: { type: "integer" } } },
  },
  // ---- 2026-11-06 画面だけだった機能を AI からも（Naoki OK）。どの画面の機能をどの道具が受け持つかは src/coverage.js ----
  { name: "list_booking_templates", screen: "deals", say: "予約のメールのテンプレートを見る", description: "予約のリマインドで使うメールのテンプレートの一覧（名前・件名・本文・使っている予約メニュー）と、使える差し込み項目（{{name}} など）。", inputSchema: { type: "object", properties: {} } },
  { name: "save_booking_template", screen: "deals", say: "予約のメールのテンプレートを作る・直す・削除する", description: "予約のメールのテンプレートを作る・直す。承認が要る道具。作るときは name・subject・body が要る。id を渡すと直す。archived true で削除（使っている予約メニューがあると削除できない）、false で戻す。本文の差し込みは list_booking_templates の placeholders。", inputSchema: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, subject: { type: "string" }, body: { type: "string" }, archived: { type: "boolean" } } } },
  { name: "test_booking_template", screen: "deals", say: "予約のメールを試しに送る", description: "件名と本文を見本の予約（11 月の平日 20:00 など）で差し込んで、管理者（呼んだ AI のつながりの持ち主ではなく、シアニン用の画面に入れるメールの 1 人目）に【テスト】で送る。type_id を渡すとその予約メニューの名前・Zoom で差し込む。", inputSchema: { type: "object", properties: { subject: { type: "string" }, body: { type: "string" }, type_id: { type: "string" } }, required: ["subject", "body"] } },
  { name: "list_staff", screen: "deals", say: "担当者を見る", description: "予約の担当者の一覧（名前・メール・Google カレンダーとつながっているか・担当している予約メニュー）。カレンダーの URL と合言葉は返さない。", inputSchema: { type: "object", properties: {} } },
  { name: "save_staff", screen: "deals", say: "担当者を足す・直す・削除する", description: "予約の担当者を足す・直す。承認が要る道具。足すときは name が要る。email は担当者宛ての通知の届け先。id を渡すと直す。archived true で削除（担当している予約メニューがあると削除できない）。Google カレンダーをつなぐのは担当者本人の手（管理画面「セミナーと予約 → 担当者」）。", inputSchema: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, email: { type: "string" }, archived: { type: "boolean" } } } },
  { name: "check_staff_calendar", screen: "deals", say: "担当者のカレンダーのつながりを確かめる", description: "担当者の Google カレンダーにいまつながるかを確かめる（カレンダーの名前を返す）。", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "get_mypage", screen: "site", say: "マイページの作りを見る", description: "会員のマイページの今の作り（テンプレと部品の形 config、HTML の版の一覧と選んだ版の HTML、公開中の版）。version で版を選ぶ。", inputSchema: { type: "object", properties: { version: { type: "integer" } } } },
  { name: "save_mypage_draft", screen: "site", say: "マイページの下書きを保存する", description: "マイページの HTML を新しい版として保存する（公開はしない・生徒には見えない）。html が要る。note は版のメモ。", inputSchema: { type: "object", properties: { html: { type: "string" }, note: { type: "string" } }, required: ["html"] } },
  { name: "publish_mypage", screen: "site", say: "マイページを公開する", description: "マイページを公開する。承認が要る道具（生徒の画面が変わる）。config を渡すとテンプレと部品の形を公開、version を渡すとその HTML の版を公開。stop true で HTML の版の公開をやめる。", inputSchema: { type: "object", properties: { config: { type: "object" }, version: { type: "integer" }, stop: { type: "boolean" } } } },
  { name: "set_site_look", screen: "site", say: "ログイン画面の見た目と最初の画面を変える", description: "会員サイトのログイン後に最初に出す画面（landing：mypage／lessons）と、ログイン画面の見た目（login：{logo, color #rrggbb, msg}）。承認が要る道具。", inputSchema: { type: "object", properties: { landing: { type: "string", enum: ["mypage", "lessons"] }, login: { type: "object" } } } },
  { name: "list_news", screen: "site", say: "お知らせを見る", description: "会員サイトのお知らせの一覧（題名・本文・出す日時・状態 live／scheduled／draft／hidden）。", inputSchema: { type: "object", properties: {} } },
  { name: "save_news", screen: "site", say: "お知らせを書く・出す・取り下げる", description: "お知らせを書く・直す・出す・取り下げる。承認が要る道具（生徒の画面に出る）。書く・直す：title・body・mode（now＝すぐ出す／at＝published_at の日時に出す／draft＝下書き）、id で直す。取り下げる・戻す：id と status（published／withdrawn／draft。取り下げは withdrawn）だけを渡す。", inputSchema: { type: "object", properties: { id: { type: "integer" }, title: { type: "string" }, body: { type: "string" }, mode: { type: "string", enum: ["now", "at", "draft"] }, published_at: { type: "string" }, status: { type: "string" } } } },
  { name: "list_invites", screen: "invites", say: "招待リンクを見る", description: "招待リンクの一覧（名前・付く権利・使える回数と使った人・期限・止めたか）。", inputSchema: { type: "object", properties: {} } },
  { name: "save_invite", screen: "invites", say: "招待リンクを作る・止める・メールで送る", description: "招待リンクを作る・止める・メールで送る。承認が要る道具。action：create（name・key・max_uses・link_until が要る。grant_until・workspace_id／workspace_name は任意）／stop（id）／send（id・emails・note）。", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["create", "stop", "send"] }, id: { type: "string" }, name: { type: "string" }, key: { type: "string" }, max_uses: { type: "integer" }, link_until: { type: "string" }, grant_until: { type: "string" }, workspace_id: { type: "string" }, workspace_name: { type: "string" }, emails: { type: "array", items: { type: "string" } }, note: { type: "string" } }, required: ["action"] } },
  { name: "set_workspace_member", screen: "invites", say: "場所から人を外す・戻す", description: "招待で入った場所（ws_ で始まる番号）から人を外す・戻す。承認が要る道具。action：remove（uid）／restore（uid・person_id・via_invite）。", inputSchema: { type: "object", properties: { workspace_id: { type: "string" }, action: { type: "string", enum: ["remove", "restore"] }, uid: { type: "string" }, person_id: { type: "string" }, via_invite: { type: "string" } }, required: ["workspace_id", "action", "uid"] } },
  { name: "list_app_access", screen: "access", say: "アプリの公開スイッチを見る", description: "先行で試すアプリの公開スイッチ（どのアプリを、どの権利の人に開いているか）。key を省くと先行の権利。", inputSchema: { type: "object", properties: { key: { type: "string" } } } },
  { name: "set_app_access", screen: "access", say: "アプリの公開スイッチを切り替える", description: "先行で試すアプリを開く・閉じる。承認が要る道具（生徒の画面にアプリが出る・消える）。target はアプリ、on は true／false。", inputSchema: { type: "object", properties: { target: { type: "string" }, on: { type: "boolean" }, key: { type: "string" } }, required: ["target", "on"] } },
  { name: "test_push", screen: "settings", say: "スマホへの通知を試しに送る", description: "Naoki のスマホ（購読している端末）に試しの通知を送る。", inputSchema: { type: "object", properties: {} } },
  { name: "list_entitlement_keys", screen: "people", say: "手で付けられる権利を見る", description: "人に手で付けられる権利のキーの一覧。", inputSchema: { type: "object", properties: {} } },
  { name: "set_entitlement", screen: "people", say: "人に権利を手で付ける・外す", description: "人に権利を手で付ける・外す（手で付けたものだけ外せる）。承認が要る道具。action：grant（person_id・key・reason が要る。expires_at は任意）／revoke（person_id・entitlement_id・reason）。", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["grant", "revoke"] }, person_id: { type: "string" }, key: { type: "string" }, entitlement_id: { type: "string" }, reason: { type: "string" }, expires_at: { type: "string" } }, required: ["action", "person_id", "reason"] } },
  { name: "get_person_values", screen: "people", say: "人の項目の答えを見る", description: "その人の項目の答え（フォームで答えた値など）。", inputSchema: { type: "object", properties: { person_id: { type: "string" } }, required: ["person_id"] } },
  { name: "find_results", screen: "results", say: "実績の棚を探す", description: "実績の棚（自分の実績と、生徒・お客さんの実績。スクショ・ポストのリンク）を探す。絞り込み：whose（me＝自分の実績／person＝生徒・お客さんの実績）・folder（フォルダの名前）・inbox（true で受け箱＝フォルダがまだ無い行）・q（成果・誰・ラベル・本人の言葉・リンクの言葉）・publish（unknown まだ聞いていない／name 名前を出してよい／anon 伏せればよい／no 出さない）・checked_only（true で人が確かめた行だけ）・limit（既定 30・最大 100）。しまった行は出ない。成果の数字は checked が false なら AI の案なので、外へ出す前に Naoki に確かめる。LP やポストに載せてよいのは publish が name か anon の行だけ（anon は名前を伏せる）。", inputSchema: { type: "object", properties: { whose: { type: "string", enum: ["me", "person"] }, folder: { type: "string" }, inbox: { type: "boolean" }, q: { type: "string" }, publish: { type: "string", enum: ["unknown", "name", "anon", "no"] }, checked_only: { type: "boolean" }, limit: { type: "number" } } } },
  { name: "get_result", screen: "results", say: "実績を 1 件開く", description: "実績 1 件の全部の欄（成果 title・誰 who_name・日付 achieved_on・本人の言葉 quote・ラベル・載せてよい範囲 publish・リンク link_url・画像があるか has_image・AI の仕分けの様子 ai と ai_note・AI が読んだ文 ai_text・人が確かめたか checked）。id は find_results の id。画像そのものは返さない（マーケくんの「素材 › 実績」の画面で見る）。", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "add_result_link", screen: "results", say: "実績の棚にリンクで入れる", description: "ポストなどのリンクを実績の棚に入れる。X のポストは本文を読んで AI が仕分ける（成果・誰・フォルダ・ラベル。迷ったら受け箱）。@antoshia2n のポストは自分の実績。url（https で始まる住所）・whose（me／person。省くと AI が決める）・folder（フォルダの名前。省くと AI が今あるフォルダから選ぶ）。同じ住所がもう棚にあれば入れずに already と、その id を返す。AI の仕分けは案で、Naoki が画面で保存すると確かめ済みになる。", inputSchema: { type: "object", properties: { url: { type: "string" }, whose: { type: "string", enum: ["me", "person"] }, folder: { type: "string" } }, required: ["url"] } },
  { name: "resort_results_inbox", screen: "results", say: "実績の受け箱を仕分け直す", description: "実績の棚の受け箱（フォルダがまだ無い行）を、いちばん前に触った順に AI にもう一度仕分けさせる（画面の「もう一度仕分け」と同じ）。呼ぶたびに次の行へ回る。1 回に 5 件まで（limit・既定 3）。ids（実績の id の並び・5 件まで）を渡すと、受け箱でなくてもその行を仕分け直す（AI が違うフォルダに入れた行を直すとき）。人が確かめた行は成果を書き換えない。AI の仕分けは案で、Naoki が画面で保存すると確かめ済みになる。戻り値は 1 件ごとの whose・folder・title・ai・ai_note と、フォルダに入った数 sorted。", inputSchema: { type: "object", properties: { limit: { type: "number" }, ids: { type: "array", items: { type: "string" } } } } },
  { name: "fix_result", screen: "results", say: "実績の棚の行を直す", description: "実績の棚の 1 行の、誰の実績か（whose：me／person）・フォルダ（folder：今あるフォルダの名前。空文字で受け箱へ）・しまう（archived：true でしまう＝一覧から消す・false で戻す）を直す。id は find_results の id。成果の文や確かめ済みの印は変えない（確かめるのは Naoki の画面）。誰だけを変えると、前のフォルダは合わないので受け箱へ戻る。無いフォルダの名前は bad_folder と、選べる名前 folders を返す。しまった行は画面の「しまったもの」から戻せる。", inputSchema: { type: "object", properties: { id: { type: "string" }, whose: { type: "string", enum: ["me", "person"] }, folder: { type: "string" }, archived: { type: "boolean" } }, required: ["id"] } },
  { name: "add_result_image", screen: "results", say: "実績の棚に画像で入れる", description: "Dropbox のスクショを実績の棚に画像で入れる。url は Dropbox の道具 download_link が出す 1 回きりの住所（dl.dropboxusercontent.com）だけ。name はファイル名（拡張子で種類を決める：png・jpg・gif・webp・pdf）。入れると画面から上げたときと同じ AI が仕分ける（成果・誰・フォルダ・ラベル。迷ったら受け箱）。whose・folder を渡すと、フォルダを開いて上げたときと同じくそのフォルダに入る。同じ画像（中身が同じ）がもう棚にあれば入れずに already と、その id を返す。Dropbox の原本は動かさない。AI の仕分けは案で、Naoki が画面で保存すると確かめ済みになる。", inputSchema: { type: "object", properties: { url: { type: "string" }, name: { type: "string" }, whose: { type: "string", enum: ["me", "person"] }, folder: { type: "string" } }, required: ["url", "name"] } },
  { name: "list_recordings", screen: "recordings", say: "録画の棚を見る", description: "R2 に保管した Zoom の録画の棚（全部で 500 本ほど）。絞り込み：kai（セミナー・打ち合わせ・個別相談・Zoom添削・その他）・date_from／date_to（YYYY-MM-DD）・words（題名の言葉）・transcript_words（文字起こしの中の言葉）・shared（true＝共有中／false＝未発行）・with_issues（点検の録画）・with_suggestions（整理の案がある録画）・label（ラベル）・month（YYYY-MM）・limit（既定 30・最大 100）。行の id を issue_recording_link などに渡す。", inputSchema: { type: "object", properties: { kai: { type: "string", enum: ["セミナー", "打ち合わせ", "個別相談", "Zoom添削", "その他"] }, date_from: { type: "string" }, date_to: { type: "string" }, words: { type: "string" }, transcript_words: { type: "string" }, shared: { type: "boolean" }, with_issues: { type: "boolean" }, with_suggestions: { type: "boolean" }, label: { type: "string" }, month: { type: "string" }, limit: { type: "number" } } } },
  { name: "issue_recording_link", screen: "recordings", say: "録画の共有リンクを出す", description: "録画 1 本の共有リンク（https://v.shia2n.jp/…）を出す。すでにあればそれを返す。リンクを知っている人は誰でも見られる（検索には出ない）。id は list_recordings の id。", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "set_recording_link", screen: "recordings", say: "録画の共有を止める・期限を決める", description: "録画の共有リンクを止める（stopped: true）・再開する（false）・期限（expires: YYYY-MM-DD、その日の終わりまで。空で期限なし）。", inputSchema: { type: "object", properties: { id: { type: "string" }, stopped: { type: "boolean" }, expires: { type: "string" } }, required: ["id"] } },
  { name: "set_recording_meta", screen: "recordings", say: "録画の名前・会の種類・ラベルを直す", description: "録画の名前（title）・会の種類（kai）・ラベル（labels_add・labels_remove）をまとめて直す。items：[{ id, title?, kai?, labels_add?, labels_remove? }]。ラベルは全角半角・空白・大文字小文字の揺れを、すでにある同じラベルにそろえる。管理シートに行がある録画の名前はシートの E 列が正本なので断られる（会の種類とラベルは直せる）。", inputSchema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, kai: { type: "string" }, labels_add: { type: "array", items: { type: "string" } }, labels_remove: { type: "array", items: { type: "string" } } }, required: ["id"] } } }, required: ["items"] } },
  { name: "edit_recording_label", screen: "recordings", say: "録画のラベルの名前を変える・削除する", description: "ラベルの名前を変える（action: rename・from・to）か削除する（action: delete・from）。付いている録画すべてに効く。", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["rename", "delete"] }, from: { type: "string" }, to: { type: "string" } }, required: ["action", "from"] } },
  { name: "suggest_recording_kai", screen: "recordings", say: "「その他」の録画に会の種類の案を付ける", description: "会の種類が「その他」の録画に、文字起こしから AI（Workers AI）で会の種類の案を付ける。1 回に limit 本（既定 8・最大 20）。案は list_recordings の suggest_kai に出る。反映は set_recording_meta。", inputSchema: { type: "object", properties: { limit: { type: "number" } } } },
  { name: "recording_site_places", screen: "recordings", say: "録画が会員サイトのどこに入っているかを見る", description: "録画（list_recordings の id）が会員サイトのどのコースに入っているか、入れられるコース（名前の道筋と見られる権利）、写す名前・要約・目次。id を省くと、録画を入れたコンテンツの全部。", inputSchema: { type: "object", properties: { id: { type: "string" } } } },
  { name: "put_recording_in_site", screen: "recordings", say: "録画を会員サイトのコースに下書きで入れる", description: "録画 1 本を会員サイトのコースに、コンテンツ（下書き）として入れる。要約・目次・長さは録画から写す。生徒には、会員のログインと権利を確かめてから R2 から流す（共有リンクとは別）。公開は save_site（content_status）か画面で。course_id は recording_site_places の courses の id。", inputSchema: { type: "object", properties: { id: { type: "string" }, course_id: { type: "string" }, title: { type: "string" } }, required: ["id", "course_id"] } },
  { name: "set_recording_route", screen: "recordings", say: "録画の出し先のスイッチ（YouTube・会員サイト）を変える", description: "録画 1 本の出し先のスイッチを変える。youtube（true で R2 の原本から YouTube に限定公開で上げる。11/02 以降に Zoom で録った録画だけ・5 分ごとの処理が上げる）・site（true で会員サイトのコースに下書きで入れる。1 時間ごとの処理が入れ、Naoki にメールで知らせる。YouTube もオンなら上がるのを待って YouTube の住所も付ける。会員サイトは録画の棚（R2）を先に流し、YouTube は切り替えで見られる・2026-11-16）・course_id（入れるコース。省くと会の種類ごとの決まりのコース。null で決まりに戻す）・reset（true で手の値を外し、会の種類からの値に戻す。2026-11-12 以降に録ったセミナーは両方オン・ほかはオフ）。id は list_recordings の id。行の route に今の値が出る。", inputSchema: { type: "object", properties: { id: { type: "string" }, youtube: { type: "boolean" }, site: { type: "boolean" }, course_id: { type: ["string", "null"] }, reset: { type: "boolean" } }, required: ["id"] } },
  { name: "recording_route_settings", screen: "recordings", say: "録画を会員サイトに入れる決まりのコースを見る", description: "会の種類（セミナー・打ち合わせ・個別相談・Zoom添削・その他）ごとに、録画を会員サイトへ入れる決まりのコース（courses）と、選べるコースの一覧（course_list：id・名前の道筋・見られる権利）を返す。from はスイッチの最初の値を会の種類で決め始めた収録日。", inputSchema: { type: "object", properties: {} } },
  { name: "set_recording_route_settings", screen: "recordings", say: "録画を会員サイトに入れる決まりのコースを変える", description: "会の種類ごとの決まりのコースを変える。courses：{ \"セミナー\": \"コースの id\" }（空文字か null で外す）。コースの id は recording_route_settings の course_list の id。", inputSchema: { type: "object", properties: { courses: { type: "object" } }, required: ["courses"] } },
  { name: "set_recording_thumb", screen: "recordings", say: "録画のサムネの言葉を編集する", description: "録画 1 本のサムネ（型 A「帯」）に載せる言葉を編集する。big：大きな一言（16 文字まで）・sub：補足（24 文字まで）。big を空にすると AI が文字起こしから作り直す（5 分ごとの処理）。今の言葉は list_recordings の行の thumb（by：ai／hand／title）。会員サイトの教材のカードにも同じ絵が出る。id は list_recordings の id。", inputSchema: { type: "object", properties: { id: { type: "string" }, big: { type: "string" }, sub: { type: "string" } }, required: ["id"] } },
  { name: "site_genres", screen: "site", say: "会員サイトのジャンルの仕分け前を見る", description: "会員サイトで、セミナーアーカイブにしか入っていない（どのジャンル＝「○○力」のプログラムにも入っていない）コンテンツの一覧と、AI のジャンルの案（suggest：program_id・title・why）を返す。genres は選べるジャンル。読むだけ。", inputSchema: { type: "object", properties: {} } },
  { name: "suggest_site_genres", screen: "site", say: "会員サイトのジャンルの案を AI に出させる", description: "仕分け前で案の無いコンテンツに、Workers AI がジャンルの案を付ける（1 回に limit 本・既定 8・最大 20）。案は手元に置くだけで、生徒の画面は変わらない。", inputSchema: { type: "object", properties: { limit: { type: "number" } } } },
  { name: "approve_site_genres", screen: "site", say: "会員サイトのジャンルの仕分けを承認する", description: "items=[{id: コンテンツ, program_id: ジャンル}] を、そのジャンルの最初のコースへ入れる（並びは収録日 YYYYMMDD＝生徒の画面では「関連するセミナー」）。セミナーアーカイブからは外さない。生徒の教材が変わる。", inputSchema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, program_id: { type: "string" } }, required: ["id", "program_id"] } } }, required: ["items"] } },
  { name: "recording_transcript", screen: "recordings", say: "録画の文字起こしを読む", description: "録画 1 本の文字起こしを文字で返す（読むだけ）。id は list_recordings の id。mode：clean＝整えた版（既定・無ければ raw に戻る）／raw＝そのまま。times：false で [m:ss] の時刻を外す。話者は シアニン／参加者 n に伏せてある。長いものは 30000 文字ずつで、続きは next_offset を offset に渡す。文字起こしの無い録画（2024 年以前の一部・手で上げたもの）は text が空で note が付く。", inputSchema: { type: "object", properties: { id: { type: "string" }, mode: { type: "string", enum: ["clean", "raw"] }, times: { type: "boolean" }, offset: { type: "number" } }, required: ["id"] } },
  { name: "recording_week_check", screen: "recordings", say: "録画の今週の確認を見る", description: "直近 days 日（既定 7・最大 31）に録った録画ごとに、R2（原本）・ドライブ（写し）・YouTube（スイッチがオンの録画だけ）にそろったかを返す。読むだけ。state：ok そろった／wait 録って 1 日以内で運んでいる途中／missing 欠け（missing に足りない置き場、error に理由）。zoom_trashed は Zoom のゴミ箱へ移したか（30 日は戻せる）。毎週日曜 20 時台に同じ中身が Naoki へメールで届く。", inputSchema: { type: "object", properties: { days: { type: "number" } } } },
  { name: "run_recording_route", screen: "recordings", say: "会員サイトに入れる録画を今すぐ通す", description: "「会員サイトに入れる」がオンでまだ入っていない録画を、今すぐ会員サイトに下書きで入れ、Naoki にメールで知らせる（1 時間ごとの処理と同じ）。返す数：put 入れた・already すでに入っていた・waiting_youtube YouTube に上がるのを待っている・no_course 入れ先のコースが決まっていない・failed。", inputSchema: { type: "object", properties: {} } },
  { name: "get_site", screen: "site", say: "会員サイトの中身を見る", description: "会員サイト（サイト › カリキュラム › プログラム › コース › コンテンツ）を読む。what：tree（全体の木）／content（id のコンテンツ 1 つ）／home（ホームの並び）／students（生徒と見られる範囲）。", inputSchema: { type: "object", properties: { what: { type: "string", enum: ["tree", "content", "home", "students"] }, id: { type: "string" } }, required: ["what"] } },
  { name: "save_site", screen: "site", say: "会員サイトの中身を作る・直す・公開する", description: "会員サイトを作る・直す・並べ替える・公開する。承認が要る道具（生徒の画面が変わる）。kind：site／curriculum／program／course／content（各 id なしで作る・ありで直す。中身は画面と同じ欄。content の rec_id は録画の棚の id で、あれば生徒の画面は R2 から流す）／home（rows）／course_order（program_id・course_ids）／course_contents（course_id・content_ids）／content_status（ids・status published／draft）／from_videos（course_id・urls：YouTube の URL からコンテンツを作る）。data に欄を入れる。", inputSchema: { type: "object", properties: { kind: { type: "string", enum: ["site", "curriculum", "program", "course", "content", "home", "course_order", "course_contents", "content_status", "from_videos"] }, data: { type: "object" } }, required: ["kind", "data"] } },
];


// 道具を 1 回実行する（権限の確かめは呼ぶ側で済ませる）。承認されたあとの実行もここを通る
async function runTool(env, name, args, ctx) {
  if (name === "find_person") return await core.findPeople(env, args);
  if (name === "get_timeline") return await core.getTimeline(env, args);
  if (name === "stats") return await core.stats(env);
  if (name === "list_rooms") return await core.listRooms(env, args);
  if (name === "get_room") return await core.getRoom(env, { person_id: args.person_id, mark_read: false }, "mcp");
  if (name === "return_correction") return await core.returnCorrection(env, args, "mcp");
  if (name === "list_corrections") return await listCorrections(env, args);
  if (name === "send_chat") return await core.sendChat(env, args, "mcp");
  if (name === "get_chat") { const r = await chat.get(env, { person_id: args.person_id }); return r; }
  if (name === "list_chats") return await chat.list(env);
  if (name === "search_chats") return await chat.search(env, args);
  if (name === "add_chat_note") return await chat.addNote(env, args, "mcp");
  if (name === "set_chat_later") return await chat.setLater(env, args, "mcp");
  if (name === "forward_chat") return await chat.forward(env, args, "mcp");
  if (name === "add_chat_task") return await chat.addTask(env, args, "mcp", mediaOrigin(env));
  if (name === "save_chat_folder") return await chat.saveFolder(env, args, "mcp");
  if (name === "set_chat_folder") return await chat.setFolder(env, args, "mcp");
  if (name === "keep_chat_item") return await chat.keep(env, args, "mcp");
  if (name === "link_chat_line") return await line.linkManual(env, args, "mcp");
  if (name === "set_nickname") return await nicks.setNickname(env, args.person_id, args.nickname);
  if (name === "get_chat_group") return await groups.get(env, { group_id: args.group_id, mark_read: true });
  if (name === "save_chat_group") return args.group_id ? await groups.update(env, args, "mcp") : await groups.create(env, args, "mcp");
  if (name === "send_chat_group") return await groups.post(env, args, groups.CYANIN, "mcp");
  if (name === "set_goal_draft") return await goals.setDraft(env, args);
  if (name === "notify_naoki") {
    const u = String(args.url || "/admin");
    if (!String(args.title || "").trim()) return { ok: false, error: "need_title" };
    return await push.send(env, { title: args.title, body: args.body || "", url: u.startsWith("/admin") ? u : "/admin", tag: "ai" });
  }
  if (name === "list_referrals") return await refer.list(env, { referrer_id: args.referrer_id, origin: env.PUBLIC_ORIGIN || "https://lab.shia2n.jp" });
  if (name === "mark_referral_paid") return await refer.markPaid(env, args, "mcp");
  if (name === "get_health") {
    const pay = bin3.univapayState(env);
    return {
      ok: true, version: VERSION, store: env.B_MISSING ? "missing" : "production",
      shield: { bot_check: botCheckOn(env), site_key: !!env.TURNSTILE_SITE_KEY, secret_key: !!env.TURNSTILE_SECRET_KEY, ip_limit: !!(env.PUBLIC_LIMIT && env.HIT_LIMIT) },
      limits: { ip: IP_LIMITS, email: EMAIL_LIMITS },
      univapay: { configured: pay.configured, mode: pay.mode },
    };
  }
  if (name === "get_push_status") { const r = await push.status(env); if (r.ok) delete r.public_key; return r; }
  if (name === "list_lessons") return await learn.listLessons(env, args);
  if (name === "get_meetings") return await bridge.meetings(env, args);
  if (name === "list_tables") return await bridge.listTables(env, args);
  if (name === "get_utage_import") return await utageImport.status(env);
  if (name === "get_line_settings") return await line.settings(env, { account: args.account });
  if (name === "list_line_friends") return await line.friends(env, { account: args.account });
  if (name === "send_line") return await line.send(env, { account: args.account, person_id: args.person_id, filter: args.filter, text: args.text }, "mcp");
  if (name === "get_line_quota") return await line.quota(env, { account: args.account });
  if (name === "set_line_forward") return await line.setForward(env, { account: args.account, url: args.url }, "mcp");
  if (name === "get_ai_draft") return await flowApi.getRequest(env, { id: args.id });
  if (name === "put_ai_draft") return await flowApi.putDraft(env, { id: args.id, body: args.body }, "mcp");
  if (name === "get_line_invite") { if (!/^[a-z][a-z_]{1,19}$/.test(String(args.account || ""))) return { ok: false, error: "bad_account" }; const r = await line.inviteText(env, args.account); return { ok: true, account: args.account, ...r, uses_default: !r.text, sends_on_follow: inviteOnFollow(env, args.account) }; }
  if (name === "set_line_invite") return await line.setInviteText(env, { account: args.account, text: args.text }, "mcp");
  if (name === "list_line_inbound") return await line.inbound(env, { account: args.account, days: args.days });
  if (name === "list_line_replies") return await line.listReplies(env, { account: args.account });
  if (name === "save_line_reply") return await line.saveReply(env, args, "mcp");
  if (name === "set_line_reply_active") return await line.setReplyActive(env, { account: args.account, ids: args.ids, active: args.active === true }, "mcp");
  if (name === "list_line_templates") return await line.listTemplates(env, { account: args.account });
  if (name === "list_line_richmenus") return await line.richMenus(env, { account: args.account });
  if (name === "get_web") return await web.get(env);
  if (name === "set_web_look") return await web.setLook(env, args, "mcp");
  if (name === "save_web_part") return await web.savePart(env, args, "mcp");
  if (name === "get_site_home") return await siteHome.get(env);
  if (name === "save_site_home") return await siteHome.save(env, args, "mcp");
  if (name === "get_blog") return await blog.get(env);
  if (name === "list_blog_sources") return await blog.sources(env, args);
  if (name === "copy_to_blog") return await blog.copy(env, args, "mcp");
  if (name === "save_blog_post") return await blog.save(env, args, "mcp");
  if (name === "list_contracts") return await contracts.list(env, args);
  if (name === "get_contract_history") return await contractLife.history(env, args.id);
  if (name === "renew_contract") return await contractLife.renew(env, args, "mcp");
  if (name === "cancel_contract") return await contractLife.cancel(env, args, "mcp");
  if (name === "request_contract_signature") return await contractSign.request(env, args, "mcp");
  if (name === "cancel_contract_signature") return await contractSign.cancel(env, args, "mcp");
  if (name === "get_contract") return await contracts.get(env, args.id);
  if (name === "create_contract") return await contracts.create(env, args, "mcp");
  if (name === "save_contract") return await contracts.update(env, args, "mcp");
  if (name === "set_contract_status") return await contracts.setStatus(env, args, "mcp");
  if (name === "archive_contract") return await contracts.archive(env, args, "mcp");
  if (name === "list_chousei") return await chousei.list(env, { status: args.status || "" });
  if (name === "get_chousei") return await chousei.get(env, args.id);
  if (name === "create_chousei") return await chousei.create(env, chouseiArgs(args), "mcp");
  if (name === "save_chousei") return await chousei.save(env, chouseiArgs(args), "mcp");
  if (name === "decide_chousei") return await chousei.decide(env, { id: args.id, option_id: args.option_id || null, ...("note" in args ? { note: args.note } : {}) }, "mcp");
  if (name === "add_contract_doc_link") return await contracts.addDocLink(env, args, "mcp");
  if (name === "verify_contract_file") return await contracts.verify(env, args.id);
  if (name === "list_media") return await media.list(env, args);
  if (name === "import_utage_media") return await media.importUtage(env, { items: args.items }, "mcp");
  if (name === "media_import_status") return await media.importStatus(env);
  if (name === "add_media_slide") return await media.addSlide(env, args, "mcp");
  if (name === "save_media") return await media.save(env, { id: args.id, name: args.name, folder: args.folder }, "mcp");
  if (name === "list_media_links") return await media.links(env, { media_id: args.media_id }, mediaOrigin(env));
  if (name === "create_media_link") return await media.makeLink(env, args, "mcp", mediaOrigin(env));
  if (name === "stop_media_link") return await media.stopLink(env, { id: args.id, stop: true }, "mcp");
  if (name === "remove_media") return await media.save(env, { id: args.id, remove: true }, "mcp");
  if (name === "save_line_template") return await line.saveTemplate(env, args, "mcp");
  if (name === "get_community_link") return { ok: true, ...(await communityLink(env)) };
  if (name === "set_community_link") return await setCommunityLink(env, { url: args.url }, "mcp");
  if (name === "get_mail_settings") return { ok: true, settings: mailcfg.view(await mailcfg.get(env)) };
  if (name === "set_mail_settings") {
    const patch = {};
    for (const k of ["from", "from_name", "reply_to", "scope"]) if (args && k in args) patch[k] = args[k];
    return await mailcfg.set(env, patch, "mcp");
  }
  if (name === "send_email") return await bin3.sendMailTo(env, args, "mcp");
  if (name === "list_consults") return await bin4.listConsults(env, args);
  if (name === "set_deal_stage") return await bin4.setDealStage(env, args, "mcp");
  if (name === "list_seminars") return await seminars.list(env, args);
  // 便 13b
  if (name === "list_booking_types") return await booking.list(env, args);
  if (name === "get_booking_type") return await booking.get(env, args);
  if (name === "get_booking_slots") return await booking.getSlots(env, args);
  if (name === "set_booking_type") return await booking.set(env, args, "mcp");
  // 便 13
  if (name === "get_seminar") return await seminars.get(env, args);
  if (name === "set_seminar") return await seminars.set(env, args, "mcp");
  if (name === "set_seminar_notice") return await seminars.setNotice(env, args, "mcp");
  if (name === "send_seminar_notice") return await seminars.sendNotice(env, args, "mcp");
  if ((name === "send_seminar_reminder" || name === "send_seminar_archive")) return { ok: false, error: "use_send_seminar_notice", note: "本番の置き場のセミナーは知らせ（set_seminar_notice）と send_seminar_notice で送る。この道具は架空の 2 回のためのもの" };
  if (name === "set_note_member") return await core.setNoteMember(env, { person_id: args.person_id, value: args.value }, "mcp");
  if (name === "list_approvals") return await guard.listApprovals(env, args);
  if (name === "get_approval") return await guard.getApproval(env, args);
  if (name === "list_permissions") return await guard.listPermissions(env);
  if (name === "list_products") return await sell.listProducts(env, args);
  // 便 12c
  if (name === "list_subscriptions") return await sell.listSubscriptions(env, args);
  if (name === "takeover_subscriptions") return await salesmark.takeover(env, args, "mcp");
  if (name === "cancel_subscription") return await sell.cancelSubscription(env, args, "mcp");
  if (name === "set_product") return await sell.setProduct(env, args, "mcp");
  if (name === "preview_audience") return await deliver.previewAudience(env, args);
  if (name === "list_broadcasts") return await deliver.listBroadcasts(env, args);
  if (name === "draft_broadcast") return await deliver.draftBroadcast(env, args, "mcp");
  if (name === "queue_broadcast") return await deliver.queueBroadcast(env, args, "mcp");
  if (name === "cancel_broadcast") return await deliver.cancelBroadcast(env, args, "mcp");
  if (name === "list_steps") return await deliver.listSteps(env);
  if (name === "set_step") return await deliver.setStep(env, args, "mcp");
  if (name === "get_labels") return await connect.getLabels(env, args);
  if (name === "get_today") return await today.today(env);
  if (name === "get_stage_board") return await today.board(env);
  if (name === "set_calendar_url") return await today.setCalendarUrl(env, { url: args.url, which: args.which }, "mcp");
  if (name === "add_label") return await connect.addLabel(env, args, "mcp");
  if (name === "remove_label") return await connect.removeLabel(env, args, "mcp");
  if (name === "get_blueprint") return await plan.blueprint(env, args);
  if (name === "draft_flow") return await draftFlow(env, args, "mcp");
  if (name === "list_blocks") return await blocks.listBlocks(env, args);
  if (name === "list_templates") return await blocks.listTemplates(env, args);
  if (name === "save_template") return await blocks.saveTemplate(env, args, "mcp");
  if (name === "use_template") return await blocks.useTemplate(env, args, "mcp");
  if (name === "copy_campaign") return await blocks.copyCampaign(env, args, "mcp");
  if (name === "publish_block") return await blocks.publishBlock(env, args, "mcp");
  if (name === "list_campaigns") return await plan.listCampaigns(env, args);
  if (name === "create_campaign") return await plan.createCampaign(env, args, "mcp");
  if (name === "set_part_campaign") return await plan.setPartCampaign(env, args, "mcp");
  if (name === "archive_campaign") return await plan.archiveCampaign(env, args, "mcp");
  if (name === "list_folders") return await folders.list(env, args);
  if (name === "save_folder") return await folders.save(env, args, "mcp");
  if (name === "set_folder") return await folders.assign(env, args, "mcp");
  if (name === "get_tidy_plan") return await plan.tidyPlan(env);
  if (name === "apply_tidy") return await plan.applyTidy(env, args, "mcp");
  if (name === "list_changes") return await changes.list(env, args);
  if (name === "undo_change") return await changes.undo(env, args, "mcp");
  // 便 11a
  if (name === "list_fields") return await forms.listFields(env, args);
  if (name === "set_field") return await forms.setField(env, args, "mcp");
  if (name === "list_forms") return await forms.listForms(env, { origin: env.PUBLIC_ORIGIN || "" });
  if (name === "set_form") return await forms.setForm(env, args, "mcp");
  if (name === "list_answers") return await forms.listAnswers(env, args);
  // 2026-11-06 画面だけだった機能
  if (name === "list_booking_templates") return await booking.listTemplates(env);
  if (name === "save_booking_template") return await booking.setTemplate(env, args, "mcp");
  if (name === "test_booking_template") { const [ad] = await db(env, "GET", "admins?select=email&order=email.asc&limit=1"); return await booking.testTemplate(env, args, ad ? ad.email : ""); }
  if (name === "list_staff") return await gcal.list(env);
  if (name === "save_staff") return await gcal.set(env, args, "mcp");
  if (name === "check_staff_calendar") return await gcal.ping(env, args.id);
  if (name === "get_mypage") return await mypage.adminGet(env, { version: args.version }, "mcp");
  if (name === "save_mypage_draft") return await mypage.save(env, { html: args.html, note: args.note }, "mcp");
  if (name === "publish_mypage") return args.config ? await mypage.publishConfig(env, { config: args.config }, "mcp") : await mypage.publish(env, { version: args.version, stop: args.stop }, "mcp");
  if (name === "set_site_look") return await mypage.saveSiteLook(env, { landing: args.landing, login: args.login }, "mcp");
  if (name === "list_news") return await news.list(env);
  if (name === "save_news") return args.status && !args.title && !args.body ? await news.setStatus(env, { id: args.id, status: args.status }, "mcp") : await news.save(env, args, "mcp");
  if (name === "list_invites") return await invite.list(env);
  if (name === "save_invite") {
    if (args.action === "create") return await invite.create(env, args, "mcp");
    if (args.action === "stop") return await invite.stop(env, args.id);
    if (args.action === "send") return await invite.send(env, args.id, { emails: args.emails, note: args.note }, "mcp");
    return { ok: false, error: "bad_action", allowed: ["create", "stop", "send"] };
  }
  if (name === "set_workspace_member") {
    if (!/^ws_[0-9a-f]{32}$/.test(String(args.workspace_id || ""))) return { ok: false, error: "bad_workspace" };
    return args.action === "remove" ? await invite.removeMember(env, args.workspace_id, args.uid, "mcp") : args.action === "restore" ? await invite.restoreMember(env, args.workspace_id, args, "mcp") : { ok: false, error: "bad_action" };
  }
  if (name === "list_app_access") return await bridge.accessList(env, { key: args.key });
  if (name === "set_app_access") return await bridge.setAccess(env, { target: args.target, on: args.on, key: args.key });
  if (name === "test_push") return await push.send(env, { title: "マーケくんの通知の試し", body: "この知らせが見えたら、スマホへの通知は届いています", url: "/admin", tag: "test" });
  if (name === "list_entitlement_keys") return await bridge.entitlementKeys(env);
  if (name === "set_entitlement") return args.action === "grant" ? await bridge.grantManual(env, args, "mcp") : args.action === "revoke" ? await bridge.revokeManual(env, args, "mcp") : { ok: false, error: "bad_action" };
  if (name === "get_person_values") return await forms.personValues(env, args.person_id);
  if (name === "find_results") return await results.find(env, args);
  if (name === "get_result") return await results.one(env, args.id);
  if (name === "add_result_link") return await results.addLink(env, { url: args.url, whose: args.whose, folder: args.folder, source: "mcp" }, "ai");
  if (name === "add_result_image") return await results.addImage(env, { url: args.url, name: args.name, whose: args.whose, folder: args.folder }, "ai");
  if (name === "fix_result") return await results.fix(env, { id: args.id, whose: args.whose, folder: args.folder, archived: args.archived }, "ai");
  if (name === "resort_results_inbox") return await results.resortInbox(env, { limit: args.limit, ids: args.ids }, "ai");
  if (name === "list_recordings") return await recordings.find(env, args);
  if (name === "issue_recording_link") return await recordings.issue(env, args.id);
  if (name === "set_recording_link") return await recordings.setLink(env, args.id, args);
  if (name === "set_recording_meta") return await recordings.setMeta(env, args.items);
  if (name === "edit_recording_label") return await recordings.labels(env, args);
  if (name === "suggest_recording_kai") return await recordings.suggest(env, args.limit);
  if (name === "set_recording_route") return await recordings.routeSet(env, args.id, args);
  if (name === "recording_route_settings") return await recordings.routeConfig(env, site);
  if (name === "set_recording_route_settings") return await recordings.routeConfigSet(env, args.courses);
  if (name === "set_recording_thumb") return await recordings.thumbSet(env, args.id, args);
  if (name === "site_genres") return await genres.list(env);
  if (name === "suggest_site_genres") return await genres.suggest(env, args.limit);
  if (name === "approve_site_genres") return await genres.approve(env, args.items);
  if (name === "recording_week_check") return await recordings.weekly(env, args.days);
  if (name === "recording_transcript") return await recordings.transcriptText(env, args);
  if (name === "run_recording_route") {
    // 棚を読むのに 20 秒近くかかることがあり、AI の窓口（20 秒で打ち切る）を超えるため、裏で進めて結果はメールで知らせる（2026-11-12）
    if (ctx && ctx.waitUntil) {
      ctx.waitUntil(recordings.routeRun(env, site, connect.notifyAdmins).then((r) => logInbound(env, "recording_route", { by: "ai" }, r, r.ok === false ? 500 : 200)));
      return { ok: true, started: true, note: "裏で進めています。入れた録画は Naoki にメールで知らせ、list_recordings の route.done_at に時刻が入ります" };
    }
    return await recordings.routeRun(env, site, connect.notifyAdmins);
  }
  if (name === "put_recording_in_site") return await recordings.putInSite(env, site, "ai", { id: args.id, course_id: args.course_id, title: args.title, status: "draft" });
  if (name === "recording_site_places") return await recordings.member(env, site, args.id);
  if (name === "get_site") {
    if (args.what === "tree") return await site.tree(env);
    if (args.what === "content") return await site.content(env, args.id);
    if (args.what === "home") return await site.homeRows(env);
    if (args.what === "students") return await site.studentsOf(env, { names: (await students.load(env)).byEmail });
    return { ok: false, error: "bad_what" };
  }
  if (name === "save_site") {
    const d = args.data || {}, by = "mcp";
    const f = { site: () => site.saveSite(env, d, by), curriculum: () => site.saveCurriculum(env, d, by), program: () => site.saveProgram(env, d, by), course: () => site.saveCourse(env, d, by), content: () => site.saveContent(env, d, by),
      home: () => site.saveHomeRows(env, d, by), course_order: () => site.orderCourses(env, d), course_contents: () => site.setCourseContents(env, d), content_status: () => site.setStatus(env, d, by), from_videos: () => site.fromVideos(env, d, by) }[args.kind];
    return f ? await f() : { ok: false, error: "bad_kind" };
  }
  // 便 12a
  if (name === "list_page_requests") return await pages.listRequests(env, args);
  if (name === "get_page_request") return await pages.getRequest(env, args);
  if (name === "save_page_draft") return await pages.saveDraft(env, args, "mcp");
  if (name === "list_pages") return await pages.listPages(env);
  if (name === "get_page") return await pages.getPage(env, args);
  if (name === "publish_page") return await pages.publish(env, { page_id: args.page_id, version: args.version, stop: args.stop === true }, "mcp");
  if (name === "create_page_request") { const r = await pages.createRequest(env, args, "mcp"); return r.ok ? { ok: true, request: { id: r.request.id, kind: r.request.kind, title: r.request.title, purpose: r.request.purpose, page_id: r.request.page_id || null } } : r; }
  if (name === "set_page_close") return await pages.setClose(env, { page_id: args.page_id, closes_at: args.closes_at, closed_to: args.closed_to }, "mcp");
  if (name === "list_routes") return await pages.routeStats(env, args);
  return { ok: false, error: "unknown_tool" };
}

async function handleMcp(request, env, url, ctx) {
  const missing = missingConfig(env);
  if (missing.length) return json({ ok: false, error: "not_configured", missing_settings: missing }, 503);

  // 便 R1：合言葉はヘッダー（Authorization: Bearer）だけで受ける。住所の中の合言葉（/mcp/合言葉）は受けない（住所は通信の記録に残りやすいため）
  if (url.pathname !== "/mcp") return json({ error: "not_found" }, 404);
  const auth = request.headers.get("authorization") || "";
  const headerToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!safeEqual(headerToken, env.MCP_SECRET)) return json({ error: "unauthorized" }, 401);

  // 便 R1：GET で道具を呼ぶ確かめ用の口（?tool=）は閉じた。GET は名前と版と道具の一覧だけ返す
  if (request.method === "GET") return json({ ok: true, name: "utage-alt-demo", version: VERSION, tools: TOOLS.map((t) => t.name) });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const msg = await request.json().catch(() => null);
  if (!msg) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }, 400);
  if (Array.isArray(msg)) {
    const out = [];
    for (const m of msg) { const r = await rpc(m, env, url.origin, ctx); if (r) out.push(r); }
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const r = await rpc(msg, env, url.origin, ctx);
  return r ? json(r) : new Response(null, { status: 202 });
}

async function rpc(msg, env, origin = "", ctx = null) {
  const { id, method, params = {} } = msg || {};
  if (id === undefined || id === null) return null; // 知らせ（notifications/*）には返事をしない
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  if (method === "initialize") {
    return ok({
      protocolVersion: params.protocolVersion || "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "utage-alt-demo", version: VERSION },
    });
  }
  if (method === "ping") return ok({});
  // 便 9：画面用の 2 欄（screen・say）は AI へ渡さない
  if (method === "tools/list") return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  if (method === "tools/call") {
    const name = params.name;
    const args = params.arguments || {};
    let result, isError = false;
    try {
      // B の便 3：道具ごとの権限（自動・承認・禁止）を先に見る
      const known = TOOLS.some((t) => t.name === name);
      const mode = known ? await guard.modeOf(env, name) : "auto";
      if (mode === "deny") result = { ok: false, error: "denied_by_permission", tool: name, note: "この道具は権限の表で禁止になっている。変えられるのは Naoki だけ" };
      else if (mode === "approve") {
        // 便 8g-4：まとめて動かすときは、頼む時点で動かす下書きの番号と部品の一覧（種類・名前・宛先の人数）を中身に書き込む
        let toApprove = args;
        if (name === "publish_block") { const pre = await blocks.preparePublish(env, args); toApprove = pre.ok ? pre.args : null; if (!pre.ok) result = pre; }
        // 6 便目：下書きは頼む時点で中身をそろえ、生徒の名前と週の並びを足す（承認の画面で読めるように）
        if (name === "set_goal_draft") { const pre = await goals.prepareDraft(env, args); toApprove = pre.ok ? pre.args : null; if (!pre.ok) result = pre; }
        if (toApprove) result = await guard.requestApproval(env, name, toApprove, origin);
        // 便 8f-3：承認待ちができたら Naoki のスマホへ（押すとその承認の画面が開く）
        if (result && result.pending_approval) await push.send(env, { title: "承認待ち：" + sayOf(TOOLS, name), body: "AI が承認を頼んでいます。開いて中身を見て決めてください", url: `/admin#approval/${result.approval_id}`, tag: "approval" });
      }
      else result = await runTool(env, name, args, ctx);
      isError = result.ok === false;
    } catch (e) {
      result = { ok: false, error: "failed", detail: String(e.message).slice(0, 300) };
      isError = true;
    }
    // 便 12a：ページの HTML（最大 40 万字）は控えに写さず、字数だけ残す
    const logArgs = typeof args.html === "string" ? { ...args, html: `（HTML ${args.html.length} 字）` } : args;
    await logInbound(env, "mcp", { tool: name, arguments: logArgs }, summarize(result), isError ? 500 : 200);
    return ok({ content: [{ type: "text", text: JSON.stringify(result, null, 2) }], isError });
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `unknown method: ${method}` } };
}

function summarize(result) {
  if (!result || typeof result !== "object") return {};
  const s = { ok: result.ok };
  if ("count" in result) s.count = result.count;
  if ("found" in result) s.found = result.found;
  if ("id" in result) s.id = result.id;
  if ("unreplied_total" in result) s.unreplied_total = result.unreplied_total;
  if (result.pending_approval) { s.pending_approval = true; s.approval_id = result.approval_id; }
  if (result.error) s.error = result.error;
  return s;
}

function safeEqual(a, b) {
  a = String(a || ""); b = String(b || "");
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
