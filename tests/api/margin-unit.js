'use strict';
// Ujian Cadangan Harga Belian/Jualan PO (versi 2):
//  - lib/services/margin-kira.js: parse CSV, ID fail folder Drive, gabung Median + Min Max, pilih margin
//    (daerah > negeri > kebangsaan, tahun terkini, median merentas daerah), formula pengguna.
//  - lib/services/master-ami.js: baris DAX -> cache, purata AMI Borong (PO > negeri > kebangsaan).
//  - lib/services/margin-rujukan.js: jawab() dengan fixture sebenar.
// Tiada rangkaian. Jalankan: node --no-warnings tests/api/margin-unit.js
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../../lib/services/margin-kira.js');
const MA = require('../../lib/services/master-ami.js');

const FX = path.join(__dirname, '..', 'fixtures');
const senarai = [];
const ok = (n, f) => senarai.push([n, f]);

ok('parseCsv: kepala, baris dan medan berpetikan', () => {
  const p = M.parseCsv('\uFEFFa,b,c\n1,"x, y",3\n');
  assert.deepStrictEqual(p.kepala, ['a', 'b', 'c']);
  assert.deepStrictEqual(p.baris[0], ['1', 'x, y', '3']);
});
ok('normNegeri: Selangor/WP dipecah ikut daerah', () => {
  const g = 'Selangor & Wilayah Persekutuan Kuala Lumpur & Putrajaya';
  assert.strictEqual(M.normNegeri(g, 'Kuala Lumpur'), 'KUALA LUMPUR');
  assert.strictEqual(M.normNegeri(g, 'Petaling'), 'SELANGOR');
  assert.strictEqual(M.normNegeri(g, ''), 'SELANGOR');
  assert.strictEqual(M.normNegeri('W.P. Labuan', ''), 'LABUAN');
});
ok('idFailFolder: nama fail -> ID daripada HTML embeddedfolderview', () => {
  const html =
    '<div class="flip-entry"><a href="https://drive.google.com/file/d/AbC_1-x/view?usp=drive_web" target="_blank">' +
    '<div class="flip-entry-info"><div class="flip-entry-title">Median Margin 2024-2026.csv</div></div></a></div>' +
    '<div class="flip-entry"><a href="https://drive.google.com/file/d/ZZ9/view?usp=drive_web" target="_blank">' +
    '<div class="flip-entry-info"><div class="flip-entry-title">Min Max Margin 2024-2026.csv</div></div></a></div>';
  assert.deepStrictEqual(M.idFailFolder(html), {
    'Median Margin 2024-2026.csv': 'AbC_1-x',
    'Min Max Margin 2024-2026.csv': 'ZZ9',
  });
  assert.deepStrictEqual(M.idFailFolder('<html></html>'), {});
});

const KM =
  'Tahun,Jenis Komoditi,Margin Jenis Komoditi,Negeri,Daerah,Median Margin Borong AMI_Borong FIS (%),Median Margin Borong AMI_Ladang AMI (%),Median Margin Borong FIS_Ladang FIS (%)';
const KX =
  'Tahun,Jenis Komoditi,Margin Jenis Komoditi,Negeri,Daerah,Min Margin Borong AMI_Borong FIS (%),Max Margin Borong AMI_Borong FIS (%),Min Margin Borong AMI_Ladang AMI (%),Max Margin Borong AMI_Ladang AMI (%),Min Margin Borong FIS_Ladang FIS (%),Max Margin Borong FIS_Ladang FIS (%)';
const gabung = (med, mm) =>
  M.gabungRujukan(M.parseCsv([KM, ...med].join('\n')), M.parseCsv([KX, ...mm].join('\n')));
ok('gabungRujukan: Median + Min/Max digabung; tidak lengkap dilaporkan; luar julat ditanda', () => {
  const { rekod, tidakLengkap } = gabung(
    ['2026,CILI,CILI MERAH,Pahang,Kuantan,20,30,', '2026,CILI,CILI MERAH,Perak,Kinta,,50,'],
    [
      '2026,CILI,CILI MERAH,Pahang,Kuantan,5,40,10,20,1,2',
      '2026,CILI,CILI MERAH,Perak,Kinta,,,,,,',
    ],
  );
  assert.strictEqual(rekod.length, 1);
  const r = rekod[0];
  assert.strictEqual(r.mjk, 'CILI MERAH');
  assert.strictEqual(r.negeri, 'PAHANG');
  assert.deepStrictEqual(r.AB_FB, { median: 20, min: 5, maks: 40, luarJulat: false });
  assert.strictEqual(r.AB_AL.luarJulat, true); // 30 di luar 10..20
  assert.ok(!r.FB_FL); // min/max tanpa median
  assert.ok(tidakLengkap.some((x) => x.margin === 'FB_FL' && x.daerah === 'Kuantan'));
  assert.ok(tidakLengkap.some((x) => x.margin === 'AB_AL' && x.daerah === 'Kinta'));
});
ok('PSI: tapis dua margin Borong FIS dan kekalkan AMI', () => {
  const baris = (bulan) => `2026,${bulan},CILI,CILI MERAH,Pahang,Kuantan`;
  const med = M.parseCsv(
    ['Tahun,Bulan' + KM.slice(5), baris('MAC') + ',90,80,70', baris('MEI') + ',10,20,30'].join(
      '\n',
    ),
  );
  const mm = M.parseCsv(
    [
      'Tahun,Bulan' + KX.slice(5),
      baris('MAC') + ',70,100,60,100,50,100',
      baris('MEI') + ',5,15,15,25,25,35',
    ].join('\n'),
  );
  const psi = M.parseCsv(
    'Tahun,Bulan,Margin Jenis Komoditi,Jenis Komoditi,Negeri,Daerah,Perlu Semakan Borong FIS\n2026,mac,CILI MERAH,CILI,Pahang,Kuantan,1',
  );
  const hasil = () => M.gabungRujukan(med, mm, { psi });
  assert.deepStrictEqual(hasil().semakanPSI, { ditanda: 1, dipadan: 1 });
  const r = hasil().rekod.find((x) => x.bulan === 'MEI');
  assert.deepStrictEqual(r.AB_FB, { median: 10, min: 5, maks: 15, luarJulat: false });
  assert.strictEqual(r.AB_AL.median, 20);
  assert.strictEqual(r.FB_FL.median, 30);
  // Selepas pembetulan, eksport Power BI boleh mengandungi kepala sahaja.
  const terkini = M.parseCsv(psi.kepala.join(','));
  const pulih = M.gabungRujukan(med, mm, { psi: terkini });
  assert.strictEqual(pulih.semakanPSI.ditanda, 0);
  assert.strictEqual(M.pilihMargin(pulih.rekod, 'AB_FB', { mjk: 'CILI MERAH' }).median, 50);
  psi.baris[0][6] = '0';
  assert.strictEqual(M.pilihMargin(hasil().rekod, 'AB_FB', { mjk: 'CILI MERAH' }).median, 50);
  psi.baris[0][6] = '1';
  psi.baris.push(['2026', 'MEI', 'CILI MERAH', 'CILI', 'Pahang', 'Kuantan', '1']);
  assert.ok(hasil().rekod.every((x) => !x.FB_FL && !x.AB_FB && x.AB_AL));
  assert.strictEqual(hasil().disemak.length, 2);
  psi.kepala.pop();
  assert.throws(hasil, /Perlu Semakan/);
});
ok('gabungRujukan: lajur tiada -> ralat jelas', () => {
  assert.throws(
    () => M.gabungRujukan(M.parseCsv('Tahun,Daerah\n2026,X'), M.parseCsv(KX)),
    /Median Margin 2024-2026\.csv: lajur tiada/,
  );
});
ok('fixture CSV sebenar (sampel folder Drive): digabung, nilai dalam peratus', () => {
  const med = M.parseCsv(fs.readFileSync(path.join(FX, 'margin-median-sampel.csv'), 'utf8'));
  const mm = M.parseCsv(fs.readFileSync(path.join(FX, 'margin-minmaks-sampel.csv'), 'utf8'));
  const { rekod } = M.gabungRujukan(med, mm);
  assert.ok(rekod.length > 50);
  const bayam = rekod.find(
    (r) => r.mjk === 'BAYAM' && r.daerah === 'SEBERANG PERAI TENGAH' && r.tahun === 2026,
  );
  assert.ok(bayam && bayam.AB_FB && bayam.AB_FB.median > 50, 'BAYAM SPT 2026 AB_FB (peratus)');
});

ok('pilihMargin: hormati jenis, negeri dan daerah tanpa meluaskan penapis', () => {
  const { rekod } = gabung(
    [
      '2026,CILI,CILI MERAH,Kedah,Kota Setar,10,,',
      '2026,CILI,CILI MERAH,Perak,Kinta,30,,',
      '2025,CILI,CILI MERAH,Pahang,Maran,50,,',
      '2024,CILI,CILI MERAH,Pahang,Kuantan,70,,',
      '2025,CILI,CILI MERAH,Pahang,Pekan,90,,',
    ],
    [
      '2026,CILI,CILI MERAH,Kedah,Kota Setar,0,20,,,,',
      '2026,CILI,CILI MERAH,Perak,Kinta,20,40,,,,',
      '2025,CILI,CILI MERAH,Pahang,Maran,40,60,,,,',
      '2024,CILI,CILI MERAH,Pahang,Kuantan,60,80,,,,',
      '2025,CILI,CILI MERAH,Pahang,Pekan,80,100,,,,',
    ],
  );
  const o = { jenis: 'CILI', mjk: 'CILI MERAH', negeri: 'PAHANG', daerah: 'PEKAN' };
  let m = M.pilihMargin(rekod, 'AB_FB', o);
  assert.strictEqual(m.aras, 'daerah');
  assert.deepStrictEqual([m.median, m.min, m.maks], [90, 80, 100]);
  assert.strictEqual(M.pilihMargin(rekod, 'AB_FB', { ...o, negeri: 'JOHOR' }), null);
  assert.strictEqual(M.pilihMargin(rekod, 'AB_FB', { ...o, jenis: 'BAYAM' }), null);
  m = M.pilihMargin(rekod, 'AB_FB', { ...o, daerah: '' });
  assert.strictEqual(m.aras, 'negeri');
  assert.deepStrictEqual(m.tahun, [2024, 2025]);
  assert.strictEqual(m.median, 70); // median(50, 70, 90)
  assert.strictEqual(m.bilDaerah, 3);
  m = M.pilihMargin(rekod, 'AB_FB', { mjk: o.mjk });
  assert.strictEqual(m.aras, 'kebangsaan');
  assert.deepStrictEqual(m.tahun, [2024, 2025, 2026]);
  assert.deepStrictEqual([m.median, m.min, m.maks], [50, 0, 100]);
  assert.strictEqual(M.pilihMargin(rekod, 'FB_FL', o), null);
  assert.strictEqual(M.pilihMargin(rekod, 'AB_FB', { ...o, mjk: 'TIADA' }), null);
});

ok('Semua bulan dikumpul terus tanpa median tahunan dan tanpa mengira daerah dua kali', () => {
  const rekod = [5, 10, 15, 90].map((v, i) => ({
    tahun: i === 3 ? 2026 : 2024,
    bulan: i + 1,
    mjk: 'CILI',
    negeri: 'PAHANG',
    daerah: 'PEKAN',
    daerahAsal: 'Pekan',
    AB_FB: { median: v, min: v - 10, maks: v + 20 },
  }));
  const m = M.pilihMargin(rekod, 'AB_FB', { mjk: 'CILI' });
  assert.deepStrictEqual([m.min, m.median, m.maks, m.bilDaerah], [-5, 12.5, 110, 1]);
  const r = M.kiraCadanganMaster({ ami: 4, margin: { AB_FB: m } });
  assert.strictEqual(r.jualan, null);
  assert.strictEqual(r.sebabJualan, 'Data tidak lengkap');
});

const mg = (median, min, maks, k = 'AB_FB') => ({
  margin: k,
  label: M.MARGIN[k].label,
  teks: M.MARGIN[k].teks,
  median,
  min,
  maks,
  aras: 'daerah',
  tahun: 2026,
  bilDaerah: 1,
  daerah: ['X'],
  luarJulat: median < min || median > maks,
});
ok(
  'kiraCadanganMaster: contoh kerja AMI 3.50, Median 20, Maks 40, Min 5 -> 0.70 / 0.18 / 1.40',
  () => {
    const r = M.kiraCadanganMaster({ ami: 3.5, margin: { AB_FB: mg(20, 5, 40) } });
    assert.deepStrictEqual([r.jualan.cadangan, r.jualan.bawah, r.jualan.atas], [0.7, 0.18, 1.4]);
    assert.strictEqual(r.jualan.asas, 3.5);
  },
);
ok('kiraCadanganMaster: belian utama guna cadangan jualan; margin kasar', () => {
  const r = M.kiraCadanganMaster({
    ami: 3.5,
    margin: { AB_FB: mg(20, 5, 40), FB_FL: mg(10, 5, 20, 'FB_FL'), AB_AL: mg(50, 40, 60, 'AB_AL') },
  });
  assert.strictEqual(r.belian.formulaJenis, 'utama');
  assert.strictEqual(r.belian.asas, 0.7);
  assert.deepStrictEqual([r.belian.cadangan, r.belian.bawah, r.belian.atas], [0.07, 0.04, 0.14]);
  assert.deepStrictEqual(r.marginKasar, { rm: 0.63, pct: 900, minimum: 0.04, amaran: false });
});
ok('kiraCadanganMaster: sandaran jika FIS tiada atau median FB_FL negatif', () => {
  const AB_AL = mg(50, 40, 60, 'AB_AL');
  // (a) margin FIS tiada
  let r = M.kiraCadanganMaster({ ami: 3, margin: { AB_FB: mg(20, 5, 40), AB_AL } });
  assert.strictEqual(r.belian.formulaJenis, 'sandaran');
  assert.deepStrictEqual([r.belian.cadangan, r.belian.bawah, r.belian.atas], [1.5, 1.2, 1.8]);
  assert.strictEqual(r.belian.asas, 3);
  assert.strictEqual(r.marginKasar, null);
  // (b) jualan tiada
  r = M.kiraCadanganMaster({ ami: 3, margin: { FB_FL: mg(10, 5, 20, 'FB_FL'), AB_AL } });
  assert.strictEqual(r.jualan, null);
  assert.strictEqual(r.belian.formulaJenis, 'sandaran');
  assert.strictEqual(r.belian.cadangan, 1.5);
  assert.strictEqual(r.marginKasar, null);
  // (c) median FB_FL negatif -> utama ditolak dengan amaran
  r = M.kiraCadanganMaster({
    ami: 3,
    margin: { AB_FB: mg(20, 5, 40), FB_FL: mg(-5, -10, 5, 'FB_FL'), AB_AL },
  });
  assert.strictEqual(r.belian.formulaJenis, 'sandaran');
  assert.ok(r.nota.some((n) => /Margin negatif: jualan borong FIS di bawah harga belian/.test(n)));
  // sandaran tiada margin AB_AL -> tiada belian
  r = M.kiraCadanganMaster({ ami: 3, margin: { AB_FB: mg(20, 5, 40) } });
  assert.strictEqual(r.belian, null);
  assert.ok(r.nota.some((n) => /Belian: Data tidak lengkap/.test(n)));
});
ok(
  'kiraCadanganMaster: amaran margin kasar pada 4.9%, tiada pada 5.0%, amaran jika negatif',
  () => {
    const kes = (fb) =>
      M.kiraCadanganMaster({
        ami: 21,
        margin: { AB_FB: mg(50, 50, 50), FB_FL: mg(fb, fb, fb, 'FB_FL') },
      });
    assert.deepStrictEqual(kes(95.24).marginKasar, {
      rm: 0.5,
      pct: 5,
      minimum: 0.5,
      amaran: false,
    });
    assert.strictEqual(kes(95.34).marginKasar.amaran, true);
    const r = kes(101);
    assert.strictEqual(r.marginKasar.amaran, true);
  },
);
ok('kiraCadanganMaster: AMI tiada -> tiada cadangan; min melebihi maks ditolak', () => {
  let r = M.kiraCadanganMaster({ ami: null, margin: { AB_FB: mg(20, 5, 40) } });
  assert.strictEqual(r.jualan, null);
  assert.strictEqual(r.belian, null);
  assert.match(r.nota[0], /Tiada harga AMI Borong/);
  r = M.kiraCadanganMaster({ ami: 3, margin: { AB_FB: mg(20, 5, -100) } });
  assert.strictEqual(r.jualan, null);
  assert.ok(r.nota.some((n) => /tidak sah/.test(n)));
});

ok('Sifar atau negatif dalam mana-mana statistik membatalkan harga. Sandaran kekal sah', () => {
  for (const k of ['median', 'min', 'maks']) {
    for (const v of [0, -1, null]) {
      const buruk = { ...mg(20, 10, 30), [k]: v };
      assert.strictEqual(M.tigaHarga(10, buruk), null);
      const r = M.kiraCadanganMaster({
        ami: 10,
        margin: {
          AB_FB: mg(50, 30, 70),
          FB_FL: buruk,
          AB_AL: mg(20, 10, 30, 'AB_AL'),
        },
      });
      assert.strictEqual(r.belian.cadangan, 2);
      assert.strictEqual(r.marginKasar, null);
      assert.ok(r.nota.includes('Margin kasar tidak dikira kerana belian guna sandaran AMI'));
    }
  }
});
ok('PSI dan data terhad: sebab serta amaran ditunjukkan', () => {
  const r = M.kiraCadanganMaster({
    ami: 5,
    psi: true,
    margin: {
      AB_AL: { ...mg(10, 5, 15, 'AB_AL'), bilBulanan: 2 },
    },
  });
  assert.strictEqual(r.sebabJualan, 'data Borong FIS sedang disemak PSI');
  assert.strictEqual(r.belian.sebabSandaran, '(' + r.sebabJualan + ')');
  assert.ok(r.nota.some((n) => n.startsWith('Data margin terhad')));
});
ok(
  'Harga AMI tepat sehingga harga cadangan dibundarkan, asas belian sama bagi ketiga-tiga nilai',
  () => {
    const r = M.kiraCadanganMaster({
      ami: 3.456,
      margin: {
        AB_FB: mg(200, 10, 220),
        FB_FL: mg(50, 25, 75, 'FB_FL'),
      },
    });
    assert.strictEqual(r.jualan.cadangan, 6.91);
    assert.deepStrictEqual([r.belian.bawah, r.belian.cadangan, r.belian.atas], [1.73, 3.46, 5.18]);
    assert.strictEqual(r.marginKasar.minimum, -4.83);
  },
);

// ---- master-ami ----
const D = (po, negeri, v, unit, t, b, j, n) => ({
  'Master[Pusat Operasi]': po,
  'Master[Negeri]': negeri,
  'Master[Varieti]': v,
  'Master[Unit]': unit,
  'Master[Tahun]': t,
  'Master[Bulan No]': b,
  '[jumlah]': j,
  '[n]': n,
});
const CACHE = MA.bangunCache(
  [
    D('PO A', 'Pahang', 'CILI MERAH', 'KILOGRAM', 2026, 10, 60, 6),
    D('PO A', 'Pahang', 'CILI MERAH', 'KILOGRAM', 2026, 9, 40, 4),
    D('PO B', 'Pahang', 'CILI MERAH', 'KILOGRAM', 2026, 11, 30, 3),
    D('PO B', 'Pahang', 'CILI MERAH', 'KILOGRAM', 2026, 11, 0, 0), // n 0 diabaikan
    D(
      'PO C',
      'Selangor & Wilayah Persekutuan Kuala Lumpur & Putrajaya',
      'CILI MERAH',
      'KILOGRAM',
      2026,
      12,
      50,
      5,
    ),
    D(
      'PO C',
      'Selangor & Wilayah Persekutuan Kuala Lumpur & Putrajaya',
      'CILI MERAH',
      'GRAM',
      2026,
      12,
      1,
      1,
    ),
  ],
  [{ '[Varieti]': 'Cili Merah (Import)', '[Margin Jenis Komoditi]': 'CILI MERAH' }],
  { dataset: 'FIS Version 2.1', dimuatPada: '2026-12-06T00:00:00Z' },
);
ok('bangunCache: baris padat, bulan terkini, mapping varieti -> Margin Jenis Komoditi', () => {
  assert.strictEqual(CACHE.baris.length, 5);
  assert.strictEqual(CACHE.sumber.bulanTerkini, '2026-12');
  assert.deepStrictEqual(CACHE.po, ['PO A', 'PO B', 'PO C']);
  assert.strictEqual(MA.mjkUntuk(CACHE, 'CILI MERAH (IMPORT)'), 'CILI MERAH');
  assert.strictEqual(MA.mjkUntuk(CACHE, 'TIADA'), null);
});
ok('hargaAmi: bulan terkini PO; sandaran negeri dan kebangsaan; unit dominan', () => {
  let h = MA.hargaAmi(CACHE, 'cili merah', { fisNama: ['PO A'], negeri: ['PAHANG'] });
  assert.deepStrictEqual([h.aras, h.bulan, h.harga, h.n], ['po', '2026-10', 10, 6]);
  // gabungan nama FIS (cth. Kota Samarahan): PO A + PO B -> bulan terkini 2026-11 (PO B)
  h = MA.hargaAmi(CACHE, 'CILI MERAH', { fisNama: ['PO A', 'PO B'], negeri: ['PAHANG'] });
  assert.deepStrictEqual([h.aras, h.bulan, h.harga], ['po', '2026-11', 10]);
  h = MA.hargaAmi(CACHE, 'CILI MERAH', { fisNama: ['PO X'], negeri: ['PAHANG'] });
  assert.deepStrictEqual([h.aras, h.bulan, h.harga, h.bilPo], ['negeri', '2026-11', 10, 1]);
  h = MA.hargaAmi(CACHE, 'CILI MERAH', { fisNama: ['PO X'], negeri: ['SELANGOR'] });
  assert.deepStrictEqual(
    [h.aras, h.bulan, h.harga, h.unit, h.n],
    ['negeri', '2026-12', 10, 'KILOGRAM', 5],
  );
  h = MA.hargaAmi(CACHE, 'CILI MERAH', { fisNama: [], negeri: ['JOHOR'] });
  assert.strictEqual(h.aras, 'kebangsaan');
  assert.strictEqual(h.bulan, '2026-12');
  assert.strictEqual(MA.hargaAmi(CACHE, 'TIMUN', { fisNama: ['PO A'], negeri: [] }), null);
});

// ---- margin-rujukan.jawab dengan fixture sebenar ----
process.env.MASTER_AMI_FILE = path.join(FX, 'master-ami-borong.json');
process.env.MARGIN_RUJUKAN_FILE = path.join(FX, 'margin-rujukan.json');
process.env.SISDA_FILE = path.join(FX, 'tiada-sisda.json');
const R = require('../../lib/services/margin-rujukan.js');
const C = R.bacaCache();
const mingguan = {
  minggu: { mula: '2026-12-07', akhir: '2026-12-13' },
  baris: [
    ['PUSAT OPERASI PERAI', 'BAYAM', 61, 6],
    ['KBS PUSAT OPERASI SELAYANG', 'SAWI HIJAU (TANAH RENDAH)', 10, 2],
    ['PUSAT OPERASI ALOR SETAR', 'PISANG BERANGAN', 3, 1],
    ['PUSAT OPERASI ALOR SETAR', 'PISANG MAS', 15, 3],
  ].map(([po, variety, jumlah, n]) => ({
    po,
    variety,
    jumlah,
    n,
    peringkat: 'BORONG',
    unit: 'KILOGRAM',
  })),
};
process.env.AMI_MINGGUAN_FILE = path.join(FX, 'ami-mingguan.json');
ok('AMI mingguan: minggu lengkap Malaysia merentas tahun dan had tarikh sumber', () => {
  const { mingguLengkap } = require('../../scripts/ambil-ami-mingguan');
  const kini = new Date('2027-01-03T16:00:00Z');
  assert.deepStrictEqual(mingguLengkap('2027-01-04', kini), {
    mula: '2026-12-28',
    akhir: '2027-01-03',
  });
  assert.strictEqual(mingguLengkap('2027-01-04', new Date(+kini - 1)).akhir, '2026-12-27');
  assert.strictEqual(mingguLengkap('2027-01-02', kini).akhir, '2026-12-27');
});
ok('AMI mingguan: PO dan varieti tepat, purata berwajaran mengikut unit tanpa sandaran', () => {
  const f = require('../fixtures/ami-mingguan.json');
  const a = f.baris[0];
  const cache = {
    ...f,
    baris: [a, { ...a, jumlah: 1.5, n: 3 }, { ...a, unit: 'BIJI', jumlah: 100 }],
  };
  const q = { po: 'simpangrenggam', variety: a.variety };
  const d = R.hargaMingguan(q, cache);
  assert.deepStrictEqual(d.ladang, { harga: 5, n: 9, bilPo: 1, unit: 'KILOGRAM' });
  assert.strictEqual(d.borong, null);
  assert.strictEqual(R.hargaMingguan({ ...q, po: 'kedah' }, cache).ladang, null);
  assert.strictEqual(R.hargaMingguan({ ...q, variety: 'CILI HIJAU' }, cache).ladang, null);
});
ok('Semua varieti: AMI Borong minggu terkini berwajaran, semua MJK, padanan tepat dan PSI', () => {
  const baris = (v, b, j, n) =>
    D('Pusat Operasi Alor Setar', 'Kedah', v, 'KILOGRAM', 2026, b, j, n);
  const mst = MA.bangunCache(
    [
      baris('PISANG BERANGAN', 10, 100, 1),
      baris('PISANG BERANGAN', 11, 3, 1),
      baris('PISANG MAS', 11, 300, 3),
      baris('TOMATO', 12, 400, 1),
    ],
    [],
  );
  mst.mapping['PISANG MAS'] = 'PISANG MAS';
  const row = (mjk, v) => ({
    mjk,
    jenis: 'PISANG',
    negeri: 'KEDAH',
    daerah: 'KOTA SETAR',
    daerahAsal: 'Kota Setar',
    tahun: 2025,
    AB_FB: mg(v, v, v),
    FB_FL: mg(50, 50, 50, 'FB_FL'),
  });
  const data = {
    rekod: [
      row('PISANG BERANGAN', 60),
      row('PISANG MAS', 80),
      { ...row('PISANG MAS', 1), negeri: 'JOHOR' },
      { ...row('PISANG MAS', 1), jenis: 'CILI' },
    ],
    disemak: [{ ...row('PISANG MAS', 20), daerah: 'KUBANG PASU' }],
  };
  const input = R.sahkanParam(
    new URLSearchParams({
      po: 'kedah',
      variety: 'Semua',
      jenis: 'Pisang',
      negeri: 'Kedah',
      daerah: 'Kota Setar',
    }),
  ).nilai;
  const d = R.jawab(data, input, { mst, mingguan });
  assert.strictEqual(d.harga.amiBorong.harga, 4.5);
  assert.strictEqual(d.jualan.margin.median, 70);
  assert.strictEqual(d.jualan.cadangan, 3.15);
  const satu = R.jawab(data, { ...input, variety: 'PISANG MAS' }, { mst, mingguan });
  assert.strictEqual(satu.jualan.cadangan, 4);
  const psi = R.jawab(data, { ...input, daerah: 'Kubang Pasu' }, { mst, mingguan });
  assert.strictEqual(psi.sebabJualan, 'data Borong FIS sedang disemak PSI');
  const lain = R.jawab(data, { ...input, daerah: 'Baling' }, { mst, mingguan });
  assert.strictEqual(lain.sebabJualan, 'Data tidak lengkap');
  assert.strictEqual(lain.belian, null);
});
ok('jawab: PO dengan data (Perai, Bayam) -> versi 2, AMI aras PO, jualan + belian', () => {
  const j = R.jawab(
    C,
    {
      po: 'penang',
      variety: 'BAYAM',
      negeri: 'Pulau Pinang',
      daerah: 'Seberang Perai Tengah',
    },
    { mingguan },
  );
  assert.strictEqual(j.jualan.asas, 10.17);
  assert.deepStrictEqual(j.harga.amiBorong.minggu, mingguan.minggu);
  assert.strictEqual(j.belian.asas, 10.17);
  assert.strictEqual(j.versi, 2);
  assert.strictEqual(j.mjk, 'BAYAM');
  assert.strictEqual(j.harga.amiBorong.aras, 'po');
  assert.ok(j.jualan && j.jualan.margin.aras === 'daerah');
  assert.ok(j.belian);
  assert.strictEqual(j.sumber.master.dataset, 'FIS Version 2.1');
  assert.ok(j.sumber.margin.fail.some((f) => f.nama === 'Median Margin 2024-2026.csv'));
});
ok('jawab: PO tanpa data Master (Dengkil) -> sandaran negeri dengan nota', () => {
  const j = R.jawab(C, { po: 'selangor', variety: 'SAWI HIJAU (TANAH RENDAH)' }, { mingguan });
  assert.strictEqual(j.mjk, 'SAWI HIJAU');
  assert.strictEqual(j.harga.amiBorong.aras, 'negeri');
  assert.ok(j.nota.some((n) => /purata negeri PO digunakan/i.test(n)));
});
ok('jawab: varieti tiada mapping / tiada margin -> tiada cadangan dengan sebab', () => {
  let j = R.jawab(C, { po: 'penang', variety: 'TIMUN SUSU' });
  assert.strictEqual(j.mjk, null);
  assert.strictEqual(j.jualan, null);
  assert.ok(j.nota.some((n) => /tiada dalam jadual mapping/.test(n)));
  j = R.jawab(C, { po: 'kelantan', variety: 'DAGING LEMBU PEJAL' });
  assert.strictEqual(j.mjk, 'DAGING LEMBU');
  assert.strictEqual(j.belian, null);
  assert.ok(j.nota.some((n) => /Tiada margin rujukan bagi "DAGING LEMBU"/.test(n)));
});
ok('jawab: harga AMI kebangsaan bila negeri PO tiada data', () => {
  const j = R.jawab(C, { po: 'perlis', variety: 'BAYAM' }, { mingguan });
  assert.strictEqual(j.harga.amiBorong.aras, 'kebangsaan');
  assert.ok(j.nota.some((n) => /purata kebangsaan digunakan/i.test(n)));
});

ok('Tiada AMI mingguan: data bulanan tidak digunakan', () => {
  const j = R.jawab(C, { po: 'penang', variety: 'BAYAM' }, { mingguan: null });
  assert.strictEqual(j.harga.amiBorong, null);
  assert.strictEqual(j.jualan, null);
  assert.strictEqual(j.belian, null);
});
let gagal = 0;
for (const [n, f] of senarai) {
  try {
    f();
    console.log('ok   ' + n);
  } catch (e) {
    gagal++;
    console.log(
      'GAGAL ' +
        n +
        '\n     ' +
        String(e.stack || e)
          .split('\n')
          .slice(0, 3)
          .join('\n     '),
    );
  }
}
console.log(`\n${senarai.length - gagal}/${senarai.length} ujian margin-unit lulus`);
process.exitCode = gagal ? 1 : 0;
