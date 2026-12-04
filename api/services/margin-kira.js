'use strict';
// Enjin tulen Margin Rujukan (fail "min max komoditi_2024-2026.csv", Google Drive) untuk Harga Cadangan
// Belian PO (ladang) dan Jualan PO (borong). Tiada rangkaian; diuji dalam tests/api/margin-unit.js.
//
// Nisbah (bukan peratus) = (harga A - harga B) / harga B:
//   LL = Ladang AMI vs Ladang FIS   (harga ladang pasaran berbanding harga belian FAMA)
//   BL = Borong AMI vs Ladang FIS   (harga borong pasaran berbanding harga belian FAMA)
//   BF = Borong FIS vs Ladang FIS   (harga jualan FAMA berbanding harga belian FAMA)
// Belian PO  = Ladang AMI / (1 + LL); sandaran Borong AMI / (1 + BL).
// Jualan PO  = titik tengah belian x (1 + BF); sandaran titik tengah belian x (1 + BL).

const NISBAH = {
  LL: { min: 5, maks: 6, label: 'Ladang AMI / Ladang FIS' },
  BL: { min: 7, maks: 8, label: 'Borong AMI / Ladang FIS' },
  BF: { min: 9, maks: 10, label: 'Borong FIS / Ladang FIS' },
};
// Julat nisbah yang diterima (nilai di luar dikecualikan sebagai pelik; dipersetujui pengguna).
const HAD = { min: -0.8, maks: 3.0 };

const norm = (s) =>
  String(s == null ? '' : s)
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

// CSV ringkas (tiada petikan berbilang baris dalam fail sumber); sokong medan berpetikan "a,b".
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

// Negeri fail (cth. "Selangor & Wilayah Persekutuan Kuala Lumpur & Putrajaya") -> negeri DB Harga, ikut daerah.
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

// Bersihkan baris CSV kepada rekod. Pasangan min/maks yang tidak lengkap, min > maks, atau di luar HAD
// dikecualikan (dilaporkan dalam `dikecualikan`, tidak dipadam daripada sumber).
// normDaerah(nama) -> nama DB Harga (pemetaan-po.normDaerahDb).
function bersihkan(parsed, { normDaerah = norm, had = HAD } = {}) {
  const rekod = [];
  const dikecualikan = [];
  parsed.baris.forEach((r, i) => {
    const tahun = Number(String(r[0] || '').trim());
    const jenis = norm(r[1]);
    const varieti = norm(r[2]);
    if (!tahun || !varieti) return;
    const negeriAsal = String(r[3] || '').trim();
    const daerahAsal = String(r[4] || '').trim();
    const o = {
      baris: i + 2,
      tahun,
      jenis,
      varieti,
      negeri: normNegeri(negeriAsal, daerahAsal),
      daerah: normDaerah(daerahAsal),
      negeriAsal,
      daerahAsal,
    };
    let ada = false;
    for (const [k, c] of Object.entries(NISBAH)) {
      const mn = angka(r[c.min]),
        mx = angka(r[c.maks]);
      if (mn == null && mx == null) continue;
      let sebab = null;
      if (mn == null || mx == null) sebab = 'hanya satu daripada min/maks';
      else if (mn > mx) sebab = 'min > maks';
      else if (mn < had.min || mx > had.maks) sebab = `di luar julat ${had.min} hingga ${had.maks}`;
      if (sebab) {
        dikecualikan.push({
          baris: o.baris,
          tahun,
          varieti,
          negeri: negeriAsal,
          daerah: daerahAsal,
          nisbah: c.label,
          min: mn,
          maks: mx,
          sebab,
        });
        continue;
      }
      o[k] = { min: mn, maks: mx };
      ada = true;
    }
    if (ada) rekod.push(o);
  });
  return { rekod, dikecualikan };
}

// Padankan varieti dashboard (DB Harga) kepada nama varieti fail. Keutamaan:
//  tepat > melalui nama FIS (config/psi-padanan-fis.json) > tanpa '/' > awalan terpanjang (cth. "CILI" bagi
//  "CILI HIJAU (IMPORT)"; awalan satu perkataan = padanan jenis umum).
function padanVarieti(variety, namaFail, viaFis = new Map()) {
  const v = norm(variety);
  const set = namaFail instanceof Set ? namaFail : new Set(namaFail);
  if (set.has(v)) return { kunci: v, tahap: 'tepat' };
  for (const [fis, db] of viaFis) if (db === v && set.has(fis)) return { kunci: fis, tahap: 'FIS' };
  const tanpaGaris = (s) =>
    s
      .replace(/\s*\/\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  for (const n of set) if (tanpaGaris(n) === tanpaGaris(v)) return { kunci: n, tahap: 'tepat' };
  let best = null;
  for (const n of set) {
    const a = tanpaGaris(n);
    const b = tanpaGaris(v);
    if ((b.startsWith(a + ' ') || b.startsWith(a + '(')) && (!best || a.length > best.length))
      best = n;
  }
  if (best) return { kunci: best, tahap: best.includes(' ') ? 'awalan' : 'jenis umum' };
  return null;
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Tahap rujukan: daerah seliaan PO (data PO sendiri, >= 1 daerah) -> negeri PO -> kebangsaan (median
// memerlukan sekurang-kurangnya MIN_DAERAH daerah). Pada setiap tahap, tahun terkini yang memenuhi syarat dipilih.
const MIN_DAERAH = 2; // diturunkan daripada 3 atas permintaan pengguna (liputan jualan)
function pilihRujukan(rekod, syarat, { kunci, pasangan, negeriPO }, minDaerah = MIN_DAERAH) {
  const calon = rekod.filter((r) => r.varieti === kunci && syarat(r));
  const tahap = [
    ['daerah', (r) => pasangan.some((p) => p.negeri === r.negeri && p.daerah === r.daerah), 1],
    ['negeri', (r) => negeriPO.includes(r.negeri), minDaerah],
    ['kebangsaan', () => true, minDaerah],
  ];
  const kurang = [];
  for (const [nama, f, min] of tahap) {
    const rr = calon.filter(f);
    const tahunSenarai = [...new Set(rr.map((r) => r.tahun))].sort((x, y) => y - x);
    for (const tahun of tahunSenarai) {
      const t = rr.filter((r) => r.tahun === tahun);
      const bil = new Set(t.map((r) => r.negeri + '|' + r.daerah)).size;
      if (bil >= min)
        return {
          baris: t,
          tahap: nama,
          tahun,
          bilDaerah: bil,
          daerah: [...new Set(t.map((r) => r.daerahAsal))].sort(),
          kurang,
        };
      kurang.push(`${nama} ${tahun}: ${bil} daerah`);
    }
  }
  return { baris: null, kurang };
}
// Julat satu nisbah (median min dan median maks) bagi satu set baris.
function julatDaripada(baris, k) {
  return {
    nisbah: k,
    label: NISBAH[k].label,
    min: median(baris.map((r) => r[k].min)),
    maks: median(baris.map((r) => r[k].maks)),
  };
}

const rm2 = (x) => Math.round(x * 100) / 100;
const fin = (x) => typeof x === 'number' && Number.isFinite(x);

// Cadangan belian/jualan dengan nisbah BERPASANGAN: belian dan jualan dikira daripada baris yang sama (daerah dan
// tahun sama) supaya hubungan belian-jualan konsisten. Bagi setiap baris dengan nisbah asas X (LL atau BL) dan BF:
//   belian = harga asas / (1 + X)            (bawah guna X maks, atas guna X min)
//   jualan = harga asas x (1 + BF) / (1 + X) (bawah = BF min / X maks, atas = BF maks / X min)
// Median merentas daerah rujukan. Tiada baris berpasangan mencukupi: belian sahaja (baris X), jualan tiada.
// harga = {ladang, borong}; opsi = {kunci, pasangan, negeriPO}.
function kiraCadangan(rekod, harga, opsi, cfg = {}) {
  const minDaerah = cfg.minDaerah || MIN_DAERAH;
  const { ladang, borong } = harga;
  const out = { belian: null, jualan: null, nota: [], asas: null };
  const cuba = [];
  if (fin(ladang))
    cuba.push({ X: 'LL', harga: ladang, sumber: 'Harga Ladang AMI', sandaran: false });
  if (fin(borong))
    cuba.push({ X: 'BL', harga: borong, sumber: 'Harga Borong AMI', sandaran: true });
  if (!cuba.length) {
    out.nota.push('Belian: tiada harga ladang atau borong AMI minggu terkini.');
    return out;
  }
  const sebabKurang = [];
  let pilih = null;
  for (const c of cuba) {
    const dua = pilihRujukan(rekod, (r) => r[c.X] && r.BF, opsi, minDaerah);
    if (dua.baris) {
      pilih = { ...c, ruj: dua, berpasangan: true };
      break;
    }
    const satu = pilihRujukan(rekod, (r) => r[c.X], opsi, minDaerah);
    if (satu.baris) {
      pilih = { ...c, ruj: satu, berpasangan: false, kurangPasangan: dua.kurang };
      break;
    }
    sebabKurang.push(`${NISBAH[c.X].label}: ${satu.kurang.join('; ') || 'tiada data'}`);
  }
  if (!pilih) {
    out.nota.push(
      `Belian: data rujukan tidak mencukupi (perlu >= ${minDaerah} daerah bagi rujukan negeri/kebangsaan). ${sebabKurang.join(' | ')}`,
    );
    return out;
  }
  if (pilih.sandaran)
    out.nota.push(
      !fin(ladang)
        ? 'Belian: harga ladang AMI tiada; harga borong AMI digunakan sebagai sandaran (nisbah Borong AMI / Ladang FIS).'
        : 'Belian: data rujukan Ladang AMI / Ladang FIS tidak mencukupi; harga borong AMI digunakan sebagai sandaran (nisbah Borong AMI / Ladang FIS).',
    );
  const B = pilih.ruj.baris;
  const X = pilih.X;
  const rujukan = {
    tahap: pilih.ruj.tahap,
    tahun: pilih.ruj.tahun,
    bilDaerah: pilih.ruj.bilDaerah,
    daerah: pilih.ruj.daerah,
  };
  const jX = julatDaripada(B, X);
  const bawahB = pilih.harga * median(B.map((r) => 1 / (1 + r[X].maks)));
  const atasB = pilih.harga * median(B.map((r) => 1 / (1 + r[X].min)));
  out.asas = X;
  out.belian = {
    bawah: rm2(bawahB),
    atas: rm2(atasB),
    tengah: rm2((bawahB + atasB) / 2),
    hargaAsas: rm2(pilih.harga),
    sumberHarga: pilih.sumber,
    sandaran: pilih.sandaran,
    berpasangan: pilih.berpasangan,
    julat: { ...jX, ...rujukan },
    formula: `${pilih.sumber} / (1 + nisbah ${NISBAH[X].label})`,
  };
  if (pilih.berpasangan) {
    const bawahJ = pilih.harga * median(B.map((r) => (1 + r.BF.min) / (1 + r[X].maks)));
    const atasJ = pilih.harga * median(B.map((r) => (1 + r.BF.maks) / (1 + r[X].min)));
    out.jualan = {
      bawah: rm2(bawahJ),
      atas: rm2(atasJ),
      tengah: rm2((bawahJ + atasJ) / 2),
      hargaAsas: rm2(pilih.harga),
      sumberHarga: pilih.sumber,
      sandaran: pilih.sandaran,
      berpasangan: true,
      julat: { ...julatDaripada(B, 'BF'), ...rujukan },
      formula: `${pilih.sumber} x (1 + nisbah ${NISBAH.BF.label}) / (1 + nisbah ${NISBAH[X].label}), berpasangan setiap daerah`,
      melebihiPasaran: fin(borong) && atasJ > borong,
      hargaBorongAmi: fin(borong) ? rm2(borong) : null,
    };
    if (out.jualan.melebihiPasaran)
      out.nota.push(
        `Jualan: had atas julat (RM ${out.jualan.atas.toFixed(2)}) melebihi harga borong pasaran AMI (RM ${borong.toFixed(2)}).`,
      );
    // (c) Amaran sahaja (angka tidak diubah): margin rujukan negatif
    if (out.jualan.tengah < out.belian.tengah || out.jualan.bawah < out.belian.bawah)
      out.nota.push(
        `Margin rujukan negatif: data ${NISBAH.BF.label} menunjukkan jualan di bawah belian${out.jualan.tengah < out.belian.tengah ? ' (titik tengah)' : ' (had bawah)'}; semak data rujukan.`,
      );
  } else
    out.nota.push(
      `Jualan: data rujukan berpasangan (${NISBAH[X].label} dan ${NISBAH.BF.label} pada daerah yang sama) tidak mencukupi${pilih.kurangPasangan && pilih.kurangPasangan.length ? ' (' + pilih.kurangPasangan.join('; ') + ')' : ''}.`,
    );
  return out;
}
module.exports = {
  NISBAH,
  HAD,
  norm,
  parseCsv,
  normNegeri,
  bersihkan,
  padanVarieti,
  median,
  MIN_DAERAH,
  pilihRujukan,
  julatDaripada,
  kiraCadangan,
};
