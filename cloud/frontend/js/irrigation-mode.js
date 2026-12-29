(function () {
    const API = window.AGRISMART_CONFIG?.API_BASE_URL || 'http://localhost:5001';
    const label = document.createElement('label');
    label.innerHTML = 'Irrigation: <select><option value="MANUAL">Manual</option><option value="AUTO">Auto</option></select>';
    document.getElementById('fieldCards').before(label);
    const select = label.querySelector('select');
    fetch(API + '/api/irrigation-mode').then(r => r.json()).then(d => { select.value = d.mode; });
    select.onchange = () => fetch(API + '/api/irrigation-mode', { method: 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: select.value }) });
})();

(function () {
    const API = window.AGRISMART_CONFIG?.API_BASE_URL || 'http://localhost:5001';
    const label = document.createElement('label');
    label.innerHTML = 'Security: <select><option value="MANUAL">Manual</option><option value="AUTO">Auto (on motion)</option></select>';
    document.getElementById('lightBtn').closest('section').prepend(label);
    const select = label.querySelector('select');
    fetch(API + '/api/security-mode').then(r => r.json()).then(d => { select.value = d.mode; });
    select.onchange = () => fetch(API + '/api/security-mode', { method: 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: select.value }) });
})();
