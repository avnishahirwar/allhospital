#!/usr/bin/env python3
"""Validate the static website and public directory data."""
import json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]; SITE=ROOT/'_site'
required=['index.html','robots.txt','sitemap.xml','llms.txt','api/openapi.yaml','data/hospitals.json','data/india-admin.json','assets/css/styles.css','assets/js/app.js','assets/favicon.svg']
errors=[]
for item in required:
    if not (SITE/item).is_file(): errors.append('Missing: '+item)
if (SITE/'index.html').exists():
    html=(SITE/'index.html').read_text(encoding='utf-8')
    for token in ['<title>','name="description"','rel="canonical"','<h1','id="stateFilter"','id="hospitalResults"']:
        if token not in html: errors.append('Homepage missing '+token)
try:
    hospitals=json.loads((SITE/'data/hospitals.json').read_text(encoding='utf-8'))
    admin=json.loads((SITE/'data/india-admin.json').read_text(encoding='utf-8'))
    if not isinstance(hospitals.get('hospitals'),list): errors.append('Hospital records must be an array')
    if len(admin.get('states',[]))!=36: errors.append('Expected 36 State/UT entries')
    seen=set()
    for row in hospitals.get('hospitals',[]):
        key=tuple(str(row.get(x,'')).strip().casefold() for x in ('name','state','district','address'))
        if key in seen: errors.append('Duplicate facility: '+str(row.get('name')))
        seen.add(key)
        if not all(row.get(k) for k in ('name','state','district','sourceName','sourceUrl')): errors.append('Incomplete provenance: '+str(row.get('name')))
except Exception as exc: errors.append('Invalid JSON data: '+str(exc))
if errors:
    print('VALIDATION FAILED'); [print('-',e) for e in errors]; sys.exit(1)
print('VALIDATION PASSED — required assets, metadata, 36 States/UTs and data schema checked')
