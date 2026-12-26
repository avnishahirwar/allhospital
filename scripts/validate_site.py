#!/usr/bin/env python3
"""Validate the static website and India-wide administrative directory data."""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "_site"
errors = []
required = [
    "index.html", "robots.txt", "sitemap.xml", "llms.txt", "about/index.html", "data-sources/index.html", "verification/index.html", "about/index.html", "data-sources/index.html", "verification/index.html",
    "api/openapi.yaml", "data/hospitals.json", "data/india-admin.json",
    "assets/css/styles.css", "assets/js/app.js", "assets/favicon.svg"
]
for item in required:
    if not (SITE / item).is_file():
        errors.append(f"Missing required output: {item}")

if (SITE / "index.html").exists():
    page = (SITE / "index.html").read_text(encoding="utf-8")
    for label, pattern in [
        ("title", r"<title>[^<]+</title>"),
        ("description", r'<meta name="description" content="[^"]+"'),
        ("canonical", r'<link rel="canonical" href="https://[^"]+"'),
        ("H1", r"<h1[ >]"),
        ("state filter", r'id="stateFilter"'),
        ("district count", r'id="districtCount"'),
        ("facility group filter", r'id="facilityGroup"'),
        ("hospital results", r'id="hospitalResults"')
    ]:
        if not re.search(pattern, page, re.I):
            errors.append(f"Homepage missing {label}")

try:
    hospitals = json.loads((SITE / "data/hospitals.json").read_text(encoding="utf-8"))
    admin = json.loads((SITE / "data/india-admin.json").read_text(encoding="utf-8"))

    states = admin.get("states", [])
    districts = admin.get("districts", [])
    rows = hospitals.get("hospitals", [])

    if not isinstance(rows, list):
        errors.append("Hospital JSON must contain an array")
    summary = hospitals.get("importSummary", {})
    if summary:
        if len(rows) != summary.get("uniqueHospitalProfiles"):
            errors.append("Hospital import summary profile count does not match generated JSON")
        if summary.get("baseUniqueHospitalProfiles") != 211:
            errors.append("Expected 211 base Madhya Pradesh profiles before the advisory supplement")
        if summary.get("advisoryDocumentRecords") != 220:
            errors.append("Expected all 220 advisory source rows to be reconciled")
        if summary.get("advisoryAlreadyEmpanelledRows") != 146 or summary.get("advisoryTemporaryEmpanelmentRows") != 74:
            errors.append("MP advisory section row counts do not match the 2020 PDF")
        reconciled = (summary.get("advisoryMatchedByHospitalId", 0)
                      + summary.get("advisoryMatchedByExactNameDistrict", 0)
                      + summary.get("advisoryAddedProfiles", 0))
        if reconciled != 220:
            errors.append("MP advisory matched and added profile counts do not account for all 220 source rows")
        if summary.get("finalLetterRecords") != 175 or summary.get("hrpRecords") != 69:
            errors.append("Madhya Pradesh source document row counts do not match")
        if summary.get("matchedAcrossDocuments") != 33 or summary.get("additionalHrpRecords") != 36:
            errors.append("Madhya Pradesh cross-document deduplication summary does not match")
        if any(h.get("verificationStatus") == "verified" for h in rows):
            errors.append("Historical source entries must not be marked verified")
    if len(states) != 36:
        errors.append(f"Expected 36 States/UTs, got {len(states)}")
    if len(districts) != 785:
        errors.append(f"Expected 785 LGD district records, got {len(districts)}")

    state_names = {s.get("name") for s in states}
    seen_district_codes = set()
    seen_district_pairs = set()
    for d in districts:
        if not d.get("stateName") or not d.get("districtName") or not d.get("lgdCode"):
            errors.append(f"Incomplete LGD district record: {d}")
            continue
        if d.get("stateName") not in state_names:
            errors.append(f"District references unknown State/UT: {d.get('stateName')}")
        code_key = (str(d.get("stateCode")), str(d.get("lgdCode")))
        if code_key in seen_district_codes:
            errors.append(f"Duplicate LGD district code: {code_key}")
        seen_district_codes.add(code_key)
        pair_key = (d["stateName"].casefold(), d["districtName"].casefold())
        if pair_key in seen_district_pairs:
            errors.append(f"Duplicate State/District pair: {pair_key}")
        seen_district_pairs.add(pair_key)

    seen_hospitals = set()
    for row in rows:
        for field in ("name", "state", "district", "sourceName", "verificationStatus"):
            if not row.get(field):
                errors.append(f"Hospital record missing {field}: {row.get('name', '(unnamed)')}")
        key = tuple(str(row.get(k, "")).strip().casefold()
                    for k in ("name", "state", "district", "address"))
        if key in seen_hospitals:
            errors.append(f"Exact duplicate hospital record: {row.get('name')}")
        seen_hospitals.add(key)
        if row.get("state") not in state_names:
            errors.append(f"Hospital references unknown State/UT: {row.get('name')}")
        if row.get("verificationStatus") == "verified" and not row.get("verifiedAt"):
            errors.append(f"Verified record missing verifiedAt: {row.get('name')}")
        if summary and not row.get("sourceRecords"):
            errors.append(f"Hospital record missing source history: {row.get('name')}")
        if summary and any(not sr.get("sourceName") or not sr.get("sourceDocument") or not sr.get("sourceDocumentDate") for sr in row.get("sourceRecords", [])):
            errors.append(f"Hospital record has incomplete source-document provenance: {row.get('name')}")
        if summary and not row.get("sourceUrl") and not all(sr.get("sourceDocument") for sr in row.get("sourceRecords", [])):
            errors.append(f"Hospital record has no source URL or document provenance: {row.get('name')}")

    if summary and (SITE / "index.html").exists():
        homepage = (SITE / "index.html").read_text(encoding="utf-8")
        expected_count = len(rows)
        if f"Madhya Pradesh document lists ({expected_count} historic profiles)" not in homepage:
            errors.append("Homepage Madhya Pradesh filter count does not match generated profiles")
        if f"Browse the {expected_count} Madhya Pradesh document listings" not in homepage:
            errors.append("Homepage Madhya Pradesh source link count does not match generated profiles")

    if not admin.get("districtSource", {}).get("officialUrl"):
        errors.append("LGD district source provenance is missing")
    if admin.get("districtSource", {}).get("rowCount") != 785:
        errors.append("LGD district source rowCount must equal 785")

except Exception as exc:
    errors.append(f"Invalid JSON data: {exc}")


try:
    sitemap_path = SITE / "sitemap.xml"
    if sitemap_path.exists():
        root = ET.parse(sitemap_path).getroot()
        if not root.tag.endswith("urlset"):
            errors.append("Sitemap root must be urlset")
        if not list(root):
            errors.append("Sitemap must contain at least one URL")
    robots_path = SITE / "robots.txt"
    if robots_path.exists():
        robots = robots_path.read_text(encoding="utf-8")
        if "\\n" in robots:
            errors.append("robots.txt contains literal backslash-n sequences instead of line breaks")
        if "Sitemap:" not in robots:
            errors.append("robots.txt must include the sitemap URL")
except Exception as exc:
    errors.append(f"Invalid sitemap or robots.txt: {exc}")

try:
    vercel_config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
    rewrites = vercel_config.get("rewrites", [])
    if not any(r.get("source") == "/api/hospital-facilities" and "IND_Hospital_Directory" in r.get("destination", "") for r in rewrites):
        errors.append("Live facility query proxy is missing from vercel.json")
    app_js = (SITE / "assets/js/app.js").read_text(encoding="utf-8")
    if "/api/hospital-facilities" not in app_js or "resultOffset" not in app_js or "returnDistinctValues" not in app_js or "groupByFieldsForStatistics" not in app_js or "facilityGroups" not in app_js or "facilityGroup" not in app_js:
        errors.append("Homepage app is missing live query, source-driven district, state coverage or pagination logic")
except Exception as exc:
    errors.append(f"Invalid live query setup: {exc}")

# Validate the public subscription self-service and private admin routes.
try:
    plans_page = (SITE / "subscriptions/index.html").read_text(encoding="utf-8")
    claims_page = (SITE / "listing-claim/index.html").read_text(encoding="utf-8")
    privacy_page = (SITE / "privacy/index.html").read_text(encoding="utf-8")
    admin_page = (SITE / "admin/requests/index.html").read_text(encoding="utf-8")
    for form_id in ("requestStatusForm", "cancellationForm"):
        if f'id="{form_id}"' not in plans_page:
            errors.append(f"Subscription page is missing {form_id}")
    if "data-public-request-form" not in plans_page:
        errors.append("Subscription request form is missing")
    if "data-public-request-form" not in claims_page:
        errors.append("Hospital claim/correction form is missing")
    if 'id="privacyRequestForm"' not in privacy_page:
        errors.append("Privacy request form is missing")
    if 'Open secure admin console' not in admin_page or 'https://allhospital-admin.avnishahirwar.workers.dev/' not in admin_page:
        errors.append("Public admin page must link to the separate protected admin Worker")
    if 'adminLoginForm' in admin_page or 'adminToken' in admin_page or 'sessionStorage' in admin_page:
        errors.append("Public admin page must not collect or store credentials")
    if 'name="robots" content="noindex,nofollow"' not in admin_page:
        errors.append("Admin portal link must be marked noindex,nofollow")
    sitemap_text = (SITE / "sitemap.xml").read_text(encoding="utf-8")
    if "/admin/requests/" in sitemap_text:
        errors.append("Admin portal must not appear in sitemap")
    for asset in ("assets/js/subscription-requests.js", "assets/js/subscription-admin.js"):
        if not (SITE / asset).is_file():
            errors.append(f"Missing subscription/user-flow JavaScript asset: {asset}")
    worker_source = (ROOT / "workers/allhospital-public-requests/index.js").read_text(encoding="utf-8")
    for route in ("/api/request-status", "/api/cancel-subscription", "/api/privacy-request"):
        if route not in worker_source:
            errors.append(f"Public request Worker is missing route {route}")
    if "/api/admin/" in worker_source or "dispatchAdmin" in worker_source or "ADMIN_TOKEN" in worker_source:
        errors.append("Admin API must not be exposed on the public request Worker")
    admin_worker = (ROOT / "workers/allhospital-admin/index.js").read_text(encoding="utf-8")
    if "ctx.access.getIdentity()" not in admin_worker or "ADMIN_EMAIL_KEY = \"ADMIN_EMAIL\"" not in admin_worker or "env[ADMIN_EMAIL_KEY]" not in admin_worker:
        errors.append("Dedicated admin Worker must require a verified Cloudflare Access identity")
    if "/api/admin/requests" not in admin_worker or "confirmClearedCredit" not in admin_worker:
        errors.append("Dedicated admin Worker is missing protected request/payment actions")
    if "sessionStorage" in admin_worker or "Authorization" in admin_worker:
        errors.append("Dedicated admin Worker must not use browser bearer-token authentication")
    config_routes = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8")).get("rewrites", [])
    if not any(r.get("source") == "/api/:path*" and "allhospital-public-requests.avnishahirwar.workers.dev/api/:path*" in r.get("destination", "") for r in config_routes):
        errors.append("Vercel must proxy lifecycle API routes to the existing request Worker")
except Exception as exc:
    errors.append(f"Invalid subscription/customer-management pages: {exc}")


# Validate the public provenance and verification explanations.
try:
    about_page = (SITE / "about/index.html").read_text(encoding="utf-8")
    source_page = (SITE / "data-sources/index.html").read_text(encoding="utf-8")
    verification_page = (SITE / "verification/index.html").read_text(encoding="utf-8")
    homepage = (SITE / "index.html").read_text(encoding="utf-8")
    sitemap_text = (SITE / "sitemap.xml").read_text(encoding="utf-8")
    if "independent public-information directory" not in about_page:
        errors.append("About page is missing the original directory purpose statement")
    for phrase in ("280 unique profiles", "34 distinct State/UT labels", "36 official State/UT reference entries"):
        if phrase not in source_page:
            errors.append(f"Data source page is missing the coverage clarification: {phrase}")
    if "All 280 Madhya Pradesh document-based profiles are marked unverified" not in verification_page:
        errors.append("Verification page must disclose the current unverified status")
    if "Payment never changes" not in verification_page:
        errors.append("Verification page must separate payment from verification")
    if "/verification/" not in homepage or "/verification/" not in sitemap_text:
        errors.append("Verification standards page must be linked and included in the sitemap")
    if "friendlycalculator.in" in homepage or "AllHospital.in" in homepage:
        errors.append("Homepage contains an unrelated domain reference or unconnected custom-domain brand")
except Exception as exc:
    errors.append(f"Invalid public trust and verification pages: {exc}")


# Validate the public provenance and verification explanations.
try:
    about_page = (SITE / "about/index.html").read_text(encoding="utf-8")
    source_page = (SITE / "data-sources/index.html").read_text(encoding="utf-8")
    verification_page = (SITE / "verification/index.html").read_text(encoding="utf-8")
    homepage = (SITE / "index.html").read_text(encoding="utf-8")
    sitemap_text = (SITE / "sitemap.xml").read_text(encoding="utf-8")
    if "independent public-information directory" not in about_page:
        errors.append("About page is missing the original directory purpose statement")
    for phrase in ("280 unique profiles", "34 distinct State/UT labels", "36 official State/UT reference entries"):
        if phrase not in source_page:
            errors.append(f"Data source page is missing the coverage clarification: {phrase}")
    if "All 280 Madhya Pradesh document-based profiles are marked unverified" not in verification_page:
        errors.append("Verification page must disclose the current unverified status")
    if "Payment never changes" not in verification_page:
        errors.append("Verification page must separate payment from verification")
    if "/verification/" not in homepage or "/verification/" not in sitemap_text:
        errors.append("Verification standards page must be linked and included in the sitemap")
    if "friendlycalculator.in" in homepage or "AllHospital.in" in homepage:
        errors.append("Homepage contains an unrelated domain reference or unconnected custom-domain brand")
except Exception as exc:
    errors.append(f"Invalid public trust and verification pages: {exc}")

if errors:
    print("VALIDATION FAILED")
    for error in errors:
        print(" -", error)
    sys.exit(1)

print("VALIDATION PASSED")
print(" - Required homepage assets and SEO metadata present")
print(f" - {len(states)} States/UTs and {len(districts)} LGD district records validated")
print(f" - {len(rows)} source-attributed hospital records; duplicates/provenance checked")
