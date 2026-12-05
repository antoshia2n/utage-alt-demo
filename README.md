# utage-alt-demo

UTAGE の代わりになるサイト兼アプリ（PWA）のデモ。架空のデータだけで動く。
正本の依頼書：Notion の Tasks「UTAGE の代わりになるサイト兼アプリのデモを作る（架空のデータだけ）」

## 便 1 で入っているもの

- 顧客の台帳（1 人 1 件）と出来事の記録。段階は記録から計算する（`customer_summary`）
- 入口は 1 つ：シアニン用の画面（`/api/admin/*`）と AI（`/mcp`）が同じ処理を呼ぶ
- 公開の面：LP `/`・無料登録 `/register`・ログイン `/login`・固定ページ `/legal/*`
- ログインの面：`/app`（教材・お知らせ・添削ルームの入口）。ログイン直後に 1 回だけ「ホーム画面に追加」の案内
- シアニン用の画面：`/admin`（メールのリンク＋認証アプリの 6 桁）
- 流入元：`?src=x|note|youtube` を登録時に台帳の 1 列に残す
- note のメンバー：手で付ける列（シアニン用の画面のチェック）
- MCP：`find_person`・`get_timeline`・`stats`

## 便 2 で足したもの

- 添削ルーム（1 対 1）：生徒は `/app` の「添削ルーム」から文章と画像（4 枚まで・1 枚 5MB まで）を出す。シアニンは `/admin` の「添削ルーム」で、未返信のある部屋が上に来る一覧から開き、原文・添削後・コメントの 3 欄で返す
- やりとりは新しい表を作らず `events` に積む（`correction_submitted`・`correction_returned`・`room_read`）。未返信・既読は記録から計算する
- 新着の知らせ：タブの数字（30 秒ごとに見る）と、ホーム画面に追加したアプリのアイコンの数字。届かない人へのメール 1 通は便 3（メール）で足す
- 生徒同士の場：添削ルームの下にリンクの置き場。設定 `COMMUNITY_URL` が無ければ「準備中」
- MCP：`list_rooms`・`get_room`・`return_correction`
- 画像は R2（`IMAGES`）。名前を書かないので、初回の組み立てで Cloudflare が自動で作る。本人とシアニンだけが読める

## 便 3 で足したもの

- 決済（UnivaPay のテスト）：登録の直後と `/app` に「入会する」。UnivaPay のウィジェットが定期課金（月 3,000 円・テスト）を作り、サイトは秘密の鍵で UnivaPay に聞き直してから `subscription_started` を積む
- UnivaPay の知らせ：`POST /api/webhooks/univapay`。合言葉は `MCP_SECRET` から作り、シアニン用の画面の「決済とメールの設定」に出す。2 回目以降の入金・失敗・解約を積む。受け取りは全部 `inbound_log` に残す
- 権利：会員かどうかは出来事から計算する（始まった・入金 → 会員、失敗・解約・停止 → 会員でない）
- メール（Cloudflare Email Service）：送信元 `noreply@demo.shia2n.jp`（Email Service には demo.shia2n.jp で登録）。デモの間は送り先をシアニン用の画面に入れるメール（と + 付きの別名）だけに限る。全メールの末尾に配信停止のリンク
- 定時の処理（1 時間ごと）：添削が返って 1 時間読まれていない人へメールを 1 通
- MCP：`send_email`
- 秘密の値の追加：`UNIVAPAY_APP_TOKEN`・`UNIVAPAY_APP_SECRET`（Cloudflare の画面）

## 便 4 で足したもの

- 個別相談の予約：`/app` の「予約」タブ。平日 10・14・20 時（日本時間）の 30 分枠を 14 日先まで。1 人 1 件まで・取り消しできる。予約すると確認のメール
- セミナー：架空の 2 回（`src/bin4.js` の SEMINARS）。申し込むと Zoom の URL をメール、開始の 24 時間前を過ぎたら前日の知らせ（毎時の定時の処理）、終わったらシアニン用の画面からアーカイブを配る
- 商談の段階：相談予約 → 面談済 → 成約／失注。シアニン用の画面の詳しい画面で、メモと成約額をつけて進める。段階は出来事から計算する
- コンサルの請求を読む見本：sales-manager の形を真似た架空のデータ（`CONTRACT_SAMPLES`）を、詳しい画面に読むだけで出す。本物には触れない
- MCP：`list_consults`・`set_deal_stage`・`list_seminars`

## B の便 8c で足したもの

- 画面の形：シアニン用の画面と生徒の画面を「左のメニュー＋上のナビ」にした。スマホでは左のメニューが上の横並びになる
- 設計図（シアニン用の画面の最初の画面）：部品を集める・育てる・売る・届ける・紹介のレーンに並べ、実際の設定から引いた線を引く。図は別の表に描かず、毎回組み立てる（`src/plan.js`）
  - 部品：トップの LP・無料登録・ステップ・一斉配信・セミナー・個別相談の予約・売っている商品・しあらぼの教材・添削ルーム・オプチャ
  - 線：登録 → 登録のステップ／商品 → 購入のステップ／会員の権利の商品 → 教材とオプチャ／商品 → その商品を買った人への一斉配信
  - 数：部品ごとの先週 7 日の数。線の数は行き先に入る線が 1 本のときだけ出す
- 企画（`b_campaigns`）と部品の持ち主（`b_campaign_parts`）：部品 1 つに企画 1 つ。「常設」は 1 つだけでしまえない。企画名の頭に年月が自動で付く
  - 名前は 2 つ：外の名前（生徒に見える・部品の名前や件名そのまま）と、中の名前（「企画名｜種類｜役目」で自動）
  - しまう：持ち主の部品が 1 つでも動いていたらしまわない。しまうと「すべて」から消えるが、部品と数は残る
- MCP：`get_blueprint`・`list_campaigns`・`create_campaign`・`set_part_campaign`（自動）、`archive_campaign`（承認が要る）
- 表：`supabase/b8c_plan.sql` を SQL Editor で 1 回流す（何回流しても同じ）

## B の便 7c-1 で足したもの

- メールの送り方を表 `b_settings` の 4 行に置いた（Cloudflare の値から移した）：`mail_from`（送り元）・`mail_from_name`（表示名）・`mail_reply_to`（返信先・空なら付けない）・`mail_scope`（誰に送るか）
  - `mail_scope`：`test`（テスト宛てだけ）／`login`（ログインと手続きのメールは誰にでも・一斉配信とステップはテスト宛てだけ）／`all`（全部誰にでも）
  - 送り元は `mail.shia2n.jp` か `demo.shia2n.jp` の住所だけ（Cloudflare の Email Sending に登録した下の住所。shia2n.jp そのものは XServer の送信の決まりがあるので使わない）
  - 表に行が無いときは wrangler.jsonc の `MAIL_FROM` と `test` に戻る。本番では Cloudflare の値 `MAIL_OPEN` を読まない
  - 変えるのはシアニン用の画面「決済・メール・オプチャ」の「メールの送り方」か、AI の `set_mail_settings`（承認が要る）。読むのは `get_mail_settings`（自動）
- メールの末尾：事業者名・所在地・お問い合わせ先・特商法の頁・配信停止（デモの置き場では今までどおりデモの文）
- 生徒に見える頁と法定の頁を本物にした：名前はシアラボ。特商法とプライバシーポリシーは UTAGE のファネル「特商法・プライバシーポリシー」から写した。利用規約は本物が無いのでリンクを外し、頁は「準備中」
- 個別相談の枠とセミナーはまだ架空なので、本番の置き場ではシアニン以外に「準備中」だけを返す（本物は便 8f）
- 登録の画面の試しのカードの案内は、決済が試し（`univapayMode` が test）のときだけ出す
- 表：`supabase/b7c1_mail.sql` を SQL Editor で 1 回流す（何回流しても同じ・画面で変えた値は上書きしない）。流す前に Email Sending に `mail.shia2n.jp` を登録しておく
- 続き（0.13.1）：B の住所を `https://lab.shia2n.jp` にした（wrangler.jsonc の `PUBLIC_ORIGIN`。Cloudflare の画面で Worker にこの住所を足す）。ログインのメールのリンクは Supabase の住所ではなく `/auth`（`public/auth.html`）を通し、ページの中で `verifyOtp`（token_hash）で確かめる。送り元とリンク先の住所をそろえて迷惑メールに入りにくくするため。メールには見た目を整えた本文も付ける
- 続き（0.13.2）：台帳の数（`stats`）の段階は、会員かどうかを先に見る（`find_person` と同じ判定：B で買った権利と門番の表 `member_entitlement`）。会員でない人だけを出来事の段階に分ける。`members` に会員の人数、`by_activity` に出来事だけの段階を返す。表は変えていない
- 続き（0.13.2）：「メールの送り方」の欄は、開き直したとき・画面に戻ったときに読み直し、保存では変えた欄だけを送る（承認や AI で変えた値を、開いたままの古い欄で上書きしないため）
- 続き（0.13.3）：ログインの頁で、台帳（member）にいるのに Supabase のログインの番号がまだ無い人（ポータル時代の会員）も、リンクを受け取れるようにした。頁は先に `POST /api/login/prepare` を呼び、台帳にいる人だけ番号を作る（メールは確かめ済み）。台帳にいない人には作らず、今までどおり「まだ登録されていません」

## B の便 8d で足したもの

- 名前：シアニン用の画面は Lab OS（生徒に見える名前はシアラボのまま）
- 設計図のレーンを 7 つにした：出会う・登録・温める・相談・購入・受講・紹介（お客さんの段階）
- 商品のまとまり：UTAGE の同じ商品から写した売り方（b_products の utage_product_id が同じもの）は 1 箱にたたむ。箱の名前は売り方の名前の頭の共通部分。押すと売り方が開く
- 変えた記録と元に戻す（`src/changes.js`）：メールの送り方・オプチャの招待リンク・部品の持ち主を変えたら、前と後を `b_inbound_log` に channel=change で残す。「元に戻す」で前の値を書き戻す。同じ記録は 1 回だけ。あとの変更がある記録は戻さない（あとのほうを先に戻す）。表は増やしていない
- 片付け案：企画に入っていない部品を、役目つきで常設へ入れる案（何も変えない）。当てると 1 件ずつ変えた記録に残る
- AI の道具：`get_tidy_plan`・`list_changes`（自動）、`apply_tidy`・`undo_change`（承認が要る）
- 権限の最初の値：表に行が無い道具のうち `src/guard.js` の DEFAULT_MODES にあるものは、最初に使うとき（または権限の一覧を開いたとき）にその値で表へ入る。表にある行は上書きしない。一覧に無い道具は今までどおり禁止。新しい道具のために SQL Editor に貼る手が要らなくなった

## 置き場

- Cloudflare Workers（静的ページ＋API）
- 設定の値は Cloudflare の画面の Secret に 4 つ：`SUPABASE_URL`・`SUPABASE_PUBLISHABLE_KEY`・`SUPABASE_SECRET_KEY`・`MCP_SECRET`（足りないものは `/api/health` が名前で返す）
- Supabase：`supabase/schema.sql` を SQL Editor で 1 回流す（何回流しても同じ）。表はすべて RLS 有効でブラウザから読めない

## 調べる手段

- `/api/health`：足りない設定の名前と、データベースに届くか、画像の置き場があるか（`images`）を返す
- `events`：いつ・誰に・何が起きたかが 1 件ずつ残る
- `inbound_log`：外からの呼び出し（登録・MCP）の中身と返事
- 0 件は `ok: true, count: 0`、失敗は `ok: false`（MCP では `isError: true`）

## B の便 12a で足したもの（ページ作成）

- ページの中身（HTML）は Claude が書く。Lab OS は「依頼文を出す・見る・公開する・数を見る」場所（`src/pages.js`）
  - Lab OS「ページ」→「新しく作る」：目的・ページの名前・企画・参考・材料・コメントを入れて「依頼文を出す」。出た依頼文を Claude（Chrome のサイドパネル）に貼る
  - Claude は AI の道具 `get_page_request`（依頼と書き方の決まり）を読み、`save_page_draft` で下書きを置く（版が 1 つ増える）。直すときは詳細の「依頼とコメント」から直しの依頼文を出す
  - 公開は Lab OS の詳細の「版 n を公開する」か、AI の `publish_page`（承認が要る）
- 公開の住所は会員の画面と別の `https://lp.shia2n.jp/<住所の名前>`（wrangler.jsonc の `PAGES_ORIGIN`。Cloudflare の画面で Worker にこの住所を足す）
  - この住所では、ページ・`/_lab/embed.js`・`/api/p/` の下だけを返す。シアニン用の画面・生徒の画面・ほかの API は返さない（`run_worker_first: true` で静的ファイルより先に Worker を通す）
  - Claude が書いた HTML の中の仕掛けが、lab.shia2n.jp にログインしている人の鍵に届かないようにするため
- ページの中の印（B が公開のときに中身を差し込む）
  - 申込の枠 `<div data-lab-part="form:フォームの住所の名前"></div>`（便 11a のフォーム。答えた人は台帳に入る）
  - 決済の枠 `<div data-lab-part="checkout:商品の id"></div>`（名前・価格・申し込むボタン。押すと lab の `/register?product=`）
  - ボタン `data-lab-button="名前"`。押した数を数え、コネクタのきっかけ「ページのボタンを押した」になる
- 見た・押したは表 `b_page_hits`（まだ登録していない人も端末ごとに数える）。台帳にいる人（メールのリンクから来た・その端末でフォームに答えた）は出来事 `page_viewed`（1 人 1 ページ 1 日 1 回）・`page_clicked` にも積む
- 経路：ページの住所の後ろの `?r=名前`。初めて登録したときの経路が `registered` の payload.route に残り、自動ラベル「経路:名前」になる。Lab OS「ページ」の「経路」タブで住所を作り、経路ごとの見た人・登録・買った人を見る
- 設計図：ページは「出会う」のレーンに出る。申込の枠 → フォーム、決済の枠 → 商品の線。先週の数は見た人
- 表：`supabase/b12a_pages.sql` を SQL Editor で 1 回流す（何回流しても同じ）。表 4 本（b_pages・b_page_versions・b_page_requests・b_page_hits）と、コネクタのきっかけ 2 つ
- 試験：`node --test tests/pages.test.mjs tests/pages-host.test.mjs`

## B の便 13 で足したもの（セミナーの回と知らせ）

- 表 `b_seminars`（回）と `b_seminar_notices`（回ごとの知らせ）。`supabase/b13_seminars.sql` を SQL Editor で 1 回流す。中身は `src/seminars.js`
- 回に申込のフォーム（`form_slug`）を結ぶと、そのフォームに答えた人がその回の申込者になる（出来事 `seminar_registered`）。定員を超えたら申込にしない
- 知らせは名前（`key`）で見分け、あとから足せる。いつ送るかは「開催の何分前」（空なら申込の直後・マイナスは開催のあと）。定時の処理（毎時 7 分）で、送る時刻から 3 時間のうちに、送る時刻より前に申し込んだ人へ 1 回だけ送る（`seminar_notice_sent`）
- 知らせは手続きのメール（`kind=seminar_notice`）なので、送る範囲が login のままで申込者に届く
- 申込者には自動のラベル「セミナー:題名」が付く。あとから一斉配信やステップ配信の宛先にできる
- サンクスページ（ページの目的 `thanks`）を回に結ぶと、答えたあとそこへ移る（公開中のときだけ）
- AI の道具：`list_seminars`・`get_seminar`（自動）、`set_seminar`・`set_seminar_notice`・`send_seminar_notice`（承認）
- 試験：`node --test tests/seminars.test.mjs`

## B の便 13b で足したもの（個別相談の予約・ファネル構築を上から下へ）

- 表 `b_booking_types`（予約の種類）。`supabase/b13b_booking.sql` を SQL Editor で 1 回流す。中身は `src/booking.js`
- 種類ごとに、長さ・受け付ける曜日と時間帯・何日先まで・何時間前まで・Zoom・サンクスページ・受付と前日の知らせの文を持つ
- 空きの時間は、受け付ける時間帯から、すでにある予約と Google カレンダー（設定の iCal の URL 2 つ）の予定を除いたもの
- ページに `<div data-lab-part="booking:住所の名前"></div>` を置くと、空きの時間のボタンと名前・メール・相談したいことの欄が出る（`/api/p/booking/:slug`）
- 予約は表を増やさず出来事（`consult_booked`）に積む。受付のメールはすぐ、前日の知らせは定時の処理で 1 回だけ（`consult_reminded`）
- ファネル構築の段を、上が入口・下へ進む並びにした。段の名前は 集客・リストイン・アプローチ・個別相談・オファー・受講・紹介
- AI の道具：`list_booking_types`・`get_booking_type`・`get_booking_slots`（自動）、`set_booking_type`（承認）
- 試験：`node --test tests/booking.test.mjs`

## B の便 12b で足したもの（売るページ）

- 商品に「決済のあとに移るページ」（`b_products.thanks_page_slug`）。`supabase/b12b_sale.sql` を SQL Editor で 1 回流す
- 決済が通ると、登録の画面からそのページへ移る（公開中のときだけ）。商品の画面と AI の道具 `set_product` で選ぶ
- 売るページ（目的 `sale`）と、商品から移る先のページは、ファネル構築のオファーの段に並ぶ。商品 → 移る先のページに「サンクス」の線
- 試験：`node --test tests/sale.test.mjs`

## B の便 12c で足したもの（商品管理の強化）

- 商品の欄 3 つ（`card_installments`・`failed_mail_subject`・`failed_mail_body`）。`supabase/b12c_billing.sql` を SQL Editor で 1 回流す
- カード会社の分割：単発の商品で「カードの分割払いを選べるようにする」をオンにすると、登録の画面の決済の欄がページに埋め込む形になり、回数（1・3・5・6・10・12・15・18・20・24・リボ）をお客さんが選ぶ。使える回数はカードによる
- 回数を決めた分割：`kind=installment`（毎月 `amount` 円 × `installments` 回）。UnivaPay の「回数指定の定期課金」（合計で作り 1 回あたりの金額を決める）で作り、回数が済むと UnivaPay の側で止まる
- 継続課金：商品の画面の「継続課金」タブに、契約ごとの状態・入金の回数・失敗の回数。解約は UnivaPay の定期課金を消す（戻せない）。AI の道具 `list_subscriptions`（自動）・`cancel_subscription`（承認）
- 課金が失敗した知らせが来たら、その人へメール（`kind=billing_failed`・同じ契約には 1 日 1 通まで）
- 試験：`node --test tests/billing.test.mjs`

## B の便 R1 で足したもの（公開の入口の守り）

- ロボット判定（Cloudflare Turnstile）：lp のフォーム・予約、lab のフォーム・登録。表示用の鍵 `TURNSTILE_SITE_KEY`（wrangler.jsonc）と秘密の鍵 `TURNSTILE_SECRET_KEY`（Cloudflare の Secret）の両方がそろったときだけ判定する。判定はサーバーが Cloudflare に聞き直す（`src/shield.js`）。ページの申込の枠には `/_lab/embed.js` が自動で判定の欄を出す
- 回数の上限：同じ接続元は Cloudflare の回数制限（`ratelimits` の `PUBLIC_LIMIT` 60 秒に 10 回・`HIT_LIMIT` 60 秒に 60 回）、同じ住所は受付の出来事（`registered`・`register_again`）で 10 分に 3 回・1 日に 10 回。止めた理由は `b_inbound_log` の `channel=shield`
- 外から誰でも呼べる口のエラーは種類（`error`）だけ返し、中身（`detail`）は `channel=error_detail` に残す。`/api/admin/` と `/mcp` は中身も返す
- AI の窓口の合言葉はヘッダー（`Authorization: Bearer`）だけ。住所の中の合言葉（`/mcp/合言葉`）と GET で道具を呼ぶ口（`?tool=`）は閉じた
- ページの人の印（`?u=`）に 30 日の期限。期限切れと期限の無い前の形は「知らない人」
- ログインのメール（Supabase の Send Email Hook）は、台帳にいる人とシアニンにだけ送る（`not_in_ledger`）
- 状態は `/api/health` の `shield`
- 試験：`node --test tests/shield.test.mjs`

## 便 L2：LINE のキーワードの自動応答（2026-11-06）

- 表 `b_line_replies`・`b_line_templates`（`supabase/b_line_replies.sql`）
- 有効な応答を並び順に見て、最初に合った 1 件だけ返す。返事の番号で返すので送信数を使わない
- 下書きを作るのは自動、有効にするのは承認（`set_line_reply_active`）
- 試験：`node --test tests/line-l2.test.mjs`
- 便 L3（読むだけ）：`list_line_richmenus` で LINE のリッチメニューと押せる場所の行き先を読む

## メディアの便 M1（2026-11-07）

- 表 `b_media`（`supabase/b_media.sql`）・中身は R2 の `media/`
- 画面「メディア」・AI の道具 `list_media`・`import_utage_media`・`add_media_slide`・`save_media`・`remove_media`
- 試験：`node --test tests/media.test.mjs`
- UTAGE からの写しは「写す待ち」に入れ、毎時の定時の処理が 60 個ずつ写す（進み具合は `media_import_status`）

### メディアの便 M2：共有リンク（2026-11-07・版 0.69.0-bmedialink）

- 表 b_media_links（supabase/b_media_links.sql・本番に適用済み・RLS 有効）。1 つのファイルに何本でも作れ、本ごとに止める・期限・開かれた数
- 公開の住所 /m/<24 桁>（lab.shia2n.jp と lp.shia2n.jp の両方・ログイン不要・接続元ごとに 60 秒 60 回まで）。止めた・期限切れ・無いは同じ「このリンクは開けません」
- 開かれた数は最初から読むとき（Range なし・bytes=0-）だけ足す。スライドは元の Google の住所へ送る。画像・PDF・動画・音声のほかは保存させる
- 画面：メディアの行の「共有」。道具 list_media_links・stop_media_link（自動）、create_media_link（承認）


## 契約の便 1（2026-11-12・ShiaSign）

DocuSign を解約しても、契約の作成 → 署名 → 保管 → 検索が回るようにする 1 本目。署名ページ（便 2）と期限の通知・バックアップ（便 3）はまだ無い。

- 表：`b_contracts`（契約 1 件 1 行）と `b_contract_files`（書類 1 つ 1 行）。正本は `supabase/b_contracts.sql`（本番に流し済み）
  - 顧客（member）と売上管理の契約番号は、どちらも空でよい結び
  - 書類の行は直す・消すを表の仕掛けで断る。契約も消せず「しまう」だけ（電子帳簿保存法の保存期間のため）
- 書類の中身は R2（`IMAGES`）の `contracts/<契約>/<書類>.<拡張子>`。加工せずに置き、入れたときの SHA-256 を表に持つ。毎回新しい番号なので上書きしない
- 改ざんチェック：R2 の中身のハッシュ値を計算し直して比べる。違えば `inbound_log` に `contract_file_mismatch`
- 探す：取引先（会社名・氏名・メール）の言葉・日付の範囲（締結日、無ければ開始日）・金額の範囲。組み合わせられる（電子帳簿保存法の検索の 3 つ）
- 画面：左のメニュー「顧客 › 契約」と、顧客の詳細の「契約」タブ（その人の契約だけ）。`public/js/contracts.js`
- 開く・入れる・直す・状態・しまうは全部 `inbound_log` に残す（誰が・いつ）
- MCP：`list_contracts`・`get_contract`・`create_contract`・`save_contract`・`set_contract_status`・`add_contract_doc_link`・`verify_contract_file`（自動）、`archive_contract`（承認が要る）。PDF を入れるのは画面だけ（ファイルは Naoki の手元にある）

## 契約の便 2（2026-11-12・ShiaSign）

相手が署名するページ。電子署名法第 3 条の推定効は狙わない「署名ページ（同意の記録）」（Naoki 判断 2026-11-12）。

- 流れ：契約の詳細の「署名を依頼」→ 相手に署名のリンク（期限 7 日）をメール → `/sign.html#t=…` を開いて「確認コードを送る」→ 6 桁のコード（顧客に結ばれ LINE でつながっていれば LINE、ほかはメール・10 分・5 回まで）→ PDF の全文 → 氏名と同意で署名
- 署名すると：見せた PDF をそのまま「署名済み」として入れる・署名の記録（日時・IP・端末・国・PDF の指紋・氏名・コードの道）を JSON で「締結完了証明書」に入れる・その指紋を FreeTSA（RFC 3161）へ送り、返った証明（.tsr）も入れる（取れなくても署名は止めず `tsa_error` に残す）・契約を締結済みに・相手と Naoki へ控えのメール（指紋つき）・Naoki のスマホへ通知
- 鍵（リンク・コード・署名中の画面・控えのリンク）は SHA-256 だけを表に持つ。鍵は住所の `#` のあとに載せ、サーバーの記録やほかのサイトへ渡さない
- 表：`b_contract_signs`（正本は `supabase/b_contract_signs.sql`・本番に流し済み）。`b_contract_files.source` に `shiasign` を足した
- 公開の口：`POST /api/sign/open|code|verify|pdf|submit|receipt`（接続元ごとの回数の上限を掛ける）
- MCP：`request_contract_signature`（承認・外の人にメールが届く）・`cancel_contract_signature`（自動）

## 契約の便 3（2026-11-12・ShiaSign）

- 期限：毎時の定時の処理のうち 9 時台（日本時間）だけ、締結済みの契約の終了日を見る（`src/contractlife.js` の daily）
  - 30 日前から：Naoki（b_admins）へメールとスマホの通知。契約と終了日ごとに 1 回だけ（表の一意の索引でも守る）
  - 終了日を過ぎたら：自動更新ありは同じ長さだけ延ばして「更新（自動）」、なしは「終了・解約」にして「期間満了」を履歴へ
- 画面：契約の詳細の「更新・解約」（新しい終了日で更新／解約の日で解約）と履歴。左のメニュー「契約」の右上に「まとめてダウンロード（ZIP）」
- ZIP の中：はじめに.txt・契約の台帳.csv（書類 1 つ 1 行・指紋つき）・更新と解約の履歴.csv・書類/（取引年月日_取引先_金額_種類_番号）。しまった契約も入る。90MB まで
- 表：`b_contract_history`（正本は `supabase/b_contract_history.sql`・本番に流し済み・直せない・消せない）
- MCP：`get_contract_history`・`renew_contract`・`cancel_contract`（自動）

## 録画の棚の直し（2026-12-01）

- 表は横にスクロールし、右端の「操作」の列は貼り付けていつも見える
- 一覧が届いたらすぐ描き、会員サイト・出し先の決まり・今週の確認はあとから埋める
- 詳細：上にボタン 3 つ（リンクをコピー・見る画面・文字起こしをコピー）、タブ 4 つ（概要・文字起こし・公開と共有・編集）
- 文字起こし：`GET /api/admin/recordings/transcript`（正本は zoom-to-youtube 第57版の `transcript`）。MCP：`recording_transcript`（自動）

## 調整くん（2026-12-03・版 0.93.0-bchousei）

- 調整さん風の日程調整。作る・見る・決めるはシアニン用の画面の左のメニュー「顧客 › 調整くん」（public/js/chousei.js）。主催者用の住所は /admin#chousei/<番号>（ログインした人だけ）
- 答えるのは公式サイトの 1 枚 lp.shia2n.jp/c/<token>（token は 32 桁・ログインなし・検索に載せない）。読む・答える／直すは /api/p/chousei/<token>（同じ接続元は公開の口と同じ回数の上限）、決まった日の .ics は /c/<token>/ics
- 同じ端末で直す鍵は端末だけが持ち、表には SHA-256 の形だけを置く。いたずらの回答は消さずに非表示（元に戻せる）。回答は 1 つの調整に 200 件まで
- 決めると同じ住所が決定の表示（Google カレンダー・iPhone／Outlook に追加）になる。案内文は管理の画面でコピー
- 記録：答え・直し・決定は inbound_log の channel=chousei。中身は src/chousei.js、表は supabase/b_chousei.sql（b_chousei・b_chousei_answers）
- AI の道具（0.94.0-bchouseiai・2026-12-03 Naoki OK 16:26）：list_chousei・get_chousei・create_chousei・save_chousei（自動）、decide_chousei（承認）。相手へ URL を送るのは Naoki。しまう・回答を隠すは画面だけ
- 回答のメール通知（0.95.0-bchouseimail・2026-12-05 Naoki OK）：新しい回答・編集のたびに主催者へ 1 通。調整ごとに notify（入切）と notify_to（届く先）。届く先は notify_to → 作った人のメール → メールの返信先。送るのは返事のあと（ctx.waitUntil）、記録は inbound_log の channel=chousei の kind=notify_mail。SQL は supabase/b_chousei_notify.sql
