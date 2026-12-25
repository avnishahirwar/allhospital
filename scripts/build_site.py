#!/usr/bin/env python3
"""Build AllHospital.in as a free static GitHub Pages site."""
import json, os, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "_site"
PUBLIC = ROOT / "public"
DATA = ROOT / "data"
BASE = os.environ.get(
    "ALLHOSPITAL_SITE_URL",
    "https://avnishahirwar.github.io/allhospital/"
).rstrip("/") + "/"

def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(PUBLIC, OUT)
    shutil.copytree(DATA, OUT / "data", ignore=shutil.ignore_patterns("incoming"))

    pages = {
        "about": (
            "About AllHospital.in",
            "An independent directory for discovering hospitals and healthcare facilities across India.",
            "<h1>About AllHospital.in</h1><p>AllHospital.in is an independent public information directory for government and private hospitals. It is not a government department, healthcare provider or emergency service.</p><p>Facility details can change. Contact the hospital directly to confirm services before travelling.</p>"
        ),
        "data-sources": (
            "Hospital data sources",
            "Government hospital directory, ABDM Health Facility Registry and Local Government Directory sources.",
            '<h1>Data sources and verification</h1><p>We use official public datasets and hospital-published details where reuse terms allow. Each listing should retain its source URL and source update date.</p><ul><li><a href="https://data.gov.in/catalog/hospital-directory-national-health-portal">National Hospital Directory</a></li><li><a href="https://facility.abdm.gov.in/">ABDM Health Facility Registry</a></li><li><a href="https://data.gov.in/catalog/local-government-directory-lgd">Local Government Directory</a></li></ul><p>A paid featured placement is promotional. It never automatically grants a Verified badge.</p>'
        ),
        "listing-claim": (
            "For hospitals | Claim or correct a listing",
            "Information for hospitals that want to correct public directory details.",
            "<h1>For hospitals and healthcare facilities</h1><p>This starter does not yet accept account registrations, document uploads or claim submissions. An official support contact and secure submission channel must be configured before accepting claims.</p><p>Do not send identity documents or confidential information through public GitHub issues.</p>"
        ),
        "privacy": (
            "Privacy policy",
            "Privacy information for the static AllHospital.in directory.",
            "<h1>Privacy policy</h1><p>This starter is a static, read-only directory. It does not collect user accounts, patient data, payment credentials or claim submissions. Public facility-level information is published with source attribution.</p>"
        ),
        "terms": (
            "Terms and disclaimer",
            "Terms for using the independent hospital directory.",
            "<h1>Terms and disclaimer</h1><p>Information is provided for general discovery only. It is not medical advice, a quality ranking, an endorsement or an emergency dispatch service. Confirm current services directly with the hospital. For emergencies in India, call 112.</p>"
        )
    }

    for route, (title, description, body) in pages.items():
        folder = OUT / route
        folder.mkdir(parents=True, exist_ok=True)
        page = (
            '<!doctype html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{title} | AllHospital.in</title>'
            f'<meta name="description" content="{description}">'
            f'<link rel="canonical" href="{BASE}{route}/">'
            '<link rel="stylesheet" href="../assets/css/styles.css">'
            '<link rel="icon" href="../assets/favicon.svg"></head><body>'
            '<header class="site-header"><div class="shell header-inner">'
            '<a class="brand" href="../index.html"><span class="brand-mark">+</span>'
            '<span class="brand-copy"><strong>AllHospital.in</strong><small>DIRECTORY</small></span></a>'
            '<nav class="main-nav"><a href="../index.html">Directory</a>'
            '<a href="../data-sources/">Data sources</a><a href="../listing-claim/">For hospitals</a></nav>'
            f'</div></header><main class="shell content-main">{body}'
            '<p><a href="../index.html">← Back to directory</a></p></main>'
            '<footer class="site-footer"><div class="shell footer-bottom">'
            '© AllHospital.in · Independent information directory</div></footer></body></html>'
        )
        (folder / "index.html").write_text(page, encoding="utf-8")

    # Until the custom domain is purchased and connected, publish correct project-site canonicals.
    for path in OUT.rglob("*"):
        if path.is_file() and path.suffix.lower() in {".html", ".txt", ".yaml", ".yml"}:
            text = path.read_text(encoding="utf-8")
            text = text.replace("https://allhospital.in/", BASE)
            text = text.replace("https://allhospital.in", BASE.rstrip("/"))
            path.write_text(text, encoding="utf-8")

    (OUT / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nDisallow: /data/incoming/\nSitemap: {BASE}sitemap.xml\n",
        encoding="utf-8"
    )
    urls = [BASE] + [BASE + route + "/" for route in pages]
    today = __import__("datetime").date.today().isoformat()
    sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n'
    sitemap += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    sitemap += "".join(
        f"<url><loc>{url}</loc><lastmod>{today}</lastmod></url>\n"
        for url in sorted(urls)
    )
    sitemap += "</urlset>\n"
    (OUT / "sitemap.xml").write_text(sitemap, encoding="utf-8")

    hospital_data = json.loads((OUT / "data/hospitals.json").read_text(encoding="utf-8"))
    print(f"Built {len(urls)} pages and {len(hospital_data['hospitals'])} hospital profiles into {OUT}")

if __name__ == "__main__":
    main()
