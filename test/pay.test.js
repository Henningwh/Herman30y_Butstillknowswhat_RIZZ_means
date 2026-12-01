import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import worker from "../src/worker.js";
import { verifyStripeSignature, AMOUNT_NOK } from "../src/pay.js";
import { GroupStore } from "../src/store.js";
import { fakeCtx } from "./helpers.js";

const WHSEC = "whsec_test123";
let env, stripeCalls, sessions;
const ctx = { waitUntil() {} };
const call = (path, init = {}) => worker.fetch(new Request("https://site.example" + path, init), env, ctx);
const post = (path, body, headers = {}) => call(path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "9.9.9.9", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const sign = (raw, t = Math.floor(Date.now() / 1000), secret = WHSEC) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
const turnOn = () => post("/api/features", { pin: "2244", feature: "card-payments", on: true });

beforeEach(() => {
  const store = new GroupStore(fakeCtx(), {});
  env = { STRIPE_SECRET_KEY: "sk_test_abc", STRIPE_WEBHOOK_SECRET: WHSEC, GROUPS: { idFromName: () => "x", get: () => ({ fetch: (u, i) => store.fetch(u instanceof Request ? u : new Request(u, i)) }) },
          ASSETS: { fetch: () => new Response("static") } };
  stripeCalls = []; sessions = {};
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    if (url.startsWith("https://store/")) return env.GROUPS.get().fetch(new Request(url, init));
    if (url === "https://api.stripe.com/v1/checkout/sessions" && init.method === "POST") {
      const p = new URLSearchParams(init.body); stripeCalls.push(p);
      const id = "cs_test_" + (Object.keys(sessions).length + 1);
      sessions[id] = { id, url: "https://checkout.stripe.com/c/pay/" + id, livemode: false, payment_status: "unpaid", status: "open",
                       amount_total: Number(p.get("line_items[0][price_data][unit_amount]")), currency: p.get("line_items[0][price_data][currency]"),
                       metadata: { name: p.get("metadata[name]") } };
      return Response.json(sessions[id]);
    }
    const m = url.match(/checkout\/sessions\/(cs_test_\w+)$/);
    if (m) return Response.json(sessions[m[1]]);
    return new Response("?", { status: 500 });
  };
});

test("signature check accepts Stripe's format and rejects tampering and old timestamps", async () => {
  const raw = '{"id":"evt_1"}';
  assert.equal(await verifyStripeSignature(raw, sign(raw), WHSEC), true);
  assert.equal(await verifyStripeSignature(raw + " ", sign(raw), WHSEC), false);
  assert.equal(await verifyStripeSignature(raw, sign(raw, undefined, "whsec_other"), WHSEC), false);
  assert.equal(await verifyStripeSignature(raw, sign(raw, Math.floor(Date.now() / 1000) - 3600), WHSEC), false);
  assert.equal(await verifyStripeSignature(raw, "", WHSEC), false);
});

test("feature toggle ships off, and only the master PIN flips it", async () => {
  assert.equal((await (await call("/api/pay/config")).json()).enabled, false);
  assert.equal((await post("/api/pay/checkout", { name: "Kari" })).status, 404);
  assert.equal((await post("/api/features", { pin: "9013", feature: "card-payments", on: true })).status, 401);
  assert.equal((await turnOn()).status, 200);
  const cfg = await (await call("/api/pay/config")).json();
  assert.deepEqual(cfg, { enabled: true, test: true, amount: 1790, currency: "NOK" });
});

test("stays hidden without Stripe keys even when toggled on", async () => {
  await turnOn();
  delete env.STRIPE_SECRET_KEY;
  assert.equal((await (await call("/api/pay/config")).json()).enabled, false);
});

test("checkout charges the fixed server-side amount and returns Stripe's hosted page", async () => {
  await turnOn();
  const { url } = await (await post("/api/pay/checkout", { name: "  Kari   Nordmann ", amount: 1 })).json();
  assert.match(url, /^https:\/\/checkout\.stripe\.com\//);
  const p = stripeCalls[0];
  assert.equal(p.get("line_items[0][price_data][unit_amount]"), String(AMOUNT_NOK * 100));
  assert.equal(p.get("line_items[0][price_data][currency]"), "nok");
  assert.equal(p.get("metadata[name]"), "Kari Nordmann");
  assert.equal(p.get("success_url"), "https://site.example/?paid={CHECKOUT_SESSION_ID}#info");
});

test("a payment only counts after a correctly signed webhook", async () => {
  await turnOn();
  await post("/api/pay/checkout", { name: "Kari" });
  const event = raw => JSON.stringify({ type: "checkout.session.completed", data: { object: { ...sessions.cs_test_1, payment_status: "paid", ...raw } } });
  const forged = event({});
  assert.equal((await post("/api/pay/webhook", forged, { "stripe-signature": sign(forged, undefined, "whsec_wrong") })).status, 400);
  assert.deepEqual((await (await call("/api/pay/list")).json()).paid, []);
  const wrongAmount = event({ amount_total: 100 });
  await post("/api/pay/webhook", wrongAmount, { "stripe-signature": sign(wrongAmount) });
  assert.deepEqual((await (await call("/api/pay/list")).json()).paid, []);
  const good = event({});
  assert.equal((await post("/api/pay/webhook", good, { "stripe-signature": sign(good) })).status, 200);
  assert.deepEqual((await (await call("/api/pay/list")).json()).paid.map(p => p.name), ["Kari"]);
  assert.equal((await post("/api/pay/checkout", { name: "kari" })).status, 409, "same name can't pay twice");
});

test("status asks Stripe directly when the webhook hasn't arrived yet", async () => {
  await turnOn();
  await post("/api/pay/checkout", { name: "Ola" });
  assert.equal((await (await call("/api/pay/status?session=cs_test_1")).json()).status, "pending");
  sessions.cs_test_1.payment_status = "paid";
  assert.deepEqual(await (await call("/api/pay/status?session=cs_test_1")).json(), { status: "paid", name: "Ola" });
  assert.equal((await call("/api/pay/status?session=cs_test_999")).status, 404);
  assert.equal((await call("/api/pay/status?session=<script>")).status, 400);
});
