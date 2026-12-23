// AgriSmart Dashboard Page Script

document.addEventListener('DOMContentLoaded', function () {
    'use strict';

    let user = null;
    try {
        user = JSON.parse(localStorage.getItem('user') || 'null');
    } catch (e) {
        user = null;
    }

    const username = (user && user.username) || 'Farmer';
    const email = (user && user.email) || '--';

    const nameEl = document.getElementById('dashUserName');
    if (nameEl) nameEl.textContent = username;

    const settingsName = document.getElementById('dashSettingsUsername');
    if (settingsName) settingsName.textContent = username;

    const settingsEmail = document.getElementById('dashSettingsEmail');
    if (settingsEmail) settingsEmail.textContent = email;

    const apiUrl = document.getElementById('dashApiUrl');
    if (apiUrl) {
        apiUrl.textContent = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || '--';
    }

    const logoutBtn = document.getElementById('dashLogoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', function () {
            localStorage.removeItem('user');
        });
    }
});
