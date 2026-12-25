# Implementation status — 25 December 2026

## Delivered and committed
- Separate public GitHub repository: https://github.com/avnishahirwar/allhospital
- Responsive India-wide directory homepage and keyboard-accessible search/filter UI.
- 36 State/UT master entries.
- 785 LGD district records imported from the Ministry of Panchayati Raj district resource; each record includes state name, district name, LGD code and state code.
- Search, ownership, facility type, speciality and verification filters.
- Distinct Featured and Verified badge semantics.
- SEO scaffolding: unique title/description/canonical patterns, Open Graph, sitemap, robots, JSON-LD, static page generation and llms.txt.
- Public JSON data schema, OpenAPI description, CSV importer and duplicate/provenance validation.
- GitHub Actions build/validation and Pages deployment workflows; Dependabot configuration.

## GitHub Pages deployment status
- Temporary intended URL: https://avnishahirwar.github.io/allhospital/
- The latest workflow run successfully built the site and passed validation.
- The deploy step failed with GitHub Pages API 404: **GitHub Pages must first be enabled for this repository**.
- Required one-time repository setting: Settings → Pages → Build and deployment → Source = GitHub Actions. Then push a new commit or rerun the deployment workflow.
- The URL must not be described as live until the deploy job succeeds and the homepage and sitemap are reachable.
- Custom domain allhospital.in is not yet purchased. No GoDaddy DNS change is required for the temporary GitHub Pages URL.

## Data completeness
- District records: 785 imported and validated.
- Hospital profiles: 0 imported. The National Hospital Directory geo-coded resource is listed by the OGD catalogue as updated 11 August 2026 and approximately 9.9 MB; the source file itself still needs to be downloaded, its exact format/terms confirmed, normalized and deduplicated before publication.
- ABDM HFR is a supplementary source, but bulk access must follow its authorized access and integration requirements.
- Do not invent any hospital, phone, email, website, owner/operator, photo, service, speciality or operational status.

## Not yet implemented
- Hospital data import, source conflict review and duplicate adjudication.
- Secure hospital claim/correction channel and authenticated admin.
- Server-side payment validation, Paid Listing entitlements, paid exports and subscriptions.
- Evidence-review workflow and expiry/recheck process for Verified badges.
- Public support contact approval and publication.
- Custom domain connection; the domain is not purchased.

## Security and privacy
- Static GitHub Pages currently contains no login, patient records, payment secrets or public write API.
- A static website cannot securely validate payment, protect private exports or prevent native screenshots/external camera capture.
- Payment/featured placement must never automatically create a Verified badge.
- No hospital photos are published unless reuse rights are recorded.
