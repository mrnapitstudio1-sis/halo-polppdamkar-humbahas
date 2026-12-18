/**
 * APP: Halo Pol PP Damkar Humbahas (Backend JSON API untuk GitHub Pages)
 * PLATFORM: Google Apps Script + Google Sheets + Google Drive
 */

const SPREADSHEET_ID = ""; // Isi jika Apps Script dibuat terpisah dari Google Sheets
const DRIVE_FOLDER_ID = "1xZXaoZ3j5G_SFH1zmyNM1O3q8phirYOO";

/**
 * HELPER: GENERATE ID LAPORAN OTOMATIS
 */
function generateReportId(isEmergency) {
  const prefix = isEmergency ? 'EMG-' : 'REP-';
  return prefix + Date.now().toString().slice(-6);
}

/**
 * HELPER: KONVERSI TANGGAL SHEETS KE STRING AMAN (WIB)
 */
function formatSheetDate(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'dd/MM/yyyy, HH:mm:ss');
  }
  return String(val);
}

/**
 * HELPER: BACA NILAI BOOLEAN/STRING IS_EMERGENCY
 */
function parseIsEmergency(val) {
  return val === true || String(val).trim().toUpperCase() === 'TRUE';
}

/**
 * HELPER: NORMALISASI NOMOR WHATSAPP KE FORMAT 62...
 */
function formatPhoneForWa(raw) {
  let digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }
  return digits;
}

/**
 * HELPER: RESPONSE JSON
 */
function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getDb() {
  if (SPREADSHEET_ID && SPREADSHEET_ID.trim() !== "") {
    return SpreadsheetApp.openById(SPREADSHEET_ID.trim());
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * ENDPOINT GET: Cek status API atau buka cetak Lembar Disposisi
 */
function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  if (params.action === 'disposition' && params.id) {
    return HtmlService.createHtmlOutput(getDispositionHtmlContent(params.id))
      .setTitle('Lembar Disposisi - ' + params.id)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return jsonResponse_({
    success: true,
    app: 'Halo Pol PP Damkar Humbahas API',
    status: 'online',
    timestamp: Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy, HH:mm:ss')
  });
}

/**
 * ENDPOINT POST: Router utama untuk semua request dari GitHub Pages
 * Catatan: Frontend mengirim Content-Type: text/plain agar bebas CORS preflight
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || '').trim();
    const p = body.payload || {};

    let result;
    switch (action) {
      case 'getBootstrapPublic':
        result = {
          categories: getCategoryData(),
          contacts: getContactsData(),
          dashboard: getPublicDashboardData(p.userRole || 'PUBLIC', p.userId || '')
        };
        break;
      case 'setupDatabase':
        result = setupDatabase();
        break;
      case 'getCategoryData':
        result = getCategoryData();
        break;
      case 'registerUser':
        result = registerUser(p);
        break;
      case 'loginUser':
        result = loginUser(p.email, p.password);
        break;
      case 'submitReport':
        result = submitReport(p);
        break;
      case 'updateReportStatus':
        result = updateReportStatus(
          p.reportId, p.newStatus, p.catatan, p.petugasNama, p.fotoBase64, p.fileExt
        );
        break;
      case 'getPublicDashboardData':
        result = getPublicDashboardData(p.userRole, p.userId);
        break;
      case 'getAdminReports':
        result = getAdminReports(p.userRole);
        break;
      case 'getReportDetailById':
        result = getReportDetailById(p.reportId);
        break;
      case 'addCategory':
        result = addCategory(p);
        break;
      case 'updateCategory':
        result = updateCategory(p);
        break;
      case 'deleteCategory':
        result = deleteCategory(p.idKategori);
        break;
      case 'getUsersList':
        result = getUsersList();
        break;
      case 'addOfficer':
        result = addOfficer(p);
        break;
      case 'updateUserRole':
        result = updateUserRole(p);
        break;
      case 'deleteUser':
        result = deleteUser(p.userId);
        break;
      case 'deleteReport':
        result = deleteReport(p.reportId, p.userRole);
        break;
      case 'getDispositionHtmlContent':
        result = { success: true, html: getDispositionHtmlContent(p.reportId) };
        break;
      case 'getContactsData':
        result = getContactsData();
        break;
      case 'addContact':
        result = addContact(p.data, p.userRole);
        break;
      case 'updateContact':
        result = updateContact(p.data, p.userRole);
        break;
      case 'deleteContact':
        result = deleteContact(p.idKontak, p.userRole);
        break;
      default:
        result = { success: false, message: 'Action API tidak dikenali: ' + action };
    }

    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({
      success: false,
      message: 'Kesalahan server API: ' + err.toString()
    });
  }
}

// Inisialisasi Database Google Sheets
function setupDatabase() {
  const ss = getDb();

  // 1. Sheet USERS
  let userSheet = ss.getSheetByName('USERS');
  if (!userSheet) {
    userSheet = ss.insertSheet('USERS');
    userSheet.appendRow(['User_ID', 'Nama', 'Email', 'No_HP', 'NIK', 'Password', 'Role', 'Tanggal_Daftar']);
    const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy, HH:mm:ss');
    userSheet.appendRow(['USR-000', 'Super Admin Humbahas', 'superadmin@humbanghasundutankab.go.id', "'081234567899", "'1234567890123455", 'admin123', 'Super_Admin', now]);
    userSheet.appendRow(['USR-001', 'Admin Trantibum', 'trantib@humbanghasundutankab.go.id', "'081234567890", "'1234567890123456", 'admin123', 'Trantibumlinmas', now]);
    userSheet.appendRow(['USR-002', 'Admin Penegakan PHD', 'phd@humbanghasundutankab.go.id', "'081234567891", "'1234567890123457", 'admin123', 'Penegakan_PHD', now]);
    userSheet.appendRow(['USR-003', 'Admin Gulkarmat', 'damkar@humbanghasundutankab.go.id', "'081234567892", "'1234567890123458", 'admin123', 'Gulkarmat', now]);
  }

  // 2. Sheet REPORTS
  let reportSheet = ss.getSheetByName('REPORTS');
  if (!reportSheet) {
    reportSheet = ss.insertSheet('REPORTS');
    reportSheet.appendRow([
      'Report_ID', 'Tanggal_Waktu', 'User_ID', 'Nama_Pelapor', 'No_HP',
      'Kategori_Bidang', 'Jenis_Laporan', 'Is_Emergency', 'Deskripsi',
      'Lokasi_Alamat', 'Latitude', 'Longitude', 'Foto_Url', 'Foto_Drive_ID',
      'Status', 'Catatan_Petugas', 'Petugas_PJ', 'Foto_Selesai_Url'
    ]);
  } else {
    if (reportSheet.getLastColumn() < 18) {
      reportSheet.getRange(1, 18).setValue('Foto_Selesai_Url');
    }
  }

  // 3. Sheet KATEGORIADUAN
  let catSheet = ss.getSheetByName('KATEGORIADUAN');
  if (!catSheet) {
    catSheet = ss.insertSheet('KATEGORIADUAN');
    catSheet.appendRow(['ID_Kategori', 'Bidang', 'Kategori', 'Subkategori']);

    const defaultData = [
      ['KAT-001', 'Trantibumlinmas', 'Ketertiban Umum', 'Gangguan Kebisingan & Keramaian'],
      ['KAT-002', 'Trantibumlinmas', 'Ketertiban Umum', 'Pedagang Kaki Lima (PKL) Liar'],
      ['KAT-003', 'Trantibumlinmas', 'Penyakit Masyarakat', 'Perjudian / Asusila'],
      ['KAT-004', 'Penegakan_PHD', 'Izin Bangunan', 'Bangunan Tanpa PBG/IMB'],
      ['KAT-005', 'Penegakan_PHD', 'Izin Usaha', 'Tempat Usaha Tanpa Izin Operasional'],
      ['KAT-006', 'Penegakan_PHD', 'Pajak & Retribusi', 'Spanduk / Reklame Ilegal'],
      ['KAT-007', 'Gulkarmat', 'Kebakaran', 'Kebakaran Rumah / Pemukiman'],
      ['KAT-008', 'Gulkarmat', 'Kebakaran', 'Kebakaran Hutan & Lahan (Karhutla)'],
      ['KAT-009', 'Gulkarmat', 'Penyelamatan Non-Kebakaran', 'Evakuasi Sarang Tawon / Ular'],
      ['KAT-010', 'Gulkarmat', 'Penyelamatan Non-Kebakaran', 'Penyelamatan Bencana & Pertolongan Air']
    ];
    catSheet.getRange(2, 1, defaultData.length, 4).setValues(defaultData);
  }

  // 4. Sheet KONTAK (Daftar Pejabat, Petugas & Media Sosial Facebook)
  let kontakSheet = ss.getSheetByName('KONTAK');
  if (!kontakSheet) {
    kontakSheet = ss.insertSheet('KONTAK');
    kontakSheet.appendRow([
      'ID_Kontak', 'Tipe', 'Nama', 'Jabatan_Keterangan',
      'Bidang_Username', 'No_HP_Url', 'Is_Emergency', 'Urutan'
    ]);

    const defaultKontak = [
      ['KTK-001', 'Pejabat', 'Andi Saut Sihombing, SE', 'Kepala Satuan Polisi Pamong Praja', 'Pimpinan Satuan', "'081234567899", 'FALSE', 1],
      ['KTK-002', 'Pejabat', 'Kabid Trantibumlinmas', 'Kepala Bidang Trantibumlinmas', 'Trantibumlinmas', "'081234567890", 'FALSE', 2],
      ['KTK-003', 'Pejabat', 'Kabid Penegakan PHD', 'Kepala Bidang Penegakan PHD', 'Penegakan PHD', "'081234567891", 'FALSE', 3],
      ['KTK-004', 'Pejabat', 'Kabid Gulkarmat', 'Kepala Bidang Gulkarmat & Penyelamatan', 'Gulkarmat', "'081234567892", 'FALSE', 4],
      ['KTK-005', 'Petugas', 'Posko Piket Trantibumlinmas', 'Layanan Ketertiban Umum & Linmas', 'Trantibumlinmas', "'081234567890", 'FALSE', 1],
      ['KTK-006', 'Petugas', 'Tim Penegakan PHD', 'Pengawasan & Penegakan Perda/Perbup', 'Penegakan PHD', "'081234567891", 'FALSE', 2],
      ['KTK-007', 'Petugas', 'Posko Piket Damkar / Gulkarmat', 'Darurat Kebakaran & Penyelamatan', 'Gulkarmat', "'081234567892", 'TRUE', 3],
      ['KTK-008', 'Facebook', 'Satpol PP & Damkar Kabupaten Humbang Hasundutan', 'Ikuti informasi resmi kegiatan patroli, penegakan Perda, dan edukasi pencegahan kebakaran di Humbang Hasundutan.', 'satpolppdamkarhumbahas', 'https://www.facebook.com/', 'FALSE', 1]
    ];
    kontakSheet.getRange(2, 1, defaultKontak.length, 8).setValues(defaultKontak);
  }

  return { status: "success", message: "Database siap!" };
}

// Handler Upload Foto ke Google Drive
function saveFileToDrive(base64Data, filename) {
  try {
    if (!base64Data || typeof base64Data !== 'string' || base64Data.length < 50) {
      return { url: "", id: "" };
    }
    const splitData = base64Data.split(',');
    if (splitData.length < 2) return { url: "", id: "" };

    const contentType = splitData[0].split(':')[1].split(';')[0];
    const bytes = Utilities.base64Decode(splitData[1]);
    const blob = Utilities.newBlob(bytes, contentType, filename);

    let folder;
    if (DRIVE_FOLDER_ID && DRIVE_FOLDER_ID.trim() !== "") {
      try {
        folder = DriveApp.getFolderById(DRIVE_FOLDER_ID.trim());
      } catch (e) {
        folder = DriveApp.getRootFolder();
      }
    } else {
      folder = DriveApp.getRootFolder();
    }

    const file = folder.createFile(blob);
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}

    const fileId = file.getId();
    return {
      url: "https://drive.google.com/uc?export=view&id=" + fileId,
      id: fileId
    };
  } catch (err) {
    return { url: "", id: "", error: err.toString() };
  }
}

function getCategoryData() {
  const ss = getDb();
  const sheet = ss.getSheetByName('KATEGORIADUAN');
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  const categories = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0]) {
      categories.push({
        idKategori: String(rows[i][0]).trim(),
        bidang: String(rows[i][1]).trim(),
        kategori: String(rows[i][2]),
        subKategori: String(rows[i][3])
      });
    }
  }
  return categories;
}

function registerUser(data) {
  if (!data || !data.email || !data.password || !data.nama) {
    return { success: false, message: 'Data registrasi tidak lengkap.' };
  }
  const ss = getDb();
  let sheet = ss.getSheetByName('USERS');
  if (!sheet) { setupDatabase(); sheet = ss.getSheetByName('USERS'); }
  const rows = sheet.getDataRange().getValues();
  const inputEmail = String(data.email).trim().toLowerCase();

  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][2]).trim().toLowerCase() === inputEmail) {
      return { success: false, message: 'Email sudah terdaftar!' };
    }
  }

  const userId = 'USR-' + Date.now().toString().slice(-6);
  const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy, HH:mm:ss');
  const safeNoHp = data.noHp ? "'" + String(data.noHp).trim() : '';
  const safeNik = data.nik ? "'" + String(data.nik).trim() : '';
  sheet.appendRow([userId, String(data.nama).trim(), String(data.email).trim(), safeNoHp, safeNik, data.password, 'Masyarakat', now]);
  return { success: true, message: 'Registrasi berhasil! Silakan login.' };
}

function loginUser(email, password) {
  if (!email || !password) {
    return { success: false, message: 'Email dan password wajib diisi!' };
  }
  const ss = getDb();
  let sheet = ss.getSheetByName('USERS');
  if (!sheet) { setupDatabase(); sheet = ss.getSheetByName('USERS'); }
  const rows = sheet.getDataRange().getValues();
  const inputEmail = String(email).trim().toLowerCase();

  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][2]).trim().toLowerCase() === inputEmail && String(rows[i][5]) === String(password)) {
      return {
        success: true,
        user: {
          userId: String(rows[i][0]).trim(),
          nama: String(rows[i][1]),
          email: String(rows[i][2]).trim(),
          noHp: rows[i][3] ? String(rows[i][3]) : '',
          role: String(rows[i][6]).trim()
        }
      };
    }
  }
  return { success: false, message: 'Email atau password salah!' };
}

function submitReport(data) {
  try {
    if (!data || !data.kategoriBidang || !String(data.kategoriBidang).trim()) {
      return {
        success: false,
        message: 'Data laporan tidak lengkap. Pastikan Bidang Tujuan telah dipilih.'
      };
    }

    const ss = getDb();
    let reportSheet = ss.getSheetByName('REPORTS');
    if (!reportSheet) {
      setupDatabase();
      reportSheet = ss.getSheetByName('REPORTS');
    }

    let fileInfo = { url: "", id: "" };
    if (data.fotoBase64) {
      const fileName = `Laporan_${Date.now()}.${data.fileExt || 'jpg'}`;
      fileInfo = saveFileToDrive(data.fotoBase64, fileName);
    }

    const isEmergencyBool = Boolean(data.isEmergency);
    const reportId = generateReportId(isEmergencyBool);
    const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy, HH:mm:ss');
    const bidang = String(data.kategoriBidang).trim();

    const fullJenisLaporan = (data.kategoriAduan && data.subKategoriAduan)
      ? `${data.kategoriAduan} - ${data.subKategoriAduan}`
      : (data.jenisLaporan || 'Laporan Umum');

    let lat = parseFloat(data.latitude);
    let lng = parseFloat(data.longitude);
    if (isNaN(lat) || lat === 0) lat = 2.2575;
    if (isNaN(lng) || lng === 0) lng = 98.7523;

    const safeNoHp = data.noHp ? "'" + String(data.noHp).trim() : '-';

    reportSheet.appendRow([
      reportId,
      now,
      data.userId || 'GUEST-PUBLIC',
      data.namaPelapor || '-',
      safeNoHp,
      bidang,
      fullJenisLaporan,
      isEmergencyBool ? 'TRUE' : 'FALSE',
      data.deskripsi || '-',
      data.lokasiAlamat || '-',
      lat,
      lng,
      fileInfo.url,
      fileInfo.id,
      'Masuk',
      '',
      '',
      ''
    ]);

    sendOfficerNotificationEmail(reportId, now, { ...data, kategoriBidang: bidang }, fileInfo.url, fullJenisLaporan);

    return {
      success: true,
      reportId: reportId,
      message: 'Laporan berhasil dikirim dan notifikasi email telah diteruskan ke petugas bidang!'
    };
  } catch (err) {
    return {
      success: false,
      message: 'Gagal mengirim laporan: ' + err.toString()
    };
  }
}

function sendOfficerNotificationEmail(reportId, timestamp, data, fotoUrl, jenisAduanText) {
  try {
    if (!data || !data.kategoriBidang) return;

    const rawBidang = String(data.kategoriBidang).trim();
    const cleanKey = resolvedSafe(rawBidang.toLowerCase().replace(/\s+/g, '_'));
    const aliasMap = {
      'damkar': 'gulkarmat',
      'pemadam_kebakaran': 'gulkarmat',
      'gulkarmat_darurat': 'gulkarmat',
      'penegakan_perda': 'penegakan_phd',
      'trantibum': 'trantibumlinmas'
    };
    const resolvedKey = aliasMap[cleanKey] || cleanKey;

    const emailMapping = {
      'trantibumlinmas': [
        'polpphumbahas@gmail.com',
        'mr.napitstudio1@gmail.com'
      ],
      'penegakan_phd': [
        'gardapolpphh@gmail.com',
        'mr.napitstudio1@gmail.com'
      ],
      'gulkarmat': [
        'namikaze.heri@gmail.com',
        'simanullangsurialina@gmail.com',
        'billjeffpasaribu@gmail.com',
        'narovicson@gmail.com',
        'mr.napitstudio1@gmail.com'
      ]
    };

    const recipients = emailMapping[resolvedKey];
    if (!recipients || recipients.length === 0) return;

    const sisaKuota = MailApp.getRemainingDailyQuota();
    if (sisaKuota < recipients.length) return;

    const emergencyBadge = data.isEmergency ? "DARURAT GULKARMAT" : "Laporan Pengaduan Biasa";
    const subject = `[HALO POL PP DAMKAR] Laporan Baru (${rawBidang}) - ID: ${reportId}`;

    const bodyText = `
HALO POL PP DAMKAR HUMBAHAS - NOTIFIKASI LAPORAN MASUK

Yth. Petugas Bidang ${rawBidang.replace(/_/g, ' ')},

Telah masuk laporan masyarakat baru yang membutuhkan penanganan dan tindak lanjut:

--- RINCIAN LAPORAN ---
- ID Laporan     : ${reportId}
- Tanggal & Waktu: ${timestamp}
- Bidang Tujuan  : ${rawBidang}
- Jenis Aduan    : ${jenisAduanText || '-'}
- Tingkat        : ${emergencyBadge}

--- DATA PELAPOR & LOKASI ---
- Nama Pelapor   : ${data.namaPelapor || '-'}
- WhatsApp / HP  : ${data.noHp || '-'}
- Lokasi Detail  : ${data.lokasiAlamat || '-'}
- Koordinat GPS  : ${data.latitude || '-'}, ${data.longitude || '-'}

--- DESKRIPSI KEJADIAN ---
"${data.deskripsi || '-'}"

--- LAMPIRAN FOTO BUKTI ---
${fotoUrl ? fotoUrl : 'Tidak ada foto yang dilampirkan.'}

---
Silakan buka Panel Admin Halo Pol PP Damkar Humbahas untuk merespons dan memperbarui status penanganan laporan ini.
    `;

    recipients.forEach(function(email) {
      try {
        MailApp.sendEmail({ to: email, subject: subject, body: bodyText });
      } catch (sendErr) {
        Logger.log("GAGAL kirim ke " + email + " -> " + sendErr.toString());
      }
    });
  } catch (e) {
    Logger.log("Gagal mengirim email notifikasi petugas: " + e.toString());
  }
}

function resolvedSafe(k) {
  return String(k || '').replace(/-/g, '_');
}

function updateReportStatus(reportId, newStatus, catatan, petugasNama, fotoBase64, fileExt) {
  try {
    const ss = getDb();
    const sheet = ss.getSheetByName('REPORTS');
    const data = sheet.getDataRange().getValues();
    const targetId = String(reportId || '').trim();

    if (sheet.getLastColumn() < 18) sheet.getRange(1, 18).setValue('Foto_Selesai_Url');

    let fotoSelesaiUrl = "";
    if (fotoBase64) {
      const fileInfo = saveFileToDrive(fotoBase64, `BuktiPenanganan_${targetId}_${Date.now()}.${fileExt || 'jpg'}`);
      fotoSelesaiUrl = fileInfo.url || "";
    }

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === targetId) {
        sheet.getRange(i + 1, 15).setValue(newStatus);
        sheet.getRange(i + 1, 16).setValue(catatan);
        sheet.getRange(i + 1, 17).setValue(petugasNama);
        if (fotoSelesaiUrl) sheet.getRange(i + 1, 18).setValue(fotoSelesaiUrl);

        const namaPelapor = data[i][3] || 'Masyarakat';
        const formattedPhone = formatPhoneForWa(data[i][4]);
        const jenisLaporan = data[i][6] || 'Laporan Pengaduan';

        const textMessage = `*HALO POL PP DAMKAR HUMBAHAS*\n` +
          `----------------------------------------\n` +
          `Yth. *${namaPelapor}*,\n\n` +
          `Informasi pembaruan status laporan pengaduan Anda:\n` +
          `• *ID Laporan:* ${targetId}\n` +
          `• *Jenis Laporan:* ${jenisLaporan}\n` +
          `• *Status Terbaru:* *${String(newStatus).toUpperCase()}*\n\n` +
          `Catatan Petugas: ${catatan}\n` +
          `Petugas Penangan: ${petugasNama}\n\n` +
          `Terima kasih telah melapor melalui aplikasi HALO POL PP DAMKAR HUMBAHAS! Bagikan aplikasi ini kepada masyarakat lainnya.`;

        let waUrl = "";
        if (formattedPhone && formattedPhone.length >= 10) {
          waUrl = `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(textMessage)}`;
        }

        return {
          success: true,
          message: 'Status laporan berhasil diperbarui!',
          fotoSelesaiUrl: fotoSelesaiUrl,
          waUrl: waUrl
        };
      }
    }
    return { success: false, message: 'ID Laporan tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: 'Gagal memperbarui status: ' + err.toString() };
  }
}

function getPublicDashboardData(userRole, userId) {
  const ss = getDb();
  const sheet = ss.getSheetByName('REPORTS');
  if (!sheet) {
    return {
      stats: {
        total: 0, masuk: 0, proses: 0, selesai: 0,
        byBidang: {
          Trantibumlinmas: { masuk: 0, proses: 0, selesai: 0 },
          Penegakan_PHD: { masuk: 0, proses: 0, selesai: 0 },
          Gulkarmat: { masuk: 0, proses: 0, selesai: 0 }
        }
      },
      reports: []
    };
  }

  const data = sheet.getDataRange().getValues();
  const reports = [];
  const normalizedUserId = userId ? String(userId).trim() : '';

  const stats = {
    total: 0, masuk: 0, proses: 0, selesai: 0,
    byBidang: {
      Trantibumlinmas: { masuk: 0, proses: 0, selesai: 0 },
      Penegakan_PHD: { masuk: 0, proses: 0, selesai: 0 },
      Gulkarmat: { masuk: 0, proses: 0, selesai: 0 }
    }
  };

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0]) continue;

    const reportUserId = row[2] ? String(row[2]).trim() : '';
    const bidang = row[5] ? String(row[5]).trim() : '';
    const rawStatus = row[14] ? String(row[14]).trim() : 'Masuk';
    const statusLower = rawStatus.toLowerCase();

    let isAllowed = false;
    if (userRole === 'Super_Admin' || !userRole || userRole === 'PUBLIC') {
      isAllowed = true;
    } else if (userRole === 'Masyarakat') {
      if (normalizedUserId && reportUserId === normalizedUserId && reportUserId !== 'GUEST-PUBLIC' && reportUserId !== 'GUEST') {
        isAllowed = true;
      }
    } else if (userRole === bidang) {
      isAllowed = true;
    }

    if (isAllowed) {
      if (statusLower === 'masuk') {
        stats.masuk++;
        if (stats.byBidang[bidang]) stats.byBidang[bidang].masuk++;
      } else if (statusLower === 'proses') {
        stats.proses++;
        if (stats.byBidang[bidang]) stats.byBidang[bidang].proses++;
      } else if (statusLower === 'selesai') {
        stats.selesai++;
        if (stats.byBidang[bidang]) stats.byBidang[bidang].selesai++;
      } else {
        stats.masuk++;
        if (stats.byBidang[bidang]) stats.byBidang[bidang].masuk++;
      }

      let lat = parseFloat(row[10]); if (isNaN(lat)) lat = 2.2575;
      let lng = parseFloat(row[11]); if (isNaN(lng)) lng = 98.7523;

      // Proteksi privasi: nomor HP pelapor tidak ditampilkan pada feed publik
      const showPhone = (userRole === 'Super_Admin' || userRole === bidang || (normalizedUserId && reportUserId === normalizedUserId));

      reports.push({
        reportId: String(row[0]).trim(),
        tanggal: formatSheetDate(row[1]),
        userId: reportUserId,
        namaPelapor: String(row[3] || ''),
        noHp: showPhone && row[4] ? String(row[4]) : '',
        kategoriBidang: bidang,
        jenisLaporan: String(row[6] || ''),
        isEmergency: parseIsEmergency(row[7]),
        deskripsi: String(row[8] || ''),
        lokasiAlamat: String(row[9] || ''),
        lat: lat,
        lng: lng,
        fotoUrl: row[12] ? String(row[12]) : '',
        status: rawStatus,
        catatan: row[15] ? String(row[15]) : '',
        fotoSelesaiUrl: row[17] ? String(row[17]) : ''
      });
    }
  }

  stats.total = stats.masuk + stats.proses + stats.selesai;
  return { stats: stats, reports: reports.reverse() };
}

function getAdminReports(userRole) {
  const ss = getDb();
  const sheet = ss.getSheetByName('REPORTS');
  if (!sheet) return [];

  const data = sheet.getDataRange().getValues();
  const reports = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0]) continue;

    const bidang = row[5] ? String(row[5]).trim() : '';
    if (userRole === 'Super_Admin' || userRole === 'Admin' || userRole === bidang) {
      let lat = parseFloat(row[10]); if (isNaN(lat)) lat = 2.2575;
      let lng = parseFloat(row[11]); if (isNaN(lng)) lng = 98.7523;

      reports.push({
        rowIndex: i + 1,
        reportId: String(row[0]).trim(),
        tanggal: formatSheetDate(row[1]),
        userId: row[2] ? String(row[2]).trim() : '',
        namaPelapor: String(row[3] || ''),
        noHp: row[4] ? String(row[4]) : '',
        kategoriBidang: bidang,
        jenisLaporan: String(row[6] || ''),
        isEmergency: parseIsEmergency(row[7]),
        deskripsi: String(row[8] || ''),
        lokasiAlamat: String(row[9] || ''),
        lat: lat,
        lng: lng,
        fotoUrl: row[12] ? String(row[12]) : '',
        status: row[14] ? String(row[14]).trim() : 'Masuk',
        catatanPetugas: row[15] ? String(row[15]) : '',
        petugasPJ: row[16] ? String(row[16]) : '',
        fotoSelesaiUrl: row[17] ? String(row[17]) : ''
      });
    }
  }
  return reports.reverse();
}

function getReportDetailById(reportId) {
  const ss = getDb();
  const sheet = ss.getSheetByName('REPORTS');
  if (!sheet) return null;

  const targetId = String(reportId || '').trim();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === targetId) {
      return {
        reportId: String(data[i][0]).trim(),
        tanggal: formatSheetDate(data[i][1]),
        userId: data[i][2] ? String(data[i][2]).trim() : '',
        namaPelapor: String(data[i][3] || ''),
        noHp: data[i][4] ? String(data[i][4]) : '',
        kategoriBidang: data[i][5] ? String(data[i][5]).trim() : '',
        jenisLaporan: String(data[i][6] || ''),
        isEmergency: parseIsEmergency(data[i][7]),
        deskripsi: String(data[i][8] || ''),
        lokasiAlamat: String(data[i][9] || ''),
        lat: parseFloat(data[i][10]) || 2.2575,
        lng: parseFloat(data[i][11]) || 98.7523,
        fotoUrl: data[i][12] ? String(data[i][12]) : '',
        status: data[i][14] ? String(data[i][14]).trim() : 'Masuk',
        catatanPetugas: data[i][15] ? String(data[i][15]) : '',
        petugasPJ: data[i][16] ? String(data[i][16]) : '',
        fotoSelesaiUrl: data[i][17] ? String(data[i][17]) : ''
      };
    }
  }
  return null;
}

// CRUD Kategori
function addCategory(data) {
  const ss = getDb();
  let sheet = ss.getSheetByName('KATEGORIADUAN');
  if (!sheet) { setupDatabase(); sheet = ss.getSheetByName('KATEGORIADUAN'); }
  sheet.appendRow(['KAT-' + Date.now().toString().slice(-5), data.bidang, data.kategori, data.subKategori]);
  return { success: true, message: 'Kategori aduan berhasil ditambahkan!' };
}

function updateCategory(data) {
  const ss = getDb();
  const sheet = ss.getSheetByName('KATEGORIADUAN');
  const rows = sheet.getDataRange().getValues();
  const targetId = String(data.idKategori || '').trim();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === targetId) {
      sheet.getRange(i + 1, 2).setValue(data.bidang);
      sheet.getRange(i + 1, 3).setValue(data.kategori);
      sheet.getRange(i + 1, 4).setValue(data.subKategori);
      return { success: true, message: 'Kategori berhasil diperbarui!' };
    }
  }
  return { success: false, message: 'ID Kategori tidak ditemukan.' };
}

function deleteCategory(idKategori) {
  const ss = getDb();
  const sheet = ss.getSheetByName('KATEGORIADUAN');
  const rows = sheet.getDataRange().getValues();
  const targetId = String(idKategori || '').trim();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === targetId) {
      sheet.deleteRow(i + 1);
      return { success: true, message: 'Kategori berhasil dihapus!' };
    }
  }
  return { success: false, message: 'ID tidak ditemukan.' };
}

// CRUD Users
function getUsersList() {
  const ss = getDb();
  const sheet = ss.getSheetByName('USERS');
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  const users = [];
  for (let i = 1; i < data.length; i++) {
    if (data[i][0]) {
      users.push({
        userId: String(data[i][0]).trim(),
        nama: String(data[i][1] || ''),
        email: String(data[i][2] || '').trim(),
        noHp: data[i][3] ? String(data[i][3]) : '',
        nik: data[i][4] ? String(data[i][4]) : '',
        role: String(data[i][6] || '').trim(),
        tanggalDaftar: formatSheetDate(data[i][7])
      });
    }
  }
  return users.reverse();
}

function addOfficer(data) {
  const ss = getDb();
  let sheet = ss.getSheetByName('USERS');
  if (!sheet) { setupDatabase(); sheet = ss.getSheetByName('USERS'); }
  const rows = sheet.getDataRange().getValues();
  const inputEmail = String(data.email || '').trim().toLowerCase();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][2]).trim().toLowerCase() === inputEmail) {
      return { success: false, message: 'Email sudah terdaftar!' };
    }
  }
  const safeNoHp = data.noHp ? "'" + String(data.noHp).trim() : '';
  const safeNik = data.nik ? "'" + String(data.nik).trim() : '-';
  const now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy, HH:mm:ss');
  sheet.appendRow(['USR-' + Date.now().toString().slice(-6), data.nama, String(data.email).trim(), safeNoHp, safeNik, data.password, data.role, now]);
  return { success: true, message: 'Akun petugas berhasil ditambahkan!' };
}

function updateUserRole(data) {
  const ss = getDb();
  const sheet = ss.getSheetByName('USERS');
  const rows = sheet.getDataRange().getValues();
  const targetId = String(data.userId || '').trim();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === targetId) {
      const safeNoHp = data.noHp ? "'" + String(data.noHp).trim() : '';
      sheet.getRange(i + 1, 2).setValue(data.nama);
      sheet.getRange(i + 1, 4).setValue(safeNoHp);
      sheet.getRange(i + 1, 7).setValue(data.role);
      if (data.password && String(data.password).trim() !== '') {
        sheet.getRange(i + 1, 6).setValue(data.password);
      }
      return { success: true, message: 'Data akun berhasil diperbarui!' };
    }
  }
  return { success: false, message: 'User ID tidak ditemukan.' };
}

function deleteUser(userId) {
  const ss = getDb();
  const sheet = ss.getSheetByName('USERS');
  const rows = sheet.getDataRange().getValues();
  const targetId = String(userId || '').trim();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === targetId) {
      sheet.deleteRow(i + 1);
      return { success: true, message: 'Akun berhasil dihapus!' };
    }
  }
  return { success: false, message: 'User ID tidak ditemukan.' };
}

function deleteReport(reportId, userRole) {
  try {
    if (userRole !== 'Super_Admin') {
      return {
        success: false,
        message: 'Akses ditolak! Hanya Super Admin yang memiliki wewenang untuk menghapus laporan.'
      };
    }

    const ss = getDb();
    const sheet = ss.getSheetByName('REPORTS');
    if (!sheet) return { success: false, message: 'Sheet REPORTS tidak ditemukan.' };

    const targetId = String(reportId || '').trim();
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === targetId) {
        sheet.deleteRow(i + 1);
        return {
          success: true,
          message: `Laporan ${targetId} berhasil dihapus dari sistem!`
        };
      }
    }
    return { success: false, message: 'ID Laporan tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: 'Gagal menghapus laporan: ' + err.toString() };
  }
}

function getDispositionHtmlContent(reportId) {
  const report = getReportDetailById(reportId);
  if (!report) {
    return '<div style="font-family:sans-serif; text-align:center; padding:50px;"><h3>Data Laporan Tidak Ditemukan!</h3></div>';
  }

  const isEmergencyText = report.isEmergency ? 'SANGAT SEGERA / DARURAT' : 'BIASA / PENTING';
  const tglSaja = report.tanggal ? String(report.tanggal).split(',')[0] : '';
  const bidangLabel = String(report.kategoriBidang || '').replace(/_/g, ' ');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Lembar Disposisi - ${report.reportId}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm 15mm; }
    body { font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; margin: 0; padding: 10px; }
    .kop-container { border-bottom: 3px double #000; padding-bottom: 6px; margin-bottom: 10px; text-align: center; }
    .kop-header h4 { margin: 0; font-size: 12pt; font-weight: bold; text-transform: uppercase; line-height: 1.2; }
    .kop-header h3 { margin: 2px 0; font-size: 13.5pt; font-weight: bold; text-transform: uppercase; line-height: 1.2; }
    .kop-header p { margin: 0; font-size: 8.5pt; font-style: italic; }
    .doc-title { text-align: center; margin: 12px 0; }
    .doc-title h2 { margin: 0; font-size: 13pt; font-weight: bold; text-decoration: underline; text-transform: uppercase; letter-spacing: 1px; }
    table.grid-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    table.grid-table td, table.grid-table th { border: 1px solid #000; padding: 5px 8px; vertical-align: top; font-size: 10pt; }
    .checkbox-list { list-style: none; padding: 0; margin: 0; }
    .checkbox-list li { margin-bottom: 4px; display: flex; align-items: center; }
    .box { display: inline-block; width: 11px; height: 11px; border: 1px solid #000; margin-right: 6px; flex-shrink: 0; }
    .box.checked { background-color: #000; }
    .btn-print { background-color: #0f172a; color: #fff; border: none; padding: 8px 16px; font-weight: bold; font-family: sans-serif; font-size: 11px; border-radius: 6px; cursor: pointer; margin-bottom: 12px; }
    @media print { .no-print { display: none !important; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="no-print" style="text-align: right;">
    <button class="btn-print" onclick="window.print()">Cetak / Simpan PDF Lembar Disposisi</button>
  </div>
  <div class="kop-container">
    <div class="kop-header">
      <h4>PEMERINTAH KABUPATEN HUMBANG HASUNDUTAN</h4>
      <h3>SATUAN POLISI PAMONG PRAJA DAN PEMADAM KEBAKARAN</h3>
      <p>Kawasan Perkantoran Bukit Inspirasi Doloksanggul, Kabupaten Humbang Hasundutan, Sumatera Utara</p>
    </div>
  </div>
  <div class="doc-title">
    <h2>LEMBAR DISPOSISI</h2>
  </div>
  <table class="grid-table">
    <tr>
      <td width="50%"><b>Surat Dari / Pelapor:</b><br>${report.namaPelapor || 'Masyarakat'} (${report.noHp || '-'})</td>
      <td width="50%"><b>No. Tiket / ID Laporan:</b><br><b>${report.reportId}</b></td>
    </tr>
    <tr>
      <td><b>Tanggal Masuk:</b><br>${report.tanggal}</td>
      <td><b>Sifat / Tingkat:</b><br><b>${isEmergencyText}</b></td>
    </tr>
    <tr>
      <td colspan="2"><b>Bidang Tujuan Pelaporan:</b><br><b>Bidang ${bidangLabel}</b></td>
    </tr>
    <tr>
      <td colspan="2"><b>Perihal / Jenis Aduan:</b><br>${report.jenisLaporan}</td>
    </tr>
    <tr>
      <td colspan="2"><b>Lokasi Kejadian:</b><br>${report.lokasiAlamat} (GPS: ${report.lat}, ${report.lng})</td>
    </tr>
    <tr>
      <td colspan="2" style="height: 65px;">
        <b>Uraian Ringkas Isi Pengaduan:</b><br>
        <i>"${report.deskripsi}"</i>
      </td>
    </tr>
  </table>
  <table class="grid-table">
    <tr>
      <th width="50%" style="text-align: left; background-color: #f8fafc;">DISPOSISI KEPADA YTH:</th>
      <th width="50%" style="text-align: left; background-color: #f8fafc;">PETUNJUK / ARAHAN PIMPINAN:</th>
    </tr>
    <tr>
      <td>
        <ul class="checkbox-list">
          <li><span class="box ${report.kategoriBidang === 'Trantibumlinmas' ? 'checked' : ''}"></span> Kabid Trantibumlinmas</li>
          <li><span class="box ${report.kategoriBidang === 'Penegakan_PHD' ? 'checked' : ''}"></span> Kabid Penegakan PHD</li>
          <li><span class="box ${report.kategoriBidang === 'Gulkarmat' ? 'checked' : ''}"></span> Kabid Pemadam Kebakaran & Penyelamatan</li>
          <li><span class="box"></span> Kasi / Danton / Danru Piket Operasional</li>
          <li><span class="box"></span> Tim Patroli / Personil Lapangan</li>
        </ul>
      </td>
      <td>
        <ul class="checkbox-list">
          <li><span class="box"></span> Tindak lanjuti & Cek lokasi langsung</li>
          <li><span class="box"></span> Koordinasikan dengan instansi/pihak terkait</li>
          <li><span class="box"></span> Lakukan tindakan penertiban / pengamanan</li>
          <li><span class="box"></span> Laporkan hasilnya secara tertulis</li>
          <li><span class="box"></span> Pelajari dan fasilitasi penanganannya</li>
        </ul>
      </td>
    </tr>
    <tr>
      <td colspan="2" style="height: 85px; vertical-align: top;">
        <b>Catatan Khusus Pimpinan / Kepala Satuan:</b>
      </td>
    </tr>
  </table>
  <div style="margin-top: 20px; display: flex; justify-content: flex-end;">
    <div style="text-align: center; width: 260px;">
      <p style="margin-bottom: 55px;">Doloksanggul, ${tglSaja}<br><b>Kepala Satuan Polisi Pamong Praja,</b></p>
      <p style="margin: 0; font-weight: bold; text-decoration: underline;">ANDI SAUT SIHOMBING, SE</p>
      <p style="margin: 0; font-size: 9pt;">NIP. 19770420 200312 1 008</p>
    </div>
  </div>
</body>
</html>`;
}

// CRUD KONTAK
function formatContactSheetValue_(tipe, rawVal) {
  const val = String(rawVal || '').trim();
  if (!val) return '';
  if (tipe === 'Facebook') {
    return /^https?:\/\//i.test(val) ? val : 'https://' + val;
  }
  return "'" + val.replace(/^'+/, '');
}

function getContactsData() {
  const ss = getDb();
  let sheet = ss.getSheetByName('KONTAK');
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName('KONTAK');
  }
  if (!sheet) return [];

  const rows = sheet.getDataRange().getValues();
  const contacts = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row[0]) continue;

    const tipe = String(row[1] || '').trim();
    let noHpUrl = row[5] ? String(row[5]).trim() : '';
    if (tipe !== 'Facebook' && /^8[0-9]{7,}$/.test(noHpUrl)) {
      noHpUrl = '0' + noHpUrl;
    }

    const parsedUrutan = parseInt(row[7], 10);
    contacts.push({
      idKontak: String(row[0]).trim(),
      tipe: tipe,
      nama: String(row[2] || ''),
      jabatan: String(row[3] || ''),
      bidang: String(row[4] || ''),
      noHpUrl: noHpUrl,
      isEmergency: row[6] === true || String(row[6]).trim().toUpperCase() === 'TRUE',
      urutan: isNaN(parsedUrutan) ? 99 : parsedUrutan
    });
  }

  contacts.sort(function(a, b) {
    if (a.urutan !== b.urutan) return a.urutan - b.urutan;
    return a.idKontak.localeCompare(b.idKontak);
  });

  return contacts;
}

function addContact(data, userRole) {
  try {
    if (userRole !== 'Super_Admin') {
      return { success: false, message: 'Akses ditolak! Hanya Super Admin yang dapat menambah kontak.' };
    }
    if (!data || !data.tipe || !data.nama || !data.noHpUrl) {
      return { success: false, message: 'Tipe, Nama, dan No. HP/URL wajib diisi.' };
    }

    const validTipe = ['Pejabat', 'Petugas', 'Facebook'];
    const tipe = String(data.tipe).trim();
    if (validTipe.indexOf(tipe) === -1) {
      return { success: false, message: 'Tipe kontak tidak valid.' };
    }

    const ss = getDb();
    let sheet = ss.getSheetByName('KONTAK');
    if (!sheet) { setupDatabase(); sheet = ss.getSheetByName('KONTAK'); }

    const idKontak = 'KTK-' + Date.now().toString().slice(-6);
    const isEmergency = tipe === 'Petugas' && Boolean(data.isEmergency);
    const urutan = parseInt(data.urutan, 10) || 1;
    const safeVal = formatContactSheetValue_(tipe, data.noHpUrl);

    sheet.appendRow([
      idKontak,
      tipe,
      String(data.nama).trim(),
      String(data.jabatan || '').trim(),
      String(data.bidang || '').trim(),
      safeVal,
      isEmergency ? 'TRUE' : 'FALSE',
      urutan
    ]);

    return { success: true, idKontak: idKontak, message: 'Data kontak berhasil ditambahkan!' };
  } catch (err) {
    return { success: false, message: 'Gagal menambah kontak: ' + err.toString() };
  }
}

function updateContact(data, userRole) {
  try {
    if (userRole !== 'Super_Admin') {
      return { success: false, message: 'Akses ditolak! Hanya Super Admin yang dapat mengubah kontak.' };
    }
    if (!data || !data.idKontak || !data.tipe || !data.nama || !data.noHpUrl) {
      return { success: false, message: 'Data kontak belum lengkap.' };
    }

    const validTipe = ['Pejabat', 'Petugas', 'Facebook'];
    const tipe = String(data.tipe).trim();
    if (validTipe.indexOf(tipe) === -1) {
      return { success: false, message: 'Tipe kontak tidak valid.' };
    }

    const ss = getDb();
    const sheet = ss.getSheetByName('KONTAK');
    if (!sheet) return { success: false, message: 'Sheet KONTAK tidak ditemukan.' };

    const targetId = String(data.idKontak).trim();
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === targetId) {
        const isEmergency = tipe === 'Petugas' && Boolean(data.isEmergency);
        const urutan = parseInt(data.urutan, 10) || 1;
        const safeVal = formatContactSheetValue_(tipe, data.noHpUrl);

        sheet.getRange(i + 1, 2, 1, 7).setValues([[
          tipe,
          String(data.nama).trim(),
          String(data.jabatan || '').trim(),
          String(data.bidang || '').trim(),
          safeVal,
          isEmergency ? 'TRUE' : 'FALSE',
          urutan
        ]]);

        return { success: true, message: 'Data kontak berhasil diperbarui!' };
      }
    }
    return { success: false, message: 'ID Kontak tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: 'Gagal memperbarui kontak: ' + err.toString() };
  }
}

function deleteContact(idKontak, userRole) {
  try {
    if (userRole !== 'Super_Admin') {
      return { success: false, message: 'Akses ditolak! Hanya Super Admin yang dapat menghapus kontak.' };
    }

    const ss = getDb();
    const sheet = ss.getSheetByName('KONTAK');
    if (!sheet) return { success: false, message: 'Sheet KONTAK tidak ditemukan.' };

    const targetId = String(idKontak || '').trim();
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === targetId) {
        sheet.deleteRow(i + 1);
        return { success: true, message: `Kontak ${targetId} berhasil dihapus!` };
      }
    }
    return { success: false, message: 'ID Kontak tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: 'Gagal menghapus kontak: ' + err.toString() };
  }
}

function testEmailGulkarmat() {
  const dummyData = {
    isEmergency: true,
    kategoriBidang: 'Gulkarmat',
    namaPelapor: 'Penguji Sistem',
    noHp: '081234567890',
    lokasiAlamat: 'Doloksanggul, Humbang Hasundutan',
    deskripsi: 'Tes notifikasi email darurat ke petugas Gulkarmat.',
    latitude: 2.2575,
    longitude: 98.7523
  };
  sendOfficerNotificationEmail(
    'EMG-TEST01',
    Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy, HH:mm:ss'),
    dummyData,
    '',
    'Kebakaran - Kebakaran Rumah / Pemukiman'
  );
}