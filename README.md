# AllHospital.in

A standalone, India-wide hospital and health-facility directory, hosted independently from Friendly Calculator.

GitHub repository: https://github.com/avnishahirwar/allhospital  
Standalone website: https://allhospital.vercel.app/  
Future custom domain: https://allhospital.in/ (not yet purchased)  
Hosting: Vercel Hobby project linked to this repository.

## Current live directory
- [x] Independent AllHospital site and hosting, separate from Friendly Calculator.
- [x] Responsive directory with search and live results displayed on this website.
- [x] 36 State/UT selectors and 785 LGD district references.
- [x] Live source query for the India Hospital Directory layer through a same-origin Vercel rewrite.
- [x] State, district, facility-type, facility name, address, locality and PIN filters.
- [x] Default view: Hospitals only (9 explicit hospital categories; 2,024 source records as checked 26 December 2026).
- [x] Additional groups: All health facilities (165,111), Primary & community care (160,563), and Other facility types (2,524), based on 26 December 2026 source counts.
- [x] Pagination: 50 source records per page.
- [x] Source attribution and explicit unknown-field handling.
- [x] Sitemap, robots, Open Graph, SEO titles/descriptions, JSON-LD, llms.txt and OpenAPI.
- [ ] Enrich government/private ownership from official state registers before enabling that filter.
- [ ] Enrich speciality, email, website, owner/operator and photos from permitted sources.
- [ ] Secure hospital claim/correction channel and admin.
- [ ] Evidence-based Verified badge workflow.
- [ ] Server-side payment confirmation and Paid Listing entitlements.
- [ ] Purchase and connect allhospital.in.

## Madhya Pradesh source-document supplement — 26 December 2026
- A version-controlled compressed source import is decoded during the build and published as `/data/hospitals.json`.
- It merges the original 211 unique Madhya Pradesh profiles (175 Ayushman Bharat MP Final Letter 2020 rows plus 69 HRP Speciality rows, with 33 overlaps) with a separate 220-row private-hospital advisory: 146 rows in its “already empanelled” section and 74 in its “temporary empanelment” section. The new advisory is deduplicated against existing profiles by Hospital ID, then by an unambiguous exact name+district match. The build summary records how many rows matched and how many new profiles were added.
- 175 records carry Hospital IDs and source-listed bed strength/address where present in the 2020 document. 69 HRP source rows carry their own record number, division and facility type; only the source-supplied “Private” classification is retained.
- The HRP PDF metadata date (2025-08-20) is not treated as a confirmed effective date. The 2020 list is historic. Current empanelment and operational status have not been independently rechecked; every profile remains unverified.
- The generated site includes one hospital profile per merged listing, state/district landing pages, a Madhya Pradesh document-list page and sitemap entries. The homepage also offers a separate “Madhya Pradesh document lists” filter; the national live Esri query remains unchanged.
- Email addresses and phone numbers are displayed only where the source PDFs supplied them; the new advisory's PDF metadata date is 2020-06-18, not a confirmed effective date, and contact validity has not been rechecked. Blank website, photo, specialty and operator fields remain blank rather than inferred.

## Source coverage — important
The public India Hospital Directory feature layer reports **165,111 health-facility records**. This is not 165,111 hospitals. Its facility types include sub-centres, PHCs, CHCs, district/sub-district hospitals, medical college hospitals, general hospitals and other facilities.
The layer exposes facility name, type, address, locality, state, district, PIN, landline and coordinates. It does not expose government/private ownership, speciality, email, website, owner/operator, photos or current operational status. Those fields are not guessed. Therefore ownership, speciality and verified filters remain disabled until a suitable additional source is integrated.
The layer's latest refresh date and redistribution licence are not stated in its service metadata. Results are displayed as source-listed and not independently verified. It is queried live through a Vercel same-origin rewrite; the full dataset is not copied into this repository or loaded into a visitor's browser.
The State selector uses 36 States/UTs from the Ministry of Panchayati Raj LGD master; its 785 district references are retained for cross-checking. When a State is selected, the District dropdown loads exact distinct district labels directly from the live facility source, preserving source spellings and trailing spaces. The current layer reports 34 distinct state/UT labels; Andaman & Nicobar Islands, Ladakh and Lakshadweep are absent, and Kerala currently returns only two records. The source coverage is therefore not yet complete across all Indian States/UTs. Confirm current details directly before travelling.

## Live query route
The website uses /api/hospital-facilities, a same-origin Vercel rewrite to the public Esri feature layer. It requests 50 records per page and supports ArcGIS SQL where, returnCountOnly, resultOffset, resultRecordCount, outFields and orderByFields.

## Future data enrichment
Official Clinical Establishments registers are published state-by-state. Each state's source, update date, licence, schema and duplicate status must be checked before adding records. ABDM Health Facility Registry may be used through its authorized integration/API rules. Do not scrape behind authentication or publish files with unclear reuse terms.

## Security and limitations
- The current public directory is read-only. No patient records, user accounts or payment credentials are stored.
- Never commit API keys, payment secrets or personal identity documents.
- A browser cannot reliably prevent native screenshots or external-camera captures.
- Featured placement is promotional; it is not a medical quality rating or government endorsement.
- Payment must never automatically grant a Verified badge.
- Photos may only be published where reuse rights are recorded.
- This is not a government website, healthcare provider, emergency dispatch service or medical advice service.


## All-district selector and CMRF source — 26 December 2026
- The district filter now presents the full 785-district LGD reference list for each selected State/UT, even when the live facility source has no exact matching label. Exact additional/legacy source district labels are shown separately rather than silently merged.
- MP CM Dashboard CMRF Hospital-wise Report is recorded as an official source candidate: https://cmdashboard.mp.gov.in/CMOPortal/CMRF/Admin/ReportForm/frmHospitalWiseReport.aspx. The report destination requires authorized login; no report rows have been imported. Import only an export obtained by an authorized user and retain its source date and permission/terms.
- A separate Cloudflare D1 database named `allhospital-directory` has been provisioned on the Free plan in APAC. Schema includes hospital sources/records, claims, listing orders, verification reviews and audit events. It currently contains no published hospital records and has not yet been connected to the public website or a claim/payment API.
- Do not claim that native screenshots or device-level printing can be blocked; browser-level controls cannot guarantee that.


## Subscription and public request workflow

See [docs/SUBSCRIPTIONS-AND-INQUIRIES.md](docs/SUBSCRIPTIONS-AND-INQUIRIES.md). Customer subscription and claim requests are captured by the Cloudflare Worker into the private AllHospital D1 database. The form does not charge customers: accepted work is invoiced manually and starts after cleared bank/merchant UPI credit is confirmed. Automatic card billing and auto-debit are not enabled.


## Subscription and customer self-service — 26 December 2026
- Plans: /subscriptions/ with one-time Profile Setup, monthly and annual packages, and a public plan-request form.
- Status lookup and cancellation request: added to the Plans & Services page. The customer uses the request/subscription reference and the same billing email used when submitting.
- Hospital claim/correction: /listing-claim/.
- Privacy data request: /privacy/.
- Restricted admin console: /admin/requests/, marked noindex,nofollow and excluded from the sitemap. API access requires a Cloudflare Worker secret ADMIN_TOKEN; the key is never included in client-side files or Git.
- Existing Worker: allhospital-public-requests; existing D1 database: allhospital-directory. New additive migration: migrations/0003_subscription_admin_lifecycle.sql.
- Admins can review enquiries, record invoice status, activate one-time services or recurring subscriptions only after cleared bank credit, record manual renewals, approve/reject cancellations and resolve privacy requests.
- Payment mode: manual invoice + bank transfer / bank-approved merchant UPI. No card checkout, payment gateway, UPI AutoPay, recurring debit or automatic renewal is configured.
- International activation/renewal remains blocked until the receiving bank confirms inward-remittance documentation, applicable compliance and fees. No ALLOW_INTL_PAYMENTS setting is enabled.
- No customer notification email is sent automatically. The owner must manually reply to the organisation, issue invoices, confirm credit, send subscription codes and check requests.
- No patient records, symptoms, diagnoses, identity documents, bank credentials, UPI PINs or OTPs are accepted by the forms.
- Free-tier anti-abuse controls are origin allowlisting, honeypot, daily hashed-network limit, per-email rate limit, field validation and no-store responses. Turnstile challenge is not enabled.


## Private AllHospital admin console

- The private operator console is hosted by a separate Cloudflare Worker and protected by Cloudflare Access; it is not part of the public static directory.
- Only the configured owner identity is allow-listed. The Worker also checks the authenticated Access identity against the server-side `ADMIN_EMAIL` secret binding and fails closed if Access is absent.
- Open the admin hostname shared in the project notes. Do not add the admin URL to public navigation or the sitemap.
- Payment records may only be marked paid through the activation/renewal action after the operator has verified cleared bank credit and entered the issued invoice and bank reference.
- The public subscription/request pages and directory do not change when the private admin console is updated.

- Public request API does not expose admin CRUD routes; private admin actions are served only by the separate Access-protected Worker.


## Editorial trust and source policy

- Public content is generated from the build script and static homepage source. The Methodology, Data Sources, About, Contact, Privacy and Terms pages describe the source coverage and limits.
- The national Esri layer is a mixed health-facility source (165,111 rows in the 26 December 2026 snapshot), not a hospital-only census.
- The Local Government Directory contributes filter references (36 State/UT entries and 785 district records); the live Esri query has 34 distinct State/UT labels at the same snapshot.
- The Madhya Pradesh document supplement contains 280 unique profiles, all unverified. It is not a current empanelment register.
- Source-layer redistribution rights and refresh cadence were not specified in the Esri metadata reviewed on 26 December 2026; do not claim the layer's licence is cleared.
- Canonical hostname is the confirmed Vercel domain `https://allhospital.vercel.app/`. The `allhospital.in` hostname is not currently attached to the Vercel project.


## Razorpay checkout implementation status

AllHospital's Razorpay integration is being added on a separate branch. It includes server-created INR orders for one-time services, recurring Razorpay Subscriptions, explicit mandate consent, server-side signature/payment verification, signed webhooks and a unique captured-payment ledger. This does not go live until the code is merged/deployed and the merchant supplies API credentials and webhook secret via Cloudflare Worker secrets. No gateway credentials belong in Git or browser code. International checkout remains disabled. Managed services are delivered by the AllHospital operations team after captured-payment confirmation.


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


## Google AdSense authorized seller declaration

The build publishes `public/ads.txt` to the domain root. The current Google AdSense seller record is:
`google.com, pub-7201974268016404, DIRECT, f08c47fec0942fa0`.
This declares the supplied publisher ID; it does not itself approve the site or guarantee ad serving.
