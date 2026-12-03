// 調整くん（2026-12-03）：公式サイトの住所（lp.shia2n.jp）で答える 1 枚が開き、答えられる。会員の住所（lab）では開かない
// 走らせ方：node --test tests/chousei-host.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeStore } from "./fake-store.mjs";
import worker from "../src/index.js";

const s = fakeStore();
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(typeof input === "string" ? input : input.url);
  if (u.hostname !== "db.example") return realFetch(input, init);
  const pq = decodeURIComponent(u.pathname.replace(/^[/]rest[/]v1[/]/, "")) + u.search;
  const prefer = (init.headers && (init.headers.prefer || init.headers.Prefer)) || "";
  const body = init.body ? JSON.parse(init.body) : undefined;
  const out = await s.db({}, init.method || "GET", pq, body, prefer);
  return new Response(out == null ? "" : JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
};
let assetCalls = [];
const env = {
  SUPABASE_URL: "https://db.example", SUPABASE_PUBLISHABLE_KEY: "pk", SUPABASE_SECRET_KEY: "sk", MCP_SECRET: "test-secret",
  B_SUPABASE_URL: "https://db.example", B_SUPABASE_PUBLISHABLE_KEY: "pk", B_SUPABASE_SECRET_KEY: "sk",
  PUBLIC_ORIGIN: "https://lab.shia2n.jp", PAGES_ORIGIN: "https://lp.shia2n.jp",
  ASSETS: { fetch: async (req) => { assetCalls.push(new URL(req.url).pathname); return new Response("ASSET", { status: 200 }); } },
};
const call = (url, init) => worker.fetch(new Request(url, init), env, { waitUntil() {} });
const ID = "77777777-7777-4777-8777-777777777777", TK = "0123456789abcdef0123456789abcdef";
s.table("b_chousei").push({ id: ID, token: TK, title: "12 月の打ち合わせ", memo: "", options: [{ id: "o1", label: "12/10(水) 19:00" }, { id: "o2", label: "12/11(木) 10:00" }], deadline: null, minutes: 60, note: "", decided_option: null, archived: false, created_at: "2026-12-03T05:00:00Z" });

test("lp の /c/<token> は答える 1 枚（検索に載せない）。知らない token と lab の住所では開かない", async () => {
  let r = await call(`https://lp.shia2n.jp/c/${TK}`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("x-robots-tag") || "", /noindex/);
  const t = await r.text();
  assert.match(t, /12 月の打ち合わせ｜日程調整/);
  r = await call(`https://lp.shia2n.jp/c/${"f".repeat(32)}`);
  assert.equal(r.status, 404);
  r = await call(`https://lp.shia2n.jp/c/short`);
  assert.equal(r.status, 404);
  assetCalls = [];
  r = await call(`https://lab.shia2n.jp/api/p/chousei/${TK}`);
  assert.notEqual(r.status, 200);
});

test("lp の /api/p/chousei/<token>：読む・答える・決定のあとは .ics が出る", async () => {
  let r = await call(`https://lp.shia2n.jp/api/p/chousei/${TK}`);
  assert.equal(r.status, 200);
  const v = await r.json();
  assert.equal(v.options.length, 2);
  r = await call(`https://lp.shia2n.jp/api/p/chousei/${TK}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "佐藤", marks: { o1: "o", o2: "x" } }) });
  assert.equal(r.status, 200);
  const a = await r.json();
  assert.match(a.edit_key, /^[0-9a-f]{32}$/);
  r = await call(`https://lp.shia2n.jp/api/p/chousei/${TK}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "x", marks: { o1: "o", o2: "o" }, answer_id: a.answer_id, edit_key: "1".repeat(32) }) });
  assert.equal(r.status, 403);
  r = await call(`https://lp.shia2n.jp/c/${TK}/ics`);
  assert.equal(r.status, 404, "決まる前は無い");
  s.table("b_chousei")[0].decided_option = "o1";
  r = await call(`https://lp.shia2n.jp/c/${TK}/ics`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/calendar/);
  assert.match(await r.text(), /DTSTART:20261210T100000Z/);
  r = await call(`https://lp.shia2n.jp/api/p/chousei/${TK}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "遅れた人", marks: { o1: "o", o2: "o" } }) });
  assert.equal(r.status, 409);
});
