# AllHospital security model

## Architecture
- Public directory: static website on Vercel; it contains public source-attributed facility information, not customer records.
- Public request API: Cloudflare Worker `allhospital-public-requests` bound to the private AllHospital D1 database.
- Private operations: separate Cloudflare Worker `allhospital-admin`, protected by an exact-email Cloudflare Access Allow policy and a one-hour session.
- The admin Worker independently checks the verified Access identity against its server-side `ADMIN_EMAIL` secret binding. The browser holds no admin bearer token or password.
- The public request Worker does not expose admin list, invoice, activation or renewal endpoints.

## Request-path controls
- Exact same-origin allowlist; bounded request bodies and field lengths; email/phone validation; HTTPS-only public listing URLs; honeypot.
- Daily SHA-256 network-hash rate limit and per-email rate limit. The raw client IP is not written to the AllHospital request tables; hosting providers may still process connection metadata.
- Prepared SQL statements with bound values.
- API responses use `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.
- Admin APIs require Cloudflare Access identity and same-origin state-changing requests. Private data is not placed in the static site or sitemap.
- Admin state changes are written to a D1 audit/event table. Record rendering uses DOM text nodes rather than injecting submitted customer values as HTML.

## Payment controls
- The generic request editor cannot mark a request paid.
- Activation and renewal require an invoice reference, bank/payment reference and explicit operator confirmation that cleared credit is visible in the receiving account.
- No card gateway, card tokenisation, automatic charge, UPI AutoPay, recurring debit, automated refund or automatic renewal is configured.
- International activation and renewal remain disabled pending receiving-bank, tax and compliance review.
- Payment never creates a Verified badge, paid ranking, clinical endorsement or patient-referral guarantee.

## Data boundaries
- Customer request data is organisation/business contact information only. The forms do not accept patient records, diagnosis, treatment information, identity documents, card information, UPI PINs or OTPs.
- Public hospital records remain source-listed/unverified unless a separate evidence review is completed.
- The 280 historical Madhya Pradesh profiles are unverified. Current empanelment and operation are not rechecked.
- Turnstile is not enabled; do not claim a managed CAPTCHA is active.

## Operational limitations
- No automated email notification, invoice generation, payment webhook, bank reconciliation, recurring debit or renewal scheduler is configured. The operator must check the Admin Console and respond manually.
- Keep Worker secrets in Cloudflare only. Do not commit or copy them into GitHub, HTML, Notion, support tickets or chat.
- Confirm legal seller identity, privacy contact, retention schedule, invoice/tax treatment and cancellation/refund terms before accepting live orders.
- Review country-specific privacy and consumer rules before international expansion.
- An authenticated owner browser session and real end-to-end form/admin test are still required before public launch is described as fully verified.


## Razorpay integration controls — 26 December 2026
- Checkout secrets are server-side Cloudflare Worker secrets only. Public browser code receives only the public Razorpay Key ID and never receives the Key Secret or webhook secret.
- One-time payments require a server-created order, server-side payment-signature verification, and a fetched/captured payment whose order ID, amount and currency match the saved request.
- Recurring plans require separately recorded customer consent. The Worker verifies the checkout signature; a mandate authentication event alone never activates the managed service. Captured subscription payments activate/renew service periods.
- Webhooks are verified from the exact raw request body using `X-Razorpay-Signature`; duplicate deliveries are checked using the unique `x-razorpay-event-id`. Captured payments are stored in a separate immutable ledger with a unique provider payment ID.
- Live payments require a `rzp_live_` key plus server-side `RAZORPAY_LIVE_ENABLED`, `BILLING_LEGAL_SELLER_CONFIRMED` and `BILLING_TAX_CONFIRMED` flags. Those flags must not be enabled until the merchant account, legal seller and tax information are reviewed.
- International payment is blocked. Monthly/yearly mandates are only created in INR, with the customer approving the provider-hosted authorisation.
- No merchant API credential, test secret, live secret or webhook secret has been saved in GitHub or chat.
- Provider-side API credentials are not configured in this branch's deployed environment; no live payment can be accepted until the account owner adds secrets and completes test transactions.
