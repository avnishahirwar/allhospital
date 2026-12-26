# Implementation status — 26 December 2026

## Standalone hosting
- GitHub repository: https://github.com/avnishahirwar/allhospital
- Independent Vercel project: allhospital, separate from Friendly Calculator.
- Public website: https://allhospital.vercel.app/
- Hosting plan: Vercel Hobby; no paid upgrade was activated.
- Vercel builds _site with python3 scripts/build_site.py.
- /api/hospital-facilities is a same-origin Vercel rewrite to the public India Hospital Directory feature layer.
- GitHub Pages remains enabled; Vercel is the canonical standalone host.
- Custom domain allhospital.in is not yet purchased or connected.

## Directory UI and filters
- 36 States/UTs in the State selector; 785 LGD district references retained for cross-checking. District dropdown is loaded dynamically from the live facility source after State selection.
- Live search on facility name, address, locality and PIN code.
- State, district and facility-type filters execute against the source.
- Default view filters to 9 explicit hospital facility categories (2,024 records on 26 Dec 2026); optional facility groups show primary/community care (160,563), other facilities (2,524), or all 165,111 source records. Results are paginated 50 at a time.
- Ownership, speciality and verification controls are disabled because the current source does not expose those fields.
- Cards show available facility type, name, address, locality, district, state, PIN, landline and map link where coordinates exist.
- Every result is labelled source-listed, not independently verified.

## National source layer
- Source endpoint: https://livingatlas.esri.in/server/rest/services/LivingAtlas/IND_Hospital_Directory/MapServer/0
- Public query service reported 165,111 rows in a count query run 26 December 2026.
- This is a combined health-facility count, not a hospital-only count.
- Type counts returned by source: SubCentres 131,975; Primary Health Centres 21,565; Community Health Centers 4,462; Sub-District Hospitals 846; District Hospitals 588; remainder are other listed facility types.
- Example state/district test: Madhya Pradesh → Bhopal returned 108 records.
- Example facility-type count: District Hospital returned 588 records.
- Available fields: facility name, type, address, locality, state, district, PIN, landline, latitude, longitude, taluka and block.
- Missing: Government/private ownership, speciality, email, website, owner/operator, photos, operational status and independent verification.
- Source service metadata does not state a latest refresh date or redistribution licence. The directory queries the public layer live and does not bulk-copy all records into this repository.
- Live source reports 34 distinct state/UT labels, not all 36: Andaman & Nicobar Islands, Ladakh and Lakshadweep have no distinct state values in the current query; Kerala currently returns only two records. DNH and Daman & Diu appear as separate source labels. District dropdown uses distinct names from the live source to avoid mismatches with LGD, including source trailing spaces and legacy district names.

## Remaining data work
- Integrate official state Clinical Establishments registers after checking each source's update date, licence, schema, and duplicates.
- Add government/private ownership only when a source explicitly identifies management/ownership.
- Add specialities, email, website, owner/operator and photos only from reliable, permitted sources.
- ABDM HFR integration must follow authorized API and access requirements.

## Product features still pending
- Secure facility claim/correction channel and authenticated admin.
- Paid Listing checkout, verified payment webhooks and entitlements.
- Evidence review and expiry/recheck workflow for Verified badges.
- Approved support contact.
- Purchase and connect allhospital.in.


## Madhya Pradesh document import — 26 December 2026
- Imported source data: 175 hospital rows from the Ayushman Bharat Madhya Pradesh Final Letter 2020, 69 rows from the user-supplied HRP Speciality's Empaneled Hospital PDF, and a separate user-supplied MP private-hospital advisory containing 220 rows (146 “already empanelled” section entries and 74 “temporary empanelment” section entries).
- Deduplication: 33 HRP entries matched 2020 profiles (Hospital ID/name + district with documented reviewed aliases); 36 HRP-only profiles were retained separately. Final unique profiles: 211.
- 2020 document rows provide Hospital ID, address and source-stated bed strength. Sum of bed values in that document: 16,914; do not interpret as current licensed/operational bed capacity.
- HRP source file metadata date: 2025-08-20; this is not a confirmed active-date. 2020 PDF metadata modification date: 2020-09-10.
- All source-based profiles remain explicitly unverified; current empanelment and operating status are not rechecked. The advisory contributes source-listed email addresses and phone numbers where present; these contacts have not been independently revalidated. Its 18 June 2020 date is PDF metadata, not a confirmed effective date. Blank website/photo/specialty/operator fields are not inferred.
- The build decodes the compressed base and advisory import payloads, merges by Hospital ID (or an unambiguous exact name+district match), and publishes the merged records in public `/data/hospitals.json`. It creates static profile pages and the MP directory page and adds the URLs to sitemap.
- The live Esri national directory remains an independent search source; its query behaviour is unchanged.


## Subscription request implementation — 26 December 2026

- Added monthly and annual package presentation and organisation request forms for subscriptions and listing claims/corrections.
- Added Cloudflare Worker/D1 public request intake and Turnstile challenge; requests are private and no patient information is collected.
- No card checkout, automatic renewal, payment gateway or self-service payment is enabled. Invoices and renewal collection are manual. Do not mark subscriptions active until cleared payment is verified.
- Remaining security activation: configure the Turnstile secret as a Worker secret, then complete a real end-to-end form test. Private request-management UI, notifications and legal/invoice operational details remain future controls.


## Subscription self-service and private operations — 26 December 2026
- Added request/status and customer cancellation forms to /subscriptions/; added privacy data request form to /privacy/.
- Added private admin console at /admin/requests/; the page is noindex and excluded from sitemap. Private API endpoints use Worker secret ADMIN_TOKEN.
- Added migration migrations/0003_subscription_admin_lifecycle.sql to existing allhospital-directory D1: invoice/payment references, payment-confirmed time, subscription codes, cancellation requests, privacy requests and admin lifecycle events. The existing hospital and intake records are preserved.
- Worker allhospital-public-requests now includes reference/email status lookup, cancellation/privacy intake, protected admin lists/status updates, activation after bank-credit confirmation, manual renewal and cancellation resolution.
- Payment stays manual: invoice + bank transfer/approved merchant UPI. No payment gateway, card checkout, auto-debit, UPI AutoPay or automated renewal is live.
- Foreign country or USD activation/renewal is blocked unless a future bank/compliance review explicitly enables it. No international-payment enable flag is currently set.
- Turnstile is not implemented or enabled; current free anti-abuse controls use origin allowlisting, honeypot, email rate limits and daily hashed-network limits.
- No automated email/CRM notifications or automatic invoices are configured. Owner must monitor the admin console and respond manually.
- User-facing routes are implemented in code; production status is pending current PR/CI review and production deployment verification.


## Cloudflare Access protected admin console — 26 December 2026

- A separate Cloudflare Worker `allhospital-admin` was deployed with the existing private D1 binding. It serves a noindex/no-store private console and authenticated APIs on its own workers.dev hostname; the public hospital directory and public request Worker remain separate.
- The Worker is configured to fail closed unless Cloudflare Worker Access supplies a verified identity and the email matches the server-side `ADMIN_EMAIL` secret binding.
- Cloudflare Access application `AllHospital Private Admin` was created for the dedicated Worker hostname with an exact-email Allow rule and a one-hour session. Preview URLs are disabled.
- The `ADMIN_EMAIL` value is held only as a Cloudflare Worker secret; it is not in GitHub source, site HTML or Notion.
- Private console includes request triage, invoice reference/status, payment confirmation, subscription activation/renewal, cancellation review and privacy-request handling. Directly setting payment status to paid is deliberately disallowed; paid status is only recorded through the confirmed-cleared-credit flow.
- International payment activation and renewal remain blocked until receiving-bank, tax and documentation requirements are separately confirmed.
- D1 read/list and action handlers use prepared statements; admin updates are audit-logged without persisting the administrator's email in event details. API responses are no-store. The admin app is not included in the public sitemap.
- Production setup verified via Cloudflare APIs: Worker exists, D1 binding exists, workers.dev enabled, Access app and exact-email policy persisted, and `ADMIN_EMAIL` secret name is present. An authenticated browser session and actual user-side OTP login are still required to verify the complete Access sign-in and console flow.

- The older token-based admin endpoints were removed from the public request Worker in the secure-admin branch. Staff read/write APIs exist only on the dedicated Access-protected admin Worker.


## Editorial trust and source transparency — 26 December 2026

- Rewrote About, Data Sources, Privacy and Terms pages in plain language; added Methodology and Contact routes.
- Standardised the Madhya Pradesh supplement at 280 unique profiles: 211 from the Final Letter/HRP documents after overlaps, plus 69 new profiles from the 220-row advisory. All 280 remain unverified.
- Distinguished the 36 State/UT and 785 district LGD filter references from the live Esri source's 34 distinct State/UT labels.
- Disclosed that Esri layer metadata reviewed on 26 December 2026 did not specify a refresh date or redistribution licence; no licence clearance is claimed.
- Added homepage guidance that source-listed does not mean verified, operational, empanelled or endorsed. Featured placement is promotional and separate from verification.
- Updated llms.txt and identified the Hindi switch as a partial headline/introduction preview, not a full translation.
- Canonical hostname remains the confirmed Vercel project domain https://allhospital.vercel.app/. The allhospital.in custom hostname is not currently attached to the Vercel project.


## Razorpay payment integration — code work in progress, 26 December 2026

- New branch: `feat/razorpay-checkout-and-recurring-billing`.
- Additive migrations `0004_razorpay_payments.sql` and `0005_payment_transaction_ledger.sql` were applied to the existing Cloudflare D1 database. Existing directory and request records were retained.
- Added server-side Razorpay order creation for one-time Profile Setup and Plan/Subscription creation for monthly/yearly packages. Online checkout is restricted to India/INR.
- Added one-time signature verification, fetched-payment validation, signed webhook handling, duplicate-event control, recurring-payment lifecycle, customer checkout retry/status and payment-history display.
- Added explicit recurring mandate consent, payment-event history, admin transaction panel, and gateway-side cancellation at paid-period end.
- Live mode is gated behind merchant live key, `RAZORPAY_LIVE_ENABLED`, `BILLING_LEGAL_SELLER_CONFIRMED` and `BILLING_TAX_CONFIRMED`.
- Current external provider account has not been configured with Razorpay merchant credentials or webhook secret. No test or live payment has been run.
- The new frontend is not deployed to Vercel production. GitHub CI and the PR are still pending. Existing production continues to use the previous manual invoice flow until the PR passes CI and a production deployment becomes available.
- Payment provider fees: Razorpay currently lists 2% + GST per successful domestic transaction, with zero setup and AMC; eligible new-account promotions may differ. No billing upgrade or paid hosting change has been made.
- Outstanding owner setup: add test/live Key ID and Key Secret and webhook secret to both Cloudflare Workers as secrets; create webhook endpoint configuration and event subscriptions in Razorpay Dashboard; test one-time and recurring flows; then confirm legal seller, settlement account, GST/tax and cancellation/refund policy before enabling live.
