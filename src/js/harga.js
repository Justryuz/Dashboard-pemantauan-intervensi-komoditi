/* Pembantu format harga dan label status kongsi untuk Pemantauan Komoditi dan Dashboard Intervensi Komoditi.
   Harga sebenar datang daripada Power BI Master (AMI) (harga-db.js, /api/harga); modul ini hanya memformat nombor
   dan memberi label status. Fungsi tulen, tiada DOM. */
(function (root) {
  'use strict';
  const fin = (x) => typeof x === 'number' && Number.isFinite(x);
  const labelStatus = {
    merah: 'Kritikal',
    kuning: 'Perlu Perhatian',
    hijau: 'Stabil',
    kelabu: 'Tiada ambang',
  };
  const rm = (x) => 'RM ' + Number(x).toFixed(2);
  const pct = (x, d = 2) => (fin(x) ? (x > 0 ? '+' : '') + x.toFixed(d) + '%' : '—');

  root.HARGA = { labelStatus, rm, pct };
})(typeof globalThis !== 'undefined' ? globalThis : window);
