# Laporan: Data Dummy yang Dikeluarkan daripada Dashboard FAMA

## 1. Ringkasan

Permintaan: keluarkan semua data dummy daripada dashboard dan kekalkan data sebenar sahaja, serta laporkan apa yang dikeluarkan.

Hasil:

- Enam belas set data dummy (D1 hingga D16) dibuang atau diganti. Jadual 3 menyenaraikan setiap set dengan fail asal, baris asal dan bilangan rekod.
- `src/data/dashboard-data.js` susut daripada 1,122 baris kepada 61 baris. Fail ini kini hanya memegang rujukan PO (nama, lokasi anggaran, angka logistik infografik), `mapPaths` dan `generatedDate`.
- Harga dan status harga datang daripada DB Harga (`/api/harga`). Daerah setiap PO datang daripada pemetaan FIS 2.1 (`config/pemetaan-po-fis.json`, dimuat melalui `src/data/pemetaan-po-terap.js`).
- `grep -riE "dummy|prototaip" src index.html` tidak memulangkan sebarang baris.
- Keputusan atas pilihan pengguna: (1) pilihan (a); (2) papar kapasiti maksimum infografik sahaja; (3) ganti dengan pemetaan FIS 2.1 sebenar; (4) ganti dengan DB Harga sebenar; (5) buang rekod contoh; (6) angka logistik infografik ialah data sebenar dan dikekalkan.

Nombor baris dalam jadual 3 merujuk kepada keadaan sebelum perubahan (HEAD f48a02b ditambah perubahan belum commit ketika itu).

## 2. Data yang dikekalkan (sebenar)

`logistikRingkasan`, `logistikKumpulan`, `logistikSokongan` (infografik), nama dan lokasi PO (termasuk `lokasiAnggaran`), PO tambahan FIS 2.1, DB Harga, lapisan institusi, cuaca (MET, Open-Meteo), banjir (JPS), IPU (JAS), AI Muse, `mapPaths` dan `generatedDate`.

Fixture ujian (`tests/fixtures/**` dan perkataan "contoh"/"dummy" dalam `tests/api`) bukan data dashboard. Ia kekal kerana ujian memerlukannya.

## 3. Set data yang dibuang

| # | Nama | Fail asal dan baris | Bilangan | Ciri terjejas | Selepas ini |
|---|---|---|---|---|---|
| D1 | `DATA.rekod`: rekod harga dummy (30 harga harian, purata, sigma, ramalan, lantai, siling, status) | `src/data/dashboard-data.js` 54-1105 | 1,050 rekod (15 PO, daerah x 7 komoditi x 3 peringkat) | `harga.js`, penapis dan konteks tindakan senario, `tests/api/harga-unit.js` | Dibuang. Harga sebenar daripada DB Harga |
| D2 | `DATA.komoditi` | `dashboard-data.js` 45-53 | 7 komoditi | `scenarios.js` (`commodityMatch`), `intervensi.js` (`IV_DUMMY_COMM`) | Dibuang. Senarai komoditi = `config/komoditi-diliputi.json` |
| D3 | `DATA.po[].districts` dummy | `dashboard-data.js` 29-43 | 50 daerah (15 PO) | pemetaan daerah Intervensi, peta daerah | Dibuang (`districts: []`). Daerah sebenar FIS 2.1 diisi semasa jalan oleh `pemetaan-po-terap.js`: 71 daerah (15 PO utama) dan 25 PO tambahan |
| D4 | `DATA.po[].outlets` ("... (Contoh)", `jarakKm`) | `dashboard-data.js` 29-43; guna `app.js` 2240-2253, 2582 | 45 outlet (3 setiap PO) | panel Logistik PO (tersembunyi), modal tindakan, kad "Cadangan outlet (simulasi)" | Dibuang. Tiada ganti. Lapisan institusi harga sebenar kekal pada peta dan Intervensi |
| D5 | `DATA.po[].status` dummy | `dashboard-data.js` 29-43 | 15 nilai | tiada pembaca (status PO diambil daripada DB Harga) | Dibuang |
| D6 | `IV_SUPPLY` dan `IV_SUPPLY_OVERRIDE`: bekalan, stok dan keperluan MT (dijana `mulberry32`) | `src/js/intervensi.js` 444-523 (override 464-494) | 90 baris (15 PO x 6 komoditi), termasuk 26 override senario T1-T8 | skor dan jurang Senarai Keutamaan, keperluan MT Mobilisasi, pengesahan bekalan, bar isu | Dibuang. Mobilisasi guna jarak dan harga sahaja |
| D7 | `IV_BEKALAN_PETA`, `IV_BEKALAN_DUMMY`, `IV_DUMMY_PAIR`, `IV_DUMMY_COMM`, `IV_LALAI_ID` | `intervensi.js` 146-176 | 7 pasangan | komoditi lalai, alias Muse | Dibuang. Komoditi lalai ialah varieti `CILI MERAH KULAI / KULAI HIBRID`. `MUSE_COMM_ALIAS` dikunci mengikut slug varieti DB |
| D8 | `IV_LOGISTICS_AVAIL`, `availSource:'dummy'`, `readiness()` | `intervensi.js` 525-567, 2443-2487, 2498-2505, 2554-2561 | 3 kumpulan (johor_simpang, ayerkeroh, kotabaharu) | kenderaan dan bilik sejuk tersedia (sudah disembunyikan), chip Kesiapsiagaan, had kuantiti Mobilisasi | Dibuang. Hanya kapasiti maksimum infografik |
| D9 | Pemetaan daerah berlabel `dummy-sah` | `intervensi.js` 219-238 | sama seperti D3 | titik dan chip daerah peta Intervensi | Label diganti `fis-2.1`, sumber `config/pemetaan-po-fis.json` |
| D10 | `IV_OPCOST`: kos operasi dijana hash | `intervensi.js` 841-844 (guna 907) | 15 nilai | lalai kos dalam Simulasi Margin | Dibuang. Medan kos kosong, diisi pengguna |
| D11 | Tarikh rujukan tetap `refNow` 2026-11-15 | `intervensi.js` 52, 80 | 1 | cap masa draf, kunci cache, keadaan stok lapuk | Masa sebenar. `IV_TEST.setRefNow` kekal untuk ujian |
| D12 | `IV_GAZETTEER` | `intervensi.js` 239-244 | 4 lokasi | tiada pengguna (kod mati) | Dibuang |
| D13 | Label "DATA DUMMY", "prototaip", "contoh" | `index.html` 40, 75, 171, 184, 211, 599-602, 658, 692, 956-957; `intervensi.js` `tagD` 1217, 2630, 2639-2641; `dashboard-data.js` 1, 1113; `scenarios.js` 266, 270, 297; `app.js` 2240, 2253, 2582, 2585 | kira-kira 30 teks | label dan nota | Ditulis semula (lihat bahagian 4) |
| D14 | Penanda `createdBy:'prototaip'`, `source:'dummy'` pada draf | `intervensi.js` 2924-2925 | 0 rekod disemai | Draf Cadangan Intervensi | Penanda `pengguna` |
| D15 | Rekod Tindakan sampel | `app.js` 21-27, 2596-2650 | 0. Tiada rekod sampel ditemui | butang Rekod Tindakan | Senarai memang bermula kosong. Hanya teks "Simulasi"/"Demo" dibetulkan |
| D16 | Skrip penjana `scripts/selaras-data-harga.js` | `scripts/selaras-data-harga.js` | 14 senario ujian T1-T8 dalam `DATA.rekod` | tiada pengguna masa jalan | Fail dipadam |

Fungsi dalam `src/js/harga.js` yang bergantung pada D1 juga dibuang (`rekod*`, `purataPO`, `sirisBlok7`, `semasa`, `ramalan`, `TARIKH_AKHIR`, `HARI`, `LABEL_TETINGKAP`). Yang tinggal ialah `labelStatus`, `rm` dan `pct`.

## 4. Keputusan atas titik terbuka

| Perkara | Keputusan |
|---|---|
| Tetapan Ambang (`#ivThr`) | Dikelaskan sebagai tetapan pengguna, bukan data dummy. Panel kekal tersembunyi dan nilainya tidak menentukan status harga (status datang daripada pelayan). Tajuk: "Tetapan Ambang (boleh ditetapkan)". Nota: ambang ialah tetapan pengguna dan status harga diambil daripada DB Harga |
| Eyebrow kepala | "FAMA · PROTOTAIP OPERASI" ditukar kepada "FAMA · PUSAT OPERASI" |
| Lencana kepala | "● HARGA SEBENAR (DB Harga)". Nama kelas CSS `demo-badge` dikekalkan kerana ujian memilihnya |
| Skor keutamaan | Komponen jurang bekalan (S) tiada lagi. Skor = `round(100 x P)` dengan `P = clamp(harm/4, 0, 1)`. Susunan menurun mengikut skor. Tiada ambang baharu |
| Kos operasi margin | Tiada lalai. Medan kosong dan pengesahan sedia ada meminta nombor |
| `refNow` | Lalai kepada masa sebenar. Tarikh tetap hanya melalui `IV_TEST.setRefNow` dalam ujian |
| Penyesuai AI (`mock-deterministik-v1`) | Dikekalkan. Ia menjana teks daripada fakta sebenar (bukan rekod rekaan) dan dilabel "simulasi" |
| Draf cadangan dan Rekod Tindakan | Penanda `pengguna`. Kunci localStorage `fama-demo-intervensi-v1` dan `fama-iv-draf-v1` dikekalkan supaya data pengguna sedia ada tidak hilang |
| Senario cuaca dan banjir | `affectedCommodities` = sehingga 3 komoditi DB Harga yang paling kerap berstatus merah atau kuning pada aras PO (LADANG mod pengeluar dan RUNCIT) bagi PO terlibat. Jika pemuatan harga gagal, senarai kosong ("Tiada komoditi terjejas dikenal pasti"). Laci PO memaparkan status terburuk daripada DB Harga, atau "Data harga tidak tersedia" |
| Modal tindakan | Menggunakan baris DB Harga sebenar. Kad "Cadangan outlet (simulasi)" dibuang |

## 5. Ciri tanpa pengganti sebenar

Data berikut dibuang dan belum ada sumber sebenar:

- Bekalan, stok dan keperluan (MT) setiap PO dan komoditi. Kuantiti MT pada calon Mobilisasi dan draf baharu juga tiada. Draf lama yang sudah ada `quantityMT` masih boleh dimuat.
- Ketersediaan semasa kenderaan dan bilik sejuk. Panel logistik kini hanya memaparkan kapasiti maksimum infografik ("Kapasiti Logistik Pusat Operasi").
- 45 outlet "(Contoh)" bagi setiap PO beserta jarak (`jarakKm`).
- Kos operasi lalai setiap PO. Pengguna mengisinya sendiri.
- Ramalan harga. Rekod ramalan dummy dibuang dan paparan menyatakan tiada ramalan.
- Chip "Telur: bekalan dalam unit lain" dan semua teks pengesahan bekalan.

## 6. Sisa perkataan dalam `src/` dan `index.html`

`grep -riE "dummy|prototaip" src index.html`: **tiada hit**.

Sisa "simulasi", "demo" dan "contoh" yang dibenarkan:

| Lokasi | Sebab |
|---|---|
| `src/js/intervensi.js` 893, 2510, 2520, 2934 | Penyesuai AI mock-deterministik dan teks "Ringkasan AI (simulasi, bukan keputusan)". Ia menjana teks, bukan rekod |
| `src/js/intervensi.js` 2703, 2823, 2889, 3321, 3399 | Nama ciri "Simulasi Margin" (alat pengiraan pengguna) |
| `src/css/intervensi.css` 1555, 2344 | Komen CSS bagi Simulasi Margin |
| `index.html` 877, 907, 916, 932 | Tajuk dan nota Simulasi Margin dan ringkasan AI |
| `index.html` 74; `src/css/base.css` 120 | Nama kelas CSS `demo-badge`, dikekalkan kerana ujian memilihnya. Teks lencana ialah "HARGA SEBENAR (DB Harga)" |
| `src/js/app.js` 23, 2598, 2636 | Kunci localStorage `fama-demo-intervensi-v1`, dikekalkan untuk mengelak kehilangan data pengguna |
| `src/js/app.js` (placeholder "Contoh: ...") | Teks panduan pada medan borang, bukan data |

## 7. Ujian dikemas kini

| Fail | Perubahan |
|---|---|
| `tests/api/harga-unit.js` | Ditulis semula. Menguji `HARGA.rm`, `HARGA.pct`, `HARGA.labelStatus` dan bahawa `DATA` tiada `rekod`/`komoditi` |
| `tests/frontend/harga-intervensi.js` | Lencana tiada "DATA DUMMY"; kepala "DB Harga" sahaja; asersi "Ramalan: tiada (prototaip)" dibuang |
| `tests/frontend/harga-seragam.js` | Regex baris harga tanpa "Ramalan" |
| `tests/frontend/komoditi-diliputi.js` | Blok bekalan diganti asersi bahawa `recsNow()` tiada `row` dan `cls.supply` |
| `tests/frontend/harga-pemantauan.js` | Asersi lencana tanpa "dummy"; tajuk ujian "tiada ramalan" |
| `tests/frontend/ams.js` | Teks "Data harga tidak tersedia (dummy)" dibuang (baris 88-89) |
| `tests/frontend/intervensi-test.js` | Hanya komen kepala. Ujian lama, tiada dalam `npm test` |

Keputusan: ujian frontend berikut lulus (exit 0) dengan ringkasan sama seperti asas sebelum perubahan: harga-pemantauan, penapis-pemantauan, peta, amaran-peta, sentimen-peta, ews-ai, daerah, label-po, click-all (77 klik, 0 ralat), smoke, po-tambahan, harga-intervensi, harga-seragam, komoditi-diliputi, muse, institusi-intervensi. `tests/api/harga-unit.js` dan `tests/api/pemetaan-po-unit.js` lulus. `tests/frontend/ams.js` gagal seperti sebelum perubahan (panel tersembunyi pada HEAD). Semakan pelayar (Edge terhadap `localhost:3000`) bagi tab Pemantauan dan Intervensi, PO, PO tambahan, Mobilisasi dan senario: tiada `pageerror`.

## 8. Cara semak

```powershell
# Tiada sisa dummy/prototaip
Select-String -Path src\js\*.js,src\data\*.js,src\css\*.css,index.html -Pattern 'dummy|prototaip' -CaseSensitive:$false

# DATA tiada rekod/komoditi
node --no-warnings tests/api/harga-unit.js

# Pemetaan daerah FIS 2.1
node --no-warnings tests/api/pemetaan-po-unit.js
```

Dalam pelayar, buka tab Pemantauan dan pilih PO. Lencana kepala menyatakan "HARGA SEBENAR (DB Harga)". Panel PO tidak lagi menyenaraikan outlet. Dalam tab Intervensi, kos operasi Simulasi Margin kosong sehingga diisi.
