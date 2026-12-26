# AllHospital security model

## Architecture
- Public directory: static site hosted independently on Vercel, with public source-attributed facility data.
- Public organisation request intake and lifecycle API: Cloudflare Worker allhospital-public-requests.
- Private request/subscription records: existing Cloudflare D1 database allhospital-directory; the new migration is additive.
- Admin UI: static /admin/requests/, marked noindex,nofollow and excluded from sitemap. All private reads and writes require a Bearer token checked on the Worker using the Cloudflare secret ADMIN_TOKEN.

## Controls in the request path
- Exact same-origin allowlist for https://allhospital.vercel.app.
- Request size and field length limits, email and phone validation, HTTPS-only public facility links, honeypot.
- Daily SHA-256 network hash rate limit and per-email rate limit; raw IP is not stored in the request tables.
- Prepared SQL statements with bound values.
- JSON responses use Cache-Control: no-store, X-Content-Type-Options: nosniff, and Referrer-Policy: no-referrer.
- Admin endpoints require the Worker secret; token is kept in sessionStorage only for the current browser tab and never embedded in static HTML/JS.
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
- Keep ADMIN_TOKEN only as a Cloudflare Worker secret. Rotate it if exposed. Never store it in GitHub, Notion, HTML or a public document.
- Enable MFA on GitHub and Cloudflare accounts, use least privilege, review logs, and maintain appropriate D1 backup/retention.
- The owner must verify the legal seller name, business bank account, merchant UPI classification, bank fees, invoice/tax requirements and cancellation/refund terms with the bank/CA.
- Country-specific privacy and consumer obligations must be reviewed before international sales.
- Turnstile is not enabled; current free-tier anti-abuse controls are allowlisting, honeypot and rate limiting. Do not claim a managed CAPTCHA is active.
- A website cannot reliably prevent OS-level screenshots or external-camera capture.
