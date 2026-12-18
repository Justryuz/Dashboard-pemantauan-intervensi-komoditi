'use strict';
// /api/margin (versi 2): Harga Cadangan Belian PO (ladang) dan Jualan PO (borong).
//  - AMI Borong: ami-mingguan.json (Power BI Master). Pemetaan: data/processed/master-ami-borong.json (npm run master:ambil; jadual Master, FIS Version 2.1)
//  - Margin (%): data/processed/margin-rujukan.json (npm run margin:ambil; folder Drive "Jadual Rujukan Margin")
//  - Varieti -> Margin Jenis Komoditi: jadual 'mapping komoditi ami-fis' (disimpan dalam cache Master)
// Unjuran SISDA (kad berasingan) masih menggunakan bulan data DB Harga.
const fs = require('node:fs');
const path = require('node:path');
const util = require('./util-rangkaian.js');
const kira = require('./harga-db-kira.js');
const M = require('./margin-kira.js');
const MA = require('./master-ami.js');
const pemetaanPo = require('./pemetaan-po.js');
const DATA_DIR = require('./laluan-data.js');

const laluan = () => process.env.MARGIN_RUJUKAN_FILE || path.join(DATA_DIR, 'margin-rujukan.json');
const laluanMaster = () =>
  process.env.MASTER_AMI_FILE || path.join(DATA_DIR, 'master-ami-borong.json');
const laluanSisda = () => process.env.SISDA_FILE || path.join(DATA_DIR, 'sisda-unjuran.json');
// Baca JSON dengan memo mtime (fail dikemas kini oleh skrip luar talian tanpa mulakan semula pelayan).
function pembaca(laluanFn) {
  let memo = null;
  return () => {
    const f = laluanFn();
    let mtime = 0;
    try {
      mtime = fs.statSync(f).mtimeMs;
    } catch {
      return null;
    }
    if (memo && memo.f === f && memo.mtime === mtime) return memo.data;
    const data = util.bacaJson(f);
    memo = { f, mtime, data };
    return data;
  };
}
const bacaMingguan = pembaca(
  () => process.env.AMI_MINGGUAN_FILE || path.join(DATA_DIR, 'ami-mingguan.json'),
);

function purataMingguan(baris, peringkat) {
  const unit = new Map();
  for (const r of baris) {
    if (r.peringkat !== peringkat || !Number.isFinite(r.jumlah) || !(r.n > 0)) continue;
    const u = unit.get(r.unit) || { jumlah: 0, n: 0, unit: r.unit, po: new Set() };
    u.jumlah += r.jumlah;
    u.n += r.n;
    u.po.add(r.po);
    unit.set(r.unit, u);
  }
  const [u] = [...unit.values()].sort((a, b) => b.n - a.n);
  return u ? { harga: M.rm2(u.jumlah / u.n), n: u.n, unit: u.unit, bilPo: u.po.size } : null;
}

function namaPo(p) {
  return [p.fisNama, ...(p.fisGabungan || [])].map(M.norm);
}

// Kad semasa hanya untuk PO. Cadangan mengekalkan sandaran lokasi dalam minggu yang sama.
function hargaMingguan({ po, variety }, cache = bacaMingguan()) {
  if (!cache?.minggu || !Array.isArray(cache.baris)) return null;
  const nama = new Set(namaPo(pemetaanPo.muat().ikutId[po]));
  const pilihan = new Set([].concat(variety).map(M.norm));
  const baris = cache.baris.filter((r) => nama.has(r.po) && pilihan.has(r.variety));
  return {
    minggu: cache.minggu,
    ladang: purataMingguan(baris, 'LADANG'),
    borong: purataMingguan(baris, 'BORONG'),
  };
}

function asasMingguan(po, varieti, cache) {
  const kad = hargaMingguan({ po, variety: varieti }, cache);
  if (!kad) return null;
  if (kad.borong) return { ...kad.borong, minggu: kad.minggu, aras: 'po' };
  const pem = pemetaanPo.muat();
  const negeri = pem.ikutId[po].negeriSemua;
  const nama = new Set(
    pem.po.filter((p) => p.negeriSemua.some((n) => negeri.includes(n))).flatMap(namaPo),
  );
  const pilihan = new Set([].concat(varieti).map(M.norm));
  const calon = cache.baris.filter((r) => pilihan.has(r.variety));
  const tempatan = purataMingguan(
    calon.filter((r) => nama.has(r.po)),
    'BORONG',
  );
  const harga = tempatan || purataMingguan(calon, 'BORONG');
  return harga ? { ...harga, minggu: kad.minggu, aras: tempatan ? 'negeri' : 'kebangsaan' } : null;
}

const bacaCache = pembaca(laluan);
const bacaMaster = pembaca(laluanMaster);
const bacaSisda = pembaca(laluanSisda);

const bulanSeterus = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};
// Harga unjuran SISDA satu bulan selepas bulan data AMI terkini, aras negeri PO, bagi ladang/borong/runcit.
function unjuranSisda(negeri, variety, bulanAmi) {
  const sd = bacaSisda();
  if (!sd || !bulanAmi) return { bulan: bulanAmi ? bulanSeterus(bulanAmi) : null, ada: false };
  const bulan = bulanSeterus(bulanAmi);
  const ambil = (pr) => {
    const x = (sd.siri[pr + '|' + negeri + '|' + variety] || {})[bulan];
    return x ? { harga: x.h, mape: x.mape } : null;
  };
  const o = {
    bulan,
    negeri,
    ladang: ambil('LADANG'),
    borong: ambil('BORONG'),
    runcit: ambil('RUNCIT'),
  };
  o.ada = !!(o.ladang || o.borong || o.runcit);
  o.dijana = sd.sumber && sd.sumber.dijana;
  o.bulanAkhirData = sd.bulanAkhir;
  return o;
}
const katalog = require('../../config/komoditi-diliputi.json').pasangan;
const RE_TEKS = /^[\p{L}\p{N} .,()&'/\-[\]]{1,100}$/u;
function sahkanParam(sp) {
  const kenal = new Set(['po', 'variety', 'jenis', 'negeri', 'daerah']);
  for (const k of sp.keys())
    if (!kenal.has(k)) return { ralat: 'Parameter tidak dikenali: ' + k.slice(0, 30) };
  const po = sp.get('po');
  const pem = pemetaanPo.muat();
  if (!po || !Object.hasOwn(pem.ikutId, po)) return { ralat: 'Parameter po tidak sah' };
  const variety = sp.get('variety');
  if (!variety || !RE_TEKS.test(variety)) return { ralat: 'Parameter variety tidak sah' };
  const nilai = { po, variety: kira.normNama(variety) };
  for (const k of ['jenis', 'negeri', 'daerah']) {
    if (!sp.has(k)) continue;
    if (!RE_TEKS.test(sp.get(k))) return { ralat: 'Parameter ' + k + ' tidak sah' };
    nilai[k] = M.norm(sp.get(k));
  }
  if (nilai.variety === 'SEMUA' && !nilai.jenis) return { ralat: 'Pilih jenis komoditi' };
  return { nilai };
}

// c = cache margin rujukan (v2); mst = cache Master (lalai: bacaMaster()); hargaDb/hc untuk bulan unjuran SISDA.
function jawab(
  c,
  { po, variety, jenis, negeri, daerah },
  { hargaDb, hc, mst = bacaMaster(), mingguan = bacaMingguan() } = {},
) {
  const pem = pemetaanPo.muat();
  const p = pem.ikutId[po];
  const semua = M.norm(variety) === 'SEMUA';
  const kod = M.norm(jenis || katalog.find((x) => x.variety === variety)?.jenis);
  const jenisRujukan = kod === 'KUBIS' ? 'KUBIS BULAT' : kod;
  const pilihan = {
    jenis: jenisRujukan,
    mjk: semua ? null : MA.mjkUntuk(mst, variety),
    negeri: negeri ? M.normNegeri(negeri, daerah || '') : '',
    daerah: daerah ? pemetaanPo.normDaerahDb(daerah, pem.konfig.alias?.daerahDb) : '',
  };
  // Bulan unjuran: bulan data DB Harga minggu terkini (seperti kad harga semasa)
  const bulanDb = (() => {
    if (semua || !hargaDb || !hc || !hc.ringkas) return null;
    const aras = p.utama ? 'po' : 'po_tambahan';
    for (const peringkat of ['LADANG', 'BORONG']) {
      const r = hargaDb.jawabHarga(hc, { peringkat, aras, po, variety, arah: 'dua' });
      const b = (r.baris || []).find((x) => x.po === po && x.harga != null);
      if (b && b.minggu && b.minggu.akhir) return String(b.minggu.akhir).slice(0, 7);
    }
    return String((hc.meta && hc.meta.tarikhTerkini) || '').slice(0, 7) || null;
  })();
  const nota = [];
  const mjk = semua ? 'Semua (' + kod + ')' : pilihan.mjk;
  const varieti = semua ? katalog.filter((x) => x.jenis === kod).map((x) => x.variety) : variety;
  const ami = asasMingguan(po, varieti, mingguan);
  if (!mst) nota.push('Pemetaan varieti AMI-FIS belum tersedia.');
  let cad = { jualan: null, belian: null, marginKasar: null, nota: [] };
  const margin = {};
  if (!mjk)
    nota.push('Varieti ini tiada dalam jadual mapping komoditi AMI-FIS (Margin Jenis Komoditi).');
  else {
    const psi = (c.disemak || []).some((r) => M.padanMargin(r, pilihan));
    for (const k of Object.keys(M.MARGIN)) margin[k] = M.pilihMargin(c.rekod || [], k, pilihan);
    if (!Object.values(margin).some(Boolean))
      nota.push(`Tiada margin rujukan bagi "${mjk}" dalam jadual Median / Min Max Margin.`);
    cad = M.kiraCadanganMaster({ ami: ami && ami.harga, margin, psi });
  }
  if (ami && ami.aras !== 'po')
    nota.push(
      `Harga AMI Borong PO ini tiada pada minggu tersebut. Purata ${ami.aras === 'negeri' ? 'negeri PO' : 'kebangsaan'} digunakan.`,
    );
  return {
    versi: 2,
    po,
    poNama: p.nama,
    variety,
    mjk,
    harga: { amiBorong: ami },
    sebabJualan: cad.sebabJualan,
    jualan: cad.jualan,
    belian: cad.belian,
    marginKasar: cad.marginKasar,
    nota: [...nota, ...cad.nota],
    unjuran: semua ? null : unjuranSisda(p.negeri, variety, bulanDb),
    sumber: {
      master: mst ? mst.sumber : null,
      margin: c.sumber,
      tahunMargin: c.tahun,
    },
  };
}
module.exports = { hargaMingguan, bacaCache, bacaMaster, sahkanParam, jawab, laluan, laluanMaster };
