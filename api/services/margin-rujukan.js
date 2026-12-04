'use strict';
// Harga Cadangan Belian PO (ladang) dan Jualan PO (borong) daripada margin rujukan (data/processed/margin-rujukan.json,
// ditulis oleh npm run margin:ambil daripada Google Drive) dan harga AMI minggu terkini (cache DB Harga).
const fs = require('node:fs');
const path = require('node:path');
const util = require('./util-rangkaian.js');
const kira = require('./harga-db-kira.js');
const M = require('./margin-kira.js');
const pemetaanPo = require('./pemetaan-po.js');
const DATA_DIR = require('./laluan-data.js');

const laluan = () => process.env.MARGIN_RUJUKAN_FILE || path.join(DATA_DIR, 'margin-rujukan.json');
let memo = null;
function bacaCache() {
  const f = laluan();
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
}
// Unjuran SISDA (npm run sisda:ambil): data/processed/sisda-unjuran.json
const laluanSisda = () => process.env.SISDA_FILE || path.join(DATA_DIR, 'sisda-unjuran.json');
let memoS = null;
function bacaSisda() {
  const f = laluanSisda();
  let mtime = 0;
  try {
    mtime = fs.statSync(f).mtimeMs;
  } catch {
    return null;
  }
  if (memoS && memoS.f === f && memoS.mtime === mtime) return memoS.data;
  const data = util.bacaJson(f);
  memoS = { f, mtime, data };
  return data;
}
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
const RE_TEKS = /^[\p{L}\p{N} .,()&'/\-[\]]{1,100}$/u;
function sahkanParam(sp) {
  const kenal = new Set(['po', 'variety']);
  for (const k of sp.keys())
    if (!kenal.has(k)) return { ralat: 'Parameter tidak dikenali: ' + k.slice(0, 30) };
  const po = sp.get('po');
  const pem = pemetaanPo.muat();
  if (!po || !pem.ikutId[po]) return { ralat: 'Parameter po tidak sah' };
  const variety = sp.get('variety');
  if (!variety || !RE_TEKS.test(variety)) return { ralat: 'Parameter variety tidak sah' };
  return { nilai: { po, variety: kira.normNama(variety) } };
}
// hargaDb = modul harga-db.js (untuk jawabHarga); hc = cache DB Harga.
function jawab(c, { po, variety }, { hargaDb, hc }) {
  const pem = pemetaanPo.muat();
  const p = pem.ikutId[po];
  const aras = p.utama ? 'po' : 'po_tambahan';
  const harga = (peringkat) => {
    if (!hc || !hc.ringkas) return null;
    const r = hargaDb.jawabHarga(hc, { peringkat, aras, po, variety, arah: 'dua' });
    const b = (r.baris || []).find((x) => x.po === po && x.harga != null);
    return b ? { harga: b.harga, minggu: b.minggu || null, unit: b.unit } : null;
  };
  const ld = harga('LADANG'),
    br = harga('BORONG');
  const pad = c.padanan[M.norm(variety)] || null;
  const cad = pad
    ? M.kiraCadangan(
        c.rekod,
        { ladang: ld && ld.harga, borong: br && br.harga },
        { kunci: pad.kunci, pasangan: p.pasangan, negeriPO: p.negeriSemua },
      )
    : {
        belian: null,
        jualan: null,
        nota: ['Varieti ini tiada dalam fail margin rujukan (tiada padanan nama).'],
      };
  return {
    versi: 1,
    po,
    poNama: p.nama,
    variety,
    padanan: pad,
    harga: { ladang: ld, borong: br },
    unjuran: unjuranSisda(
      p.negeri,
      variety,
      String(
        ((ld && ld.minggu) || (br && br.minggu) || {}).akhir ||
          (hc && hc.meta && hc.meta.tarikhTerkini) ||
          '',
      ).slice(0, 7) || null,
    ),
    minDaerah: M.MIN_DAERAH,
    belian: cad.belian,
    jualan: cad.jualan,
    nota: cad.nota,
    sumber: c.sumber,
    tahunData: c.tahun,
  };
}
module.exports = { bacaCache, sahkanParam, jawab, laluan };
