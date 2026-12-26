// Demo thresholds: change these to match your group's alert rules.
const SENSORS = {
    soil:     { name: 'Soil moisture', id: 'DEV-SM-001', unit: '%', min: 0, max: 100, normal: 48, low: 35, high: 60 },
    temp:     { name: 'Temperature', id: 'DEV-TP-002', unit: ' °C', min: 0, max: 60, normal: 28, low: 15, high: 38 },
    nitrogen: { name: 'Nitrogen', id: 'DEV-NT-003', unit: ' mg/kg', min: 0, max: 100, normal: 40, low: 20, high: 80 },
    motion:   { name: 'Motion (0 = none, 1 = detected)', id: 'DEV-MO-004', unit: '', min: 0, max: 1, normal: 0, low: 0, high: 0 },
    light:    { name: 'Light', id: 'DEV-LT-005', unit: ' lux', min: 0, max: 100000, normal: 40000, low: 10000, high: 90000 }
};

const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
const $ = (id) => document.getElementById(id);
let timer = null;
let offline = false;

for (const [key, s] of Object.entries(SENSORS)) {
    $('device').add(new Option(`${s.id} (${s.name.split(' (')[0]})`, key));
}

(async function loadFields() {
    const fieldSelect = $('field');
    try {
        const res = await fetch(API_BASE + '/api/fields');
        if (!res.ok) throw new Error('Failed to load fields');
        const list = await res.json();
        fieldSelect.replaceChildren();
        list.forEach((f) => {
            const label = f.plants ? `${f.name} (${f.plants})` : f.name;
            fieldSelect.add(new Option(label, f.name));
        });
    } catch (e) {
        fieldSelect.replaceChildren(new Option('No fields available', ''));
    }
})();

const current = () => SENSORS[$('device').value];

function setValue(value) {
    const s = current();
    const v = Math.min(s.max, Math.max(s.min, Math.round(Number(value) || 0)));
    $('slider').value = $('number').value = v;
}

function selectSensor() {
    const s = current();
    offline = false;
    for (const el of [$('slider'), $('number')]) {
        el.min = s.min;
        el.max = s.max;
    }
    $('typeName').textContent = s.name;
    $('readingLabel').textContent = `${s.name}, range ${s.min} to ${s.max}${s.unit}`;
    setValue(s.normal);
}

function sendReading() {
    const s = current();
    const value = Number($('number').value);
    // To use the real backend, replace this simulated result with a fetch() call.
    const result = offline
        ? { status: '503 Device offline', body: { ingested: false, simulated: true } }
        : { status: '200 OK', body: { ingested: true, simulated: true } };

    const alert = offline ? 'Device disconnected'
        : value < s.low ? `${s.name.split(' (')[0]} below threshold`
        : value > s.high ? `${s.name.split(' (')[0]} above threshold`
        : '';

    $('sentAt').textContent = new Date().toISOString().slice(11, 19) + ' UTC';
    $('lastValue').textContent = offline ? `No data (${s.id})` : `${value}${s.unit} (${s.id})`;
    $('response').textContent = `${result.status}\n${JSON.stringify(result.body)}`;
    $('event').textContent = alert || 'Normal. No threshold alerts triggered.';
    $('event').classList.toggle('alert', Boolean(alert));
}

function stopLoop() {
    clearInterval(timer);
    timer = null;
    $('loopBtn').textContent = 'Start simulation';
}

function tick() {
    if ($('mode').value === 'auto' && !offline) {
        const s = current();
        const step = Math.max(1, (s.max - s.min) * 0.03);
        setValue(s.max === 1 ? Math.round(Math.random()) : Number($('number').value) + (Math.random() * 2 - 1) * step);
    }
    sendReading();
}

function startLoop() {
    stopLoop();
    tick();
    timer = setInterval(tick, $('interval').value * 1000);
    $('loopBtn').textContent = 'Stop simulation';
}

$('device').addEventListener('change', selectSensor);
$('slider').addEventListener('input', (e) => setValue(e.target.value));
$('number').addEventListener('change', (e) => setValue(e.target.value));
$('sendBtn').addEventListener('click', sendReading);
$('loopBtn').addEventListener('click', () => (timer ? stopLoop() : startLoop()));
$('interval').addEventListener('change', () => timer && startLoop());
$('resetBtn').addEventListener('click', () => {
    stopLoop();
    selectSensor();
    sendReading();
});
document.querySelectorAll('.sim-scenarios button').forEach((btn) => {
    btn.addEventListener('click', () => {
        stopLoop();
        $('device').value = btn.dataset.type;
        selectSensor();
        offline = btn.dataset.offline === 'true';
        if (!offline) setValue(btn.dataset.value);
        sendReading();
    });
});

selectSensor();