#!/usr/bin/env python3
"""Import source-reviewed hospital CSV data; preserve the committed LGD district master."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PLACEHOLDERS = {"", "0", "na", "n/a", "none", "null", "-", "--"}

def normalise_header(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(value or "").strip().lower()).strip("_")

def value(row, *names):
    lookup = {normalise_header(k): v for k, v in row.items() if k}
    for name in names:
        raw = lookup.get(normalise_header(name))
        if raw is not None:
            text = str(raw).strip()
            if text.casefold() not in PLACEHOLDERS:
                return text
    return None

def read_csv(path: Path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))

def canonical_map(admin):
    states = {s["name"].casefold(): s["name"] for s in admin.get("states", [])}
    districts = {}
    for d in admin.get("districts", []):
        districts[(d["stateName"].casefold(), d["districtName"].casefold())] = d
    return states, districts

def parse_coordinates(raw):
    if not raw or "," not in raw:
        return None, None
    try:
        lat, lon = [float(x.strip()) for x in raw.split(",", 1)]
    except ValueError:
        return None, None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None, None
    return lat, lon

def parse_list(raw):
    if not raw:
        return []
    return [part.strip() for part in re.split(r"[;,|]", raw) if part.strip() and part.strip().casefold() not in PLACEHOLDERS]

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hospitals", default=str(DATA / "incoming/hospitals.csv"))
    parser.add_argument("--districts", default=None, help="Optional LGD CSV to refresh the already-committed district master.")
    parser.add_argument("--hospital-source-name", default="National Hospital Directory with Geo Code and additional parameters")
    parser.add_argument("--hospital-source-url", default="https://data.gov.in/catalog/hospital-directory-national-health-portal")
    parser.add_argument("--source-updated-on", default="2026-08-11")
    parser.add_argument("--district-source-url", default="https://data.gov.in/resource/37231365-78ba-44d5-ac22-3deec40b9197")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    admin_path = DATA / "india-admin.json"
    hospital_path = Path(args.hospitals)
    if not hospital_path.is_file():
        print(f"Hospital CSV not found: {hospital_path}")
        return 2

    admin = json.loads(admin_path.read_text(encoding="utf-8"))
    states, district_map = canonical_map(admin)

    # Preserve the existing 785 district records unless a refresh file is explicitly supplied.
    districts = admin.get("districts", [])
    district_rows_read = 0
    if args.districts:
        district_file = Path(args.districts)
        if not district_file.is_file():
            print(f"District CSV not found: {district_file}")
            return 2
        district_rows = read_csv(district_file)
        district_rows_read = len(district_rows)
        refreshed = []
        seen_codes = set()
        for row in district_rows:
            raw_state = value(row, "state_name_english", "state_name", "state")
            raw_name = value(row, "district_name_english", "district_name", "district")
            code = value(row, "district_code", "district_lgd_code", "lgd_code", "code")
            state_code = value(row, "state_code")
            state = states.get((raw_state or "").casefold())
            if not state or not raw_name or not code:
                continue
            code_key = (str(state_code or ""), str(code))
            if code_key in seen_codes:
                continue
            seen_codes.add(code_key)
            refreshed.append({
                "stateName": state, "districtName": raw_name.strip(),
                "lgdCode": str(code), "stateCode": str(state_code or "")
            })
        if not refreshed:
            print("District refresh contained no usable rows; keeping the existing district master.")
            return 3
        districts = refreshed

    # Build a canonical district lookup after an optional refresh.
    district_map = {
        (d["stateName"].casefold(), d["districtName"].casefold()): d
        for d in districts
    }

    source_rows = read_csv(hospital_path)
    imported = []
    seen_keys = set()
    seen_ids = set()
    skipped_incomplete = 0
    skipped_unmatched_geography = 0

    for row in source_rows:
        name = value(row, "hospital_name", "facility_name", "name", "hospital")
        raw_state = value(row, "state_name_english", "state_name", "state")
        raw_district = value(row, "district_name_english", "district_name", "district")
        address = value(row, "address_original_first_line", "address", "hospital_address", "location")
        if not (name and raw_state and raw_district):
            skipped_incomplete += 1
            continue

        state = states.get(raw_state.casefold())
        if not state:
            skipped_unmatched_geography += 1
            continue
        district_record = district_map.get((state.casefold(), raw_district.casefold()))
        if not district_record:
            skipped_unmatched_geography += 1
            continue

        identity = (name.casefold(), state.casefold(), raw_district.casefold(), (address or "").casefold())
        if identity in seen_keys:
            continue
        seen_keys.add(identity)

        source_id = value(row, "facility_id", "hfr_id", "hospital_id", "sr_no", "id")
        stable_id = str(source_id) if source_id else hashlib.sha256("|".join(identity).encode()).hexdigest()[:20]
        if stable_id in seen_ids:
            stable_id = hashlib.sha256((stable_id + "|" + "|".join(identity)).encode()).hexdigest()[:20]
        seen_ids.add(stable_id)

        lat, lon = parse_coordinates(value(row, "location_coordinates", "coordinates", "geo_coordinates"))
        phone = value(row, "telephone", "phone", "contact_number", "mobile_number", "mobile")
        alternate_phone = value(row, "mobile_number", "mobile", "alternate_phone")
        email = value(row, "hospital_primary_email_id", "email", "email_id")
        website = value(row, "website", "official_website", "url")
        care_type = value(row, "hospital_care_type", "facility_type", "hospital_type", "type") or "Hospital"
        category = value(row, "hospital_category")
        ownership = value(row, "ownership", "ownership_type", "management")
        specialities = parse_list(value(row, "specialties", "speciality", "specialities", "specialty"))
        services = parse_list(value(row, "facilities", "services", "miscellaneous_facilities"))
        emergency = value(row, "emergency_services", "emergency_available")

        facility = {
            "id": stable_id,
            "sourceRecordId": source_id,
            "name": name,
            "facilityType": care_type,
            "facilityCategory": category,
            "ownership": ownership or "Unknown",
            "state": state,
            "district": district_record["districtName"],
            "districtLgdCode": district_record["lgdCode"],
            "address": address,
            "city": value(row, "town", "city", "village", "subtown"),
            "pinCode": value(row, "pincode", "pin_code", "pin"),
            "phone": phone,
            "alternatePhone": alternate_phone if alternate_phone != phone else None,
            "email": email,
            "website": website if website and website.startswith(("https://", "http://")) else None,
            "specialities": specialities,
            "services": services,
            "emergencyAvailability": emergency,
            "latitude": lat,
            "longitude": lon,
            "photoUrl": None,
            "photoRights": None,
            "ownerName": value(row, "owner_name", "operator_name"),
            "verificationStatus": "unverified",
            "verificationScope": None,
            "verifiedAt": None,
            "lastChecked": None,
            "listingTier": "free",
            "featuredActive": False,
            "status": "published",
            "sourceName": args.hospital_source_name,
            "sourceUrl": args.hospital_source_url,
            "sourceUpdatedAt": value(row, "source_updated_on", "dataset_updated_on", "last_updated", "updated_on") or args.source_updated_on
        }
        imported.append(facility)

    print(f"Hospital source CSV rows: {len(source_rows)}")
    print(f"Accepted unique hospital records: {len(imported)}")
    print(f"Skipped incomplete records: {skipped_incomplete}")
    print(f"Skipped unmatched state/district records: {skipped_unmatched_geography}")
    print(f"District refresh CSV rows: {district_rows_read if args.districts else 'not supplied; existing LGD master preserved'}")
    print(f"District records retained: {len(districts)}")
    if args.dry_run:
        print("Dry run only: no files written.")
        return 0

    admin["districts"] = districts
    if args.districts:
        admin["districtSource"] = {
            "name": "Local Government Directory (LGD) - Districts",
            "publisher": "Ministry of Panchayati Raj, Government of India",
            "officialUrl": args.district_source_url,
            "retrievedAt": __import__("datetime").date.today().isoformat(),
            "rowCount": len(districts),
            "licence": "Government Open Data License - India (GODL-India)"
        }
    admin_path.write_text(json.dumps(admin, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    output = {
        "schemaVersion": "1.0.0",
        "generatedAt": None,
        "sources": [
            {
                "name": args.hospital_source_name,
                "url": args.hospital_source_url,
                "publisher": "Ministry of Health and Family Welfare / National Health Portal",
                "sourceUpdatedOn": args.source_updated_on,
                "licence": "Government Open Data License - India (verify resource-specific reuse conditions)"
            },
            {
                "name": "Local Government Directory (LGD) - Districts",
                "url": args.district_source_url
            }
        ],
        "hospitals": imported
    }
    (DATA / "hospitals.json").write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Wrote data/india-admin.json and data/hospitals.json. Imported records remain unverified.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
