'use strict';
// Ujian unit src/js/harga.js (pembantu format harga dan label status) dan pengesahan bahawa
// DATA tidak lagi membawa rekod/komoditi harga rekaan. Jalankan dari root: node tests/api/harga-unit.js
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const ctx = {};
vm.createContext(ctx);
ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'src/data/dashboard-data.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'src/js/harga.js'), 'utf8'), ctx);
const H = ctx.HARGA;
const D = vm.runInContext('DATA', ctx);

const gagal = [];
const ok = (nama, fn) => {
  try {
    fn();
  } catch (e) {
    gagal.push(nama + ' -> ' + e.message);
  }
};

ok('rm()', () => assert.strictEqual(H.rm(9.75), 'RM 9.75'));
ok('pct()', () => {
  assert.strictEqual(H.pct(4.213), '+4.21%');
  assert.strictEqual(H.pct(-3.75), '-3.75%');
  assert.strictEqual(H.pct(NaN), '—');
});
ok('labelStatus empat kunci', () => {
  assert.deepStrictEqual(Object.keys(H.labelStatus).sort(), ['hijau', 'kelabu', 'kuning', 'merah']);
  assert.strictEqual(H.labelStatus.merah, 'Kritikal');
  assert.strictEqual(H.labelStatus.kuning, 'Perlu Perhatian');
  assert.strictEqual(H.labelStatus.hijau, 'Stabil');
  assert.strictEqual(H.labelStatus.kelabu, 'Tiada ambang');
});
ok('HARGA hanya mendedahkan labelStatus, rm, pct', () =>
  assert.deepStrictEqual(Object.keys(H).sort(), ['labelStatus', 'pct', 'rm']),
);
ok('DATA tiada rekod/komoditi', () => {
  assert.ok(!('rekod' in D));
  assert.ok(!('komoditi' in D));
});
ok('DATA.po tiada outlets/status, districts kosong (diisi pemetaan FIS 2.1 semasa jalan)', () => {
  assert.strictEqual(D.po.length, 15);
  D.po.forEach((p) => {
    assert.ok(!('outlets' in p) && !('status' in p), p.id);
    assert.ok(Array.isArray(p.districts) && p.districts.length === 0, p.id);
    assert.ok(p.logistik && p.logistik.kenderaan > 0, p.id);
  });
});

if (gagal.length) {
  console.error('GAGAL:\n' + gagal.join('\n'));
  process.exit(1);
}
console.log('harga-unit: semua ujian lulus');
