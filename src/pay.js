// Card payments with Stripe Checkout (meant for test mode), behind the `card-payments` feature toggle.
//
// Secrets (Cloudflare → Worker → Settings → Variables and Secrets):
//   STRIPE_SECRET_KEY      sk_test_…  (never in the repo)
//   STRIPE_WEBHOOK_SECRET  whsec_…    (signing secret of the webhook endpoint /api/pay/webhook)
//
// Routes:
//   GET  /api/features                    -> { cardPayments, stripeConfigured, testMode }
//   POST /api/features  { pin, feature, on }   (master PIN only)
//   GET  /api/pay/config                  -> { enabled, test, amount, currency }
//   GET  /api/pay/list                    -> { paid: [{ name, at }] }
//   POST /api/pay/checkout { name }       -> { url }   (redirect to Stripe's hosted page)
//   GET  /api/pay/status?session=cs_…     -> { status, name }
//   POST /api/pay/webhook                 (Stripe → us, signature-verified)

import { MASTER_PIN } from "./pins.js";

export const AMOUNT_NOK = 1790;
const AMOUNT_ORE = AMOUNT_NOK * 100;
const CURRENCY = "nok";
const SIGNATURE_TOLERANCE_S = 300;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const bad = (error, status = 400) => json({ error }, status);
const enc = s => new TextEncoder().encode(s);

const store = env => env.GROUPS.get(env.GROUPS.idFromName("main"));
async function internal(env, path, { method = "GET", body } = {}) {
  const res = await store(env).fetch(`https://store/api/internal/${path}`, { method, body: body ? JSON.stringify(body) : undefined });
  return res.json();
}

const stripeReady = env => Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
const isTest = env => String(env.STRIPE_SECRET_KEY || "").startsWith("sk_test_");
async function cardPaymentsOn(env) {
  const f = await internal(env, "features");
  return Boolean(f["card-payments"]);
}

async function stripe(env, method, path, params) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
    body: params ? new URLSearchParams(params).toString() : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data.error?.message || "error"}`);
  return data;
}

const hexBytes = hex => (/^[0-9a-f]+$/i.test(hex) && hex.length % 2 === 0 ? new Uint8Array(hex.match(/../g).map(h => parseInt(h, 16))) : null);

// Stripe-Signature: "t=<unix>,v1=<hex hmac>[,v1=…]" ; HMAC-SHA256 over "<t>.<raw body>"
export async function verifyStripeSignature(raw, header, secret, nowMs = Date.now()) {
  if (!header || !secret) return false;
  let t = null; const sigs = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2).map(x => x?.trim());
    if (k === "t") t = Number(v);
    if (k === "v1" && v) sigs.push(v);
  }
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowMs / 1000 - t) > SIGNATURE_TOLERANCE_S) return false;
  const key = await crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const sig of sigs) {
    const bytes = hexBytes(sig);
    if (bytes && await crypto.subtle.verify("HMAC", key, bytes, enc(`${t}.${raw}`))) return true; // constant-time compare
  }
  return false;
}

const paidCorrectly = s => s && s.payment_status === "paid" && s.amount_total === AMOUNT_ORE && s.currency === CURRENCY;
const cleanName = v => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 60) : "");

export async function handleFeatures(req, env) {
  if (req.method === "GET") {
    return json({ cardPayments: await cardPaymentsOn(env), stripeConfigured: stripeReady(env), testMode: isTest(env) });
  }
  if (req.method === "POST") {
    const ip = req.headers.get("cf-connecting-ip") || "?";
    const rl = await internal(env, "ratelimit", { method: "POST", body: { key: `features|${ip}`, max: 10, windowMs: 15 * 60 * 1000 } });
    if (!rl.ok) return bad("Too many tries – wait 15 minutes.", 429);
    const { pin, feature, on } = await req.json().catch(() => ({}));
    if (String(pin) !== MASTER_PIN) return bad("Wrong master PIN.", 401);
    if (feature !== "card-payments") return bad("Unknown feature.");
    await internal(env, "features", { method: "PUT", body: { name: feature, on: Boolean(on) } });
    return json({ cardPayments: Boolean(on) });
  }
  return bad("not found", 404);
}

export async function handlePay(req, env, url) {
  const route = url.pathname.slice("/api/pay/".length);

  // The webhook always works (a payment started before the toggle was turned off should still be recorded).
  if (route === "webhook" && req.method === "POST") {
    const raw = await req.text();
    if (!await verifyStripeSignature(raw, req.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET)) return bad("bad signature", 400);
    const event = JSON.parse(raw);
    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) {
      const s = event.data?.object;
      if (paidCorrectly(s)) {
        await internal(env, "payments/paid", { method: "POST", body: { session: s.id, name: cleanName(s.metadata?.name), amount: s.amount_total, livemode: Boolean(s.livemode) } });
      }
    }
    return json({ received: true });
  }

  const enabled = stripeReady(env) && await cardPaymentsOn(env);
  if (route === "config" && req.method === "GET") {
    return json({ enabled, test: isTest(env), amount: AMOUNT_NOK, currency: CURRENCY.toUpperCase() });
  }
  if (!enabled) return bad("Card payments are switched off.", 404);

  if (route === "list" && req.method === "GET") return json(await internal(env, "payments/list"));

  if (route === "checkout" && req.method === "POST") {
    const ip = req.headers.get("cf-connecting-ip") || "?";
    const rl = await internal(env, "ratelimit", { method: "POST", body: { key: `checkout|${ip}`, max: 10, windowMs: 60 * 60 * 1000 } });
    if (!rl.ok) return bad("Too many payment attempts – try again later.", 429);
    const name = cleanName((await req.json().catch(() => ({}))).name);
    if (name.length < 2) return bad("Write your name first.");
    const { paid } = await internal(env, "payments/has-paid", { method: "POST", body: { name } });
    if (paid) return bad(`${name} has already paid. 🎉`, 409);
    const session = await stripe(env, "POST", "checkout/sessions", {
      mode: "payment",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": CURRENCY,
      "line_items[0][price_data][unit_amount]": String(AMOUNT_ORE),
      "line_items[0][price_data][product_data][name]": "Herman 30 – Studenterhytta",
      "metadata[name]": name,
      success_url: `${url.origin}/?paid={CHECKOUT_SESSION_ID}#info`,
      cancel_url: `${url.origin}/?paid=cancelled#info`,
    });
    await internal(env, "payments/pending", { method: "POST", body: { session: session.id, name, amount: AMOUNT_ORE, livemode: Boolean(session.livemode) } });
    return json({ url: session.url });
  }

  if (route === "status" && req.method === "GET") {
    const id = url.searchParams.get("session") || "";
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return bad("bad session");
    const row = await internal(env, `payments/session/${id}`);
    if (!row.session) return bad("unknown session", 404);
    if (row.status === "paid") return json({ status: "paid", name: row.name });
    // Webhook not here yet: ask Stripe directly (server-side, with the secret key) – still can't be faked by the browser.
    const s = await stripe(env, "GET", `checkout/sessions/${id}`);
    if (paidCorrectly(s)) {
      await internal(env, "payments/paid", { method: "POST", body: { session: id, name: row.name, amount: s.amount_total, livemode: Boolean(s.livemode) } });
      return json({ status: "paid", name: row.name });
    }
    return json({ status: s.status === "expired" ? "expired" : "pending", name: row.name });
  }

  return bad("not found", 404);
}
