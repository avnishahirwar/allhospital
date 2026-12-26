# Security and privacy model

## Architecture
- The public AllHospital directory remains a static site on Vercel and uses public/source-attributed facility data.
- Organisation subscription, listing claim/correction, cancellation and privacy requests are handled by a separate Cloudflare Worker named `allhospital-subscriptions`.
- The Worker uses the existing Cloudflare D1 database `allhospital-directory` through the `DB` binding. The additive schema is in `migrations/0002_subscription_management.sql`.
- The admin console at `/admin/subscriptions/` is a public static shell marked `noindex,nofollow`; every record/action API requires a server-side `ADMIN_TOKEN` secret. The token is never embedded in the site bundle or repository.

## Controls implemented
- D1 prepared statements with bound values for all public form and admin actions.
- Strict allow-list for browser origins (`allhospital.vercel.app` and the future `allhospital.in` host).
- Content-length and field-length limits, email/phone validation and URL protocol allow-listing.
- Per-source-IP hashed rate limiting per public endpoint; raw IP is not persisted in the request tables.
- Honeypot fields on the public subscription and hospital-claim forms.
- Admin endpoints require a Bearer token stored only as a Cloudflare Worker secret.
- Admin data is served with `Cache-Control: no-store`; static admin route is excluded from the sitemap and marked noindex.
- Payment activation/renewal is not public. The administrator must confirm cleared bank credit and enter invoice and payment references.
- No patient data, medical records, symptoms, identity documents, card details, UPI PINs, OTPs or bank passwords are requested or stored.
- Structured Worker logs contain event type and internal request ID, not submitted email/phone/address.
- Cloudflare Worker observability is enabled for operational diagnostics.

## Payment and entitlement limits
- Current billing is monthly manual invoice plus bank transfer or a bank-approved merchant UPI method. No card gateway, recurring debit, UPI AutoPay or automatic charge is configured.
- Do not treat a screenshot or payment-success message as proof. Confirm actual credit in the beneficiary bank account before activation or renewal.
- International activation/renewal is disabled until the bank and adviser confirm inward-remittance requirements, purpose code, supporting documents, conversion and fees.
- Payment never grants a Verified badge, clinical endorsement or directory ranking. Verification is a separate evidence-review process.
- This Worker is not a regulated payment processor and does not receive, store or route customer funds.

## Remaining security and operational checks
- Keep the Cloudflare `ADMIN_TOKEN` secret private and rotate it if it is exposed. Never store it in GitHub, Notion, HTML or browser localStorage.
- Restrict access to Cloudflare and GitHub accounts with MFA and least privilege.
- Review Worker logs and D1 backups/retention on a regular basis.
- Verify official seller identity, business bank account, invoice wording, GST/tax requirements and merchant UPI classification with the bank/CA before accepting the first payment.
- Review privacy notices and service terms with a qualified adviser for each jurisdiction before selling outside India.
- Public facility data remains source-listed and may be unverified or stale. Do not present a paid placement as independent verification.
- No website can reliably prevent screenshots or external-camera capture.

## Incident response
If the admin key is exposed, replace the Worker secret immediately, investigate logs and outstanding sessions, and record the incident. If a data subject contacts AllHospital, use the privacy request queue and follow applicable statutory response timelines.
