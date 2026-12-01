'use strict';
// Jana fixture harga ikut institusi (harga-institusi.json) dan koordinatnya (institusi-koordinat.json) daripada
// harga-ringkas.json fixture: baris daerah KUANTAN (PAHANG) disalin dengan lajur institusi.
//  BORONG: PASAR BORONG KUANTAN (geokod); RUNCIT: PASAR BESAR KUANTAN (geokod), PASAR AWAM UJI (tiada koordinat).
// Jalankan dari root: node tests/fixtures/harga-db/jana-institusi.js
const fs = require('node:fs');
const path = require('node:path');
const r = require('./harga-ringkas.json');
const INST = {
  BORONG: ['PASAR BORONG KUANTAN'],
  RUNCIT: ['PASAR BESAR KUANTAN', 'PASAR AWAM UJI'],
};
const hari = {};
for (const p of Object.keys(INST)) {
  hari[p] = {};
  for (const [t, rows] of Object.entries(r.hari[p])) {
    const k = rows.filter((x) => x[2] === 'PAHANG' && x[3] === 'KUANTAN');
    hari[p][t] = INST[p].flatMap((nama, i) =>
      k.map((x) => [...x.slice(0, 4), +(x[4] * (1 + i * 0.1)).toFixed(3), x[5], x[6], nama]),
    );
  }
}
const tarikh = Object.keys(hari.RUNCIT).sort();
fs.writeFileSync(
  path.join(__dirname, 'harga-institusi.json'),
  JSON.stringify({ versi: 1, disegarPada: '2026-11-05T00:00:00.000Z', mula: tarikh[0], hari }),
);
fs.writeFileSync(
  path.join(__dirname, 'institusi-koordinat.json'),
  JSON.stringify(
    {
      versi: 1,
      institusi: [
        {
          negeri: 'PAHANG',
          daerah: 'KUANTAN',
          nama: 'PASAR BORONG KUANTAN',
          lat: 3.83,
          lon: 103.3,
          status: 'geokod',
        },
        {
          negeri: 'PAHANG',
          daerah: 'KUANTAN',
          nama: 'PASAR BESAR KUANTAN',
          lat: 3.81,
          lon: 103.32,
          status: 'anggaran',
        },
        {
          negeri: 'PAHANG',
          daerah: 'KUANTAN',
          nama: 'PASAR AWAM UJI',
          lat: null,
          lon: null,
          status: 'tiada koordinat',
        },
      ],
    },
    null,
    2,
  ),
);
console.log('ok', tarikh.length, 'hari');
