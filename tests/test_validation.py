import json
import unittest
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

    def test_hospital_dataset_is_array_and_empty_until_reviewed_import(self):
        self.assertIsInstance(self.hospitals["hospitals"], list)
        # No unreviewed or fabricated hospital rows are inserted.
        self.assertEqual(self.hospitals["hospitals"], [])
        self.assertTrue(self.hospitals["sources"])

if __name__ == "__main__":
    unittest.main()
