// AgriSmart Dashboard Page Script (Live Python Backend Data)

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
    const nameEl = document.getElementById('dashUserName');
    if (nameEl) nameEl.textContent = username;

    const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
    const $ = (id) => document.getElementById(id);

    let allReadings = [];
    let readingPage = 1;
    let readingPageSize = Number($('dashReadingPageSize')?.value) || 10;

    async function getJson(path) {
        const res = await fetch(API_BASE + path);
        if (!res.ok) throw new Error('Request failed');
        return res.json();
    }

    async function initEdgeInputMode() {
        const select = $('edgeInputMode');
        const status = $('edgeInputStatus');
        if (!select || !status) return;

        let currentMode = 'manual';
        try {
            const data = await getJson('/api/sensor-mode');
            if (!['manual', 'auto'].includes(data.mode)) throw new Error('Unexpected sensor mode response');
            currentMode = data.mode;
            select.value = currentMode;
            status.textContent = currentMode === 'auto'
                ? 'Edge readings are accepted when the Edge Simulator is running.'
                : 'Edge readings are paused.';
        } catch (error) {
            select.disabled = true;
            status.textContent = `Could not load Edge input mode: ${error.message}`;
            return;
        }

        select.addEventListener('change', async () => {
            const requestedMode = select.value;
            select.disabled = true;
            status.textContent = 'Saving input mode…';
            try {
                const response = await fetch(`${API_BASE}/api/sensor-mode`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ mode: requestedMode })
                });
                const data = await response.json();
                if (!response.ok || !['manual', 'auto'].includes(data.mode)) {
                    throw new Error(data.error || `HTTP ${response.status}`);
                }
                currentMode = data.mode;
                select.value = currentMode;
                status.textContent = currentMode === 'auto'
                    ? 'Edge readings are accepted when the Edge Simulator is running.'
                    : 'Edge readings are paused.';
            } catch (error) {
                select.value = currentMode;
                status.textContent = `Could not save input mode: ${error.message}`;
            } finally {
                select.disabled = false;
            }
        });
    }

    function formatTime(value) {
        if (!value) return '—';
        const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
        const d = new Date(normalized);
        if (Number.isNaN(d.getTime())) return value;
        return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
    }

    function renderAlerts(alerts) {
        const list = $('dashAlertsList');
        if (!list) return;
        list.replaceChildren();

        const activeCountEl = $('dashActiveAlerts');
        const alertsSubEl = $('dashAlertsSub');
        const critical = alerts.filter(a => a.severity === 'critical').length;
        const warning = alerts.filter(a => a.severity === 'warning').length;
        if (activeCountEl) activeCountEl.textContent = String(alerts.length);
        if (alertsSubEl) {
            alertsSubEl.textContent = alerts.length
                ? `${critical} critical · ${warning} warnings`
                : 'All thresholds normal';
        }

        if (!alerts.length) {
            const li = document.createElement('li');
            li.className = 'dash-empty-item';
            li.textContent = 'All clear — no active alerts.';
            list.append(li);
            return;
        }

        alerts.slice(0, 5).forEach(alert => {
            const li = document.createElement('li');
            const main = document.createElement('div');
            main.className = 'dash-list-main';
            const title = document.createElement('strong');
            title.textContent = alert.message;
            const meta = document.createElement('span');
            meta.textContent = `${alert.field_name} · ${alert.category} · ${formatTime(alert.created_at)}`;
            main.append(title, meta);

            const actions = document.createElement('div');
            actions.className = 'dash-alert-actions';

            const badge = document.createElement('span');
            const sevClass = alert.severity === 'critical' ? 'status-critical' : 'status-warning';
            badge.className = `status-badge ${sevClass}`;
            badge.textContent = alert.severity.charAt(0).toUpperCase() + alert.severity.slice(1);

            const ackBtn = document.createElement('button');
            ackBtn.type = 'button';
            ackBtn.className = 'dash-ack-btn';
            ackBtn.textContent = 'Ack';
            ackBtn.title = 'Acknowledge alert';
            ackBtn.addEventListener('click', async () => {
                try {
                    const res = await fetch(`${API_BASE}/api/alerts/${alert.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: 'acknowledged' })
                    });
                    if (!res.ok) throw new Error('Failed');
                    if (window.AgriAlert) window.AgriAlert.toast('Alert acknowledged.');
                    const updated = await getJson('/api/alerts?status=active&limit=20');
                    renderAlerts(Array.isArray(updated) ? updated : []);
                    document.dispatchEvent(new CustomEvent('smartagri:alerts-updated'));
                } catch (e) {
                    if (window.AgriAlert) window.AgriAlert.toast('Could not acknowledge alert.', 'error');
                }
            });

            actions.append(badge, ackBtn);
            li.append(main, actions);
            list.append(li);
        });
    }

    function renderOperations(ops) {
        const tankEl = $('dashTankLevel');
        const tankBar = $('dashTankBar');
        const lightEl = $('dashLightState');
        const alarmEl = $('dashAlarmState');
        const fieldsList = $('dashOpsFields');

        if (tankEl) tankEl.textContent = `${ops.tank ?? 0}%`;
        if (tankBar) tankBar.style.width = `${Math.max(0, Math.min(100, Number(ops.tank) || 0))}%`;
        if (lightEl) lightEl.textContent = ops.light ? 'On' : 'Off';
        if (alarmEl) alarmEl.textContent = ops.alarmStatus || 'Armed, idle';

        if (!fieldsList) return;
        fieldsList.replaceChildren();
        const opFields = Array.isArray(ops.fields) ? ops.fields : [];
        if (!opFields.length) {
            const li = document.createElement('li');
            li.className = 'dash-empty-item';
            li.textContent = 'No fields configured.';
            fieldsList.append(li);
            return;
        }
        opFields.slice(0, 5).forEach(f => {
            const li = document.createElement('li');
            const main = document.createElement('div');
            main.className = 'dash-list-main';
            const name = document.createElement('strong');
            name.textContent = f.name;
            const sub = document.createElement('span');
            sub.textContent = f.startedAt ? 'Drip irrigation active' : 'Pump idle';
            main.append(name, sub);

            const badge = document.createElement('span');
            badge.className = `status-badge ${f.startedAt ? 'status-normal' : 'status-offline'}`;
            badge.textContent = f.startedAt ? 'Running' : 'Stopped';
            li.append(main, badge);
            fieldsList.append(li);
        });
    }

    function filteredReadings() {
        const q = ($('dashReadingSearch')?.value || '').trim().toLowerCase();
        if (!q) return allReadings;
        return allReadings.filter(r =>
            `${r.sensor_type} ${r.field_name} ${r.value} ${r.source} ${r.created_at}`.toLowerCase().includes(q)
        );
    }

    function renderReadingPagination(total, pages) {
        const nav = $('dashReadingPagination');
        if (!nav) return;
        nav.replaceChildren();
        const summary = document.createElement('span');
        summary.className = 'dm-pagination-label';
        summary.textContent = total
            ? `Showing ${(readingPage - 1) * readingPageSize + 1}–${Math.min(readingPage * readingPageSize, total)} of ${total}`
            : '0 readings';
        nav.append(summary);

        const addPage = (label, next, disabled, current = false) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'dm-page-btn';
            btn.textContent = label;
            btn.disabled = disabled;
            if (current) btn.setAttribute('aria-current', 'page');
            btn.addEventListener('click', () => { readingPage = next; renderReadingsTable(); });
            nav.append(btn);
        };

        addPage('‹ Previous', readingPage - 1, readingPage <= 1);

        const items = [];
        if (pages <= 7) {
            for (let i = 1; i <= pages; i += 1) items.push(i);
        } else {
            items.push(1);
            if (readingPage > 3) items.push('…');
            const start = Math.max(2, readingPage - 1);
            const end = Math.min(pages - 1, readingPage + 1);
            for (let i = start; i <= end; i += 1) items.push(i);
            if (readingPage < pages - 2) items.push('…');
            items.push(pages);
        }

        items.forEach(item => {
            if (item === '…') {
                const span = document.createElement('span');
                span.className = 'dm-pagination-ellipsis';
                span.textContent = '…';
                span.style.padding = '0 4px';
                span.style.color = 'var(--color-text-muted)';
                nav.append(span);
            } else {
                addPage(String(item), item, false, item === readingPage);
            }
        });

        addPage('Next ›', readingPage + 1, readingPage >= pages);
    }

    function renderReadingsTable() {
        const rows = filteredReadings();
        const pages = Math.max(1, Math.ceil(rows.length / readingPageSize));
        readingPage = Math.min(readingPage, pages);

        const tbody = $('dashReadingsBody');
        const emptyEl = $('dashReadingEmpty');
        if (tbody) {
            tbody.replaceChildren();
            rows.slice((readingPage - 1) * readingPageSize, readingPage * readingPageSize).forEach(r => {
                const tr = document.createElement('tr');
                [r.sensor_type, r.field_name, String(r.value), r.source, formatTime(r.created_at)].forEach(val => {
                    const td = document.createElement('td');
                    td.textContent = val;
                    tr.append(td);
                });
                tbody.append(tr);
            });
        }
        if (emptyEl) emptyEl.classList.toggle('hidden', rows.length > 0);
        renderReadingPagination(rows.length, pages);
    }

    function renderReadings(readings, devices) {
        allReadings = Array.isArray(readings) ? readings : [];
        renderReadingsTable();

        const avgEl = $('dashAvgMoisture');
        const subEl = $('dashMoistureSub');
        if (!avgEl) return;

        let moistureVals = readings
            .filter(r => r.sensor_type === 'soil_moisture')
            .map(r => Number(r.value))
            .filter(Number.isFinite);

        if (!moistureVals.length && Array.isArray(devices)) {
            moistureVals = devices
                .map(d => Number(d.readings && d.readings.moisture))
                .filter(Number.isFinite);
        }

        if (moistureVals.length) {
            const avg = moistureVals.reduce((a, b) => a + b, 0) / moistureVals.length;
            avgEl.textContent = `${avg.toFixed(1)}%`;
            if (subEl) subEl.textContent = `From ${moistureVals.length} moisture sample${moistureVals.length === 1 ? '' : 's'}`;
        } else {
            avgEl.textContent = '--';
            if (subEl) subEl.textContent = 'No moisture data yet';
        }
    }

    async function loadDashboard() {
        const [fieldsRes, devicesRes, alertsRes, opsRes, readingsRes] = await Promise.allSettled([
            getJson('/api/fields'),
            getJson('/api/devices'),
            getJson('/api/alerts?status=active&limit=20'),
            getJson('/api/operations'),
            getJson('/api/readings')
        ]);

        const fields = fieldsRes.status === 'fulfilled' && Array.isArray(fieldsRes.value) ? fieldsRes.value : [];
        if ($('dashTotalFields')) $('dashTotalFields').textContent = String(fields.length);
        if ($('dashFieldsSub')) {
            $('dashFieldsSub').textContent = fields.length === 1
                ? fields[0].name
                : `${fields.length} active fields`;
        }

        const devices = devicesRes.status === 'fulfilled' && Array.isArray(devicesRes.value) ? devicesRes.value : [];
        const activeCount = devices.filter(d => d.status === 'Active').length;
        const offlineCount = devices.filter(d => d.status === 'Offline' || d.status === 'Inactive').length;
        if ($('dashActiveDevices')) $('dashActiveDevices').textContent = String(activeCount);
        if ($('dashDevicesSub')) $('dashDevicesSub').textContent = `${devices.length} total · ${offlineCount} offline/inactive`;

        const alerts = alertsRes.status === 'fulfilled' && Array.isArray(alertsRes.value) ? alertsRes.value : [];
        renderAlerts(alerts);

        if (opsRes.status === 'fulfilled' && opsRes.value) {
            renderOperations(opsRes.value);
        }

        const readings = readingsRes.status === 'fulfilled' && Array.isArray(readingsRes.value) ? readingsRes.value : [];
        renderReadings(readings, devices);
    }

    if ($('dashReadingSearch')) {
        $('dashReadingSearch').addEventListener('input', () => {
            readingPage = 1;
            renderReadingsTable();
        });
    }
    if ($('dashReadingPageSize')) {
        $('dashReadingPageSize').addEventListener('change', (e) => {
            readingPageSize = Number(e.target.value) || 10;
            readingPage = 1;
            renderReadingsTable();
        });
    }

    document.addEventListener('smartagri:alerts-updated', async () => {
        try {
            const updated = await getJson('/api/alerts?status=active&limit=20');
            renderAlerts(Array.isArray(updated) ? updated : []);
        } catch (e) { /* ignore */ }
    });

    initEdgeInputMode();
    loadDashboard();
});
