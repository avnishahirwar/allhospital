# Implementation status — 26 December 2026

## Standalone hosting
- GitHub repository: https://github.com/avnishahirwar/allhospital
- Separate Vercel project: allhospital in the user's Vercel Hobby team.
- Standalone public URL: https://allhospital.vercel.app/
- Initial Vercel deployment created from GitHub main, commit 91e0ac3e9bd6b3678fbcfff1b05501b629ab6603.
- Deployment status: READY. Deployment ID: dpl_DL3YxFr5Ktt864a5LVfAxmYYk6m8.
- Password protection disabled; Vercel SSO deployment protection disabled so the public directory can be visited without team login.
- This Vercel project is independent from the existing Friendly Calculator Vercel project.
- GitHub Pages inherited the account's Friendly Calculator custom hostname and therefore generated friendlycalculator.in/allhospital/. The generated legacy path now redirects to the canonical standalone URL.
- Vercel config is committed with python3 scripts/build_site.py and output directory _site so the full district data, pages, robots.txt and sitemap are built instead of deploying only the raw source folder.
- The Vercel custom domain allhospital.in is not yet purchased/connected. After purchase, set ALLHOSPITAL_SITE_URL=https://allhospital.in/ for production builds and attach the custom domain.

## Directory implementation
- Responsive directory UI and keyboard-accessible search shortcut.
- 36 State/UT entries.
- 785 district records from the Ministry of Panchayati Raj LGD dataset, including state/district names and LGD codes.
- Search, ownership, facility type, speciality and verification filters.
- Featured placement and Verified status kept separate.
- Unique metadata/canonical URL generation, Open Graph, sitemap, robots, JSON-LD, OpenAPI and llms.txt.
- Hospital profile and state/district SEO pages generate only from actual source-backed records.

## Current data coverage
- States/UTs: 36.
- LGD districts: 785.
- Hospital profiles: 0 imported.
- National Hospital Directory geo-coded resource is listed by OGD as updated 11 August 2026; its actual file still needs download, terms review, normalization and deduplication.
- Do not invent any hospital name, phone, email, website, owner/operator, photo, speciality, service or operational status.

## Outstanding work
- Import and quality-check the official hospital dataset.
- Add secure hospital claim/correction channel and protected admin.
- Implement server-side payment validation and Paid Listing entitlements only after secure backend selection.
- Evidence review and expiry/recheck workflow for Verified badges.
- Add an approved support contact.
- Purchase and connect allhospital.in when the user chooses.
