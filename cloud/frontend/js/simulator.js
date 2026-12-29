// Browser sensor simulator backed by the registered AgriSmart devices API.
const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
const $ = (id) => document.getElementById(id);

// These are the validation bounds accepted by readings.py, used only when a
// registered metric does not provide its own displayMin/displayMax.
const API_VALUE_LIMITS = {
    moisture: [0, 100],
    nitrogen: [0, 500],
    phosphorus: [0, 500],
    potassium: [0, 500],
    ph: [0, 14],
    temperature: [-10, 60],
    illuminance: [0, 150000],
    motionCount: [0, 1]
};

const els = {
    field: $('field'), device: $('device'), metricControl: $('metricControl'), metric: $('metric'),
    typeName: $('typeName'), slider: $('slider'), number: $('number'), readingLabel: $('readingLabel'),
    send: $('sendBtn'), loop: $('loopBtn'), reset: $('resetBtn'), mode: $('mode'), interval: $('interval'),
    sentAt: $('sentAt'), lastValue: $('lastValue'), response: $('response'), event: $('event')
};

let fields = [];
let devices = [];
let deviceTypes = [];
let timer = null;
let loopRunning = false;
let loopGeneration = 0;
let requestPending = false;
let requestCompletion = null;
let requestCompletionResolve = null;
let simulatorReady = false;
let offlinePreview = false;

async function readResponse(response) {
    const text = await response.text();
    if (!text) return null;
    try { return JSON.parse(text); }
    catch (error) { return text; }
}

async function getJson(path) {
    const response = await fetch(API_BASE + path);
    const body = await readResponse(response);
    if (!response.ok) {
        const message = body && typeof body === 'object' && body.error ? body.error : response.statusText;
        throw new Error(`HTTP ${response.status}: ${message || 'Request failed'}`);
    }
    return body;
}

function showResponse(label, body) {
    els.response.textContent = `${label}\n${body === null ? '' : JSON.stringify(body, null, 2)}`;
}

function showEvent(message, isError = false) {
    els.event.textContent = message;
    els.event.classList.toggle('alert', isError);
}

function selectedDevice() {
    return devices.find((device) => device.id === els.device.value) || null;
}

function selectedType(device = selectedDevice()) {
    return deviceTypes.find((type) => type.id === device?.typeId) || null;
}

function selectedMetric(device = selectedDevice()) {
    const type = selectedType(device);
    const metrics = Array.isArray(type?.readings) ? type.readings : [];
    return metrics.find((metric) => metric.key === els.metric.value) || (metrics.length === 1 ? metrics[0] : null);
}

function metricRange(metric) {
    const displayMin = Number(metric?.displayMin);
    const displayMax = Number(metric?.displayMax);
    if (metric?.displayMin !== null && metric?.displayMin !== undefined &&
        metric?.displayMax !== null && metric?.displayMax !== undefined &&
        Number.isFinite(displayMin) && Number.isFinite(displayMax) && displayMin < displayMax) {
        return [displayMin, displayMax];
    }
    return API_VALUE_LIMITS[metric?.key] || null;
}

function metricPrecision(metric) {
    return Number.isInteger(metric?.precision) && metric.precision >= 0 && metric.precision <= 6
        ? metric.precision : 0;
}

function setValue(value, metric = selectedMetric()) {
    const range = metricRange(metric);
    const precision = metricPrecision(metric);
    const scale = 10 ** precision;
    let next = Number(value);
    if (!Number.isFinite(next)) next = range ? range[0] : 0;
    if (range) next = Math.min(range[1], Math.max(range[0], next));
    next = Math.round(next * scale) / scale;
    els.number.value = String(next);
    if (range) els.slider.value = String(next);
}

function addOption(select, label, value) {
    select.add(new Option(label, value));
}

function populateFields() {
    els.field.replaceChildren();
    const options = fields.map((field) => ({
        name: field.name,
        label: field.plants ? `${field.name} (${field.plants})` : field.name
    }));
    const knownNames = new Set(options.map((field) => field.name));
    devices.forEach((device) => {
        if (device.field && !knownNames.has(device.field)) {
            knownNames.add(device.field);
            options.push({ name: device.field, label: `${device.field} (not in field registry)` });
        }
    });
    if (!options.length) {
        addOption(els.field, 'No fields available', '');
        els.field.disabled = true;
        return;
    }
    options.forEach((field) => addOption(els.field, field.label, field.name));
    els.field.disabled = false;
}

function populateDevices(preferredId = '') {
    const currentField = els.field.value;
    const available = devices.filter((device) => !currentField || device.field === currentField);
    els.device.replaceChildren();
    if (!available.length) {
        addOption(els.device, currentField ? 'No registered devices for this field' : 'No registered devices', '');
        els.device.disabled = true;
        renderDeviceDetails();
        return;
    }
    available.forEach((device) => {
        const status = device.status || 'Unknown status';
        addOption(els.device, `${device.id} — ${device.name} (${status})`, device.id);
    });
    const preferred = available.find((device) => device.id === preferredId);
    els.device.value = (preferred || available[0]).id;
    els.device.disabled = false;
    renderDeviceDetails();
}

function populateMetrics(device) {
    const type = selectedType(device);
    const metrics = Array.isArray(type?.readings) ? type.readings : [];
    const priorKey = els.metric.value;
    els.metric.replaceChildren();
    metrics.forEach((metric) => addOption(els.metric, metric.label || metric.key, metric.key));
    els.metricControl.hidden = metrics.length <= 1;
    els.metric.disabled = !metrics.length;
    if (!metrics.length) return null;
    const selected = metrics.find((metric) => metric.key === priorKey) || metrics[0];
    els.metric.value = selected.key;
    return selected;
}

function renderDeviceDetails() {
    const device = selectedDevice();
    if (!device) {
        els.typeName.textContent = 'No registered device selected';
        els.metricControl.hidden = true;
        els.metric.replaceChildren();
        els.slider.disabled = true;
        els.number.disabled = true;
        updateActions();
        return;
    }

    const type = selectedType(device);
    const metric = populateMetrics(device);
    els.typeName.textContent = type
        ? `${type.name} · ${device.field} · ${device.status || 'Unknown status'}`
        : `Unavailable device type · ${device.field} · ${device.status || 'Unknown status'}`;

    if (!metric) {
        els.readingLabel.textContent = 'No supported metric configuration is available for this device.';
        els.slider.disabled = true;
        els.number.disabled = true;
        updateActions();
        return;
    }

    const range = metricRange(metric);
    const precision = metricPrecision(metric);
    const unit = (metric.unit || type?.defaultUnit || '').trim();
    els.readingLabel.textContent = range
        ? `${metric.label || metric.key}, range ${range[0]} to ${range[1]}${unit ? ` ${unit}` : ''}`
        : `${metric.label || metric.key}${unit ? ` (${unit})` : ''} · no display range configured`;
    els.number.step = String(1 / (10 ** precision));
    if (range) {
        els.slider.min = String(range[0]);
        els.slider.max = String(range[1]);
        els.slider.step = String(1 / (10 ** precision));
        els.number.min = String(range[0]);
        els.number.max = String(range[1]);
        els.slider.disabled = false;
    } else {
        els.number.removeAttribute('min');
        els.number.removeAttribute('max');
        els.slider.disabled = true;
    }
    els.number.disabled = false;

    const currentValue = Number(device.readings?.[metric.key]);
    setValue(Number.isFinite(currentValue) ? currentValue : (range ? range[0] : 0), metric);
    updateActions();
}

function deviceBlockReason(device = selectedDevice()) {
    if (!simulatorReady) return 'Registered simulator data is not available.';
    if (!device) return 'Select a registered device.';
    if (offlinePreview) return 'Offline scenario selected; no reading will be sent.';
    if (device.status !== 'Active') return `Device status is ${device.status || 'unknown'}; only Active devices can send readings.`;
    if (!fields.some((field) => field.name === device.field)) return 'The device field is not present in the registered fields list.';
    if (!selectedType(device)) return 'The registered device type is unavailable.';
    if (!selectedMetric(device)) return 'Select a supported metric.';
    return '';
}

function updateActions() {
    const blocked = Boolean(deviceBlockReason());
    els.send.disabled = blocked || requestPending;
    els.loop.disabled = blocked || (requestPending && !loopRunning);
    els.reset.disabled = !selectedDevice() || requestPending;
    if (blocked) {
        showEvent(deviceBlockReason(), true);
        if (offlinePreview) showResponse('No request sent', { reason: deviceBlockReason() });
    }
}

function selectDevice(deviceId, resetToCurrent = true) {
    const device = devices.find((item) => item.id === deviceId);
    if (!device) return;
    offlinePreview = false;
    const fieldExists = [...els.field.options].some((option) => option.value === device.field);
    if (!fieldExists && device.field) addOption(els.field, `${device.field} (not in field registry)`, device.field);
    els.field.value = device.field;
    populateDevices(device.id);
    renderDeviceDetails();
    if (!resetToCurrent) return;
    const metric = selectedMetric(device);
    const value = Number(device.readings?.[metric?.key]);
    if (Number.isFinite(value)) setValue(value, metric);
}

async function loadRegisteredData() {
    els.send.disabled = true;
    els.loop.disabled = true;
    els.reset.disabled = true;
    try {
        const [loadedFields, loadedDevices, loadedTypes] = await Promise.all([
            getJson('/api/fields'), getJson('/api/devices'), getJson('/api/device-types')
        ]);
        if (!Array.isArray(loadedFields) || !Array.isArray(loadedDevices) || !Array.isArray(loadedTypes)) {
            throw new Error('The fields, devices, or device types API returned an unexpected response.');
        }
        fields = loadedFields;
        devices = loadedDevices;
        deviceTypes = loadedTypes;
        simulatorReady = true;
        populateFields();
        const firstUsableDevice = devices.find((device) => fields.some((field) => field.name === device.field));
        if (firstUsableDevice) els.field.value = firstUsableDevice.field;
        populateDevices();
        showResponse('Registered data loaded', {
            fields: fields.length,
            devices: devices.length,
            deviceTypes: deviceTypes.length
        });
        if (!devices.length) showEvent('No registered devices are available.', true);
        else showEvent('Select an Active registered device and metric to send a reading.');
    } catch (error) {
        simulatorReady = false;
        populateFields();
        els.device.replaceChildren(new Option('Unable to load registered devices', ''));
        els.device.disabled = true;
        els.metricControl.hidden = true;
        els.slider.disabled = true;
        els.number.disabled = true;
        showResponse('Backend data loading failed', { error: error.message });
        showEvent(`Could not load simulator data: ${error.message}`, true);
        updateActions();
    }
}

async function sendReading(source = 'manual') {
    const device = selectedDevice();
    const metric = selectedMetric(device);
    const blocked = deviceBlockReason(device);
    if (blocked) {
        showResponse('No request sent', { reason: blocked });
        showEvent(blocked, true);
        return false;
    }
    if (requestPending) return false;

    const value = Number(els.number.value);
    if (els.number.value.trim() === '' || !Number.isFinite(value)) {
        showResponse('No request sent', { error: 'Enter a valid numeric reading.' });
        showEvent('Enter a valid numeric reading.', true);
        return false;
    }

    requestPending = true;
    requestCompletion = new Promise((resolve) => { requestCompletionResolve = resolve; });
    updateActions();
    els.sentAt.textContent = new Date().toISOString().slice(11, 19) + ' UTC';
    const unit = (metric.unit || selectedType(device)?.defaultUnit || '').trim();
    els.lastValue.textContent = `${value}${unit ? ` ${unit}` : ''} (${device.id})`;
    try {
        const response = await fetch(API_BASE + '/api/readings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                device_id: device.id,
                metric_key: metric.key,
                value,
                source
            })
        });
        const body = await readResponse(response);
        showResponse(`HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`, body);
        if (!response.ok) {
            const message = body && typeof body === 'object' && body.error ? body.error : 'The backend rejected the reading.';
            showEvent(`Reading was not saved: ${message}`, true);
            return false;
        }
        if (!body || body.success !== true) {
            showEvent('The API response did not confirm that the reading was saved.', true);
            return false;
        }
        const alertCount = Number(body.alertsCreated);
        if (Number.isFinite(alertCount) && alertCount > 0) {
            showEvent(`Reading saved. The backend confirmed ${alertCount} alert${alertCount === 1 ? '' : 's'} created; alert details are not included in this response.`);
        } else if (alertCount === 0) {
            showEvent('Reading saved. The backend reported no alerts created.');
        } else {
            showEvent('Reading saved. The API did not return an alert count, so alert status is unknown.');
        }
        if (!device.readings || typeof device.readings !== 'object' || Array.isArray(device.readings)) device.readings = {};
        device.readings[metric.key] = value;
        return true;
    } catch (error) {
        showResponse('Request failed', { error: error.message });
        showEvent(`Reading was not confirmed by the backend: ${error.message}`, true);
        return false;
    } finally {
        requestPending = false;
        requestCompletion = null;
        const complete = requestCompletionResolve;
        requestCompletionResolve = null;
        if (complete) complete();
        updateActions();
    }
}

function stopLoop() {
    loopRunning = false;
    loopGeneration += 1;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    els.loop.textContent = 'Start simulation';
}

function generatedValue(metric) {
    const range = metricRange(metric);
    if (!range) return Number(els.number.value);
    if (range[0] === 0 && range[1] === 1) return Math.round(Math.random());
    const precision = metricPrecision(metric);
    const scale = 10 ** precision;
    const current = Number(els.number.value);
    const step = Math.max(1 / scale, (range[1] - range[0]) * 0.03);
    return Math.min(range[1], Math.max(range[0], current + (Math.random() * 2 - 1) * step));
}

async function tick() {
    const metric = selectedMetric();
    if (els.mode.value === 'auto' && metric) setValue(generatedValue(metric), metric);
    await sendReading(els.mode.value === 'auto' ? 'simulation' : 'manual');
}

function scheduleNextTick(generation) {
    if (!loopRunning || generation !== loopGeneration) return;
    timer = setTimeout(() => {
        timer = null;
        void runLoopTick(generation);
    }, Number(els.interval.value) * 1000);
}

async function runLoopTick(generation) {
    if (!loopRunning || generation !== loopGeneration) return;
    if (requestPending && requestCompletion) await requestCompletion;
    if (!loopRunning || generation !== loopGeneration) return;
    await tick();
    scheduleNextTick(generation);
}

function startLoop() {
    if (deviceBlockReason()) {
        showEvent(deviceBlockReason(), true);
        return;
    }
    stopLoop();
    loopRunning = true;
    const generation = loopGeneration;
    els.loop.textContent = 'Stop simulation';
    void runLoopTick(generation);
}

function resetToNormal() {
    stopLoop();
    offlinePreview = false;
    const device = selectedDevice();
    const metric = selectedMetric(device);
    const current = Number(device?.readings?.[metric?.key]);
    if (!Number.isFinite(current)) {
        showResponse('No request sent', { error: 'This device has no stored reading to reset to.' });
        showEvent('No registered reading is available as the normal value.', true);
        return;
    }
    setValue(current, metric);
    showResponse('No request sent', { message: 'Value reset to the latest stored device reading.' });
    showEvent('Value reset to the latest stored reading. No API request was sent.');
    updateActions();
}

function runScenario(button) {
    stopLoop();
    const offlineScenario = button.dataset.offline === 'true';
    let device;
    if (offlineScenario) {
        device = devices.find((candidate) => candidate.status === 'Offline') || devices[0];
    } else {
        const typeId = button.dataset.type;
        const metricKey = button.dataset.metric;
        device = devices.find((candidate) => candidate.typeId === typeId && candidate.status === 'Active' &&
            deviceTypes.find((type) => type.id === candidate.typeId)?.readings?.some((metric) => metric.key === metricKey));
    }
    if (!device) {
        showResponse('No request sent', { error: offlineScenario ? 'No registered device is available.' : 'No Active registered device supports this scenario.' });
        showEvent(offlineScenario ? 'No registered device is available for the offline scenario.' : 'No Active registered device supports this scenario.', true);
        return;
    }
    selectDevice(device.id, false);
    const metricKey = button.dataset.metric;
    if (metricKey) els.metric.value = metricKey;
    renderDeviceDetails();
    offlinePreview = offlineScenario;
    if (offlineScenario) {
        showResponse('No request sent', { device_id: device.id, status: device.status, simulatedOffline: true });
        showEvent(`Offline scenario preview for ${device.id}; no reading was sent and no backend alert was claimed.`, true);
        updateActions();
        return;
    }
    setValue(Number(button.dataset.value), selectedMetric(device));
    void sendReading('simulation');
}

els.field.addEventListener('change', () => {
    offlinePreview = false;
    stopLoop();
    populateDevices();
});
els.device.addEventListener('change', () => {
    offlinePreview = false;
    stopLoop();
    renderDeviceDetails();
});
els.metric.addEventListener('change', () => {
    offlinePreview = false;
    stopLoop();
    renderDeviceDetails();
});
els.slider.addEventListener('input', (event) => setValue(event.target.value));
els.number.addEventListener('change', (event) => setValue(event.target.value));
els.send.addEventListener('click', () => { void sendReading('manual'); });
els.loop.addEventListener('click', () => loopRunning ? stopLoop() : startLoop());
els.interval.addEventListener('change', () => {
    if (!loopRunning || requestPending) return;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    scheduleNextTick(loopGeneration);
});
els.reset.addEventListener('click', resetToNormal);
document.querySelectorAll('.sim-scenarios button').forEach((button) => {
    button.addEventListener('click', () => runScenario(button));
});
window.addEventListener('pagehide', stopLoop);

void loadRegisteredData().then(loadThresholdConfiguration);

const THRESHOLD_KEYS = [
    'soilCritical', 'soilLow', 'soilHigh', 'nMin', 'nMax', 'pMin', 'pMax', 'kMin', 'kMax',
    'phMin', 'phMax', 'tempLow', 'tempHigh', 'motionCount', 'motionWindow',
    'lightNightLux', 'lightDayLux', 'nightStart', 'nightEnd', 'offlineTimeout'
];
let thresholdSettings = null;
let thresholdDirty = new Set();
let thresholdOriginalValues = {};
let renderedThresholdScope = 'defaults';
let renderedThresholdTarget = '';

function thresholdMessage(message, kind = '') {
    const node = $('thresholdMessage');
    node.textContent = message;
    node.classList.toggle('is-error', kind === 'error');
    node.classList.toggle('is-success', kind === 'success');
}

async function thresholdRequest(path, method = 'GET', body) {
    const response = await fetch(API_BASE + path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const payload = await readResponse(response);
    if (!response.ok) {
        const reason = payload && typeof payload === 'object' && payload.error ? payload.error : response.statusText;
        throw new Error(`HTTP ${response.status}: ${reason || 'Request failed'}`);
    }
    return payload;
}

function fieldThresholdTarget(fieldName) {
    const normalized = String(fieldName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const savedKeys = Object.keys(thresholdSettings?.fields || {});
    return savedKeys.find((key) => key === fieldName || key === normalized) || fieldName;
}

function populateThresholdTargets(kind) {
    const select = $('thresholdTarget');
    const previous = select.value;
    select.replaceChildren();
    const options = [];
    if (kind === 'field') {
        fields.forEach((field) => options.push({ value: fieldThresholdTarget(field.name), label: field.name }));
        Object.keys(thresholdSettings?.fields || {}).forEach((key) => {
            if (!options.some((option) => option.value === key)) options.push({ value: key, label: `${key} (saved override; field not registered)` });
        });
    } else if (kind === 'sensors') {
        devices.forEach((device) => options.push({ value: device.id, label: `${device.id} · ${device.name}` }));
        Object.keys(thresholdSettings?.sensors || {}).forEach((key) => {
            if (!options.some((option) => option.value === key)) options.push({ value: key, label: `${key} (saved override; device not registered)` });
        });
    }
    select.add(new Option(kind === 'field' ? 'Select a field' : 'Select a device', ''));
    options.forEach((option) => select.add(new Option(option.label, option.value)));
    select.disabled = options.length === 0;
    if (options.some((option) => option.value === previous)) select.value = previous;
    else if (options.length) select.value = options[0].value;
}

function thresholdBase(kind, target) {
    const base = { ...(thresholdSettings?.defaults || {}) };
    if (kind === 'sensors') {
        const device = devices.find((candidate) => candidate.id === target);
        if (device) Object.assign(base, thresholdSettings?.fields?.[fieldThresholdTarget(device.field)] || {});
    }
    return base;
}

function renderThresholdScope() {
    if (!thresholdSettings) return;
    const kind = $('thresholdScope').value;
    const target = $('thresholdTarget').value;
    const targetLabel = $('thresholdTargetLabel');
    targetLabel.hidden = kind === 'defaults';
    const base = kind === 'defaults' ? { ...thresholdSettings.defaults } : thresholdBase(kind, target);
    const collection = kind === 'field' ? thresholdSettings.fields : kind === 'sensors' ? thresholdSettings.sensors : null;
    const effective = { ...base, ...(collection?.[target] || {}) };
    $('thresholdForm').querySelectorAll('[name]').forEach((input) => {
        input.value = effective[input.name] ?? thresholdSettings.defaults[input.name] ?? '';
    });
    thresholdDirty = new Set();
    thresholdOriginalValues = Object.fromEntries(
        [...$('thresholdForm').querySelectorAll('[name]')].map((input) => [input.name, input.value])
    );
    renderedThresholdScope = kind;
    renderedThresholdTarget = target;
    const targetText = kind === 'defaults' ? 'Default' : $('thresholdTarget').selectedOptions[0]?.textContent || 'Select a target';
    $('thresholdScopeSummary').textContent = `Editing ${kind === 'defaults' ? 'Default' : kind === 'field' ? 'Field Override' : 'Sensor Override'}${kind === 'defaults' ? '' : ` · ${targetText}`}`;
    $('saveThresholdsBtn').disabled = kind !== 'defaults' && !target;
    clearThresholdErrors();
    thresholdMessage(kind !== 'defaults' && !target ? 'Select a target before saving.' : 'Unspecified override values inherit from the less specific scope.');
}

function confirmThresholdEditsDiscard() {
    if (!thresholdDirty.size) return true;
    return window.confirm('Discard unsaved threshold edits and switch scope or target?');
}

function restoreRenderedThresholdSelection() {
    $('thresholdScope').value = renderedThresholdScope;
    $('thresholdTarget').value = renderedThresholdTarget;
}

function clearThresholdErrors() {
    document.querySelectorAll('[data-threshold-error]').forEach((node) => { node.textContent = ''; });
}

function collectThresholdValues() {
    const values = {};
    $('thresholdForm').querySelectorAll('[name]').forEach((input) => {
        values[input.name] = input.type === 'time' ? input.value : Number(input.value);
    });
    return values;
}

function validateThresholdValues(values) {
    clearThresholdErrors();
    const errors = [];
    const setError = (key, message) => {
        const node = document.querySelector(`[data-threshold-error="${key}"]`);
        if (node) node.textContent = message;
        errors.push(message);
    };
    if (!(values.soilCritical >= 0 && values.soilCritical < values.soilLow && values.soilLow < values.soilHigh && values.soilHigh <= 100)) {
        setError('soil', 'Use 0 ≤ critical < low < high ≤ 100.');
    }
    [['nMin', 'nMax', 'Nitrogen'], ['pMin', 'pMax', 'Phosphorus'], ['kMin', 'kMax', 'Potassium'], ['phMin', 'phMax', 'pH']].forEach(([minKey, maxKey, label]) => {
        const max = label === 'pH' ? 14 : Infinity;
        if (!(values[minKey] >= 0 && values[minKey] < values[maxKey] && values[maxKey] <= max)) setError('nutrients', `${label}: minimum must be below maximum${label === 'pH' ? ', with values no greater than 14' : ''}.`);
    });
    if (!(values.tempLow < values.tempHigh)) setError('temperature', 'Temperature low must be less than temperature high.');
    if (!(Number.isInteger(values.motionCount) && values.motionCount > 0 && Number.isInteger(values.motionWindow) && values.motionWindow > 0)) setError('motion', 'Motion count and time window must be positive whole numbers.');
    if (!(values.lightNightLux >= 0 && values.lightNightLux < values.lightDayLux)) setError('light', 'Night lux must be non-negative and below day lux.');
    if (!values.nightStart || !values.nightEnd || values.nightStart === values.nightEnd) setError('light', 'Choose different valid night start and end times.');
    if (!(Number.isInteger(values.offlineTimeout) && values.offlineTimeout > 0)) setError('availability', 'Offline timeout must be a positive whole number of minutes.');
    return errors;
}

async function loadThresholdConfiguration() {
    $('saveThresholdsBtn').disabled = true;
    $('resetThresholdsBtn').disabled = true;
    try {
        thresholdSettings = await thresholdRequest('/api/thresholds');
        if (!thresholdSettings || typeof thresholdSettings.defaults !== 'object' ||
            !thresholdSettings.fields || typeof thresholdSettings.fields !== 'object' ||
            !thresholdSettings.sensors || typeof thresholdSettings.sensors !== 'object') {
            throw new Error('The thresholds API returned an unexpected configuration.');
        }
        populateThresholdTargets($('thresholdScope').value);
        renderThresholdScope();
        $('resetThresholdsBtn').disabled = false;
    } catch (error) {
        $('thresholdScope').disabled = true;
        $('thresholdTarget').disabled = true;
        thresholdMessage(`Could not load threshold configuration: ${error.message}`, 'error');
    }
}

$('thresholdScope').addEventListener('change', () => {
    if (!confirmThresholdEditsDiscard()) {
        restoreRenderedThresholdSelection();
        return;
    }
    populateThresholdTargets($('thresholdScope').value);
    renderThresholdScope();
});
$('thresholdTarget').addEventListener('change', () => {
    if (!confirmThresholdEditsDiscard()) {
        restoreRenderedThresholdSelection();
        return;
    }
    renderThresholdScope();
});
$('thresholdForm').addEventListener('input', (event) => {
    if (!event.target.name) return;
    if (event.target.value === thresholdOriginalValues[event.target.name]) {
        thresholdDirty.delete(event.target.name);
    } else {
        thresholdDirty.add(event.target.name);
    }
});
$('thresholdForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!thresholdSettings) return;
    const kind = $('thresholdScope').value;
    const target = $('thresholdTarget').value;
    if (kind !== 'defaults' && !target) {
        thresholdMessage(`Select a ${kind === 'field' ? 'field' : 'device'} before saving this override.`, 'error');
        $('thresholdTarget').focus();
        return;
    }
    if (!event.currentTarget.checkValidity()) {
        event.currentTarget.reportValidity();
        thresholdMessage('Complete each threshold field with a valid value before saving.', 'error');
        return;
    }
    const values = collectThresholdValues();
    const errors = validateThresholdValues(values);
    if (errors.length) {
        thresholdMessage(errors[0], 'error');
        return;
    }
    const saveValues = {};
    (kind === 'defaults' ? THRESHOLD_KEYS : [...thresholdDirty]).forEach((key) => { saveValues[key] = values[key]; });
    $('saveThresholdsBtn').disabled = true;
    try {
        thresholdSettings = await thresholdRequest('/api/thresholds', 'PUT', { kind, target, values: saveValues });
        renderThresholdScope();
        thresholdMessage(`${kind === 'defaults' ? 'Default thresholds' : `${kind === 'field' ? 'Field' : 'Sensor'} override`} saved successfully.`, 'success');
    } catch (error) {
        thresholdMessage(`Thresholds were not saved: ${error.message}`, 'error');
    } finally {
        $('saveThresholdsBtn').disabled = kind !== 'defaults' && !target;
    }
});
$('resetThresholdsBtn').addEventListener('click', async () => {
    if (!window.confirm('Reset default, field, and sensor threshold scopes to their demonstration defaults?')) return;
    $('resetThresholdsBtn').disabled = true;
    try {
        thresholdSettings = await thresholdRequest('/api/thresholds/reset', 'POST', {});
        populateThresholdTargets($('thresholdScope').value);
        renderThresholdScope();
        thresholdMessage('Threshold scopes reset successfully.', 'success');
    } catch (error) {
        thresholdMessage(`Threshold reset failed: ${error.message}`, 'error');
    } finally {
        $('resetThresholdsBtn').disabled = !thresholdSettings;
    }
});
