// AgriSmart Dashboard Page Script

document.addEventListener('DOMContentLoaded', function () {
    'use strict';

    let user = null;
    for (const storage of [localStorage, sessionStorage]) {
        try {
            const parsed = JSON.parse(storage.getItem('user') || 'null');
            if (parsed && parsed.username) { user = parsed; break; }
        } catch (e) { /* ignore */ }
    }

    const username = (user && user.username) || 'Farmer';
    const email = (user && user.email) || '--';

    const nameEl = document.getElementById('dashUserName');
    if (nameEl) nameEl.textContent = username;

    const settingsName = document.getElementById('dashSettingsUsername');
    if (settingsName) settingsName.textContent = username;

    const settingsEmail = document.getElementById('dashSettingsEmail');
    if (settingsEmail) settingsEmail.textContent = email;

    const logoutBtn = document.getElementById('dashLogoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', function () {
            localStorage.removeItem('user');
            sessionStorage.removeItem('user');
        });
    }
});
