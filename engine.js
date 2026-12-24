'use strict';
// Pure transformations used in the browser, a background worker and regression tests.
function DataEngine() {
  const s = (x) => (x == null ? '' : String(x).trim()),
    norm = (x) =>
      s(x)
        .normalize('NFKC')
        .toUpperCase()
        .replace(/[\u200B\uFEFF]/g, '')
        .replace(/\s+/g, ' ');
  const cleanCity = (x) =>
    norm(x)
      .replace(/^(KOTA|KABUPATEN|KAB\.?|KOTA ADM\.) +/, '')
      .replace(/[ .-]/g, '');
  const alias = {
    JAKARTAUTARA: 'JAKARTA',
    JAKARTASELATAN: 'JAKARTA',
    JAKARTAPUSAT: 'JAKARTA',
    JAKARTATIMUR: 'JAKARTA',
    JAKARTABARAT: 'JAKARTA',
    DKIJAKARTA: 'JAKARTA',
    SOLO: 'SURAKARTA',
    JOGJA: 'YOGYAKARTA',
    JOGJAKARTA: 'YOGYAKARTA',
    UJUNGPANDANG: 'MAKASSAR',
    PARE2: 'PAREPARE',
    PALANGKARAYA: 'PALANGKARAYA',
    PANGKALANBUN: 'PANGKALANBUUN',
    JAMBICITY: 'JAMBI',
    TANGERANGSELATAN: 'SOUTHTANGERANG',
    MANADOHCI: 'MANADO',
    MANADOAHI: 'MANADO',
  };
  const citykey = (v) => alias[cleanCity(v)] || cleanCity(v);
  function csv(text) {
    const t = text.replace(/^\uFEFF/, ''),
      rows = [];
    let cell = '',
      row = [],
      quoted = false,
      closed = false;
    const sep = t.split(/[\r\n]/, 1)[0].includes('\t') ? '\t' : ',';
    for (let i = 0; i < t.length; i++) {
      let c = t[i];
      if (quoted) {
        if (c === '"') {
          if (t[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            quoted = false;
            closed = true;
          }
        } else cell += c;
        continue;
      }
      if (c === '"' && !closed && !cell) {
        quoted = true;
        continue;
      }
      if (c === sep || c === '\n' || c === '\r') {
        row.push(cell);
        cell = '';
        closed = false;
        if (c !== sep) {
          if (row.some((x) => s(x))) rows.push(row);
          row = [];
          if (c === '\r' && t[i + 1] === '\n') i++;
        }
        if (row.length > 130 || rows.length > 200001)
          throw Error('Batas 200.000 order atau 130 kolom terlampaui.');
        continue;
      }
      if (closed || c === '"')
        throw Error('Tanda petik CSV tidak valid pada baris ' + (rows.length + 1) + '.');
      cell += c;
    }
    if (quoted) throw Error('CSV terpotong. Ekspor ulang data lengkap.');
    if (row.length || cell || closed) {
      row.push(cell);
      if (row.some((x) => s(x))) rows.push(row);
    }
    return rows;
  }
  function isoDate(x) {
    let t = s(x);
    t = t.replace(/^(\d{1,2}\/\d{1,2}\/)(\d{2})$/, (_, d, y) => d + (+y < 69 ? '20' : '19') + y);
    if (/^\d{5}([.,]\d+)?$/.test(t)) {
      let n = Number(t.replace(',', '.'));
      if (n > 30000 && n < 80000)
        t = new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400) * 1000)
          .toISOString()
          .slice(0, n % 1 ? 19 : 10);
    }
    const m = t.match(
      /^(?:(\d{4})[-/](\d{1,2})[-/](\d{1,2})|(\d{1,2})[-/](\d{1,2})[-/](\d{4}))(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?(Z|[+-]\d\d:\d\d)?$/,
    );
    if (!m) return '';
    const pad = (x) => ('0' + x).slice(-2),
      day = (m[1] || m[6]) + '-' + pad(m[2] || m[5]) + '-' + pad(m[3] || m[4]);
    const v = new Date(day + 'T00:00Z');
    if (isNaN(v) || v.toISOString().slice(0, 10) !== day || +m[7] > 23 || +m[8] > 59 || +m[9] > 59) return '';
    const full = day + (m[7] ? 'T' + pad(m[7]) + ':' + m[8] + ':' + (m[9] || '00') + (m[10] || '') : '');
    return isNaN(Date.parse(full)) ? '' : full;
  }
  function toTime(t, offset = 7, h = 0) {
    if (!t) return NaN;
    return Date.parse(
      (t.length === 10 ? t + 'T' + String(h).padStart(2, '0') + ':00:00' : t) +
        (/(Z|[+-]\d\d:\d\d)$/.test(t) ? '' : '+0' + offset + ':00'),
    );
  }
  function zone(p) {
    if (!p) return null;
    return /Maluku|Papua/.test(p)
      ? 9
      : /Bali|Nusa Tenggara|Sulawesi|Gorontalo|Kalimantan (Selatan|Timur|Utara)/.test(p)
        ? 8
        : 7;
  }
  function decimal(x) {
    const v = s(x)
      .replace(',', '.')
      .replace(/^([+-]?)\./, '$10.');
    if (v.length > 2004) return null;
    const m = v.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,4}))?$/);
    if (!m) return null;
    const scale = (m[3] || '').length - (+m[4] || 0);
    if (Math.abs(scale) > 2004) return null;
    const n = BigInt((m[1] === '-' ? '-' : '') + m[2] + (m[3] || ''));
    return { n: scale < 0 ? n * 10n ** BigInt(-scale) : n, scale: Math.max(0, scale) };
  }
  function add(t, d) {
    if (!d) return;
    if (t.scale < d.scale) {
      t.n *= 10n ** BigInt(d.scale - t.scale);
      t.scale = d.scale;
    }
    t.n += t.scale === d.scale ? d.n : d.n * 10n ** BigInt(t.scale - d.scale);
    t.valid++;
  }
  const zero = () => ({ n: 0n, scale: 0, valid: 0 });
  function format(t, dp = 2) {
    if (!t || t.valid === 0) return '—';
    let n = t.n < 0n ? -t.n : t.n,
      a = t.scale;
    if (a > dp) {
      const p = 10n ** BigInt(a - dp);
      n = (n + p / 2n) / p;
      a = dp;
    }
    let v = n.toString().padStart(a + 1, '0'),
      f = a ? v.slice(-a).replace(/0+$/, '') : '';
    return (
      (t.n < 0n && n ? '-' : '') +
      (a ? v.slice(0, -a) : v).replace(/\B(?=(\d{3})+(?!\d))/g, '.') +
      (f ? ',' + f : '')
    );
  }
  function parse(input, cities) {
    const matrix = typeof input === 'string' ? csv(input) : input;
    if (!Array.isArray(matrix) || !matrix.length || !Array.isArray(matrix[0]))
      throw Error('Berkas kosong atau format tidak dikenal.');
    let h = matrix[0].map((x) => norm(x).replace(/ /g, '_'));
    if (new Set(h).size !== h.length || h.includes('')) throw Error('Nama kolom kosong atau ganda.');
    for (const col of ['ID', 'ORDER_KEY', 'CITY', 'CBM', 'REQ_DATE'])
      if (!h.includes(col)) throw Error('Kolom ' + col + ' tidak ditemukan. Gunakan ekspor order gabungan.');
    if (matrix.length > 200001) throw Error('Maksimum 200.000 order per berkas.');
    const idx = Object.fromEntries(h.map((v, i) => [v, i])),
      places = new Map(),
      clashes = new Set(),
      rows = [],
      ids = new Set(),
      seenVoyage = new Map();
    for (const p of cities)
      for (const n of [p[0], p[1]]) {
        const k = citykey(n),
          old = places.get(k);
        if (old && old[4] !== p[4] && Math.abs(p[2] - old[2]) + Math.abs(p[3] - old[3]) > 0.2) clashes.add(k);
        else places.set(k, p);
      }
    const cachedCities=new Map(),cachedDates=new Map();
    const cityId=(s)=>{
      if(cachedCities.has(s))return cachedCities.get(s);
      const k=citykey(s);if(cachedCities.size<6000)cachedCities.set(s,k);
      return k;
    };
    const place = (n) => {
      if (!n) return null;
      const k = cityId(n);
      return clashes.has(k) ? null : places.get(k);
    };
    let invalidDate = 0,
      badCoords = 0,
      missing = 0;
    for (let i = 1; i < matrix.length; i++) {
      const r = matrix[i];
      if (!Array.isArray(r) || r.length !== h.length)
        throw Error('Jumlah kolom berbeda pada baris ' + (i + 1) + '.');
      const get = (k) => s(r[idx[k]]);
      const id = get('ID');
      if (!id || ids.has(id))
        throw Error(
          'ID kosong atau ganda pada baris ' +
            (i + 1) +
            '. Impor dibatalkan agar order tidak terhitung dua kali.',
        );
      ids.add(id);
      const date = (k) => {
        const a=get(k);
        if(!a)return '';
        let t=cachedDates.get(a);
        if(t===undefined){t=isoDate(a);if(cachedDates.size<25000)cachedDates.set(a,t)}
        if (a && !t) invalidDate++;
        return t;
      };
      const modeKey = norm(get('MODE') || get('TRANSPORTTYPE')),
        mode = /^(SEA|LAUT|OCEAN|MARITIME)$/.test(modeKey) || (!modeKey && (get('SHIP') || get('NAMA_KAPAL')))
          ? 'sea'
          : /^(ROAD|LAND|DARAT|TRUCK|TRUCKING|GROUND)$/.test(modeKey)
            ? 'road'
            : 'other';
      const ship = get('SHIP') || get('NAMA_KAPAL'),
        city = get('CITY'),
        origin = get('ORIGIN') || get('PORT_ORIGIN'),
        dest = get('DESTINATION') || get('PORT_DESTINATION') || city;
      const port = get('DESTINATION') || get('PORT_DESTINATION');
      const atd = date('ATD'),
        eta = date('ETA'),
        ata = date('ATA'),
        req = date('REQ_DATE').slice(0, 10),
        st = get('STATUS'),
        ful = get('FULFILLMENT'),
        ss = get('STATUS_SHIPMENT');
      const driver = get('DRIVER'),
        fleet = get('ARMADA'),
        carrier = get('CARRIER'),
        lc = get('LC') || get('NO_LC_HUB'),
        tpe = get('TYPE') || get('JENISARMADA');
      const external = get('EXTERNAL_ORDER') || get('EXTERNAL_ORDER_KEY'),
        container = get('CONTAINER_NO') || get('NO_CONTAINER') || get('NO._CONTAINER');
      let p = place(city),
        o = place(origin),
        d = place(port),
        match = mode === 'sea' ? d || p : p || d;
      let pt = match ? [match[3], match[2]] : null,
        recorded = false;
      if (mode==='sea' && (get('SHIP_LAT') || get('SHIP_LON') || get('SHIP_LNG'))) {
        const x=get('SHIP_LON') || get('SHIP_LNG'), y=get('SHIP_LAT');
        const lat=Number(y.replace(',','.')), lon=Number(x.replace(',','.'));
        if (x && y && /^[-+]?\d+(?:[.,]\d+)?$/.test(x) && /^[-+]?\d+(?:[.,]\d+)?$/.test(y) &&
            Math.abs(lat)<=90 && Math.abs(lon)<=180 && (lat || lon)) {
          pt=[lon,lat]; recorded=true;
        } else badCoords++;
      } else if (get('LAT') || get('LNG')) {
        const la = Number(get('LAT')),
          lo = Number(get('LNG'));
        if (get('LAT') && get('LNG') && la >= -19 && la <= 17 && lo >= 85 && lo <= 150) {
          pt = [lo, la];
          recorded = true;
        } else badCoords++;
      }
      const tz1 = zone(o?.[5]),
        tz2 = zone(d?.[5]),
        start = tz1 != null ? toTime(atd, tz1) : NaN,
        end = tz2 != null ? toTime(eta, tz2, 12) : NaN;
      const group =
        mode === 'sea' && ship && origin && port && atd && eta
          ? JSON.stringify([norm(ship), cityId(origin), cityId(dest), atd, eta, recorded ? pt : null])
          : JSON.stringify([
              mode,
              lc || '@' + id,
              cityId(dest),
              atd,
              eta,
              norm(ship || fleet),
              lc ? '' : id,
              recorded ? pt : null,
            ]);
      let cbm = !get('CBM_QUALITY') || norm(get('CBM_QUALITY')) === 'VALID' ? decimal(get('CBM')) : null;
      if (!cbm) missing++;
      const closed = ['CLOSE SHIPMENT', 'CLOSED', 'SELESAI', 'DELIVERED'].includes(norm(ss));
      const row = {
        id,
        key: get('ORDER_KEY'), external, container,
        lc,
        ship,
        city,
        origin,
        dest,
        mode,
        port,
        driver,
        fleet,
        carrier,
        tpe,
        atd,
        eta,
        ata,
        req,
        st,
        ful,
        ss,
        pt,
        recorded,
        tz1,
        tz2,
        start,
        end,
        group,
        cbm,
        closed,
        area: match?.[5] || '',
        originPt: o ? [o[3], o[2]] : null,
        position: get('POSITION'),
        poo: date('POO'),
        etd: date('ETD'),
        door: date('DOORING'),
        positionTime: get('POSITION_TIME'),
        sourceDate: get('UPDATED_AT'),
      };
      // Pre-normalize the five fields once in the CSV worker. Never concatenate
      // values without a separator: a hit must belong to a single identifier.
      row.token='|'+[row.key,external,lc,ship,container].join('|').normalize('NFKC').toUpperCase().replace(/[\s\u200B\uFEFF-]+/g,'')+'|';
      row.by = ship || driver || fleet || carrier || '';
      row.search = norm(
        [id, row.key, external, container, lc, ship, city, origin, dest, driver, fleet, carrier, tpe, st, ful, ss, row.area].join(
          ' ',
        ),
      );
      rows.push(row);
      if (mode === 'sea') {
        let v = seenVoyage.get(group);
        if (!v) seenVoyage.set(group, (v = { allClosed: true, ata: '' }));
        if (!closed) v.allClosed = false;
        if (ata && (!v.ata || toTime(ata, tz2 || 7) < toTime(v.ata, tz2 || 7))) v.ata = ata;
      }
    }
    for (const r of rows) {
      if (r.mode === 'sea') {
        let v = seenVoyage.get(r.group);
        r.voyageClosed = v.allClosed;
        r.firstAta = v.ata;
      }
    }
    return {
      rows,
      meta: {
        hasExternal: rows.some(r=>!!r.external),
        hasContainer: rows.some(r=>!!r.container),
        invalidDate,
        badCoords,
        missing,
        legacy: !h.includes('MODE') && !h.includes('TRANSPORTTYPE'),
        unmapped: rows.filter((r) => !r.pt).length,
      },
    };
  }
  function state(r, now) {
    if (r.mode === 'sea') {
      if (r.firstAta || r.voyageClosed) return 'done';
      if (Number.isFinite(r.start) && r.start > now) return 'wait';
      if (r.atd && r.eta && r.end <= r.start) return 'unknown';
      if (r.start <= now && now > r.end) return 'late';
      if (r.start <= now) return 'move';
      if (r.etd || r.poo) return 'wait';
      return 'unknown';
    }
    if (/^(IN TRANSIT|DALAM PERJALANAN|ON DELIVERY|BERANGKAT)$/.test(norm(r.st))) return 'move';
    if (/^(TERKIRIM|DELIVERED|SELESAI)$/.test(norm(r.ful || r.st))) return 'sent';
    if (/^(BELUM TERKIRIM|PROSES PENYIAPAN|MENUNGGU|PLAN|STAGED)$/.test(norm(r.ful || r.st))) return 'wait';
    return 'unknown';
  }
  function group(rows, now) {
    let map = new Map(),
      total = zero(),
      active = new Set(),
      vehicles = new Set(),
      daily = new Map();
    for (const r of rows) {
      const status = state(r, now);
      const k = r.mode === 'sea' ? r.group : r.group + '|' + status;
      let g = map.get(k);
      if (!g) map.set(k, (g = { key: k, r, rows: [], status, vol: zero(), index: map.size }));
      g.rows.push(r);
      add(g.vol, r.cbm);
      add(total, r.cbm);
      const act = r.mode === 'sea' && ['move', 'late'].includes(status) && r.ship,
        vehicle = r.mode === 'road' && r.fleet;
      if (act) active.add(norm(r.ship));
      if (vehicle) vehicles.add(norm(r.fleet));
      if (r.req) {
        let d = daily.get(r.req);
        if (!d) daily.set(r.req, (d = { n: 0, vol: zero(), s: new Set(), v: new Set() }));
        d.n++;
        add(d.vol, r.cbm);
        if (act) d.s.add(norm(r.ship));
        if (vehicle) d.v.add(norm(r.fleet));
      }
    }
    return { groups: [...map.values()], total, active: active.size, vehicles: vehicles.size, daily };
  }
  return { csv, parse, state, group, add, zero, decimal, format, isoDate, toTime, citykey, norm };
}
if (typeof module !== 'undefined') module.exports = DataEngine();
