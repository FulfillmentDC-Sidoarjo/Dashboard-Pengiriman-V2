'use strict';
// DASHBOARD_PENGIRIMAN_V4
for (const e of all('[data-i]')) e.outerHTML = icon(e.dataset.i);
for (const b of all('button[aria-label]')) b.title = b.getAttribute('aria-label');
const statuses = {
  move: 'Berjalan',
  wait: 'Menunggu',
  late: 'Terlambat',
  done: 'Tiba / terkirim',
  unknown: 'Belum jelas',
};
for (const [v, t] of Object.entries(statuses)) $('#status').add(new Option(t, v));
const dialog = $('#modal'),
  list = $('#list'),
  detail = $('#detail');
function theme(t) {
  document.documentElement.dataset.theme = t;
  const b = $('#theme');
  b.innerHTML = icon(t === 'light' ? 'Moon' : 'Sun');
  b.title = t === 'light' ? 'Mode gelap' : 'Mode terang';
  b.setAttribute('aria-label', b.title);
  try {
    localStorage.setItem('kes-theme', t);
  } catch {}
}
try {
  theme(localStorage.getItem('kes-theme') === 'dark' ? 'dark' : 'light');
} catch {
  theme('light');
}
$('#theme').onclick = () => theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
let toastClock, delay;
function toast(msg) {
  clearTimeout(toastClock);
  $('#toast').textContent = msg;
  $('#toast').hidden = false;
  toastClock = setTimeout(() => ($('#toast').hidden = true), 4500);
}
function hideTip() {
  $('#tooltip').hidden = true;
}
document.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || e.buttons || dialog.open) {
    hideTip();
    return;
  }
  const el = e.target.closest('[data-tip],[data-cluster],.pick'),
    box = $('#tooltip');
  if (!el) {
    hideTip();
    return;
  }
  const txt =
    el.dataset.tip ||
    el.getAttribute('aria-label') ||
    (el.classList.contains('pick') && groups[el.dataset.group] ? summary(groups[el.dataset.group]) : '');
  if (!txt) {
    hideTip();
    return;
  }
  if (box.textContent !== txt) box.textContent = txt;
  box.hidden = false;
  box.style.left = Math.max(6, Math.min(innerWidth - box.offsetWidth - 8, e.clientX + 14)) + 'px';
  box.style.top =
    Math.max(
      6,
      e.clientY + box.offsetHeight + 20 < innerHeight ? e.clientY + 16 : e.clientY - box.offsetHeight - 12,
    ) + 'px';
});
document.addEventListener('scroll', hideTip, true);
document.addEventListener('pointerdown', hideTip);
document.documentElement.addEventListener('pointerleave', hideTip);
function modal(head, body, tail = '') {
  hideTip();
  dialog.innerHTML =
    '<div class="modalTitle"><h2>' +
    esc(head) +
    '</h2><button class="icon" data-close aria-label="Tutup">' +
    icon('X') +
    '</button></div><div class="modalBody">' +
    body +
    '</div>' +
    tail;
  if (!dialog.open) dialog.showModal();
}
dialog.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) dialog.close();
});
function errorDialog(e) {
  modal(
    'Data belum dimuat',
    '<div class="warn">' +
      esc(e.message || String(e)) +
      '</div><p>Data yang sedang dibuka tetap dipertahankan.</p>',
    '<div class="btnRow"><button data-close class="primary">Tutup</button></div>',
  );
}
const dt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'UTC' });
const displayDate = (d) => (d ? dt.format(new Date(d.slice(0, 10) + 'T00:00Z')) : '—');
const localDate = (t) => new Date(t + 7 * 3600000).toISOString().slice(0, 10);
const today = () => localDate(Date.now());
function fmt(d, zone, h) {
  if (!d) return '—';
  if (zone == null) return displayDate(d) + ' · zona belum diketahui';
  const v = E.toTime(d, zone, h);
  if (!Number.isFinite(v)) return '—';
  const t = new Date(v + zone * 3600000).toISOString();
  return displayDate(t) + ' · ' + t.slice(11, 16) + ' ' + ['WIB', 'WITA', 'WIT'][zone - 7];
}
const defaults = () => ({
  q: '',
  status: '',
  area: '',
  by: '',
  date: 'req',
  from: '',
  to: '',
  mode: '',
  type: '',
  hasPoint: false,
});
let f = defaults(),
  data = { rows: [], meta: {} },
  rows = [],
  groups = [],
  view = 'map',
  showing = [],
  source = 'demo',
  sourceFile,
  sourceTime = 0,
  now = Date.now(),
  page = 0,
  sort = 'original',
  sel = null,
  total;
const plane = buildMap(
  choose,
  (a) => {
    f.area = a;
    apply(true);
  },
  (s) => {
    f.status = s === f.status ? '' : s;
    apply(true);
  },
);
const map=globeBridge(plane,choose);
function spark(v, i) {
  if (v.length < 2 || v.some((n) => !Number.isFinite(n))) return '';
  const low = Math.min(...v),
    high = Math.max(...v),
    x = 100 / (v.length - 1);
  const y = (n) => (high === low ? 21 : 35 - ((n - low) / (high - low)) * 29);
  let d = 'M0 ' + y(v[0]);
  for (let j = 1; j < v.length; j++) {
    let px = x * (j - 0.5);
    d += ' C' + px + ' ' + y(v[j - 1]) + ' ' + px + ' ' + y(v[j]) + ' ' + j * x + ' ' + y(v[j]);
  }
  return (
    '<svg class="spark" viewBox="0 0 100 46" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="g' +
    i +
    '" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="' +
    d +
    ' V46H0Z" fill="url(#g' +
    i +
    ')"/><path d="' +
    d +
    '" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>'
  );
}
function kpis() {
  const dates = Array.from(total.daily.keys()).sort().slice(-14),
    days = dates.map((k) => total.daily.get(k));
  const metrics = [
    ['Total order', 'Package', 'blue', num(rows.length), (d) => d.n, 'Setiap ID order dihitung sekali.'],
    [
      'Total kubikasi',
      'Box',
      'violet',
      rows.length ? E.format(total.total) : '0',
      (d) => Number(d.vol.n) / 10 ** d.vol.scale,
      'CBM valid dari ' +
        num(total.total.valid) +
        ' order. Total presisi sumber ' +
        E.format(total.total, 24) +
        ' m³.',
    ],
    [
      'Kapal aktif',
      'Ship',
      'teal',
      num(total.active),
      (d) => d.s.size,
      'Nama kapal unik dalam perjalanan, termasuk yang melewati ETA.',
    ],
    [
      'Armada darat',
      'Truck',
      'amber',
      num(total.vehicles),
      (d) => d.v.size,
      source === 'site' ? 'Jumlah kode armada anonim unik pada pengiriman darat.' : 'Jumlah nomor polisi unik pada pengiriman darat.',
    ],
  ];
  $('#kpis').innerHTML = metrics
    .map(([k, ic, c, v, value, hint], i) => {
      const note =
        hint +
        (dates.length > 1
          ? '\nGrafik per tanggal permintaan, ' + displayDate(dates[0]) + ' – ' + displayDate(dates.at(-1))
          : '');
      return (
        '<article role="button" tabindex="0" data-kpi="' +
        i +
        '" class="metric ' +
        (v.length > 10 ? 'long' : v.length > 6 ? 'wide' : '') +
        '" style="--accent:var(--' +
        c +
        ')" data-tip="' +
        esc(note) +
        '"><div class="card-head"><span class="emblem">' +
        icon(ic) +
        '</span>' +
        k +
        '</div><strong>' +
        v +
        (i === 1 ? '<small>m³</small>' : '') +
        '</strong>' +
        spark(days.map(value), i) +
        '</article>'
      );
    })
    .join('');
}
function metricInfo(i) {
  const meta = [
    ['Total order', 'ID order unik yang sesuai dengan filter.'],
    ['Total kubikasi', 'Jumlah CBM order valid sebelum pembulatan tampilan.'],
    ['Kapal aktif', 'Nama kapal unik yang masih berlayar atau terlambat.'],
    ['Armada darat', source === 'site' ? 'Kode armada anonim unik pada pengiriman darat.' : 'Nomor polisi unik pada pengiriman darat.'],
  ][i];
  const current = [
    num(rows.length),
    E.format(total.total, 2004) + ' m³',
    num(total.active),
    num(total.vehicles),
  ][i];
  const pairs = [['Hasil filter', current]];
  if (i === 1)
    pairs.push(
      ['CBM valid', num(total.total.valid)],
      ['Kosong / tidak valid', num(rows.length - total.total.valid)],
    );
  const series = Array.from(total.daily.keys())
    .sort()
    .slice(-14)
    .reverse()
    .map((k) => {
      const d = total.daily.get(k);
      return [displayDate(k), [num(d.n), E.format(d.vol, 8) + ' m³', num(d.s.size), num(d.v.size)][i]];
    });
  modal(
    meta[0],
    '<p>' +
      meta[1] +
      '</p>' +
      fields(pairs) +
      (series.length
        ? '<div><h3>Per tanggal permintaan</h3><p>Hingga 14 tanggal terakhir yang berisi order. Kapal dan armada yang sama bisa muncul di beberapa tanggal.</p>' +
          fields(series) +
          '</div>'
        : ''),
  );
}
$('#kpis').onclick = (e) => {
  const m = e.target.closest('[data-kpi]');
  if (m) metricInfo(+m.dataset.kpi);
};
$('#kpis').onkeydown = (e) => {
  if (e.target.matches('[data-kpi]') && ['Enter', ' '].includes(e.key)) {
    e.preventDefault();
    metricInfo(+e.target.dataset.kpi);
  }
};
function matches(r, q) {
  const date = r[f.date]?.slice(0, 10);
  if (
    (f.mode && r.mode !== f.mode) ||
    (f.area && r.area !== f.area) ||
    (f.type && r.tpe !== f.type) ||
    (f.hasPoint && !r.pt)
  )
    return false;
  if (f.by && ![r.ship, r.driver, r.fleet, r.carrier].some((v) => E.norm(v).includes(E.norm(f.by))))
    return false;
  if ((f.from && (!date || date < f.from)) || (f.to && (!date || date > f.to))) return false;
  if (f.status) {
    const s = E.state(r, now);
    if (s !== f.status && !(f.status === 'done' && s === 'sent')) return false;
  }
  return !q.length || q.every((k) => r.search.includes(k));
}
function activeFilters() {
  const extra = [f.area, f.by, f.type, f.hasPoint, f.mode].filter(Boolean).length;
  $('#nfilter').hidden = !extra;
  $('#nfilter').textContent = extra;
  $('#filters').classList.toggle('active', !!extra);
  $('#status').value = f.status;
  $('.status').classList.toggle('active', !!f.status);
  $('#dates').classList.toggle('active', !!(f.from || f.to));
  $('#dates span').textContent =
    f.from || f.to ? (f.date === 'req' ? 'Tanggal' : f.date.toUpperCase()) + ' aktif' : 'Semua tanggal';
  $('#dates').title =
    f.from || f.to
      ? (f.from ? displayDate(f.from) : 'Awal') + ' – ' + (f.to ? displayDate(f.to) : 'Akhir')
      : 'Filter tanggal';
  $('#reset').hidden = !(f.status || f.from || f.to || extra || f.q);
  if ($('#q').value !== f.q) $('#q').value = f.q;
  for (const b of all('[data-mode]')) {
    b.classList.toggle('on', b.dataset.mode === f.mode);
    b.setAttribute('aria-pressed', String(b.dataset.mode === f.mode));
  }
}
function apply(adapt = false, keep = false) {
  clearTimeout(delay);
  if(document.body.classList.contains('finding')){
    sel=null;groups=[];rows=[];showing=[];total=null;
    detail.hidden=true;$('#side').classList.remove('sheet');map.visible(false);
    return;
  }
  now = Date.now();
  hideTip();
  let pos = keep ? list.scrollTop : 0,
    key = keep ? sel?.key : null, picked=keep ? sel?.selectedId : null;
  const q = E.norm(f.q).split(' ').filter(Boolean);
  rows = data.rows.filter((r) => matches(r, q));
  total = E.group(rows, now);
  groups = total.groups;
  for (const g of groups) locate(g, now);
  sortGroups();
  sel = null;
  detail.hidden = true;
  list.hidden = false;
  $('.sideTop').hidden = false;
  $('#side').classList.remove('sheet');
  if (!keep) page = 0;
  activeFilters();
  kpis();
  $('#workspace').classList.toggle('tabular', view !== 'map');
  $('#mapPanel').hidden = view !== 'map';
  $('#records').hidden = view === 'map';
  $('#side').hidden = view !== 'map';
  for (const b of all('[data-tab]')) {
    b.classList.toggle('on', b.dataset.tab === view);
    b.setAttribute('aria-current', b.dataset.tab === view ? 'page' : 'false');
  }
  map.visible(view==='map' && !document.body.classList.contains('finding'));
  if (view === 'map') {
    map.resize();
    map.set(groups, f.area, f.status, adapt);
    renderList();
    list.scrollTop = pos;
    if (key) {
      let g = groups.find((g) => g.key === key);
      if(g){g.selectedId=picked;choose([g],keep)}
    }
  } else renderTable();
}
function sortGroups() {
  showing = groups.slice();
  if (sort === 'count') showing.sort((a, b) => b.rows.length - a.rows.length);
  if (sort === 'late')
    showing.sort(
      (a, b) =>
        ['late', 'move', 'wait', 'done', 'sent', 'unknown'].indexOf(a.status) -
        ['late', 'move', 'wait', 'done', 'sent', 'unknown'].indexOf(b.status),
    );
  if (sort === 'name') showing.sort((a, b) => titleOf(a.r).localeCompare(titleOf(b.r), 'id'));
  if (sort === 'eta') showing.sort((a, b) => (a.r.end || Infinity) - (b.r.end || Infinity));
}
function badge(g) {
  const c = { move: 'blue', done: 'teal', sent: 'teal', late: 'red', unknown: 'sub', wait: 'amber' }[
    g.status
  ];
  return '<span class="badge" style="--accent:var(--' + c + ')"><b class="dot"></b>' + label(g) + '</span>';
}
function route(r) {
  return (
    '<span class="to">' +
    (r.origin ? '<span class="truncate">' + esc(r.origin) + '</span>' + icon('MoveRight') : icon('MapPin')) +
    '<span class="truncate">' +
    esc(r.dest || 'Tujuan belum diisi') +
    '</span></span>'
  );
}
function journey(g) {
  const r = g.r;
  return (
    '<button class="journey" data-g="' +
    g.index +
    '"><span class="emblem" style="--accent:var(--' +
    (r.mode === 'sea' ? 'blue' : r.mode === 'road' ? 'teal' : 'sub') +
    ')">' +
    icon(vehicle(r)) +
    '</span><span class="info"><span class="row"><span class="truncate" title="' +
    esc(titleOf(r)) +
    '">' +
    esc(titleOf(r)) +
    '</span>' +
    badge(g) +
    '</span>' +
    route(r) +
    '<span class="metas"><span class="num">' +
    icon('Package') +
    num(g.rows.length) +
    ' order</span><small></small><span class="num truncate" title="' +
    E.format(g.vol, 24) +
    ' m³">' +
    icon('Box') +
    E.format(g.vol) +
    ' m³</span></span></span></button>'
  );
}
const empty = () =>
  '<div class="empty">' +
  icon('Search') +
  '<b>' +
  (data.rows.length ? 'Tidak ada hasil' : 'Belum ada order') +
  '</b><p>' +
  (data.rows.length ? 'Coba kata kunci atau rentang lain.' : 'Pilih berkas ekspor gabungan.') +
  '</p><button class="secondary" data-empty>' +
  (data.rows.length ? 'Hapus filter' : 'Muat data') +
  '</button></div>';
function renderList() {
  $('#count').textContent = num(showing.length);
  $('#count').dataset.tip =
    'Kelompok pengiriman yang sesuai filter, termasuk yang belum memiliki titik peta.';
  list.scrollTop = 0;
  list.innerHTML = showing.length ? '' : empty();
  appendJobs();
}
function appendJobs() {
  const first = list.querySelectorAll('.journey').length;
  list.querySelector('[data-more]')?.remove();
  list.insertAdjacentHTML(
    'beforeend',
    showing
      .slice(first, first + 40)
      .map(journey)
      .join('') +
      (showing.length > first + 40
        ? '<button class="more" data-more>Lebih banyak ' + icon('ChevronDown') + '</button>'
        : ''),
  );
}
list.onmouseover = (e) => {
  let b = e.target.closest('[data-g]');
  if (b) map.highlight(groups[+b.dataset.g]);
};
list.onmouseleave = () => map.highlight(null);
function fields(pairs) {
  return (
    '<dl>' +
    pairs.map(([k, v]) => '<div><dt>' + esc(k) + '</dt><dd>' + esc(v || '—') + '</dd></div>').join('') +
    '</dl>'
  );
}
function orderInfo(r) {
  const p = [
    ['ID', r.id],
    ['Order key', r.key], ['External Order',r.external], ['No. Container', r.container],
    ['No. LC', r.lc],
    ['Kota', r.city],
    ['Tanggal permintaan', displayDate(r.req)],
    ['Status order', r.st],
    ['Fulfillment', r.ful],
    ['Kubikasi', r.cbm ? E.format(r.cbm, 24) + ' m³' : 'Kosong / tidak valid'],
    ['Moda', modeTitle[r.mode]],
    ['Driver', source === 'site' ? 'Tidak dipublikasikan' : r.driver],
    [source === 'site' ? 'Kode armada anonim' : 'Armada', r.fleet],
    ['Jenis', r.tpe],
    ['Pembawa', r.carrier],
  ];
  if (r.mode === 'sea')
    p.push(
      ['Kapal', r.ship],
      ['Pelabuhan asal', r.origin],
      ['Tujuan', r.dest],
      ['Status kapal', r.ss],
      ['ATD', fmt(r.atd, r.tz1, 0)],
      ['ETA', fmt(r.eta, r.tz2, 12)],
      ['ATA', fmt(r.ata, r.tz2, 0)],
    );
  modal(
    'Order ' + (r.key || r.id),
    fields(p),
    '<div class="btnRow"><button class="primary" id="goMap">' +
      icon('MapPin') +
      'Lihat pengiriman</button></div>',
  );
  $('#goMap').onclick = () => {
    dialog.close();
    const group = groups.find((g) => g.rows.includes(r));
    if(group)group.selectedId=r.id;openGroup(group);
  };
}
function closeDetail() {
  sel = null;
  map.focus(null);
  detail.hidden = true;
  list.hidden = false;
  $('.sideTop').hidden = false;
  $('#side').classList.remove('sheet');
}
function openGroup(g) {
  if (!g) return;
  const k = g.key,id=g.selectedId;
  if (view !== 'map') {
    view = 'map';
    apply();
    g = groups.find((item) => item.key === k);if(g)g.selectedId=id;
  }
  if (g) choose([g]);
}
function choose(items, stayFull = false) {
  if (!items?.[0]) return;
  if (!stayFull) map.leaveFull();
  hideTip();
  sel = items.length === 1 ? items[0] : null;
  map.focus(sel);
  $('#side').classList.add('sheet');
  detail.hidden = false;
  list.hidden = true;
  $('.sideTop').hidden = true;
  detail.scrollTop = 0;
  detail.innerHTML =
    '<div class="dHead"><button id="back">' +
    icon('ArrowLeft') +
    'Pengiriman</button><button class="icon" id="closeDetail" aria-label="Tutup detail">' +
    icon('X') +
    '</button></div>';
  $('#back').onclick = $('#closeDetail').onclick = closeDetail;
  if (!sel) {
    detail.insertAdjacentHTML(
      'beforeend',
      '<h2 class="clusterHead">' + num(items.length) + ' pengiriman berdekatan</h2><div id="near"></div>',
    );
    let n = 0;
    const more = () => {
      $('#near').insertAdjacentHTML(
        'beforeend',
        items
          .slice(n, (n += 35))
          .map(journey)
          .join(''),
      );
      if (n < items.length) {
        $('#near').insertAdjacentHTML(
          'beforeend',
          '<button class="more" id="nearMore">Lebih banyak</button>',
        );
        $('#nearMore').onclick = () => {
          $('#nearMore').remove();
          more();
        };
      }
    };
    more();
    return;
  }
  const {rows: subset, vol, method, progress, route: line } = sel;
  const selectedRow=sel.selectedId && subset.find(x=>x.id===sel.selectedId);
  const r=selectedRow||sel.r;
  let p = [
    ['Moda', modeTitle[r.mode]],
    ['Pembawa', r.carrier],
    ['Driver', source === 'site' ? 'Tidak dipublikasikan' : r.driver],
    [source === 'site' ? 'Kode armada anonim' : 'Armada', r.fleet],
    ['Jenis armada', Array.from(new Set(subset.map((t) => t.tpe).filter(Boolean))).join(', ')],
  ];
  if (r.mode === 'sea')
    p = [
      ['Nomor LC', [...new Set(subset.map(x=>x.lc).filter(Boolean))].join(', ')],
      ['Nama Kapal', r.ship || 'Belum tersedia'],
      ['No. Container', [...new Set(subset.map(x=>x.container).filter(Boolean))].join(', ') || 'Belum tersedia'],
      ['Status', r.ss || label(sel)],
      ...(r.recorded ? [['Koordinat', r.pt[1]+', '+r.pt[0]]] : []),
      ['Posisi sumber', r.position],
      ['POO', displayDate(r.poo)],
      ['ETD', displayDate(r.etd)],
      ['ATD', fmt(r.atd, r.tz1, 0)],
      ['ETA', fmt(r.eta, r.tz2, 12)],
      ['ATA pertama', fmt(r.firstAta, r.tz2, 0)],
      ['Dooring', displayDate(r.door)],
      ...p,
    ];
  if (r.recorded) p.push(['Waktu koordinat', r.positionTime]);
  const message = line
    ? 'Estimasi jadwal, bukan GPS. ' +
      (sel.status === 'late' ? 'Ditahan di 95% sampai ada ATA.' : 'Rute ilustratif.')
    : r.mode === 'sea' && !r.eta && r.atd
      ? 'ETA belum tersedia.'
      : r.mode === 'sea' && r.atd && r.eta && r.end <= r.start
        ? 'Jadwal tidak konsisten.'
        : '';
  detail.insertAdjacentHTML(
    'beforeend',
    '<div class="dInner"><div class="row"><h2>' +
      esc(titleOf(r)) +
      '</h2>' +
      badge(sel) +
      '</div>' +
      route(r) +
      '<div class="dStats"><span>' +
      icon('Package') +
      num(subset.length) +
      ' order</span><span>' +
      icon('Box') +
      E.format(vol) +
      ' m³</span></div><div class="method">' +
      icon('MapPin') +
      esc(method) +
      (line ? ' · ' + Math.floor(progress * 100) + '%' : '') +
      '</div>' +
      (line ? '<progress max="1" value="' + progress + '"></progress>' : '') +
      (message ? '<p class="muted">' + message + '</p>' : '') +
      (selectedRow?'<div class="pickedOrder">'+fields([['Order key',r.key],['External Order',r.external],['LC dipilih',r.lc],['Kontainer dipilih',r.container]])+'</div>':'')+
      fields(p) +
      '<h3>Order terkait</h3><div id="related"></div></div>',
  );
  let n = 0;
  function more() {
    const b = $('#related');
    b.insertAdjacentHTML(
      'beforeend',
      subset
        .slice(n, n + 30)
        .map(
          (v, j) =>
            '<button class="orderrow" data-r="' +
            (n + j) +
            '"><span class="truncate">' +
            esc(v.key || v.id) +
            '</span><span>' +
            E.format(v.cbm) +
            ' m³</span>' +
            icon('ChevronRight') +
            '</button>',
        )
        .join(''),
    );
    n += 30;
    if (n < subset.length) {
      b.insertAdjacentHTML('beforeend', '<button class="more" id="relMore">Lebih banyak</button>');
      $('#relMore').onclick = () => {
        $('#relMore').remove();
        more();
      };
    }
  }
  more();
}
function renderTable() {
  const sail = view === 'sail',
    dataRows = sail ? showing.filter((g) => g.r.mode === 'sea') : rows,
    n = dataRows.length,
    pages = Math.max(1, Math.ceil(n / 50)),
    box = $('#records');
  page = Math.max(0, Math.min(pages - 1, page));
  const headers = sail
    ? ['Kapal', 'Rute', 'ATD lokal', 'ETA lokal', 'Status', 'Order', 'Kubikasi', 'Progres']
    : ['Order key', 'Tanggal', 'Kota', 'No. LC', 'Pembawa', 'Moda', 'Status', 'Kubikasi'];
  const cells = dataRows
    .slice(page * 50, page * 50 + 50)
    .map((v, j) => {
      const r = sail ? v.r : v;
      const t = sail
        ? [
            esc(titleOf(r)),
            route(r),
            fmt(r.atd, r.tz1, 0),
            fmt(r.eta, r.tz2, 12),
            badge(v),
            num(v.rows.length),
            E.format(v.vol) + ' m³',
            v.progress == null ? '—' : Math.floor(v.progress * 100) + '%',
          ]
        : [
            esc(r.key || r.id),
            displayDate(r.req),
            esc(r.city || '—'),
            esc(r.lc || '—'),
            esc(r.by || '—'),
            modeTitle[r.mode],
            badge({ status: E.state(r, now), r }),
            E.format(r.cbm) + ' m³',
          ];
      return (
        '<tr ' +
        (sail ? 'data-g="' + v.index + '"' : 'data-row="' + (page * 50 + j) + '"') +
        '>' +
        t.map((x, i) => '<td>' + (i === 0 ? '<button>' + x + '</button>' : x) + '</td>').join('') +
        '</tr>'
      );
    })
    .join('');
  box.innerHTML =
    '<div class="tabletop"><h2>' +
    (sail ? 'Pelayaran' : 'Daftar order') +
    '</h2><span class="count">' +
    num(n) +
    '</span><span class="spacer"></span>' +
    (sail ? '<button id="sortSail">' + icon('ArrowUpDown') + 'Urutkan</button>' : '') +
    '</div>' +
    (n
      ? '<div class="scroller"><table><thead><tr>' +
        headers.map((k) => '<th>' + k + '</th>').join('') +
        '</tr></thead><tbody>' +
        cells +
        '</tbody></table></div><div class="pages"><span>' +
        num(page * 50 + 1) +
        '–' +
        num(Math.min(n, page * 50 + 50)) +
        ' dari ' +
        num(n) +
        '</span><button id="prev" class="icon" aria-label="Sebelumnya" ' +
        (!page ? 'disabled' : '') +
        '>' +
        icon('ChevronLeft') +
        '</button><button class="icon" aria-label="Berikutnya" id="next" ' +
        (page === pages - 1 ? 'disabled' : '') +
        '>' +
        icon('ChevronRight') +
        '</button></div>'
      : empty());
  if (n) {
    $('#prev').onclick = () => {
      page--;
      renderTable();
    };
    $('#next').onclick = () => {
      page++;
      renderTable();
    };
  }
  if (sail) $('#sortSail').onclick = sortDialog;
}
$('#workspace').addEventListener('click', (e) => {
  const b = e.target.closest('[data-g],[data-row],[data-r],[data-more],[data-empty]');
  if (!b) return;
  if (b.hasAttribute('data-empty')) {
    if (data.rows.length) reset();
    else loadDialog();
  }
  if (b.hasAttribute('data-more')) appendJobs();
  if (b.dataset.g) openGroup(groups[+b.dataset.g]);
  if (b.dataset.row) orderInfo(rows[+b.dataset.row]);
  if (b.dataset.r && sel) orderInfo(sel.rows[+b.dataset.r]);
});
let previousMode = '';
function reset() {
  previousMode = '';
  f = defaults();
  if (view === 'sail') f.mode = 'sea';
  apply(source === 'demo' ? 'demo' : true);
}
$('#reset').onclick = reset;
$('#q').oninput = (e) => {
  f.q = e.target.value;
  clearTimeout(delay);
  delay = setTimeout(() => apply(true), 180);
};
$('#status').onchange = (e) => {
  f.status = e.target.value;
  apply(true);
};
for (const b of all('[data-tab]'))
  b.onclick = () => {
    const coming=document.body.classList.contains('finding');
    document.body.classList.remove('finding','showing');
    if (!coming && view === b.dataset.tab) return;
    if (view === 'sail') f.mode = previousMode;
    view = b.dataset.tab;
    if (view === 'sail') {
      previousMode = f.mode;
      f.mode = 'sea';
    }
    apply(true);
  };
for (const b of all('[data-mode]'))
  b.onclick = () => {
    f.mode = b.dataset.mode;
    apply(true);
  };
document.addEventListener('keydown', (e) => {
  if (dialog.open || document.body.classList.contains('finding')) return;
  if (e.key === 'Escape') {
    map.leaveFull();
    if (!detail.hidden) closeDetail();
    return;
  }
  if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) {
    e.preventDefault();
    $('#q').focus();
  }
});
function selectBox(id, caption, options, v) {
  return (
    '<label>' +
    caption +
    '<select id="' +
    id +
    '">' +
    options
      .map(
        ([k, t]) =>
          '<option value="' + esc(k) + '" ' + (k === v ? 'selected' : '') + '>' + esc(t) + '</option>',
      )
      .join('') +
    '</select></label>'
  );
}
const actions =
  '<div class="btnRow"><button class="secondary" id="clearFields">Atur ulang</button><button class="primary" id="submit">Terapkan</button></div>';
function sortDialog() {
  modal(
    'Urutkan pengiriman',
    selectBox(
      'sortKey',
      'Urutan',
      [
        ['original', 'Urutan sumber'],
        ['late', 'Terlambat dahulu'],
        ['eta', 'ETA paling awal'],
        ['count', 'Order terbanyak'],
        ['name', 'Nama A–Z'],
      ],
      sort,
    ),
    actions,
  );
  $('#clearFields').onclick = () => ($('#sortKey').value = 'original');
  $('#submit').onclick = () => {
    sort = $('#sortKey').value;
    dialog.close();
    sortGroups();
    page = 0;
    if (view === 'map') renderList();
    else renderTable();
  };
}
$('#sort').onclick = sortDialog;
$('#dates').onclick = () => {
  modal(
    'Filter tanggal',
    selectBox(
      'basis',
      'Gunakan tanggal',
      [
        ['req', 'Permintaan pengiriman'],
        ['atd', 'ATD · Keberangkatan'],
        ['eta', 'ETA · Perkiraan tiba'],
        ['ata', 'ATA · Kedatangan'],
      ],
      f.date,
    ) +
      '<div class="twocol"><label>Mulai<input id="from" type="date" value="' +
      f.from +
      '"></label><label>Sampai<input id="to" type="date" value="' +
      f.to +
      '"></label></div><div class="quick"><button data-days="1">Hari ini</button><button data-days="7">7 hari</button><button data-days="30">30 hari</button></div><p>Tanggal awal dan akhir ikut dihitung. Rentang aktif mengecualikan tanggal kosong.</p>',
    actions,
  );
  for (const b of all('[data-days]'))
    b.onclick = () => {
      $('#from').value = localDate(Date.now() - (+b.dataset.days - 1) * 86400000);
      $('#to').value = today();
    };
  $('#clearFields').onclick = () => {
    $('#from').value = $('#to').value = '';
    $('#basis').value = 'req';
  };
  $('#submit').onclick = () => {
    const a = $('#from').value,
      b = $('#to').value;
    if (a && b && a > b) {
      $('#to').setCustomValidity('Tanggal akhir mendahului tanggal awal.');
      $('#to').reportValidity();
      $('#to').setCustomValidity('');
      return;
    }
    Object.assign(f, { from: a, to: b, date: $('#basis').value });
    dialog.close();
    apply(true);
  };
};
$('#filters').onclick = () => {
  const opts = (k) => [
    ['', 'Semua'],
    ...Array.from(new Set(data.rows.map((r) => r[k]).filter(Boolean)))
      .sort()
      .map((t) => [t, t]),
  ];
  modal(
    'Filter pengiriman',
    (view === 'sail'
      ? ''
      : selectBox('mode', 'Moda', [['', 'Semua'], ...Object.entries(modeTitle)], f.mode)) +
      selectBox('area', 'Wilayah tujuan', opts('area'), f.area) +
      selectBox('vtype', 'Jenis armada', opts('tpe'), f.type) +
      '<label>Pembawa<input type="search" id="driver" placeholder="Kapal, kode armada, atau vendor" value="' +
      esc(f.by) +
      '"></label><label class="check"><input type="checkbox" id="points" ' +
      (f.hasPoint ? 'checked' : '') +
      '>Hanya tujuan dengan koordinat</label>',
    actions,
  );
  $('#clearFields').onclick = () => {
    for (const s of all('dialog select')) s.value = '';
    $('#driver').value = '';
    $('#points').checked = false;
  };
  const submit = () => {
    Object.assign(f, {
      mode: $('#mode')?.value || (view === 'sail' ? 'sea' : ''),
      by: $('#driver').value.trim(),
      area: $('#area').value,
      type: $('#vtype').value,
      hasPoint: $('#points').checked,
    });
    dialog.close();
    apply(true);
  };
  $('#submit').onclick = submit;
  $('#driver').onkeydown = (e) => {
    if (e.key === 'Enter') submit();
  };
};
$('#credit').onclick = () =>
  modal(
    'Tentang peta',
    '<p>Garis putus-putus menunjukkan rute ilustratif. Kapal bergerak berdasarkan waktu ATD dan ETA, paling jauh 95% sebelum tiba. Peta ini tidak menyediakan GPS atau panduan navigasi.</p><p>Titik darat menggunakan kota tujuan atau koordinat sumber. Lingkaran angka menggabungkan pengiriman berdekatan. Warna biru keabu-abuan menandakan status campuran.</p><p>Wilayah menggunakan batas referensi Natural Earth. Beberapa provinsi hasil pemekaran masih tergabung.</p><a href="SOURCES.txt" target="_blank" rel="noopener">Sumber data dan lisensi</a>',
  );
$('#source').onclick = () => {
  const m = data.meta;
  modal(
    'Informasi data',
    fields([
      ['Sumber', source === 'demo' ? 'Contoh fiktif' : sourceFile?.name || 'Snapshot publik Open Access'],
      ['Dimuat', siteTime(sourceTime)],
      ...(source === 'site' && siteSession ? [
        ['Auto Refresh', siteSession.paused ? 'Dijeda' : $('#feed').textContent + ' · 60 detik'],
        ['Pemeriksaan terakhir', siteTime(siteSession.lastCheck)],
      ] : []),
      ['Order', num(data.rows.length)],
      ['Dengan External Order', num(data.rows.filter(r=>r.external).length)],
      ['Dengan nomor kontainer', num(data.rows.filter(r=>r.container).length)],
      ['Order laut dengan koordinat', num(data.rows.filter(r=>r.mode==='sea'&&r.recorded).length)],
      ['CBM kosong / tidak valid', num(m.missing || 0)],
      ['Nilai tanggal tidak valid', num(m.invalidDate || 0)],
      ['Koordinat tidak valid', num(m.badCoords || 0)],
      ['Tujuan tanpa titik', num(m.unmapped || 0)],
      ['Order tanpa moda', num(data.rows.filter((r) => r.mode === 'other').length)],
    ]) +
      '<p>Order yang belum cocok dengan LC tetap dihitung. CBM kosong atau tidak valid dikecualikan dari total kubikasi.</p>' +
      (m.legacy
        ? '<p class="warn">CSV lama belum menyertakan moda dan jadwal. Gunakan ekspor gabungan untuk pelayaran.</p>'
        : '') +
      '<p>Waktu muat adalah waktu snapshot terakhir berhasil dimuat. Auto Refresh mengikuti publikasi GitHub Pages; bukan koneksi langsung PostgreSQL.</p>' + (source === 'site' ? '<p>Data terbuka untuk publik. Nama driver dan nomor polisi asli tidak dipublikasikan.</p>' : ''),
    source === 'site' && siteSession
      ? '<div class="btnRow"><button id="toggleAuto" class="primary">' +
        (siteSession.paused ? 'Lanjutkan Auto Refresh' : 'Jeda Auto Refresh') + '</button></div>'
      : '',
  );
  if ($('#toggleAuto')) $('#toggleAuto').onclick = toggleAuto;
};
function loadDialog() {
  modal(
    'Muat data',
    '<p>Pilih ekspor CSV atau TSV lokal. File hanya diproses di browser dan tidak diunggah.</p><label class="file">' +
      icon('FileUp') +
      '<strong>Pilih berkas</strong><span>CSV atau TSV · maks. 128 MiB</span><input id="upload" type="file" accept=".csv,.tsv"></label><p>Kolom wajib CSV</p><code>ID, ORDER_KEY, CITY, CBM, REQ_DATE</code><p>Gunakan data contoh untuk mencoba semua interaksi tanpa membuka file operasional.</p>',
    '<div class="btnRow"><button id="demo" class="secondary">Data contoh</button><button id="shared" class="primary">' +
      icon('RefreshCw') +
      'Snapshot situs</button></div>',
  );
  $('#upload').onchange = (e) => {
    const file = e.target.files[0];
    if (file) {
      dialog.close();
      importFile(file);
    }
  };
  $('#demo').onclick = () => {
    dialog.close();
    demo();
  };
  $('#shared').onclick = () => {
    dialog.close();
    fetchSite(false, true);
  };
}
$('#load').onclick = loadDialog;
const PUBLIC_VERSION = 'KESAKTIAN_OPEN_ACCESS_V34';
const publicColumnsText = 'ID,ORDER_KEY,CITY,STATUS,FULFILLMENT,CBM,CBM_QUALITY,REQ_DATE,UPDATED_AT,LC,MODE,DRIVER,ARMADA,TYPE,CARRIER,ORIGIN,DESTINATION,SHIP,STATUS_SHIPMENT,POSITION,POO,ETD,ATD,ETA,ATA,DOORING';
// Same allowlisted, minimized schema as the publishing worker. Validate before displaying.
function publicMatrix(text, engine) {
  const matrix = engine.csv(text);
  const expected = 'ID,ORDER_KEY,CITY,STATUS,FULFILLMENT,CBM,CBM_QUALITY,REQ_DATE,UPDATED_AT,LC,MODE,DRIVER,ARMADA,TYPE,CARRIER,ORIGIN,DESTINATION,SHIP,STATUS_SHIPMENT,POSITION,POO,ETD,ATD,ETA,ATA,DOORING'.split(',');
  if(matrix[0]?.length===expected.length+4) expected.push('EXTERNAL_ORDER','CONTAINER_NO','SHIP_LAT','SHIP_LON');
  if (!matrix.length || matrix[0].length !== expected.length ||
      matrix[0].some((x,i) => x !== expected[i])) throw Error('Format Open Access tidak valid.');
  if (matrix.length < 2) throw Error('Snapshot publik kosong.');
  for (let i = 1; i < matrix.length; i++) {
    const r = matrix[i];
    if (r.length !== expected.length || !/^ORD-[0-9a-f]{32}$/.test(r[0]) ||
        r[8] || r[11] || (r[12] && !/^TRK-[0-9a-f]{24}$/.test(r[12])))
      throw Error('Snapshot tidak sesuai kebijakan kolom publik.');
  }
  return matrix;
}

const cap = 128 * 1024 * 1024;
const siteCap = 50 * 1024 * 1024;
const refreshInterval = 60000;
const decoder = new TextDecoder('utf-8', { fatal: true });
let worker, stop;
let siteSession = null, refreshTimer = null;
function busy(msg = '') {
  $('#busytext').textContent = msg;
  $('#busy').hidden = !msg;
  $('#cancel').hidden = !worker;
}
function parseAsync(txt, { background = false, signal, publicMode = false } = {}) {
  if (signal?.aborted) return Promise.reject(Error('Pemeriksaan dibatalkan.'));
  if (typeof Worker === 'undefined') return Promise.resolve().then(() => E.parse(publicMode ? publicMatrix(txt,E) : txt, ATLAS.cities));
  return new Promise((resolve, reject) => {
    const src =
      'const engine=(' +
      DataEngine.toString() +
      ')();const validate=(' + publicMatrix.toString() + ');onmessage=e=>{try{postMessage(engine.parse(e.data[2]?validate(e.data[0],engine):e.data[0],e.data[1]))}catch(err){postMessage({error:err.message})}}';
    const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
    let parser, timeout, settled = false;
    const end = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
      parser?.terminate();
      URL.revokeObjectURL(url);
      if (worker === parser) {
        worker = null;
        stop = null;
      }
      if (err) reject(err);
      else resolve(value);
    };
    const abort = () => end(Error('Pemeriksaan dibatalkan.'));
    try { parser = new Worker(url); }
    catch {
      URL.revokeObjectURL(url);
      try { resolve(E.parse(publicMode ? publicMatrix(txt,E) : txt, ATLAS.cities)); } catch (err) { reject(err); }
      return;
    }
    if (!background) {
      worker = parser;
      stop = abort;
      busy('Memeriksa data…');
    }
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    timeout = setTimeout(() => end(Error('Pemrosesan data terlalu lama.')), 120000);
    parser.onmessage = (e) => e.data.error ? end(Error(e.data.error)) : end(null, e.data);
    parser.onerror = () => end(Error('Berkas tidak dapat diproses. Periksa isi dan ukuran berkas.'));
    try { parser.postMessage([txt, ATLAS.cities, publicMode]); }
    catch (err) { end(err); }
  });
}
$('#cancel').onclick = () => stop?.();
function siteTime(t) {
  return t ? new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB' : '—';
}
function setSiteStatus(session, status) {
  if (siteSession !== session || source !== 'site') return;
  session.status = status;
  window.dispatchEvent(new Event('feedstatus'));
  const labels = {
    active: ['Auto aktif', 'Pemeriksaan otomatis setiap 60 detik', 'var(--teal)'],
    checking: ['Auto mengecek', 'Memeriksa snapshot terbaru', '#eba12b'],
    deferred: ['Auto menunggu', 'Menunggu tab atau interaksi siap', '#eba12b'],
    paused: ['Auto dijeda', 'Pemeriksaan otomatis dijeda', '#eba12b'],
    failed: ['Auto tertunda', 'Pemeriksaan gagal; data terakhir dipertahankan', '#d97706'],
    waiting: ['Menunggu data', 'Menunggu publikasi Open Access pertama', '#eba12b'],
  };
  const [label, message, color] = labels[status] || labels.active;
  $('#feed').textContent = label;
  $('#source').style.setProperty('--accent', color);
  $('#source').title = message + ' | Cek terakhir: ' + siteTime(session.lastCheck);
  $('#source').setAttribute('aria-label', $('#source').title);
}
function forgetSite() {
  clearTimeout(refreshTimer);
  refreshTimer = null;
  const old = siteSession;
  siteSession = null;
  if (old) {
    old.controller?.abort();
  }
}
function scheduleRefresh(session, duration = refreshInterval) {
  clearTimeout(refreshTimer);
  refreshTimer = null;
  if (siteSession !== session || session.paused) return;
  refreshTimer = setTimeout(() => refreshShared(false), duration);
}
function sessionReady(session) {
  return !!session && siteSession === session && source === 'site';
}
function updateAllowed() {
  // A modal may contain user edits or an order detail. An open cluster has
  // no stable selection key, so avoid replacing it underneath the user.
  return !document.hidden && !dialog.open && $('#busy').hidden &&
    (detail.hidden || !!sel) && !$('#workspace').matches(':active');
}
async function contentHash(ab) {
  const digest = await crypto.subtle.digest('SHA-256', ab);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function commit(result, kind, file, shared = null) {
  forgetSite();
  clearTimeout(toastClock);$('#toast').hidden=true;
  detail.replaceChildren();
  $('#records').replaceChildren();
  dialog.replaceChildren();
  data = result;
  source = kind;
  sourceFile = file;
  sourceTime = kind === 'site' && !result.rows.length ? 0 : Date.now();
  view = 'map';
  sort = 'original';
  $('#refresh').setAttribute('aria-label', kind === 'local' ? 'Pilih ekspor terbaru' : 'Muat ulang data');
  $('#refresh').title = $('#refresh').getAttribute('aria-label');
  $('#feed').textContent = kind === 'demo' ? 'Data demo' : kind === 'site' ? 'Open Access' : 'Data lokal';
  $('#source').style.setProperty('--accent', kind === 'demo' ? '#eba12b' : 'var(--teal)');
  $('#source').title = 'Informasi dan kualitas data';
  $('#source').setAttribute('aria-label', $('#source').title);
  $('#q').placeholder = 'Order, LC, kapal, kontainer, kota…';
  reset();
  busy();
  window.dispatchEvent(new Event('orderschanged'));
  if (kind === 'site' && shared) {
    siteSession = { hash: shared.hash, etag: shared.etag || '', lastCheck: Date.now(),
      paused: false, controller: null, inflight: false, failures: 0, status: 'active' };
    setSiteStatus(siteSession, data.rows.length ? 'active' : 'waiting');
    scheduleRefresh(siteSession);
  }
  if (kind !== 'demo' && data.rows.length) toast(num(data.rows.length) + ' order dimuat' +
    (data.meta.legacy ? ' · CSV lama tanpa jadwal kapal' : data.meta.missing ?
      ' · ' + num(data.meta.missing) + ' CBM perlu diperiksa' : ''));
}
function demo() {
  commit(E.parse(demoData(Date.now()), ATLAS.cities), 'demo', null);
}
// Commit only a fully validated and parsed new snapshot. Keep the
// navigation state, active filters, sort, page, selection and scroll.
function replaceShared(result, hash, etag, session) {
  if (!sessionReady(session)) return false;
  if (!result.rows.length) throw Error('Snapshot baru kosong; data lama dipertahankan.');
  const old = data, oldTime = sourceTime;
  const key = sel?.key, selectedOrder = sel?.selectedId||sel?.r?.id;
  const detailScroll = detail.scrollTop, listScroll = list.scrollTop;
  const jobs = list.querySelectorAll('.journey').length;
  const related = $('#related')?.querySelectorAll('[data-r]').length || 0;
  const scroll = $('.scroller');
  const sx = scroll?.scrollLeft || 0, sy = scroll?.scrollTop || 0;
  const oldPage = page;
  try {
    data = result;
    sourceTime = Date.now();
    apply(!old.rows.length,true);
    window.dispatchEvent(new Event('orderschanged'));
    if (view === 'map') {
      if (key && (!sel || !sel.rows.some(r=>r.id===selectedOrder)) && selectedOrder) {
        const match = groups.find(g => g.rows.some(r => r.id === selectedOrder));
        if(match){match.selectedId=selectedOrder;choose([match],true)}else if(sel)closeDetail()
      }
      for (let n = 40; n < Math.min(jobs,showing.length); n += 40) appendJobs();
      list.scrollTop = listScroll;
      if (sel) {
        for (let n = 30; n < Math.min(related,sel.rows.length); n += 30) {
          const more = $('#relMore');
          if (!more) break;
          more.click();
        }
        detail.scrollTop = detailScroll;
      }
    } else $('.scroller')?.scrollTo(sx,sy);
  } catch (err) {
    data = old;
    sourceTime = oldTime;
    page = oldPage;
    try { apply(false,true); } catch {}
    throw err;
  }
  session.hash = hash;
  session.etag = etag || '';
  toast('Data diperbarui otomatis · ' + num(data.rows.length) + ' order');
  return true;
}
async function handleBytes(ab, file) {
  if (!file || ab.byteLength > cap) throw Error('Berkas tidak valid atau terlalu besar.');
  const csv = decoder.decode(ab);
  commit(await parseAsync(csv),'local',file);
}
async function importFile(file) {
  busy('Membaca berkas…');
  try {
    if (file.size > cap) throw Error('Berkas melebihi 128 MiB.');
    await handleBytes(await file.arrayBuffer(),file);
  } catch (err) {
    busy();
    errorDialog(err);
  }
}
async function readBounded(response, max) {
  if (Number(response.headers.get('content-length')) > max)
    throw Error('Snapshot melebihi batas ukuran.');
  if (!response.body?.getReader) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > max) throw Error('Snapshot melebihi batas ukuran.');
    return ab;
  }
  const reader = response.body.getReader(), chunks=[];
  let count=0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      count+=part.value.byteLength;
      if (count > max) {
        await reader.cancel();
        throw Error('Snapshot melebihi batas ukuran.');
      }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(count);
  let offset=0;
  for (const c of chunks) { bytes.set(c,offset);offset+=c.byteLength; }
  return bytes.buffer;
}
async function downloadSite(controller, etag = '') {
  const timer=setTimeout(()=>controller.abort(),60000);
  try {
    const headers=etag ? {'If-None-Match':etag} : {};
    const response=await fetch('./kiriman-public.csv',{cache:'no-store',signal:controller.signal,headers});
    if (response.status===304 && etag) return { unchanged:true };
    if (!response.ok) throw Error('Snapshot belum tersedia.');
    return { ab:await readBounded(response,siteCap),etag:response.headers.get('etag') || '' };
  } finally { clearTimeout(timer); }
}
async function refreshShared(manual = false) {
  const session = siteSession;
  if (!sessionReady(session)) return;
  if (session.inflight) { if (manual) toast('Pemeriksaan sedang berjalan.'); return; }
  if (!manual && (session.paused || !updateAllowed() || navigator.onLine === false)) {
    if (!session.paused) {
      setSiteStatus(session,'deferred');
      if (!document.hidden) scheduleRefresh(session,15000);
    }
    return;
  }
  session.inflight = true;
  const controller = new AbortController();
  session.controller = controller;
  clearTimeout(refreshTimer);
  setSiteStatus(session,'checking');
  let retry = refreshInterval;
  try {
    const fresh = await downloadSite(controller,manual ? '' : session.etag);
    if (!sessionReady(session) || controller.signal.aborted || (!manual && session.paused)) return;
    session.lastCheck = Date.now();
    if (fresh.unchanged) {
      session.failures = 0;
      setSiteStatus(session,session.paused ? 'paused' : data.rows.length ? 'active' : 'waiting');
      if (manual) toast(data.rows.length ? 'Data masih terbaru.' : 'Menunggu publikasi Open Access pertama.');
      return;
    }
    const text = decoder.decode(fresh.ab);
    const hash = await contentHash(fresh.ab);
    if (!sessionReady(session) || controller.signal.aborted || (!manual && session.paused)) return;
    if (text.trim() === 'KESAKTIAN_PUBLIC_WAITING') {
      if (data.rows.length) throw Error('Snapshot publik belum siap; data lama dipertahankan.');
      session.hash = hash;
      session.etag = fresh.etag;
      session.failures = 0;
      setSiteStatus(session,session.paused ? 'paused' : 'waiting');
      if (manual) toast('Menunggu publikasi Open Access pertama.');
      return;
    }
    if (hash === session.hash) {
      session.etag = fresh.etag;
      session.failures = 0;
      setSiteStatus(session,session.paused ? 'paused' : 'active');
      if (manual) toast('Data masih terbaru.');
      return;
    }
    const parsed = await parseAsync(text,{background:true,signal:controller.signal,publicMode:true});
    if (!sessionReady(session) || controller.signal.aborted || (!manual && session.paused)) return;
    if ((!updateAllowed() && !manual) || dialog.open || !$('#busy').hidden) {
      retry = 15000;
      setSiteStatus(session,session.paused ? 'paused' : 'deferred');
      return;
    }
    replaceShared(parsed,hash,fresh.etag,session);
    session.lastCheck = Date.now();
    session.failures = 0;
    setSiteStatus(session,session.paused ? 'paused' : 'active');
  } catch (err) {
    if (!sessionReady(session) || controller.signal.aborted && session.paused) return;
    session.lastCheck = Date.now();
    session.failures++;
    retry = Math.min(300000,refreshInterval*2**Math.min(3,session.failures));
    setSiteStatus(session,'failed');
    if (manual && !dialog.open && $('#busy').hidden)
      toast(data.rows.length ? 'Pembaruan belum tersedia. Data sebelumnya tetap ditampilkan.' :
        'Snapshot publik belum tersedia. Sinkronisasi akan diperiksa kembali.');
  } finally {
    if (siteSession === session) {
      session.inflight = false;
      session.controller = null;
      scheduleRefresh(session,retry);
    }
  }
}
function openPublic() {
  // No sample counts or password dialog while awaiting the first public publication.
  commit(E.parse(publicColumnsText,ATLAS.cities),'site',null,{hash:'',etag:''});
}
async function fetchSite(init = false, explicit = false) {
  if (location.protocol === 'file:') {
    if (init || !explicit) demo();
    else toast('Buka GitHub Pages atau pilih CSV melalui Muat data.');
    return;
  }
  if (source !== 'site' || !siteSession) openPublic();
  await refreshShared(true);
}

$('#refresh').onclick = () => {
  if (source==='local') loadDialog();
  else fetchSite();
};
function toggleAuto() {
  const session=siteSession;
  if (!sessionReady(session)) return;
  dialog.close();
  session.paused=!session.paused;
  if (session.paused) {
    clearTimeout(refreshTimer);
    session.controller?.abort();
    setSiteStatus(session,'paused');
  } else {
    setSiteStatus(session,'active');
    scheduleRefresh(session,0);
  }
}
document.addEventListener('visibilitychange',()=>{
  const session=siteSession;
  if (!sessionReady(session) || session.paused) return;
  if (document.hidden) {
    clearTimeout(refreshTimer);
    if (!session.inflight) setSiteStatus(session,'deferred');
  } else if (!session.inflight) scheduleRefresh(session,Math.max(0,refreshInterval-(Date.now()-session.lastCheck)));
});
window.addEventListener('online',()=>{
  const session=siteSession;
  if (sessionReady(session) && !session.paused && !session.inflight)
    scheduleRefresh(session,0);
});
window.addEventListener('pagehide',forgetSite);
window.addEventListener('pageshow',e=>{
  if (e.persisted && source==='site' && !siteSession) {
    fetchSite(true);
  }
});
setInterval(() => {
  if (document.hidden || document.body.classList.contains('finding') || view === 'table' || !$('#busy').hidden || dialog.open || !data.rows.length) return;
  const ts = Date.now();
  if (rows.some((r) => r.mode === 'sea' && E.state(r, now) !== E.state(r, ts))) {
    apply(false, true);
    return;
  }
  if (view === 'map' && sel?.route) {
    locate(sel, ts);
    map.focus(sel);
    const pr = $('#detail progress');
    if (pr) pr.value = sel.progress;
    const md = $('#detail .method');
    if (md) md.innerHTML = icon('MapPin') + esc(sel.method) + ' · ' + Math.floor(sel.progress * 100) + '%';
  } else if (view === 'map' && detail.hidden) {
    for (const g of groups) locate(g, ts);
    map.set(groups, f.area, f.status, false);
  } else if (view === 'sail') {
    for (const g of groups) locate(g, ts);
    const sc = $('.scroller');
    if (sc) {
      const x = sc.scrollLeft,
        y = sc.scrollTop;
      renderTable();
      $('.scroller').scrollTo(x, y);
    }
  }
}, 60000);
fetchSite(true);
