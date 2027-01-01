const API = window.AGRISMART_CONFIG?.API_BASE_URL || 'http://localhost:5001';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const COLORS = ['#22a35a', '#dc4c4c', '#4fa3c7', '#d9822b', '#9a8f86', '#8b6fd1'];
let preview = false;
const query = () => `hours=${$('range').value}&field=${encodeURIComponent($('field').value)}`;
const svg = body => `<svg viewBox="0 0 300 120" style="width:100%">${body}</svg>`;
const note = text => `<small>${text}</small>`;
const key = items => note(items.map(([n, v], i) => `<span style="color:${COLORS[i % 6]}">●</span> ${esc(n)} ${v}`).join(' · '));
const card = (title, sub, body) => `<article class="ui-card an-card"><h2>${title}</h2><p>${sub}</p>${preview || !body ? '<p>No data for this period.</p>' : body}</article>`;
const kpi = (label, value, sub) => `<article class="ui-card an-card"><p>${label}</p><strong style="font-size:2rem">${preview ? '–' : value}</strong><br>${note(preview ? 'No data' : sub)}</article>`;

function lines(series) {
    const all = series.flat();
    if (!all.length) return '';
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const x0 = Math.min(...xs), dx = Math.max(...xs) - x0 || 1;
    const y0 = Math.min(...ys), dy = Math.max(...ys) - y0 || 1;
    const px = x => 38 + (x - x0) / dx * 258, py = y => 110 - (y - y0) / dy * 100;
    const text = (y, v) => `<text x="0" y="${y}" font-size="9" fill="currentColor">${Math.round(v * 10) / 10}</text>`;
    const dots = series.map((s, i) => s.map(([x, y]) => `<circle cx="${px(x)}" cy="${py(y)}" r="3" fill="${COLORS[i % 6]}"><title>${y}</title></circle>`).join('')).join('');
    return svg(text(13, y0 + dy) + text(63, y0 + dy / 2) + text(113, y0) + dots + series.map((s, i) => `<polyline fill="none" stroke="${COLORS[i % 6]}" stroke-width="2" points="${s.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')}"/>`).join(''));
}
function bars(data) {
    const entries = Object.entries(data), max = Math.max(1, ...entries.map(e => e[1])), w = 300 / entries.length;
    if (!entries.length) return '';
    return svg(entries.map(([n, v], i) => `<rect x="${i * w + w * .2}" y="${102 - v / max * 88}" width="${w * .6}" height="${v / max * 88}" rx="3" fill="${COLORS[i % 6]}"><title>${esc(n)}: ${v}</title></rect><text x="${i * w + w / 2}" y="${99 - v / max * 88}" font-size="8" text-anchor="middle" fill="currentColor">${v}</text>${entries.length <= 8 || i % 3 === 0 ? `<text x="${i * w + w / 2}" y="116" font-size="9" text-anchor="middle" fill="currentColor">${esc(n)}</text>` : ''}`).join(''));
}
function donut(data) {
    const entries = Object.entries(data), total = entries.reduce((s, e) => s + e[1], 0);
    if (!total) return '';
    let offset = 0;
    const rings = entries.map(([, v], i) => {
        const share = v / total * 100;
        const ring = `<circle cx="150" cy="60" r="44" fill="none" stroke="${COLORS[i % 6]}" stroke-width="14" pathLength="100" stroke-dasharray="${share} ${100 - share}" stroke-dashoffset="${-offset}"/>`;
        offset += share;
        return ring;
    }).join('');
    return svg(`${rings}<text x="150" y="66" font-size="18" text-anchor="middle" fill="currentColor">${total}</text>`) + key(entries.map(([n, v]) => [n, `(${v})`]));
}
const range = s => s.length ? note(`Latest ${s[s.length - 1][1]} · Min ${Math.min(...s.map(p => p[1]))} · Max ${Math.max(...s.map(p => p[1]))}`) : '';

async function load() {
    const d = await (await fetch(`${API}/api/analytics/detail?${query()}`)).json();
    if ($('field').options.length === 1) d.fields.forEach(n => $('field').add(new Option(n, n)));
    const total = Object.values(d.events).reduce((a, b) => a + b, 0), st = d.statuses;
    $('kpis').innerHTML =
        kpi('Average moisture', `${d.average ?? '–'}%`, 'Latest readings') +
        kpi('Peak temperature', `${d.peak?.value ?? '–'} °C`, esc(d.peak?.field ?? 'No readings')) +
        kpi('Estimated sunlight hours', `${d.sunHours} hrs`, 'Above 10,000 lux') +
        kpi('Total events', total, `${st.active || 0} open · ${st.acknowledged || 0} ack · ${st.resolved || 0} resolved`);
    const n = d.nutrients, last = s => s.length ? s[s.length - 1][1] : '–';
    const days = Object.fromEntries(Object.entries(d.irrigation).map(([k, v]) => [k.slice(5), v]));
    $('charts').innerHTML =
        card('Soil moisture per field', 'Volumetric %', lines(Object.values(d.moisture)) + (Object.keys(d.moisture).length ? key(Object.keys(d.moisture).map(f => [f, `(${d.latest[f]}%)`])) : '')) +
        card('Soil nutrients (NPK) and pH', 'N, P, K in mg/kg', lines([n.nitrogen, n.phosphorus, n.potassium]) + (n.nitrogen.length ? key([['N', last(n.nitrogen)], ['P', last(n.phosphorus)], ['K', last(n.potassium)]]) + note(` · pH ${last(n.ph)}`) : '')) +
        card('Air temperature (°C)', 'Average across selected fields', lines([d.temperature]) + range(d.temperature)) +
        card('Light intensity (lux)', 'Average across selected fields', lines([d.light]) + range(d.light)) +
        card('Motion detections per hour', 'Hour of day', bars(d.motion)) +
        card('Latest moisture by field', 'Side-by-side comparison', bars(d.latest)) +
        card('Events by category', 'Logged alerts', donut(d.events)) +
        card('Device health', 'Registered devices', donut(d.devices)) +
        card('Irrigation duration per day', 'Minutes, last 7 days', bars(days));
    $('emptyBtn').textContent = preview ? 'Show data' : 'Preview empty';
}

async function safeLoad() {
    const status = $('analyticsStatus');
    try {
        await load();
        status.textContent = '';
        status.classList.remove('is-error');
    } catch (error) {
        $('kpis').replaceChildren();
        $('charts').replaceChildren();
        status.textContent = `Analytics could not be loaded: ${error.message}`;
        status.classList.add('is-error');
    }
}

$('emptyBtn').hidden = false;
$('emptyBtn').onclick = () => { preview = !preview; safeLoad(); };
$('range').onchange = $('field').onchange = safeLoad;
$('exportBtn').onclick = () => { location.href = `${API}/api/analytics/report?${query()}`; };
safeLoad();
setInterval(safeLoad, 10000);
