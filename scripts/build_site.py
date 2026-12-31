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
<meta property="og:type" content="website"><meta property="og:site_name" content="AllHospital.in"><meta property="og:title" content="{esc(title)}">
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
<nav class="main-nav" aria-label="Main navigation"><a href="{nav}">Directory</a><a href="{site_link('methodology/')}">How we work</a><a href="{site_link('data-sources/')}">Data sources</a><a href="{site_link('subscriptions/')}">For hospitals</a><a href="{site_link('listing-claim/')}">Corrections</a></nav>
</div></header>
<main id="main" class="shell content-main">{body}</main>
<footer class="site-footer"><div class="shell footer-bottom"><span>© {date.today().year} AllHospital · Independent information directory</span><span><a href="{site_link('about/')}">About</a> · <a href="{site_link('methodology/')}">Methodology</a> · <a href="{site_link('data-sources/')}">Sources</a> · <a href="{site_link('contact/')}">Contact</a> · <a href="{site_link('subscriptions/')}">For hospitals</a> · <a href="{site_link('privacy/')}">Privacy</a> · <a href="{site_link('terms/')}">Terms</a> · India emergency: 112.</span></div></footer>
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
            "About AllHospital",
            "What AllHospital does, what its directory does not claim, and how source transparency guides the service.",
            "<h1>About AllHospital</h1>\n<p class=\"lead\">A searchable directory for finding public information about hospitals and health facilities—built around clear sources, honest coverage notes and direct confirmation.</p>\n<section class=\"editorial-block\"><h2>Our purpose</h2><p>AllHospital organises facility information into a practical search experience. People can filter by state, district and facility type, open a listing, inspect where its information came from and contact the facility directly. The directory is free to search.</p></section>\n<section class=\"editorial-block\"><h2>What makes this directory different</h2><ul><li><strong>Source before claims:</strong> we show which source supplied a listing and distinguish a live source entry from a historical document record.</li><li><strong>Missing means missing:</strong> we do not invent ownership, specialties, email addresses, websites, bed capacity or service availability when a source does not provide them.</li><li><strong>Verification is separate:</strong> a source-listed facility is not automatically verified, endorsed or recommended.</li><li><strong>Promotion is separate:</strong> a paid service or featured placement cannot buy a Verified badge or a medical-quality score.</li><li><strong>Corrections are welcome:</strong> authorised facility representatives can submit a factual claim or correction for review.</li></ul></section>\n<section class=\"editorial-block\"><h2>What AllHospital is not</h2><p>AllHospital is not a government portal, hospital operator, ambulance or emergency dispatch service, medical advice provider, accreditation body or clinical ranking service. It does not assess treatment quality, doctor performance, bed availability or patient outcomes.</p></section>\n<section class=\"editorial-block\"><h2>Current coverage, stated plainly</h2><p>The national search uses a live third-party health-facility layer containing mixed facility types—not hospitals alone. The layer currently returns 34 distinct State/UT labels. A separate Madhya Pradesh supplement contains 280 unique profiles drawn from historical documents; all of those profiles remain unverified, and current empanelment and operational status have not been rechecked.</p><p>These limits matter. A zero-result search does not prove that a district has no hospital, and a listing does not prove that a facility is currently operating. Read <a href=\"{site_link('data-sources/')}\">Data sources</a> and <a href=\"{site_link('methodology/')}\">How we work</a> before relying on a record.</p></section>\n<section class=\"editorial-block\"><h2>Corrections and questions</h2><p>Use the <a href=\"{site_link('listing-claim/')}\">claim and correction form</a> for facility information, the <a href=\"{site_link('subscriptions/')}\">hospital services page</a> for business enquiries, or the <a href=\"{site_link('privacy/')}\">privacy form</a> for requests about business contact information.</p></section>"
        ),
        "data-sources": (
            "Data sources and coverage",
            "Read the live source, administrative reference and historical Madhya Pradesh supplement—and understand each dataset's limitations.",
            "<h1>Data sources and coverage</h1>\n<p class=\"lead\">The directory combines one live third-party facility layer, an official administrative-area reference and a separate Madhya Pradesh document supplement. These sources are not interchangeable, and none should be read as a complete, current national hospital census.</p>\n<div class=\"source-card-grid\">\n<article class=\"source-card\"><p class=\"source-eyebrow\">LIVE NATIONAL SEARCH</p><h2>Esri India Living Atlas</h2><p><a href=\"https://livingatlas.esri.in/server/rest/services/LivingAtlas/IND_Hospital_Directory/MapServer/0\" rel=\"noopener noreferrer\">Hospital Directory of India feature layer</a></p><p>Snapshot checked 26 December 2026: 165,111 rows across hospitals and other facility types. The layer includes Sub-centres, PHCs, CHCs, dispensaries, clinics and hospitals.</p><p><strong>Fields supplied:</strong> facility name, type, address, locality, district, state, PIN, landline and coordinates.</p><p><strong>Not supplied:</strong> ownership, specialty, email, website, operator, photos, current operating status or documentary proof for a verification badge.</p></article>\n<article class=\"source-card\"><p class=\"source-eyebrow\">ADMINISTRATIVE REFERENCE</p><h2>Local Government Directory</h2><p><a href=\"https://data.gov.in/catalog/local-government-directory-lgd\" rel=\"noopener noreferrer\">Local Government Directory catalogue</a></p><p>The State selector uses 36 State/UT reference entries and the district selector uses 785 LGD district references. These are administrative filters, not 36 confirmed live-source coverage areas.</p><p>The live facility layer returns 34 distinct State/UT labels at the snapshot. Andaman &amp; Nicobar Islands, Ladakh and Lakshadweep are absent from that query; Kerala returns only two rows. A selectable LGD district may therefore return zero source results.</p></article>\n<article class=\"source-card\"><p class=\"source-eyebrow\">HISTORICAL STATE SUPPLEMENT</p><h2>Madhya Pradesh documents</h2><p>The generated directory contains <strong>280 unique profiles</strong> after deduplication across three historical inputs: the 175-row Ayushman Bharat MP Final Letter 2020, the 69-row HRP Speciality list, and a separate 220-row private-hospital advisory.</p><p>The first two documents yield 211 unique profiles after 33 overlaps. The advisory adds 69 new profiles after matching and deduplication. Its 220 rows are split into 146 already-empanelled-list entries and 74 temporary-empanelment-list entries.</p><p><strong>Status:</strong> all 280 profiles are unverified. The advisory's 18 June 2020 date is PDF metadata, not a confirmed effective date. Current empanelment, operation, bed capacity and transcribed contact details have not been rechecked.</p><p><a href=\"{site_link('madhya-pradesh/empanelled-hospitals/')}\">Browse Madhya Pradesh document listings</a></p></article>\n</div>\n<section class=\"editorial-block\"><h2>Sources that are not yet part of the live search</h2><ul><li><a href=\"https://data.gov.in/catalog/hospital-directory-national-health-portal\" rel=\"noopener noreferrer\">National Hospital Directory catalogue</a>: the catalogue page reports publication in 2015 and an update in 2018. It is not the live Esri query source used by the homepage.</li><li><a href=\"https://facility.abdm.gov.in/\" rel=\"noopener noreferrer\">ABDM Health Facility Registry</a>: an official facility registry; this website does not claim that the current search is a complete export of the registry.</li><li><a href=\"https://clinicalestablishments.mohfw.gov.in/en/node/1390\" rel=\"noopener noreferrer\">Clinical Establishments registers</a>: state-level registers are separate sources and have not all been integrated.</li><li><a href=\"https://cmdashboard.mp.gov.in/CMOPortal/CMRF/Admin/ReportForm/frmHospitalWiseReport.aspx\" rel=\"noopener noreferrer\">Madhya Pradesh CMRF Hospital-wise Report</a>: access requires an authorised portal login. No records from that report are included.</li></ul></section>\n<section class=\"editorial-block\"><h2>Licensing and attribution</h2><p>We link to the original Esri India feature layer and show the available source fields. When checked on 26 December 2026, the layer metadata did not state a copyright attribution, refresh date or redistribution licence. We therefore do not claim ownership of that layer or assert that its reuse terms have been cleared. Attribution is retained, and bulk reuse or commercial redistribution should not be assumed to be permitted until the source owner's terms are confirmed.</p><p>The <a href=\"https://data.gov.in/terms-of-use\" rel=\"noopener noreferrer\">Open Government Data Platform terms</a> and <a href=\"https://data.gov.in/Godl\" rel=\"noopener noreferrer\">Government Open Data License–India</a> apply to eligible datasets under their own metadata and conditions; they do not automatically establish reuse rights for a separate third-party Esri copy. Third-party copyright and dataset-specific licence conditions still matter.</p></section>\n<section class=\"editorial-block\"><h2>How to interpret a result</h2><ul><li><strong>Source-listed:</strong> the facility appears in the named upstream source. This does not prove it is open today.</li><li><strong>Unverified:</strong> AllHospital has not completed a separate evidence review for that profile.</li><li><strong>Verified:</strong> may be shown only after a separate documented review with a stated scope and review date. Payment never grants this status.</li><li><strong>Featured:</strong> promotional placement only; it is not an endorsement, clinical rating or government approval.</li></ul></section>\n<p class=\"notice\">Before travelling, call the facility to confirm its current address, services, timings and availability. For emergencies in India, call 112.</p>"
        ),
        "subscriptions": (
            "Plans and digital-presence services",
            "Monthly and annual digital-presence packages for hospitals and healthcare organisations.",
            "<h1>Plans and digital-presence services</h1>\n<p class=\"lead\">The AllHospital public directory remains free. Hospitals can request optional digital-presence services. Prices are indicative pilot prices and scope is confirmed before invoicing.</p>\n<p class=\"plan-callout\"><strong>Annual billing:</strong> Pay for 10 months and receive 12 months of service. Taxes, if applicable, are additional. Online checkout is currently India/INR only; international USD enquiries are saved for a separate quotation.</p>\n<div class=\"pricing-grid\">\n<article class=\"pricing-card\"><h2>Profile Setup</h2><p class=\"service-price\">₹2,999 <span>one-time</span></p><p>US$79 one-time. Institutional profile setup, approved description and official links.</p><button class=\"button plan-select\" type=\"button\" data-plan=\"profile_setup\" data-cycle=\"one_time\">Select Profile Setup</button></article>\n<article class=\"pricing-card\"><h2>Presence Care</h2><p class=\"service-price\">₹1,499 <span>/ month</span></p><p>US$49/month. Annual: ₹14,990 or US$490.</p><p>One listing, up to two factual updates/month, quarterly contact recheck and monthly summary.</p><button class=\"button plan-select\" type=\"button\" data-plan=\"presence_care\" data-cycle=\"monthly\">Select Presence Care</button></article>\n<article class=\"pricing-card\"><h2>Website &amp; Directory Care</h2><p class=\"service-price\">₹4,999 <span>/ month</span></p><p>US$149/month. Annual: ₹49,990 or US$1,490.</p><p>Presence Care plus one small website/content update/month, technical checks and monthly activity summary.</p><button class=\"button plan-select\" type=\"button\" data-plan=\"website_directory_care\" data-cycle=\"monthly\">Select Website Care</button></article>\n<article class=\"pricing-card\"><h2>Healthcare Network</h2><p class=\"service-price\">From ₹14,999 <span>/ month</span></p><p>From US$499/month. Annual starting point: ₹149,990 or US$4,990.</p><p>Five or more locations, centralised change requests and monthly data-quality report.</p><button class=\"button plan-select\" type=\"button\" data-plan=\"healthcare_network\" data-cycle=\"monthly\">Select Healthcare Network</button></article>\n</div>\n<p class=\"service-warning\"><strong>Important:</strong> After you submit organisation details, the page will open secure Razorpay checkout when the merchant account is configured for online payments. If checkout is not enabled, your request stays saved and no payment is taken. One-time setup is charged once. Monthly and annual packages require explicit recurring-payment authorisation in Razorpay; the provider handles future billing and mandate notices. AllHospital activates the managed service order only after its server verifies a captured payment.</p>\n<h2>Request a plan</h2>\n<form class=\"request-form\" data-public-request-form><input type=\"hidden\" name=\"requestType\" value=\"subscription\">\n<div class=\"form-grid\">\n<label>Organisation / hospital name *<input name=\"organizationName\" maxlength=\"180\" required></label>\n<label>Facility / branch name<input name=\"facilityName\" maxlength=\"180\"></label>\n<label>Official listing URL<input name=\"facilityUrl\" type=\"url\" placeholder=\"https://...\"></label>\n<label>Contact name *<input name=\"contactName\" maxlength=\"120\" required></label>\n<label>Role *<input name=\"contactRole\" maxlength=\"100\" required placeholder=\"Administrator / Operations / Marketing\"></label>\n<label>Work email *<input name=\"email\" type=\"email\" maxlength=\"254\" required></label>\n<label>Phone *<input name=\"phone\" type=\"tel\" maxlength=\"32\" required></label>\n<label>Country *<input name=\"country\" maxlength=\"80\" value=\"India\" required></label>\n<label>State / Province<input name=\"state\" maxlength=\"80\"></label>\n<label>District / City<input name=\"district\" maxlength=\"100\"></label>\n<label>Plan *<select name=\"planCode\" required><option value=\"profile_setup\">Profile Setup</option><option value=\"presence_care\">Presence Care</option><option value=\"website_directory_care\">Website &amp; Directory Care</option><option value=\"healthcare_network\">Healthcare Network</option></select></label>\n<label>Billing interval *<select name=\"billingCycle\" required><option value=\"one_time\">One-time setup</option><option value=\"monthly\">Monthly</option><option value=\"yearly\">Annual — 10 months for 12</option></select></label>\n<label>Currency *<select name=\"currency\" required><option value=\"INR\">INR</option><option value=\"USD\">USD</option></select></label>\n<label class=\"form-span\">Requirements<textarea name=\"message\" rows=\"4\" maxlength=\"2000\"></textarea></label>\n</div>\n<div class=\"honeypot\" aria-hidden=\"true\"><label>Leave blank<input name=\"website\" tabindex=\"-1\" autocomplete=\"off\"></label></div>\n<p class=\"form-security-note\">For abuse prevention, repeat submissions are rate-limited by sender email and a daily privacy-preserving network hash. Do not submit patient or clinical information.</p>\n<label class=\"consent-row\"><input type=\"checkbox\" name=\"consent\" required><span>I agree to the use of these business contact details to review and respond to this request, as described in the <a href=\"/privacy/\">Privacy Notice</a>. No patient or medical data is submitted.</span></label>\n<label class=\"consent-row recurring-consent\"><input type=\"checkbox\" name=\"recurringConsent\"><span><strong>Recurring billing consent (monthly/yearly plans):</strong> I understand the selected amount and interval and authorise Razorpay to request my mandate authorisation and process recurring charges according to that schedule. I can request cancellation before the next renewal; mandate cancellation is handled by Razorpay and my issuing payment provider. This consent is separate from the privacy notice.</span></label>\n<button class=\"button\" type=\"submit\">Continue to secure payment</button><p class=\"form-status\" role=\"status\" aria-live=\"polite\"></p></form>\n<section class=\"request-form payment-retry-panel\" id=\"paymentRetryPanel\" hidden>\n<h2>Continue / retry a payment</h2>\n<p class=\"service-note\">Use the same request reference and billing email. A retry does not create a second service request.</p>\n<form id=\"paymentRetryForm\">\n<div class=\"form-grid\">\n<label>Request reference *<input id=\"paymentRetryReference\" name=\"reference\" required readonly></label>\n<label>Billing email *<input id=\"paymentRetryEmail\" name=\"email\" type=\"email\" required readonly></label>\n</div>\n<label class=\"consent-row recurring-consent\" id=\"paymentRetryRecurringConsentLabel\" hidden><input type=\"checkbox\" id=\"paymentRetryRecurringConsent\"><span><strong>Recurring billing consent:</strong> I authorise the monthly/yearly Razorpay mandate and recurring charges at the selected interval. Cancellation requests stop future renewal at the end of the paid period, subject to provider mandate rules.</span></label>\n<button class=\"button\" id=\"paymentRetryButton\" type=\"submit\">Pay / retry payment</button>\n<p class=\"form-status\" id=\"paymentRetryStatus\" role=\"status\" aria-live=\"polite\"></p>\n</form>\n</section>\n<script defer src=\"/assets/js/subscription-requests.js\"></script>"
        ),
        "listing-claim": (
            "Claim or correct a hospital listing",
            "Hospital representatives can submit an organisation-level claim or factual correction request.",
            "<h1>Claim or correct a hospital listing</h1>\n<p class=\"lead\">Hospital representatives can ask for a listing claim review or submit a factual correction. Submission does not itself verify a facility or change public data.</p>\n<form class=\"request-form\" data-public-request-form><div class=\"form-grid\">\n<label>Request type *<select name=\"requestType\" required><option value=\"claim\">Claim this listing</option><option value=\"correction\">Correct listing information</option><option value=\"question\">General directory question</option></select></label>\n<label>Organisation / hospital name *<input name=\"organizationName\" maxlength=\"180\" required></label>\n<label>Facility / branch name<input name=\"facilityName\" maxlength=\"180\"></label>\n<label>Public listing URL<input name=\"facilityUrl\" type=\"url\" placeholder=\"https://...\"></label>\n<label>Authorised contact name *<input name=\"contactName\" maxlength=\"120\" required></label>\n<label>Role *<input name=\"contactRole\" maxlength=\"100\" required></label>\n<label>Official work email *<input name=\"email\" type=\"email\" maxlength=\"254\" required></label>\n<label>Institutional phone *<input name=\"phone\" type=\"tel\" maxlength=\"32\" required></label>\n<label>Country *<input name=\"country\" maxlength=\"80\" value=\"India\" required></label>\n<label>State / Province<input name=\"state\" maxlength=\"80\"></label>\n<label>District / City<input name=\"district\" maxlength=\"100\"></label>\n<label class=\"form-span\">Explain the claim or correction *<textarea name=\"message\" rows=\"5\" maxlength=\"2000\" required></textarea></label>\n</div><div class=\"honeypot\" aria-hidden=\"true\"><label>Leave blank<input name=\"website\" tabindex=\"-1\" autocomplete=\"off\"></label></div>\n<p class=\"form-security-note\">For abuse prevention, repeat submissions are rate-limited by sender email and a daily privacy-preserving network hash. Do not submit patient or clinical information.</p>\n<label class=\"consent-row\"><input type=\"checkbox\" name=\"consent\" required><span>I confirm I am authorised to submit this organisation-level request and agree to use of these business contact details to review it. Do not submit patient or clinical information.</span></label>\n<button class=\"button\" type=\"submit\">Submit request</button><p class=\"form-status\" role=\"status\" aria-live=\"polite\"></p></form>\n<p class=\"service-warning\"><strong>Evidence:</strong> Do not upload identity documents, patient records or medical details through this form. If needed, limited organisation-level evidence will be requested via a separately confirmed secure channel. Payment never automatically grants a Verified badge.</p>\n<script defer src=\"/assets/js/subscription-requests.js\"></script>"
        ),
        "privacy": (
            "Privacy notice",
            "What business contact information AllHospital collects through its organisation request forms, why it is used and how privacy requests can be made.",
            "<h1>Privacy notice</h1>\n<p class=\"lead\">This notice explains what AllHospital collects when a person or healthcare organisation uses the enquiry, claim, cancellation or privacy forms. The public directory itself can be browsed without creating an account.</p>\n<section class=\"editorial-block\"><h2>Information we collect</h2><ul><li>Organisation and facility name, where supplied.</li><li>Authorised business contact name and role, work email, telephone number and country/state/district.</li><li>The chosen service plan and billing interval, the listing URL and the message supplied in the form.</li><li>Request, subscription, cancellation or privacy reference numbers, invoice/payment references and status history when a request is administered.</li><li>For basic abuse prevention, the request service stores a daily SHA-256 hash of the connecting network address and request counters. The raw IP address is not written to the AllHospital request tables. Cloudflare and hosting providers may process connection metadata to deliver and secure the service.</li></ul></section>\n<section class=\"editorial-block\"><h2>Why we use it</h2><p>We use organisation contact details to review and respond to a request, check a listing claim or correction, agree and administer a business service, issue an invoice, record a payment reference supplied by the operator, handle a cancellation/privacy request and protect the forms from abuse. Request data is stored in the private AllHospital Cloudflare D1 database and is not published in the public directory.</p></section>\n<section class=\"editorial-block\"><h2>What not to submit</h2><p>Do not submit patient names, medical records, symptoms, diagnoses, prescriptions, treatment details, photographs of patients, identity documents, payment-card numbers, bank credentials, UPI PINs or OTPs. The forms are for organisation-level business contact and directory administration only. AllHospital is not a clinical enquiry service.</p></section>\n<section class=\"editorial-block\"><h2>Payments and service providers</h2><p>When Razorpay online checkout is enabled, Razorpay processes one-time payments and any recurring mandate authorisation. AllHospital receives and stores payment, order and subscription references, amount, currency, payment status, timestamps and billing-period metadata to confirm and administer the service. Card numbers, bank credentials, UPI PINs and OTPs are entered only on the gateway or issuing-provider interface and are not stored by AllHospital. Signed server-side verification and payment webhooks are used before a paid service is marked active. Vercel hosts the public website; Cloudflare provides the request API and D1 storage.</p></section>\n<section class=\"editorial-block\"><h2>Sharing, retention and security</h2><p>Private request records are accessible to authorised AllHospital administrators for handling the request and the resulting business relationship. We do not publish these records to the hospital directory. We retain records only while they are needed for the request, service administration, security and applicable legal/accounting requirements. A fixed public retention interval has not yet been established; the operator must formalise and periodically review it before expanding international operations. No automated customer email notification is currently configured.</p><p>Technical controls include a same-origin allowlist, field and request-size validation, a honeypot, rate limits, prepared database statements, restricted admin access and no-store responses. No online security measure can guarantee absolute security.</p></section>\n<section class=\"editorial-block\"><h2>Your requests</h2><p>You may ask for access to, correction of or deletion of business contact information using the privacy request form below. Use the same work email used for the original request. We may retain records where required for tax, accounting, fraud-prevention, security or legal reasons. Please do not include additional sensitive information.</p></section>\n<section class=\"editorial-block\"><h2>Scope and review</h2><p>This is an independent information directory, not a government service. The operator is presented under the AllHospital name; no separate legal entity, registered office or dedicated privacy email is currently published on this page. The privacy process and retention schedule should be reviewed against the applicable law before services are offered in additional countries. This notice is operational information, not legal advice.</p><p class=\"source-update\">Last reviewed: 26 December 2026.</p></section>"
        ),
        "terms": (
            "Terms and directory disclaimer",
            "Terms for using AllHospital's independent directory and optional hospital digital-presence services.",
            "<h1>Terms and directory disclaimer</h1>\n<p class=\"lead\">By using AllHospital, you acknowledge that it is an independent information directory, not a healthcare provider or government portal.</p>\n<section class=\"editorial-block\"><h2>1. Information purpose</h2><p>AllHospital makes public facility information easier to search by State, district and facility type. Listings are compiled from identified third-party and historical sources. A listing is not an assurance that the facility is open, accepting patients, empanelled under a current scheme, licensed, accredited or able to provide a particular service today.</p></section>\n<section class=\"editorial-block\"><h2>2. No medical advice or emergency service</h2><p>AllHospital does not diagnose, triage, recommend treatment, rank clinical quality, guarantee a doctor or bed, arrange admission or dispatch an ambulance. Do not rely on this directory to make urgent clinical decisions. Contact the facility directly and consult a qualified healthcare professional. For emergencies in India, call 112.</p></section>\n<section class=\"editorial-block\"><h2>3. Verify before acting</h2><p>Facility names, addresses, telephone numbers, services, empanelment and operating status can change. You must confirm current details directly with the facility and relevant authority before travelling, paying, seeking treatment or relying on scheme eligibility. Source labels and historical document dates are explained on the <a href=\"{site_link('data-sources/')}\">Data sources</a> page.</p></section>\n<section class=\"editorial-block\"><h2>4. Source status, correction and verification</h2><p>Source-listed, Unverified, Verified and Featured labels have distinct meanings. A correction submission is reviewed before a public record changes. Submitting a claim does not automatically establish authority over a listing or confer a Verified badge. Verification is a separate documentary review and not a medical rating.</p></section>\n<section class=\"editorial-block\"><h2>5. Paid services and promotion</h2><p>Basic directory search is free. Optional hospital digital-presence services are described on the <a href=\"{site_link('subscriptions/')}\">Plans and services</a> page. A service request is not an order confirmation. When online checkout is enabled, one-time payments and recurring mandates are processed by Razorpay. The customer must review the amount, billing interval and mandate authorisation shown at checkout. A service is activated only after server-side confirmation of a captured payment. The scope, legal seller, applicable taxes, invoice, delivery terms and cancellation/refund conditions must be shown before purchase. Managed digital-presence packages are delivered by the AllHospital operations team; payment does not unlock a self-service clinical product, medical advice or patient data. A featured placement is promotional, must be labelled and does not buy ranking, clinical endorsement, verification or patient referrals.</p><p>Prices displayed are indicative pilot prices and may be revised before a written quote. International USD prices are enquiry references only; activation and payment remain unavailable until the receiving-bank and compliance requirements for that country are confirmed.</p></section>\n<section class=\"editorial-block\"><h2>6. Responsible use</h2><p>Do not misuse forms, attempt to access private administration, submit false claims, upload patient information, impersonate a facility or use the directory in a misleading way. Do not send sensitive medical or payment credentials to AllHospital.</p></section>\n<section class=\"editorial-block\"><h2>7. External sources and availability</h2><p>Some search results are queried from third-party sources. Their services, content and availability are outside AllHospital's control. Links to external websites are provided for reference and do not imply endorsement. The directory may be changed or temporarily unavailable when an upstream service or hosting platform is unavailable.</p></section>\n<section class=\"editorial-block\"><h2>8. Contact and governing terms</h2><p>For a factual correction use the <a href=\"{site_link('listing-claim/')}\">claim/correction form</a>; for privacy requests use the <a href=\"{site_link('privacy/')}\">privacy form</a>; and for business services use the <a href=\"{site_link('subscriptions/')}\">hospital services form</a>. These terms should be read with any separate written service order accepted between the parties. Applicable law and dispute arrangements for a paid service must be set out in that written order.</p><p class=\"source-update\">Last reviewed: 26 December 2026. These terms are an information notice and require legal review before commercial expansion.</p></section>"
        ),
        "methodology": (
            "How listings are built and checked",
            "How AllHospital sources, deduplicates, labels and reviews public hospital and health-facility listings.",
            "<h1>How AllHospital builds and labels listings</h1>\n<p class=\"lead\">A directory entry is useful only when people can understand where it came from and what it does—and does not—prove. This page explains our current process and the limits that remain.</p>\n<section class=\"method-step\"><span class=\"method-number\">01</span><div><h2>Use identifiable source records</h2><p>For the national search, we query the Esri India Living Atlas Hospital Directory feature layer and preserve its supplied facility name, type, address, locality, district, State, PIN, landline and coordinates. We do not fill absent fields by guessing.</p></div></section>\n<section class=\"method-step\"><span class=\"method-number\">02</span><div><h2>Keep administrative names separate</h2><p>The Local Government Directory supplies the State/UT and district reference used by filters. Live source labels are retained separately. A historical district spelling is not silently rewritten into a current district, because that could move a facility to the wrong place.</p></div></section>\n<section class=\"method-step\"><span class=\"method-number\">03</span><div><h2>Deduplicate document-based profiles</h2><p>The Madhya Pradesh supplement combines 175 rows from the Ayushman Bharat MP Final Letter 2020, 69 HRP Speciality rows and 220 advisory rows. Hospital ID is the preferred match; an exact name-and-district match is used only when unambiguous. The resulting 280 profiles remain unverified.</p></div></section>\n<section class=\"method-step\"><span class=\"method-number\">04</span><div><h2>Show provenance and uncertainty</h2><p>Facility profile pages identify the source, document/date context and listing status where available. A document metadata date is not treated as an effective date. A historical empanelment list is not represented as proof of current empanelment or current operation.</p></div></section>\n<section class=\"editorial-block\"><h2>Our status vocabulary</h2><div class=\"status-explainer\"><p><span class=\"tag tag-muted\">SOURCE LISTED</span> The entry appears in an identified upstream source. It has not necessarily been checked by AllHospital.</p><p><span class=\"tag tag-muted\">UNVERIFIED</span> A separate evidence review has not been completed. All 280 Madhya Pradesh document-based profiles currently carry this status.</p><p><span class=\"tag tag-verified\">VERIFIED</span> This label is reserved for a separate documented review of facility identity and current details. A review date and scope must be visible. It is not a clinical quality rating or government endorsement.</p><p><span class=\"tag tag-featured\">FEATURED</span> Paid promotional visibility. It is labelled separately and cannot change verification status or buy a clinical ranking.</p></div></section>\n<section class=\"editorial-block\"><h2>Evidence standard for any future Verified badge</h2><p>Before a badge is applied, the review should record the facility's identity, location, current operating/registration evidence from an appropriate authoritative source or authorised representative, which fields were checked, the reviewer, the review date and a recheck date. If evidence is missing, expired or contradictory, the listing stays unverified or the status is qualified. Payment is not evidence.</p><p>This is the publication standard; a full automated verification workflow and expiry/recheck dashboard are not yet deployed. The current national layer is labelled source-listed, and all MP document profiles remain unverified.</p></section>\n<section class=\"editorial-block\"><h2>Corrections and updates</h2><p>Authorised hospital representatives can submit a claim or factual correction through the <a href=\"{site_link('listing-claim/')}\">claim/correction form</a>. A submission is a request, not an instant edit or verification. We review it before changing public information. Do not send patient records, diagnosis, treatment details or identity documents through the form.</p></section>\n<p class=\"source-update\">Methodology reviewed: 26 December 2026. National-source counts are a snapshot, not a guaranteed refresh schedule.</p>"
        ),
        "contact": (
            "Contact AllHospital",
            "Choose the correct form for hospital corrections, organisation services or privacy requests.",
            "<h1>Contact AllHospital</h1>\n<p class=\"lead\">Choose the right channel for your request. AllHospital is a directory and organisation-level information service, not a patient helpdesk or emergency service.</p>\n<div class=\"editorial-grid\">\n<section class=\"editorial-card\"><h2>Correct a hospital listing</h2><p>Hospital administrators and authorised representatives can request a listing claim review or submit a factual correction. A request is reviewed before information changes.</p><p><a class=\"button\" href=\"{site_link('listing-claim/')}\">Claim or correct a listing</a></p></section>\n<section class=\"editorial-card\"><h2>Hospital and healthcare organisation services</h2><p>For profile setup, digital-presence support or multi-location enquiries, review the proposed services and send an organisation request.</p><p><a class=\"button\" href=\"{site_link('subscriptions/')}\">View services and pricing</a></p></section>\n<section class=\"editorial-card\"><h2>Privacy and business-contact data</h2><p>For access, correction or deletion requests relating to organisation contact information submitted to AllHospital, use the privacy request form.</p><p><a class=\"button\" href=\"{site_link('privacy/')}\">Submit a privacy request</a></p></section>\n</div>\n<section class=\"editorial-block\"><h2>Before contacting us</h2><p>Please include the public listing URL or request reference where possible. Do not submit patient records, health information, identity documents, bank details, card numbers, UPI PINs or OTPs. Request forms are reviewed manually; an automated acknowledgement is displayed on successful submission, but email alerts are not currently configured.</p><p>AllHospital does not provide medical advice, ambulance dispatch, bed availability or emergency referrals. For emergencies in India, call 112.</p><p class=\"source-update\">A dedicated public support phone number or email is not yet published. Please use the relevant form above rather than relying on an unverified contact address.</p></section>"
        )
    }


    # Customer self-service journeys and the restricted admin shell are added
    # to the existing subscription/request implementation without replacing it.
    subscription_title, subscription_description, subscription_body = pages["subscriptions"]
    subscription_additions = r"""
<section class="form-card" aria-labelledby="requestStatusHeading">
<h2 id="requestStatusHeading">Check request / subscription status</h2>
<p>Enter the request reference and the same work email used when you submitted the form.</p>
<form id="requestStatusForm" novalidate>
<div class="form-grid"><label>Request / cancellation / privacy reference *<input name="referenceCode" maxlength="80" required></label><label>Work email *<input name="email" type="email" maxlength="254" required></label></div>
<button class="button button-outline" type="submit">Check status</button>
<p id="requestStatusMessage" class="form-status" role="status" aria-live="polite"></p>
</form>
</section>
<section class="form-card" aria-labelledby="cancelHeading">
<h2 id="cancelHeading">Request subscription cancellation</h2>
<p>Use your subscription reference and the same billing email. When Razorpay is configured, your cancellation is sent automatically and scheduled for the end of the paid period. If provider credentials are unavailable or Razorpay does not confirm the request, it is placed in the protected admin review queue and is not shown as cancelled.</p>
<form id="cancellationForm" novalidate>
<div class="form-grid"><label>Subscription reference *<input name="subscriptionCode" maxlength="80" required></label><label>Billing email *<input name="email" type="email" maxlength="254" required></label><label class="form-span">Reason for cancellation *<textarea name="reason" rows="3" maxlength="700" required></textarea></label></div>
<label class="consent-row"><input type="checkbox" name="consent" required><span>I am authorised to request cancellation for this organisation.</span></label>
<button class="button button-outline" type="submit">Submit cancellation request</button>
<p id="cancellationStatus" class="form-status" role="status" aria-live="polite"></p>
</form>
</section>
"""
    pages["subscriptions"] = (subscription_title, subscription_description, subscription_body.replace("</script>", "</script>" + subscription_additions, 1))

    privacy_title, privacy_description, privacy_body = pages["privacy"]
    privacy_additions = r"""
<h2>Request access, correction or deletion</h2>
<p>Use this form to request access to, correction of, or deletion of business contact details submitted to AllHospital. Some records may need to be retained for legal, tax, security or accounting purposes.</p>
<form id="privacyRequestForm" class="request-form" novalidate>
<div class="form-grid"><label>Work email used on the request *<input name="email" type="email" maxlength="254" required></label><label>Request type *<select name="requestType"><option value="access">Access my data</option><option value="correction">Correct my data</option><option value="deletion">Request deletion</option><option value="other">Other privacy question</option></select></label><label class="form-span">Details (do not include patient information)<textarea name="details" rows="3" maxlength="1200"></textarea></label></div>
<button class="button button-outline" type="submit">Submit privacy request</button><p id="privacyRequestStatus" class="form-status" role="status" aria-live="polite"></p>
</form>
<script defer src="/assets/js/subscription-requests.js"></script>
"""
    pages["privacy"] = (privacy_title, privacy_description, privacy_body + privacy_additions)

    pages["admin/requests"] = (
        "AllHospital private admin portal",
        "Private operational console for AllHospital subscription requests.",
        """<section class="admin-console">
<h1>AllHospital private admin portal</h1>
<p>The operations console is hosted separately and protected by Cloudflare Access. Sign in using the pre-authorised administrator email to view private customer requests, subscription status, invoices, cancellation and privacy queues.</p>
<p><a class="button" href="https://allhospital-admin.avnishahirwar.workers.dev/">Open secure admin console</a></p>
<p class="service-warning">This page contains no customer records and no password or access-token field. Do not share the secure portal address or sign-in codes.</p>
</section>"""
    )

    for route, (title, description, body) in pages.items():
        folder = OUT / route
        folder.mkdir(parents=True, exist_ok=True)
        page = page_shell(title + " | AllHospital.in", description, site_link(route + "/"),
                          f'<section class="content-card">{body}<p><a href="{site_link()}">← Back to directory</a></p></section>',
                          robots="noindex,nofollow" if route == "admin/requests" else "index,follow,max-image-preview:large")
        (folder / "index.html").write_text(page, encoding="utf-8")

    admin_data = json.loads((OUT / "data/india-admin.json").read_text(encoding="utf-8"))
    hospitals = [h for h in hospital_data.get("hospitals", []) if h.get("status") != "hidden"]
    pages_count = 1 + len(pages)
    sitemap_urls = [site_link()] + [site_link(route + "/") for route in pages if route != "admin/requests"]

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
            "Browse the __MP_PROFILE_COUNT__ Madhya Pradesh document listings",
            f"Browse the {len(mp_hospitals)} Madhya Pradesh document listings"
        ).replace(
            "__MP_PROFILE_COUNT__",
            str(len(mp_hospitals))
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
