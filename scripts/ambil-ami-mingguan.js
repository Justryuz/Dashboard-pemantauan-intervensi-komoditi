'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { sambung, bacaEnv } = require('./ambil-master-fis');
const DATA_DIR = require('../lib/services/laluan-data');
const { mingguLengkap, varietiAmi } = require('../lib/services/harga-ami');
const { norm } = require('../lib/services/margin-kira');

const syarat = `TREATAS({"AMI"}, 'Master'[Jenis Data]),
 TREATAS({"LADANG","BORONG"}, 'Master'[Peringkat]),
 TREATAS({"Disemak","Disahkan"}, 'Master'[Status])`;

async function utama() {
  const { tanya, dataset } = await sambung(bacaEnv());
  const [meta] = await tanya(
    `EVALUATE SUMMARIZECOLUMNS(${syarat},
    "akhir", MAX('Master'[Tarikh]))`,
    'Tarikh AMI',
  );
  if (!meta?.['[akhir]']) throw new Error('Tarikh AMI tiada');
  const minggu = mingguLengkap(meta['[akhir]']);
  const tarikh = (s) => 'DATE(' + s.split('-').map(Number).join(',') + ')';
  // SUM dan COUNT ke atas semua rekod harian, bukan purata daripada purata harian.
  const rows = await tanya(
    `EVALUATE SUMMARIZECOLUMNS(
    'Master'[Pusat Operasi], 'Master'[Varieti], 'Master'[Gred], 'Master'[Oldgrade], 'Master'[Peringkat], 'Master'[Unit],
    ${syarat},
    FILTER(ALL('Master'[Tarikh]), 'Master'[Tarikh] >= ${tarikh(minggu.mula)}
      && 'Master'[Tarikh] < ${tarikh(minggu.akhir)} + 1),
    "jumlah", SUM('Master'[Harga]), "n", COUNT('Master'[Harga]))`,
    'AMI mingguan',
  );
  const baris = rows
    .map((r) => ({
      po: norm(r['Master[Pusat Operasi]']),
      variety: varietiAmi(r),
      peringkat: norm(r['Master[Peringkat]']),
      unit: norm(r['Master[Unit]']),
      jumlah: r['[jumlah]'],
      n: r['[n]'],
    }))
    .filter((r) => r.po && r.variety && r.unit && r.n > 0 && Number.isFinite(r.jumlah));
  if (!baris.length || rows.length >= 99000)
    throw new Error('Ringkasan mingguan AMI tidak lengkap');
  const fail = process.env.AMI_MINGGUAN_FILE || path.join(DATA_DIR, 'ami-mingguan.json');
  fs.mkdirSync(path.dirname(fail), { recursive: true });
  fs.writeFileSync(fail + '.tmp', JSON.stringify({ dataset, minggu, baris }));
  fs.renameSync(fail + '.tmp', fail);
  console.log('Master AMI', minggu, 'bilangan kumpulan', baris.length);
}
if (require.main === module)
  utama().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { mingguLengkap };
