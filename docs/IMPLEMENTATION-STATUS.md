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
