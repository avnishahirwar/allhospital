import json, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class DirectoryTests(unittest.TestCase):
    def test_state_master_has_36_entries(self):
        data=json.loads((ROOT/'data/india-admin.json').read_text(encoding='utf-8'))
        self.assertEqual(len(data['states']),36)
    def test_hospital_data_is_explicit_array(self):
        data=json.loads((ROOT/'data/hospitals.json').read_text(encoding='utf-8'))
        self.assertEqual(data['hospitals'],[])
        self.assertTrue(data['sources'])
    def test_data_provenance_is_required_by_schema(self):
        data=json.loads((ROOT/'data/hospitals.json').read_text(encoding='utf-8'))
        for row in data['hospitals']:
            self.assertTrue(row.get('sourceName'))
            self.assertTrue(row.get('sourceUrl'))
if __name__=='__main__': unittest.main()
