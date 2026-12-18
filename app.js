'use strict';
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
const map = buildMap(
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
      'Jumlah nomor polisi unik pada pengiriman darat.',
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
    ['Armada darat', 'Nomor polisi unik pada pengiriman darat.'],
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
  now = Date.now();
  hideTip();
  let pos = keep ? list.scrollTop : 0,
    key = keep ? sel?.key : null;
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
  if (view === 'map') {
    map.resize();
    map.set(groups, f.area, f.status, adapt);
    renderList();
    list.scrollTop = pos;
    if (key) {
      let g = groups.find((g) => g.key === key);
      if (g) choose([g]);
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
    ['Order key', r.key],
    ['No. LC', r.lc],
    ['Kota', r.city],
    ['Tanggal permintaan', displayDate(r.req)],
    ['Status order', r.st],
    ['Fulfillment', r.ful],
    ['Kubikasi', r.cbm ? E.format(r.cbm, 24) + ' m³' : 'Kosong / tidak valid'],
    ['Moda', modeTitle[r.mode]],
    ['Driver', r.driver],
    ['Armada', r.fleet],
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
    openGroup(group);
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
  const k = g.key;
  if (view !== 'map') {
    view = 'map';
    apply();
    g = groups.find((item) => item.key === k);
  }
  if (g) choose([g]);
}
function choose(items) {
  if (!items?.[0]) return;
  map.leaveFull();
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
  const { r, rows: subset, vol, method, progress, route: line } = sel;
  let p = [
    ['Moda', modeTitle[r.mode]],
    ['Pembawa', r.carrier],
    ['Driver', r.driver],
    ['Armada', r.fleet],
    ['Jenis armada', Array.from(new Set(subset.map((t) => t.tpe).filter(Boolean))).join(', ')],
  ];
  if (r.mode === 'sea')
    p = [
      ['Status shipment', r.ss],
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
    if (view === b.dataset.tab) return;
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
  if (dialog.open) return;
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
      '<label>Pembawa<input type="search" id="driver" placeholder="Kapal, nama driver, pelat, atau vendor" value="' +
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
      ['Sumber', source === 'demo' ? 'Contoh fiktif' : sourceFile?.name || 'Snapshot bersama'],
      ['Dimuat', new Date(sourceTime).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB'],
      ['Order', num(data.rows.length)],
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
      '<p>Waktu muat adalah waktu saat berkas dibuka. Perubahan PostgreSQL terlihat setelah ekspor baru dimuat.</p>',
  );
};
function loadDialog() {
  modal(
    'Muat data',
    '<p>Pilih ekspor gabungan PostgreSQL, CSV lama, atau snapshot terenkripsi. File lokal diproses di browser ini.</p><label class="file">' +
      icon('FileUp') +
      '<strong>Pilih berkas</strong><span>CSV, TSV, atau KES · maks. 128 MiB</span><input id="upload" type="file" accept=".csv,.tsv,.kes"></label><p>Kolom wajib CSV</p><code>ID, ORDER_KEY, CITY, CBM, REQ_DATE</code><p>Gunakan data contoh untuk mencoba semua interaksi tanpa membuka file operasional.</p>',
    '<div class="btnRow"><button id="demo" class="secondary">Data contoh</button><button id="shared" class="primary">' +
      icon('LockKeyhole') +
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
const cap = 128 * 1024 * 1024;
let worker, stop;
function busy(msg = '') {
  $('#busytext').textContent = msg;
  $('#busy').hidden = !msg;
  $('#cancel').hidden = !worker;
}
function parseAsync(txt) {
  if (typeof Worker === 'undefined') return Promise.resolve(E.parse(txt, ATLAS.cities));
  return new Promise((resolve, reject) => {
    const src =
      'const engine=(' +
      DataEngine.toString() +
      ')();onmessage=e=>{try{postMessage(engine.parse(e.data[0],e.data[1]))}catch(err){postMessage({error:err.message})}}';
    let url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
    const clear = () => {
      worker?.terminate();
      worker = null;
      URL.revokeObjectURL(url);
    };
    try {
      worker = new Worker(url);
    } catch {
      clear();
      resolve(E.parse(txt, ATLAS.cities));
      return;
    }
    busy('Memeriksa data…');
    worker.onmessage = (e) => {
      clear();
      if (e.data.error) reject(Error(e.data.error));
      else resolve(e.data);
    };
    worker.onerror = () => {
      clear();
      reject(Error('Berkas tidak dapat diproses. Periksa isi dan ukuran berkas.'));
    };
    stop = () => {
      clear();
      reject(Error('Impor dibatalkan.'));
    };
    worker.postMessage([txt, ATLAS.cities]);
  });
}
$('#cancel').onclick = () => stop?.();
function commit(result, kind, file) {
  detail.replaceChildren();
  $('#records').replaceChildren();
  dialog.replaceChildren();
  data = result;
  source = kind;
  sourceFile = file;
  sourceTime = Date.now();
  view = 'map';
  sort = 'original';
  $('#refresh').setAttribute('aria-label', kind === 'local' ? 'Pilih ekspor terbaru' : 'Muat ulang data');
  $('#refresh').title = $('#refresh').getAttribute('aria-label');
  $('#feed').textContent = kind === 'demo' ? 'Data demo' : kind === 'site' ? 'Data bersama' : 'Data lokal';
  $('#source').style.setProperty('--accent', kind === 'demo' ? '#eba12b' : 'var(--teal)');
  reset();
  busy();
  if (kind !== 'demo')
    toast(
      num(data.rows.length) +
        ' order dimuat' +
        (data.meta.legacy
          ? ' · CSV lama tanpa jadwal kapal'
          : data.meta.missing
            ? ' · ' + num(data.meta.missing) + ' CBM perlu diperiksa'
            : ''),
    );
}
function demo() {
  const t = Date.now();
  commit(E.parse(demoData(t), ATLAS.cities), 'demo', null);
}
const decoder = new TextDecoder('utf-8', { fatal: true });
async function handleBytes(ab, file) {
  const bytes = new Uint8Array(ab);
  if (ab.byteLength > cap) throw Error('Berkas melebihi 128 MiB.');
  if (new TextDecoder().decode(bytes.slice(0, 4)) === 'KES3') {
    if (ab.byteLength < 49) throw Error('Snapshot terpotong.');
    if (!crypto.subtle)
      throw Error('Dekripsi memerlukan HTTPS atau browser lokal yang mendukung Web Crypto.');
    busy();
    modal(
      'Buka snapshot',
      '<p>Masukkan frasa sandi yang diberikan pemilik ekspor. Frasa ini hanya digunakan di browser.</p><label>Frasa sandi<input id="pass" type="password" autocomplete="off" autofocus></label><p id="fail" role="alert"></p>',
      '<div class="btnRow"><button class="secondary" data-close>Batal</button><button class="primary" id="unlock">Buka data</button></div>',
    );
    const password = $('#pass'),
      un = $('#unlock'),
      msg = $('#fail');
    password.onkeydown = (e) => {
      if (e.key === 'Enter') un.click();
    };
    un.onclick = async () => {
      if (un.disabled || !password.value) return;
      un.disabled = true;
      un.textContent = 'Membuka…';
      msg.textContent = '';
      try {
        const key = await crypto.subtle.importKey(
          'raw',
          new TextEncoder().encode(password.value),
          'PBKDF2',
          false,
          ['deriveKey'],
        );
        password.value = '';
        const k = await crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: bytes.slice(4, 20), iterations: 600000, hash: 'SHA-256' },
          key,
          { name: 'AES-GCM', length: 256 },
          false,
          ['decrypt'],
        );
        const result = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: bytes.slice(20, 32), additionalData: bytes.slice(0, 32) },
          k,
          bytes.slice(32),
        );
        if (!dialog.open || !password.isConnected) return;
        dialog.close();
        const csv = decoder.decode(result);
        commit(await parseAsync(csv), file ? 'local' : 'site', file);
      } catch (e) {
        if (dialog.open && password.isConnected) {
          msg.textContent = 'Frasa sandi salah atau berkas berubah.';
          un.disabled = false;
          un.textContent = 'Buka data';
          password.focus();
        } else if (!dialog.open) {
          busy();
          errorDialog(e);
        }
      }
    };
    return;
  }
  if (!file) throw Error('Snapshot di situs tidak sesuai format KES3. Data publik harus terenkripsi.');
  let csv;
  try {
    csv = decoder.decode(bytes);
  } catch {
    throw Error('Gunakan CSV dengan encoding UTF-8.');
  }
  commit(await parseAsync(csv), 'local', file);
}
async function importFile(file) {
  busy('Membaca berkas…');
  try {
    if (file.size > cap) throw Error('Berkas melebihi 128 MiB.');
    await handleBytes(await file.arrayBuffer(), file);
  } catch (e) {
    busy();
    errorDialog(e);
  }
}
async function fetchSite(init = false, explicit = false) {
  if (location.protocol === 'file:') {
    if (init || !explicit) demo();
    else toast('Pilih file .kes melalui Muat data saat membuka dari komputer.');
    return;
  }
  busy('Membaca sumber situs…');
  const controller = new AbortController(),
    id = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('./kiriman.kes', { cache: 'no-store', signal: controller.signal });
    if (!res.ok || Number(res.headers.get('content-length')) > cap)
      throw Error('Snapshot tidak tersedia atau melebihi batas ukuran.');
    const ab = await res.arrayBuffer();
    if (ab.byteLength <= 12 && decoder.decode(ab).trim() === 'DEMO') {
      if (init || (!explicit && source === 'demo')) demo();
      else {
        busy();
        toast('Situs ini belum memiliki snapshot bersama.');
      }
      return;
    }
    if (init) demo();
    await handleBytes(ab, null);
  } catch (e) {
    if (init) demo();
    busy();
    if (init) toast('Snapshot situs tidak dapat dibaca. Menampilkan data demo.');
    else errorDialog(e);
  } finally {
    clearTimeout(id);
  }
}
$('#refresh').onclick = () => {
  if (source === 'local') loadDialog();
  else fetchSite();
};
setInterval(() => {
  if (document.hidden || view === 'table' || !$('#busy').hidden || dialog.open || !data.rows.length) return;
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
