import json
import unittest
import base64
import gzip
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class DirectoryDataTests(unittest.TestCase):
    def setUp(self):
        self.admin = json.loads((ROOT / "data/india-admin.json").read_text(encoding="utf-8"))
        self.hospitals = json.loads((ROOT / "data/hospitals.json").read_text(encoding="utf-8"))

    def test_all_states_and_union_territories_exist(self):
        self.assertEqual(len(self.admin["states"]), 36)

    def test_lgd_district_master_has_785_records(self):
        districts = self.admin["districts"]
        self.assertEqual(len(districts), 785)
        self.assertEqual(self.admin["districtSource"]["rowCount"], 785)

    def test_every_district_maps_to_known_state(self):
        states = {s["name"] for s in self.admin["states"]}
        self.assertTrue(all(d["stateName"] in states for d in self.admin["districts"]))

    def test_district_lgd_codes_are_unique_within_state(self):
        keys = [(d["stateCode"], d["lgdCode"]) for d in self.admin["districts"]]
        self.assertEqual(len(keys), len(set(keys)))

    def test_live_facility_proxy_is_configured(self):
        config=json.loads((ROOT/"vercel.json").read_text(encoding="utf-8"))
        self.assertTrue(any(r.get("source")=="/api/hospital-facilities" and "IND_Hospital_Directory" in r.get("destination","") for r in config.get("rewrites",[])))

    def test_frontend_loads_source_districts_and_state_coverage(self):
        app=(ROOT/"public/assets/js/app.js").read_text(encoding="utf-8")
        self.assertIn("returnDistinctValues",app)
        self.assertIn("groupByFieldsForStatistics",app)
        self.assertIn("district_name",app)

    def test_hospital_and_all_facility_groups_are_available(self):
        app=(ROOT/"public/assets/js/app.js").read_text(encoding="utf-8")
        page=(ROOT/"public/index.html").read_text(encoding="utf-8")
        self.assertIn("facilityGroups",app)
        self.assertIn("hospitals:",app)
        self.assertIn("primary:",app)
        self.assertIn("other:",app)
        self.assertIn('id="facilityGroup"',page)

    def test_madhya_pradesh_document_import_has_deduplicated_profiles(self):
        payload = (ROOT / "data/sources/mp-hospital-records.json.gz.b64").read_text(encoding="ascii").strip()
        imported = json.loads(gzip.decompress(base64.b64decode(payload)).decode("utf-8"))
        rows = imported["hospitals"]
        summary = imported["importSummary"]
        self.assertEqual(len(rows), 211)
        self.assertEqual(summary["finalLetterRecords"], 175)
        self.assertEqual(summary["hrpRecords"], 69)
        self.assertEqual(summary["matchedAcrossDocuments"], 33)
        self.assertEqual(summary["additionalHrpRecords"], 36)
        self.assertEqual(sum(row.get("bedStrength") or 0 for row in rows), 16914)
        self.assertTrue(all(row.get("sourceRecords") for row in rows))
        self.assertTrue(all(row.get("verificationStatus") == "unverified" for row in rows))
        self.assertFalse(any(row.get("currentStatus") == "active" for row in rows))

    def test_mp_private_hospital_advisory_has_220_attributed_rows(self):
        payload = (ROOT / "data/sources/mp-hospital-advisory.json.gz.b64").read_text(encoding="ascii").strip()
        advisory = json.loads(gzip.decompress(base64.b64decode(payload)).decode("utf-8"))
        rows = advisory["records"]
        self.assertEqual(len(rows), 220)
        self.assertEqual(advisory["importSummary"]["alreadyEmpanelledRows"], 146)
        self.assertEqual(advisory["importSummary"]["temporaryEmpanelmentRows"], 74)
        self.assertEqual(len({row["hospitalId"] for row in rows}), 220)
        self.assertTrue(all(row.get("name") and row.get("district") and row.get("hospitalId") for row in rows))
        self.assertTrue(all(row.get("section") in {"already_empanelled", "temporary_empanelment"} for row in rows))
        self.assertEqual(advisory["source"]["sourceDocumentDate"], "2020-06-18")
        self.assertTrue(all(not any(len(phone) == 20 for phone in row.get("phones", [])) for row in rows))


    def test_subscription_and_claim_routes_are_built(self):
        site = ROOT / "_site"
        subscriptions = (site / "subscriptions/index.html").read_text(encoding="utf-8")
        claims = (site / "listing-claim/index.html").read_text(encoding="utf-8")
        self.assertIn('data-public-request-form', subscriptions)
        self.assertIn('name="billingCycle"', subscriptions)
        self.assertIn('value="yearly"', subscriptions)
        self.assertIn('class="form-security-note"', subscriptions)
        self.assertIn('data-public-request-form', claims)
        self.assertIn('value="correction"', claims)

    def test_subscription_status_cancel_privacy_and_admin_routes_are_built(self):
        site = ROOT / "_site"
        subscriptions = (site / "subscriptions/index.html").read_text(encoding="utf-8")
        privacy = (site / "privacy/index.html").read_text(encoding="utf-8")
        admin = (site / "admin/requests/index.html").read_text(encoding="utf-8")
        self.assertIn('id="requestStatusForm"', subscriptions)
        self.assertIn('id="cancellationForm"', subscriptions)
        self.assertIn('id="privacyRequestForm"', privacy)
        self.assertIn('Open secure admin console', admin)
        self.assertNotIn('name="adminToken"', admin)
        self.assertIn('https://allhospital-admin.avnishahirwar.workers.dev/', admin)
        self.assertIn('noindex,nofollow', admin)
        sitemap = (site / "sitemap.xml").read_text(encoding="utf-8")
        self.assertNotIn("/admin/requests/", sitemap)
        self.assertTrue((site / "assets/js/subscription-admin.js").is_file())
        admin_worker = (ROOT / "workers/allhospital-admin/index.js").read_text(encoding="utf-8")
        self.assertIn("ctx.access.getIdentity()", admin_worker)
        self.assertIn('ADMIN_EMAIL_KEY = "ADMIN_EMAIL"', admin_worker)
        self.assertIn("env[ADMIN_EMAIL_KEY]", admin_worker)
        self.assertNotIn("sessionStorage", admin_worker)
        public_worker = (ROOT / "workers/allhospital-public-requests/index.js").read_text(encoding="utf-8")
        self.assertNotIn("dispatchAdmin", public_worker)
        self.assertNotIn("ADMIN_TOKEN", public_worker)

    def test_public_request_worker_rewrite_is_configured(self):
        config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
        routes = config.get("rewrites", [])
        self.assertTrue(any(r.get("source") == "/api/public-requests" and "allhospital-public-requests.avnishahirwar.workers.dev/api/public-requests" in r.get("destination", "") for r in routes))
        script = ROOT / "public/assets/js/subscription-requests.js"
        self.assertTrue(script.is_file())
        self.assertIn('/api/public-requests', script.read_text(encoding="utf-8"))
        worker = (ROOT / "workers/allhospital-public-requests/index.js").read_text(encoding="utf-8")
        self.assertIn("intake_rate_limits", worker)
        self.assertIn("CF-Connecting-IP", worker)
        self.assertNotIn("TURNSTILE_SECRET", worker)

    def test_admin_worker_requires_cloudflare_access_and_private_d1(self):
        worker = (ROOT / "workers/allhospital-admin/index.js").read_text(encoding="utf-8")
        self.assertIn("ctx.access.getIdentity()", worker)
        self.assertIn('ADMIN_EMAIL_KEY = "ADMIN_EMAIL"', worker)
        self.assertIn("env[ADMIN_EMAIL_KEY]", worker)
        self.assertIn("Cross-origin admin actions are not allowed", worker)
        self.assertIn("Cache-Control", worker)
        self.assertIn("confirmClearedCredit", worker)
        self.assertIn('["invoice_issued","pending"]', worker)
        self.assertNotIn("sessionStorage", worker)
        self.assertNotIn("Authorization", worker)


    def test_original_about_data_sources_and_verification_pages(self):
        site = ROOT / "_site"
        about = (site / "about/index.html").read_text(encoding="utf-8")
        sources = (site / "data-sources/index.html").read_text(encoding="utf-8")
        verification = (site / "verification/index.html").read_text(encoding="utf-8")
        homepage = (site / "index.html").read_text(encoding="utf-8")
        sitemap = (site / "sitemap.xml").read_text(encoding="utf-8")

        self.assertIn("independent public-information directory", about)
        self.assertIn("280 unique profiles", sources)
        self.assertIn("34 distinct State/UT labels", sources)
        self.assertIn("36 official State/UT reference entries", sources)
        self.assertIn("All 280 Madhya Pradesh document-based profiles are marked unverified", verification)
        self.assertIn("Payment never changes", verification)
        self.assertIn("verification/", homepage)
        self.assertIn("/verification/", sitemap)
        self.assertIn("36 official State/UT references", homepage)
        self.assertIn("280 unique profiles", homepage)
        self.assertNotIn("friendlycalculator.in", homepage)
        self.assertNotIn("AllHospital.in", homepage)


    def test_original_about_data_sources_and_verification_pages(self):
        site = ROOT / "_site"
        about = (site / "about/index.html").read_text(encoding="utf-8")
        sources = (site / "data-sources/index.html").read_text(encoding="utf-8")
        verification = (site / "verification/index.html").read_text(encoding="utf-8")
        homepage = (site / "index.html").read_text(encoding="utf-8")
        sitemap = (site / "sitemap.xml").read_text(encoding="utf-8")

        self.assertIn("independent public-information directory", about)
        self.assertIn("280 unique profiles", sources)
        self.assertIn("34 distinct State/UT labels", sources)
        self.assertIn("36 official State/UT reference entries", sources)
        self.assertIn("All 280 Madhya Pradesh document-based profiles are marked unverified", verification)
        self.assertIn("Payment never changes", verification)
        self.assertIn("verification/", homepage)
        self.assertIn("/verification/", sitemap)
        self.assertIn("36 official State/UT references", homepage)
        self.assertIn("280 unique profiles", homepage)
        self.assertNotIn("friendlycalculator.in", homepage)
        self.assertNotIn("AllHospital.in", homepage)

if __name__ == "__main__":
    unittest.main()
