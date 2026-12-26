#!/usr/bin/env python3
"""Build AllHospital as a static, source-attributed GitHub Pages directory."""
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
<link rel="canonical" href="{esc(canonical)}">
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
<a class="brand" href="{nav}"><span class="brand-mark">+</span><span class="brand-copy"><strong>AllHospital</strong><small>DIRECTORY</small></span></a>
<nav class="main-nav" aria-label="Main navigation"><a href="{nav}">Directory</a><a href="{site_link('subscriptions/')}">Plans &amp; services</a><a href="{site_link('about/')}">About</a><a href="{site_link('data-sources/')}">Data sources</a><a href="{site_link('verification/')}">Verification</a><a href="{site_link('listing-claim/')}">Claim / correct</a></nav>
</div></header>
<main id="main" class="shell content-main">{body}</main>
<footer class="site-footer"><div class="shell footer-bottom"><span>© {date.today().year} AllHospital · Independent information directory</span><span><a href="{site_link('verification/')}">Verification standards</a> · <a href="{site_link('subscriptions/')}">Plans &amp; services</a> · <a href="{site_link('listing-claim/')}">Claim / correct</a> · <a href="{site_link('privacy/')}">Privacy</a> · <a href="{site_link('terms/')}">Terms</a> · For emergencies in India, call 112.</span></div></footer>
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
        ("Directory processing date", h.get("lastChecked")),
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
<p>Paid or featured placement does not create a Verified badge. <a href="{site_link('verification/')}">Read the verification standards</a>.</p>
</section>
<section class="content-card"><h2>Source and update history</h2><p>Primary source: {source_link or "Not recorded"}</p>
{source_history_html}
<p>Last processed by directory: {esc(h.get("lastChecked") or "Not recorded")}</p>
<p><strong>Status caveat:</strong> {status_notice}. Historic document inclusion is not proof of current empanelment, hospital operation, or current bed capacity. <a href="{site_link('verification/')}">See how listing labels are defined</a>.</p></section>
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
        f"{name} in {h.get('district')}, {h.get('state')} | AllHospital",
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
            "An independent India-focused directory. Understand our purpose, the limits of our data, and how we keep source records separate from verification.",
            """<h1>About AllHospital</h1>
<p class="lead">AllHospital is an independent public-information directory designed to make hospital and health-facility information easier to find, compare by location, and check against its source.</p>
<div class="verification-callout"><strong>What this service is:</strong> a searchable directory with source labels, historical document records, and a correction channel. <strong>What it is not:</strong> a government register, hospital, emergency service, medical-advice service, quality-rating platform, or patient-referral service.</div>
<h2>Our editorial approach</h2>
<p>Every listing should retain the source from which its information came. We show the facility type and the source context available to us; we do not fill missing ownership, speciality, phone, website, accreditation, bed capacity, or service fields by guesswork. A blank field means that the information was not supplied or could not be established from the source used.</p>
<p>Search order is alphabetical or location-based. It is not a clinical ranking. AllHospital does not score hospitals for outcomes, safety, quality, treatment success, or patient satisfaction.</p>
<h2>How we handle historical records</h2>
<p>Some Madhya Pradesh profiles were compiled from historical documents. Their inclusion records what a document listed at the time represented by that document; it does not establish that the hospital is open today or that its empanelment remains active. The source date, document context, and verification status are kept separate.</p>
<h2>How corrections work</h2>
<p>Hospital representatives can submit a claim or factual correction through the <a href="/listing-claim/">claim and correction form</a>. A submission is a request, not an instant change or a Verified badge. We review the request before changing a public listing. Do not submit patient details, medical records, identity-document scans, or payment credentials.</p>
<h2>Commercial independence</h2>
<p>The basic directory is free to search. Optional digital-presence services are described on the <a href="/subscriptions/">Plans &amp; services page</a>. Paying for a service or promotional placement does not buy a Verified badge, clinical endorsement, higher medical rating, guaranteed position, or patient referrals.</p>
<h2>Coverage today</h2>
<p>The live national source contains a mixture of hospitals and other health facilities, and its current state labels do not cover every State/UT reference. The separate Madhya Pradesh supplement contains 280 unique profiles from three historical source sets. See the <a href="/data-sources/">data-source notes</a> and <a href="/verification/">verification standards</a> before relying on a record.</p>"""
        ),
        "data-sources": (
            "Data sources and coverage",
            "Source-by-source notes for the AllHospital national health-facility feed, Madhya Pradesh historical profiles, LGD geography references and source limitations.",
            """<h1>Data sources and coverage</h1>
<p class="lead">AllHospital combines a live public national health-facility layer with a separately identified Madhya Pradesh document supplement. These are different datasets and are labelled separately.</p>
<h2>National live facility source</h2>
<p><strong>Source:</strong> India Hospital Directory layer hosted by Esri India Living Atlas. The service reported 165,111 combined health-facility records in the 26 December 2026 snapshot. This is not a count of 165,111 hospitals: it includes hospitals, sub-centres, primary health centres, community health centres and other facility types.</p>
<p>The source currently returns 34 distinct State/UT labels. The AllHospital State selector uses 36 official State/UT reference entries; these reference entries do not mean the live source has records for all 36. Andaman &amp; Nicobar Islands, Ladakh and Lakshadweep were absent from the source labels in the checked snapshot, and Kerala returned two records. Counts can change as the upstream service changes.</p>
<p>Fields exposed by this service include facility name, facility type, address, locality, State, district, PIN code, landline and coordinates. It does not expose government/private ownership, speciality, email, official website, operator, photos, current operation status, accreditation, or clinical quality. The service metadata does not state a current refresh date or redistribution licence. Results are therefore shown as source-listed, not independently verified.</p>
<h2>Madhya Pradesh historical document supplement</h2>
<p>The current supplement contains <strong>280 unique profiles</strong> reconciled from three historical source sets: 175 rows in the Ayushman Bharat Madhya Pradesh Final Letter 2020, 69 rows in the HRP Speciality empanelled-hospital list, and 220 rows in a separate private-hospital advisory. Duplicate entries were merged using Hospital ID where available, or an unambiguous exact name-and-district match.</p>
<p>The advisory itself contains 146 entries in an “already empanelled” section and 74 entries in a “temporary empanelment” section. Its 18 June 2020 date is PDF metadata, not a verified effective date. HRP's PDF date is also metadata, not a confirmed effective date. All 280 current Madhya Pradesh profiles remain unverified: current empanelment, current operation, contact validity and service availability have not been independently rechecked.</p>
<h2>Geographic references</h2>
<p>The State/UT selector uses the 36-entry Local Government Directory reference. Its district dataset contains 785 LGD district references. Where the live source uses a different legacy spelling or district label, AllHospital preserves the original source spelling rather than silently mapping it to a different district.</p>
<h2>Source links</h2>
<ul>
<li><a href="https://data.gov.in/catalog/hospital-directory-national-health-portal" rel="noopener noreferrer">National Hospital Directory — data.gov.in</a></li>
<li><a href="https://facility.abdm.gov.in/" rel="noopener noreferrer">ABDM Health Facility Registry</a> — reference source; no current HFR dataset is bulk-imported into AllHospital.</li>
<li><a href="https://livingatlas.esri.in/server/rest/services/LivingAtlas/IND_Hospital_Directory/MapServer/0" rel="noopener noreferrer">India Hospital Directory feature layer — Esri India Living Atlas</a></li>
<li><a href="https://data.gov.in/catalog/local-government-directory-lgd" rel="noopener noreferrer">Local Government Directory — data.gov.in</a></li>
<li><a href="https://ayushmanbharat.mp.gov.in/uploads/media/Final_letter_2020.pdf" rel="noopener noreferrer">Ayushman Bharat Madhya Pradesh — Final Letter 2020</a> (175 source rows; historical)</li>
<li>HRP Speciality's Empanelled Hospital list (user-supplied PDF; 69 source rows; PDF metadata date only)</li>
<li>Madhya Pradesh private-hospital advisory (user-supplied PDF; 220 source rows; PDF metadata date 18 June 2020 only)</li>
<li><a href="https://cmdashboard.mp.gov.in/CMOPortal/CMRF/Admin/ReportForm/frmHospitalWiseReport.aspx" rel="noopener noreferrer">Madhya Pradesh CM Dashboard — CMRF Hospital-wise Report</a> (authorised login required; not imported)</li>
</ul>
<h2>How to interpret a listing</h2>
<p>“Source-listed” means a record appears in a named source. “Historical source” means the record came from a dated document. Neither label confirms that a facility is currently operating or empanelled. See the <a href="/verification/">verification standards</a> for the evidence required before a Verified badge can be considered.</p>
<p>AllHospital records are intended for discovery and cross-checking. Confirm address, phone, availability, services and any current empanelment directly with the hospital and the relevant authority before travelling or making a healthcare decision.</p>"""
        ),
        "verification": (
            "Verification standards",
            "How AllHospital labels source-listed and historical records, what evidence is required before a Verified badge, and why payment never buys verification.",
            """<h1>Verification standards</h1>
<p class="lead">A source citation is not a verification. AllHospital keeps those two concepts separate so visitors can see what is known, what is historical, and what still needs confirmation.</p>
<div class="verification-callout"><strong>Current status:</strong> All 280 Madhya Pradesh document-based profiles are marked unverified. The national Esri feed is labelled source-listed and is not individually checked by AllHospital. No current operational status or empanelment claim should be inferred from inclusion in this directory.</div>
<h2>Listing labels</h2>
<div class="verification-grid">
<article class="verification-card"><span class="tag tag-muted">SOURCE LISTED</span><h3>Source-listed</h3><p>The name or facility record appears in a public source. AllHospital has not independently confirmed the current facility identity, phone, operating status, services, or empanelment.</p></article>
<article class="verification-card"><span class="tag tag-muted">HISTORICAL SOURCE</span><h3>Historical source</h3><p>The profile comes from a dated document. It records the document's contents, not a guarantee that the facility still operates or remains empanelled.</p></article>
<article class="verification-card"><span class="tag tag-verified">VERIFIED</span><h3>Verified facility</h3><p>This label is reserved for a separate evidence review. No payment, claim submission, featured placement, or self-declaration is sufficient on its own.</p></article>
</div>
<h2>Evidence required before a Verified badge</h2>
<p>Before a facility is marked Verified, the review must record the facility's legal or official name, physical address and facility identity; check current registration or a relevant official facility/empanelment source where applicable; validate an institutional contact or official website through an authorised channel; and record the evidence sources, review date and exact scope of the check. If current operating or empanelment status cannot be established, that status must remain unconfirmed.</p>
<p>The public profile should show the verification date and scope. A badge must be removed or changed to “review due” when the supporting evidence expires, conflicts with a newer official source, or can no longer be confirmed. This evidence-review workflow is a standard for future reviews; it is not a claim that the current directory has completed those checks.</p>
<h2>What Verified does not mean</h2>
<ul>
<li>It is not a hospital quality score, safety rating, accreditation, clinical-outcome assessment, or treatment recommendation.</li>
<li>It does not confirm that every speciality, doctor, bed, emergency service, phone number or insurance/empanelment arrangement is currently available.</li>
<li>It does not replace advice from a qualified clinician or confirmation from the hospital and relevant regulator.</li>
</ul>
<h2>Commercial separation</h2>
<p>Featured placement, where offered, is promotional and must be visibly labelled. Payment never changes a source label, verification result, clinical status, listing facts, or search relevance. Hospitals cannot purchase a Verified badge or a positive review.</p>
<h2>Corrections and review requests</h2>
<p>Hospital representatives can request a correction or submit a listing claim through the <a href="/listing-claim/">claim and correction form</a>. We do not change a listing automatically when a form is submitted. A request should be reviewed against a suitable source before the public record is changed. Do not send patient records or sensitive medical information.</p>
<p>For source-specific limits and dates, see <a href="/data-sources/">Data sources and coverage</a>.</p>"""
        ),
        "subscriptions": (
            "Plans and digital-presence services",
            "Monthly and annual digital-presence packages for hospitals and healthcare organisations.",
            "<h1>Plans and digital-presence services</h1>\n<p class=\"lead\">The AllHospital public directory remains free. Hospitals can request optional digital-presence services. Prices are indicative pilot prices and scope is confirmed before invoicing.</p>\n<p class=\"plan-callout\"><strong>Annual billing:</strong> Pay for 10 months and receive 12 months of service. Taxes, if applicable, are additional.</p>\n<div class=\"pricing-grid\">\n<article class=\"pricing-card\"><h2>Profile Setup</h2><p class=\"service-price\">₹2,999 <span>one-time</span></p><p>US$79 one-time. Institutional profile setup, approved description and official links.</p><button class=\"button plan-select\" type=\"button\" data-plan=\"profile_setup\" data-cycle=\"one_time\">Request setup</button></article>\n<article class=\"pricing-card\"><h2>Presence Care</h2><p class=\"service-price\">₹1,499 <span>/ month</span></p><p>US$49/month. Annual: ₹14,990 or US$490.</p><p>One listing, up to two factual updates/month, quarterly contact recheck and monthly summary.</p><button class=\"button plan-select\" type=\"button\" data-plan=\"presence_care\" data-cycle=\"monthly\">Choose Presence Care</button></article>\n<article class=\"pricing-card\"><h2>Website &amp; Directory Care</h2><p class=\"service-price\">₹4,999 <span>/ month</span></p><p>US$149/month. Annual: ₹49,990 or US$1,490.</p><p>Presence Care plus one small website/content update/month, technical checks and monthly activity summary.</p><button class=\"button plan-select\" type=\"button\" data-plan=\"website_directory_care\" data-cycle=\"monthly\">Choose Website Care</button></article>\n<article class=\"pricing-card\"><h2>Healthcare Network</h2><p class=\"service-price\">From ₹14,999 <span>/ month</span></p><p>From US$499/month. Annual starting point: ₹149,990 or US$4,990.</p><p>Five or more locations, centralised change requests and monthly data-quality report.</p><button class=\"button plan-select\" type=\"button\" data-plan=\"healthcare_network\" data-cycle=\"monthly\">Request network plan</button></article>\n</div>\n<p class=\"service-warning\"><strong>Important:</strong> This is a plan request, not a payment page. No card is charged and no automatic debit is created. We review the organisation and scope, then issue an invoice with verified bank or merchant UPI details. Work begins only after cleared funds are confirmed. Annual renewals are invoiced manually.</p>\n<h2>Request a plan</h2>\n<form class=\"request-form\" data-public-request-form><input type=\"hidden\" name=\"requestType\" value=\"subscription\">\n<div class=\"form-grid\">\n<label>Organisation / hospital name *<input name=\"organizationName\" maxlength=\"180\" required></label>\n<label>Facility / branch name<input name=\"facilityName\" maxlength=\"180\"></label>\n<label>Official listing URL<input name=\"facilityUrl\" type=\"url\" placeholder=\"https://...\"></label>\n<label>Contact name *<input name=\"contactName\" maxlength=\"120\" required></label>\n<label>Role *<input name=\"contactRole\" maxlength=\"100\" required placeholder=\"Administrator / Operations / Marketing\"></label>\n<label>Work email *<input name=\"email\" type=\"email\" maxlength=\"254\" required></label>\n<label>Phone *<input name=\"phone\" type=\"tel\" maxlength=\"32\" required></label>\n<label>Country *<input name=\"country\" maxlength=\"80\" value=\"India\" required></label>\n<label>State / Province<input name=\"state\" maxlength=\"80\"></label>\n<label>District / City<input name=\"district\" maxlength=\"100\"></label>\n<label>Plan *<select name=\"planCode\" required><option value=\"profile_setup\">Profile Setup</option><option value=\"presence_care\">Presence Care</option><option value=\"website_directory_care\">Website &amp; Directory Care</option><option value=\"healthcare_network\">Healthcare Network</option></select></label>\n<label>Billing interval *<select name=\"billingCycle\" required><option value=\"one_time\">One-time setup</option><option value=\"monthly\">Monthly</option><option value=\"yearly\">Annual — 10 months for 12</option></select></label>\n<label>Currency *<select name=\"currency\" required><option value=\"INR\">INR</option><option value=\"USD\">USD</option></select></label>\n<label class=\"form-span\">Requirements<textarea name=\"message\" rows=\"4\" maxlength=\"2000\"></textarea></label>\n</div>\n<div class=\"honeypot\" aria-hidden=\"true\"><label>Leave blank<input name=\"website\" tabindex=\"-1\" autocomplete=\"off\"></label></div>\n<p class=\"form-security-note\">For abuse prevention, repeat submissions are rate-limited by sender email and a daily privacy-preserving network hash. Do not submit patient or clinical information.</p>\n<label class=\"consent-row\"><input type=\"checkbox\" name=\"consent\" required><span>I agree to the use of these business contact details to review and respond to this request, as described in the <a href=\"/privacy/\">Privacy Notice</a>. No patient or medical data is submitted.</span></label>\n<button class=\"button\" type=\"submit\">Send plan request</button><p class=\"form-status\" role=\"status\" aria-live=\"polite\"></p></form>\n<script defer src=\"/assets/js/subscription-requests.js\"></script>"
        ),
        "listing-claim": (
            "Claim or correct a hospital listing",
            "Hospital representatives can submit an organisation-level claim or factual correction request.",
            "<h1>Claim or correct a hospital listing</h1>\n<p class=\"lead\">Hospital representatives can ask for a listing claim review or submit a factual correction. Submission does not itself verify a facility or change public data.</p>\n<form class=\"request-form\" data-public-request-form><div class=\"form-grid\">\n<label>Request type *<select name=\"requestType\" required><option value=\"claim\">Claim this listing</option><option value=\"correction\">Correct listing information</option><option value=\"question\">General directory question</option></select></label>\n<label>Organisation / hospital name *<input name=\"organizationName\" maxlength=\"180\" required></label>\n<label>Facility / branch name<input name=\"facilityName\" maxlength=\"180\"></label>\n<label>Public listing URL<input name=\"facilityUrl\" type=\"url\" placeholder=\"https://...\"></label>\n<label>Authorised contact name *<input name=\"contactName\" maxlength=\"120\" required></label>\n<label>Role *<input name=\"contactRole\" maxlength=\"100\" required></label>\n<label>Official work email *<input name=\"email\" type=\"email\" maxlength=\"254\" required></label>\n<label>Institutional phone *<input name=\"phone\" type=\"tel\" maxlength=\"32\" required></label>\n<label>Country *<input name=\"country\" maxlength=\"80\" value=\"India\" required></label>\n<label>State / Province<input name=\"state\" maxlength=\"80\"></label>\n<label>District / City<input name=\"district\" maxlength=\"100\"></label>\n<label class=\"form-span\">Explain the claim or correction *<textarea name=\"message\" rows=\"5\" maxlength=\"2000\" required></textarea></label>\n</div><div class=\"honeypot\" aria-hidden=\"true\"><label>Leave blank<input name=\"website\" tabindex=\"-1\" autocomplete=\"off\"></label></div>\n<p class=\"form-security-note\">For abuse prevention, repeat submissions are rate-limited by sender email and a daily privacy-preserving network hash. Do not submit patient or clinical information.</p>\n<label class=\"consent-row\"><input type=\"checkbox\" name=\"consent\" required><span>I confirm I am authorised to submit this organisation-level request and agree to use of these business contact details to review it. Do not submit patient or clinical information.</span></label>\n<button class=\"button\" type=\"submit\">Submit request</button><p class=\"form-status\" role=\"status\" aria-live=\"polite\"></p></form>\n<p class=\"service-warning\"><strong>Evidence:</strong> Do not upload identity documents, patient records or medical details through this form. If needed, limited organisation-level evidence will be requested via a separately confirmed secure channel. Payment never automatically grants a Verified badge.</p>\n<script defer src=\"/assets/js/subscription-requests.js\"></script>"
        ),
        "privacy": (
            "Privacy policy",
            "Privacy information for the static AllHospital directory.",
            "<h1>Privacy notice</h1><p>AllHospital publishes source-attributed public facility information. When a hospital or healthcare organisation submits a service, claim, correction or question form, we collect organisation and facility names, business contact name and role, work email, phone, country, state, district, chosen service plan and the message provided. We use these details only to review and respond to the request, prepare an agreed service scope and invoice, and administer the resulting business relationship. Form security uses a same-origin allowlist, honeypot field, per-email limit and a daily hash-based network limit. Raw IP addresses are not stored. Request records are stored in the private AllHospital Cloudflare D1 database and are not published in the directory. The forms do not request or accept patient records, symptoms, diagnoses, treatment details, payment-card information or identity-document uploads. Bank transfer/UPI payments happen outside this website; never submit bank credentials, UPI PINs or OTPs. Requests are accessible only to authorised AllHospital administrators. The operator must confirm the legal entity, privacy contact, retention period and applicable privacy requirements before wider international rollout. Do not submit information about patients or other people without authority.</p>"
        ),
        "terms": (
            "Terms and disclaimer",
            "Terms for using the independent hospital directory.",
            "<h1>Terms and disclaimer</h1><p>Information is provided for general discovery only. It is not medical advice, a quality ranking, an endorsement or an emergency dispatch service. Confirm current services directly with the hospital. For emergencies in India, call 112.</p>"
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
<p>Use your subscription reference shown in the status result and the same billing email. We review cancellation and stop future manual renewals after approval. No automatic debit is active.</p>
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
        page = page_shell(title + " | AllHospital", description, site_link(route + "/"),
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
            f"Hospitals in {state} | AllHospital",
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
            f"Hospitals in {district}, {state} | AllHospital",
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
            "Madhya Pradesh hospital listings | AllHospital",
            f"Browse {len(mp_hospitals)} source-attributed Madhya Pradesh hospital profiles from three historical source documents, with source history and current-status caveats.",
            site_link(route), mp_body
        ), encoding="utf-8")
        sitemap_urls.append(site_link(route))
        pages_count += 1

    (OUT / "404.html").write_text(page_shell(
        "Page not found | AllHospital",
        "The requested AllHospital page could not be found.",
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
