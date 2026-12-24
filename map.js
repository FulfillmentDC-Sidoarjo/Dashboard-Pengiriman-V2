'use strict';
const $ = (s) => document.querySelector(s),
  all = (s) => Array.from(document.querySelectorAll(s));
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function icon(k) {
  return (
    '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
    ICONS[k] +
    '</svg>'
  );
}
const E = DataEngine(),
  nf = new Intl.NumberFormat('id-ID'),
  num = (x) => nf.format(x);
const states = {
  move: ['Berjalan', '#1768fa'],
  wait: ['Menunggu', '#eb9610'],
  late: ['Terlambat', '#ed5049'],
  done: ['Tiba', '#00a77a'],
  sent: ['Terkirim', '#00a77a'],
  unknown: ['Belum jelas', '#71849c'],
};
const modeTitle = { sea: 'Laut', road: 'Darat', other: 'Tanpa moda' };
const vehicle = (r) => (r.mode === 'sea' ? 'Ship' : r.mode === 'road' ? 'Truck' : 'Package');
const label = (g) => (g.status === 'move' && g.r.mode === 'sea' ? 'Berlayar' : states[g.status][0]);
const titleOf = (r) => r.ship || r.fleet || r.driver || r.lc || r.key || 'Order ' + r.id;
const routeKey = (a, b) => E.citykey(a) + '|' + E.citykey(b);
const paths = new Map();
for (const [k, path] of Object.entries(ATLAS.routes)) {
  const [a, b] = k.split('|');
  paths.set(routeKey(a, b), path);
  if (!paths.has(routeKey(b, a))) paths.set(routeKey(b, a), path.slice().reverse());
}
function along(path, p) {
  const dist = [0];
  for (let i = 1; i < path.length; i++)
    dist.push(dist[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const target = dist.at(-1) * p;
  let i = 1;
  while (i < path.length - 1 && dist[i] < target) i++;
  let f = (target - dist[i - 1]) / (dist[i] - dist[i - 1] || 1);
  return path[i].map((v, j) => path[i - 1][j] + f * (v - path[i - 1][j]));
}
function locate(g, now) {
  locateBase(g, now);
  g.simulated = g.r.mode==='sea' && !g.r.recorded;
  if(g.simulated){
    if(!g.pt) {
      g.pt=g.r.originPt || [115.3,-5.25];
      g.method=g.r.originPt ? 'Pelabuhan asal' : 'Titik ilustrasi Laut Jawa · rute tidak diketahui';
    }
    g.method='Simulasi · '+g.method;
  }
}
function locateBase(g, now) {
  const r = g.r,
    sea = r.mode === 'sea';
  g.route = null;
  g.progress = null;
  g.pt = r.pt;
  g.method = r.pt ? 'Titik tujuan' : 'Lokasi belum dikenali';
  if (r.recorded) {
    g.method = 'Koordinat sumber';
    return;
  }
  if (!sea) return;
  if (g.status === 'done') {
    g.progress = 1;
    return;
  }
  if (r.start <= now && r.end > r.start && r.ship) {
    g.progress = Math.max(0, Math.min(0.95, (now - r.start) / (r.end - r.start)));
    g.route = paths.get(routeKey(r.origin, r.dest));
    if (g.route) {
      g.pt = along(g.route, g.progress);
      g.method = 'Estimasi ATD–ETA';
      return;
    }
  }
  if (r.originPt && (g.status === 'wait' || (r.atd && !r.eta))) {
    g.pt = r.originPt;
    g.method = 'Titik asal';
    return;
  }
  if (g.status === 'move' || g.status === 'late')
    g.method = g.pt ? 'Titik tujuan · rute belum tersedia' : 'Rute belum tersedia';
}
function summary(g) {
  return (
    titleOf(g.r) +
    ' · ' +
    label(g) +
    '\n' +
    [g.r.origin, g.r.dest].filter(Boolean).join(' → ') +
    '\n' +
    num(g.rows.length) +
    ' order · ' +
    E.format(g.vol) +
    ' m³\n' +
    g.method +
    (g.route ? ' · ' + Math.floor(g.progress * 100) + '%' : '')
  );
}
function buildMap(choose, areaChange, pickStatus) {
  const el = $('#map'),
    geo = $('#geog'),
    marks = $('#marks'),
    tracks = $('#tracks'),
    names = $('#labels');
  let uniquePoints = [],
    allLines = new Map();
  let cx = 114.5,
    cy = -3.1,
    w = 0,
    h = 0,
    z = 29,
    points = [],
    areas = new Map(),
    selected,
    region = '',
    clusters = [],
    initial = true;
  const flags = { routes: true, labels: true, terrain: true, water: true },
    path = (d, c, attr = '') => '<path class="' + c + '" d="' + d + '" ' + attr + '/>';
  geo.innerHTML =
    '<g id="depths">' +
    ATLAS.bathy.map((d) => path(d, 'depth')).join('') +
    '</g>' +
    ATLAS.other.map((d) => path(d, 'foreign')).join('') +
    ATLAS.land.map(([a, d]) => path(d, 'province', 'data-area="' + esc(a) + '"')).join('') +
    '<g id="relief">' +
    ATLAS.terrain.map((d) => path(d, 'terrain')).join('') +
    path(ATLAS.rivers, 'river') +
    path(ATLAS.lakes, 'lake') +
    '</g>';
  const xy = ([a, b]) => [w / 2 + (a - cx) * z, h / 2 + (cy - b) * z],
    pos = ([x, y]) => 'left:' + x.toFixed(2) + 'px;top:' + y.toFixed(2) + 'px;';
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
  let frame = 0;
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function reset() {
    cx = 114.35;
    cy = -3;
    z = Math.min(w / 31.5, h / 16.7);
    schedule();
  }
  function fit(pts = points.map((p) => p.pt)) {
    if (!pts.length || !w) {
      reset();
      return;
    }
    let a = Infinity,
      b = -Infinity,
      c = Infinity,
      d = -Infinity;
    for (const [x, y] of pts) {
      a = Math.min(a, x);
      b = Math.max(b, x);
      c = Math.min(c, y);
      d = Math.max(d, y);
    }
    cx = (a + b) / 2;
    cy = (c + d) / 2;
    z = Math.min(120, Math.max(1, w - 125) / Math.max(1, b - a), Math.max(1, h - 164) / Math.max(1, d - c));
    schedule();
  }
  function resize() {
    w = el.clientWidth;
    h = el.clientHeight;
    if (!w || !h) return;
    if (initial) {
      reset();
      initial = false;
    } else schedule();
  }
  new ResizeObserver(resize).observe(el);
  resize();
  const pinLabels = [
    ['Kalimantan', 114.15, 0.9],
    ['Sumatra', 101.7, -1.65],
    ['Sulawesi', 121, -2.3],
    ['Jawa', 110, -7.7],
    ['Papua', 137, -4],
    ['Malaysia', 102, 4.6],
    ['Malaysia', 116.3, 5.45],
    ['Timor', 125, -9],
    ['Filipina', 125, 8.8],
    ['Australia', 134, -15],
  ];
  const seas = [
    ['Laut Jawa', 111, -5],
    ['Samudra Hindia', 102, -8.9],
    ['Laut Banda', 127, -6.15],
    ['Laut Sulawesi', 122.4, 3.65],
    ['Laut Flores', 120.35, -7.3],
    ['Laut Natuna', 107.65, 3.05],
    ['Laut Arafura', 136, -9.6],
    ['Samudra Pasifik', 141, 3.2],
    ['Selat Makassar', 118.6, -2.8],
    ['Laut Timor', 126, -11.7],
  ];
  const towns = [
    'Jakarta',
    'Surabaya',
    'Makassar',
    'Medan',
    'Balikpapan',
    'Denpasar',
    'Palembang',
    'Manado',
    'Pontianak',
    'Semarang',
    'Ambon',
    'Batam',
    'Jayapura',
    'Sorong',
    'Padang',
    'Banjarmasin',
    'Kupang',
    'Banda Aceh',
    'Palu',
    'Kendari',
    'Samarinda',
    'Bandung',
    'Yogyakarta',
    'Pekanbaru',
    'Mataram',
    'Tarakan',
    'Ternate',
    'Bengkulu',
    'Malang',
  ];
  const cities = ATLAS.cities
    .slice()
    .sort(
      (a, b) =>
        (towns.indexOf(a[0]) < 0 ? 999 : towns.indexOf(a[0])) -
        (towns.indexOf(b[0]) < 0 ? 999 : towns.indexOf(b[0])),
    );
  function labels() {
    if (!flags.labels) {
      names.innerHTML = '';
      return;
    }
    const used = clusters.map((t) => [t.x - 20, t.y - 20, t.x + 20, t.y + 20]);
    if (flags.routes)
      for (const line of allLines.keys())
        for (const end of [line[0], line.at(-1)]) {
          const [x, y] = xy(end);
          used.push([x - 8, y - 8, x + 8, y + 8]);
        }
    used.push(
      [0, 0, 146, 60],
      [0, h - 69, w < 600 ? 210 : 425, h],
      [w - 70, 0, w, 65],
      [w - 72, h - 190, w, h],
    );
    let out = '';
    function put(t, x, y, cls, wide) {
      const half = t.length * wide * 0.5 + 4,
        r = [x - half, y - 9, x + half, y + 9];
      if (
        r[0] < 1 ||
        r[1] < 1 ||
        r[2] > w ||
        r[3] > h ||
        used.some((b) => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1])
      )
        return false;
      used.push(r);
      out += '<span class="' + cls + '" style="' + pos([x, y]) + '">' + esc(t) + '</span>';
      return true;
    }
    if (z < 100) for (const [t, a, b] of pinLabels) put(t, ...xy([a, b]), 'island', 11);
    for (let i = 0; i < (z > 46 ? cities.length : z < 17 ? 10 : 25); i++) {
      const [name, , lat, lon] = cities[i],
        [x, y] = xy([lon, lat]);
      if (x < 0 || x > w || y < 0 || y > h) continue;
      if (i > towns.length && z < 100 && i > 115) continue;
      if (!put(name, x, y, 'town', 7.2) && i < 22) {
        if (!put(name, x, y + 31, 'town', 7.2) && !put(name, x, y - 31, 'town', 7.2))
          put(name, x + 24 + name.length * 3.7, y, 'town', 7.2);
      }
    }
    for (const [t, a, b] of seas) put(t, ...xy([a, b]), 'water', 8.8);
    names.innerHTML = out;
  }
  function packPoints() {
    const locs = new Map();
    allLines.clear();
    for (const g of points) {
      if (g.route) allLines.set(g.route, g);
      const k = g === selected ? 'selected' : g.pt.join(',');
      let pack = locs.get(k);
      if (!pack) locs.set(k, (pack = { items: [], orders: 0, mix: false }));
      if (pack.items.length && states[pack.items[0].status][1] !== states[g.status][1]) pack.mix = true;
      pack.items.push(g);
      pack.orders += g.rows.length;
    }
    uniquePoints = Array.from(locs.values());
  }
  function draw() {
    frame = 0;
    if (!w || !h) return;
    z = clamp(z, Math.max(w / 70, h / 45), 850);
    cx = clamp(cx, -180, 180);
    cy = clamp(cy, -90, 90);
    geo.setAttribute(
      'viewBox',
      [(cx - 90 - w / z / 2) * 1000, (-cy - h / z / 2) * 1000, (w * 1000) / z, (h * 1000) / z].join(' '),
    );
    const buckets = new Map(),
      step = w < 600 ? 35 : 41,
      lines = !flags.routes
        ? new Map()
        : selected
          ? selected.route
            ? new Map([[selected.route, selected]])
            : new Map()
          : allLines;
    clusters = [];
    for (const pack of uniquePoints) {
      const g = pack.items[0];
      const [x, y] = xy(g.pt);
      if (x < -18 || x > w + 18 || y < -18 || y > h + 18) continue;
      const a = Math.floor(x / step),
        b = Math.floor(y / step);
      let c;
      if (g !== selected)
        for (let i = a - 1; i <= a + 1 && !c; i++)
          for (let j = b - 1; j <= b + 1 && !c; j++) {
            let near = buckets.get(i + ':' + j);
            if (near && Math.hypot(near.x - x, near.y - y) < step) c = near;
          }
      if (!c) {
        c = { x, y, items: pack.items, orders: pack.orders, mix: pack.mix };
        clusters.push(c);
        if (g !== selected) buckets.set(a + ':' + b, c);
      } else {
        if (pack.mix || states[c.items[0].status][1] !== states[g.status][1]) c.mix = true;
        if (!c.copied) {
          c.items = c.items.slice();
          c.copied = true;
        }
        for (const item of pack.items) c.items.push(item);
        c.orders += pack.orders;
      }
    }
    let road = '';
    for (const [line, g] of lines) {
      const ps = line.map(xy),
        d = 'M' + ps.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
      road += path(d, 'sea' + (selected ? ' hot' : '')) + path(d, 'pick', 'data-group="' + g.index + '"');
      for (const p of [ps[0], ps.at(-1)]) road += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4"/>';
    }
    tracks.innerHTML = road;
    marks.innerHTML = clusters
      .map((t, i) => {
        const g = t.items[0],
          group = t.items.length > 1,
          tt = group
            ? num(t.items.length) + ' pengiriman · ' + num(t.orders) + ' order\nKlik untuk menampilkan daftar'
            : summary(g);
        return (
          '<button class="' +
          (group ? 'group ' : '') +
          (selected ? (selected === g ? 'selected' : 'dim') : '') +
          '" aria-label="' +
          esc(tt) +
          '" data-cluster="' +
          i +
          '" style="' +
          pos([t.x, t.y]) +
          '--accent:' +
          (t.mix ? '#445d85' : states[g.status][1]) +
          '">' +
          (group ? num(t.items.length) : icon(vehicle(g.r))) +
          (!group && g.simulated ? '<span class="simMark">Simulasi</span>' : '') +
          '</button>'
        );
      })
      .join('');
    labels();
  }
  const pointers = new Map();
  let moved = false,
    anchor;
  function local(e) {
    const b = el.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  function zoom(f, x = w / 2, y = h / 2) {
    let next = clamp(z * f, Math.max(w / 70, h / 45), 850);
    cx += (x - w / 2) * (1 / z - 1 / next);
    cy -= (y - h / 2) * (1 / z - 1 / next);
    z = next;
    schedule();
  }
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(Math.exp(clamp(-e.deltaY / 420, -0.6, 0.6)), ...local(e));
      hideTip();
    },
    { passive: false },
  );
  el.onpointerdown = (e) => {
    if (e.button !== 0) return;
    let p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      moved = false;
      anchor = p;
    } else moved = true;
  };
  el.onpointermove = (e) => {
    if (!pointers.has(e.pointerId)) return;
    const [x, y] = local(e),
      [ox, oy] = pointers.get(e.pointerId);
    if (!moved && Math.hypot(x - anchor[0], y - anchor[1]) < 5) return;
    moved = true;
    hideTip();
    if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = Array.from(pointers).find(([id]) => id !== e.pointerId)[1];
      zoom(Math.hypot(a - x, b - y) / Math.max(1, Math.hypot(a - ox, b - oy)), a, b);
    } else {
      cx -= (x - ox) / z;
      cy += (y - oy) / z;
      schedule();
    }
    pointers.set(e.pointerId, [x, y]);
  };
  el.onpointerup = (e) => {
    pointers.delete(e.pointerId);
  };
  el.onpointercancel = (e) => {
    pointers.delete(e.pointerId);
    moved = true;
  };
  el.addEventListener('pointerleave', (e) => {
    if (!el.hasPointerCapture(e.pointerId)) pointers.delete(e.pointerId);
  });
  el.onclick = (e) => {
    if (moved && e.detail) return;
    const k = e.target.closest('[data-cluster],[data-area],[data-group]');
    if (!k) return;
    hideTip();
    if (k.dataset.area) areaChange(k.dataset.area === region ? '' : k.dataset.area);
    else if (k.dataset.cluster) choose(clusters[+k.dataset.cluster].items);
    else choose([points.find((g) => g.index === +k.dataset.group)]);
  };
  el.onkeydown = (e) => {
    const d = { ArrowLeft: [-65, 0], ArrowRight: [65, 0], ArrowUp: [0, 65], ArrowDown: [0, -65] }[e.key];
    if (d) {
      e.preventDefault();
      cx += d[0] / z;
      cy += d[1] / z;
      schedule();
    }
    if (e.key === '+' || e.key === '=') zoom(1.4);
    if (e.key === '-') zoom(0.7);
  };
  $('#zin').onclick = () => zoom(1.45);
  $('#zout').onclick = () => zoom(1 / 1.45);
  $('#locate').onclick = () => fit();
  const expand = () => {
    let big = $('#mapPanel').classList.toggle('full');
    $('#expand').innerHTML = icon(big ? 'Minimize' : 'Maximize');
    $('#expand').setAttribute('aria-label', big ? 'Tutup layar penuh' : 'Perbesar peta');
  };
  $('#expand').onclick = expand;
  const pop = $('#layerlist');
  pop.innerHTML = Object.entries({
    routes: 'Rute estimasi',
    labels: 'Nama lokasi',
    terrain: 'Relief daratan',
    water: 'Kedalaman laut',
  })
    .map(([k, v]) => '<label><input type="checkbox" value="' + k + '" checked>' + v + '</label>')
    .join('');
  pop.onchange = (e) => {
    flags[e.target.value] = e.target.checked;
    $('#relief').style.display = flags.terrain ? '' : 'none';
    $('#depths').style.display = flags.water ? '' : 'none';
    schedule();
  };
  const layers = (open) => {
    $('#layers').setAttribute('aria-expanded', String(open));
    pop.hidden = !open;
  };
  $('#layers').onclick = () => layers(pop.hidden);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.mapTop')) layers(false);
  });
  $('#region').onclick = () => areaChange('');
  $('#legend').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) pickStatus(b.dataset.st);
  };
  return {
    set(groups, ar, st, adapt) {
      selected = null;
      points = groups.filter((g) => g.pt);
      packPoints();
      areas.clear();
      region = ar;
      for (const g of groups) for (const r of g.rows) areas.set(r.area, (areas.get(r.area) || 0) + 1);
      for (const p of all('.province')) {
        const a = p.dataset.area;
        p.classList.toggle('chosen', a === ar);
        p.dataset.tip =
          a +
          '\n' +
          num(areas.get(a) || 0) +
          ' order tujuan · Klik untuk ' +
          (a === ar ? 'melepas filter' : 'memfilter');
      }
      $('#region').hidden = !ar;
      $('#region').innerHTML = esc(ar) + icon('X');
      const options = [
        ['move', 'Berjalan'],
        ['wait', 'Menunggu'],
        ['late', 'Terlambat'],
        ['done', 'Tiba / terkirim'],
      ];
      if (groups.some((g) => g.status === 'unknown')) options.push(['unknown', 'Belum jelas']);
      $('#legend').innerHTML = options
        .map(
          ([k, v]) =>
            '<button data-st="' +
            k +
            '" class="' +
            (st && st !== k && !(st === 'sent' && k === 'done') ? 'off' : '') +
            '"><b class="dot" style="--accent:' +
            states[k][1] +
            '"></b>' +
            v +
            '</button>',
        )
        .join('');
      $('#mapempty').hidden = !!points.length;
      $('#mapempty').innerHTML =
        '<span>' +
        (groups.length
          ? 'Koordinat belum tersedia. Lihat Daftar order.'
          : 'Tidak ada pengiriman yang sesuai.') +
        '</span>';
      if (adapt === 'demo') reset();
      else if (adapt && points.length) fit();
      else schedule();
    },
    focus(g) {
      const changed=selected?.key!==g?.key;
      selected = g;
      packPoints();
      if (g?.pt) {
        const [x, y] = xy(g.pt);
        if (changed || x < 50 || x > w - 50 || y < 65 || y > h - 70) fit([g.pt]);
      }
      schedule();
    },
    highlight(g) {
      for (const b of marks.children)
        b.classList.toggle('hi', !!g && clusters[b.dataset.cluster].items.includes(g));
    },
    leaveFull() {
      if ($('#mapPanel').classList.contains('full')) expand();
      layers(false);
    },
    resize,
    fit,
  };
}
