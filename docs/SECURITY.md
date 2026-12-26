# AllHospital security model

## Architecture
- Public directory: static site hosted independently on Vercel, with public source-attributed facility data.
- Public organisation request intake and lifecycle API: Cloudflare Worker allhospital-public-requests.
- Private request/subscription records: existing Cloudflare D1 database allhospital-directory; the new migration is additive.
- Admin UI: a public noindex portal link at /admin/requests/ only. The actual console and all private reads/writes are served by a separate Cloudflare Worker protected by a Cloudflare Access exact-email allow policy; the Worker independently checks the Access identity against its server-side ADMIN_EMAIL secret.

## Controls in the request path
- Exact same-origin allowlist for https://allhospital.vercel.app.
- Request size and field length limits, email and phone validation, HTTPS-only public facility links, honeypot.
- Daily SHA-256 network hash rate limit and per-email rate limit; raw IP is not stored in the request tables.
- Prepared SQL statements with bound values.
- JSON responses use Cache-Control: no-store, X-Content-Type-Options: nosniff, and Referrer-Policy: no-referrer.
- No browser bearer token, password field, localStorage or sessionStorage credential is used. The public request Worker has no admin CRUD routes.
- Admin console uses textContent and DOM elements for record rendering; submitted record strings are not inserted as raw HTML.
- Payment activation/renewal only occurs after manual confirmation of actual cleared bank credit and recorded invoice/payment references.
- No patient data, identity document upload, card data, UPI PIN, OTP or bank credential is accepted.
- Request lifecycle actions produce D1 admin event records.

## Payment and privacy boundaries
- No card gateway, card tokenisation, automatic charge, UPI AutoPay or recurring debit is enabled.
- International activation/renewal is blocked until bank and compliance arrangements are confirmed.
- Paid promotion never creates a Verified badge or medical endorsement.
- Public data may be incomplete or stale; source attribution and verification status remain separate.

## Operational limitations and required controls
- No automatic email notification, invoice generation, payment webhook or automated renewal scheduler is configured. The owner must review the private admin page, send invoices/replies, reconcile cleared funds and mark renewals manually.
- Keep ADMIN_EMAIL only as a Cloudflare Worker secret binding. Never expose the secret in GitHub, Notion, HTML or public documentation.
- Enable MFA on GitHub and Cloudflare accounts, use least privilege, review logs, and maintain appropriate D1 backup/retention.
- The owner must verify the legal seller name, business bank account, merchant UPI classification, bank fees, invoice/tax requirements and cancellation/refund terms with the bank/CA.
- Country-specific privacy and consumer obligations must be reviewed before international sales.
- Turnstile is not enabled; current free-tier anti-abuse controls are allowlisting, honeypot and rate limiting. Do not claim a managed CAPTCHA is active.
- A website cannot reliably prevent OS-level screenshots or external-camera capture.


## Private admin access

- The admin console is hosted on a separate Cloudflare Worker hostname protected by a Cloudflare Access application with an exact-email Allow policy and short session duration.
- The Worker independently requires `ctx.access.getIdentity()` and compares the verified email to the server-side secret binding `ADMIN_EMAIL`. Absence of an Access identity or mismatch returns 401; the admin API does not support browser bearer tokens or local/session storage secrets.
- State-changing requests must have a matching same-origin `Origin` header. API records use `Cache-Control: private, no-store`; the page sets `X-Robots-Tag: noindex`, frame denial and a restrictive CSP.
- The public request Worker remains separate and public. No account-wide Access policy was created.
- Admin actions use bound SQL parameters and record audit events. Payment activation and renewal require invoice reference, bank/payment reference and explicit confirmation that cleared funds were observed in the receiving bank account. The generic request editor cannot mark paid.


The public request Worker intentionally does not expose admin list/update/activation routes. Customer forms can submit requests and check their own references only; staff operations run on the separate Cloudflare Access-protected admin Worker.


## Editorial trust controls

- Clearly distinguish source-listed entries, historical document entries and independently verified facility records.
- A public source citation is not an independent verification. Current operation, empanelment, phone validity, speciality, accreditation and clinical quality must not be inferred.
- Do not publish a Verified badge until a separate documented evidence-review workflow exists and records the date and scope of the review.
- Paid services and featured placement must remain separate from verification and clinical quality. Payment never changes a verification decision.
- Do not imply that 36 selector reference entries are equal to 36 live source coverage labels. State the live source's measured coverage and date.
- Do not present historical MP document entries as current empanelment.


## Editorial trust controls

- Clearly distinguish source-listed entries, historical document entries and independently verified facility records.
- A public source citation is not an independent verification. Current operation, empanelment, phone validity, speciality, accreditation and clinical quality must not be inferred.
- Do not publish a Verified badge until a separate documented evidence-review workflow exists and records the date and scope of the review.
- Paid services and featured placement must remain separate from verification and clinical quality. Payment never changes a verification decision.
- Do not imply that 36 selector reference entries are equal to 36 live source coverage labels. State the live source's measured coverage and date.
- Do not present historical MP document entries as current empanelment.
