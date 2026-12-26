/* Analytics page: simulated data drawn as inline SVG */
(function () {
    const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
    const $ = (id) => document.getElementById(id);
    const GREEN = '#15803D', DARK = '#0F5238', RED = '#B91C1C', GREY = '#57534E', ORANGE = '#B45309', BLUE = '#0E7490';
    const PALETTE = [GREEN, RED, DARK, GREY, BLUE, ORANGE];
    let FIELDS = {};
    let empty = false;

    // Repeatable fake series that ends on the given value
    const series = (end, swing, n = 12) => Array.from({ length: n }, (_, i) => +(end + Math.sin((n - 1 - i) / 2) * swing).toFixed(1));
    const svg = (body) => `<svg viewBox="0 0 300 120" role="img">${body}</svg>`;

    function lines(list) {
        const all = list.flatMap((s) => s.data);
        const min = Math.min(...all), span = Math.max(...all) - min || 1;
        return svg(list.map((s) => `<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${s.data.map((v, i) => `${(i * 300) / (s.data.length - 1)},${110 - ((v - min) / span) * 100}`).join(' ')}"><title>${s.name}</title></polyline>`).join(''));
    }
    function bars(values, colors, labels) {
        const max = Math.max(...values), step = 300 / values.length;
        return svg(values.map((v, i) => `<rect x="${i * step + step * 0.25}" y="${100 - (v / max) * 95}" width="${step * 0.5}" height="${(v / max) * 95}" rx="2" fill="${colors[i % colors.length]}"/><text x="${i * step + step / 2}" y="115" font-size="9" text-anchor="middle">${labels[i]}</text>`).join(''));
    }
    function donut(parts) {
        const total = parts.reduce((sum, p) => sum + p[1], 0);
        let offset = 0;
        const rings = parts.map(([name, value, color]) => {
            const share = (value / total) * 100;
            const ring = `<circle cx="150" cy="60" r="44" fill="none" stroke="${color}" stroke-width="14" pathLength="100" stroke-dasharray="${share} ${100 - share}" stroke-dashoffset="${-offset}"><title>${name}: ${value}</title></circle>`;
            offset += share;
            return ring;
        }).join('');
        return svg(`${rings}<text x="150" y="66" font-size="18" text-anchor="middle">${total}</text>`) +
            `<small>${parts.map((p) => `<span style="color:${p[2]}">●</span> ${p[0]} (${p[1]})`).join(' · ')}</small>`;
    }
    const card = (title, sub, body) => `<article class="ui-card an-card"><h2>${title}</h2><p>${sub}</p>${empty ? '<p>No data for this period.</p>' : body}</article>`;
    const kpi = (label, value, note) => `<article class="ui-card an-card"><p>${label}</p><strong>${empty ? '–' : value}</strong><small>${empty ? 'No data' : note}</small></article>`;

    function render() {
        const week = $('range').value === '168';
        const picked = Object.entries(FIELDS).filter(([name]) => !$('field').value || name === $('field').value);
        const average = picked.length ? picked.reduce((sum, [, f]) => sum + f[0], 0) / picked.length : 0;
        const temp = [21.4, 22, 23.5, 26, 30, 32.5, 34.2, 33, 31.5, 29];
        const period = week ? 'last 7 days' : 'last 24 hours';
        const firstField = picked[0]?.[0] || '—';

        $('kpis').innerHTML =
            kpi('Average moisture', average.toFixed(1) + '%', 'Latest readings') +
            kpi('Peak temperature', '34.2 °C', firstField) +
            kpi('Estimated sunlight hours', week ? '51.8 hrs' : '7.4 hrs', 'Above 10,000 lx') +
            kpi('Total events', week ? 34 : 9, period);

        $('charts').innerHTML =
            card('Soil moisture per field', 'Volumetric %, ' + period,
                (picked.length ? lines(picked.map(([name, f]) => ({ name, color: f[1], data: series(f[0], week ? 7 : 2) }))) : '<p>No fields configured.</p>') +
                `<small>${picked.map(([n, f]) => `<span style="color:${f[1]}">●</span> ${n} (${f[0]}%)`).join(' · ')}</small>`) +
            card('Soil nutrients (NPK) and pH', 'N, P, K in mg/kg',
                lines([{ name: 'N', color: ORANGE, data: series(142, 4) }, { name: 'P', color: GREY, data: series(38, 3) }, { name: 'K', color: DARK, data: series(186, 5) }]) +
                '<small>N 142 · P 38 · K 186 · pH 6.4</small>') +
            card('Air temperature (°C)', 'Canopy temperature', lines([{ name: 'Temperature', color: ORANGE, data: temp }]) + '<small>Min 21.4 °C · Max 34.2 °C</small>') +
            card('Light intensity (lux)', 'Solar irradiance curve', lines([{ name: 'Lux', color: ORANGE, data: [6, 9, 45, 78, 98.5, 80, 40, 8] }]) + '<small>06:00 to 18:00 · Peak 98.5k lx</small>') +
            card('Motion detections per hour', 'Perimeter and animal triggers', bars([2, 3, 1, 4, 2, 5, 3], [DARK, DARK, DARK, ORANGE], ['12', '13', '14', '15', '16', '18', '19'])) +
            card('Latest moisture by field', 'Side-by-side comparison', picked.length ? bars(picked.map(([, f]) => f[0]), picked.map(([, f]) => f[1]), picked.map(([n, f]) => `${n}: ${f[0]}%`)) : '<p>No fields configured.</p>') +
            card('Events by category', 'Logged alerts', donut([['Moisture and offline', 2, DARK], ['Light and temp', 3, ORANGE], ['Nutrient and motion', 4, RED]])) +
            card('Device health', 'Registered simulated nodes', donut([['Online', 16, GREEN], ['Maintenance', 2, ORANGE], ['Offline', 1, RED], ['Inactive', 1, GREY]])) +
            card('Irrigation duration per day', 'Runtime in minutes', bars([30, 42, 22, 50, 35, 20, 42], [BLUE], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']));

        $('exportBtn').disabled = empty;
        $('emptyBtn').textContent = empty ? 'Show data' : 'Preview empty';
    }

    $('range').addEventListener('change', render);
    $('field').addEventListener('change', render);
    $('emptyBtn').addEventListener('click', () => { empty = !empty; render(); });
    $('exportBtn').addEventListener('click', () => {
        const rows = Object.entries(FIELDS).filter(([n]) => !$('field').value || n === $('field').value).map(([n, f]) => `${n},${f[0]}`);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([['field,latest_moisture_percent', ...rows].join('\n')], { type: 'text/csv' }));
        link.download = 'analytics.csv';
        link.click();
        URL.revokeObjectURL(link.href);
    });
    (async function init() {
        try {
            const res = await fetch(API_BASE + '/api/fields');
            if (res.ok) {
                const list = await res.json();
                const select = $('field');
                select.replaceChildren(new Option('All fields', ''));
                const sampleValues = [48, 26, 65, 40, 52, 35];
                FIELDS = {};
                list.forEach((f, idx) => {
                    FIELDS[f.name] = [sampleValues[idx % sampleValues.length], PALETTE[idx % PALETTE.length]];
                    select.add(new Option(f.name, f.name));
                });
            }
        } catch (e) { /* keep empty if offline */ }
        render();
    })();
})();