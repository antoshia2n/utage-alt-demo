// 2026-12-01：個別相談の予約 → コンサルマネージャーの一覧（ic_persons）へ足す。表は tests/fake-store.mjs の真似。
// 走らせ方：node --test tests/consultsync.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeStore } from "./fake-store.mjs";
import { makeConsultSync, icDates, icRow } from "../src/consultsync.js";
import { makeBooking, AFTER_ACTIONS } from "../src/booking.js";

const env = { B_STORE: true };
const JST = 9 * 3600e3;
const jst = (s) => new Date(Date.parse(s.replace(" ", "T") + ":00Z") - JST).toISOString();

function setupSync() {
  const st = fakeStore();
  const logs = [];
  const logInbound = async (e, channel, request, response, status) => {
    logs.push({ channel, request, response, status });
    await st.db(e, "POST", "inbound_log", [{ channel, request, response, status, at: new Date().toISOString() }], "return=minimal");
  };
  return { st, logs, sync: makeConsultSync({ db: st.db, logInbound }) };
}

test("初回日付と月は日本時間で数え、月は 0 始まり（12 月＝11）", () => {
  assert.deepEqual(icDates("2026-12-01T07:00:00.000Z"), { first_date: "2026-12-01", month_joined: 11 });
  // 日本時間の 1/1 0:30 は UTC では 12/31
  assert.deepEqual(icDates("2026-12-31T15:30:00.000Z"), { first_date: "2027-01-01", month_joined: 0 });
});

test("入れる値：状態 ZOOM予定・経由 マーケくん。名前が空ならメールの頭", () => {
  const r = icRow({ name: "", email: "a.b@example.com", slot: "2026-12-10T11:00:00.000Z" });
  assert.equal(r.name, "a.b"); assert.equal(r.status, "ZOOM予定"); assert.equal(r.source, "マーケくん");
  assert.equal(r.first_date, "2026-12-10"); assert.equal(r.month_joined, 11);
});

test("足す → 同じメール（大文字小文字ちがい）なら足さない → 結果が予約ごとに読める", async () => {
  const { st, sync } = setupSync();
  const a = await sync.add(env, { customer_id: "c1", name: "試し", email: "Test@Example.com", slot: "2026-12-10T11:00:00.000Z", type_slug: "consult-30" });
  assert.equal(a.result, "added");
  assert.equal(st.table("ic_persons").length, 1);
  assert.equal(st.table("ic_persons")[0].email, "test@example.com");
  const b = await sync.add(env, { customer_id: "c1", name: "試し", email: "test@example.com", slot: "2026-12-11T11:00:00.000Z" });
  assert.equal(b.result, "exists"); assert.equal(b.id, a.id);
  assert.equal(st.table("ic_persons").length, 1, "二重にしない");
  const map = await sync.results(env);
  assert.equal(map["c1|2026-12-10T11:00:00.000Z"].result, "added");
  assert.equal(map["c1|2026-12-11T11:00:00.000Z"].result, "exists");
});

test("手で足した人（しまった人も含む）がいれば足さない", async () => {
  const { st, sync } = setupSync();
  st.table("ic_persons").push({ id: "x1", name: "ツキ", email: "im.tuki@example.com", archived: true });
  const r = await sync.add(env, { customer_id: "c2", name: "橘", email: "im.tuki@example.com", slot: "2026-12-01T07:00:00.000Z" });
  assert.deepEqual(r, { result: "exists", id: "x1" });
});

test("ilike の _ で別のメールに当たっても、同じメールでなければ足す", async () => {
  const { st, sync } = setupSync();
  st.table("ic_persons").push({ id: "x2", name: "別の人", email: "aXb@example.com" });
  const r = await sync.add(env, { customer_id: "c3", name: "下線", email: "a_b@example.com", slot: "2026-12-01T07:00:00.000Z" });
  assert.equal(r.result, "added");
});

test("メールが無い・表に書けないときは failed と理由を残し、投げない", async () => {
  const { logs, sync } = setupSync();
  assert.deepEqual(await sync.add(env, { customer_id: "c4", name: "x", email: "", slot: "2026-12-01T07:00:00.000Z" }), { result: "failed", reason: "no_email" });
  const broken = makeConsultSync({ db: async () => { throw new Error("permission denied"); }, logInbound: async (e, ch, q, r) => logs.push({ ch, r }) });
  const r = await broken.add(env, { customer_id: "c5", name: "x", email: "x@example.com", slot: "2026-12-01T07:00:00.000Z" });
  assert.equal(r.result, "failed"); assert.match(r.reason, /permission denied/);
  assert.equal(logs.at(-1).r.result, "failed");
});

// 一般公開の予約から呼ばれること（今まで書く先は会員の予約だけだった）
test("一般公開の予約：スイッチが入っていれば、名前とメールつきで書く先が呼ばれる。入っていなければ呼ばない", async () => {
  assert.ok(AFTER_ACTIONS.includes("ic_person"));
  const st = fakeStore();
  const after = [];
  let seq = 0;
  const addEvent = async (e, cid, type, payload, actor = "site") => (await st.db(e, "POST", "events", [{ customer_id: cid, type, payload, actor }], "return=representation"))[0];
  const registerPerson = async (e, b) => {
    let p = st.table("customers").find((x) => x.email === b.email);
    if (!p) { p = { id: `0000000${++seq}-0000-4000-8000-000000000000`.slice(-36), email: b.email, name: b.name || "" }; st.table("customers").push(p); }
    return { ok: true, id: p.id, is_new: true };
  };
  const bk = makeBooking({ db: st.db, addEvent, logInbound: async () => {}, bin3: { async sendMail() { return { result: "sent" }; } }, registerPerson,
    busyBetween: async () => ({ state: "ok", busy: [] }), pagesOrigin: () => "", afterBooked: async (e, id, acts, ev) => { after.push({ id, acts, ev }); return { ic_person: { result: "added" } }; } });
  const made = await bk.set(env, { title: "AI活用コンサル", slug: "ai-consult", weekdays: [0, 1, 2, 3, 4, 5, 6], times: "10:00-22:00", min_notice_hours: 0, avoid_calendar: false }, "mcp");
  assert.equal(made.ok, true);
  assert.deepEqual(made.type.after_actions, ["ic_person"], "新しく作る一般公開のメニューは最初からオン");
  const slots = (await bk.publicSlots(env, "ai-consult")).slots;
  const slot = (slots[0] || {}).slot || slots[0];
  const r = await bk.book(env, "ai-consult", { slot, email: "new@example.com", name: "新しい人", consent: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(after.length, 1);
  assert.deepEqual(after[0].acts, ["ic_person"]);
  assert.equal(after[0].ev.email, "new@example.com"); assert.equal(after[0].ev.name, "新しい人"); assert.equal(after[0].ev.type_slug, "ai-consult");
  // スイッチを切る
  await bk.set(env, { id: made.type.id, after_actions: [] }, "mcp");
  const slot2 = (await bk.publicSlots(env, "ai-consult")).slots.map((x) => x.slot || x).find((s) => s !== slot);
  await bk.book(env, "ai-consult", { slot: slot2, email: "other@example.com", name: "別の人", consent: true });
  assert.equal(after.length, 1, "オフのメニューでは呼ばない");
  // 会員のメニューは省いても入らない
  const mem = await bk.set(env, { title: "会員", slug: "mem-consult", audience: "member", entitlements: ["shiarabo_basic"] }, "mcp");
  assert.deepEqual(mem.type.after_actions || [], []);
});
