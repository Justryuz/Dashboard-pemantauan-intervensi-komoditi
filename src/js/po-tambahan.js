'use strict';
/* PO tambahan (di luar 15 PO utama dashboard) daripada pemetaan FIS 2.1 (DATA.poTambahan, src/data/pemetaan-po-terap.js).
   Dipaparkan sebagai penanda PETAK pada peta Pemantauan dan Intervensi dengan suis 'PO Tambahan (N)' (kekal dalam
   localStorage fama_po_tambahan). Lokasi ialah titik tengah daerah seliaan (anggaran), bukan koordinat kemudahan.
   Modul ini tidak bergantung pada app.js semasa dimuat; fungsi paparan menerima status daripada pemanggil. Tiada skrip sebaris (CSP). */
(function () {
  const KUNCI = 'fama_po_tambahan';
  const ZUM_LABEL = 7; // label penuh dipaparkan dari zum ini (hover sentiasa menunjukkan nama)
  const SUMBER = 'Pemetaan: FIS 2.1 (Power BI)';
  const LOKASI = 'Lokasi anggaran: titik tengah daerah seliaan';
  const senarai = () => (typeof DATA !== 'undefined' && DATA.poTambahan) || [];
  function baca() {
    try {
      return localStorage.getItem(KUNCI) !== '0';
    } catch (_) {
      return true;
    }
  }
  let tunjuk = baca();
  const bil = () => senarai().length;
  const aktif = () => tunjuk && bil() > 0;

  function kemasLegenda() {
    document.querySelectorAll('[data-po-tbh-leg]').forEach((e) => (e.hidden = !aktif()));
  }
  function kemasButang(satu) {
    kemasLegenda();
    (satu ? [satu] : document.querySelectorAll('[data-po-tbh-btn]')).forEach((b) => {
      const n = bil();
      b.textContent = `PO Tambahan (${n})`;
      b.disabled = n === 0;
      b.setAttribute('aria-pressed', aktif() ? 'true' : 'false');
      b.title = n
        ? 'Tunjuk atau sembunyi PO tambahan (penanda petak) daripada pemetaan FIS 2.1'
        : 'Tiada PO tambahan dalam pemetaan FIS';
    });
  }
  function tetap(v) {
    tunjuk = !!v;
    try {
      localStorage.setItem(KUNCI, tunjuk ? '1' : '0');
    } catch (_) {}
    kemasButang();
    window.dispatchEvent(new CustomEvent('fama-po-tambahan', { detail: { tunjuk: aktif() } }));
  }
  // Pasang butang dalam kumpulan suis lapisan (kekal dalam gaya sedia ada: .peta-seg button).
  function pasangButang(kumpulan) {
    if (!kumpulan || kumpulan.querySelector('[data-po-tbh-btn]')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-po-tbh-btn', '1');
    b.addEventListener('click', () => tetap(!tunjuk));
    kumpulan.append(b);
    kemasButang(b);
  }

  // Penanda petak berpiawai bulat-sudut. status: merah|kuning|hijau|kelabu.
  function penanda(p, status, statusTeks, { kecil = false, dipilih = false } = {}) {
    const el = document.createElement('div');
    el.className = `po-tbh status-${status}${kecil ? ' compact' : ''}${dipilih ? ' tbh-sel' : ''}`;
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('data-po-tbh', p.id);
    el.setAttribute('aria-label', `${p.fisNama}, PO tambahan, ${statusTeks}`);
    el.title = `${p.fisNama} · PO tambahan · ${statusTeks}`;
    // Halo berkelip bagi status merah (sama dengan PO utama); status lain tanpa halo supaya petak kekal kecil
    const h = document.createElement('span');
    h.className = 'halo';
    const c = document.createElement('span');
    c.className = 'core';
    el.append(h, c);
    if (!kecil || dipilih) {
      const t = document.createElement('span');
      t.className = 'map-label po-label po-label-tbh sauh-r';
      t.textContent = p.fisNama;
      el.append(t);
    }
    return el;
  }
  // Label dipaparkan hanya dari zum ZUM_LABEL (kelas pada bekas peta).
  function pasangZum(m) {
    if (!m || m._tbhZum) return;
    m._tbhZum = true;
    const kemas = () => m.getContainer().classList.toggle('tbh-label-on', m.getZoom() >= ZUM_LABEL);
    m.on('zoom', kemas);
    kemas();
  }
  const baris = (n, k, v) => {
    const r = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = k + ': ';
    r.append(b, document.createTextNode(v));
    n.append(r);
    return r;
  };
  // Pop-up PO tambahan: susun atur sama dengan pop-up PO utama (gelap; nama, negeri · status, Google Maps,
  // senarai amaran harga ▲/▼ dengan "Lihat lagi"), diikuti nota ringkas PO tambahan.
  // info = {status, statusTeks, sebab, amaranHTML}
  function popupNode(p, info) {
    const div = (cls, teks) => {
      const d = document.createElement('div');
      d.className = cls;
      if (teks !== undefined) d.textContent = teks;
      return d;
    };
    const n = div('po-tbh-popup');
    n.append(div('ph-name', p.label + ' (PO tambahan)'));
    const sub = div('ph-sub', `${p.fisNama} · ${p.negeriAsal || p.negeri} · `);
    const st = (info && info.status) || 'kelabu';
    const s = document.createElement('span');
    s.className = 'status-text status-' + st;
    s.textContent = '● ' + ((info && info.statusTeks) || 'Tiada ambang');
    sub.append(s);
    n.append(sub);
    const g = div('gmaps-baris ph-gmaps-atas');
    if (typeof gmapsPautan === 'function') g.append(gmapsPautan(p.lat, p.lon));
    n.append(g);
    if (info && info.amaranHTML) {
      // HTML dibina dan di-escape oleh amaranHTML()
      const a = div('po-tbh-amaran');
      a.innerHTML = info.amaranHTML;
      n.append(a);
    } else
      n.append(div('outlet-note', (info && info.sebab) || 'Tiada data harga bagi tapisan semasa.'));
    const nota = div('outlet-note po-tbh-nota');
    nota.append(
      div('', 'Daerah seliaan: ' + p.districts.map((d) => d[0]).join(', ')),
      div('', 'Tiada data logistik. ' + LOKASI + '. ' + SUMBER),
    );
    if (p.perluDisahkan)
      nota.append(
        div('', 'Pemetaan: PERLU DISAHKAN (padanan PO dengan dashboard/lokasi belum disahkan)'),
      );
    n.append(nota);
    return n;
  } // Senarai amaran harga PO tambahan untuk pop-up: baris merah/kuning (terburuk dahulu) dengan lencana arah
  // ▲ naik / ▼ turun. rows = baris /api/harga aras po_tambahan; nama(r) = nama paparan komoditi.
  // Pulangan '' jika tiada amaran (pop-up kekal memaparkan Sebab).
  function amaranHTML(rows, nama) {
    const e = (s) =>
      String(s ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
      );
    const B = (window.HARGADB && HARGADB.BOBOT) || { merah: 2, kuning: 1 };
    const isu = rows
      .filter((r) => r.status === 'merah' || r.status === 'kuning')
      .sort((a, b) => B[b.status] - B[a.status] || Math.abs(b.z || 0) - Math.abs(a.z || 0));
    if (!isu.length) return '';
    const kelas = { merah: 'red', kuning: 'yellow' };
    const lbl = { merah: 'Kritikal', kuning: 'Perlu Perhatian' };
    const PR = { LADANG: 'Ladang', BORONG: 'Borong', RUNCIT: 'Runcit' };
    const baris = isu.map((r) => {
      const a = window.HARGADB ? HARGADB.arah(r) : null;
      const harga = Number.isFinite(r.harga)
        ? ` · RM ${r.harga.toFixed(2)}${r.unit ? ' / ' + e(r.unit) : ''}`
        : '';
      return `<div class="ph-amaran${a ? ' arah-' + a : ''}"><div class="ph-amaran-tajuk"><i class="dot ${kelas[r.status]}"></i>${window.HARGADB ? HARGADB.arahHTML(r, { ringkas: true }) : ''}<b>${e(nama(r))}</b> · ${e(PR[r.peringkat] || r.peringkat)}${harga} · ${lbl[r.status]}</div>${r.sebab ? `<div class="ph-amaran-sebab">${e(r.sebab)}</div>` : ''}${window.NotaAmbang ? NotaAmbang.butiranHTML(r) : ''}</div>`;
    });
    const mg = isu[0].minggu && isu[0].minggu.iso ? ` · minggu ${isu[0].minggu.iso}` : '';
    const tajuk = `Amaran harga (${isu.length} kunci merah/kuning)${mg}`;
    return typeof senaraiAmaranHTML === 'function'
      ? senaraiAmaranHTML(tajuk, baris)
      : `<div class="ph-out">${e(tajuk)}</div><div class="ph-amaran-senarai">${baris.join('')}</div>`;
  }
  // Hanya satu pop-up PO tambahan dibuka pada satu masa. Ia dibuka ketika hover (atau fokus/ketik pada peranti sentuh)
  // dan ditutup selepas kursor keluar (jeda ~200 ms supaya kursor sempat masuk ke pop-up dan pautan boleh diklik).
  const JEDA = 200;
  let pop = null;
  let pemasa = null;
  const sentuh = () => !!(window.matchMedia && window.matchMedia('(hover: none)').matches);
  function tutup() {
    clearTimeout(pemasa);
    if (pop) pop.remove();
    pop = null;
  }
  function jadual() {
    clearTimeout(pemasa);
    pemasa = setTimeout(tutup, JEDA);
  }
  function bukaPopup(m, p, info, { hover = false } = {}) {
    tutup();
    // Penempatan sama dengan pop-up PO utama (app.js bukaHover): atas/bawah titik jika muat; jika tidak,
    // di sisi titik dan dianjak menegak supaya kekal dalam peta.
    const O = 12;
    const opts = {
      closeButton: false,
      closeOnClick: false,
      focusAfterOpen: false,
      maxWidth: '300px',
      offset: O,
      className: 'po-hover-popup po-tbh-hover',
    };
    const H = m.getContainer().clientHeight,
      W = m.getContainer().clientWidth;
    const buka = (o) => {
      const x = new maplibregl.Popup(o)
        .setLngLat([p.lon, p.lat])
        .setDOMContent(popupNode(p, info))
        .addTo(m);
      // tidak lebih tinggi daripada peta; kandungan diskrol di dalam pop-up
      const isi = x.getElement().querySelector('.maplibregl-popup-content');
      if (isi) {
        isi.style.maxHeight = Math.max(160, H - 24) + 'px';
        isi.style.overflowY = 'auto';
      }
      return x;
    };
    let pp = buka(opts);
    const ht = pp.getElement().offsetHeight;
    const pt = m.project([p.lon, p.lat]);
    if (!(pt.y + O + ht <= H || pt.y - O - ht >= 0)) {
      const side = W - pt.x >= pt.x ? 'left' : 'right';
      let dy = 0;
      if (pt.y - ht / 2 < 0) dy = ht / 2 - pt.y;
      else if (pt.y + ht / 2 > H) dy = H - ht / 2 - pt.y;
      pp.remove();
      pp = buka({ ...opts, anchor: side, offset: [side === 'left' ? O : -O, dy] });
      if (dy) pp.addClassName('po-hover-notip');
    }
    pop = pp;
    if (!sentuh()) {
      const e = pp.getElement();
      e.addEventListener('mouseenter', () => clearTimeout(pemasa));
      e.addEventListener('mouseleave', jadual);
    }
    // kekalkan pop-up dalam kotak peta (panBy bila perlu); tidak ketika hover supaya peta tidak berganjak
    if (!hover && typeof popupDalamPaparan === 'function') popupDalamPaparan(m, pp);
    return pp;
  }
  // Ketik pada peta (bukan pada petak/pop-up) menutup pop-up pada peranti sentuh.
  function pasangTutupPeta(m) {
    if (!m || m._tbhTutup) return;
    m._tbhTutup = true;
    m.on('click', (e) => {
      const t = e.originalEvent && e.originalEvent.target;
      if (t && t.closest && t.closest('.po-tbh, .maplibregl-popup')) return;
      tutup();
    });
  }
  // Hover/fokus membuka pop-up; keluar/blur/Escape menutupnya. Klik kekal milik pemanggil (drill-down).
  function pasangHover(m, el, p, infoFn) {
    pasangTutupPeta(m);
    const buka = () => bukaPopup(m, p, infoFn(), { hover: true });
    if (!sentuh()) {
      el.addEventListener('mouseenter', buka);
      el.addEventListener('mouseleave', jadual);
    }
    el.addEventListener('focus', () => {
      if (el.matches(':focus-visible')) buka();
    });
    el.addEventListener('blur', jadual);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') tutup();
    });
  }
  // Sempadan gabungan daerah seliaan (poligon GeoJSON jika ada, jika tidak titik daerah).
  function sempadan(p) {
    const D = window.FamaDaerah;
    const b = new maplibregl.LngLatBounds([p.lon, p.lat], [p.lon, p.lat]);
    p.districts.forEach((d) => {
      const f = D && D.sedia() ? D.fitur(p.negeri, d[0]) : null;
      const k = f && D.sempadan(f);
      if (k) {
        b.extend(k[0]);
        b.extend(k[1]);
      } else b.extend([d[2], d[1]]);
    });
    return b;
  }
  // Sorot poligon daerah PO tambahan pada satu peta (sumber GeoJSON berasingan).
  const SRC = 'po-tbh-sorot';
  function sorot(m, p) {
    try {
      const D = window.FamaDaerah;
      const feats = [];
      if (p && D && D.sedia())
        p.districts.forEach((d) => {
          const f = D.fitur(p.negeri, d[0]);
          if (f)
            feats.push({
              type: 'Feature',
              properties: { name: f.properties.name },
              geometry: f.geometry,
            });
        });
      const data = { type: 'FeatureCollection', features: feats };
      const s = m.getSource(SRC);
      if (s) return s.setData(data);
      if (!feats.length) return;
      m.addSource(SRC, { type: 'geojson', data });
      m.addLayer({
        id: SRC + '-isi',
        type: 'fill',
        source: SRC,
        paint: { 'fill-color': '#00b8d9', 'fill-opacity': 0.18 },
      });
      m.addLayer({
        id: SRC + '-garis',
        type: 'line',
        source: SRC,
        paint: { 'line-color': '#00b8d9', 'line-width': 2.5, 'line-dasharray': [2, 1] },
      });
    } catch (err) {
      console.warn('Sorot daerah PO tambahan gagal', err);
    }
  }
  function pasangLegenda(bekas) {
    if (!bekas || bekas.querySelector('[data-po-tbh-leg]')) return;
    const s = document.createElement('span');
    s.className = 'legend-item';
    s.setAttribute('data-po-tbh-leg', '1');
    s.hidden = !aktif();
    const i = document.createElement('i');
    i.className = 'tbh-leg';
    i.setAttribute('aria-hidden', 'true');
    s.append(i, document.createTextNode('Petak = PO tambahan · Bulatan = PO utama'));
    bekas.append(s);
  }

  window.FamaPOT = {
    senarai,
    bil,
    tunjuk: aktif,
    tetap,
    pasangButang,
    kemasButang,
    penanda,
    pasangZum,
    popupNode,
    amaranHTML,
    bukaPopup,
    pasangHover,
    pasangTutupPeta,
    tutup,
    sentuh,
    sempadan,
    sorot,
    pasangLegenda,
    ZUM_LABEL,
    SUMBER,
    LOKASI,
  };
})();
