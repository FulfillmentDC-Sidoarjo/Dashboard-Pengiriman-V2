'use strict';
// Fictitious manifest, relative to the session start, never combined with imports.
function demoData(now) {
  const rows = [
    'ID ORDER_KEY LC CITY STATUS CBM REQ_DATE MODE DRIVER ARMADA TYPE CARRIER ORIGIN DESTINATION SHIP ATD ETA ATA ETD STATUS_SHIPMENT EXTERNAL_ORDER CONTAINER_NO SHIP_LAT SHIP_LON'.split(
      ' ',
    ),
  ];
  let n = 0,
    seed = 91017;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const at = (h) => new Date(now + Math.round(h * 3600000)).toISOString().slice(0, 16) + 'Z';
  const jobs = [
    ['KM Sagara Jaya', 'Surabaya', 'Makassar', 0.52, 86],
    ['B 9271 KXA', 'Jakarta', 'Bandung', 'Dalam perjalanan', 24],
    ['KM Nusa Indah', 'Jakarta', 'Batam', 1.12, 63],
    ['KM Laut Biru', 'Surabaya', 'Balikpapan', 0.75, 57],
    ['L 8152 FZ', 'Surabaya', 'Denpasar', 'Terkirim', 19],
    ['KM Aruna', 'Jakarta', 'Pontianak', 0.48, 75],
    ['B 7403 TR', 'Jakarta', 'Palembang', 'Menunggu', 21],
    ['KM Selat Mas', 'Makassar', 'Ambon', 0.55, 92],
    ['H 8260 BK', 'Semarang', 'Surabaya', 'Dalam perjalanan', 32],
    ['KM Bintang Laut', 'Surabaya', 'Banjarmasin', 0.66, 52],
    ['KT 8224 KM', 'Balikpapan', 'Samarinda', 'Terkirim', 26],
    ['KM Merah Putih', 'Makassar', 'Manado', 0.45, 77],
    ['BA 8309 RN', 'Pekanbaru', 'Padang', 'Terkirim', 21],
    ['KM Cakrawala', 'Jakarta', 'Medan', 0.91, 56],
    ['KB 9356 LP', 'Singkawang', 'Pontianak', 'Menunggu', 16],
    ['KM Dharma Raya', 'Surabaya', 'Kupang', 0.66, 42],
    ['DD 8423 KE', 'Makassar', 'Kendari', 'Terkirim', 22],
    ['N 8254 EU', 'Malang', 'Semarang', 'Menunggu', 27],
    ['DB 8793 AD', 'Bitung', 'Manado', 'Dalam perjalanan', 26],
    ['KM Lintas Bahari', 'Makassar', 'Ternate', 1.08, 36],
    ['B 9705 ZC', 'Bekasi', 'Jakarta', 'Terkirim', 33],
    ['BM 8732 PY', 'Medan', 'Pekanbaru', 'Dalam perjalanan', 19],
    ['KM Pesisir', 'Semarang', 'Bengkulu', 0.77, 38],
    ['DH 8875 QT', 'Atambua', 'Kupang', 'Menunggu', 24],
    ['KM Samudra', 'Jakarta', 'Semarang', 0.51, 51],
    ['KM Tirta', 'Surabaya', 'Palu', 1.66, 51],
    ['KM Kencana', 'Surabaya', 'Makassar', -0.25, 36],
    ['KM Sinar Timur', 'Surabaya', 'Ambon', 1.3, 28],
    ['DA 7410 TM', 'Banjarbaru', 'Banjarmasin', 'Terkirim', 28],
    ['KM Samudra', 'Surabaya', 'Batam', 1.78, 41],
  ];
  const drivers = [
    'Andi Putra',
    'Raka Surya',
    'Bayu Pradana',
    'Arif Wijaya',
    'Teguh Hadi',
    'Rizal Ardi',
    'Fajar Adi',
    'Yudi Saputra',
    'Bima Putra',
    'Adi Wijaya',
    'Rian Putra',
    'Deni Pratama',
    'Agus Jaya',
    'Surya Budi',
    'Eko Hadi',
    'Ilham Aji',
  ];
  jobs.forEach(([name, from, to, x, count], j) => {
    const sea = typeof x === 'number',
      h = 56 + (j % 4) * 16,
      end = sea && x > 1.2;
    const begin = sea ? at(-h * x) : '',
      finish = sea ? at(h * (1 - x)) : '';
    const status = sea ? (end ? 'Terkirim' : x < 0 ? 'Menunggu' : 'Dalam perjalanan') : x;
    for (let i = 0; i < count; i++) {
      const span = (j % 9) + 3,
        age = Math.min(13, Math.floor(rand() * span + (end ? 6 : 0) + Math.max(0, (j % 4) - 1)));
      const date = new Date(now + 25200000 - age * 86400000).toISOString().slice(0, 10);
      n++;
      rows.push([
        String(n),
        'ORD-' + String(260000 + n),
        'LC-' + (32840 + j),
        to,
        status,
        (0.35 + rand() * 4.7).toFixed(3),
        date,
        sea ? 'SEA' : 'ROAD',
        sea ? '' : drivers[j % drivers.length],
        sea ? '' : name,
        sea ? (j % 2 ? 'CONT-20' : 'CONT-40') : 'CDD Box',
        sea ? 'Bahari Nusantara' : 'Lintas Logistik',
        from,
        to,
        sea ? name : '',
        sea && x > 0 ? begin : '',
        finish,
        end ? at(h * (1 - x) + 1) : '',
        begin,
        sea ? (end ? 'Close Shipment' : x > 0 ? 'On Shipment' : 'Menunggu') : '',
        'EXT-'+String(850000+n), sea ? 'DEMU'+String(1210000+j) : '',
        j===3 ? '-3.816' : '', j===3 ? '116.82' : '',
      ]);
    }
  });
  return rows;
}
if (typeof module !== 'undefined') module.exports = demoData;
