#!/usr/bin/env python3
"""Build AllHospital.in as a static, source-attributed GitHub Pages directory."""
import html
import json
import base64
import gzip
import os
import re
import shutil
import unicodedata
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "_site"
PUBLIC = ROOT / "public"
DATA = ROOT / "data"
BASE = os.environ.get(
    "ALLHOSPITAL_SITE_URL",
    "https://allhospital.vercel.app/"
).rstrip("/") + "/"

def slug(value):
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode()
    return re.sub(r"(^-|-$)", "", re.sub(r"[^a-z0-9]+", "-", text.lower()))

def esc(value):
    return html.escape(str(value or ""), quote=True)

def site_link(path=""):
    return BASE + str(path).lstrip("/")

def hospital_path(h):
    return "hospital/{}/{}/{}/".format(
        slug(h.get("state")),
        slug(h.get("district")),
        slug(h.get("name")) + "-" + slug(h.get("id"))
    )

def page_shell(title, description, canonical, body, depth=0, jsonld=None, robots="index,follow,max-image-preview:large"):
    asset = site_link("assets/css/styles.css")
    favicon = site_link("assets/favicon.svg")
    nav = site_link()
    ld = ""
    if jsonld is not None:
        ld = '<script type="application/ld+json">' + json.dumps(
            jsonld, ensure_ascii=False, separators=(",", ":")
        ).replace("</", "<\\/") + "</script>"
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title><meta name="description" content="{esc(description)}">
<meta name="robots" content="{esc(robots)}">
<link rel="canonical" href="{esc(canonical)}">\n<script>
(function () {{
  var path = window.location.pathname;
  var canonical = document.querySelector('link[rel="canonical"]');
  if (window.location.hostname === 'friendlycalculator.in' &&
      (path === '/allhospital' || path.indexOf('/allhospital/') === 0) && canonical) {{
    var destination = new URL(canonical.href);
    destination.search = window.location.search;
    destination.hash = window.location.hash;
    window.location.replace(destination.href);
  }}
}})();
</script>
<meta property="og:type" content="website"><meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}"><meta property="og:url" content="{esc(canonical)}">
<meta property="og:locale" content="en_IN"><meta name="twitter:title" content="{esc(title)}"><meta name="twitter:description" content="{esc(description)}">
<meta name="twitter:card" content="summary">
<link rel="stylesheet" href="{asset}"><link rel="icon" href="{favicon}" type="image/svg+xml">
{ld}
</head>
<body>
<a class="skip-link" href="#main">Skip to main content</a>
<header class="site-header"><div class="shell header-inner">
<a class="brand" href="{nav}"><span class="brand-mark">+</span><span class="brand-copy"><strong>AllHospital.in</strong><small>DIRECTORY</small></span></a>
<nav class="main-nav" aria-label="Main navigation"><a href="{nav}">Directory</a><a href="{site_link('about/')}">About</a><a href="{site_link('data-sources/')}">Data sources</a><a href="{site_link('listing-claim/')}">For hospitals</a></nav>
</div></header>
<main id="main" class="shell content-main">{body}</main>
<footer class="site-footer"><div class="shell footer-bottom"><span>© {date.today().year} AllHospital.in · Independent information directory</span><span>For emergencies in India, call 112.</span></div></footer>
</body></html>"""

def hospital_card(h):
    path = site_link(hospital_path(h))
    address = ", ".join(str(x) for x in (
        h.get("address"), h.get("city"), h.get("district"),
        h.get("state"), h.get("pinCode")
    ) if x)
    status = h.get("verificationStatus") == "verified"
    featured = h.get("featuredActive") is True
    specs = " · ".join(h.get("specialities") or [])
    badges = []
    if featured:
        badges.append('<span class="tag tag-featured">FEATURED</span>')
    badges.append(
        '<span class="tag tag-verified">✓ VERIFIED</span>' if status
        else '<span class="tag tag-muted">UNVERIFIED</span>'
    )
    contact = []
    if h.get("phone"):
        contact.append(f'<a href="tel:{esc(re.sub(r"[^+0-9]", "", str(h["phone"])))}">Call hospital</a>')
    if h.get("website") and str(h["website"]).startswith(("https://", "http://")):
        contact.append(f'<a href="{esc(h["website"])}" target="_blank" rel="noopener noreferrer">Official website</a>')
    contact_html = '<div class="hospital-links">' + " · ".join(contact) + "</div>" if contact else ""
    return (
        '<article class="hospital-card"><div class="hospital-card-top"><div>'
        f'<div class="hospital-type">{esc(h.get("facilityType") or "Hospital")}</div>'
        f'<h3><a href="{esc(path)}">{esc(h.get("name"))}</a></h3></div>'
        f'<div class="badges">{"".join(badges)}</div></div>'
        f'<p class="hospital-address">{esc(address or "Address not available in source record")}</p>'
        f'<div class="hospital-meta">{esc(h.get("ownership"))}{" · " + esc(specs) if specs else ""}</div>'
        + contact_html +
        f'<p class="listing-source">Source: {esc(h.get("sourceName"))} · {esc(h.get("sourceUpdatedAt") or "Update date not available")}</p>'
        '</article>'
    )

def hospital_detail(h):
    path = hospital_path(h)
    canonical = site_link(path)
    state_path = "states/" + slug(h.get("state")) + "/"
    district_path = "districts/" + slug(h.get("state")) + "/" + slug(h.get("district")) + "/"
    name = str(h.get("name") or "Hospital")
    address = ", ".join(str(x) for x in (
        h.get("address"), h.get("city"), h.get("district"),
        h.get("state"), h.get("pinCode")
    ) if x)
    photo = ""
    if h.get("photoUrl") and h.get("photoRights"):
        photo_url = str(h["photoUrl"])
        if photo_url.startswith(("https://", "http://")):
            photo = f'<figure><img src="{esc(photo_url)}" alt="{esc(name)}" loading="lazy" width="900"><figcaption>Image source and reuse rights: {esc(h.get("photoRights"))}</figcaption></figure>'
    details = [
        ("Facility type", h.get("facilityType")),
        ("Hospital ID", h.get("hospitalId")),
        ("Bed strength as listed in source", h.get("bedStrength")),
        ("Ownership", h.get("ownership")),
        ("Address", address),
        ("PIN code", h.get("pinCode")),
        ("Phone", h.get("phones") or h.get("phone")),
        ("Email", h.get("emails") or h.get("email")),
        ("Website", h.get("website")),
        ("Operator / management", h.get("ownerName")),
        ("Registration / accreditation", h.get("registrationId")),
        ("Specialities", ", ".join(h.get("specialities") or [])),
        ("Services", ", ".join(h.get("services") or [])),
        ("Emergency service", h.get("emergencyAvailability")),
        ("Last checked", h.get("lastChecked")),
        ("Source updated", h.get("sourceUpdatedAt"))
    ]
    rows = []
    for label, value in details:
        if value:
            if label == "Phone":
                values = value if isinstance(value, list) else [value]
                value = " · ".join(f'<a href="tel:{esc(re.sub(r"[^+0-9]", "", str(item)))}">{esc(item)}</a>' for item in values if item)
            elif label == "Email":
                values = value if isinstance(value, list) else [value]
                value = " · ".join(f'<a href="mailto:{esc(item)}">{esc(item)}</a>' for item in values if item)
            elif label == "Website" and str(value).startswith(("https://", "http://")):
                value = f'<a href="{esc(value)}" rel="nofollow noopener noreferrer">{esc(value)}</a>'
            else:
                value = esc(value)
            rows.append(f'<div class="profile-row"><dt>{esc(label)}</dt><dd>{value}</dd></div>')
    status = h.get("verificationStatus") == "verified"
    badge = '<span class="tag tag-verified">✓ VERIFIED</span>' if status else '<span class="tag tag-muted">UNVERIFIED</span>'
    if h.get("featuredActive"):
        badge += ' <span class="tag tag-featured">FEATURED LISTING</span>'
    source_url = h.get("sourceUrl") or ""
    source_link = f'<a href="{esc(source_url)}" rel="nofollow noopener noreferrer">{esc(h.get("sourceName") or "Source")}</a>' if str(source_url).startswith(("https://", "http://")) else esc(h.get("sourceName"))
    history_rows = []
    for source_record in h.get("sourceRecords", []):
        record_label = esc(source_record.get("sourceName") or "Source")
        document = esc(source_record.get("sourceDocument") or "")
        source_date = esc(source_record.get("sourceDocumentDate") or "Date not supplied")
        date_meaning = esc(source_record.get("sourceDateMeaning") or "")
        record_no = source_record.get("sourceRecordNumber")
        record_id = f" · row {esc(record_no)}" if record_no is not None else ""
        section_label = f" · {esc(source_record.get('sourceSection'))}" if source_record.get("sourceSection") else ""
        record_url = source_record.get("sourceUrl")
        source_anchor = f'<a href="{esc(record_url)}" rel="nofollow noopener noreferrer">{record_label}</a>' if str(record_url or "").startswith(("https://", "http://")) else record_label
        history_rows.append(f"<li>{source_anchor} — {document} · document metadata date: {source_date}{section_label}{record_id}. {date_meaning}</li>")
    source_history_html = "<ul>" + "".join(history_rows) + "</ul>" if history_rows else "<p>Source record history unavailable.</p>"
    status_notice = esc(h.get("listingStatus") or "Source-listed; current status not rechecked.")
    body = f"""
<p class="eyebrow eyebrow-dark">HOSPITAL PROFILE</p>
<p class="breadcrumbs"><a href="{site_link()}">India</a> / <a href="{site_link(state_path)}">{esc(h.get("state"))}</a> / <a href="{site_link(district_path)}">{esc(h.get("district"))}</a></p>
<h1>{esc(name)}</h1><p>{badge}</p>
<p class="lead">{esc(h.get("facilityType") or "Hospital")} in {esc(h.get("district"))}, {esc(h.get("state"))}.</p>
{photo}
<section class="content-card"><h2>Hospital information</h2><dl class="profile-details">{"".join(rows) if rows else "<p>Detailed public contact information has not yet been supplied by a verified source.</p>"}</dl></section>
<section class="content-card"><h2>Verification and listing status</h2>
<p>{"This listing has a separate evidence review." if status else "This listing is currently unverified. Its presence in this directory is not an endorsement."}</p>
<p>Paid or featured placement does not create a Verified badge.</p>
</section>
<section class="content-card"><h2>Source and update history</h2><p>Primary source: {source_link or "Not recorded"}</p>
{source_history_html}
<p>Last processed by directory: {esc(h.get("lastChecked") or "Not recorded")}</p>
<p><strong>Status caveat:</strong> {status_notice}. Historic document inclusion is not proof of current empanelment, hospital operation, or current bed capacity.</p></section>
<p class="notice">Call the hospital to confirm its current address, contact details and services before travelling. For emergencies in India, call 112.</p>
<p><a href="{site_link()}">← Back to the directory</a></p>"""
    jsonld = {
        "@context": "https://schema.org",
        "@type": "Hospital",
        "name": name,
        "url": canonical,
        "address": {
            "@type": "PostalAddress",
            "streetAddress": h.get("address"),
            "addressLocality": h.get("city") or h.get("district"),
            "addressRegion": h.get("state"),
            "postalCode": h.get("pinCode"),
            "addressCountry": "IN"
        }
    }
    for key, prop in (("phone", "telephone"), ("email", "email"), ("website", "sameAs")):
        if h.get(key):
            jsonld[prop] = h[key]
    if h.get("photoUrl") and h.get("photoRights"):
        jsonld["image"] = h["photoUrl"]
    if h.get("latitude") and h.get("longitude"):
        jsonld["geo"] = {"@type":"GeoCoordinates","latitude":h["latitude"],"longitude":h["longitude"]}
    return page_shell(
        f"{name} in {h.get('district')}, {h.get('state')} | AllHospital.in",
        f"Find contact details, location and public information for {name} in {h.get('district')}, {h.get('state')}.",
        canonical, body, jsonld=jsonld
    )


def merge_mp_advisory(hospital_data, advisory_data):
    """Merge the historic MP private-hospital advisory without creating duplicate profiles."""
    source = advisory_data.get("source", {})
    records = advisory_data.get("records", [])
    summary = advisory_data.get("importSummary", {})
    if len(records) != 220 or summary.get("totalRows") != 220:
        raise ValueError("MP advisory must contain exactly 220 source rows")
    if summary.get("alreadyEmpanelledRows") != 146 or summary.get("temporaryEmpanelmentRows") != 74:
        raise ValueError("MP advisory section counts do not match the supplied document")
    ids = [str(r.get("hospitalId") or "").strip().upper() for r in records]
    if any(not x for x in ids) or len(ids) != len(set(ids)):
        raise ValueError("MP advisory Hospital IDs must be present and unique")

    hospitals = hospital_data.setdefault("hospitals", [])
    by_id = {}
    by_name_district = {}
    def norm(value):
        return re.sub(r"[^a-z0-9]+", "", unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().lower())
    for h in hospitals:
        hid = str(h.get("hospitalId") or "").strip().upper()
        if hid:
            by_id.setdefault(hid, []).append(h)
        key = (norm(h.get("name")), norm(h.get("district")), norm(h.get("state")))
        by_name_district.setdefault(key, []).append(h)

    matched_by_id = 0
    matched_by_name = 0
    added = 0
    for record in records:
        hospital_id = str(record["hospitalId"]).strip().upper()
        name = str(record["name"]).strip()
        district = str(record["district"]).strip()
        if not name or not district:
            raise ValueError(f"MP advisory row {record.get('recordNumber')} is missing name or district")
        match = None
        id_matches = by_id.get(hospital_id, [])
        if len(id_matches) == 1:
            match = id_matches[0]
            matched_by_id += 1
        elif len(id_matches) > 1:
            raise ValueError(f"Duplicate existing Hospital ID: {hospital_id}")
        else:
            key = (norm(name), norm(district), norm("Madhya Pradesh"))
            name_matches = by_name_district.get(key, [])
            if len(name_matches) == 1:
                match = name_matches[0]
                matched_by_name += 1
            elif len(name_matches) > 1:
                raise ValueError(f"Ambiguous exact name/district match in MP advisory: {name}, {district}")

        section = "Already empanelled" if record.get("section") == "already_empanelled" else "Temporary empanelment"
        source_record = {
            "sourceName": source.get("sourceName", "Madhya Pradesh private hospital empanelment advisory (user-supplied PDF)"),
            "sourceDocument": source.get("sourceDocument", "7101.MP_advisory_private_hospitals_June18.pdf"),
            "sourceDocumentDate": source.get("sourceDocumentDate", "2020-06-18"),
            "sourceDateMeaning": source.get("sourceDateMeaning", "PDF creation date; historical document date, not a verified effective date."),
            "sourceSection": section,
            "sourceRecordNumber": record.get("recordNumber"),
            "hospitalId": hospital_id,
            "sourcePdfPage": record.get("sourcePdfPage")
        }
        emails = [x for x in record.get("emails", []) if x]
        phones = [x for x in record.get("phones", []) if x]
        if match is not None:
            match.setdefault("sourceRecords", [])
            if not any(
                sr.get("sourceDocument") == source_record["sourceDocument"]
                and sr.get("sourceSection") == section
                and sr.get("sourceRecordNumber") == record.get("recordNumber")
                for sr in match["sourceRecords"]
            ):
                match["sourceRecords"].append(source_record)
            if not match.get("email") and emails:
                match["email"] = emails[0]
            if not match.get("phone") and phones:
                match["phone"] = phones[0]
            if phones:
                known = match.get("phones") or ([match["phone"]] if match.get("phone") else [])
                match["phones"] = list(dict.fromkeys([*known, *phones]))
            if emails:
                known = match.get("emails") or ([match["email"]] if match.get("email") else [])
                match["emails"] = list(dict.fromkeys([*known, *emails]))
            if not match.get("listingStatus"):
                match["listingStatus"] = "Historical 18 June 2020 advisory entry; current empanelment and operating status not rechecked."
            match.setdefault("verificationStatus", "unverified")
            if hospital_id != str(match.get("hospitalId") or "").strip().upper():
                match.setdefault("alternateHospitalIds", [])
                if hospital_id not in match["alternateHospitalIds"]:
                    match["alternateHospitalIds"].append(hospital_id)
        else:
            new_profile = {
                "id": "mp-advisory-" + slug(hospital_id),
                "name": name,
                "state": "Madhya Pradesh",
                "district": district,
                "facilityType": "Private hospital (source advisory)",
                "hospitalId": hospital_id,
                "email": emails[0] if emails else None,
                "emails": emails,
                "phone": phones[0] if phones else None,
                "phones": phones,
                "verificationStatus": "unverified",
                "listingStatus": "Historical 18 June 2020 advisory entry; current empanelment and operating status not rechecked.",
                "sourceName": source.get("sourceName", "Madhya Pradesh private hospital empanelment advisory (user-supplied PDF)"),
                "sourceRecords": [source_record]
            }
            hospitals.append(new_profile)
            by_id.setdefault(hospital_id, []).append(new_profile)
            key = (norm(name), norm(district), norm("Madhya Pradesh"))
            by_name_district.setdefault(key, []).append(new_profile)
            added += 1

    import_summary = hospital_data.setdefault("importSummary", {})
    import_summary["baseUniqueHospitalProfiles"] = import_summary.get("uniqueHospitalProfiles", len(hospitals) - added)
    import_summary["advisoryDocumentRecords"] = len(records)
    import_summary["advisoryAlreadyEmpanelledRows"] = summary["alreadyEmpanelledRows"]
    import_summary["advisoryTemporaryEmpanelmentRows"] = summary["temporaryEmpanelmentRows"]
    import_summary["advisoryMatchedByHospitalId"] = matched_by_id
    import_summary["advisoryMatchedByExactNameDistrict"] = matched_by_name
    import_summary["advisoryAddedProfiles"] = added
    import_summary["uniqueHospitalProfiles"] = len(hospitals)
    return hospital_data

def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(PUBLIC, OUT)
    shutil.copytree(DATA, OUT / "data", ignore=shutil.ignore_patterns("incoming", "sources"))

    # Source-reviewed Madhya Pradesh hospital records supplied as a compressed,
    # version-controlled import payload. Keep the source payload out of public output.
    mp_payload = DATA / "sources" / "mp-hospital-records.json.gz.b64"
    if mp_payload.is_file():
        compressed = base64.b64decode(mp_payload.read_text(encoding="ascii").strip())
        hospital_data = json.loads(gzip.decompress(compressed).decode("utf-8"))
        summary = hospital_data.get("importSummary", {})
        if summary.get("uniqueHospitalProfiles") != len(hospital_data.get("hospitals", [])):
            raise ValueError("Madhya Pradesh import summary does not match its hospital profiles")
        if any(h.get("verificationStatus") == "verified" for h in hospital_data["hospitals"]):
            raise ValueError("Historical source import must not assign Verified badges")
        (OUT / "data" / "hospitals.json").write_text(
            json.dumps(hospital_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    else:
        hospital_data = json.loads((OUT / "data/hospitals.json").read_text(encoding="utf-8"))

    # Merge the 2020 private-hospital advisory as a separate, source-attributed
    # supplement. Hospital IDs are preferred; an exact name+district match is
    # used only when it identifies one unambiguous existing profile.
    advisory_payload = DATA / "sources" / "mp-hospital-advisory.json.gz.b64"
    if advisory_payload.is_file():
        advisory_compressed = base64.b64decode(advisory_payload.read_text(encoding="ascii").strip())
        advisory_data = json.loads(gzip.decompress(advisory_compressed).decode("utf-8"))
        hospital_data = merge_mp_advisory(hospital_data, advisory_data)
        (OUT / "data" / "hospitals.json").write_text(
            json.dumps(hospital_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )

    pages = {
        "about": (
            "About AllHospital.in",
            "An independent directory for discovering hospitals and healthcare facilities across India.",
            "<h1>About AllHospital.in</h1><p>AllHospital.in is an independent public information directory for government and private hospitals. It is not a government department, healthcare provider or emergency service.</p><p>Facility details can change. Contact the hospital directly to confirm services before travelling.</p>"
        ),
        "data-sources": (
            "Hospital data sources",
            "Live India health-facility source, ABDM Health Facility Registry and Local Government Directory references.",
            '<h1>Data sources and verification</h1><p>The State selector uses 36 State/UT references from the Ministry of Panchayati Raj LGD master. After a State is selected, the District dropdown shows the full current LGD district list (785 district references across India) and also preserves any additional exact/legacy district labels found in the live facility source. Districts with no exact live-source label remain selectable but may return no results; source labels are displayed separately to avoid silently mapping an older district name to a different current district. The Esri India Living Atlas layer reports 165,111 combined health-facility rows, not hospital-only rows. A separate Madhya Pradesh document-based supplement combines the 175-entry Ayushman Bharat MP Final Letter 2020 list, the 69-entry HRP Speciality list, and a separate 220-row private-hospital advisory (146 already-empanelled-list rows and 74 temporary-empanelment rows). Advisory records are merged into existing profiles by Hospital ID or an unambiguous exact name+district match to avoid duplicates. These historic document entries are not confirmation of current empanelment or current operation; the HRP PDF date is file metadata, not a verified effective date. The homepage defaults to 9 explicit hospital categories (2,024 rows); visitors can switch to Primary & community care (160,563), Other facility types (2,524), or All facilities (165,111). Counts are source query snapshots from 26 December 2026, not a complete national hospital census. The live state query currently returns 34 distinct state/UT labels: Andaman & Nicobar Islands, Ladakh and Lakshadweep are absent, and Kerala has only two rows. Available source fields include facility name, type, address, locality, district, state, PIN, landline and coordinates. Government/private ownership, speciality, email, website, owner/operator and photos are not exposed. Its service metadata does not state a current refresh date or redistribution licence; results are displayed source-listed, not independently verified.</p><ul><li><a href="https://data.gov.in/catalog/hospital-directory-national-health-portal">National Hospital Directory</a></li><li><a href="https://facility.abdm.gov.in/">ABDM Health Facility Registry</a></li><li><a href="https://livingatlas.esri.in/server/rest/services/LivingAtlas/IND_Hospital_Directory/MapServer/0">India Hospital Directory feature layer</a></li><li><a href="https://data.gov.in/catalog/local-government-directory-lgd">Local Government Directory</a></li><li><a href="https://ayushmanbharat.mp.gov.in/uploads/media/Final_letter_2020.pdf">Ayushman Bharat Madhya Pradesh — Final Letter 2020 hospital list</a> (historical; 175 rows)</li><li>HRP Speciality’s Empaneled Hospital list (user-supplied PDF; 69 rows; PDF metadata date only, effective date not confirmed)</li><li>Madhya Pradesh private hospital empanelment advisory (user-supplied PDF; 220 rows: 146 already-empanelled-list entries and 74 temporary-empanelment entries; PDF metadata date 2020-06-18, not a verified effective date)</li><li><a href="https://cmdashboard.mp.gov.in/CMOPortal/CMRF/Admin/ReportForm/frmHospitalWiseReport.aspx">Madhya Pradesh CM Dashboard — CMRF Hospital-wise Report</a> (authorized login required; separate source not yet imported)</li></ul><p>A paid featured placement is promotional. It never automatically grants a Verified badge.</p>'
        ),
        "listing-claim": (
            "For hospitals | Claim or correct a listing",
            "Information for hospitals that want to correct public directory details.",
            """<h1>Digital presence services for hospitals and healthcare organisations</h1>
<p>AllHospital is an independent hospital-information directory. Basic directory access remains free for the public. Our optional B2B services help hospitals keep approved public information organised and maintain their digital presence. Fees are for defined digital work only; they are not a clinical endorsement, a patient referral fee or a promise of search ranking.</p>
<div class="service-grid">
<article class="service-card"><p class="service-eyebrow">ONE-TIME</p><h2>Profile Setup</h2><p class="service-price">₹2,999 <span>/ setup</span></p><p>Institutional identity and contact review, formatting of a hospital-approved description, and links to official channels. Source and review status remain visible.</p></article>
<article class="service-card"><p class="service-eyebrow">MONTHLY</p><h2>Presence Care</h2><p class="service-price">₹1,499 <span>/ month</span></p><p>One listing maintained, up to two factual updates each month, a quarterly contact recheck and a monthly change summary.</p></article>
<article class="service-card"><p class="service-eyebrow">MONTHLY</p><h2>Website &amp; Directory Care</h2><p class="service-price">₹4,999 <span>/ month</span></p><p>Presence Care plus one small website or content update each month, technical profile checks and a monthly activity summary.</p></article>
<article class="service-card"><p class="service-eyebrow">MULTI-LOCATION</p><h2>Healthcare Network</h2><p class="service-price">From ₹14,999 <span>/ month</span></p><p>Scoped support for five or more locations, centralised change requests and a monthly data-quality report.</p></article>
</div>
<h2>Optional project work</h2>
<ul><li>Hospital microsite setup: from ₹7,500 one-time.</li><li>Additional location onboarding: from ₹999 per location.</li><li>Bulk data cleanup: quoted after source, volume and permitted-use review.</li></ul>
<p class="service-note"><strong>International reference pricing:</strong> Profile Setup US$79; Presence Care US$49/month; Website &amp; Directory Care US$149/month; Healthcare Network from US$499/month; microsite from US$199; additional location from US$29. These are indicative pilot prices only. International onboarding begins only after an appropriate inward-payment route, invoice requirements and local compliance are confirmed.</p>
<h2>How a service engagement works</h2>
<ol class="service-steps"><li><strong>Scope:</strong> We agree in writing on the locations, updates, deliverables, exclusions and turnaround time.</li><li><strong>Invoice:</strong> You receive an invoice or pro-forma invoice from the verified service provider.</li><li><strong>Payment:</strong> Payment instructions are provided on that invoice. Work starts after the amount is confirmed in the receiving bank account.</li><li><strong>Delivery:</strong> Changes are made against approved source information, with a written completion summary.</li></ol>
<div class="service-warning"><strong>Payment and contact status:</strong> Online card checkout, automatic subscriptions and claim/document uploads are not enabled yet. No payment is due through this page. Do not transfer money to an individual or scan an unverified QR code. The official enquiry channel and payment instructions must be published and verified before accepting orders.</div>
<h2>What payment does not buy</h2>
<ul><li>Payment never automatically grants a Verified badge. Verification is a separate evidence review with a stated scope and review date.</li><li>Payment does not buy an undisclosed ranking advantage, government recognition, clinical endorsement, patient referrals or guaranteed traffic.</li><li>We do not sell patient data or accept patient medical records, symptoms or treatment enquiries through this directory.</li></ul>
<h2>Listing corrections and claims</h2>
<p>This website does not yet accept account registrations, document uploads or online claim submissions. Do not send identity documents, patient information or confidential material through public GitHub issues. A secure official submission channel must be configured before claims are accepted.</p>"""
        ),
        "privacy": (
            "Privacy policy | AllHospital.in",
            "How AllHospital uses organisation contact details for directory, service and subscription requests.",
            """<h1>Privacy policy</h1>
<p>This policy explains the business-contact information collected through AllHospital service, subscription, listing claim/correction, cancellation and privacy-request forms.</p>
<h2>Information collected</h2>
<p>We may collect organisation/facility name, an authorised contact's name and role, work email, business phone, country, selected plan, number of locations, short service message, request/subscription references and request status. We do not ask for patient names, medical records, symptoms, diagnoses, identity documents or patient-level health information. Do not enter such information in any form.</p>
<h2>Why it is used</h2>
<p>Business contact details are used to respond to service enquiries, review listing corrections, administer subscriptions and manual renewals, handle cancellations and privacy requests, prevent spam and maintain appropriate business records. We do not sell patient data.</p>
<h2>Payments and security</h2>
<p>Payment occurs outside this website after an invoice is issued, through bank transfer or a bank-approved merchant UPI method. This website does not collect card data, UPI PINs, OTPs, bank passwords or payment credentials. Form submissions are rate-limited and kept in a restricted application database. The public directory is separate from private request records.</p>
<h2>Retention and rights</h2>
<p>Requests are retained while processed and service/invoice records as needed to administer the service and meet applicable legal/accounting duties. You may request access, correction or deletion through the Privacy Data Request form on the <a href="{site_link('listing-claim/')}">For Hospitals</a> page. Deletion may be limited where a legal, security or accounting record must be retained.</p>
<h2>Sharing and public information</h2>
<p>We do not sell personal information. Business contact details may be accessed by authorised operators and service providers used to host or secure the directory/request database, only as needed to provide the service or comply with law. Public hospital/facility information is source-attributed where possible and marked unverified when independent verification has not been completed.</p>
<h2>Questions</h2>
<p>Use the <a href="{site_link('listing-claim/')}">For Hospitals</a> page to submit a privacy request. Do not submit passwords, identity documents or patient details. This operational notice does not replace country-specific legal review.</p>"""
        ),
        "terms": (
            "Terms and service conditions | AllHospital.in",
            "Terms for using the hospital directory and its optional digital-presence services.",
            """<h1>Terms and service conditions</h1>
<h2>Directory use</h2>
<p>AllHospital is an independent information directory, not a government website, hospital, healthcare provider, medical advice service or emergency dispatch service. Directory information may be incomplete or out of date. Confirm services and contact details directly before travelling. For emergencies in India call 112.</p>
<h2>Paid services</h2>
<p>Paid services cover only deliverables in an accepted quotation or service agreement. Basic public directory access remains free. Paid placement is promotional and never automatically grants a Verified badge, clinical endorsement, patient referrals, higher verification status or guaranteed search ranking.</p>
<h2>Invoices and monthly subscriptions</h2>
<p>Monthly subscriptions are billed manually by invoice. Payment is made by bank transfer or a bank-approved merchant UPI method using the beneficiary details on a verified invoice. A subscription becomes active only after the receiving bank confirms payment. Each renewal requires a new invoice and manual payment. No automatic card charge, UPI AutoPay mandate or recurring debit is active through this website.</p>
<h2>Cancellation and refunds</h2>
<p>A customer may submit a cancellation request on the For Hospitals page. When approved, future manual renewals stop; the already-paid service period remains valid through its recorded end date unless the accepted agreement or applicable law says otherwise. Refunds are handled under the written agreement and applicable law; this page does not promise an unconditional or automatic refund.</p>
<h2>Customer responsibilities and limits</h2>
<p>You must be authorised to represent the organisation when submitting a claim or service request. Provide accurate business contact details and only information you are entitled to share. Do not submit patient health information, identity documents, passwords, payment PINs, OTPs or confidential clinical data. We do not promise search ranking, traffic, patient enquiries, patient referrals, clinical outcomes, government recognition or accreditation.</p>
<h2>Questions and corrections</h2>
<p>Use the <a href="{site_link('listing-claim/')}">For Hospitals</a> page for a service enquiry, listing claim/correction or cancellation request. These terms should be reviewed by a qualified adviser for each country in which services are sold.</p>"""
        ),
        "admin/subscriptions": (
            "AllHospital Admin | Subscriptions",
            "Restricted operational console for AllHospital subscription, claim and privacy request management.",
            """<section class="admin-console">
<h1>AllHospital administration</h1>
<p>This console displays organisation contact details and payment-status records. Access is checked by the API. Never use it on a shared device.</p>
<form id="adminLoginForm" class="admin-login">
<div class="form-field"><label for="adminToken">Admin access key</label><input id="adminToken" name="adminToken" type="password" required autocomplete="current-password"></div>
<button class="button" type="submit">Unlock console</button><button class="button button-outline" id="adminLogout" type="button">Log out</button>
<p id="adminStatus" class="form-status" role="status" aria-live="polite"></p>
</form>
<div id="adminPanel" hidden>
<div class="admin-toolbar"><p id="adminCounts" aria-live="polite">Loading records…</p><button type="button" class="button button-outline" id="adminRefresh">Refresh</button></div>
<section class="admin-section"><h2>Subscription requests</h2><div id="adminRequests" class="admin-records"></div></section>
<section class="admin-section"><h2>Subscriptions</h2><div id="adminSubscriptions" class="admin-records"></div></section>
<section class="admin-section"><h2>Cancellation requests</h2><div id="adminCancellations" class="admin-records"></div></section>
<section class="admin-section"><h2>Hospital claims / corrections</h2><div id="adminClaims" class="admin-records"></div></section>
<section class="admin-section"><h2>Privacy requests</h2><div id="adminPrivacy" class="admin-records"></div></section>
</div></section>
<script defer src="{site_link('assets/js/subscriptions-admin.js')}"></script>"""
        )

    }

    for route, (title, description, body) in pages.items():
        folder = OUT / route
        folder.mkdir(parents=True, exist_ok=True)
        page = page_shell(title + " | AllHospital.in", description, site_link(route + "/"),
                          f'<section class="content-card">{body}<p><a href="{site_link()}">← Back to directory</a></p></section>',
                          robots="noindex,nofollow" if route == "admin/subscriptions" else "index,follow,max-image-preview:large")
        (folder / "index.html").write_text(page, encoding="utf-8")

    admin_data = json.loads((OUT / "data/india-admin.json").read_text(encoding="utf-8"))
    hospitals = [h for h in hospital_data.get("hospitals", []) if h.get("status") != "hidden"]
    pages_count = 1 + len(pages)
    sitemap_urls = [site_link()] + [site_link(route + "/") for route in pages if route != "admin/subscriptions"]

    # Publish useful state and district landing pages only when verified source-backed listings exist.
    by_state = {}
    by_district = {}
    for h in hospitals:
        by_state.setdefault(h.get("state"), []).append(h)
        by_district.setdefault((h.get("state"), h.get("district")), []).append(h)

    for state, items in by_state.items():
        if not state or not items:
            continue
        route = "states/" + slug(state) + "/"
        cards = "".join(hospital_card(h) for h in sorted(items, key=lambda x: x.get("name", "").casefold()))
        body = f'<p class="eyebrow eyebrow-dark">STATE HOSPITAL DIRECTORY</p><h1>Hospitals in {esc(state)}</h1><p class="lead">Source-attributed public listings in {esc(state)}.</p><div class="hospital-grid">{cards}</div><p><a href="{site_link()}">← Back to India directory</a></p>'
        folder = OUT / route
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "index.html").write_text(page_shell(
            f"Hospitals in {state} | AllHospital.in",
            f"Find government and private hospitals in {state}, India, with source-attributed public information.",
            site_link(route), body
        ), encoding="utf-8")
        sitemap_urls.append(site_link(route))
        pages_count += 1

    for (state, district), items in by_district.items():
        if not state or not district or not items:
            continue
        route = "districts/" + slug(state) + "/" + slug(district) + "/"
        cards = "".join(hospital_card(h) for h in sorted(items, key=lambda x: x.get("name", "").casefold()))
        body = f'<p class="eyebrow eyebrow-dark">DISTRICT HOSPITAL DIRECTORY</p><h1>Hospitals in {esc(district)}, {esc(state)}</h1><p class="lead">Government and private facilities with source details.</p><div class="hospital-grid">{cards}</div><p><a href="{site_link()}">← Back to India directory</a></p>'
        folder = OUT / route
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "index.html").write_text(page_shell(
            f"Hospitals in {district}, {state} | AllHospital.in",
            f"Search hospitals in {district}, {state}. Review location, public contact information and source details.",
            site_link(route), body
        ), encoding="utf-8")
        sitemap_urls.append(site_link(route))
        pages_count += 1

    for h in hospitals:
        route = hospital_path(h)
        folder = OUT / route
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "index.html").write_text(hospital_detail(h), encoding="utf-8")
        sitemap_urls.append(site_link(route))
        pages_count += 1

    mp_hospitals = [h for h in hospitals if h.get("state") == "Madhya Pradesh"]
    if mp_hospitals and (OUT / "index.html").is_file():
        # Keep homepage counts aligned with the merged static MP profile directory.
        homepage_path = OUT / "index.html"
        homepage_html = homepage_path.read_text(encoding="utf-8")
        homepage_html = homepage_html.replace(
            "Madhya Pradesh document lists (211 historic profiles)",
            f"Madhya Pradesh document lists ({len(mp_hospitals)} historic profiles)"
        )
        homepage_html = homepage_html.replace(
            "adds 211 Madhya Pradesh profiles from two source documents",
            f"adds {len(mp_hospitals)} Madhya Pradesh profiles from three historical source documents"
        )
        homepage_html = homepage_html.replace(
            "Browse the 211 Madhya Pradesh document listings",
            f"Browse the {len(mp_hospitals)} Madhya Pradesh document listings"
        )
        homepage_path.write_text(homepage_html, encoding="utf-8")
    if mp_hospitals:
        route = "madhya-pradesh/empanelled-hospitals/"
        cards = "".join(hospital_card(h) for h in sorted(mp_hospitals, key=lambda x: (str(x.get("district", "")).casefold(), str(x.get("name", "")).casefold())))
        mp_body = (
            '<p class="eyebrow eyebrow-dark">SOURCE-BASED MADHYA PRADESH LIST</p>'
            '<h1>Hospital listings from Madhya Pradesh documents</h1>'
            f'<p class="lead">{len(mp_hospitals)} unique directory profiles from the Ayushman Bharat MP Final Letter 2020, the HRP Speciality list, and a separate 220-row private-hospital advisory (146 already-empanelled-list entries and 74 temporary-empanelment entries). Duplicate profiles are merged by Hospital ID or unambiguous exact name and district.</p>'
            '<p class="notice">These are historical source-listed entries, not a current official empanelment register. Current empanelment, operational status, phone numbers and services have not been independently rechecked. Bed strengths are reproduced only where the 2020 document supplied them.</p>'
            f'<div class="hospital-grid">{cards}</div>'
            '<p><a href="' + site_link() + '">← Back to India directory</a></p>'
        )
        folder = OUT / route
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "index.html").write_text(page_shell(
            "Madhya Pradesh hospital listings | AllHospital.in",
            f"Browse {len(mp_hospitals)} source-attributed Madhya Pradesh hospital profiles from three historical source documents, with source history and current-status caveats.",
            site_link(route), mp_body
        ), encoding="utf-8")
        sitemap_urls.append(site_link(route))
        pages_count += 1

    (OUT / "404.html").write_text(page_shell(
        "Page not found | AllHospital.in",
        "The requested AllHospital.in page could not be found.",
        site_link("404.html"),
        '<section class="content-card"><h1>Page not found</h1><p>The page may have moved or the hospital record may no longer be published.</p><p><a href="' + site_link() + '">Return to the directory</a></p></section>'
    ), encoding="utf-8")

    # Rewrite production-domain canonicals/links until the custom domain is purchased.
    for path in OUT.rglob("*"):
        if path.is_file() and path.suffix.lower() in {".html", ".txt", ".yaml", ".yml"}:
            text = path.read_text(encoding="utf-8")
            text = text.replace("https://allhospital.in/", BASE)
            text = text.replace("https://allhospital.in", BASE.rstrip("/"))
            path.write_text(text, encoding="utf-8")

    (OUT / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nSitemap: {BASE}sitemap.xml\n",
        encoding="utf-8"
    )
    today = date.today().isoformat()
    sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n'
    sitemap += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    sitemap += "".join(
        f"<url><loc>{esc(url)}</loc><lastmod>{today}</lastmod></url>\n"
        for url in sorted(set(sitemap_urls))
    )
    sitemap += "</urlset>\n"
    (OUT / "sitemap.xml").write_text(sitemap, encoding="utf-8")
    print(f"Built {pages_count} pages and {len(hospitals)} hospital profiles; loaded {len(admin_data.get('districts', []))} districts into {OUT}")

if __name__ == "__main__":
    main()
