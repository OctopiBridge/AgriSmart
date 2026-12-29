(function () {
    const API = window.AGRISMART_CONFIG?.API_BASE_URL || 'http://localhost:5001';
    const $ = id => document.getElementById(id);
    const manualOnly = () => [$('sendBtn'), $('slider'), $('number'), $('loopBtn'),
        $('resetBtn'), $('interval'), document.querySelector('.sim-scenarios')];

    function apply(mode) {
        $('mode').value = mode;
        const auto = mode === 'auto';
        if (auto && $('loopBtn').textContent.startsWith('Stop')) $('loopBtn').click();
        manualOnly().forEach(el => { el.inert = auto; el.style.opacity = auto ? 0.4 : 1; });
    }

    async function showEdge() {
        if ($('mode').value !== 'auto') return;
        const rows = await (await fetch(API + '/api/readings')).json();
        const edge = rows.filter(r => r.source === 'simulation').slice(0, 8);
        $('response').textContent = 'Latest readings from the edge simulator\n' +
            (edge.map(r => `${r.field_name}  ${r.sensor_type}: ${r.value}`).join('\n') || 'Waiting...');
        $('event').textContent = 'Automatic mode: input comes from the edge simulator.';
    }

    $('mode').addEventListener('change', async () => {
        const mode = $('mode').value;
        await fetch(API + '/api/sensor-mode', { method: 'PUT',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) });
        apply(mode);
        showEdge();
    });
    fetch(API + '/api/sensor-mode').then(r => r.json()).then(d => apply(d.mode));
    setInterval(showEdge, 5000);
})();
