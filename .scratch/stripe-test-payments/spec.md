# Spec: Stripe test-mode card payments

Status: done (shipped behind the card-payments toggle, off by default)

## Problem Statement

The trip is paid with Vipps person-to-person, which needs no code. We want a real card-payment flow on the site as a learning project, without paying fees or moving real money.

## Solution

A "Pay by card (TEST)" option in the Practical pane using Stripe test mode. A guest enters their name and is sent to Stripe's hosted Checkout page for a fixed amount (NOK 1790, the trip price). After paying with a Stripe test card they return to the site, see a confirmation, and appear on a public "Has paid" list. The real payment for the trip stays on Vipps.

## User Stories

1. As a guest, I want to enter my name and pay by card, so that I can try the card flow.
2. As a guest, I want a clear TEST banner with the test card number, so that I never think real money is moving.
3. As a guest, I want a confirmation when I'm back on the site, so that I know it worked.
4. As a guest, I want to see who has paid, so that the group knows who is done.
5. As a guest, I want to be told if my name has already paid, so that I don't pay twice.
6. As the organiser, I want the amount fixed on the server, so that nobody can pay a different amount by editing the page.
7. As the organiser, I want a payment counted only when Stripe confirms it, so that the paid list can't be faked.
8. As the organiser, I want the card option hidden until the Stripe keys are configured, so that the site never shows a broken button.
9. As the organiser, I want card payments behind a feature toggle that ships switched off, so that I can release the code and turn it on (or off again) without a deploy.
10. As the organiser, I want only the master PIN to flip the toggle, so that committee admins can't switch payments on.

## Implementation Decisions

- Stripe Checkout (hosted page); the site never sees card data.
- The Worker creates Checkout Sessions with the secret key (Cloudflare secret `STRIPE_SECRET_KEY`); amount and currency are server-side constants (NOK 1790).
- A payment is marked paid only (a) by a `checkout.session.completed` webhook whose `Stripe-Signature` verifies against `STRIPE_WEBHOOK_SECRET` (HMAC-SHA256, 5-minute tolerance), or (b) when the return page asks for status and the Worker retrieves the session from Stripe's API and it reports `payment_status = paid`.
- Payments are stored in the existing Durable Object; only names and paid status are ever shown publicly.
- Checkout creation is rate-limited per IP.
- Feature toggle `card-payments` is stored in the Durable Object, defaults to off, and is flipped on a small toggle page with the master PIN. When off, the UI is hidden and every `/api/pay/*` route except the webhook refuses (the webhook still records payments that were already started).

## Testing Decisions

- Test external behaviour of the Worker's `/api/pay/*` routes with Stripe's HTTP API faked, the same way the playlist reader is tested.
- Signature verification is tested with real HMAC signatures (valid, tampered, expired).

## Out of Scope

- Live mode / real money, refunds, receipts by email, Vipps through Stripe.

## Further Notes

Amount matches the real trip price, NOK 1,790.
