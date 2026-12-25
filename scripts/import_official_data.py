#!/usr/bin/env python3
"""Import reviewed LGD and public hospital CSV files into the directory JSON."""
import argparse, csv, hashlib, json, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'data'
def key(row,*names):
    lookup={str(k).strip().lower().replace(' ','_'):str(v).strip() for k,v in row.items() if k}
    for name in names:
        value=lookup.get(name.lower().replace(' ','_'))
        if value: return value
    return ''
def rows(path):
    with path.open(encoding='utf-8-sig',newline='') as f: return list(csv.DictReader(f))
def main():
    p=argparse.ArgumentParser()
    p.add_argument('--districts',default=str(DATA/'incoming/lgd-districts.csv'))
    p.add_argument('--hospitals',default=str(DATA/'incoming/hospitals.csv'))
    p.add_argument('--hospital-source-name',default='National Hospital Directory')
    p.add_argument('--hospital-source-url',default='https://data.gov.in/catalog/hospital-directory-national-health-portal')
    p.add_argument('--district-source-url',default='https://data.gov.in/catalog/local-government-directory-lgd')
    p.add_argument('--dry-run',action='store_true')
    a=p.parse_args()
    dp,hp=Path(a.districts),Path(a.hospitals)
    if not dp.exists() or not hp.exists():
        print('Both CSVs are required. Put reviewed source files in data/incoming/.')
        return 2
    district_rows=rows(dp); hospital_rows=rows(hp)
    districts=[]; seen=set()
    for r in district_rows:
        state=key(r,'state_name','state','statename')
        district=key(r,'district_name','district','districtname')
        code=key(r,'district_code','district_lgd_code','lgd_code','code')
        if not state or not district: continue
        identity=(state.casefold(),district.casefold())
        if identity in seen: continue
        seen.add(identity)
        districts.append({'stateName':state,'districtName':district,'lgdCode':code or None,'sourceUrl':a.district_source_url})
    hospitals=[]; seen=set(); skipped=0
    for r in hospital_rows:
        name=key(r,'hospital_name','facility_name','name','hospital')
        state=key(r,'state_name','state')
        district=key(r,'district_name','district')
        address=key(r,'address','hospital_address','location')
        if not(name and state and district): skipped+=1; continue
        identity=tuple(x.casefold() for x in (name,state,district,address))
        if identity in seen: continue
        seen.add(identity)
        source_id=key(r,'facility_id','hfr_id','hospital_id','id')
        stable=source_id or hashlib.sha1('|'.join(identity).encode()).hexdigest()[:16]
        specialties=[x.strip() for x in key(r,'speciality','specialities','specialty','specialties').replace(';',',').split(',') if x.strip()]
        hospitals.append({
          'id':stable,'name':name,'facilityType':key(r,'facility_type','hospital_type','type') or 'Hospital',
          'ownership':key(r,'ownership','ownership_type','management') or 'Unknown',
          'state':state,'district':district,'address':address or None,
          'city':key(r,'city','town') or None,'pinCode':key(r,'pin_code','pincode','pin') or None,
          'phone':key(r,'phone','mobile','telephone','contact_number') or None,
          'email':key(r,'email','email_id') or None,'website':key(r,'website','url') or None,
          'specialities':specialties,'photoUrl':None,'photoRights':None,'ownerName':None,
          'verificationStatus':'unverified','verificationScope':None,'verifiedAt':None,
          'listingTier':'free','featuredActive':False,'status':'published',
          'sourceName':a.hospital_source_name,'sourceUrl':a.hospital_source_url,
          'sourceUpdatedAt':key(r,'source_updated_on','dataset_updated_on','last_updated','updated_on') or None,
          'lastVerifiedAt':None
        })
    print(f'District CSV rows: {len(district_rows)}; accepted unique districts: {len(districts)}')
    print(f'Hospital CSV rows: {len(hospital_rows)}; accepted unique facilities: {len(hospitals)}; skipped incomplete rows: {skipped}')
    if a.dry_run: print('Dry run: no files written.'); return 0
    admin_path=DATA/'india-admin.json'; admin=json.loads(admin_path.read_text(encoding='utf-8'))
    admin['districts']=districts
    admin_path.write_text(json.dumps(admin,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    out={'schemaVersion':'1.0.0','generatedAt':None,'sources':[{'name':a.hospital_source_name,'url':a.hospital_source_url},{'name':'Local Government Directory - Districts','url':a.district_source_url}],'hospitals':hospitals}
    (DATA/'hospitals.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('Wrote data/india-admin.json and data/hospitals.json. Facilities remain unverified.')
    return 0
if __name__=='__main__': sys.exit(main())
