'use strict';
// Enjin tulen Cadangan Harga Belian PO (ladang) dan Jualan PO (borong). Tiada rangkaian; diuji dalam
// tests/api/margin-unit.js.
//
// Sumber:
//  - Margin (%) daripada folder Google Drive "Jadual Rujukan Margin": "Median Margin 2024-2026.csv" dan
//    "Min Max Margin 2024-2026.csv" (aras daerah, ikut Margin Jenis Komoditi). Nilai dalam PERATUS.
//  - AMI = purata harga AMI Borong minggu lengkap terkini yang ada data, jadual Master (Power BI FIS Version 2.1).
//
// Harga = asas × margin (%) / 100. Min, median dan maks memberi harga bawah, cadangan dan atas.
//  4. MARGIN KASAR (hanya formula utama): RM = jualan - belian; % = RM / belian x 100; amaran jika < 5%.

const MARGIN = {
  AB_FB: { label: 'Borong AMI_Borong FIS', teks: 'AMI Borong → FIS Borong' },
  FB_FL: { label: 'Borong FIS_Ladang FIS', teks: 'FIS Borong → FIS Ladang' },
  AB_AL: { label: 'Borong AMI_Ladang AMI', teks: 'AMI Borong → AMI Ladang' },
};
const FAIL_MEDIAN = 'Median Margin 2024-2026.csv';
const FAIL_MINMAKS = 'Min Max Margin 2024-2026.csv';
const AMBANG_MARGIN_KASAR = 5; // %

const norm = (s) =>
  String(s == null ? '' : s)
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
const rm2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const fin = (x) => typeof x === 'number' && Number.isFinite(x);

// CSV ringkas; sokong medan berpetikan "a,b".
function parseCsv(teks) {
  const baris = String(teks || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const pecah = (l) => {
    const o = [];
    let cur = '',
      q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') {
        if (q && l[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = !q;
      } else if (ch === ',' && !q) {
        o.push(cur);
        cur = '';
      } else cur += ch;
    }
    o.push(cur);
    return o;
  };
  if (!baris.length) return { kepala: [], baris: [] };
  return { kepala: pecah(baris[0]).map((s) => s.trim()), baris: baris.slice(1).map(pecah) };
}

// Negeri fail/Master (cth. "Selangor & Wilayah Persekutuan Kuala Lumpur & Putrajaya") -> negeri DB Harga.
function normNegeri(negeri, daerah) {
  const n = norm(negeri).replace(/\./g, '');
  const d = norm(daerah);
  if (d === 'LABUAN') return 'LABUAN';
  if (n.includes('SELANGOR') && /KUALA LUMPUR|PUTRAJAYA/.test(n)) {
    if (d === 'KUALA LUMPUR' || d === 'TITIWANGSA') return 'KUALA LUMPUR';
    if (d === 'PUTRAJAYA') return 'PUTRAJAYA';
    return 'SELANGOR';
  }
  const t = n.replace(/^(WP|WILAYAH PERSEKUTUAN)\s+/, '');
  if (t === 'N SEMBILAN') return 'NEGERI SEMBILAN';
  if (t === 'P PINANG') return 'PULAU PINANG';
  return t;
}

const angka = (s) => {
  const t = String(s == null ? '' : s).trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const median = (a) => {
  const s = [...a].filter(fin).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// ID fail daripada HTML https://drive.google.com/embeddedfolderview?id=<folder> -> { nama: id }.
function idFailFolder(html) {
  const out = {};
  const re =
    /<a href="https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\/[^"]*"[^>]*>[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const nama = m[2]
      .replace(/&amp;/g, '&')
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .trim();
    out[nama] = m[1];
  }
  return out;
}

const indeks = (kepala, nama) => kepala.findIndex((h) => norm(h) === norm(nama));
// Padankan Median dan Min Max bagi setiap bulan, komoditi dan daerah.
// Satu margin hanya disimpan jika Median, Min dan Max ketiga-tiganya ada; selainnya dilaporkan dalam
// `tidakLengkap`. Nilai disimpan seperti dalam fail (peratus); `luarJulat` ditanda jika Median di luar Min-Max.
// normDaerah(nama) -> nama DB Harga (pemetaan-po.normDaerahDb).
function gabungRujukan(med, mm, { normDaerah = norm, psi } = {}) {
  const kunciLajur = ['Tahun', 'Jenis Komoditi', 'Margin Jenis Komoditi', 'Negeri', 'Daerah'];
  if (psi || [med, mm].some((p) => indeks(p.kepala, 'Bulan') >= 0)) kunciLajur.push('Bulan');
  for (const [p, nm] of [
    [med, FAIL_MEDIAN],
    [mm, FAIL_MINMAKS],
    ...(psi ? [[psi, 'Semakan PSI.csv']] : []),
  ]) {
    const hilang = kunciLajur.filter((k) => indeks(p.kepala, k) < 0);
    if (hilang.length) throw new Error(`${nm}: lajur tiada (${hilang.join(', ')})`);
  }
  const kunci = (p, r) => {
    const v = kunciLajur.map((k) => String(r[indeks(p.kepala, k)] || '').trim());
    const daerah = normDaerah(v[4]);
    const tahunan = [v[0], norm(v[1]), norm(v[2]), normNegeri(v[3], v[4]), daerah].join('|');
    if (psi && v.some((x) => !x)) throw new Error('Kunci bulanan margin/PSI tidak lengkap');
    return { k: tahunan + '|' + norm(v[5] || ''), v };
  };
  // Bina semula daripada eksport PSI terkini. Tiada status manual disimpan antara import.
  const sekat = new Map();
  const dipadan = new Set();
  if (psi) {
    const i = indeks(psi.kepala, 'Perlu Semakan Borong FIS');
    if (i < 0) throw new Error('Semakan PSI.csv: lajur Perlu Semakan Borong FIS tiada');
    for (const r of psi.baris) {
      if (String(r[i]).trim() === '0') continue;
      const { k, v } = kunci(psi, r);
      sekat.set(k, {
        tahun: Number(v[0]),
        bulan: norm(v[5]),
        jenis: norm(v[1]),
        mjk: norm(v[2]),
        negeri: normNegeri(v[3], v[4]),
        daerah: normDaerah(v[4]),
      });
    }
  }
  const peta = new Map();
  const ambil = (p, r) => {
    const { k, v } = kunci(p, r);
    if (sekat.has(k)) dipadan.add(k);
    const tahun = Number(v[0]);
    if (!tahun || !v[2]) return null;
    if (!peta.has(k))
      peta.set(k, {
        bulan: norm(v[5] || ''),
        tahun,
        jenis: norm(v[1]),
        mjk: norm(v[2]),
        negeri: normNegeri(v[3], v[4]),
        daerah: normDaerah(v[4]),
        negeriAsal: v[3],
        daerahAsal: v[4],
        _psi: sekat.has(k),
        _m: {},
      });
    return peta.get(k);
  };
  const iMed = Object.fromEntries(
    Object.entries(MARGIN).map(([k, c]) => [k, indeks(med.kepala, `Median Margin ${c.label} (%)`)]),
  );
  const iMin = Object.fromEntries(
    Object.entries(MARGIN).map(([k, c]) => [k, indeks(mm.kepala, `Min Margin ${c.label} (%)`)]),
  );
  const iMax = Object.fromEntries(
    Object.entries(MARGIN).map(([k, c]) => [k, indeks(mm.kepala, `Max Margin ${c.label} (%)`)]),
  );
  for (const k of Object.keys(MARGIN)) {
    if (iMed[k] < 0)
      throw new Error(`${FAIL_MEDIAN}: lajur Median Margin ${MARGIN[k].label} (%) tiada`);
    if (iMin[k] < 0 || iMax[k] < 0)
      throw new Error(`${FAIL_MINMAKS}: lajur Min/Max Margin ${MARGIN[k].label} (%) tiada`);
  }
  med.baris.forEach((r) => {
    const o = ambil(med, r);
    if (!o) return;
    for (const k of Object.keys(MARGIN)) {
      const v = angka(r[iMed[k]]);
      if (v != null) (o._m[k] = o._m[k] || {}).median = v;
    }
  });
  mm.baris.forEach((r) => {
    const o = ambil(mm, r);
    if (!o) return;
    for (const k of Object.keys(MARGIN)) {
      const a = angka(r[iMin[k]]),
        b = angka(r[iMax[k]]);
      if (a != null) (o._m[k] = o._m[k] || {}).min = a;
      if (b != null) (o._m[k] = o._m[k] || {}).maks = b;
    }
  });
  const rekod = [];
  const tidakLengkap = [];
  for (const o of peta.values()) {
    const { _m, _psi, ...asas } = o;
    let ada = false;
    for (const [k, x] of Object.entries(_m)) {
      if (_psi && k !== 'AB_AL') continue;
      if (fin(x.median) && fin(x.min) && fin(x.maks)) {
        asas[k] = {
          median: x.median,
          min: x.min,
          maks: x.maks,
          luarJulat: x.median < x.min || x.median > x.maks,
        };
        ada = true;
      } else
        tidakLengkap.push({
          tahun: o.tahun,
          mjk: o.mjk,
          negeri: o.negeriAsal,
          daerah: o.daerahAsal,
          margin: k,
          ada: ['median', 'min', 'maks'].filter((y) => fin(x[y])),
        });
    }
    if (ada) rekod.push(asas);
  }
  rekod.sort(
    (a, b) => b.tahun - a.tahun || a.mjk.localeCompare(b.mjk) || a.daerah.localeCompare(b.daerah),
  );
  return {
    rekod,
    tidakLengkap,
    disemak: [...sekat.values()],
    semakanPSI: { ditanda: sekat.size, dipadan: dipadan.size },
  };
}

// Padanan tepat pada penapis yang dipilih. Semua tahun dan bulan dikumpulkan sekali.
function padanMargin(r, { jenis, mjk, negeri, daerah }) {
  return (
    (!jenis || r.jenis === jenis) &&
    (!mjk || r.mjk === mjk) &&
    (!negeri || r.negeri === negeri) &&
    (!daerah || r.daerah === daerah)
  );
}

function pilihMargin(rekod, k, pilihan) {
  const t = rekod.filter((r) => {
    const x = r[k];
    return x && [x.median, x.min, x.maks].every(fin) && padanMargin(r, pilihan);
  });
  if (!t.length) return null;
  return {
    margin: k,
    ...MARGIN[k],
    median: median(t.map((r) => r[k].median)),
    min: Math.min(...t.map((r) => r[k].min)),
    maks: Math.max(...t.map((r) => r[k].maks)),
    aras: pilihan.daerah ? 'daerah' : pilihan.negeri ? 'negeri' : 'kebangsaan',
    tahun: [...new Set(t.map((r) => r.tahun))].sort(),
    bilBulanan: t.length,
    bilDaerah: new Set(t.map((r) => r.negeri + '|' + r.daerah)).size,
    daerah: [...new Set(t.map((r) => r.daerahAsal))].sort(),
    luarJulat: t.some((r) => r[k].luarJulat),
  };
}

function tigaHarga(asas, m) {
  if (!m || ![asas, m.min, m.median, m.maks].every((x) => fin(x) && x > 0) || m.min > m.maks)
    return null;
  const harga = (p) => rm2((asas * p) / 100);
  return { cadangan: harga(m.median), bawah: harga(m.min), atas: harga(m.maks) };
}

function kiraCadanganMaster({ ami, margin = {}, psi = false }) {
  const out = { jualan: null, belian: null, marginKasar: null, nota: [] };
  const { AB_FB, FB_FL, AB_AL } = margin;
  const semakan = 'data Borong FIS sedang disemak PSI';
  const negatif = FB_FL?.median < 0;
  if (negatif)
    out.nota.push(
      'Margin negatif: jualan borong FIS di bawah harga belian. Sila semak dengan pusat operasi.',
    );
  if (!fin(ami) || ami <= 0) {
    out.nota.push('Tiada harga AMI Borong minggu lengkap terkini bagi pilihan ini.');
    return out;
  }
  function kad(asas, asasLabel, m) {
    const h = tigaHarga(asas, m);
    if (!h) return null;
    if (m.bilBulanan < 3)
      out.nota.push('Data margin terhad (' + m.teks + ', ' + m.bilBulanan + ' nilai bulanan)');
    if (m.luarJulat) out.nota.push('Amaran: Median margin ' + m.teks + ' di luar julat Min–Max.');
    return {
      ...h,
      asas,
      asasLabel,
      margin: m,
      formula: asasLabel + ' × margin ' + m.teks + ' ÷ 100',
    };
  }
  out.jualan = kad(ami, 'AMI Borong', AB_FB);
  if (!out.jualan) {
    out.sebabJualan = psi && !AB_FB ? semakan : 'Data tidak lengkap';
    out.nota.push('Jualan: ' + (AB_FB ? 'margin tidak sah' : out.sebabJualan));
  }
  const utama = out.jualan && kad(out.jualan.cadangan, 'Cadangan Jualan PO', FB_FL);
  if (!utama) {
    const sandaran = kad(ami, 'AMI Borong', AB_AL);
    if (sandaran) {
      const sebab = negatif
        ? 'margin FIS negatif'
        : psi && (!AB_FB || !FB_FL)
          ? semakan
          : 'FIS tiada data mencukupi';
      out.belian = { ...sandaran, formulaJenis: 'sandaran', sebabSandaran: '(' + sebab + ')' };
      out.nota.push('Margin kasar tidak dikira kerana belian guna sandaran AMI');
    } else out.nota.push('Belian: Data tidak lengkap');
    return out;
  }
  out.belian = { ...utama, formulaJenis: 'utama' };
  const rm = rm2(out.jualan.cadangan - utama.cadangan);
  const pct = utama.cadangan > 0 ? (rm / utama.cadangan) * 100 : null;
  const minimum = rm2(out.jualan.bawah - utama.atas);
  const amaran = rm < 0 || (pct !== null && pct < AMBANG_MARGIN_KASAR);
  out.marginKasar = { rm, pct: pct === null ? null : rm2(pct), minimum, amaran };
  if (amaran) out.nota.push('Margin tidak mencukupi');
  return out;
}

module.exports = {
  MARGIN,
  FAIL_MEDIAN,
  FAIL_MINMAKS,
  AMBANG_MARGIN_KASAR,
  norm,
  rm2,
  parseCsv,
  normNegeri,
  median,
  idFailFolder,
  gabungRujukan,
  pilihMargin,
  padanMargin,
  tigaHarga,
  kiraCadanganMaster,
};
