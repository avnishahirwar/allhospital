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


## Hospital subscriptions and customer requests — 26 December 2026
- Public service page: `/listing-claim/`. It contains monthly plan selection, subscription enquiry, reference-based status lookup, cancellation request, hospital listing claim/correction and privacy request forms.
- Admin console: `/admin/subscriptions/` (noindex). Requests and subscription records are protected by server-side admin authentication; use the Cloudflare Worker secret `ADMIN_TOKEN`.
- API Worker: `allhospital-subscriptions` at `https://allhospital-subscriptions.avnishahirwar.workers.dev`.
- D1 database: existing `allhospital-directory`, bound as Worker `DB`. New tables are added by `migrations/0002_subscription_management.sql`; existing hospital/listing data is not removed.
- Domestic payment mode: manually issued invoice followed by bank transfer or bank-approved merchant UPI. Admin activates or renews only after the owner confirms actual credit in the receiving bank account and records invoice/payment references.
- No card checkout, payment gateway, UPI AutoPay, card auto-renewal or automatic debit is enabled. International activation/renewal is blocked pending bank/CA confirmation.
- Customer information is limited to organisation and business-contact details. Do not submit patient medical information, identity documents, passwords, payment PINs or OTPs.
- This is an enquiry and manual subscription workflow, not a hands-free payment processor. The owner must respond to enquiries, issue/reconcile invoices, manually renew subscriptions and review cancellation/claim/privacy requests.
