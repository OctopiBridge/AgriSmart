/* Frontend-only device registry and management demonstration. */
document.addEventListener('DOMContentLoaded', () => {
    'use strict';

    const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
    const STATUSES = ['Active', 'Inactive', 'Offline', 'Maintenance'];
    const COMMON_UNITS = ['%', '°C', '°F', 'lux', 'mg/kg', 'g/kg', 'pH', 'events', 'mm', 'cm', 'm', 'kPa', 'V', 'A', 'ppm', 'Custom'];
    const DEFAULT_TYPES = [
        { id: 'soil-moisture', name: 'Soil Moisture', active: true, fields: ['North Field', 'Rice Plot', 'Chilli Plot'], readings: [{ key: 'moisture', label: 'Soil moisture', unit: '%', precision: 0 }] },
        { id: 'soil-nutrient', name: 'Soil Nutrient', active: true, fields: ['Rice Plot', 'Chilli Plot'], readings: [{ key: 'nitrogen', label: 'Nitrogen (N)', unit: 'mg/kg', precision: 1 }, { key: 'phosphorus', label: 'Phosphorus (P)', unit: 'mg/kg', precision: 1 }, { key: 'potassium', label: 'Potassium (K)', unit: 'mg/kg', precision: 1 }, { key: 'ph', label: 'pH', unit: 'pH', precision: 1 }] },
        { id: 'air-temperature', name: 'Air Temperature', active: true, fields: ['North Field', 'Greenhouse 1', 'Chilli Plot'], readings: [{ key: 'temperature', label: 'Air temperature', unit: '°C', precision: 1 }] },
        { id: 'light', name: 'Light', active: true, fields: ['Greenhouse 1', 'Rice Plot'], readings: [{ key: 'illuminance', label: 'Illuminance', unit: 'lux', precision: 0 }] },
        { id: 'motion', name: 'Motion', active: true, fields: ['North Field', 'Greenhouse 1'], readings: [{ key: 'motionCount', label: 'Motion count', unit: 'events', precision: 0 }] }
    ];
    const SAMPLE_DEVICES = [
        makeSample('SM-001', 'North Field Moisture A1', 'soil-moisture', 'North Field', 'Active', { moisture: 42 }, 35),
        makeSample('SM-002', 'Rice Bed Moisture B2', 'soil-moisture', 'Rice Plot', 'Active', { moisture: 27 }, 24),
        makeSample('SN-003', 'Rice Nutrient Probe C3', 'soil-nutrient', 'Rice Plot', 'Maintenance', { nitrogen: 31.2, phosphorus: 18.4, potassium: 26.7, ph: 6.4 }, 20),
        makeSample('SN-004', 'Chilli Nutrient Probe D4', 'soil-nutrient', 'Chilli Plot', 'Active', { nitrogen: 42.1, phosphorus: 22.3, potassium: 35.8, ph: 6.8 }, 15),
        makeSample('LI-007', 'Greenhouse Light G7', 'light', 'Greenhouse 1', 'Active', { illuminance: 1240 }, 10),
        makeSample('MO-008', 'North Field Motion H8', 'motion', 'North Field', 'Inactive', { motionCount: 1 }, 45),
        makeSample('SM-009', 'Chilli Bed Moisture I9', 'soil-moisture', 'Chilli Plot', 'Active', { moisture: 36 }, 16)
    ];

    function makeSample(id, name, typeId, field, status, current, base) {
        const history = Array.from({ length: 8 }, (_, i) => {
            const timestamp = new Date(Date.now() - (7 - i) * 60 * 60 * 1000).toISOString();
            const readings = Object.fromEntries(Object.entries(current).map(([key, value], j) => [key, Number((value + Math.sin(i + j) * Math.max(1, Math.abs(value) * 0.08)).toFixed(1))]));
            return { timestamp, readings };
        });
        return { id, name, typeId, field, status, lastSeen: new Date(Date.now() - base * 60 * 1000).toISOString(), readings: current, history };
    }

        let types = structuredClone(DEFAULT_TYPES).map(type => ({
            ...type,
            defaultUnit: type.defaultUnit || [...new Set(type.readings.map(metric => metric.unit))].join(' / ')
        }));
        let devices = [];
        let managedFields = [];
        let page = 1;
        const pageSize = 6;
        let selectedDeviceId = null;
        let editingTypeId = null;
        let toastTimer;
        const $ = id => document.getElementById(id);

        const escapeId = text => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        async function api(path, method = 'GET', body) {
            const opts = { method, headers: { 'Content-Type': 'application/json' } };
            if(body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(API_BASE + path, opts);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
}
    async function loadFromBackend() {
        try {
            const [loadedTypes, loadedDevices, loadedFields] = await Promise.all([
                api('/api/device-types'),
                api('/api/devices'),
                api('/api/fields').catch(() => [])
            ]);
            types = loadedTypes.map(type => ({
                ...type,
                defaultUnit: type.defaultUnit || [...new Set((type.readings || []).map(metric => metric.unit))].join(' / ')
            }));
            devices = loadedDevices;
            managedFields = Array.isArray(loadedFields) ? loadedFields.map(f => f.name) : [];
        } catch (error) {
            showToast('Could not load devices from backend: ' + error.message);
        }
    }
    const getType = id => types.find(type => type.id === id);
const unitLabel = type => type?.defaultUnit || (type ? [...new Set(type.readings.map(metric => metric.unit))].join(' / ') : '—');

function showToast(message, type = 'success') {
    if (window.AgriAlert) {
        window.AgriAlert.toast(message, type);
        return;
    }
    const toast = $('deviceToast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3200);
}
function addOptions(select, values, placeholder, selected) {
    select.replaceChildren();
    if (placeholder) select.add(new Option(placeholder, ''));
    values.forEach(value => {
        const option = new Option(typeof value === 'string' ? value : value.label, typeof value === 'string' ? value : value.value);
        if (option.value === selected) option.selected = true;
        select.add(option);
    });
}
function refreshTypeFilters() {
    const current = $('typeFilter').value;
    addOptions($('typeFilter'), types.map(t => ({ value: t.id, label: t.name + (t.active ? '' : ' (inactive)') })), 'All device types', current);
}
function refreshFieldFilter() {
    const current = $('fieldFilter').value;
    const values = [...new Set(managedFields)].sort((a, b) => a.localeCompare(b));
    addOptions($('fieldFilter'), values, 'All fields', current);
}
function refreshFormTypeOptions(currentTypeId = '') {
    const available = types.filter(t => t.active || t.id === currentTypeId).map(t => ({ value: t.id, label: t.name + (t.active ? '' : ' (inactive; existing devices only)') }));
    addOptions($('deviceType'), available, '', currentTypeId || available[0]?.value || '');
    refreshFormFields();
}
function refreshFormFields(selected = '') {
    const type = getType($('deviceType').value);
    const fields = managedFields.length ? [...managedFields] : [...(type?.fields || [])];
    if (selected && !fields.includes(selected)) fields.push(selected);
    addOptions($('deviceField'), fields.map(field => ({ value: field, label: field })), '', selected || fields[0] || '');
    const container = $('deviceReadingInputs');
    container.replaceChildren();
    (type?.readings || []).forEach(metric => {
        const label = document.createElement('label');
        label.className = 'dm-reading-field';
        const title = document.createElement('span'); title.className = 'dm-reading-label'; title.textContent = metric.label;
        const entry = document.createElement('span'); entry.className = 'dm-reading-entry';
        const input = document.createElement('input');
        input.type = 'number'; input.step = metric.precision ? String(1 / (10 ** metric.precision)) : '1';
        input.required = !($('editingDeviceId').value === '' && type?.id === 'soil-moisture' && metric.key === 'moisture');
        input.dataset.readingKey = metric.key;
        if (Number.isFinite(metric.displayMin)) input.min = String(metric.displayMin);
        if (Number.isFinite(metric.displayMax)) input.max = String(metric.displayMax);
        const unit = document.createElement('span'); unit.className = 'dm-reading-unit'; unit.textContent = metric.unit?.trim() || 'Unit not configured';
        entry.append(input, unit); label.append(title, entry); container.append(label);
    });
}
function statusClass(status) { return `dm-status status-${status.toLowerCase()}`; }
function makeStatus(status) {
    const span = document.createElement('span');
    span.className = `status-badge ${statusClass(status)}`;
    span.textContent = status;
    return span;
}
function formatLastSeen(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
function filteredDevices() {
    const query = $('deviceSearch').value.trim().toLowerCase();
    const typeId = $('typeFilter').value;
    const field = $('fieldFilter').value;
    const status = $('statusFilter').value;
    return devices.filter(device => {
        const typeName = getType(device.typeId)?.name || 'Unknown type';
        return (!query || `${device.id} ${device.name} ${typeName}`.toLowerCase().includes(query)) && (!typeId || device.typeId === typeId) && (!field || device.field === field) && (!status || device.status === status);
    }).sort((a, b) => a.id.localeCompare(b.id));
}
function renderTable() {
    const rows = filteredDevices();
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    page = Math.min(page, pages);
    const tbody = $('deviceTableBody');
    tbody.replaceChildren();
    rows.slice((page - 1) * pageSize, page * pageSize).forEach(device => {
        const type = getType(device.typeId);
        const row = document.createElement('tr');
        const values = [device.id, device.name, type?.name || 'Unavailable type', device.field];
        values.forEach((value, index) => { const cell = document.createElement('td'); cell.textContent = value; if (index === 0) cell.className = 'tabular-nums'; row.append(cell); });
        const statusCell = document.createElement('td'); statusCell.append(makeStatus(device.status)); row.append(statusCell);
        const latest = document.createElement('td');
        latest.textContent = (type?.readings || []).map(metric => `${metric.label}: ${Number.isFinite(Number(device.readings?.[metric.key])) ? Number(device.readings[metric.key]).toFixed(metric.precision) : '—'}`).join(' · ') || '—';
        row.append(latest);
        const unit = document.createElement('td'); unit.textContent = unitLabel(type); row.append(unit);
        const seen = document.createElement('td'); seen.textContent = formatLastSeen(device.lastSeen); row.append(seen);
        const actions = document.createElement('td'); actions.className = 'dm-actions';
        [['Details', 'details', 'visibility'], ['Edit', 'edit', 'edit'], ['Deactivate', 'deactivate', 'block']].forEach(([label, action, iconName]) => {
            if (action === 'deactivate' && device.status === 'Inactive') return;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `fm-icon-action${action === 'deactivate' ? ' danger' : ''}`;
            button.title = `${label} ${device.name}`;
            button.setAttribute('aria-label', `${label} ${device.name}`);
            button.dataset.action = action;
            button.dataset.deviceId = device.id;
            const icon = document.createElement('span');
            icon.className = 'material-symbols-outlined';
            icon.setAttribute('aria-hidden', 'true');
            icon.textContent = iconName;
            button.append(icon);
            actions.append(button);
        });
        row.append(actions); tbody.append(row);
    });
    $('deviceEmpty').classList.toggle('hidden', rows.length > 0);
    renderPagination(rows.length, pages);
}
function renderPagination(total, pages) {
    const nav = $('devicePagination'); nav.replaceChildren();
    const summary = document.createElement('span'); summary.className = 'dm-pagination-label'; summary.textContent = total ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}` : '0 devices'; nav.append(summary);
    const addPage = (label, next, disabled, current = false) => {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'dm-page-btn'; button.textContent = label; button.disabled = disabled; if (current) button.setAttribute('aria-current', 'page'); button.addEventListener('click', () => { page = next; renderTable(); }); nav.append(button);
    };
    addPage('‹ Previous', page - 1, page <= 1);
    for (let index = 1; index <= pages; index += 1) addPage(String(index), index, false, index === page);
    addPage('Next ›', page + 1, page >= pages);
}
function refreshAll() { refreshTypeFilters(); refreshFieldFilter(); renderTable(); }
function openDialog(dialog, overlay, focusTarget) {
    overlay.classList.remove('hidden'); dialog.classList.remove('hidden'); document.body.classList.add('sidebar-open');
    setTimeout(() => (focusTarget || dialog.querySelector('input,select,button'))?.focus(), 0);
}
function closeDialog(dialog, overlay) { dialog.classList.add('hidden'); overlay.classList.add('hidden'); document.body.classList.remove('sidebar-open'); }
function openDeviceForm(device = null) {
    $('deviceForm').reset(); $('deviceFormError').textContent = ''; $('editingDeviceId').value = device?.id || '';
    $('deviceModalTitle').textContent = device ? 'Edit device' : 'Add device';
    refreshFormTypeOptions(device?.typeId || '');
    if (device) {
        $('deviceId').value = device.id; $('deviceId').readOnly = false; $('deviceName').value = device.name; $('deviceField').value = device.field; $('deviceStatus').value = device.status;
        refreshFormFields(device.field);
        Object.entries(device.readings || {}).forEach(([key, value]) => { const input = [...$('deviceReadingInputs').querySelectorAll('[data-reading-key]')].find(item => item.dataset.readingKey === key); if (input) input.value = value; });
    } else { $('deviceId').readOnly = false; }
    openDialog($('deviceModal'), $('deviceModalOverlay'), $('deviceName'));
}
function resetTypeReadingRows() { $('newTypeReadings').replaceChildren(); addReadingConfigRow(); }
function fillUnitSelect(select, value = '') {
    const units = [...COMMON_UNITS.filter(unit => unit !== 'Custom')];
    if (value && !units.includes(value)) units.push(value);
    units.push('Custom');
    addOptions(select, units, 'Choose a unit', value && units.includes(value) ? value : '');
    if (value && !units.includes(value)) select.value = 'Custom';
}
function setDefaultUnit(value = '') {
    fillUnitSelect($('newTypeDefaultUnit'), value);
    const custom = $('newTypeCustomUnit'); const isCustom = value && !COMMON_UNITS.includes(value);
    $('newTypeDefaultUnit').value = isCustom ? 'Custom' : value;
    custom.value = isCustom ? value : ''; custom.classList.toggle('hidden', $('newTypeDefaultUnit').value !== 'Custom'); custom.required = $('newTypeDefaultUnit').value === 'Custom';
}
function currentDefaultUnit() { return $('newTypeDefaultUnit').value === 'Custom' ? $('newTypeCustomUnit').value.trim() : $('newTypeDefaultUnit').value; }
function resetTypeEditor() { editingTypeId = null; $('typeForm').reset(); $('typeForm').classList.remove('is-editing'); $('typeEditingId').value = ''; $('typeFormTitle').textContent = 'Add a device type'; $('saveTypeBtn').textContent = 'Add type'; $('typeFormError').textContent = ''; setDefaultUnit(); resetTypeReadingRows(); }
function openTypes() { renderTypeList(); resetTypeEditor(); openDialog($('typeDialog'), $('deviceModalOverlay'), $('newTypeName')); }
function openTypeEditor(type) {
    editingTypeId = type.id; $('typeForm').classList.add('is-editing'); $('typeEditingId').value = type.id;
    $('typeFormTitle').textContent = `Edit ${type.name}`; $('saveTypeBtn').textContent = 'Save type'; $('typeFormError').textContent = '';
    $('newTypeName').value = type.name; setDefaultUnit(type.defaultUnit || unitLabel(type)); $('newTypeFields').value = type.fields.join(', ');
    $('newTypeReadings').replaceChildren(); type.readings.forEach(metric => addReadingConfigRow({ ...metric, originalKey: metric.key }));
    $('newTypeName').focus();
}
function renderTypeList() {
    const host = $('typeList'); host.replaceChildren();
    types.forEach(type => {
        const inUse = devices.some(device => device.typeId === type.id);
        const row = document.createElement('div'); row.className = 'dm-type-row';
        const details = document.createElement('div'); const strong = document.createElement('strong'); strong.textContent = type.name; const meta = document.createElement('span'); meta.textContent = `${type.fields.join(', ')} · ${type.readings.map(metric => `${metric.label} (${metric.unit})`).join(', ')} · ${type.active ? 'Active' : 'Inactive'}`; details.append(strong, meta); row.append(details);
        if (inUse) { const note = document.createElement('span'); note.textContent += ' · Deletion unavailable: devices use this type; edit or deactivate it instead.'; meta.textContent += note.textContent; }
        if (!type.active) { const badge = document.createElement('span'); badge.className = statusClass('Inactive'); badge.textContent = 'Inactive'; row.append(badge); }
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'dm-action-btn'; edit.textContent = 'Edit'; edit.addEventListener('click', () => openTypeEditor(type)); row.append(edit);
        const button = document.createElement('button'); button.type = 'button'; button.className = 'dm-action-btn'; button.textContent = type.active ? 'Deactivate type' : 'Activate type';
        button.title = !type.active && inUse ? 'Existing devices and history are preserved; activate this type to make it available for new devices.' : (type.active && inUse ? 'This type is in use; it will be retained as inactive.' : 'Change type availability');
            button.addEventListener('click', async () => {
                if (type.active) {
                    const ok = await window.AgriAlert.confirm({
                        title: `Deactivate ${type.name}?`,
                        text: 'Existing device records and history will be preserved.',
                        confirmText: 'Deactivate',
                        icon: 'warning'
                    });
                    if (!ok) return;
                }
                const nextActive = !Boolean(type.active);
                    try {
                        const updated = await api(`/api/device-types/${encodeURIComponent(type.id)}/status`, 'PATCH', { active: nextActive });
                        types = types.map(item => item.id === type.id ? updated : item);
                        renderTypeList();
                        refreshAll();
                        showToast(`${type.name} marked ${nextActive ? 'active' : 'inactive'}. Configuration and device history were preserved.`);
                    } catch (err) {
                        showToast(err.message || `Could not ${nextActive ? 'reactivate' : 'deactivate'} ${type.name}.`);
                    }
                }); row.append(button);
            const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'dm-action-btn danger'; remove.textContent = 'Delete'; remove.title = inUse ? 'Deletion unavailable because devices use this type. Edit or deactivate it instead.' : 'Delete unused type';
                remove.addEventListener('click', async () => {
                    if (devices.some(device => device.typeId === type.id)) { showToast('This type is in use. Edit or deactivate it instead.', 'error'); return; }
                    const ok = await window.AgriAlert.confirm({
                        title: 'Delete device type?',
                        text: `Delete unused device type “${type.name}”? This cannot be undone.`,
                        confirmText: 'Yes, delete',
                        icon: 'danger'
                    });
                    if (!ok) return;
                    try {
                        await api(`/api/device-types/${encodeURIComponent(type.id)}`, 'DELETE');
                        types = types.filter(item => item.id !== type.id);
                        renderTypeList(); refreshAll(); showToast(`${type.name} deleted.`);
                    } catch (err) {
                        showToast(err.message || 'Could not delete this type.');
                    }
                }); row.append(remove);
                host.append(row);
            });
        }
    function addReadingConfigRow(values = {}) {
                const row = document.createElement('div'); row.className = 'dm-reading-config-row';
                const makeField = (labelText, value, type = 'text', min, max, required = false) => {
                    const label = document.createElement('label'); label.textContent = labelText;
                    const input = document.createElement('input'); input.type = type; input.value = value ?? '';
                    if (type === 'number') { input.min = String(min ?? 0); if (max !== undefined) input.max = String(max); input.step = labelText.startsWith('Display ') ? 'any' : '1'; }
                    input.required = required;
                    input.dataset.configField = labelText.toLowerCase().replaceAll(' ', '-'); label.append(input); return label;
                };
                row.dataset.originalKey = values.originalKey || '';
                const keyField = makeField('Metric key', values.key || '', 'text', undefined, undefined, true);
                const labelField = makeField('Reading label', values.label || '', 'text', undefined, undefined, true);
                const keyInput = keyField.querySelector('input'); const labelInput = labelField.querySelector('input');
                keyInput.dataset.manual = values.key ? 'true' : 'false';
                labelInput.addEventListener('input', () => { if (keyInput.dataset.manual !== 'true') keyInput.value = escapeId(labelInput.value).replace(/-/g, '_'); });
                keyInput.addEventListener('input', () => { keyInput.dataset.manual = 'true'; });
                const unitLabelNode = document.createElement('label'); unitLabelNode.textContent = 'Unit';
                const unitSelect = document.createElement('select'); unitSelect.required = true; unitSelect.dataset.configField = 'unit';
                fillUnitSelect(unitSelect, values.unit || '');
                const customUnit = document.createElement('input'); customUnit.type = 'text'; customUnit.maxLength = 24; customUnit.placeholder = 'Enter a custom unit'; customUnit.setAttribute('aria-label', 'Custom reading unit');
                const customUnitSelected = values.unit && !COMMON_UNITS.includes(values.unit);
                unitSelect.value = customUnitSelected ? 'Custom' : (values.unit || ''); customUnit.value = customUnitSelected ? values.unit : '';
                customUnit.classList.toggle('hidden', unitSelect.value !== 'Custom'); customUnit.required = unitSelect.value === 'Custom';
                unitSelect.addEventListener('change', () => { const isCustom = unitSelect.value === 'Custom'; customUnit.classList.toggle('hidden', !isCustom); customUnit.required = isCustom; if (isCustom) customUnit.focus(); });
                unitLabelNode.append(unitSelect, customUnit);
                row.append(keyField, labelField, unitLabelNode, makeField('Precision', values.precision ?? 1, 'number', 0, 4, true), makeField('Display min', values.displayMin, 'number'), makeField('Display max', values.displayMax, 'number'));
                const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'dm-action-btn danger'; remove.textContent = 'Remove'; remove.setAttribute('aria-label', 'Remove reading configuration'); remove.addEventListener('click', () => { if ($('newTypeReadings').children.length > 1) row.remove(); }); row.append(remove);
                $('newTypeReadings').append(row);
            }
    function openDrawer(device) {
                selectedDeviceId = device.id; const type = getType(device.typeId);
                $('drawerDeviceId').textContent = device.id; $('drawerTitle').textContent = device.name;
                const content = $('drawerContent'); content.replaceChildren();
                const grid = document.createElement('div'); grid.className = 'dm-detail-grid';
                [['Type', type?.name || 'Unavailable type'], ['Field', device.field], ['Status', device.status], ['Last seen', formatLastSeen(device.lastSeen)]].forEach(([label, value]) => { const box = document.createElement('div'); box.className = 'dm-detail'; const small = document.createElement('span'); small.textContent = label; const strong = document.createElement('strong'); strong.textContent = value; box.append(small, strong); grid.append(box); });
                const readingList = document.createElement('div'); readingList.className = 'dm-reading-list';
                (type?.readings || []).forEach(metric => { const item = document.createElement('div'); item.className = 'dm-reading-item'; const label = document.createElement('span'); label.textContent = `${metric.label}${Number.isFinite(metric.displayMin) && Number.isFinite(metric.displayMax) ? ` · display ${metric.displayMin}–${metric.displayMax}` : ''}`; const value = document.createElement('strong'); const reading = device.readings?.[metric.key]; value.textContent = Number.isFinite(Number(reading)) ? `${Number(reading).toFixed(metric.precision)} ${metric.unit}` : `— ${metric.unit}`; item.append(label, value); readingList.append(item); });
                content.append(grid, readingList);
                const options = (type?.readings || []).map(metric => ({ value: metric.key, label: metric.label })); addOptions($('chartMetric'), options, '', options[0]?.value || '');
                renderChart(device, $('chartMetric').value); openDialog($('deviceDrawer'), $('drawerOverlay'), $('closeDrawerBtn'));
            }
    function renderChart(device, metricKey) {
                const host = $('deviceChart'); host.replaceChildren();
                const points = (device.history || []).map(entry => ({ time: entry.timestamp, value: Number(entry.readings?.[metricKey]) })).filter(point => Number.isFinite(point.value));
                if (!points.length) { const message = document.createElement('p'); message.className = 'dm-chart-empty'; message.textContent = 'No demonstration history is available for this reading.'; host.append(message); return; }
                const width = 400, height = 180, pad = { left: 32, right: 12, top: 12, bottom: 26 };
                const values = points.map(point => point.value); const metric = getType(device.typeId)?.readings.find(item => item.key === metricKey); let low = Math.min(...values), high = Math.max(...values);
                if (Number.isFinite(metric?.displayMin)) low = Math.min(low, metric.displayMin);
                if (Number.isFinite(metric?.displayMax)) high = Math.max(high, metric.displayMax);
                if (low === high) { low -= 1; high += 1; }
                const x = index => pad.left + index * (width - pad.left - pad.right) / Math.max(1, points.length - 1);
                const y = value => pad.top + (high - value) * (height - pad.top - pad.bottom) / (high - low);
                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `Reading history chart with ${points.length} samples`);
                [0, 0.5, 1].forEach(fraction => { const line = document.createElementNS(svg.namespaceURI, 'line'); const yy = pad.top + fraction * (height - pad.top - pad.bottom); line.setAttribute('x1', pad.left); line.setAttribute('x2', width - pad.right); line.setAttribute('y1', yy); line.setAttribute('y2', yy); line.setAttribute('class', 'dm-chart-grid'); svg.append(line); });
                const label = (text, xx, yy, anchor) => { const node = document.createElementNS(svg.namespaceURI, 'text'); node.textContent = text; node.setAttribute('x', xx); node.setAttribute('y', yy); node.setAttribute('text-anchor', anchor); node.setAttribute('fill', 'var(--color-text-muted)'); node.setAttribute('font-size', '10'); node.setAttribute('font-family', 'var(--font-mono)'); svg.append(node); };
                label(high.toFixed(1), pad.left - 5, pad.top + 4, 'end'); label(low.toFixed(1), pad.left - 5, height - pad.bottom + 4, 'end');
                const path = document.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('class', 'dm-chart-line'); path.setAttribute('d', points.map((point, index) => `${index ? 'L' : 'M'} ${x(index)} ${y(point.value)}`).join(' ')); svg.append(path);
                points.forEach((point, index) => { const dot = document.createElementNS(svg.namespaceURI, 'circle'); dot.setAttribute('cx', x(index)); dot.setAttribute('cy', y(point.value)); dot.setAttribute('r', '3'); dot.setAttribute('class', 'dm-chart-dot'); const title = document.createElementNS(svg.namespaceURI, 'title'); title.textContent = `${formatLastSeen(point.time)}: ${point.value}`; dot.append(title); svg.append(dot); });
                label('Oldest', pad.left, height - 5, 'start'); label('Latest', width - pad.right, height - 5, 'end'); host.append(svg);
            }

    $('deviceType').addEventListener('change', () => refreshFormFields());
        $('deviceSearch').addEventListener('input', () => { page = 1; renderTable(); });
        [$('typeFilter'), $('fieldFilter'), $('statusFilter')].forEach(select => select.addEventListener('change', () => { page = 1; renderTable(); }));
        $('addDeviceBtn').addEventListener('click', () => openDeviceForm());
        $('manageTypesBtn').addEventListener('click', openTypes);
            $('deviceTableBody').addEventListener('click', async event => {
                const button = event.target.closest('[data-action]'); if (!button) return;
                const device = devices.find(item => item.id === button.dataset.deviceId); if (!device) return;
                if (button.dataset.action === 'details') openDrawer(device);
                if (button.dataset.action === 'edit') openDeviceForm(device);
                if (button.dataset.action === 'deactivate') {
                    const ok = await window.AgriAlert.confirm({
                        title: `Deactivate ${device.name}?`,
                        text: 'The device and its history will be retained.',
                        confirmText: 'Deactivate',
                        icon: 'warning'
                    });
                    if (!ok) return;
                    try {
                        const updated = await api(`/api/devices/${encodeURIComponent(device.id)}/deactivate`, 'PATCH', {});
                        devices = devices.map(item => item.id === device.id ? updated : item);
                        renderTable();
                        showToast(`${device.name} marked Inactive. Device record and history were retained.`);
                    } catch (err) {
                        showToast(err.message || `Could not deactivate ${device.name}.`);
                    }
                }
            });
                $('deviceForm').addEventListener('submit', async event => {
                    event.preventDefault(); const error = $('deviceFormError'); error.textContent = '';
                    const editingId = $('editingDeviceId').value; const id = $('deviceId').value.trim(); const type = getType($('deviceType').value);
                    if (!id || !$('deviceName').value.trim()) { error.textContent = 'Enter a device ID and name.'; return; }
                    if (!type) { error.textContent = 'Choose a configured device type.'; return; }
                    if (devices.some(item => item.id.toLowerCase() === id.toLowerCase() && item.id !== editingId)) { error.textContent = 'Device ID must be unique.'; $('deviceId').focus(); return; }
                    const readings = {};
                    for (const input of $('deviceReadingInputs').querySelectorAll('[data-reading-key]')) {
                        const rawValue = input.value.trim();
                        if (!rawValue) {
                            if (input.required) {
                                error.textContent = 'Enter a valid numeric value for every required reading.';
                                input.focus();
                                return;
                            }
                            continue;
                        }
                        const value = Number(rawValue);
                        if (!Number.isFinite(value)) { error.textContent = 'Enter a valid numeric value for every configured reading.'; input.focus(); return; }
                        readings[input.dataset.readingKey] = value;
                    }
                    const existing = devices.find(item => item.id === editingId);
                    const payload = { id, name: $('deviceName').value.trim(), typeId: type.id, field: $('deviceField').value, status: $('deviceStatus').value, readings };
                    try {
                        if (existing) {
                            const updated = await api(`/api/devices/${encodeURIComponent(editingId)}`, 'PUT', payload);
                            devices = devices.map(item => item.id === editingId ? updated : item);
                        } else {
                            const created = await api('/api/devices', 'POST', payload);
                            devices.push(created);
                        }
                        closeDialog($('deviceModal'), $('deviceModalOverlay')); refreshAll(); showToast(existing ? 'Device updated.' : 'Device added.');
                    } catch (err) {
                        error.textContent = err.message || 'Failed to save device.';
                    }
                });
                    $('typeForm').addEventListener('submit', async event => {
                        event.preventDefault(); const error = $('typeFormError'); error.textContent = '';
                        const name = $('newTypeName').value.trim(); const defaultUnit = currentDefaultUnit(); const fields = [...new Set($('newTypeFields').value.split(',').map(value => value.trim()).filter(Boolean))];
                        const readings = [...$('newTypeReadings').querySelectorAll('.dm-reading-config-row')].map(row => {
                            const fieldValue = key => row.querySelector(`[data-config-field="${key}"]`)?.value.trim();
                            const rawMin = fieldValue('display-min'); const rawMax = fieldValue('display-max');
                            const unitSelect = row.querySelector('[data-config-field="unit"]'); const customUnit = row.querySelector('[aria-label="Custom reading unit"]');
                            return { originalKey: row.dataset.originalKey || '', key: fieldValue('metric-key'), label: fieldValue('reading-label'), unit: unitSelect?.value === 'Custom' ? customUnit.value.trim() : fieldValue('unit'), precision: Number(fieldValue('precision')), displayMin: rawMin === '' ? null : Number(rawMin), displayMax: rawMax === '' ? null : Number(rawMax) };
                        });
                        if (!name || !defaultUnit || !fields.length || !readings.length || readings.some(metric => !metric.key || !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(metric.key) || !metric.label || !metric.unit || !Number.isInteger(metric.precision) || metric.precision < 0 || metric.precision > 4 || ((metric.displayMin === null) !== (metric.displayMax === null)) || (metric.displayMin !== null && (!Number.isFinite(metric.displayMin) || !Number.isFinite(metric.displayMax) || metric.displayMin >= metric.displayMax)))) {
                            error.textContent = 'Enter a type name, default unit, fields, and valid reading keys, labels, units, precision and optional min/max ranges.'; return;
                        }
                        if (new Set(readings.map(metric => metric.key.toLowerCase())).size !== readings.length) { error.textContent = 'Metric keys must be unique within a device type.'; return; }
                        if (types.some(type => type.id !== editingTypeId && (type.name.toLowerCase() === name.toLowerCase() || type.id === escapeId(name)))) { error.textContent = 'A device type with this name already exists.'; return; }
                        const existingType = editingTypeId ? getType(editingTypeId) : null;
                        if (existingType) {
                            const oldKeys = new Set(existingType.readings.map(metric => metric.key));
                            const collision = readings.find(metric => oldKeys.has(metric.key) && metric.originalKey !== metric.key);
                            if (collision) { error.textContent = `Metric key “${collision.key}” is already used by another existing reading. Rename that reading first to avoid merging stored values.`; return; }
                        }
                                try {
                                    if (existingType) {
                                        await api(`/api/device-types/${encodeURIComponent(existingType.id)}`, 'PUT', { name, defaultUnit, fields, readings });
                                    } else {
                                        await api('/api/device-types', 'POST', { name, defaultUnit, fields, readings });
                                    }
                                    await loadFromBackend();
                                    const savedName = name; resetTypeEditor(); renderTypeList(); refreshAll();
                                    showToast(existingType ? `${savedName} updated; device records and history were preserved.` : `${savedName} added to the device type registry.`);
                                } catch (err) {
                                    error.textContent = err.message || 'Failed to save device type.';
                                }
                            });
                    $('addReadingConfigBtn').addEventListener('click', () => addReadingConfigRow());
                    $('newTypeDefaultUnit').addEventListener('change', () => { const custom = $('newTypeCustomUnit'); const enabled = $('newTypeDefaultUnit').value === 'Custom'; custom.classList.toggle('hidden', !enabled); custom.required = enabled; if (enabled) custom.focus(); });
                    $('cancelTypeEditBtn').addEventListener('click', resetTypeEditor);
                    $('deviceModalOverlay').addEventListener('click', () => {
                        if (!$('deviceModal').classList.contains('hidden')) closeDialog($('deviceModal'), $('deviceModalOverlay'));
                        if (!$('typeDialog').classList.contains('hidden')) closeDialog($('typeDialog'), $('deviceModalOverlay'));
                    });
                    document.querySelectorAll('[data-close-modal]').forEach(button => button.addEventListener('click', () => closeDialog($('deviceModal'), $('deviceModalOverlay'))));
                    document.querySelectorAll('[data-close-type-dialog]').forEach(button => button.addEventListener('click', () => closeDialog($('typeDialog'), $('deviceModalOverlay'))));
                    $('drawerOverlay').addEventListener('click', () => closeDialog($('deviceDrawer'), $('drawerOverlay')));
                    $('closeDrawerBtn').addEventListener('click', () => closeDialog($('deviceDrawer'), $('drawerOverlay')));
                    $('chartMetric').addEventListener('change', () => { const device = devices.find(item => item.id === selectedDeviceId); if (device) renderChart(device, $('chartMetric').value); });
                    document.addEventListener('keydown', event => {
                        if (event.key === 'Escape') { if (!$('deviceDrawer').classList.contains('hidden')) closeDialog($('deviceDrawer'), $('drawerOverlay')); else if (!$('deviceModal').classList.contains('hidden')) closeDialog($('deviceModal'), $('deviceModalOverlay')); else if (!$('typeDialog').classList.contains('hidden')) closeDialog($('typeDialog'), $('deviceModalOverlay')); }
                        const dialog = document.querySelector('.dm-modal:not(.hidden), .dm-type-dialog:not(.hidden), .dm-drawer:not(.hidden)');
                        if (event.key === 'Tab' && dialog) { const focusable = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')].filter(node => node.offsetParent !== null); if (!focusable.length) return; const first = focusable[0], last = focusable[focusable.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }
                    });
                    addOptions($('statusFilter'), STATUSES, 'All statuses'); addOptions($('deviceStatus'), STATUSES, '', 'Active');
                    setDefaultUnit();
                    resetTypeReadingRows();
                    loadFromBackend().then(() => refreshAll());
                });
