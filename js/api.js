(function () {
  function getApiUrl() {
    const url = (window.APP_CONFIG && window.APP_CONFIG.API_URL) ? window.APP_CONFIG.API_URL.trim() : '';
    if (!url || !url.startsWith('https://script.google.com/macros/s/') || !url.endsWith('/exec')) {
      throw new Error('URL API Google Apps Script di js/config.js belum diisi dengan URL /exec yang valid.');
    }
    return url;
  }

  async function callApi(action, payload = {}) {
    const apiUrl = getApiUrl();
    let response;
    try {
      response = await fetch(apiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify({ action, payload })
      });
    } catch (netErr) {
      throw new Error('Gagal terhubung ke server Apps Script. Periksa koneksi internet atau URL di js/config.js.');
    }

    const rawText = await response.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch (parseErr) {
      throw new Error(
        'Server tidak mengembalikan JSON yang valid. Pastikan Web App di-deploy ulang dengan akses "Anyone" (Siapa saja).'
      );
    }
    return data;
  }

  window.API = {
    getBootstrapPublic: (userRole, userId, visitMeta = {}) =>
      callApi('getBootstrapPublic', { userRole, userId, visitMeta }),
    getVisitStats: () => callApi('getVisitStats'),
    getCategoryData: () => callApi('getCategoryData'),
    registerUser: (data) => callApi('registerUser', data),
    loginUser: (email, password) => callApi('loginUser', { email, password }),
    submitReport: (data) => callApi('submitReport', data),
    updateReportStatus: (payload) => callApi('updateReportStatus', payload),
    getPublicDashboardData: (userRole, userId) => callApi('getPublicDashboardData', { userRole, userId }),
    getAdminReports: (userRole) => callApi('getAdminReports', { userRole }),
    getReportDetailById: (reportId) => callApi('getReportDetailById', { reportId }),
    addCategory: (data) => callApi('addCategory', data),
    updateCategory: (data) => callApi('updateCategory', data),
    deleteCategory: (idKategori) => callApi('deleteCategory', { idKategori }),
    getUsersList: () => callApi('getUsersList'),
    addOfficer: (data) => callApi('addOfficer', data),
    updateUserRole: (data) => callApi('updateUserRole', data),
    deleteUser: (userId) => callApi('deleteUser', { userId }),
    deleteReport: (reportId, userRole) => callApi('deleteReport', { reportId, userRole }),
    getDispositionHtml: (reportId) => callApi('getDispositionHtmlContent', { reportId }),
    getContactsData: () => callApi('getContactsData'),
    addContact: (data, userRole) => callApi('addContact', { data, userRole }),
    updateContact: (data, userRole) => callApi('updateContact', { data, userRole }),
    deleteContact: (idKontak, userRole) => callApi('deleteContact', { idKontak, userRole })
  };
})();
