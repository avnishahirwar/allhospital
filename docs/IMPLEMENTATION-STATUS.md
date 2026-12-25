# Implementation status — 25 December 2026

## In the repository starter
- Responsive India-wide directory interface with keyboard search shortcut and mobile layout.
- State/UT selector with 36 entries; district filter is wired to the district data file.
- Search, ownership, facility type, speciality and verification filters.
- Separate Featured and Verified semantics.
- Page metadata, canonical URLs, sitemap, robots.txt, JSON-LD, Open Graph and llms.txt.
- Static JSON feed, OpenAPI description, source CSV importer and duplicate checks.
- GitHub Actions validation and GitHub Pages deployment workflows.

## GitHub delivery
- Public repository: https://github.com/avnishahirwar/allhospital
- Temporary Pages URL: https://avnishahirwar.github.io/allhospital/
- GitHub Actions Pages deployment must be enabled and its first deployment checked before the URL is called live.
- The custom domain allhospital.in has not been purchased.

## Not yet complete
- No hospital profiles and no district records are imported.
- The latest official LGD district master and hospital data need to be downloaded, reviewed for licence/terms, normalized and deduplicated.
- The public claim channel, secure backend, accounts and payment processing are not implemented.
- Paid placement and verification review are product requirements only; no payment or paid badge function is active.
- The site cannot prevent screenshots or external camera capture.

## Data-quality controls
- Preserve the originating source URL, publisher and source update date.
- Never infer missing phone, email, owner, service or photo details.
- Do not publish facility photos without reuse rights.
- A paid/featured listing does not automatically qualify for verification.
