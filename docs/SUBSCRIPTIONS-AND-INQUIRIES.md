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
