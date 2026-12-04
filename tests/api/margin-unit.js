'use strict';
// Ujian enjin Margin Rujukan (api/services/margin-kira.js): parse CSV, pembersihan nilai pelik, padanan varieti,
// hierarki rujukan (daerah > negeri > kebangsaan, tahun terkini), formula belian/jualan dan sandaran.
// Tiada rangkaian. Jalankan: node --no-warnings tests/api/margin-unit.js
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../../api/services/margin-kira.js');

const senarai = [];
const ok = (n, f) => senarai.push([n, f]);
const hampir = (a, b, t = 0.005) => assert.ok(Math.abs(a - b) <= t, `${a} != ${b}`);

const KEPALA =
  'Tahun,Jenis Komoditi,Margin Jenis Komoditi,Negeri,Daerah,Min LL,Max LL,Min BL,Max BL,Min BF,Max BF';
const csv = (baris) => M.parseCsv([KEPALA, ...baris].join('\n'));

ok('parseCsv: kepala, baris dan medan berpetikan', () => {
  const p = M.parseCsv('\uFEFFa,b,c\n1,"x, y",3\n');
  assert.deepStrictEqual(p.kepala, ['a', 'b', 'c']);
  assert.deepStrictEqual(p.baris[0], ['1', 'x, y', '3']);
});
ok('normNegeri: Selangor/WP dipecah ikut daerah', () => {
  const g = 'Selangor & Wilayah Persekutuan Kuala Lumpur & Putrajaya';
  assert.strictEqual(M.normNegeri(g, 'Kuala Lumpur'), 'KUALA LUMPUR');
  assert.strictEqual(M.normNegeri(g, 'Putrajaya'), 'PUTRAJAYA');
  assert.strictEqual(M.normNegeri(g, 'Petaling'), 'SELANGOR');
  assert.strictEqual(M.normNegeri('Pahang', 'Kuantan'), 'PAHANG');
});
ok('bersihkan: nilai pelik (luar -0.8..3.0), min > maks dan satu sahaja dikecualikan', () => {
  const { rekod, dikecualikan } = M.bersihkan(
    csv([
      '2026,CILI,CILI HIJAU,Perak,Kinta,0.1,0.3,0.2,28.7,,',
      '2026,TELUR AYAM,TELUR AYAM,Sabah,Kota Kinabalu,,,-0.97,-0.96,,',
      '2026,LABU,LABU,Pahang,Kuantan,0.5,0.2,,,0.1,',
      '2025,TOMATO,TOMATO,Kedah,Kota Setar,,,,,,',
    ]),
  );
  assert.strictEqual(rekod.length, 1); // CILI HIJAU dengan LL sahaja
  assert.deepStrictEqual(rekod[0].LL, { min: 0.1, maks: 0.3 });
  assert.ok(!rekod[0].BL);
  const s = dikecualikan.map((x) => x.sebab).sort();
  assert.deepStrictEqual(s, [
    'di luar julat -0.8 hingga 3',
    'di luar julat -0.8 hingga 3',
    'hanya satu daripada min/maks',
    'min > maks',
  ]);
});
ok('padanVarieti: tepat, FIS, tanpa garis miring, awalan, jenis umum, tiada', () => {
  const fail = new Set(['CILI MERAH', 'CILI', 'BAWANG BESAR / MERAH', 'PISANG MAS', 'TIMUN']);
  const fis = new Map([['CILI MERAH', 'CILI MERAH KULAI / KULAI HIBRID']]);
  assert.deepStrictEqual(M.padanVarieti('PISANG MAS', fail), {
    kunci: 'PISANG MAS',
    tahap: 'tepat',
  });
  assert.deepStrictEqual(M.padanVarieti('CILI MERAH KULAI / KULAI HIBRID', fail, fis), {
    kunci: 'CILI MERAH',
    tahap: 'FIS',
  });
  assert.deepStrictEqual(M.padanVarieti('BAWANG BESAR MERAH (INDIA)', fail), {
    kunci: 'BAWANG BESAR / MERAH',
    tahap: 'awalan',
  });
  assert.deepStrictEqual(M.padanVarieti('CILI MERAH (IMPORT)', fail), {
    kunci: 'CILI MERAH',
    tahap: 'awalan',
  });
  assert.deepStrictEqual(M.padanVarieti('CILI HIJAU', fail), {
    kunci: 'CILI',
    tahap: 'jenis umum',
  });
  assert.strictEqual(M.padanVarieti('AYAM HIDUP', fail), null);
});
const PAS = [
  { negeri: 'PAHANG', daerah: 'KUANTAN' },
  { negeri: 'PAHANG', daerah: 'PEKAN' },
];
const opsi = { kunci: 'CILI MERAH', pasangan: PAS, negeriPO: ['PAHANG'] };
ok(
  'pilihRujukan: daerah PO (>= 1) > negeri/kebangsaan (>= 2 daerah); tahun terkini yang cukup',
  () => {
    const { rekod } = M.bersihkan(
      csv([
        '2026,CILI,CILI MERAH,Kedah,Kota Setar,0.1,0.2,,,,',
        '2026,CILI,CILI MERAH,Perak,Kinta,0.1,0.2,,,,',
        '2025,CILI,CILI MERAH,Kedah,Kota Setar,0.1,0.2,,,,',
        '2025,CILI,CILI MERAH,Perak,Kinta,0.1,0.2,,,,',
        '2025,CILI,CILI MERAH,Johor,Kluang,0.1,0.2,,,,',
      ]),
    );
    // tiada data daerah/negeri PO; kebangsaan 2026 ada 2 daerah -> memadai (MIN_DAERAH = 2)
    assert.strictEqual(M.MIN_DAERAH, 2);
    let r = M.pilihRujukan(rekod, (x) => x.LL, opsi);
    assert.strictEqual(r.tahap, 'kebangsaan');
    assert.strictEqual(r.tahun, 2026);
    assert.strictEqual(r.bilDaerah, 2);
    // had 3: 2026 tidak cukup, 2025 (3 daerah) dipilih
    r = M.pilihRujukan(rekod, (x) => x.LL, opsi, 3);
    assert.strictEqual(r.tahun, 2025);
    assert.ok(r.kurang.some((k) => /kebangsaan 2026: 2 daerah/.test(k)));
    // satu daerah seliaan PO sudah memadai
    const { rekod: r2 } = M.bersihkan(csv(['2024,CILI,CILI MERAH,Pahang,Kuantan,0.3,0.4,,,,']));
    r = M.pilihRujukan(r2, (x) => x.LL, opsi);
    assert.strictEqual(r.tahap, 'daerah');
    // tidak cukup langsung
    r = M.pilihRujukan(rekod.slice(0, 1), (x) => x.LL, opsi);
    assert.strictEqual(r.baris, null);
  },
);
ok('kiraCadangan berpasangan: belian dan jualan daripada baris yang sama', () => {
  const { rekod } = M.bersihkan(
    csv([
      '2026,CILI,CILI MERAH,Pahang,Kuantan,0.1,0.4,,,0.1,0.3',
      '2026,CILI,CILI MERAH,Pahang,Pekan,0.2,0.2,,,0.2,0.2',
      // baris LL tanpa BF tidak digunakan bila ada baris berpasangan
      '2026,CILI,CILI MERAH,Pahang,Kuantan2,2.0,2.5,,,,',
    ]),
  );
  const r = M.kiraCadangan(rekod, { ladang: 10, borong: 20 }, opsi);
  assert.strictEqual(r.asas, 'LL');
  assert.strictEqual(r.belian.berpasangan, true);
  assert.strictEqual(r.belian.julat.tahap, 'daerah');
  assert.strictEqual(r.belian.julat.bilDaerah, 2);
  // belian bawah = median(10/1.4, 10/1.2), atas = median(10/1.1, 10/1.2)
  hampir(r.belian.bawah, (10 / 1.4 + 10 / 1.2) / 2, 0.01);
  hampir(r.belian.atas, (10 / 1.1 + 10 / 1.2) / 2, 0.01);
  // jualan bawah = median(10*1.1/1.4, 10*1.2/1.2), atas = median(10*1.3/1.1, 10*1.2/1.2)
  hampir(r.jualan.bawah, (11 / 1.4 + 10) / 2, 0.01);
  hampir(r.jualan.atas, (13 / 1.1 + 10) / 2, 0.01);
  assert.ok(r.jualan.tengah > r.belian.tengah);
  assert.ok(!r.nota.some((n) => /negatif/.test(n)));
});
ok('kiraCadangan: sandaran Borong AMI dengan nota; jualan tiada bila pasangan tidak cukup', () => {
  const { rekod } = M.bersihkan(
    csv([
      '2026,CILI,CILI MERAH,Pahang,Kuantan,,,0.6,1.0,,',
      '2026,CILI,CILI MERAH,Pahang,Pekan,,,0.6,1.0,,',
    ]),
  );
  const r = M.kiraCadangan(rekod, { ladang: null, borong: 8 }, opsi);
  assert.strictEqual(r.belian.sumberHarga, 'Harga Borong AMI');
  assert.strictEqual(r.belian.sandaran, true);
  hampir(r.belian.bawah, 4);
  hampir(r.belian.atas, 5);
  assert.match(r.nota[0], /harga ladang AMI tiada; harga borong AMI digunakan sebagai sandaran/);
  assert.strictEqual(r.jualan, null);
  assert.ok(r.nota.some((n) => /data rujukan berpasangan .* tidak mencukupi/.test(n)));
  // harga ladang ada tetapi data LL tiada -> sandaran borong dengan nota berbeza
  const r2 = M.kiraCadangan(rekod, { ladang: 5, borong: 8 }, opsi);
  assert.strictEqual(r2.belian.sandaran, true);
  assert.match(r2.nota[0], /data rujukan Ladang AMI \/ Ladang FIS tidak mencukupi/);
});
ok('kiraCadangan: amaran margin negatif (angka tidak diubah) dan melebihi pasaran', () => {
  const { rekod } = M.bersihkan(csv(['2026,CILI,CILI MERAH,Pahang,Kuantan,0.0,0.0,,,-0.3,-0.1']));
  const r = M.kiraCadangan(rekod, { ladang: 10, borong: 9 }, opsi);
  hampir(r.belian.tengah, 10);
  hampir(r.jualan.bawah, 7);
  hampir(r.jualan.atas, 9);
  assert.ok(r.nota.some((n) => /Margin rujukan negatif/.test(n)));
  const { rekod: rk2 } = M.bersihkan(
    csv(['2026,CILI,CILI MERAH,Pahang,Kuantan,0.0,0.0,,,0.1,0.3']),
  );
  const r2 = M.kiraCadangan(rk2, { ladang: 10, borong: 11 }, opsi);
  assert.strictEqual(r2.jualan.melebihiPasaran, true);
  const k = M.kiraCadangan(rekod, { ladang: null, borong: null }, opsi);
  assert.strictEqual(k.belian, null);
  assert.match(k.nota[0], /tiada harga ladang atau borong AMI/);
  const t = M.kiraCadangan([], { ladang: 5, borong: null }, opsi);
  assert.strictEqual(t.belian, null);
  assert.match(t.nota[0], /data rujukan tidak mencukupi/);
});
ok('fail sampel sebenar: dibersihkan tanpa ralat, nilai pelik utama dikecualikan', () => {
  const t = fs.readFileSync(
    path.join(__dirname, '..', 'fixtures', 'margin-rujukan-sampel.csv'),
    'utf8',
  );
  const { rekod, dikecualikan } = M.bersihkan(M.parseCsv(t));
  assert.ok(rekod.length > 500);
  const nilai = (x) => [x.min, x.maks];
  assert.ok(
    dikecualikan.some(
      (x) =>
        (x.varieti === 'PISANG NIPAH' && nilai(x).includes(212.614035088)) ||
        (x.varieti === 'PISANG NIPAH' && x.maks > 200),
    ),
  );
  assert.ok(dikecualikan.some((x) => x.varieti === 'CILI HIJAU' && x.maks > 28));
  rekod.forEach((r) =>
    Object.keys(M.NISBAH).forEach((k) => {
      if (r[k]) assert.ok(r[k].min >= -0.8 && r[k].maks <= 3 && r[k].min <= r[k].maks);
    }),
  );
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
