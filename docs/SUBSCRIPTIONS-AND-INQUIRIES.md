# AllHospital subscriptions and public requests

## Customer plans (pilot pricing; not market-tested)
- Profile Setup: INR 2,999 one-time / USD 79 one-time.
- Presence Care: INR 1,499 monthly / INR 14,990 annual; USD 49 monthly / USD 490 annual.
- Website & Directory Care: INR 4,999 monthly / INR 49,990 annual; USD 149 monthly / USD 1,490 annual.
- Healthcare Network: from INR 14,999 monthly / INR 149,990 annual; from USD 499 monthly / USD 4,990 annual.
- Annual billing is priced at ten monthly instalments for twelve months of service (two months included). Tax and scope are confirmed before invoicing.

## Subscription lifecycle
1. A hospital submits a plan request; the website does not charge a card or initiate debit.
2. The request is recorded in the private Cloudflare D1 database with status new and payment_status not_due.
3. An authorised operator checks the organisation and agrees scope.
4. An invoice is issued outside the website with the correct legal seller and verified bank/merchant UPI details.
5. Work starts only after cleared funds are confirmed in the receiving bank account.
6. Recurring renewals are invoiced manually. Subscription periods must be updated after payment confirmation.

## Payment boundaries
- No payment gateway, card checkout, auto-debit, payment tokenisation or automatic renewal is deployed.
- No bank account, QR, UPI ID, PIN, OTP or provider secret is published in source code.
- Paid promotion does not confer a Verified badge. Verification is a separate evidence review.
- Patient records, symptoms, diagnoses, treatment data and medical enquiries are not accepted.

## Data and security
- Public requests use a Cloudflare Worker and the existing allhospital-directory D1 database.
- Requests use a strict origin allowlist, IP-hash daily rate limit, request validation, a honeypot, no-store responses and bounded request size.
- Business contact information is private and is not published in the public directory.
- The Turnstile secret must remain a Worker secret and must never be committed to GitHub or Notion.
- Free-tier limits apply; no paid Cloudflare service is activated automatically.

## Remaining operational controls
- Configure Worker secret TURNSTILE_SECRET in Cloudflare Dashboard for allhospital-public-requests, then perform a real end-to-end form test.
- Add an authenticated private request-management dashboard and admin notifications before scaling. Do not expose D1 rows publicly.
- Confirm legal seller identity, privacy contact, retention schedule, tax/invoice treatment and refund/cancellation terms before accepting live paid orders.


## Free request abuse controls

The public intake Worker validates same-origin requests, uses a honeypot, limits each email to three submissions per ten minutes, and limits each network hash to ten accepted-format submissions per UTC day. The IP address itself is not stored; a daily SHA-256 hash is kept in the D1 rate-limit table. This is a basic MVP control, not a replacement for a managed bot challenge under heavy abuse.
