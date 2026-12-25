# AllHospital.in

A standalone, India-wide hospital directory, hosted independently from Friendly Calculator.

GitHub repository: https://github.com/avnishahirwar/allhospital  
Current standalone website: https://allhospital.vercel.app/  
Future custom domain: https://allhospital.in/ (not yet purchased)  
Hosting: Vercel Hobby project linked to this repository; no paid upgrade was activated.

## Current status

- [x] Standalone Vercel project linked to avnishahirwar/allhospital
- [x] Separate host name: allhospital.vercel.app (not a path under friendlycalculator.in)
- [x] Public deployment settings: password and Vercel SSO protection disabled
- [x] 36 States/UT entries and 785 LGD district records
- [x] Responsive directory UI, search, state/district, ownership, type, speciality and verification filters
- [x] SEO metadata, canonical URLs, sitemap, robots.txt, JSON-LD, Open Graph, llms.txt and OpenAPI
- [x] GitHub Actions validation and 5 automated data tests
- [x] Legacy friendlycalculator.in/allhospital/ path redirects to the canonical standalone host when served by GitHub Pages
- [ ] Import and quality-check official hospital records
- [ ] Secure hospital claim channel and admin
- [ ] Evidence-based Verified badge workflow
- [ ] Payment system for Featured/Paid Listing (not active)
- [ ] Purchase and connect allhospital.in

Data completeness: 36 State/UTs and 785 LGD districts; hospital profiles currently imported: 0. No hospital data has been invented.

## Deployment

Vercel reads this repository's vercel.json:
- Build command: python3 scripts/build_site.py
- Output directory: _site
- The builder's default canonical host is https://allhospital.vercel.app/.
- Set ALLHOSPITAL_SITE_URL=https://allhospital.in/ in Vercel's production build environment only after that domain is purchased and connected.

The GitHub Pages workflow is retained for compatibility with the repository, but the standalone public website is served from Vercel. If GitHub Pages continues to serve the legacy friendlycalculator.in/allhospital/ path, the generated redirect sends visitors to the page's canonical standalone URL.

## Import official data

1. The 785-record LGD master is already committed in data/india-admin.json.
2. Download the current hospital CSV from the National Hospital Directory OGD catalogue: https://data.gov.in/catalog/hospital-directory-national-health-portal. The geo-coded resource is listed as updated on 11 August 2026; check the resource's own licence and date before importing.
3. Place the reviewed file at data/incoming/hospitals.csv. Do not commit raw source downloads unless their terms allow redistribution.
4. Preview: python scripts/import_official_data.py --hospitals data/incoming/hospitals.csv --dry-run
5. After review, run: python scripts/import_official_data.py --hospitals data/incoming/hospitals.csv ; python scripts/build_site.py ; python scripts/validate_site.py

## Security and limitations

- This public directory is informational, not a government service, medical provider, emergency dispatch service or quality endorsement.
- The current site is static and has no user accounts, patient data, payment API or private exports.
- Never commit API keys, payment secrets, credentials or patient records.
- A browser cannot reliably prevent screenshots or external camera capture. Paid plans can only control access to server-protected exports, not the user's device.
- Payment must not automatically grant a Verified badge.
- Photos may only be published where reuse rights are recorded.
