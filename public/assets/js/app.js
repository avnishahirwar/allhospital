(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ui = {
    search:$('searchInput'), state:$('stateFilter'), district:$('districtFilter'),
    ownership:$('ownershipFilter'), facilityGroup:$('facilityGroup'), facility:$('facilityFilter'), speciality:$('specialityFilter'),
    verified:$('verifiedFilter'), sort:$('sortFilter'), reset:$('resetFilters'),
    results:$('hospitalResults'), count:$('resultsCount'), hero:$('heroHospitalCount'),
    summary:$('filterSummary'), lang:$('languageToggle'), districts:$('districtCount'),
    pagination:$('pagination'), prev:$('previousPage'), next:$('nextPage'), page:$('pageSummary')
  };
  const API='/api/hospital-facilities';
  const PAGE_SIZE=50;
  const facilityGroups={
    hospitals:['Sub-District Hospital','District Hospital','<100 Bedded Hospital','Medical Colleges Hospital','Civil Hospital/General Hospital','100-500 Bedded Hospital','Referral Hospital','Women Hospital','>500 Bedded Hospital'],
    primary:['SubCentre','Primary Health Centre','Community Health Center','Urban Health Centre','Urban Health Posts','Dispensaries'],
    other:['Others','M&CW Center','Maternity Home','Post Partum Unit','Ayush Dispensaries']
  };
  const SOURCE_NAME='India Hospital Directory layer · Esri India Living Atlas';
  const stateAliases={
    'Telangana':['Telangana','Telengana'],
    'Dadra and Nagar Haveli and Daman and Diu':['Dadra & Nagar Haveli','Daman & Diu'],
    'Jammu and Kashmir':['Jammu and Kashmir','Jammu & Kashmir'],
    'Sikkim':['Sikkim','Sikkim '],
    'Andaman and Nicobar Islands':['Andaman and Nicobar Islands','Andaman & Nicobar Islands']
  };
  let admin={states:[],districts:[]};
  let curatedHospitals=[];
  let offset=0,total=0,currentRequest=0,districtRequest=0,debounce=null;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sql=value=>String(value??'').replace(/'/g,"''").trim();
  const quoted=value=>"'"+String(value??'').replace(/'/g,"''")+"'"; 
  function stateWhere(){
    const aliases=stateAliases[ui.state.value]||[ui.state.value];
    return 'state_name IN ('+aliases.map(quoted).join(',')+')';
  }
  function fillStates(sourceCounts=null){
    for(const state of admin.states||[]){
      const aliases=stateAliases[state.name]||[state.name];
      const count=sourceCounts===null?null:aliases.reduce((sum,name)=>sum+(sourceCounts.get(name.trim().toLocaleLowerCase('en-IN'))||0),0);
      const o=document.createElement('option');
      o.value=state.name;
      o.textContent=sourceCounts===null?state.name:(count?state.name+' ('+count.toLocaleString('en-IN')+')':state.name+' — no source records');
      o.title=sourceCounts===null?'':(count?count.toLocaleString('en-IN')+' source-listed health facilities':'The current national source has no records for this State/UT');
      ui.state.appendChild(o);
    }
  }
  function resetDistricts(message){
    ui.district.replaceChildren();
    const first=document.createElement('option');
    first.value='';
    first.textContent=message||(ui.state.value?'Loading districts…':'Select a state first');
    ui.district.appendChild(first);
    ui.district.disabled=true;
  }
  async function fillDistricts(){
    const state=ui.state.value;
    const requestId=++districtRequest;
    resetDistricts(state?'Loading all LGD districts…':'Select a state first');
    if(!state)return;
    const lgdDistricts=(admin.districts||[])
      .filter(d=>d.stateName===state)
      .map(d=>String(d.districtName||'').trim())
      .filter(Boolean)
      .sort((a,b)=>a.localeCompare(b,'en-IN'));
    let sourceLabels=[];
    try{
      const data=await sourceRequest({
        where:stateWhere(),
        outFields:'district_name',
        returnDistinctValues:'true',
        returnGeometry:'false',
        orderByFields:'district_name ASC',
        resultOffset:'0',
        resultRecordCount:'1000',
        f:'json'
      });
      if(requestId!==districtRequest||state!==ui.state.value)return;
      sourceLabels=[...new Set((data.features||[])
        .map(feature=>String(feature.attributes?.district_name??''))
        .filter(raw=>raw.trim()))];
    }catch(error){
      if(requestId!==districtRequest)return;
    }
    if(requestId!==districtRequest||state!==ui.state.value)return;
    ui.district.replaceChildren();
    const first=document.createElement('option');
    first.value='';
    first.textContent='All districts';
    ui.district.appendChild(first);
    const sourceByName=new Map();
    for(const raw of sourceLabels){
      const key=raw.trim().toLocaleLowerCase('en-IN');
      if(!sourceByName.has(key))sourceByName.set(key,raw);
    }
    const matchedSource=new Set();
    for(const district of lgdDistricts){
      const key=district.toLocaleLowerCase('en-IN');
      const raw=sourceByName.get(key);
      if(raw!==undefined)matchedSource.add(key);
      const option=document.createElement('option');
      option.value=raw!==undefined?raw:district;
      option.textContent=raw!==undefined?district:district+' — no exact source label';
      option.title=raw!==undefined
        ?'LGD district; matching live-source district label found'
        :'Official LGD district reference; the current live source may use another name or have no records';
      ui.district.appendChild(option);
    }
    const documentDistricts = state === 'Madhya Pradesh'
      ? [...new Set(curatedHospitals.map(h=>String(h.district||'').trim()).filter(Boolean))]
      : [];
    const allSourceLabels = [...sourceLabels];
    for(const label of documentDistricts){
      if(!allSourceLabels.some(existing=>existing.trim().toLocaleLowerCase('en-IN')===label.toLocaleLowerCase('en-IN'))){
        allSourceLabels.push(label);
      }
    }
    for(const raw of allSourceLabels){
      const key=raw.trim().toLocaleLowerCase('en-IN');
      if(matchedSource.has(key))continue;
      const option=document.createElement('option');
      option.value=raw;
      const fromDocuments=documentDistricts.some(label=>label.toLocaleLowerCase('en-IN')===key);
      option.textContent=raw.trim()+(fromDocuments?' (document list)':' (source label)');
      option.title=fromDocuments?'District appears in the Madhya Pradesh source documents; it may be a legacy district name':'Additional district spelling/name exactly as supplied by the live facility source';
      ui.district.appendChild(option);
    }
    ui.district.disabled=lgdDistricts.length+allSourceLabels.length===0;
  }
  function buildWhere(){
    const terms=['1=1'];
    if(ui.state.value)terms.push(stateWhere());
    if(ui.district.value)terms.push('district_name = '+quoted(ui.district.value));
    const group=ui.facilityGroup.value;
    if(group&&facilityGroups[group])terms.push('facility_type IN ('+facilityGroups[group].map(quoted).join(',')+')');
    if(ui.facility.value)terms.push('facility_type = '+quoted(ui.facility.value));
    const q=sql(ui.search.value).slice(0,90).replace(/[%_]/g,'');
    if(q){
      const pattern="'%"+q+"%'";
      terms.push('(health_facility_name LIKE '+pattern+' OR address LIKE '+pattern+' OR locality LIKE '+pattern+' OR posatalcode LIKE '+pattern+')');
    }
    return terms.join(' AND ');
  }
  async function sourceRequest(params){
    const response=await fetch(API+'?'+new URLSearchParams(params).toString(),{headers:{'Accept':'application/json'}});
    if(!response.ok)throw new Error('Source query failed (HTTP '+response.status+')');
    const data=await response.json();
    if(data.error)throw new Error(data.error.message||'Source query error');
    return data;
  }
  function showLoading(message='Loading source records…'){
    ui.results.innerHTML='<div class="loading-card"><span class="loader"></span><p>'+esc(message)+'</p></div>';
    ui.pagination.hidden=true;
  }
  function card(a){
    const name=a.health_facility_name||'Unnamed health facility';
    const district=a.district_name||'',state=a.state_name||'';
    const address=[a.address,a.locality,district,state,a.posatalcode].filter(Boolean).join(', ');
    const phone=String(a.landline_number||'').trim(),tel=phone.replace(/[^+\d]/g,'');
    const phoneLink=tel?'<a href="tel:'+esc(tel)+'">Call '+esc(phone)+'</a>':'';
    const lat=Number(a.lat),lon=Number(a.lon);
    const mapLink=Number.isFinite(lat)&&Number.isFinite(lon)&&lat!==0&&lon!==0
      ?'<a href="https://www.google.com/maps?q='+encodeURIComponent(lat+','+lon)+'" target="_blank" rel="noopener noreferrer">View location</a>':'';
    return '<article class="hospital-card"><div class="hospital-card-top"><div><div class="hospital-type">'+esc(a.facility_type||'Health facility')+'</div><h3>'+esc(name)+'</h3></div><span class="tag tag-muted">SOURCE LISTED</span></div><p class="hospital-address">'+esc(address||'Address not supplied by source')+'</p><div class="hospital-meta"><span>Ownership: Not supplied</span></div>'+(phoneLink||mapLink?'<div class="hospital-links">'+phoneLink+mapLink+'</div>':'')+'<p class="listing-source">Source: '+esc(SOURCE_NAME)+' · Not independently verified</p></article>';
  }
  function pathSegment(value){
    return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
  }
  function curatedCard(h){
    const profilePath='/hospital/'+pathSegment(h.state)+'/'+pathSegment(h.district)+'/'+pathSegment(h.name)+'-'+pathSegment(h.id)+'/';
    const sourceNames=[...new Set((h.sourceRecords||[]).map(s=>s.sourceName).filter(Boolean))];
    const meta=[
      h.hospitalId?'Hospital ID: '+h.hospitalId:'',
      h.bedStrength!==null&&h.bedStrength!==undefined?'Beds (2020 source): '+Number(h.bedStrength).toLocaleString('en-IN'):'',
      h.ownership?'Ownership as listed: '+h.ownership:''
    ].filter(Boolean).map(esc).join(' · ');
    const address=[h.address,h.district,h.state].filter(Boolean).join(', ');
    return '<article class="hospital-card"><div class="hospital-card-top"><div><div class="hospital-type">'+esc(h.facilityType||'Hospital')+'</div><h3>'+esc(h.name)+'</h3></div><span class="tag tag-muted">HISTORICAL SOURCE</span></div><p class="hospital-address">'+esc(address||'Address not supplied by source')+'</p><div class="hospital-meta">'+meta+'</div><p class="listing-source">Source: '+esc(sourceNames.join(' · ')||h.sourceName||'Source document')+' · Current empanelment not rechecked · Not verified</p><p><a href="'+esc(profilePath)+'">View profile</a></p></article>';
  }
  function loadCuratedResults(){
    const query=sql(ui.search.value).toLocaleLowerCase('en-IN');
    const district=ui.district.value.trim().toLocaleLowerCase('en-IN');
    let rows=curatedHospitals.filter(h=>{
      if(ui.state.value && ui.state.value!=='Madhya Pradesh')return false;
      if(district && String(h.district||'').trim().toLocaleLowerCase('en-IN')!==district)return false;
      if(ui.facility.value && String(h.facilityType||'')!==ui.facility.value)return false;
      if(query && ![h.name,h.address,h.district,h.hospitalId,h.facilityType].some(v=>String(v||'').toLocaleLowerCase('en-IN').includes(query)))return false;
      return true;
    });
    rows.sort((a,b)=>ui.sort.value==='state'
      ?String(a.district||'').localeCompare(String(b.district||''),'en-IN')||String(a.name||'').localeCompare(String(b.name||''),'en-IN')
      :String(a.name||'').localeCompare(String(b.name||''),'en-IN'));
    total=rows.length;
    const pageRows=rows.slice(offset,offset+PAGE_SIZE);
    ui.count.textContent=total.toLocaleString('en-IN')+' Madhya Pradesh document-listed hospital profiles';
    ui.hero.textContent=total.toLocaleString('en-IN');
    ui.results.innerHTML=pageRows.length?pageRows.map(curatedCard).join(''):'<div class="empty-card"><h3>No document-listed hospitals found</h3><p>Choose Madhya Pradesh or clear the district and search filters.</p></div>';
    const pageCount=Math.max(1,Math.ceil(total/PAGE_SIZE)),pageNo=Math.floor(offset/PAGE_SIZE)+1;
    ui.pagination.hidden=total<=PAGE_SIZE;
    ui.prev.disabled=pageNo<=1;ui.next.disabled=pageNo>=pageCount;
    ui.page.textContent='Page '+pageNo.toLocaleString('en-IN')+' of '+pageCount.toLocaleString('en-IN');
    ui.summary.textContent='Madhya Pradesh document lists · historical source records';
  }
  async function loadResults(reset=true){
    if(reset)offset=0;
    if(ui.facilityGroup.value==='mp-documents'){loadCuratedResults();return;}
    const requestId=++currentRequest,where=buildWhere();
    showLoading();
    ui.count.textContent='Searching directory…';
    const common={where,outFields:'objectid,health_facility_name,address,locality,posatalcode,landline_number,facility_type,state_name,district_name,taluka_name,block_name,lat,lon',returnGeometry:'false',f:'json'};
    try{
      const [countData,pageData]=await Promise.all([
        sourceRequest({...common,returnCountOnly:'true'}),
        sourceRequest({...common,orderByFields:ui.sort.value==='state'?'state_name ASC,health_facility_name ASC':'health_facility_name ASC',resultOffset:String(offset),resultRecordCount:String(PAGE_SIZE)})
      ]);
      if(requestId!==currentRequest)return;
      total=Number(countData.count||0);
      const rows=(pageData.features||[]).map(f=>f.attributes||{});
      ui.count.textContent=total.toLocaleString('en-IN')+' matching health facilities';
      ui.hero.textContent=total.toLocaleString('en-IN');
      ui.results.innerHTML=rows.length?rows.map(card).join(''):'<div class="empty-card"><h3>No facilities found for these filters</h3><p>Try another state, district or facility type. The source may use an older district name for some records.</p></div>';
      const pageCount=Math.max(1,Math.ceil(total/PAGE_SIZE)),pageNo=Math.floor(offset/PAGE_SIZE)+1;
      ui.pagination.hidden=total<=PAGE_SIZE;
      ui.prev.disabled=pageNo<=1;
      ui.next.disabled=pageNo>=pageCount;
      ui.page.textContent='Page '+pageNo.toLocaleString('en-IN')+' of '+pageCount.toLocaleString('en-IN');
      const active=[ui.search,ui.state,ui.district,ui.facility].filter(el=>el.value).length+(ui.facilityGroup.value&&ui.facilityGroup.value!=='all'?1:0);
      ui.summary.textContent=active?active+' active filters':'Live source search';
    }catch(error){
      if(requestId!==currentRequest)return;
      ui.count.textContent='Directory source temporarily unavailable';
      ui.results.innerHTML='<div class="empty-card"><h3>Cannot load live directory records</h3><p>'+esc(error.message)+'. Please try again. No sample or invented hospital records are shown.</p><button class="button button-quiet" id="retrySource" type="button">Retry</button></div>';
      $('retrySource')?.addEventListener('click',()=>loadResults(true));
    }
  }
  function debounceSearch(){clearTimeout(debounce);debounce=setTimeout(()=>loadResults(true),350);}
  async function init(){
    $('year').textContent=new Date().getFullYear();
    try{
      const r=await fetch('data/india-admin.json');
      if(!r.ok)throw new Error('District reference could not be loaded');
      admin=await r.json();
      try{
        const hr=await fetch('data/hospitals.json');
        if(hr.ok){
          const data=await hr.json();
          curatedHospitals=Array.isArray(data.hospitals)?data.hospitals:[];
        }
      }catch(error){curatedHospitals=[];}
      let sourceCounts=null;
      try{
        const stats=await sourceRequest({
          where:'1=1',
          outStatistics:JSON.stringify([{statisticType:'count',onStatisticField:'objectid',outStatisticFieldName:'records'}]),
          groupByFieldsForStatistics:'state_name',
          orderByFields:'state_name ASC',
          returnGeometry:'false',
          f:'json'
        });
        sourceCounts=new Map();
        for(const feature of stats.features||[]){
          const name=String(feature.attributes?.state_name??'').trim().toLocaleLowerCase('en-IN');
          sourceCounts.set(name,Number(feature.attributes?.records||0));
        }
      }catch(error){
        sourceCounts=null;
      }
      fillStates(sourceCounts);resetDistricts();
      if(ui.districts)ui.districts.textContent=(admin.districts||[]).length.toLocaleString('en-IN')+' LGD Districts';
      await loadResults(true);
    }catch(error){
      ui.count.textContent='Directory setup unavailable';
      ui.results.innerHTML='<div class="empty-card"><h3>Directory filters are temporarily unavailable</h3><p>'+esc(error.message)+'</p></div>';
    }
    ui.search.addEventListener('input',debounceSearch);
    ui.state.addEventListener('change',async()=>{ui.district.value='';await fillDistricts();loadResults(true);});
    ui.district.addEventListener('change',()=>loadResults(true));
    ui.facilityGroup.addEventListener('change',()=>{if(ui.facility.value&&facilityGroups[ui.facilityGroup.value]&&!facilityGroups[ui.facilityGroup.value].includes(ui.facility.value))ui.facility.value='';loadResults(true);});
    ui.facility.addEventListener('change',()=>{if(ui.facility.value&&facilityGroups[ui.facilityGroup.value]&&!facilityGroups[ui.facilityGroup.value].includes(ui.facility.value))ui.facilityGroup.value='all';loadResults(true);});
    ui.sort.addEventListener('change',()=>loadResults(true));
    ui.prev.addEventListener('click',()=>{if(offset>=PAGE_SIZE){offset-=PAGE_SIZE;loadResults(false);window.scrollTo({top:ui.results.getBoundingClientRect().top+window.scrollY-100,behavior:'smooth'});}});
    ui.next.addEventListener('click',()=>{if(offset+PAGE_SIZE<total){offset+=PAGE_SIZE;loadResults(false);window.scrollTo({top:ui.results.getBoundingClientRect().top+window.scrollY-100,behavior:'smooth'});}});
    ui.reset.addEventListener('click',()=>{ui.search.value='';ui.state.value='';ui.district.value='';ui.facilityGroup.value='hospitals';ui.facility.value='';ui.sort.value='name';resetDistricts();loadResults(true);ui.search.focus();});
    ui.lang.addEventListener('click',()=>{
      const title=document.querySelector('.hero h1');
      const lede=document.querySelector('.hero-lede');
      const hindi=title?.lang!=='hi';
      if(title){title.lang=hindi?'hi':'en';title.textContent=hindi?'अपने पास अस्पताल और स्वास्थ्य सुविधा खोजें।':'Find the right hospital or health facility, closer to home.';}
      if(lede){lede.lang=hindi?'hi':'en';lede.textContent=hindi?'राज्य, जिला और सुविधा के प्रकार के अनुसार अस्पताल और स्वास्थ्य सुविधाएँ खोजें।':'Search hospitals and health facilities across India directly on this website. Filter live source records by state, district and facility type.';}
      ui.lang.textContent=hindi?'English':'हिन्दी झलक';
      ui.lang.setAttribute('aria-label',hindi?'Show the English homepage introduction':'Preview the Hindi homepage headline and introduction');
    });
    document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();ui.search.focus();}});
  }
  init();
})();