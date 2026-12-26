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
        self.assertNotIn('Authorization": "Bearer ', worker)


    def test_razorpay_checkout_webhooks_and_recurring_payment_safety(self):
        site = ROOT / "_site"
        plans = (site / "subscriptions/index.html").read_text(encoding="utf-8")
        privacy = (site / "privacy/index.html").read_text(encoding="utf-8")
        terms = (site / "terms/index.html").read_text(encoding="utf-8")
        self.assertIn("Continue to secure payment", plans)
        self.assertIn('name="recurringConsent"', plans)
        self.assertIn('id="paymentRetryForm"', plans)
        self.assertIn("Razorpay processes one-time payments", privacy)
        self.assertIn("recurring mandates are processed by Razorpay", terms)

        worker = (ROOT / "workers/allhospital-public-requests/index.js").read_text(encoding="utf-8")
        for marker in (
            "/api/checkout/start", "/api/checkout/verify", "/api/razorpay/webhook",
            "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET",
            "X-Razorpay-Signature", "x-razorpay-event-id", "hmacSha256Hex",
            "payment_transactions", "isCapturedPayment", "subscription.charged",
            "payment.failed", "BILLING_LEGAL_SELLER_CONFIRMED", "BILLING_TAX_CONFIRMED"
        ):
            self.assertIn(marker, worker)
        self.assertIn('const totalCount = row.billing_cycle === "monthly" ? 1200 : 30;', worker)
        self.assertIn("RECURRING_CONSENT_REQUIRED", worker)
        self.assertIn("const requiresRazorpayConsent = paymentGatewayReady(env)", worker)
        self.assertIn("if (requiresRazorpayConsent && !billingConsent)", worker)
        self.assertIn("Manual invoice requests do not create automatic charges.", worker)
        self.assertIn("paymentTransactionExists", worker)

        frontend = (ROOT / "public/assets/js/subscription-requests.js").read_text(encoding="utf-8")
        self.assertIn("checkout.razorpay.com/v1/checkout.js", frontend)
        self.assertIn("/api/checkout/start", frontend)
        self.assertIn("/api/checkout/verify", frontend)
        self.assertIn("PAYMENTS_NOT_CONFIGURED", frontend)
        self.assertIn("paymentHistory", frontend)

        admin = (ROOT / "workers/allhospital-admin/index.js").read_text(encoding="utf-8")
        self.assertIn("razorpayAdminApi", admin)
        self.assertIn("/api/admin/transactions", admin)
        self.assertIn("payment_transactions", admin)
        self.assertIn("Manual renewal is disabled", admin)

        migrations = (ROOT / "migrations/0004_razorpay_payments.sql").read_text(encoding="utf-8")
        ledger = (ROOT / "migrations/0005_payment_transaction_ledger.sql").read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS payment_orders", migrations)
        self.assertIn("CREATE TABLE IF NOT EXISTS payment_webhook_events", migrations)
        self.assertIn("CREATE TABLE IF NOT EXISTS payment_transactions", ledger)
        self.assertIn("provider_payment_id TEXT NOT NULL UNIQUE", ledger)
        self.assertNotIn("rzp_live_", frontend)
        self.assertNotIn("RAZORPAY_KEY_SECRET", frontend)

    def test_customer_cancellation_uses_razorpay_when_configured(self):
        worker = (ROOT / "workers/allhospital-public-requests/index.js").read_text(encoding="utf-8")
        start = worker.index("async function submitCancellation")
        end = worker.index("async function submitPrivacyRequest", start)
        route = worker[start:end]
        self.assertIn("paymentGatewayReady(env)", route)
        self.assertIn('"/cancel"', route)
        self.assertIn("cancel_at_cycle_end: 1", route)
        self.assertIn("cancel_at_period_end=1", route)
        self.assertIn("pending_review", route)
        builder = (ROOT / "scripts/build_site.py").read_text(encoding="utf-8")
        self.assertIn("scheduled for the end of the paid period", builder)

    def test_trust_pages_and_source_limitations_are_built(self):
        site = ROOT / "_site"
        about = (site / "about/index.html").read_text(encoding="utf-8")
        methodology = (site / "methodology/index.html").read_text(encoding="utf-8")
        sources = (site / "data-sources/index.html").read_text(encoding="utf-8")
        contact = (site / "contact/index.html").read_text(encoding="utf-8")
        privacy = (site / "privacy/index.html").read_text(encoding="utf-8")
        terms = (site / "terms/index.html").read_text(encoding="utf-8")
        self.assertIn("clinical ranking service", about.lower())
        self.assertIn("evidence review", methodology.lower())
        self.assertIn("redistribution licence", sources.lower())
        self.assertIn("280 unique profiles", sources)
        self.assertIn("dedicated public support phone number or email is not yet published", contact.lower())
        self.assertIn("raw IP address is not written", privacy)
        self.assertIn("no medical advice", terms.lower())

    def test_source_counts_and_canonical_domain_are_consistent(self):
        site = ROOT / "_site"
        home = (site / "index.html").read_text(encoding="utf-8")
        llms = (site / "llms.txt").read_text(encoding="utf-8")
        self.assertIn("https://allhospital.vercel.app/", home)
        self.assertIn("34 distinct State/UT labels", home)
        self.assertIn("280 unique profiles", llms)
        self.assertNotIn("D1 database is currently empty", llms)
        self.assertIn("methodology/", home)
        self.assertIn("contact/", home)
        root_source = (ROOT / "public/index.html").read_text(encoding="utf-8")
        self.assertIn('window.location.hostname === "friendlycalculator.in"', root_source)
        self.assertIn("window.location.replace(destination.href)", root_source)
        self.assertIn('href="https://allhospital.vercel.app/"', root_source)
        self.assertIn("canonical.href", root_source)

    def test_google_ads_txt_is_published_at_site_root(self):
        ads = (ROOT / "_site/ads.txt").read_text(encoding="utf-8")
        expected = "google.com, pub-7201974268016404, DIRECT, f08c47fec0942fa0"
        self.assertEqual([line.strip() for line in ads.splitlines() if line.strip()], [expected])
        self.assertTrue(ads.endswith("\n"))


    def test_ads_txt_is_served_at_root_and_contains_exact_google_record(self):
        expected = "google.com, pub-7201974268016404, DIRECT, f08c47fec0942fa0"
        ads_lines = [line.strip() for line in (ROOT / "public/ads.txt").read_text(encoding="utf-8").splitlines() if line.strip()]
        self.assertEqual(ads_lines.count(expected), 1)
        config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
        self.assertTrue(any(r.get("source") == "/ads.txt" and r.get("destination") == "https://allhospital-public-requests.avnishahirwar.workers.dev/ads.txt" for r in config.get("rewrites", [])))
        worker = (ROOT / "workers/allhospital-public-requests/index.js").read_text(encoding="utf-8")
        self.assertIn('url.pathname === "/ads.txt"', worker)
        self.assertIn(expected, worker)

    def test_google_search_console_verification_meta_tag_is_published(self):
        expected = '<meta name="google-site-verification" content="yCU-M81QAz8gmhY1dFrABsdA4SfNsyAsbxq7-3Do_IQ">'
        public_home = (ROOT / "public/index.html").read_text(encoding="utf-8")
        built_home = (ROOT / "_site/index.html").read_text(encoding="utf-8")
        self.assertEqual(public_home.count(expected), 1)
        self.assertEqual(built_home.count(expected), 1)

if __name__ == "__main__":
    unittest.main()
