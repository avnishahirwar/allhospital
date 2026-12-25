(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const base = document.querySelector('meta[name="site-base"]')?.content || './';
  const ui = {
    search:$('searchInput'), state:$('stateFilter'), district:$('districtFilter'),
    ownership:$('ownershipFilter'), facility:$('facilityFilter'), speciality:$('specialityFilter'),
    verified:$('verifiedFilter'), sort:$('sortFilter'), reset:$('resetFilters'),
    results:$('hospitalResults'), count:$('resultsCount'), hero:$('heroHospitalCount'),
    summary:$('filterSummary'), lang:$('languageToggle'), districts:$('districtCount')
  };
  let hospitals = [];
  let admin = {states:[], districts:[]};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = value => String(value ?? '').trim().toLocaleLowerCase('en-IN');
  const slug = value => norm(value).normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  function addOption(select,value,label=value) {
    const o=document.createElement('option'); o.value=value; o.textContent=label; select.appendChild(o);
  }
  function fillStates() {
    for (const s of admin.states || []) addOption(ui.state,s.name);
  }
  function fillDistricts() {
    const state=ui.state.value;
    ui.district.replaceChildren();
    addOption(ui.district,'',state?'All districts':'Select a state first');
    const items=(admin.districts||[]).filter(d=>!state||d.stateName===state);
    items.sort((a,b)=>a.districtName.localeCompare(b.districtName));
    for (const d of items) addOption(ui.district,d.districtName);
    ui.district.disabled=!state || !items.length;
  }
  function fillSpecialities() {
    const values=new Set();
    hospitals.forEach(h=>(h.specialities||[]).forEach(s=>values.add(s)));
    ui.speciality.replaceChildren(); addOption(ui.speciality,'','All specialities');
    [...values].sort().forEach(s=>addOption(ui.speciality,s));
  }
  function filtered() {
    const q=norm(ui.search.value);
    return hospitals.filter(h=>{
      const searchable=[h.name,h.address,h.city,h.district,h.state,h.pinCode,h.facilityType,h.ownership,...(h.specialities||[]),...(h.services||[])].join(' ');
      return (!q||norm(searchable).includes(q))
        && (!ui.state.value||h.state===ui.state.value)
        && (!ui.district.value||h.district===ui.district.value)
        && (!ui.ownership.value||h.ownership===ui.ownership.value)
        && (!ui.facility.value||h.facilityType===ui.facility.value)
        && (!ui.speciality.value||(h.specialities||[]).includes(ui.speciality.value))
        && (!ui.verified.value||(ui.verified.value==='verified' ? h.verificationStatus==='verified' : h.verificationStatus!=='verified'))
        && h.status!=='hidden';
    }).sort((a,b)=>{
      if (a.featuredActive && !b.featuredActive) return -1;
      if (b.featuredActive && !a.featuredActive) return 1;
      return ui.sort.value==='state'
        ? (a.state||'').localeCompare(b.state||'') || (a.name||'').localeCompare(b.name||'')
        : (a.name||'').localeCompare(b.name||'');
    });
  }
  function card(h) {
    const verified=h.verificationStatus==='verified';
    const address=[h.address,h.city,h.district,h.state,h.pinCode].filter(Boolean).join(', ');
    const specs=(h.specialities||[]).slice(0,3).map(esc).join(' · ');
    const phone=h.phone ? '<a href="tel:'+esc(h.phone.replace(/[^+\d]/g,''))+'">Call hospital</a>' : '';
    const website=h.website && /^https?:\/\//i.test(h.website) ? '<a href="'+esc(h.website)+'" target="_blank" rel="noopener noreferrer">Official website</a>' : '';
    const url='hospital/'+slug(h.state)+'/'+slug(h.district)+'/'+slug(h.name)+'-'+slug(h.id||'')+'/';
    return '<article class="hospital-card"><div class="hospital-card-top"><div><div class="hospital-type">'+esc(h.facilityType||'Hospital')+'</div><h3><a href="'+url+'">'+esc(h.name)+'</a></h3></div><div class="badges">'+(h.featuredActive?'<span class="tag tag-featured">FEATURED</span>':'')+'<span class="tag '+(verified?'tag-verified':'tag-muted')+'">'+(verified?'✓ VERIFIED':'UNVERIFIED')+'</span></div></div><p class="hospital-address">'+esc(address||'Address not available in source record')+'</p><div class="hospital-meta">'+esc(h.ownership||'')+(specs?' · '+specs:'')+'</div>'+(phone||website?'<div class="hospital-links">'+phone+website+'</div>':'')+'<p class="listing-source">Source: '+esc(h.sourceName||'Not recorded')+' · '+esc(h.sourceUpdatedAt||'Update date not available')+'</p></article>';
  }
  function render() {
    const list=filtered();
    ui.count.textContent=list.length.toLocaleString('en-IN')+' hospital'+(list.length===1?'':'s')+' found';
    const active=[ui.search,ui.state,ui.district,ui.ownership,ui.facility,ui.speciality,ui.verified].filter(el=>el.value).length;
    ui.summary.textContent=active?active+' active filters':'';
    if(!list.length) {
      ui.results.innerHTML='<div class="empty-card"><div class="empty-icon">✚</div><h3>'+(hospitals.length?'No matching hospitals':'Hospital records are being prepared')+'</h3><p>This directory does not publish guessed hospital records. The 785-district LGD master is available; source-reviewed hospital records are being prepared.</p><a href="data-sources/">See data sources and update process →</a></div>';
      return;
    }
    ui.results.innerHTML=list.map(card).join('');
  }
  async function init() {
    $('year').textContent=new Date().getFullYear();
    try {
      const [hr,ar]=await Promise.all([fetch(base+'data/hospitals.json'),fetch(base+'data/india-admin.json')]);
      if(!hr.ok||!ar.ok) throw new Error('Directory data unavailable');
      const data=await hr.json(); admin=await ar.json();
      hospitals=Array.isArray(data.hospitals)?data.hospitals:[];
      fillStates(); fillDistricts(); fillSpecialities();
      if(ui.districts) ui.districts.textContent=(admin.districts||[]).length.toLocaleString('en-IN')+' LGD Districts';
      ui.hero.textContent=hospitals.length.toLocaleString('en-IN');
      render();
    } catch(err) {
      ui.hero.textContent='—'; ui.count.textContent='Directory data unavailable';
      ui.results.innerHTML='<div class="empty-card"><h3>Directory data is temporarily unavailable</h3><p>Please reload the page later. No hospital information has been fabricated.</p></div>';
    }
    [ui.search,ui.ownership,ui.facility,ui.speciality,ui.verified,ui.sort].forEach(el=>el.addEventListener('input',render));
    ui.state.addEventListener('change',()=>{fillDistricts();render();});
    ui.district.addEventListener('change',render);
    ui.reset.addEventListener('click',()=>{
      [ui.search,ui.state,ui.district,ui.ownership,ui.facility,ui.speciality,ui.verified].forEach(el=>el.value='');
      fillDistricts(); render(); ui.search.focus();
    });
    ui.lang.addEventListener('click',()=>{
      const hindi=document.documentElement.lang!=='hi';
      document.documentElement.lang=hindi?'hi':'en';
      ui.lang.textContent=hindi?'English':'हिन्दी';
      document.querySelector('h1').textContent=hindi?'अपने पास सही अस्पताल खोजें।':'Find the right hospital, closer to home.';
      document.querySelector('.hero-lede').textContent=hindi?'राज्य, जिला, सुविधा के प्रकार और विशेषज्ञता के अनुसार सरकारी एवं निजी अस्पताल खोजें।':'Search government and private hospitals by state, district, facility type and speciality.';
    });
    document.addEventListener('keydown',event=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();ui.search.focus();}
    });
  }
  init();
})();