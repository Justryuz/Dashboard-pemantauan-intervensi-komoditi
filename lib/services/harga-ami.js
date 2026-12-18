'use strict';
const { sambung } = require('./powerbi-master');
const kira = require('./harga-db-kira');
const pemetaan = require('./pemetaan-po');
const katalog = require('./komoditi-diliputi');
const { normNegeri, norm } = require('./margin-kira');

// Hadkan kepada Ahad terakhir yang sudah tamat di Malaysia dan diliputi oleh sumber.
function mingguLengkap(terkini, kini = new Date()) {
  const hari = 86400000;
  const semalam = Math.floor((kini.getTime() + 8 * 3600000) / hari) * hari - hari;
  const had = Math.min(semalam, Date.parse(terkini.slice(0, 10)));
  const ahad = had - new Date(had).getUTCDay() * hari;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  return { mula: iso(ahad - 6 * hari), akhir: iso(ahad) };
}

function varietiAmi(r) {
  const v = norm(r['Master[Varieti]']);
  const gred = norm(r['Master[Gred]'] || r['Master[Oldgrade]']);
  return v === 'TELUR AYAM' && /^[ABC]$/.test(gred) ? v + ' ' + gred : v;
}
const syarat = `TREATAS({"AMI"}, 'Master'[Jenis Data]),
 TREATAS({"LADANG","BORONG","RUNCIT"}, 'Master'[Peringkat]),
 TREATAS({"Disemak","Disahkan"}, 'Master'[Status])`;
const tarikh = (t) => 'DATE(' + t.split('-').map(Number).join(',') + ')';

function pertanyaan(mula, tamat, lokasi) {
  return `EVALUATE SUMMARIZECOLUMNS(
    'Master'[Tarikh], 'Master'[Pusat Operasi], 'Master'[Negeri], 'Master'[Daerah],
    'Master'[Jenis Komoditi], 'Master'[Varieti], 'Master'[Gred], 'Master'[Oldgrade], 'Master'[Peringkat], 'Master'[Unit],
    ${lokasi ? "'Master'[Lokasi]," : ''}
    ${syarat},
    FILTER(ALL('Master'[Tarikh]), 'Master'[Tarikh] >= ${tarikh(mula)} && 'Master'[Tarikh] < ${tarikh(tamat)}),
    "jumlah", SUM('Master'[Harga]), "n", COUNT('Master'[Harga]))`;
}

function kumpul(rows, hari, institusi, diambil) {
  const pem = pemetaan.muat();
  const alias = pem.konfig.alias?.daerahDb;
  const senarai = katalog.muat();
  const po = new Map();
  for (const p of pem.po)
    for (const nama of [p.fisNama, ...(p.fisGabungan || [])]) po.set(norm(nama), p.id);
  const grup = new Map();
  for (const r of rows) {
    const p = norm(r['Master[Peringkat]']);
    const t = r['Master[Tarikh]']?.slice(0, 10);
    const v = varietiAmi(r);
    const pas = senarai.padan(r['Master[Jenis Komoditi]'], v);
    const nb = r['[n]'],
      jumlah = r['[jumlah]'];
    if (!pas || !hari[p] || !kira.tarikhSah(t) || !(nb > 0) || !Number.isFinite(jumlah)) continue;
    const daerah = pemetaan.normDaerahDb(r['Master[Daerah]'], alias);
    const negeri = kira.normNegeri(normNegeri(r['Master[Negeri]'], daerah));
    const id = po.get(norm(r['Master[Pusat Operasi]'])) || null;
    const unit = norm(r['Master[Unit]']).replace(/^KILOGRAM$/, 'KG');
    const lokasi = norm(r['Master[Lokasi]']);
    const asas = [pas.commodity, pas.variety, negeri, daerah];
    diambil[p] += nb;
    function tambah(i) {
      const key = [p, t, ...asas, id, i, unit].join('|');
      let x = grup.get(key);
      if (!x) grup.set(key, (x = { p, t, asas, id, i, unit, jumlah: 0, n: 0 }));
      x.jumlah += jumlah;
      x.n += nb;
    }
    tambah(null);
    if (institusi[p] && lokasi && !lokasi.startsWith('TIADA MAKLUMAT')) tambah(lokasi);
  }
  for (const { p, t, asas, id, i, unit, jumlah, n } of grup.values()) {
    const h = i ? institusi[p] : hari[p];
    (h[t] ||= []).push([...asas, jumlah / n, n, unit, i, id]);
  }
}

async function ambil(tanya, sekarang = new Date()) {
  if (!tanya) ({ tanya } = await sambung(process.env));
  const [m] = await tanya(
    `EVALUATE SUMMARIZECOLUMNS(${syarat}, "akhir", MAX('Master'[Tarikh]))`,
    'Tarikh AMI',
  );
  const akhir = m?.['[akhir]']?.slice(0, 10);
  if (!akhir || !kira.tarikhSah(akhir)) throw new Error('Tarikh AMI tidak tersedia');
  const isnin = kira.isnin(akhir);
  const mula = kira.tambahHari(isnin, -84);
  const mulaLokasi = kira.tambahHari(isnin, -21);
  const hari = { LADANG: {}, BORONG: {}, RUNCIT: {} };
  const diambil = { LADANG: 0, BORONG: 0, RUNCIT: 0 };
  const lokasi = { BORONG: {}, RUNCIT: {} };
  for (let t = mula; t <= akhir; t = kira.tambahHari(t, 7)) {
    const rows = await tanya(pertanyaan(t, kira.tambahHari(t, 7), t >= mulaLokasi), 'AMI ' + t);
    if (rows.length >= 90000) throw new Error('Had pertanyaan AMI dicapai: ' + t);
    kumpul(rows, hari, lokasi, diambil);
  }
  for (const p of Object.keys(hari)) if (!diambil[p]) throw new Error('Tiada harga AMI ' + p);
  return {
    hari,
    diambil,
    institusi: { versi: 2, mula: mulaLokasi, disegarPada: sekarang.toISOString(), hari: lokasi },
  };
}
// Kedua-dua kad simulasi menggunakan rekod yang sama seperti senarai harga.
function kadMingguan(hari, tarikhTerkini, sekarang) {
  const minggu = mingguLengkap(
    kira.maksTarikh([tarikhTerkini.LADANG, tarikhTerkini.BORONG]),
    sekarang,
  );
  const pem = pemetaan.muat();
  const grup = new Map();
  for (const peringkat of ['LADANG', 'BORONG']) {
    for (const [t, rows] of Object.entries(hari[peringkat])) {
      if (t < minggu.mula || t > minggu.akhir) continue;
      for (const [, variety, , , harga, n, u, , id] of rows) {
        const p = pem.ikutId[id];
        if (!p) continue;
        const unit = u === 'KG' ? 'KILOGRAM' : u;
        const k = [peringkat, id, variety, unit].join('|');
        const x = grup.get(k) || { po: norm(p.fisNama), variety, peringkat, unit, jumlah: 0, n: 0 };
        x.jumlah += harga * n;
        x.n += n;
        grup.set(k, x);
      }
    }
  }
  return { minggu, baris: [...grup.values()] };
}
module.exports = { kadMingguan, mingguLengkap, ambil, kumpul, pertanyaan, varietiAmi };
