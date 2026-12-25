# AllHospital.in

A static, India-wide hospital directory starter designed for GitHub Pages. The code is separate from Friendly Calculator and Ahirwar Samaj.

**Target repository:** `avnishahirwar/allhospital`  
**Primary domain:** `https://allhospital.in/`  
**Temporary Pages URL before domain setup:** `https://avnishahirwar.github.io/allhospital/`  
**Build:** Python standard library only; no paid APIs, hosting upgrades or monthly subscriptions.

## Current status

- [x] Responsive directory interface and filters
- [x] All 28 states and 8 Union Territories in the state selector
- [x] District selector wired to the LGD master data file
- [x] Search by hospital name, address, city, PIN code and speciality
- [x] Ownership, facility type, speciality and verification filters
- [x] Separate Featured and Verified badge semantics
- [x] SEO metadata, canonical URLs, sitemap, robots.txt, JSON-LD, Open Graph and `llms.txt`
- [x] Static public JSON feed and OpenAPI description
- [x] CSV import, exact duplicate check and static page generation scripts
- [x] Basic validation and GitHub Pages workflow
- [ ] Import the latest official LGD district CSV
- [ ] Import and quality-check the current official hospital dataset
- [ ] Review each source licence and reuse condition before publishing bulk rows/photos
- [x] Create the public GitHub repository `avnishahirwar/allhospital`
- [ ] Enable GitHub Pages and verify the temporary site URL
- [ ] Add an owner-approved public support contact and secure claim channel
- [ ] Implement authentication, payment confirmation and paid entitlements on a secure backend before switching on paid features

**Important:** The starter intentionally contains zero hospital records. It does not invent hospital names or contacts. State filters are ready, but the district master and hospital feed must be imported before the directory can claim complete India-wide coverage.

## Run locally

```bash
python scripts/build_site.py
python scripts/validate_site.py
python -m http.server 8000 --directory _site
```

Open `http://localhost:8000`.

## Import official data

1. Download the latest `Local Government Directory (LGD) - Districts` CSV from the Ministry of Panchayati Raj's official data.gov.in catalogue.
2. Download the current hospital CSV/resource from the National Hospital Directory catalogue. Check that the particular resource's own update date and licence permit reuse; the parent catalogue contains older resource entries too.
3. Place the two files at:
   - `data/incoming/lgd-districts.csv`
   - `data/incoming/hospitals.csv`
4. Preview the import:

```bash
python scripts/import_official_data.py --dry-run
```

5. After checking the row counts and data quality, run:

```bash
python scripts/import_official_data.py
python scripts/build_site.py
python scripts/validate_site.py
```

The importer only accepts rows with a facility name, state and district. It doesn't create missing contact details or mark any facility verified. The importer performs exact duplicate checks on name, state, district and address; fuzzy duplicates still require review.

## GitHub Pages setup

The public repository `avnishahirwar/allhospital` has now been created by the owner. The intended temporary project-site URL is `https://avnishahirwar.github.io/allhospital/`. The custom domain `allhospital.in` has not yet been purchased.

1. The owner has created the public, empty repository `avnishahirwar/allhospital`.
2. Commit the complete contents of this source package to the repository root (not the enclosing folder).
3. In repository Settings → Pages, select **GitHub Actions** as the publishing source if GitHub has not enabled it automatically.
4. Push to `main`; the workflow runs build and validation, then deploys the static site. The temporary URL is `https://avnishahirwar.github.io/allhospital/`.
5. When `allhospital.in` is purchased, verify it first in GitHub profile Settings → Pages with the unique TXT record GitHub displays. Then set it as the repository custom domain and configure DNS as described in `docs/DOMAIN-SETUP.md`.
6. The current build uses `ALLHOSPITAL_SITE_URL` (defaulting to the temporary GitHub Pages URL). Set this value to `https://allhospital.in/` in the Pages workflow after the domain has been verified and connected.

GitHub Pages hosts static HTML, CSS and JavaScript. It does not provide a secure database, server-side login, payment validation or private file delivery.

## Security, paid listings and screenshot limitations

- The starter is read-only and stores no user accounts, payment credentials, patient records or secrets.
- Never commit API keys, payment secrets, bank credentials, government portal credentials or identity documents.
- A static front-end cannot safely decide that a user has paid. Paid export/share functionality needs server-side authentication, payment-webhook verification, entitlement checks and expiring download links.
- A browser cannot reliably prevent screenshots, operating-system screen capture, a second camera or browser extensions. Removing a Print or Share button is not screenshot protection. The safe design is to avoid exposing private data in public pages and watermark paid exports.
- Featured placement is promotional. Verification must remain a separate evidence-based process; payment alone must never create a Verified badge.
- No payment gateway is integrated or enabled in this free starter.

## Official starting sources

- National Hospital Directory: https://data.gov.in/catalog/hospital-directory-national-health-portal
- ABDM Health Facility Registry: https://facility.abdm.gov.in/
- ABDM HFR API documentation: https://sandbox.abdm.gov.in/docs/hfr
- LGD state/district master: https://data.gov.in/catalog/local-government-directory-lgd
- Google Search Central title guidance: https://developers.google.com/search/docs/appearance/title-link

## License

The source code in this starter is provided under the MIT License. Hospital data, government datasets, facility logos and photos are **not** automatically covered by this code licence; their own terms, licences and rights must be checked and attributed separately.
