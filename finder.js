'use strict';
function ticketMatches(records,word,field='',mode='') {
  const norm=x=>String(x||'').normalize('NFKC').toUpperCase().replace(/[\s\u200B\uFEFF-]+/g,'');
  const needle=norm(word), keys=field?[field]:['key','external','lc','ship','container'];
  const bins=[[],[],[]];
  if(!needle)return [];
  const start='|'+needle,whole=start+'|';
  for(const r of records){
    if(mode && r.mode!==mode)continue;
    if(r.token&&!needle.includes('|')&& !r.token.includes(needle))continue;
    if(!field && r.token && !needle.includes('|')){
      bins[r.token.includes(whole)?0:r.token.includes(start)?1:2].push(r);
      continue;
    }
    let rank=3;
    for(const k of keys){
      if(!r[k])continue;
      const value=norm(r[k]);
      if(value===needle){rank=0;break}
      if(value.startsWith(needle))rank=1;
      else if(value.includes(needle))rank=Math.min(rank,2);
    }
    if(rank<3)bins[rank].push(r);
  }
  return bins.flat();
}
if(typeof module!=='undefined')module.exports=ticketMatches;
if(typeof document!=='undefined') (()=>{
  const body=document.body, input=$('#term'), field=$('#field'), result=$('#results'), box=$('#tickets');
  let term='',scope='',matchesList=[],offset=0,previousScroll=0;
  const limit=15;
  function card(r,i){
    const g={r,status:E.state(r,Date.now())};
    const dataField=(k,v)=>'<span><small>'+k+'</small><strong>'+esc(v||'—')+'</strong></span>';
    const volume=E.zero();E.add(volume,r.cbm);
    return '<button class="ticket" data-ticket="'+i+'"><span class="manifest">'+
      '<span class="tHead"><span class="transport">'+icon(vehicle(r))+'</span><span class="key">'+
      '<small>ORDER KEY</small><strong>'+esc(r.key||'Tanpa nomor')+'</strong></span>'+badge(g)+'</span>'+
      '<span class="ticketStats">'+dataField('External Order',r.external)+dataField('Nomor LC',r.lc)+
      dataField(r.mode==='sea'?'Nama kapal':'Moda',r.mode==='sea'?r.ship:modeTitle[r.mode])+
      dataField('Tujuan',r.city||r.dest)+dataField('Tgl. permintaan',displayDate(r.req))+
      dataField('Volume',r.cbm?E.format(volume,3)+' m³':'—')+
      '</span><span class="containerLine">'+(r.mode==='sea'?icon('Container')+' '+esc(r.container||'No. Container belum tersedia'):'')+
      (r.mode==='sea'&&!r.recorded?'<span class="estimate">Simulasi</span>':'')+
      '</span></span><span class="stub">'+icon('ExternalLink')+'<span>DETAIL</span><i></i></span></button>';
  }
  function hint(){
    const waiting=!data.rows.length, note=$('#prompt');
    note.textContent=source==='demo'?'Data contoh · Coba ORD-260001 atau KM Sagara Jaya':source==='local'?'Data lokal · Hanya di perangkat ini':
      waiting?(siteSession?.status==='failed'?'Data belum tersedia. Gunakan Muat data atau tunggu pemeriksaan ulang.':
      siteSession?.status==='waiting'?'Menunggu data pertama dari Auto Sync.':'Memuat data pengiriman…'):'';
    if(waiting && term)$('#hits').textContent='Menunggu data';
  }
  function refresh(run=true){
    hint();
    result.hidden=!term;
    body.classList.toggle('showing',!!term && body.classList.contains('finding'));
    if(!term){matchesList=[];box.replaceChildren();return}
    if(run)matchesList=ticketMatches(data.rows,term,scope,$('#narrow').value);
    const n=matchesList.length;
    offset=Math.max(0,Math.min(offset,Math.floor((n-1)/limit)*limit));
    $('#hits').textContent=data.rows.length?num(n)+' hasil untuk “'+term+'”':'Menunggu data';
    let empty=scope==='external'&&!data.meta.hasExternal?'External Order belum ada di sumber data.':
      scope==='container'&&!data.meta.hasContainer?'Nomor kontainer belum ada di sumber data.':
      'Tidak ada hasil. Periksa nomor, pilih Semua, atau ubah filter moda.';
    box.innerHTML=n?matchesList.slice(offset,offset+limit).map((r,i)=>card(r,i+offset)).join(''):
      data.rows.length?'<div class="noHits">'+icon('Search')+'<p>'+empty+'</p></div>':'';
    $('#pager').innerHTML=n>limit?'<button data-step="-1" aria-label="Sebelumnya" '+(!offset?'disabled':'')+'>'+icon('ChevronLeft')+'</button>'+
      num(offset+1)+'–'+num(Math.min(n,offset+limit))+' dari '+num(n)+
      '<button data-step="1" aria-label="Berikutnya" '+(offset+limit>=n?'disabled':'')+'>'+icon('ChevronRight')+'</button>':'';
  }
  function home(reset=false){
    map.leaveFull();map.visible(false);closeDetail();body.classList.add('finding');
    if(reset){term='';scope='';field.value='';input.value='';$('#narrow').value='';previousScroll=0;setWidth()}
    refresh();window.scrollTo(0,term?previousScroll:0);
    input.focus({preventScroll:true});
  }
  function lookup(){
    term=input.value.trim(); scope=field.value;offset=0;previousScroll=0;
    refresh();window.scrollTo(0,0);
  }
  function setWidth(){
    field.style.width=({external:14,ship:12,lc:10,container:14}[field.value]||7.5)+'ch';
    input.placeholder=field.value?'Cari '+field.selectedOptions[0].text+'…':
      innerWidth<560?'Cari pengiriman…':'Cari order, LC, kapal, atau kontainer…';
  }
  setWidth();window.addEventListener('resize',setWidth);
  $('#lookup').onsubmit=e=>{e.preventDefault();lookup();input.blur()};
  field.onchange=()=>{setWidth();if(term)lookup();else input.focus()};
  input.oninput=()=>{if(!input.value && term)lookup()};
  $('#narrow').onchange=()=>{offset=0;refresh()};
  $('#pager').onclick=e=>{const b=e.target.closest('button');if(b){offset+=Number(b.dataset.step)*limit;refresh(false);window.scrollTo(0,0)}};
  $('#home').onclick=()=>home(true);
  $('#findAgain').onclick=()=>home();
  box.onclick=e=>{
    const b=e.target.closest('[data-ticket]');if(!b)return;
    const r=matchesList[Number(b.dataset.ticket)];if(!r)return;
    previousScroll=window.scrollY;body.classList.remove('finding','showing');
    view='map';f=defaults();previousMode='';apply(true);
    const g=groups.find(t=>t.rows.includes(r));
    if(g){g.selectedId=r.id;choose([g])}
    window.scrollTo(0,0);
    if(matchMedia('(max-width:900px)').matches)$('#mapPanel').scrollIntoView({block:'start'});
  };
  window.addEventListener('orderschanged',()=>refresh());
  window.addEventListener('feedstatus',hint);
  document.addEventListener('keydown',e=>{
    if(dialog.open || !body.classList.contains('finding'))return;
    if(e.key==='Escape')home(true);
    if(e.key==='/' && !/INPUT|SELECT/.test(e.target.tagName)){e.preventDefault();input.focus()}
  });
  refresh();
})();
