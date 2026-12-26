/* Frontend-only Settings demonstration. No role authorization or backend persistence. */
document.addEventListener('DOMContentLoaded', () => {
    'use strict';
    const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
    const $ = id => document.getElementById(id);
    const AVAILABLE_CROPS = [['rice', 'Rice'], ['chilli', 'Chilli'], ['tomato', 'Tomato'], ['corn', 'Corn']];
    const DEFAULTS = {
        soilCritical: 20, soilLow: 30, soilHigh: 90,
        nMin: 20, nMax: 50, pMin: 10, pMax: 35, kMin: 15, kMax: 45, phMin: 5.5, phMax: 7.0,
        tempLow: 10, tempHigh: 40, motionCount: 3, motionWindow: 5,
        lightNightLux: 50, lightDayLux: 500, nightStart: '18:00', nightEnd: '06:00', offlineTimeout: 30,
        simulatorEnabled: true
    };
    const THRESHOLD_KEYS = Object.keys(DEFAULTS).filter(key => key !== 'simulatorEnabled');
    const SAMPLE_OVERRIDES = {
        crops: {
            rice: { soilCritical: 24, soilLow: 34, soilHigh: 88, nMin: 18, nMax: 48, pMin: 9, pMax: 32, kMin: 14, kMax: 42, phMin: 5.2, phMax: 6.8, tempLow: 12, tempHigh: 38, motionCount: 3, motionWindow: 5, lightNightLux: 45, lightDayLux: 480, nightStart: '18:30', nightEnd: '05:45', offlineTimeout: 25 },
            chilli: { soilCritical: 18, soilLow: 28, soilHigh: 85, nMin: 24, nMax: 55, pMin: 12, pMax: 38, kMin: 20, kMax: 50, phMin: 5.8, phMax: 6.8, tempLow: 14, tempHigh: 36, motionCount: 3, motionWindow: 5, lightNightLux: 60, lightDayLux: 550, nightStart: '19:00', nightEnd: '06:00', offlineTimeout: 20 }
        },
        fields: {
            'north-field': { soilCritical: 22, soilLow: 32, soilHigh: 90, nMin: 20, nMax: 50, pMin: 10, pMax: 35, kMin: 15, kMax: 45, phMin: 5.5, phMax: 7, tempLow: 10, tempHigh: 40, motionCount: 3, motionWindow: 5, lightNightLux: 50, lightDayLux: 500, nightStart: '18:00', nightEnd: '06:00', offlineTimeout: 30 }
        },
        sensors: { 'SM-001': { soilCritical: 19, soilLow: 29, soilHigh: 89, nMin: 20, nMax: 50, pMin: 10, pMax: 35, kMin: 15, kMax: 45, phMin: 5.5, phMax: 7, tempLow: 10, tempHigh: 40, motionCount: 3, motionWindow: 5, lightNightLux: 50, lightDayLux: 500, nightStart: '18:00', nightEnd: '06:00', offlineTimeout: 15 } },
        simulatorEnabled: true
    };
    const DEMO_USERS = [
        { name: 'Asha Perera', email: 'asha.perera@example.test', role: 'Administrator', status: 'Active' },
        { name: 'Nimal Silva', email: 'nimal.silva@example.test', role: 'Farm Manager', status: 'Active' },
        { name: 'Kavindi Fernando', email: 'kavindi.fernando@example.test', role: 'Field Technician', status: 'Active' },
        { name: 'Ruwan Jayasuriya', email: 'ruwan.jayasuriya@example.test', role: 'Viewer', status: 'Inactive' }
    ];
    let storageProblem = '';
    let settings = demoSettings();
    let cachedDevices = [];
    let cachedFields = [];
    const lastTargets = { crop: '', field: '', sensors: '' };
    let toastTimer;

    function clone(value) { return JSON.parse(JSON.stringify(value)); }
    function demoSettings() {
        return { defaults: clone(DEFAULTS), crops: clone(SAMPLE_OVERRIDES.crops), fields: clone(SAMPLE_OVERRIDES.fields), sensors: clone(SAMPLE_OVERRIDES.sensors), simulatorEnabled: true };
    }
    async function api(path, method = 'GET', body) {
        const opts = { method, headers: { 'Content-Type': 'application/json' } };
        if (body !== undefined) opts.body = JSON.stringify(body);
        const res = await fetch(API_BASE + path, opts);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Request failed');
        return data;
    }
    async function loadSettingsFromBackend() {
        try {
            const [loaded, devices, fields] = await Promise.all([
                api('/api/thresholds'),
                api('/api/devices').catch(() => []),
                api('/api/fields').catch(() => [])
            ]);
            settings = {
                defaults: loaded.defaults || clone(DEFAULTS),
                crops: loaded.crops || {},
                fields: loaded.fields || {},
                sensors: loaded.sensors || {},
                simulatorEnabled: loaded.simulatorEnabled !== false
            };
            cachedDevices = Array.isArray(devices) ? devices : [];
            cachedFields = Array.isArray(fields) ? fields : [];
            storageProblem = '';
        } catch (error) {
            storageProblem = 'Backend settings could not be loaded. Saving is disabled until the server is reachable.';
        }
    }
    function toast(message, isError = false) {
        if (window.AgriAlert) {
            window.AgriAlert.toast(message, isError ? 'error' : 'success');
            return;
        }
        const element = $('settingsToast'); element.textContent = message;
        element.style.borderColor = isError ? 'var(--color-status-critical)' : 'var(--color-status-normal)';
        element.style.backgroundColor = isError ? 'var(--color-status-critical-bg)' : 'var(--color-status-normal-bg)';
        element.style.color = isError ? 'var(--color-status-critical)' : 'var(--color-status-normal)';
        element.classList.add('is-visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => element.classList.remove('is-visible'), 3200);
    }
    function activeScope() {
        const kind = $('scopeKind').value;
        return { kind, target: kind === 'defaults' ? '' : $('scopeTarget').value };
    }
    function scopeCollection(kind) {
        if (kind === 'crop') return 'crops';
        if (kind === 'field') return 'fields';
        if (kind === 'sensors') return 'sensors';
        return null;
    }
    function readScope() {
        const { kind, target } = activeScope();
        if (kind === 'defaults') return settings.defaults;
        const collection = scopeCollection(kind);
        return (collection && settings[collection]?.[target]) || settings.defaults;
    }
    function writeScope(values) {
        const { kind, target } = activeScope();
        if (kind === 'defaults') settings.defaults = values;
        else {
            const collection = scopeCollection(kind);
            if (!collection) throw new Error(`Unsupported settings scope: ${kind}`);
            settings[collection] ||= {};
            settings[collection][target] = values;
        }
    }
    function populateScopeTargets(kind) {
        const target = $('scopeTarget');
        target.replaceChildren(new Option(kind === 'crop' ? 'Select a crop' : kind === 'field' ? 'Select a field' : 'Select a sensor', ''));
        target.required = kind !== 'defaults';
        target.disabled = kind === 'defaults';
        if (kind === 'defaults') return;
        let options;
        if (kind === 'crop') options = AVAILABLE_CROPS;
        else if (kind === 'field') {
            options = cachedFields.map(f => [
                f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                f.name
            ]);
        }
        else {
            const devices = cachedDevices;
            options = devices.length ? devices.map(device => [device.id, `${device.id} · ${device.name}`]) : [['SM-001', 'SM-001 · North Field Moisture A1'], ['SN-003', 'SN-003 · Rice Nutrient Probe C3'], ['AT-005', 'AT-005 · Greenhouse Temperature E5'], ['LI-007', 'LI-007 · Greenhouse Light G7'], ['MO-008', 'MO-008 · North Field Motion H8']];
        }
        options.forEach(([value, label]) => target.add(new Option(label, value)));
        const remembered = lastTargets[kind];
        if (remembered && options.some(([value]) => value === remembered)) target.value = remembered;
    }
    function renderScope() {
        const kind = $('scopeKind').value;
        const targetLabel = $('scopeTargetLabel');
        targetLabel.classList.toggle('hidden', kind === 'defaults');
        if (kind !== 'defaults') targetLabel.childNodes[0].nodeValue = kind === 'crop' ? 'Select crop' : kind === 'field' ? 'Select field' : 'Select sensor';
        $('scopeValidation').textContent = '';
        const scope = readScope();
        [...$('thresholdForm').querySelectorAll('[name]')].forEach(input => {
            const value = scope[input.name] ?? settings.defaults[input.name] ?? DEFAULTS[input.name];
            input.value = value;
        });
        const isOverride = kind !== 'defaults';
        document.querySelectorAll('.settings-srs-tag').forEach(tag => { tag.textContent = isOverride ? 'SRS baseline · override editable' : 'SRS defaults'; });
        document.querySelectorAll('.settings-demo-tag').forEach(tag => { tag.textContent = isOverride ? 'Demo example override' : 'Demo example values'; });
        $('scopeHelp').textContent = isOverride
            ? 'This crop, field or sensor configuration is independent. A new scope starts from inherited baseline values, then saves as its own override.'
            : 'Soil moisture, air temperature and motion values marked SRS are specified defaults. Nutrient, light and offline-timeout values are demonstration examples because the SRS did not specify their numbers.';
        document.querySelectorAll('.settings-validation').forEach(node => { node.textContent = ''; });
        const storageNotice = $('settingsStorageNotice');
        if (storageNotice) { storageNotice.textContent = storageProblem; storageNotice.hidden = !storageProblem; storageNotice.classList.toggle('hidden', !storageProblem); }
        $('saveSettingsBtn').disabled = Boolean(storageProblem);
        $('resetSettingsBtn').disabled = Boolean(storageProblem);
        $('simulatorSwitch').disabled = Boolean(storageProblem);
    }
    function collectValues() {
        const values = {};
        [...$('thresholdForm').querySelectorAll('[name]')].forEach(input => {
            values[input.name] = input.type === 'time' ? input.value : Number(input.value);
        });
        return values;
    }
    function setError(key, message) { const node = document.querySelector(`[data-error-for="${key}"]`); if (node) node.textContent = message; }
    function validate(values) {
        document.querySelectorAll('.settings-validation').forEach(node => { node.textContent = ''; });
        const errors = [];
        if (!(values.soilCritical >= 0 && values.soilCritical < values.soilLow && values.soilLow < values.soilHigh && values.soilHigh <= 100)) {
            const message = 'Use 0 ≤ critical < low < high ≤ 100. At or below critical is Critical; above critical through low is Low; above high is High.';
            setError('soil', message); errors.push(message);
        }
        [['nMin', 'nMax', 'Nitrogen'], ['pMin', 'pMax', 'Phosphorus'], ['kMin', 'kMax', 'Potassium'], ['phMin', 'phMax', 'pH']].forEach(([minKey, maxKey, name]) => {
            const max = name === 'pH' ? 14 : Infinity;
            if (!(values[minKey] >= 0 && values[minKey] < values[maxKey] && values[maxKey] <= max)) {
                const message = `${name}: minimum must be less than maximum${name === 'pH' ? ' and values must be at most 14' : ''}.`;
                setError('nutrients', message); errors.push(message);
            }
        });
        if (!(values.tempLow < values.tempHigh)) { const message = 'Temperature low must be less than temperature high.'; setError('temperature', message); errors.push(message); }
        if (!(Number.isInteger(values.motionCount) && values.motionCount > 0 && Number.isInteger(values.motionWindow) && values.motionWindow > 0)) errors.push('Motion count and time window must be positive whole numbers.');
        if (!(values.lightNightLux >= 0 && values.lightNightLux < values.lightDayLux)) { const message = 'Night lux must be non-negative and less than the day lux threshold.'; setError('light', message); errors.push(message); }
        if (!values.nightStart || !values.nightEnd || values.nightStart === values.nightEnd) { const message = 'Choose different valid night start and end times.'; setError('light', message); errors.push(message); }
        if (!(Number.isInteger(values.offlineTimeout) && values.offlineTimeout > 0)) errors.push('Offline timeout must be a positive whole number of minutes.');
        return errors;
    }
    function renderUsers() {
        const tbody = $('demoUsersBody'); tbody.replaceChildren();
        DEMO_USERS.forEach(user => {
            const row = document.createElement('tr');
            [user.name, user.email].forEach(value => { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); });
            const role = document.createElement('td'); const badge = document.createElement('span'); badge.className = 'settings-demo-role'; badge.textContent = user.role; role.append(badge); row.append(role);
            const status = document.createElement('td'); const statusBadge = document.createElement('span'); statusBadge.className = `status-badge ${user.status === 'Active' ? 'status-normal' : 'status-offline'}`; statusBadge.textContent = user.status; status.append(statusBadge); row.append(status); tbody.append(row);
        });
    }
    function showTab(tabName, focus = false) {
        document.querySelectorAll('.settings-tabs [role="tab"]').forEach(tab => {
            const selected = tab.dataset.tab === tabName; tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1; if (selected && focus) tab.focus();
        });
        document.querySelectorAll('.settings-panel').forEach(panel => {
            const selected = panel.id === `panel${tabName[0].toUpperCase()}${tabName.slice(1)}`; panel.hidden = !selected; panel.classList.toggle('hidden', !selected);
        });
    }
    $('scopeKind').addEventListener('change', () => { populateScopeTargets($('scopeKind').value); renderScope(); });
    $('scopeTarget').addEventListener('change', () => { const { kind, target } = activeScope(); if (target) lastTargets[kind] = target; renderScope(); });
    $('thresholdForm').addEventListener('submit', async event => {
        event.preventDefault(); const values = collectValues();
        const { kind, target } = activeScope();
        if (kind !== 'defaults' && !target) { const message = `Select a ${kind === 'crop' ? 'crop' : kind === 'field' ? 'field' : 'sensor'} before saving this override.`; $('scopeValidation').textContent = message; toast(message, true); $('scopeTarget').focus(); return; }
        if (!event.currentTarget.checkValidity()) { const message = 'Complete each required threshold field with a valid number or time before saving.'; toast(message, true); event.currentTarget.reportValidity(); return; }
        const errors = validate(values);
        if (errors.length) { toast(errors[0], true); return; }
        try {
            settings = await api('/api/thresholds', 'PUT', { kind, target, values });
            toast(kind === 'defaults' ? 'Default settings saved to database.' : 'Override saved to database.');
        } catch (err) {
            toast(err.message || 'Failed to save settings.', true);
        }
    });
    $('resetSettingsBtn').addEventListener('click', async () => {
        const ok = await window.AgriAlert.confirm({
            title: 'Reset settings?',
            text: 'Reset all threshold scopes and the simulator switch to demonstration defaults?',
            confirmText: 'Yes, reset',
            icon: 'warning'
        });
        if (!ok) return;
        try {
            settings = await api('/api/thresholds/reset', 'POST', {});
            renderScope();
            $('simulatorSwitch').checked = Boolean(settings.simulatorEnabled);
            toast('Settings reset to defaults in database.');
        } catch (err) {
            toast(err.message || 'Failed to reset settings.', true);
        }
    });
    $('simulatorSwitch').addEventListener('change', async event => {
        const nextVal = event.target.checked;
        try {
            settings = await api('/api/thresholds', 'PUT', { simulatorEnabled: nextVal });
            toast(`Simulator switch ${nextVal ? 'enabled' : 'disabled'}.`);
        } catch (err) {
            event.target.checked = Boolean(settings.simulatorEnabled);
            toast(err.message || 'Failed to update simulator switch.', true);
        }
    });
    document.querySelectorAll('.settings-tabs [role="tab"]').forEach(tab => {
        tab.addEventListener('click', () => showTab(tab.dataset.tab));
        tab.addEventListener('keydown', event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault(); const tabs = [...document.querySelectorAll('.settings-tabs [role="tab"]')]; const index = tabs.indexOf(tab);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            showTab(tabs[next].dataset.tab, true);
        });
    });
    showTab('thresholds');
    loadSettingsFromBackend().then(() => {
        $('simulatorSwitch').checked = Boolean(settings.simulatorEnabled);
        renderUsers();
        populateScopeTargets($('scopeKind').value);
        renderScope();
    });
});
