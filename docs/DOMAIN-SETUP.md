# AllHospital.in — Domain and GitHub Pages setup

Primary domain: `allhospital.in`
GitHub repository: `avnishahirwar/allhospital`
GitHub Pages deployment: GitHub Actions workflow in `.github/workflows/pages.yml`.

## Order of operations

1. Register `allhospital.in` with the registrar. Keep renewal pricing and renewal date recorded. Turn on account 2-step verification and registrar/domain lock.
2. Create the public GitHub repository `avnishahirwar/allhospital` as an empty repository (README off, .gitignore none, license none). Upload this source package's contents to the repository root.
3. In GitHub, open the account avatar → **Settings → Pages → Add a domain**. Enter `allhospital.in` and add it to your verified domains.
4. GitHub will display a unique DNS TXT record. In GoDaddy DNS, add exactly the TXT host/name and value GitHub provides (the host will follow the `_github-pages-challenge-avnishahirwar` pattern). Do not guess or reuse another person's token. Verify the domain in GitHub and keep that TXT record in DNS.
5. In the new repository, open **Settings → Pages**, choose **GitHub Actions** as the publishing source, then set **Custom domain** to `allhospital.in` and save.
6. In GoDaddy → Domain Portfolio → `allhospital.in` → DNS, add the four root A records below. Set Host/Name to `@`.
7. Add the `www` CNAME record below. It points directly to the GitHub account's Pages hostname, not to the repository path.
8. Wait for DNS propagation, then return to GitHub Settings → Pages and enable **Enforce HTTPS** once available. Test both `https://allhospital.in/` and `https://www.allhospital.in/`.

## GoDaddy DNS records

| Type | Host / Name | Value | TTL |
|---|---|---|---|
| A | `@` | `185.199.108.153` | Default / 1 hour |
| A | `@` | `185.199.109.153` | Default / 1 hour |
| A | `@` | `185.199.110.153` | Default / 1 hour |
| A | `@` | `185.199.111.153` | Default / 1 hour |
| CNAME | `www` | `avnishahirwar.github.io` | Default / 1 hour |

Do not add a wildcard DNS record. Remove only conflicting existing `@` A records or `www` records that point elsewhere, after checking that they are not used by another service. Preserve MX/TXT records used by email or domain verification. GitHub says DNS propagation can take up to 24 hours; GoDaddy notes some changes may take up to 48 hours.

## GitHub repository settings

- Visibility: Public (GitHub Free Pages supports public repositories).
- Settings → Pages → Build and deployment → Source: **GitHub Actions**.
- Verified domain: add it through personal GitHub Profile Settings → Pages, using the unique TXT value GitHub displays. Keep the TXT record in DNS.
- Custom domain: `allhospital.in`.
- Enforce HTTPS: switch on after GitHub makes it available.
- Settings → Security: enable Dependabot alerts and security updates where offered. Keep Actions permissions restricted to the workflow's minimum permissions.
- Account: enable GitHub 2FA/passkey. Never commit API keys, access tokens, registrar passwords, payment credentials or patient information.
- Protect `main` from accidental direct pushes when collaborators are added; require review and passing checks where available.

## Important limitations

- The `www` CNAME target is the account-level Pages hostname `avnishahirwar.github.io`, not `avnishahirwar.github.io/allhospital`.
- With a custom GitHub Actions publishing workflow, GitHub says a source-branch CNAME file is not created and is not required. Configure the custom domain in Settings → Pages.
- DNS changes should be made only after the domain is added to the GitHub Pages site.
- GitHub Pages is static hosting. It cannot safely perform server-side authentication, verify payment webhooks, keep private admin records, or serve private paid exports.
- Do not configure this domain on any other repository. Keep the custom domain exclusive to `avnishahirwar/allhospital`.


## Temporary GitHub Pages URL before domain purchase

- Temporary URL: `https://avnishahirwar.github.io/allhospital/`.
- The build script reads `ALLHOSPITAL_SITE_URL`; it defaults to the temporary GitHub Pages URL so canonical, Open Graph and sitemap URLs match the published site.
- After buying and verifying `allhospital.in`, update the Pages workflow environment value to `https://allhospital.in/`, add the verified custom domain in Settings → Pages, configure DNS, rebuild and wait for HTTPS provisioning.
