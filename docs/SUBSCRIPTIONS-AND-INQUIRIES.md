# AllHospital subscriptions and public customer requests

## Pilot service prices (not market-tested)
- Profile Setup: INR 2,999 one-time / USD 79 one-time.
- Presence Care: INR 1,499 monthly / INR 14,990 annual; USD 49 monthly / USD 490 annual.
- Website & Directory Care: INR 4,999 monthly / INR 49,990 annual; USD 149 monthly / USD 1,490 annual.
- Healthcare Network: from INR 14,999 monthly / INR 149,990 annual; from USD 499 monthly / USD 4,990 annual.
- Annual prices equal ten monthly instalments for twelve months of service. Tax and exact scope are confirmed before invoicing.
- These are proposal prices for pilot validation; not market-tested guarantees.

## Public customer journeys
1. Plans & services: /subscriptions/ presents one-time, monthly and annual plans and accepts organisation requests.
2. Status lookup: the customer enters the request/cancellation/privacy reference and the same business email used for the request.
3. Cancellation: a subscriber enters the subscription code and billing email, then submits a reason. An authorised admin reviews it; approval stops future manual renewals at the paid-period end.
4. Hospital claim/correction: /listing-claim/ accepts organisation-level claims and factual corrections. Submission is not independent verification.
5. Privacy rights: /privacy/ accepts access/correction/deletion/other requests for business contact records.
6. Admin management: /admin/requests/ is a noindex portal page; the private console is a separate Cloudflare Worker protected by Cloudflare Access and an exact-email allowlist. The admin Worker also verifies the Access identity server-side.

## Payment flow
- A plan form is an enquiry/request, not checkout. No money is collected by the website.
- An authorised operator checks the organisation, agrees scope and issues an invoice with the correct legal seller and verified beneficiary.
- The customer pays by bank transfer or a bank-approved merchant UPI route shown on that invoice.
- Subscription activation and renewal require the owner to confirm actual cleared credit in the receiving bank account and enter the invoice and payment references in the admin console.
- Monthly/annual renewals are manual. No card processor, payment gateway, tokenisation, UPI AutoPay, automatic debit or automatic renewal is configured.
- A cancellation request is reviewed. Approval marks the subscription to stop at its paid-through date. Refunds remain subject to the accepted written scope and applicable law.
- Payment never grants a Verified badge, paid ranking, clinical endorsement, patient referrals or guaranteed search position.
- International activation/renewal is blocked unless the receiving bank and adviser confirm inward-remittance compliance, documents and charges. ALLOW_INTL_PAYMENTS is not enabled.

## Technical implementation
- Public request intake and lifecycle API: Cloudflare Worker allhospital-public-requests.
- Private records: existing Cloudflare D1 database allhospital-directory; no separate competing subscription database is used.
- Migration migrations/0003_subscription_admin_lifecycle.sql adds invoice/payment references, subscription codes, cancellation requests, privacy requests and audit-event rows. Existing hospital and listing records are not deleted or replaced.
- Public routes: POST /api/public-requests, POST /api/request-status, POST /api/cancel-subscription and POST /api/privacy-request. Admin read/write APIs exist only on the separate Access-protected Worker.
- Admin access requires Cloudflare Access with an exact-email Allow policy and a server-side ADMIN_EMAIL secret binding. The public Worker has no admin CRUD routes.
- Public anti-abuse controls: same-origin allowlist, field/size validation, honeypot, daily hashed network limit, per-email submission limit, prepared SQL statements and Cache-Control: no-store. Turnstile is not implemented/enabled.

## What remains an operational responsibility
- Confirm legal seller name, bank account type, merchant UPI eligibility/charges, invoice numbering, GST/tax and refund treatment with the bank/CA before accepting the first live payment.
- Owner must monitor the admin console and manually respond to request emails, issue invoices, reconcile bank credit, send receipts/subscription references, perform renewals and handle cancellation/privacy requests.
- No automatic email/CRM notification is configured.
- No customer request has been submitted as a test record in the production database; do not create fake leads in production.
- End-to-end form POST and admin-authenticated flows must be verified with an authorised test submission before opening the service to customers.
- This document is an implementation record, not legal advice. Review privacy/consumer/service terms for each country before selling there.


## Private admin and payment controls

The private console is a distinct Cloudflare Worker protected by Cloudflare Access and exact-email allowlisting. It can review requests, issue/record invoices, activate one-time work or a monthly/annual subscription after cleared bank credit, renew, schedule cancellation at the end of the paid period, and resolve cancellation/privacy requests. A generic edit cannot mark an invoice paid. International activation and renewal are blocked until inward-remittance and tax arrangements are confirmed. The console and its APIs are served from the same protected Worker origin; the static public directory does not contain customer records.

- Public request intake does not expose admin lists or actions; the admin CRUD API is on a separate Access-protected Worker with server-side identity verification.


## Editorial transparency

The public site distinguishes source-listed data from a documented Verified review and promotional Featured placement. Current national source limits, the 34-label live coverage gap and the 280 unverified historical Madhya Pradesh profiles are stated on the Data Sources and Methodology pages. The directory does not claim a clinical quality ranking or complete national census.


## Razorpay checkout and recurring subscriptions — 26 December 2026

### Implemented in the checkout branch (not yet production enabled)
- Public checkout start, one-time Razorpay Orders, monthly/yearly Razorpay Subscriptions and a customer retry flow.
- One-time checkout creates an INR order on the server; the customer pays in Razorpay Standard Checkout; the Worker checks the HMAC signature and fetches the payment before activation.
- Monthly/yearly checkout creates a Razorpay Plan and Subscription on the server. The customer gives separate recurring mandate consent; a mandate/authentication event does not itself activate the paid service. Activation follows a captured plan payment verified by the server/webhook.
- Signed webhook endpoint: `POST /api/razorpay/webhook`. It verifies the raw request body using `X-Razorpay-Signature`, uses `x-razorpay-event-id` for duplicate detection, and handles one-time paid, subscription charge/status, failure and cancellation events.
- D1 tables: `razorpay_plans`, `payment_orders`, `payment_webhook_events`, and immutable `payment_transactions`. Each captured provider payment ID is unique to prevent duplicate fulfilment; recurring charge history is preserved.
- Customer request-status lookup displays gateway state and recent captured payment IDs. The private Access-protected admin dashboard includes transaction history and schedules provider-side subscription cancellation at paid-period end.
- Recurring mandate duration is bounded to a maximum of 30 years: 1200 monthly charges or 30 annual charges.

### Pricing and payment boundaries
- India/INR online checkout only. USD and other countries remain manual quotation requests.
- The gateway fee is charged by Razorpay, not AllHospital; no separate AllHospital monthly gateway plan is configured. Razorpay's current public list price is 2% + applicable GST per successful domestic transaction and zero setup/AMC, subject to account-specific offers/eligibility. Review the Razorpay Dashboard before going live.
- UPI AutoPay general mandate ceiling is ₹15,000 per transaction. Above that, customers may need an eligible card or e-mandate and the merchant's Razorpay Subscriptions settings must have supported methods enabled.
- Live key IDs are detected by their `rzp_live_` prefix. Live charge creation is blocked unless server-side flags confirm merchant live enablement, legal seller details and tax review.
- Keys/secrets are not in source code, HTML, GitHub or Notion. They must be added as Cloudflare Worker secrets to both the public request and admin Workers.
- Payment success only activates a managed service order. Delivery of profile setup/listing/website maintenance remains an AllHospital operations task; there is no self-service clinical product or patient portal.

### Not yet configured or verified
- No Razorpay merchant API credentials have been added. No real or test payment was attempted. No charge can be taken until the merchant supplies Test/Live API keys and webhook secret.
- Razorpay Dashboard must enable Subscriptions and configure the webhook URL `https://allhospital-public-requests.avnishahirwar.workers.dev/api/razorpay/webhook` with the order, payment and subscription events.
- Test-mode end-to-end order, mandate, successful charge, failed charge, duplicate webhook, cancellation and refund reconciliation remain to be executed using merchant-owned test credentials.
- Live-mode activation must remain disabled until Razorpay KYC, legal seller identity, settlement bank account, tax/GST treatment, invoice and refund/cancellation terms are confirmed.
- The current Vercel production deployment quota has previously blocked new production deploys. The checkout branch must pass CI and then be merged/deployed when the existing free quota is available; no paid upgrade is authorised.


## Razorpay and protected admin deployment status — 26 December 2026, verified 11:20 IST

This dated status supersedes the earlier “Razorpay is being added / not deployed” wording above.

### Deployed

- GitHub main includes Razorpay checkout and recurring billing at commit `d98c6105d2fb542403d01c7448f002eae771458e`. GitHub validation, build and GitHub Pages deployment checks completed successfully.
- Vercel production deployment `dpl_CTCPyKjPAE8n2Jk5iQPS35fc8Y2n` is READY and was promoted to the canonical alias `https://allhospital.vercel.app/`. The live `/subscriptions/` page was fetched after promotion and contains the Razorpay checkout explanation, recurring-payment consent and subscription request/status forms.
- The production `/api/health` endpoint responds successfully and confirms the D1 connection. Current live result: `paymentMode=manual_fallback`, `automaticCharges=false`, `webhookConfigured=false`, `onlineCurrency=INR`.
- Cloudflare Worker `allhospital-public-requests` was updated from the main-branch source (version `96ef1970-7fec-4ee8-9027-2df4f15b4fcb`) with the same D1 binding. It handles public requests, customer status/cancellation/privacy, Razorpay checkout start/verify and signed webhook intake. It contains no admin list/update routes.
- Cloudflare Worker `allhospital-admin` was updated from the main-branch source (version `f4837b22-c694-48ce-9c5c-d5dea536a094`) with the same D1 binding and payment transaction history.
- The separate Cloudflare Access application `AllHospital Private Admin` remains enabled for `allhospital-admin.avnishahirwar.workers.dev`, with an exact owner-email Allow rule and a one-hour session. The Admin Worker independently verifies the Access identity against its server-side `ADMIN_EMAIL` secret. The actual interactive owner OTP/sign-in and dashboard session have not yet been completed in this environment.

### Payment readiness — not live yet

- D1 migrations 0004 and 0005 are applied. Tables `razorpay_plans`, `payment_orders`, `payment_webhook_events` and `payment_transactions` exist alongside the existing request/subscription tables.
- Current aggregate D1 counts at verification: `payment_orders=0`, `payment_transactions=0`, `payment_webhook_events=0`, `razorpay_plans=0`, `subscription_requests=0`, `hospital_subscriptions=0`. No test or live payment has been attempted.
- Cloudflare public Worker secret inventory currently does not include `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET`. No merchant keys or webhook secret have been supplied/configured. Therefore the checkout API intentionally returns a not-configured/manual fallback state and cannot take a payment.
- The frontend is live but is not a claim that payment processing is live. Never describe the gateway as accepting money until the live health endpoint reports the configured state and a complete test-mode flow has been reconciled.
- Only the public request Worker needs Razorpay API keys and webhook secret in its Cloudflare Worker Secrets. The Admin Worker needs only its existing Access identity secret; it reads the private payment ledger and does not need Razorpay API credentials.
- Test first: add Razorpay test Key ID, Key Secret and Webhook Secret as Cloudflare secrets on `allhospital-public-requests`; configure the Razorpay webhook URL `https://allhospital-public-requests.avnishahirwar.workers.dev/api/razorpay/webhook`; subscribe to `order.paid`, `payment.failed`, `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.paused`, `subscription.resumed`, `subscription.halted`, `subscription.cancelled` and `subscription.completed`; then verify checkout, captured ledger rows, duplicate-event idempotency, failed payment and cancellation.
- Live mode remains blocked until the merchant has completed Razorpay KYC, confirmed legal seller/beneficiary, settlement bank account, GST/tax handling, invoices and refund/cancellation policy, then explicitly enables the live key and server-side live confirmation flags. USD/international checkout remains disabled.
- No paid Cloudflare/Vercel plan was activated. Existing production directory pages and hospital data were not removed or rewritten.

### Operator URLs

- Customer subscription page: `https://allhospital.vercel.app/subscriptions/`
- Customer request status: on the subscription page, use the request reference and same billing email.
- Admin portal link: `https://allhospital.vercel.app/admin/requests/`
- Direct Access-protected Admin Worker: `https://allhospital-admin.avnishahirwar.workers.dev/`


## Manual fallback compatibility — 26 December 2026

The public plan request API permits monthly/annual organisation requests without Razorpay mandate consent while gateway credentials are absent. Such requests are saved for manual invoice handling only and create no automatic charge. If Razorpay credentials later become configured, a separate explicit Razorpay recurring mandate consent is required at online checkout before a recurring provider subscription can be created. The generic privacy/request consent is not reused as a payment mandate.
