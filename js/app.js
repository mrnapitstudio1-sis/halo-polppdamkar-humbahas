(function () {
  const CFG = window.APP_CONFIG;

  const state = {
    user: null,
    categories: [],
    contacts: [],
    dashboardReports: [],
    adminReports: [],
    users: [],
    adminLoaded: false,
    lastAdminFetch: 0,
    reportFoto: { base64: '', ext: 'jpg' },
    updFoto: { base64: '', ext: 'jpg' },
    chartBidang: null,
    chartKunjungan: null,
    mapDashboard: null,
    mapDashboardMarkers: [],
    mapPicker: null,
    mapPickerMarker: null,
    currentView: 'beranda'
  };

  // Safe localStorage & sessionStorage
  const memoryStore = {};
  const safeStorage = {
    get(key) {
      try { return localStorage.getItem(key); } catch (e) { return memoryStore[key] || null; }
    },
    set(key, val) {
      try { localStorage.setItem(key, val); } catch (e) { memoryStore[key] = val; }
    },
    remove(key) {
      try { localStorage.removeItem(key); } catch (e) { delete memoryStore[key]; }
    }
  };

  const memorySession = {};
  const safeSession = {
    get(key) {
      try { return sessionStorage.getItem(key); } catch (e) { return memorySession[key] || null; }
    },
    set(key, val) {
      try { sessionStorage.setItem(key, val); } catch (e) { memorySession[key] = val; }
    }
  };

  const VISIT_KEY_PREFIX = (CFG && CFG.STORAGE_KEY) ? CFG.STORAGE_KEY : 'halo_polpp_damkar';
  const VISIT_ID_KEY = `${VISIT_KEY_PREFIX}_visitor_id`;
  const VISIT_DATE_KEY = `${VISIT_KEY_PREFIX}_visit_date`;
  const VISIT_SESSION_KEY = `${VISIT_KEY_PREFIX}_visit_session`;

  function getTodayKeyWib() {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());
    } catch (e) {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }

  function formatWibNow() {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date()) + ' WIB';
    } catch (e) {
      return new Date().toLocaleString('id-ID');
    }
  }

  function buildVisitMeta() {
    const today = getTodayKeyWib();
    let visitorId = safeStorage.get(VISIT_ID_KEY);
    if (!visitorId) {
      visitorId = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      safeStorage.set(VISIT_ID_KEY, visitorId);
    }

    const isNewSession = safeSession.get(VISIT_SESSION_KEY) !== '1';
    const isUniqueToday = safeStorage.get(VISIT_DATE_KEY) !== today;
    const shouldTrack = isNewSession || isUniqueToday;

    return {
      meta: {
        track: shouldTrack,
        isNewSession,
        isUniqueToday,
        visitorId,
        dateKey: today
      },
      markRecorded() {
        if (isNewSession) safeSession.set(VISIT_SESSION_KEY, '1');
        if (isUniqueToday) safeStorage.set(VISIT_DATE_KEY, today);
      }
    };
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showLoading(text = 'Memuat data...') {
    const ov = document.getElementById('loadingOverlay');
    const txt = document.getElementById('loadingText');
    if (txt) txt.textContent = text;
    if (ov) {
      ov.classList.remove('hidden');
      ov.classList.add('flex');
    }
  }

  function hideLoading() {
    const ov = document.getElementById('loadingOverlay');
    if (ov) {
      ov.classList.add('hidden');
      ov.classList.remove('flex');
    }
  }

  function showToast(icon, title) {
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon,
      title,
      showConfirmButton: false,
      timer: 1800,
      timerProgressBar: true
    });
  }

  function normalizeWaPhone(raw) {
    let digits = String(raw || '').replace(/[^0-9]/g, '');
    if (!digits) return '';
    if (digits.startsWith('0')) return '62' + digits.slice(1);
    if (digits.startsWith('8')) return '62' + digits;
    return digits;
  }

  // Konversi link Google Drive agar gambar tampil stabil di GitHub Pages
  function driveImgUrl(url) {
    if (!url) return '';
    const match = String(url).match(/[?&]id=([^&]+)|\/d\/([^/]+)/);
    if (match) {
      const id = match[1] || match[2];
      return `https://drive.google.com/thumbnail?id=${id}&sz=w1000`;
    }
    return url;
  }

  function statusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'selesai') return 'badge-selesai';
    if (s === 'proses') return 'badge-proses';
    return 'badge-masuk';
  }

  function isAdminRole(role) {
    return ['Super_Admin', 'Trantibumlinmas', 'Penegakan_PHD', 'Gulkarmat'].includes(role);
  }

  // Hanya tampilkan Daftar Laporan Terbaru untuk user login dengan role selain "Masyarakat"
  function canViewLatestReports(u) {
    if (!u || !u.role) return false;
    const role = String(u.role).trim().toLowerCase();
    return role !== '' && role !== 'masyarakat' && role !== 'publik' && role !== 'public';
  }

  function toggleLatestReportsVisibility() {
    const allowed = canViewLatestReports(state.user);
    const section = document.getElementById('sectionDaftarLaporan');
    const listEl = document.getElementById('dashboardReportList');
    if (section) section.classList.toggle('hidden', !allowed);
    if (!allowed && listEl) listEl.innerHTML = '';
  }

  // Kompres gambar sebelum dikirim ke Google Apps Script
  function compressImage(file, maxWidth = 1024, quality = 0.68) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve({ base64: canvas.toDataURL('image/jpeg', quality), ext: 'jpg' });
        };
        img.onerror = () => reject(new Error('File gambar tidak valid.'));
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.readAsDataURL(file);
    });
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    el.classList.add('flex');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('hidden');
    el.classList.remove('flex');
  }

  // ==================== NAVIGASI & SESSION ====================
  function loadSession() {
    try {
      const saved = safeStorage.get(CFG.STORAGE_KEY);
      if (saved) state.user = JSON.parse(saved);
    } catch (e) {
      state.user = null;
    }
    syncAuthUi();
  }

  function syncAuthUi() {
    const u = state.user;
    const isAdmin = u && isAdminRole(u.role);
    const statusBar = document.getElementById('userStatusBar');

    if (u) {
      statusBar.classList.remove('hidden');
      document.getElementById('lblUserName').textContent = u.nama;
      document.getElementById('lblUserRole').textContent = String(u.role || '').replace(/_/g, ' ');
      document.getElementById('btnNavAkunDesktop').classList.add('hidden');
      document.getElementById('btnLogoutDesktop').classList.remove('hidden');
      document.getElementById('btnNavAkunMobile').innerHTML = '<i class="fa-solid fa-right-from-bracket text-base"></i><span>Keluar</span>';
      document.getElementById('btnNavAkunMobile').dataset.action = 'logout';

      // Auto-isi form laporan
      document.getElementById('inpNamaPelapor').value = u.nama || '';
      if (u.noHp) document.getElementById('inpNoHp').value = u.noHp;
    } else {
      statusBar.classList.add('hidden');
      document.getElementById('btnNavAkunDesktop').classList.remove('hidden');
      document.getElementById('btnLogoutDesktop').classList.add('hidden');
      document.getElementById('btnNavAkunMobile').innerHTML = '<i class="fa-solid fa-circle-user text-base"></i><span>Masuk</span>';
      delete document.getElementById('btnNavAkunMobile').dataset.action;
    }

    document.getElementById('btnNavAdminDesktop').classList.toggle('hidden', !isAdmin);
    document.getElementById('btnNavAdminMobile').classList.toggle('hidden', !isAdmin);

    const isSuper = u && u.role === 'Super_Admin';
    document.getElementById('btnAdminTabKategori').classList.toggle('hidden', !isSuper);
    document.getElementById('btnAdminTabUsers').classList.toggle('hidden', !isSuper);
    document.getElementById('btnAdminTabKontak').classList.toggle('hidden', !isSuper);

    const titleEl = document.getElementById('lblDaftarLaporanTitle');
    if (titleEl && canViewLatestReports(u)) {
      titleEl.innerHTML = '<i class="fa-solid fa-list-check text-[#0f4c25] mr-1.5"></i> Daftar Laporan Terbaru';
    }
    toggleLatestReportsVisibility();
  }

  function switchView(viewName) {
    if (viewName === 'admin' && (!state.user || !isAdminRole(state.user.role))) {
      viewName = 'akun';
    }
    state.currentView = viewName;

    ['beranda', 'lapor', 'kontak', 'akun', 'admin'].forEach((v) => {
      document.getElementById(`view-${v}`).classList.toggle('hidden', v !== viewName);
    });

    document.querySelectorAll('.nav-btn, .mobile-nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === viewName);
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (viewName === 'beranda') {
      if (state.mapDashboard) setTimeout(() => state.mapDashboard.invalidateSize(), 200);
      if (state.chartKunjungan) setTimeout(() => state.chartKunjungan.resize(), 200);
    }
    if (viewName === 'lapor') {
      setTimeout(initPickerMap, 200);
    }
    if (viewName === 'admin') {
      loadAdminData();
    }
  }

  async function handleLogout() {
    const confirmRes = await Swal.fire({
      title: 'Keluar dari akun?',
      text: 'Anda akan kembali ke tampilan publik.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Ya, Keluar',
      cancelButtonText: 'Batal',
      confirmButtonColor: '#dc2626'
    });
    if (!confirmRes.isConfirmed) return;

    state.user = null;
    state.adminReports = [];
    state.users = [];
    state.dashboardReports = [];
    state.adminLoaded = false;
    state.lastAdminFetch = 0;
    safeStorage.remove(CFG.STORAGE_KEY);
    syncAuthUi();
    switchView('beranda');
    showToast('info', 'Anda telah keluar.');
    refreshDashboard(true);
  }

  // ==================== BOOTSTRAP, DASHBOARD & STATISTIK KUNJUNGAN ====================
  async function loadInitialData() {
    showLoading('Menghubungkan ke server...');
    const visitInfo = buildVisitMeta();
    let boot = null;
    let errMsg = '';
    try {
      const role = state.user ? state.user.role : 'PUBLIC';
      const userId = state.user ? state.user.userId : '';
      boot = await API.getBootstrapPublic(role, userId, visitInfo.meta);
    } catch (err) {
      errMsg = err.message;
    } finally {
      hideLoading();
    }

    if (errMsg) {
      Swal.fire('Koneksi Bermasalah', errMsg, 'error');
      return;
    }

    if (boot && boot.success !== false) {
      visitInfo.markRecorded();
    }

    state.categories = Array.isArray(boot.categories) ? boot.categories : [];
    state.contacts = Array.isArray(boot.contacts) ? boot.contacts : [];
    renderContacts();
    populateJenisAduanDropdown();
    if (boot.dashboard) {
      applyDashboardData(boot.dashboard);
    }
    if (boot.visitStats) {
      applyVisitStats(boot.visitStats);
    } else {
      refreshVisitStatsSilent();
    }
  }

  async function refreshVisitStatsSilent() {
    try {
      const vs = await API.getVisitStats();
      if (vs) applyVisitStats(vs);
    } catch (err) {
      // Abaikan diam-diam jika endpoint getVisitStats belum aktif di backend
    }
  }

  function buildEmpty7Days() {
    const out = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      let label;
      try {
        label = new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          day: '2-digit',
          month: '2-digit'
        }).format(d);
      } catch (e) {
        label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      }
      out.push({ label, visits: 0, unique: 0 });
    }
    return out;
  }

  function normalizeVisitStats(raw) {
    const src = raw && typeof raw === 'object'
      ? (raw.visitStats || raw.stats || raw.data || raw)
      : {};
    const toNum = (val) => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    };
    const trend = Array.isArray(src.trend7Days)
      ? src.trend7Days
      : Array.isArray(src.last7DaysTrend)
        ? src.last7DaysTrend
        : Array.isArray(src.daily)
          ? src.daily
          : Array.isArray(src.trend)
            ? src.trend
            : [];

    return {
      today: toNum(src.today ?? src.hariIni),
      todayUnique: toNum(src.todayUnique ?? src.hariIniUnik ?? src.uniqueToday),
      week: toNum(src.week ?? src.week7 ?? src.last7Days ?? src.tujuhHari),
      weekUnique: toNum(src.weekUnique ?? src.last7DaysUnique ?? src.tujuhHariUnik),
      month: toNum(src.month ?? src.bulanIni),
      monthUnique: toNum(src.monthUnique ?? src.bulanIniUnik),
      total: toNum(src.total ?? src.totalKunjungan),
      totalUnique: toNum(src.totalUnique ?? src.totalUnik),
      updatedAt: src.updatedAt || '',
      trend
    };
  }

  function applyVisitStats(raw) {
    if (!raw || raw.success === false) return;
    const vs = normalizeVisitStats(raw);
    const fmt = (n) => Number(n || 0).toLocaleString('id-ID');

    const setEl = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setEl('visitToday', fmt(vs.today));
    setEl('visitTodayUnique', fmt(vs.todayUnique));
    setEl('visitWeek', fmt(vs.week));
    setEl('visitWeekUnique', fmt(vs.weekUnique));
    setEl('visitMonth', fmt(vs.month));
    setEl('visitMonthUnique', fmt(vs.monthUnique));
    setEl('visitTotal', fmt(vs.total));
    setEl('visitTotalUnique', fmt(vs.totalUnique));
    setEl('visitUpdatedAt', vs.updatedAt ? `Diperbarui: ${vs.updatedAt}` : `Diperbarui: ${formatWibNow()}`);

    renderVisitChart(vs.trend);
  }

  function formatTrendLabel(item) {
    if (item && item.label) return String(item.label);
    const rawDate = item && (item.date || item.tanggal);
    if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      const parts = rawDate.split('-');
      return `${parts[2]}/${parts[1]}`;
    }
    return rawDate ? String(rawDate) : '-';
  }

  function renderVisitChart(trend) {
    const ctx = document.getElementById('chartKunjungan');
    if (!ctx || typeof Chart === 'undefined') return;

    const rows = Array.isArray(trend) && trend.length > 0 ? trend : buildEmpty7Days();
    const labels = rows.map(formatTrendLabel);
    const dVisits = rows.map((r) => Number(r.visits ?? r.kunjungan ?? r.total ?? 0) || 0);
    const dUnique = rows.map((r) => Number(r.unique ?? r.unik ?? 0) || 0);

    if (state.chartKunjungan) state.chartKunjungan.destroy();

    state.chartKunjungan = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Total Kunjungan',
            data: dVisits,
            borderColor: '#0f4c25',
            backgroundColor: 'rgba(15, 76, 37, 0.12)',
            borderWidth: 2.5,
            pointRadius: 3,
            pointBackgroundColor: '#0f4c25',
            fill: true,
            tension: 0.35
          },
          {
            label: 'Unik Harian',
            data: dUnique,
            borderColor: '#d97706',
            backgroundColor: 'rgba(217, 119, 6, 0.08)',
            borderWidth: 2,
            borderDash: [4, 4],
            pointRadius: 3,
            pointBackgroundColor: '#d97706',
            fill: false,
            tension: 0.35
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
      }
    });
  }

  async function refreshDashboard(silent = false) {
    if (!silent) showLoading('Memperbarui laporan...');
    let data = null;
    let visitData = null;
    let errMsg = '';
    try {
      const role = state.user ? state.user.role : 'PUBLIC';
      const userId = state.user ? state.user.userId : '';
      const tasks = [API.getPublicDashboardData(role, userId)];
      if (!silent) {
        tasks.push(API.getVisitStats().catch(() => null));
      }
      const results = await Promise.all(tasks);
      data = results[0];
      visitData = results[1] || null;
    } catch (err) {
      errMsg = err.message;
    } finally {
      if (!silent) hideLoading();
    }

    if (errMsg) {
      if (!silent) Swal.fire('Gagal Memuat', errMsg, 'error');
      return;
    }
    if (data) applyDashboardData(data);
    if (visitData) applyVisitStats(visitData);
  }

  function applyDashboardData(data) {
    const stats = data.stats || { total: 0, masuk: 0, proses: 0, selesai: 0, byBidang: {} };
    state.dashboardReports = Array.isArray(data.reports) ? data.reports : [];

    document.getElementById('statTotal').textContent = stats.total || 0;
    document.getElementById('statMasuk').textContent = stats.masuk || 0;
    document.getElementById('statProses').textContent = stats.proses || 0;
    document.getElementById('statSelesai').textContent = stats.selesai || 0;

    renderChart(stats.byBidang || {});
    renderDashboardList();
    renderDashboardMap(state.dashboardReports);
  }

  function renderChart(byBidang) {
    const ctx = document.getElementById('chartBidang');
    if (!ctx) return;

    const labels = ['Trantibumlinmas', 'Penegakan PHD', 'Gulkarmat'];
    const keys = ['Trantibumlinmas', 'Penegakan_PHD', 'Gulkarmat'];
    const dMasuk = keys.map((k) => (byBidang[k] ? byBidang[k].masuk : 0));
    const dProses = keys.map((k) => (byBidang[k] ? byBidang[k].proses : 0));
    const dSelesai = keys.map((k) => (byBidang[k] ? byBidang[k].selesai : 0));

    if (state.chartBidang) state.chartBidang.destroy();

    state.chartBidang = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Masuk', data: dMasuk, backgroundColor: '#f59e0b', borderRadius: 4 },
          { label: 'Proses', data: dProses, backgroundColor: '#3b82f6', borderRadius: 4 },
          { label: 'Selesai', data: dSelesai, backgroundColor: '#16a34a', borderRadius: 4 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
      }
    });
  }

  function initDashboardMap() {
    if (state.mapDashboard) return;
    state.mapDashboard = L.map('mapDashboard').setView([CFG.DEFAULT_LAT, CFG.DEFAULT_LNG], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(state.mapDashboard);
  }

  function renderDashboardMap(reports) {
    initDashboardMap();
    state.mapDashboardMarkers.forEach((m) => state.mapDashboard.removeLayer(m));
    state.mapDashboardMarkers = [];

    const bounds = [];
    reports.forEach((r) => {
      if (isNaN(r.lat) || isNaN(r.lng)) return;
      const st = String(r.status || '').toLowerCase();
      const color = r.isEmergency
        ? '#dc2626'
        : st === 'selesai'
          ? '#16a34a'
          : st === 'proses'
            ? '#2563eb'
            : '#d97706';

      const marker = L.circleMarker([r.lat, r.lng], {
        radius: r.isEmergency ? 9 : 7,
        fillColor: color,
        color: '#ffffff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9
      }).addTo(state.mapDashboard);

      marker.bindPopup(
        `<div style="min-width:180px">
          <b>${esc(r.reportId)}</b> (${esc(r.status)})<br>
          <span style="font-size:12px">${esc(r.jenisLaporan)}</span><br>
          <span style="font-size:11px;color:#475569">${esc(r.lokasiAlamat)}</span>
        </div>`
      );

      state.mapDashboardMarkers.push(marker);
      bounds.push([r.lat, r.lng]);
    });

    if (bounds.length > 0) {
      state.mapDashboard.fitBounds(bounds, { padding: [25, 25], maxZoom: 14 });
    }
  }

  function renderDashboardList() {
    toggleLatestReportsVisibility();
    if (!canViewLatestReports(state.user)) return;

    const bidang = document.getElementById('filterBidang').value;
    const status = document.getElementById('filterStatus').value;
    const q = document.getElementById('filterSearch').value.trim().toLowerCase();

    const filtered = state.dashboardReports.filter((r) => {
      if (bidang !== 'ALL' && r.kategoriBidang !== bidang) return false;
      if (status !== 'ALL' && String(r.status || '').toLowerCase() !== status.toLowerCase()) return false;
      if (q) {
        const hay = `${r.reportId} ${r.jenisLaporan} ${r.lokasiAlamat} ${r.deskripsi} ${r.namaPelapor}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const container = document.getElementById('dashboardReportList');
    if (filtered.length === 0) {
      container.innerHTML = `<div class="col-span-full text-center py-8 text-sm text-slate-500">Belum ada laporan sesuai filter.</div>`;
      return;
    }

    container.innerHTML = filtered.map((r) => `
      <article class="border border-slate-200 rounded-xl p-3.5 hover:shadow-md transition bg-slate-50/60 flex flex-col justify-between gap-2">
        <div>
          <div class="flex items-start justify-between gap-2">
            <div>
              <span class="text-xs font-extrabold text-[#0b2545]">${esc(r.reportId)}</span>
              ${r.isEmergency ? '<span class="ml-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full badge-darurat">DARURAT</span>' : ''}
            </div>
            <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${statusBadgeClass(r.status)}">${esc(r.status)}</span>
          </div>
          <p class="text-sm font-bold text-slate-800 mt-1">${esc(r.jenisLaporan)}</p>
          <p class="text-xs text-slate-600 line-clamp-2 mt-0.5">${esc(r.deskripsi)}</p>
          <p class="text-[11px] text-slate-500 mt-1.5"><i class="fa-solid fa-location-dot text-emerald-700 mr-1"></i>${esc(r.lokasiAlamat)}</p>
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-slate-200 text-[11px] text-slate-500">
          <span>${esc(r.tanggal)}</span>
          <button data-detail-id="${esc(r.reportId)}" class="font-bold text-[#0f4c25] hover:underline">Lihat Detail &rarr;</button>
        </div>
      </article>
    `).join('');
  }

  function showReportDetail(report) {
    if (!report) return;
    const fotoHtml = report.fotoUrl
      ? `<div class="mt-2">
          <p class="text-xs font-bold text-slate-700 mb-1">Foto Bukti Laporan:</p>
          <a href="${esc(report.fotoUrl)}" target="_blank" rel="noopener">
            <img src="${esc(driveImgUrl(report.fotoUrl))}" alt="Foto Laporan" class="rounded-xl max-h-60 border border-slate-200" />
          </a>
        </div>`
      : '';

    const selesaiHtml = report.fotoSelesaiUrl
      ? `<div class="mt-2">
          <p class="text-xs font-bold text-emerald-800 mb-1">Foto Bukti Penanganan:</p>
          <a href="${esc(report.fotoSelesaiUrl)}" target="_blank" rel="noopener">
            <img src="${esc(driveImgUrl(report.fotoSelesaiUrl))}" alt="Foto Selesai" class="rounded-xl max-h-60 border border-emerald-200" />
          </a>
        </div>`
      : '';

    const mapsUrl = `https://www.google.com/maps?q=${encodeURIComponent(report.lat + ',' + report.lng)}`;

    document.getElementById('modalDetailBody').innerHTML = `
      <div class="flex items-center justify-between">
        <span class="font-extrabold text-[#0b2545] text-base">${esc(report.reportId)}</span>
        <span class="text-xs font-bold px-2.5 py-0.5 rounded-full ${statusBadgeClass(report.status)}">${esc(report.status)}</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
        <div><span class="text-slate-500">Tanggal:</span><br><strong>${esc(report.tanggal)}</strong></div>
        <div><span class="text-slate-500">Bidang:</span><br><strong>${esc(String(report.kategoriBidang || '').replace(/_/g, ' '))}</strong></div>
        <div><span class="text-slate-500">Pelapor:</span><br><strong>${esc(report.namaPelapor || '-')}</strong></div>
        ${report.noHp ? `<div><span class="text-slate-500">No. HP / WA:</span><br><strong>${esc(report.noHp)}</strong></div>` : ''}
      </div>
      <div>
        <p class="text-xs font-bold text-slate-700">Jenis Aduan:</p>
        <p class="font-semibold">${esc(report.jenisLaporan)}</p>
      </div>
      <div>
        <p class="text-xs font-bold text-slate-700">Uraian Kejadian:</p>
        <p class="text-slate-700 whitespace-pre-line">${esc(report.deskripsi)}</p>
      </div>
      <div>
        <p class="text-xs font-bold text-slate-700">Lokasi:</p>
        <p>${esc(report.lokasiAlamat)}</p>
        <a href="${mapsUrl}" target="_blank" rel="noopener" class="inline-block mt-1 text-xs font-bold text-blue-700 hover:underline">
          <i class="fa-solid fa-map-pin mr-1"></i> Buka di Google Maps (${esc(report.lat)}, ${esc(report.lng)})
        </a>
      </div>
      ${report.catatan || report.catatanPetugas ? `
        <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
          <p class="text-xs font-bold text-emerald-800">Catatan Petugas:</p>
          <p class="text-xs text-emerald-900 mt-0.5">${esc(report.catatan || report.catatanPetugas)}</p>
        </div>` : ''}
      ${fotoHtml}
      ${selesaiHtml}
    `;
    openModal('modalDetail');
  }

  // ==================== FORM LAPORAN & MAP PICKER ====================
  function populateJenisAduanDropdown() {
    const bidang = document.getElementById('inpBidang').value;
    const select = document.getElementById('inpJenisAduan');
    if (!bidang) {
      select.innerHTML = '<option value="">-- Pilih Bidang Terlebih Dahulu --</option>';
      return;
    }

    const items = state.categories.filter((c) => c.bidang === bidang);
    if (items.length === 0) {
      select.innerHTML = '<option value="Laporan Umum">Laporan Umum</option>';
      return;
    }

    select.innerHTML = '<option value="">-- Pilih Jenis Aduan --</option>' +
      items.map((c) => {
        const label = `${c.kategori} - ${c.subKategori}`;
        return `<option value="${esc(label)}" data-kat="${esc(c.kategori)}" data-sub="${esc(c.subKategori)}">${esc(label)}</option>`;
      }).join('');
  }

  function initPickerMap() {
    const latInput = document.getElementById('inpLat');
    const lngInput = document.getElementById('inpLng');
    if (!latInput.value) latInput.value = CFG.DEFAULT_LAT;
    if (!lngInput.value) lngInput.value = CFG.DEFAULT_LNG;

    const lat = parseFloat(latInput.value) || CFG.DEFAULT_LAT;
    const lng = parseFloat(lngInput.value) || CFG.DEFAULT_LNG;

    if (!state.mapPicker) {
      state.mapPicker = L.map('mapPicker').setView([lat, lng], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(state.mapPicker);

      state.mapPickerMarker = L.marker([lat, lng], { draggable: true }).addTo(state.mapPicker);
      state.mapPickerMarker.on('dragend', () => {
        const pos = state.mapPickerMarker.getLatLng();
        latInput.value = pos.lat.toFixed(6);
        lngInput.value = pos.lng.toFixed(6);
      });

      state.mapPicker.on('click', (e) => {
        state.mapPickerMarker.setLatLng(e.latlng);
        latInput.value = e.latlng.lat.toFixed(6);
        lngInput.value = e.latlng.lng.toFixed(6);
      });
    } else {
      state.mapPicker.invalidateSize();
    }
  }

  function detectGps() {
    if (!navigator.geolocation) {
      Swal.fire('Tidak Didukung', 'Browser Anda tidak mendukung fitur GPS.', 'warning');
      return;
    }
    showLoading('Mencari lokasi GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        hideLoading();
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        document.getElementById('inpLat').value = lat.toFixed(6);
        document.getElementById('inpLng').value = lng.toFixed(6);
        initPickerMap();
        state.mapPicker.setView([lat, lng], 16);
        state.mapPickerMarker.setLatLng([lat, lng]);
      },
      () => {
        hideLoading();
        Swal.fire('GPS Gagal', 'Aktifkan izin lokasi di browser Anda atau pilih titik langsung di peta.', 'warning');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    );
  }

  function toggleEmergencyStyle(isEmergency) {
    const hdr = document.getElementById('formReportHeader');
    if (isEmergency) {
      hdr.classList.remove('bg-[#0b2545]');
      hdr.classList.add('bg-red-700');
      document.getElementById('inpBidang').value = 'Gulkarmat';
      populateJenisAduanDropdown();
    } else {
      hdr.classList.add('bg-[#0b2545]');
      hdr.classList.remove('bg-red-700');
    }
  }

  async function handleSubmitReport(e) {
    e.preventDefault();
    const jenisSelect = document.getElementById('inpJenisAduan');
    const selectedOpt = jenisSelect.options[jenisSelect.selectedIndex];

    const payload = {
      userId: state.user ? state.user.userId : 'GUEST-PUBLIC',
      namaPelapor: document.getElementById('inpNamaPelapor').value.trim(),
      noHp: document.getElementById('inpNoHp').value.trim(),
      kategoriBidang: document.getElementById('inpBidang').value,
      kategoriAduan: selectedOpt ? (selectedOpt.dataset.kat || '') : '',
      subKategoriAduan: selectedOpt ? (selectedOpt.dataset.sub || '') : '',
      jenisLaporan: jenisSelect.value,
      isEmergency: document.getElementById('chkEmergency').checked,
      deskripsi: document.getElementById('inpDeskripsi').value.trim(),
      lokasiAlamat: document.getElementById('inpLokasiAlamat').value.trim(),
      latitude: document.getElementById('inpLat').value,
      longitude: document.getElementById('inpLng').value,
      fotoBase64: state.reportFoto.base64,
      fileExt: state.reportFoto.ext
    };

    let res = null;
    let errMsg = '';
    showLoading('Mengirim laporan...');
    try {
      res = await API.submitReport(payload);
    } catch (err) {
      errMsg = err.message;
    } finally {
      // Langsung tutup animasi loading sebelum popup / refresh
      hideLoading();
    }

    if (errMsg) {
      Swal.fire('Error', errMsg, 'error');
      return;
    }

    if (res && res.success) {
      document.getElementById('formReport').reset();
      state.reportFoto = { base64: '', ext: 'jpg' };
      document.getElementById('fotoPreviewWrap').classList.add('hidden');
      toggleEmergencyStyle(false);
      if (state.user) {
        document.getElementById('inpNamaPelapor').value = state.user.nama || '';
        if (state.user.noHp) document.getElementById('inpNoHp').value = state.user.noHp;
      }

      switchView('beranda');
      // Segarkan dashboard diam-diam di latar belakang
      refreshDashboard(true);
      if (state.adminLoaded) syncAdminResource('reports');

      Swal.fire({
        icon: 'success',
        title: 'Laporan Terkirim!',
        html: `ID Tiket Anda: <b>${esc(res.reportId)}</b><br><span class="text-sm">${esc(res.message)}</span>`
      });
    } else {
      Swal.fire('Gagal', (res && res.message) || 'Laporan gagal dikirim.', 'error');
    }
  }

  // ==================== KONTAK & MEDSOS ====================
  function renderContacts() {
    const pejabat = state.contacts.filter((c) => c.tipe === 'Pejabat');
    const petugas = state.contacts.filter((c) => c.tipe === 'Petugas');
    const fb = state.contacts.filter((c) => c.tipe === 'Facebook');

    const cardPhone = (c) => {
      const wa = normalizeWaPhone(c.noHpUrl);
      const tel = String(c.noHpUrl || '').replace(/[^0-9+]/g, '');
      return `
        <div class="bg-white rounded-2xl p-4 shadow-sm border ${c.isEmergency ? 'border-red-300 bg-red-50/40' : 'border-slate-200'} flex flex-col justify-between gap-3">
          <div>
            <div class="flex items-start justify-between gap-2">
              <p class="font-bold text-slate-800 text-sm">${esc(c.nama)}</p>
              ${c.isEmergency ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full badge-darurat shrink-0">DARURAT</span>' : ''}
            </div>
            <p class="text-xs text-slate-600 mt-0.5">${esc(c.jabatan)}</p>
            <p class="text-[11px] font-semibold text-[#0f4c25] mt-1">${esc(c.bidang)}</p>
            <p class="text-xs font-mono text-slate-700 mt-1.5">${esc(c.noHpUrl)}</p>
          </div>
          <div class="flex gap-2">
            <a href="tel:${esc(tel)}" class="flex-1 text-center text-xs font-bold py-2 rounded-lg bg-[#0b2545] text-white hover:bg-slate-800">
              <i class="fa-solid fa-phone mr-1"></i> Telepon
            </a>
            <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener" class="flex-1 text-center text-xs font-bold py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">
              <i class="fa-brands fa-whatsapp mr-1"></i> WhatsApp
            </a>
          </div>
        </div>`;
    };

    document.getElementById('kontakPetugasList').innerHTML = petugas.length
      ? petugas.map(cardPhone).join('')
      : '<p class="text-sm text-slate-500">Belum ada data kontak petugas.</p>';

    document.getElementById('kontakPejabatList').innerHTML = pejabat.length
      ? pejabat.map(cardPhone).join('')
      : '<p class="text-sm text-slate-500">Belum ada data kontak pejabat.</p>';

    document.getElementById('kontakFacebookList').innerHTML = fb.length
      ? fb.map((c) => `
        <a href="${esc(c.noHpUrl)}" target="_blank" rel="noopener" class="bg-white rounded-2xl p-4 shadow-sm border border-blue-200 hover:shadow-md transition flex items-start gap-3">
          <div class="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <i class="fa-brands fa-facebook-f text-xl"></i>
          </div>
          <div>
            <p class="font-bold text-slate-800 text-sm">${esc(c.nama)}</p>
            <p class="text-xs text-slate-600 mt-0.5">${esc(c.jabatan)}</p>
            <p class="text-xs font-semibold text-blue-700 mt-1">@${esc(c.bidang)}</p>
          </div>
        </a>`).join('')
      : '<p class="text-sm text-slate-500">Belum ada tautan media sosial.</p>';
  }

  // ==================== AUTH ====================
  async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;

    let res = null;
    let errMsg = '';
    showLoading('Memverifikasi akun...');
    try {
      res = await API.loginUser(email, password);
    } catch (err) {
      errMsg = err.message;
    } finally {
      hideLoading();
    }

    if (errMsg) {
      Swal.fire('Error', errMsg, 'error');
      return;
    }

    if (res && res.success) {
      state.user = res.user;
      state.adminLoaded = false;
      state.lastAdminFetch = 0;
      safeStorage.set(CFG.STORAGE_KEY, JSON.stringify(res.user));
      syncAuthUi();
      document.getElementById('formLogin').reset();
      showToast('success', `Selamat datang, ${res.user.nama}!`);

      if (isAdminRole(res.user.role)) {
        switchView('admin');
        refreshDashboard(true);
      } else {
        switchView('beranda');
        refreshDashboard(true);
      }
    } else {
      Swal.fire('Login Gagal', (res && res.message) || 'Email atau password salah.', 'error');
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    let res = null;
    let errMsg = '';
    showLoading('Mendaftarkan akun...');
    try {
      res = await API.registerUser({
        nama: document.getElementById('regNama').value.trim(),
        email: document.getElementById('regEmail').value.trim(),
        noHp: document.getElementById('regNoHp').value.trim(),
        nik: document.getElementById('regNik').value.trim(),
        password: document.getElementById('regPassword').value
      });
    } catch (err) {
      errMsg = err.message;
    } finally {
      hideLoading();
    }

    if (errMsg) {
      Swal.fire('Error', errMsg, 'error');
      return;
    }

    if (res && res.success) {
      Swal.fire('Berhasil', res.message, 'success');
      document.getElementById('formRegister').reset();
      document.getElementById('tabAuthLogin').click();
    } else {
      Swal.fire('Gagal', (res && res.message) || 'Registrasi gagal.', 'error');
    }
  }

  // ==================== ADMIN PANEL ====================
  async function loadAdminData(options = {}) {
    if (!state.user) return;
    const { force = false, silent = false } = options;
    document.getElementById('lblAdminScope').textContent = `Akses Role: ${String(state.user.role || '').replace(/_/g, ' ')}`;

    // Hindari fetch berulang jika baru saja dimuat (< 15 detik) dan bukan refresh manual
    if (!force && state.adminLoaded && Date.now() - state.lastAdminFetch < 15000) {
      return;
    }

    const useSilent = silent || (!force && state.adminLoaded);
    if (!useSilent) {
      showLoading('Memuat data panel admin...');
    }

    let results = null;
    let errMsg = '';
    const isSuper = state.user.role === 'Super_Admin';
    try {
      const tasks = [API.getAdminReports(state.user.role)];
      if (isSuper) {
        tasks.push(API.getCategoryData(), API.getUsersList(), API.getContactsData());
      }
      results = await Promise.all(tasks);
    } catch (err) {
      errMsg = err.message;
    } finally {
      if (!useSilent) hideLoading();
    }

    if (errMsg) {
      if (!useSilent) Swal.fire('Gagal Memuat Admin', errMsg, 'error');
      return;
    }

    state.adminReports = Array.isArray(results[0]) ? results[0] : [];
    renderAdminReports();

    if (isSuper) {
      state.categories = Array.isArray(results[1]) ? results[1] : [];
      state.users = Array.isArray(results[2]) ? results[2] : [];
      state.contacts = Array.isArray(results[3]) ? results[3] : [];
      renderAdminKategori();
      renderAdminUsers();
      renderAdminKontak();
      renderContacts();
      populateJenisAduanDropdown();
    }
    state.adminLoaded = true;
    state.lastAdminFetch = Date.now();
  }

  // Sinkronisasi diam-diam HANYA 1 resource yang berubah (bukan 4 sekaligus)
  async function syncAdminResource(scope) {
    if (!state.user) return;
    try {
      if (scope === 'reports') {
        const data = await API.getAdminReports(state.user.role);
        state.adminReports = Array.isArray(data) ? data : [];
        renderAdminReports();
      } else if (scope === 'kategori') {
        const data = await API.getCategoryData();
        state.categories = Array.isArray(data) ? data : [];
        renderAdminKategori();
        populateJenisAduanDropdown();
      } else if (scope === 'users') {
        const data = await API.getUsersList();
        state.users = Array.isArray(data) ? data : [];
        renderAdminUsers();
      } else if (scope === 'kontak') {
        const data = await API.getContactsData();
        state.contacts = Array.isArray(data) ? data : [];
        renderAdminKontak();
        renderContacts();
      }
      state.lastAdminFetch = Date.now();
    } catch (err) {
      // Abaikan error latar belakang agar UX tidak terganggu
    }
  }

  function renderAdminReports() {
    const q = document.getElementById('adminSearchLaporan').value.trim().toLowerCase();
    const st = document.getElementById('adminFilterStatus').value;
    const isSuper = state.user && state.user.role === 'Super_Admin';

    const list = state.adminReports.filter((r) => {
      if (st !== 'ALL' && String(r.status || '').toLowerCase() !== st.toLowerCase()) return false;
      if (q && !`${r.reportId} ${r.namaPelapor} ${r.lokasiAlamat} ${r.jenisLaporan}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const tbody = document.getElementById('adminLaporanTbody');
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-500">Tidak ada laporan.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((r) => `
      <tr class="hover:bg-slate-50">
        <td class="p-2.5 whitespace-nowrap">
          <div class="font-bold text-[#0b2545]">${esc(r.reportId)}</div>
          <div class="text-[11px] text-slate-500">${esc(r.tanggal)}</div>
          ${r.isEmergency ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded badge-darurat">DARURAT</span>' : ''}
        </td>
        <td class="p-2.5">
          <div class="font-semibold">${esc(r.namaPelapor)}</div>
          <div class="text-[11px] text-slate-500">${esc(r.noHp)}</div>
          <div class="text-[11px] text-slate-600">${esc(r.lokasiAlamat)}</div>
        </td>
        <td class="p-2.5">
          <div class="font-semibold text-[#0f4c25]">${esc(String(r.kategoriBidang || '').replace(/_/g, ' '))}</div>
          <div class="text-[11px] text-slate-600">${esc(r.jenisLaporan)}</div>
        </td>
        <td class="p-2.5">
          <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${statusBadgeClass(r.status)}">${esc(r.status)}</span>
        </td>
        <td class="p-2.5 text-center whitespace-nowrap space-x-1">
          <button data-adm-detail="${esc(r.reportId)}" class="px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 text-xs" title="Detail"><i class="fa-solid fa-eye"></i></button>
          <button data-adm-update="${esc(r.reportId)}" class="px-2 py-1 rounded bg-[#0f4c25] text-white hover:bg-emerald-800 text-xs" title="Update Status"><i class="fa-solid fa-pen-to-square"></i></button>
          <button data-adm-print="${esc(r.reportId)}" class="px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 text-xs" title="Cetak Disposisi"><i class="fa-solid fa-print"></i></button>
          ${isSuper ? `<button data-adm-del="${esc(r.reportId)}" class="px-2 py-1 rounded bg-red-600 text-white hover:bg-red-700 text-xs" title="Hapus"><i class="fa-solid fa-trash"></i></button>` : ''}
        </td>
      </tr>
    `).join('');
  }

  function renderAdminKategori() {
    document.getElementById('adminKategoriTbody').innerHTML = state.categories.map((c) => `
      <tr class="hover:bg-slate-50">
        <td class="p-2.5 font-mono text-xs">${esc(c.idKategori)}</td>
        <td class="p-2.5">${esc(c.bidang)}</td>
        <td class="p-2.5 font-semibold">${esc(c.kategori)}</td>
        <td class="p-2.5">${esc(c.subKategori)}</td>
        <td class="p-2.5 text-center whitespace-nowrap space-x-1">
          <button data-kat-edit="${esc(c.idKategori)}" class="px-2 py-1 rounded bg-amber-500 text-white text-xs"><i class="fa-solid fa-pen"></i></button>
          <button data-kat-del="${esc(c.idKategori)}" class="px-2 py-1 rounded bg-red-600 text-white text-xs"><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>`).join('');
  }

  function renderAdminUsers() {
    document.getElementById('adminUsersTbody').innerHTML = state.users.map((u) => `
      <tr class="hover:bg-slate-50">
        <td class="p-2.5 font-mono text-xs">${esc(u.userId)}</td>
        <td class="p-2.5"><div class="font-semibold">${esc(u.nama)}</div><div class="text-[11px] text-slate-500">${esc(u.email)}</div></td>
        <td class="p-2.5">${esc(u.noHp)}</td>
        <td class="p-2.5"><span class="text-xs font-bold px-2 py-0.5 rounded bg-slate-200">${esc(u.role)}</span></td>
        <td class="p-2.5 text-center whitespace-nowrap space-x-1">
          <button data-usr-edit="${esc(u.userId)}" class="px-2 py-1 rounded bg-amber-500 text-white text-xs"><i class="fa-solid fa-pen"></i></button>
          <button data-usr-del="${esc(u.userId)}" class="px-2 py-1 rounded bg-red-600 text-white text-xs"><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>`).join('');
  }

  function renderAdminKontak() {
    document.getElementById('adminKontakTbody').innerHTML = state.contacts.map((c) => `
      <tr class="hover:bg-slate-50">
        <td class="p-2.5"><span class="text-xs font-bold px-2 py-0.5 rounded bg-slate-200">${esc(c.tipe)}</span> ${c.isEmergency ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded badge-darurat">DARURAT</span>' : ''}</td>
        <td class="p-2.5"><div class="font-semibold">${esc(c.nama)}</div><div class="text-[11px] text-slate-500">${esc(c.jabatan)}</div></td>
        <td class="p-2.5 text-xs">${esc(c.bidang)}</td>
        <td class="p-2.5 text-xs break-all">${esc(c.noHpUrl)}</td>
        <td class="p-2.5 text-center">${esc(c.urutan)}</td>
        <td class="p-2.5 text-center whitespace-nowrap space-x-1">
          <button data-ktk-edit="${esc(c.idKontak)}" class="px-2 py-1 rounded bg-amber-500 text-white text-xs"><i class="fa-solid fa-pen"></i></button>
          <button data-ktk-del="${esc(c.idKontak)}" class="px-2 py-1 rounded bg-red-600 text-white text-xs"><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>`).join('');
  }

  function syncKontakFormLabels() {
    const tipe = document.getElementById('ktkTipe').value;
    document.getElementById('ktkEmergencyWrap').classList.toggle('hidden', tipe !== 'Petugas');
    document.getElementById('ktkBidangLabel').textContent = tipe === 'Facebook' ? 'Username Facebook (tanpa @)' : 'Bidang / Unit';
    document.getElementById('ktkValLabel').textContent = tipe === 'Facebook' ? 'URL Halaman Facebook *' : 'No. HP / WhatsApp *';
  }

  async function printDisposition(reportId) {
    const win = window.open('', '_blank');
    if (win) win.document.write('<p style="font-family:sans-serif;padding:24px">Menyiapkan Lembar Disposisi...</p>');
    let res = null;
    let errMsg = '';
    showLoading('Menyiapkan Lembar Disposisi...');
    try {
      res = await API.getDispositionHtml(reportId);
    } catch (err) {
      errMsg = err.message;
    } finally {
      hideLoading();
    }

    if (errMsg) {
      if (win) win.close();
      Swal.fire('Error', errMsg, 'error');
      return;
    }

    if (win && res && res.html) {
      win.document.open();
      win.document.write(res.html);
      win.document.close();
    } else {
      if (win) win.close();
      Swal.fire('Gagal', 'Pop-up diblokir browser. Izinkan pop-up untuk mencetak Lembar Disposisi.', 'warning');
    }
  }

  // ==================== INISIALISASI EVENT ====================
  function bindEvents() {
    document.getElementById('footerYear').textContent = new Date().getFullYear();

    // Navigasi utama
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.action === 'logout') return handleLogout();
        switchView(btn.dataset.nav);
      });
    });

    document.getElementById('btnLogoutDesktop').addEventListener('click', handleLogout);
    document.getElementById('btnLogoutMobileBar').addEventListener('click', handleLogout);

    // Hero CTA
    document.getElementById('btnHeroLapor').addEventListener('click', () => {
      document.getElementById('chkEmergency').checked = false;
      toggleEmergencyStyle(false);
      switchView('lapor');
    });
    document.getElementById('btnHeroDarurat').addEventListener('click', () => {
      document.getElementById('chkEmergency').checked = true;
      toggleEmergencyStyle(true);
      switchView('lapor');
    });

    // Dashboard filter
    document.getElementById('btnRefreshDashboard').addEventListener('click', () => refreshDashboard(false));
    ['filterBidang', 'filterStatus', 'filterSearch'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderDashboardList);
      document.getElementById(id).addEventListener('change', renderDashboardList);
    });

    document.getElementById('dashboardReportList').addEventListener('click', (e) => {
      if (!canViewLatestReports(state.user)) return;
      const btn = e.target.closest('[data-detail-id]');
      if (!btn) return;
      const report = state.dashboardReports.find((r) => r.reportId === btn.dataset.detailId);
      showReportDetail(report);
    });

    // Form laporan
    document.getElementById('chkEmergency').addEventListener('change', (e) => toggleEmergencyStyle(e.target.checked));
    document.getElementById('inpBidang').addEventListener('change', populateJenisAduanDropdown);
    document.getElementById('btnGetGps').addEventListener('click', detectGps);
    document.getElementById('formReport').addEventListener('submit', handleSubmitReport);

    document.getElementById('inpFoto').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      let errMsg = '';
      showLoading('Mengompres foto...');
      try {
        const compressed = await compressImage(file);
        state.reportFoto = compressed;
        document.getElementById('fotoPreview').src = compressed.base64;
        document.getElementById('fotoPreviewWrap').classList.remove('hidden');
      } catch (err) {
        errMsg = err.message;
      } finally {
        hideLoading();
      }
      if (errMsg) Swal.fire('Gagal Foto', errMsg, 'error');
    });

    document.getElementById('btnClearFoto').addEventListener('click', () => {
      state.reportFoto = { base64: '', ext: 'jpg' };
      document.getElementById('inpFoto').value = '';
      document.getElementById('fotoPreviewWrap').classList.add('hidden');
    });

    // Auth tabs
    document.getElementById('tabAuthLogin').addEventListener('click', () => {
      document.getElementById('formLogin').classList.remove('hidden');
      document.getElementById('formRegister').classList.add('hidden');
      document.getElementById('tabAuthLogin').className = 'flex-1 py-3 text-sm font-bold bg-[#0b2545] text-white';
      document.getElementById('tabAuthRegister').className = 'flex-1 py-3 text-sm font-bold bg-slate-100 text-slate-700';
    });
    document.getElementById('tabAuthRegister').addEventListener('click', () => {
      document.getElementById('formRegister').classList.remove('hidden');
      document.getElementById('formLogin').classList.add('hidden');
      document.getElementById('tabAuthRegister').className = 'flex-1 py-3 text-sm font-bold bg-[#0b2545] text-white';
      document.getElementById('tabAuthLogin').className = 'flex-1 py-3 text-sm font-bold bg-slate-100 text-slate-700';
    });
    document.getElementById('formLogin').addEventListener('submit', handleLogin);
    document.getElementById('formRegister').addEventListener('submit', handleRegister);

    // Tutup modal
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });

    // Admin sub-tabs
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.adminTab;
        document.querySelectorAll('.admin-tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        ['laporan', 'kategori', 'users', 'kontak'].forEach((t) => {
          document.getElementById(`admin-tab-${t}`).classList.toggle('hidden', t !== target);
        });
      });
    });

    document.getElementById('adminSearchLaporan').addEventListener('input', renderAdminReports);
    document.getElementById('adminFilterStatus').addEventListener('change', renderAdminReports);
    document.getElementById('btnAdminRefreshLaporan').addEventListener('click', () => loadAdminData({ force: true }));

    // Delegated aksi tabel laporan admin
    document.getElementById('adminLaporanTbody').addEventListener('click', async (e) => {
      const btnDetail = e.target.closest('[data-adm-detail]');
      if (btnDetail) {
        return showReportDetail(state.adminReports.find((r) => r.reportId === btnDetail.dataset.admDetail));
      }

      const btnUpd = e.target.closest('[data-adm-update]');
      if (btnUpd) {
        const r = state.adminReports.find((x) => x.reportId === btnUpd.dataset.admUpdate);
        if (!r) return;
        document.getElementById('updReportId').value = r.reportId;
        document.getElementById('updReportIdLabel').textContent = r.reportId;
        document.getElementById('updStatus').value = r.status;
        document.getElementById('updPetugas').value = r.petugasPJ || (state.user ? state.user.nama : '');
        document.getElementById('updCatatan').value = r.catatanPetugas || '';
        document.getElementById('updFoto').value = '';
        state.updFoto = { base64: '', ext: 'jpg' };
        openModal('modalUpdateStatus');
        return;
      }

      const btnPrint = e.target.closest('[data-adm-print]');
      if (btnPrint) return printDisposition(btnPrint.dataset.admPrint);

      const btnDel = e.target.closest('[data-adm-del]');
      if (btnDel) {
        const id = btnDel.dataset.admDel;
        const ok = await Swal.fire({
          title: `Hapus ${id}?`,
          text: 'Laporan yang dihapus tidak bisa dikembalikan.',
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'Ya, Hapus',
          cancelButtonText: 'Batal',
          confirmButtonColor: '#dc2626'
        });
        if (!ok.isConfirmed) return;

        let res = null;
        let errMsg = '';
        showLoading('Menghapus laporan...');
        try {
          res = await API.deleteReport(id, state.user.role);
        } catch (err) {
          errMsg = err.message;
        } finally {
          hideLoading();
        }

        if (errMsg) return Swal.fire('Error', errMsg, 'error');

        if (res && res.success) {
          state.adminReports = state.adminReports.filter((r) => r.reportId !== id);
          state.dashboardReports = state.dashboardReports.filter((r) => r.reportId !== id);
          renderAdminReports();
          renderDashboardList();
          showToast('success', res.message || 'Laporan berhasil dihapus.');
          refreshDashboard(true);
        } else {
          Swal.fire('Gagal', (res && res.message) || 'Gagal menghapus laporan.', 'error');
        }
      }
    });

    document.getElementById('updFoto').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        state.updFoto = await compressImage(file);
      } catch (err) {
        Swal.fire('Error', err.message, 'error');
      }
    });

    document.getElementById('formUpdateStatus').addEventListener('submit', async (e) => {
      e.preventDefault();
      const reportId = document.getElementById('updReportId').value;
      const newStatus = document.getElementById('updStatus').value;
      const catatan = document.getElementById('updCatatan').value.trim();
      const petugasNama = document.getElementById('updPetugas').value.trim();

      let res = null;
      let errMsg = '';
      showLoading('Memperbarui status...');
      try {
        res = await API.updateReportStatus({
          reportId,
          newStatus,
          catatan,
          petugasNama,
          fotoBase64: state.updFoto.base64,
          fileExt: state.updFoto.ext
        });
      } catch (err) {
        errMsg = err.message;
      } finally {
        hideLoading();
      }

      if (errMsg) return Swal.fire('Error', errMsg, 'error');

      if (res && res.success) {
        closeModal('modalUpdateStatus');

        // Pembaruan instan di layar tanpa menunggu reload server
        const localAdmin = state.adminReports.find((x) => x.reportId === reportId);
        if (localAdmin) {
          localAdmin.status = newStatus;
          localAdmin.petugasPJ = petugasNama;
          localAdmin.catatanPetugas = catatan;
          renderAdminReports();
        }
        const localDash = state.dashboardReports.find((x) => x.reportId === reportId);
        if (localDash) {
          localDash.status = newStatus;
          localDash.catatan = catatan;
          renderDashboardList();
        }

        // Sinkronisasi diam-diam (hanya laporan + dashboard)
        syncAdminResource('reports');
        refreshDashboard(true);

        if (res.waUrl) {
          const sendWa = await Swal.fire({
            icon: 'success',
            title: 'Status Diperbarui!',
            text: 'Kirim notifikasi pembaruan ke WhatsApp pelapor sekarang?',
            showCancelButton: true,
            confirmButtonText: 'Buka WhatsApp',
            cancelButtonText: 'Nanti Saja',
            confirmButtonColor: '#16a34a'
          });
          if (sendWa.isConfirmed) window.open(res.waUrl, '_blank');
        } else {
          showToast('success', res.message || 'Status berhasil diperbarui.');
        }
      } else {
        Swal.fire('Gagal', (res && res.message) || 'Gagal memperbarui status.', 'error');
      }
    });

    // CRUD Kategori
    document.getElementById('btnAddCategory').addEventListener('click', () => {
      document.getElementById('formKategori').reset();
      document.getElementById('katId').value = '';
      document.getElementById('modalKategoriTitle').textContent = 'Tambah Kategori';
      openModal('modalKategori');
    });
    document.getElementById('adminKategoriTbody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-kat-edit]');
      if (editBtn) {
        const c = state.categories.find((x) => x.idKategori === editBtn.dataset.katEdit);
        if (!c) return;
        document.getElementById('katId').value = c.idKategori;
        document.getElementById('katBidang').value = c.bidang;
        document.getElementById('katNama').value = c.kategori;
        document.getElementById('katSub').value = c.subKategori;
        document.getElementById('modalKategoriTitle').textContent = 'Edit Kategori';
        openModal('modalKategori');
        return;
      }
      const delBtn = e.target.closest('[data-kat-del]');
      if (delBtn) {
        const id = delBtn.dataset.katDel;
        const ok = await Swal.fire({ title: 'Hapus kategori?', icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc2626' });
        if (!ok.isConfirmed) return;

        let res = null;
        let errMsg = '';
        showLoading('Menghapus...');
        try {
          res = await API.deleteCategory(id);
        } catch (err) {
          errMsg = err.message;
        } finally {
          hideLoading();
        }

        if (errMsg) return Swal.fire('Error', errMsg, 'error');
        if (res && res.success) {
          state.categories = state.categories.filter((c) => c.idKategori !== id);
          renderAdminKategori();
          populateJenisAduanDropdown();
          showToast('success', res.message || 'Kategori dihapus.');
        } else {
          Swal.fire('Gagal', (res && res.message) || 'Gagal menghapus kategori.', 'error');
        }
      }
    });
    document.getElementById('formKategori').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('katId').value;
      const data = {
        idKategori: id,
        bidang: document.getElementById('katBidang').value,
        kategori: document.getElementById('katNama').value.trim(),
        subKategori: document.getElementById('katSub').value.trim()
      };

      let res = null;
      let errMsg = '';
      showLoading('Menyimpan kategori...');
      try {
        res = id ? await API.updateCategory(data) : await API.addCategory(data);
      } catch (err) {
        errMsg = err.message;
      } finally {
        hideLoading();
      }

      if (errMsg) return Swal.fire('Error', errMsg, 'error');
      if (res && res.success) {
        closeModal('modalKategori');
        showToast('success', res.message || 'Kategori disimpan.');
        syncAdminResource('kategori');
      } else {
        Swal.fire('Gagal', (res && res.message) || 'Gagal menyimpan kategori.', 'error');
      }
    });

    // CRUD Users
    document.getElementById('btnAddUser').addEventListener('click', () => {
      document.getElementById('formUser').reset();
      document.getElementById('usrId').value = '';
      document.getElementById('usrEmailWrap').classList.remove('hidden');
      document.getElementById('usrNikWrap').classList.remove('hidden');
      document.getElementById('usrPassLabel').textContent = 'Password *';
      document.getElementById('usrPassword').required = true;
      document.getElementById('modalUserTitle').textContent = 'Tambah Akun Petugas';
      openModal('modalUser');
    });
    document.getElementById('adminUsersTbody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-usr-edit]');
      if (editBtn) {
        const u = state.users.find((x) => x.userId === editBtn.dataset.usrEdit);
        if (!u) return;
        document.getElementById('usrId').value = u.userId;
        document.getElementById('usrNama').value = u.nama;
        document.getElementById('usrNoHp').value = u.noHp;
        document.getElementById('usrRole').value = u.role;
        document.getElementById('usrPassword').value = '';
        document.getElementById('usrPassword').required = false;
        document.getElementById('usrEmailWrap').classList.add('hidden');
        document.getElementById('usrNikWrap').classList.add('hidden');
        document.getElementById('usrPassLabel').textContent = 'Password Baru (kosongkan jika tidak diubah)';
        document.getElementById('modalUserTitle').textContent = 'Edit Akun';
        openModal('modalUser');
        return;
      }
      const delBtn = e.target.closest('[data-usr-del]');
      if (delBtn) {
        const id = delBtn.dataset.usrDel;
        const ok = await Swal.fire({ title: 'Hapus akun ini?', icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc2626' });
        if (!ok.isConfirmed) return;

        let res = null;
        let errMsg = '';
        showLoading('Menghapus...');
        try {
          res = await API.deleteUser(id);
        } catch (err) {
          errMsg = err.message;
        } finally {
          hideLoading();
        }

        if (errMsg) return Swal.fire('Error', errMsg, 'error');
        if (res && res.success) {
          state.users = state.users.filter((u) => u.userId !== id);
          renderAdminUsers();
          showToast('success', res.message || 'Akun dihapus.');
        } else {
          Swal.fire('Gagal', (res && res.message) || 'Gagal menghapus akun.', 'error');
        }
      }
    });
    document.getElementById('formUser').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('usrId').value;
      const data = {
        userId: id,
        nama: document.getElementById('usrNama').value.trim(),
        email: document.getElementById('usrEmail').value.trim(),
        noHp: document.getElementById('usrNoHp').value.trim(),
        nik: document.getElementById('usrNik').value.trim(),
        role: document.getElementById('usrRole').value,
        password: document.getElementById('usrPassword').value
      };

      let res = null;
      let errMsg = '';
      showLoading('Menyimpan akun...');
      try {
        res = id ? await API.updateUserRole(data) : await API.addOfficer(data);
      } catch (err) {
        errMsg = err.message;
      } finally {
        hideLoading();
      }

      if (errMsg) return Swal.fire('Error', errMsg, 'error');
      if (res && res.success) {
        closeModal('modalUser');
        showToast('success', res.message || 'Akun disimpan.');
        syncAdminResource('users');
      } else {
        Swal.fire('Gagal', (res && res.message) || 'Gagal menyimpan akun.', 'error');
      }
    });

    // CRUD Kontak & Medsos
    document.getElementById('ktkTipe').addEventListener('change', syncKontakFormLabels);
    document.getElementById('btnAddContact').addEventListener('click', () => {
      document.getElementById('formKontak').reset();
      document.getElementById('ktkId').value = '';
      document.getElementById('modalKontakTitle').textContent = 'Tambah Kontak / Medsos';
      syncKontakFormLabels();
      openModal('modalKontak');
    });
    document.getElementById('adminKontakTbody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-ktk-edit]');
      if (editBtn) {
        const c = state.contacts.find((x) => x.idKontak === editBtn.dataset.ktkEdit);
        if (!c) return;
        document.getElementById('ktkId').value = c.idKontak;
        document.getElementById('ktkTipe').value = c.tipe;
        document.getElementById('ktkNama').value = c.nama;
        document.getElementById('ktkJabatan').value = c.jabatan;
        document.getElementById('ktkBidang').value = c.bidang;
        document.getElementById('ktkVal').value = c.noHpUrl;
        document.getElementById('ktkEmergency').checked = Boolean(c.isEmergency);
        document.getElementById('ktkUrutan').value = c.urutan || 1;
        document.getElementById('modalKontakTitle').textContent = 'Edit Kontak / Medsos';
        syncKontakFormLabels();
        openModal('modalKontak');
        return;
      }
      const delBtn = e.target.closest('[data-ktk-del]');
      if (delBtn) {
        const id = delBtn.dataset.ktkDel;
        const ok = await Swal.fire({ title: 'Hapus kontak ini?', icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc2626' });
        if (!ok.isConfirmed) return;

        let res = null;
        let errMsg = '';
        showLoading('Menghapus...');
        try {
          res = await API.deleteContact(id, state.user.role);
        } catch (err) {
          errMsg = err.message;
        } finally {
          hideLoading();
        }

        if (errMsg) return Swal.fire('Error', errMsg, 'error');
        if (res && res.success) {
          state.contacts = state.contacts.filter((c) => c.idKontak !== id);
          renderAdminKontak();
          renderContacts();
          showToast('success', res.message || 'Kontak dihapus.');
        } else {
          Swal.fire('Gagal', (res && res.message) || 'Gagal menghapus kontak.', 'error');
        }
      }
    });
    document.getElementById('formKontak').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('ktkId').value;
      const data = {
        idKontak: id,
        tipe: document.getElementById('ktkTipe').value,
        nama: document.getElementById('ktkNama').value.trim(),
        jabatan: document.getElementById('ktkJabatan').value.trim(),
        bidang: document.getElementById('ktkBidang').value.trim(),
        noHpUrl: document.getElementById('ktkVal').value.trim(),
        isEmergency: document.getElementById('ktkEmergency').checked,
        urutan: parseInt(document.getElementById('ktkUrutan').value, 10) || 1
      };

      let res = null;
      let errMsg = '';
      showLoading('Menyimpan kontak...');
      try {
        res = id
          ? await API.updateContact(data, state.user.role)
          : await API.addContact(data, state.user.role);
      } catch (err) {
        errMsg = err.message;
      } finally {
        hideLoading();
      }

      if (errMsg) return Swal.fire('Error', errMsg, 'error');
      if (res && res.success) {
        closeModal('modalKontak');
        showToast('success', res.message || 'Kontak disimpan.');
        syncAdminResource('kontak');
      } else {
        Swal.fire('Gagal', (res && res.message) || 'Gagal menyimpan kontak.', 'error');
      }
    });
  }

  // Registrasi PWA Service Worker (hanya di HTTPS atau localhost)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  document.addEventListener('DOMContentLoaded', () => {
    loadSession();
    bindEvents();
    loadInitialData();
  });
})();
