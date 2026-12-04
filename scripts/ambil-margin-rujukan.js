'use strict';
// Muat turun fail margin rujukan ("min max komoditi_2024-2026.csv") terus daripada Google Drive (pautan kongsi
// awam), bersihkan dan tulis data/processed/margin-rujukan.json untuk /api/margin.
// ID fail: MARGIN_RUJUKAN_DRIVE_ID (.env) atau lalai di bawah. Guna: npm run margin:ambil
const fs = require('node:fs');
const path = require('node:path');
const M = require('../api/services/margin-kira.js');
const pemetaanPo = require('../api/services/pemetaan-po.js');
const komoditi = require('../api/services/komoditi-diliputi.js');
const DATA_DIR = require('../api/services/laluan-data.js');
const ROOT = path.join(__dirname, '..');
try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch (_) {}
const ID_LALAI = '1nBJ5U2Y8KYSPL5vRNg4c912R7pV3XlrR';
const FAIL = process.env.MARGIN_RUJUKAN_FILE || path.join(DATA_DIR, 'margin-rujukan.json');

async function muatTurun(id) {
  const url = 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id);
  let r;
  for (let cuba = 0; ; cuba++) {
    try {
      r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      break;
    } catch (e) {
      if (cuba >= 2) throw new Error('Muat turun Google Drive gagal: ' + e.message);
      await new Promise((s) => setTimeout(s, 1500 * (cuba + 1)));
    }
  }
  const jenis = r.headers.get('content-type') || '';
  const cd = r.headers.get('content-disposition') || '';
  const teks = await r.text();
  if (/text\/html/i.test(jenis) || /^\s*</.test(teks))
    throw new Error(
      'Google Drive memulangkan halaman HTML (fail bukan awam atau perlu pengesahan); semak tetapan kongsi',
    );
  const nama = (cd.match(/filename\*?="?([^";]+)"?/i) || [])[1] || null;
  return { teks, nama: nama ? decodeURIComponent(nama) : null };
}

async function utama() {
  const id = process.env.MARGIN_RUJUKAN_DRIVE_ID || ID_LALAI;
  const { teks, nama } = await muatTurun(id);
  const parsed = M.parseCsv(teks);
  if (parsed.kepala.length < 11 || !/Tahun/i.test(parsed.kepala[0]))
    throw new Error('Format fail tidak dijangka: ' + parsed.kepala.slice(0, 4).join(', '));
  const pem = pemetaanPo.muat();
  const aliasDb = (pem.konfig.alias && pem.konfig.alias.daerahDb) || {};
  const { rekod, dikecualikan } = M.bersihkan(parsed, {
    normDaerah: (d) => pemetaanPo.normDaerahDb(d, aliasDb),
  });
  // Padanan varieti dashboard (senarai putih) -> nama varieti fail
  const namaFail = new Set(rekod.map((r) => r.varieti));
  const viaFis = new Map();
  try {
    const psi = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'config', 'psi-padanan-fis.json'), 'utf8'),
    );
    (psi.padanan || []).forEach((x) =>
      (x.fis || []).forEach((f) => viaFis.set(M.norm(f.varieti), M.norm(x.variety))),
    );
  } catch (_) {}
  const senarai = komoditi.muat();
  const padanan = {};
  const tiadaPadanan = [];
  for (const p of senarai.pasangan) {
    const m = M.padanVarieti(p.variety, namaFail, viaFis);
    if (m) padanan[M.norm(p.variety)] = m;
    else tiadaPadanan.push(p.variety);
  }
  const data = {
    versi: 1,
    sumber: {
      fail: nama || 'min max komoditi_2024-2026.csv',
      driveId: id,
      dimuatPada: new Date().toISOString(),
      unit: 'nisbah (bukan peratus): (harga A - harga B) / harga B',
      had: M.HAD,
    },
    bilangan: {
      baris: parsed.baris.length,
      rekod: rekod.length,
      dikecualikan: dikecualikan.length,
    },
    tahun: [...new Set(rekod.map((r) => r.tahun))].sort(),
    padanan,
    tiadaPadanan,
    dikecualikan,
    rekod,
  };
  fs.mkdirSync(path.dirname(FAIL), { recursive: true });
  fs.writeFileSync(FAIL, JSON.stringify(data));
  console.log(
    `Fail: ${data.sumber.fail}. Baris ${parsed.baris.length}, rekod sah ${rekod.length}, nilai dikecualikan ${dikecualikan.length}. ` +
      `Varieti dashboard dipadankan ${Object.keys(padanan).length}/${senarai.pasangan.length} (tiada: ${tiadaPadanan.length}).`,
  );
}
if (require.main === module)
  utama().catch((e) => {
    console.error('Gagal: ' + String((e && e.message) || e).slice(0, 300));
    process.exitCode = 1;
  });
module.exports = { muatTurun };
