/* Operations page: actuators and operation history backed by SQLite API */
(function () {
    const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
    const CAPACITY = 5000, CUTOFF = 20;
    const $ = (id) => document.getElementById(id);

    let currentUser = 'Operator';
    try {
        const stored = JSON.parse(localStorage.getItem('user') || 'null');
        if (stored && stored.username) currentUser = stored.username;
    } catch (e) { /* ignore */ }

    let state = {
        tank: 72,
        light: false,
        alarmStatus: 'Armed, idle',
        fields: [],
        history: []
    };

    function el(tag, text, className) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    }
    const badge = (text, kind) => el('span', text, 'status-badge status-' + kind);

    async function api(path, method = 'GET', body) {
        const opts = { method, headers: { 'Content-Type': 'application/json' } };
        if (body !== undefined) opts.body = JSON.stringify(body);
        const res = await fetch(API_BASE + path, opts);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Request failed');
        return data;
    }

    async function toggle(field) {
        try {
            state = await api('/api/operations/pump', 'POST', {
                field: field.name,
                action: 'toggle',
                mode: 'manual',
                by: currentUser
            });
            render();
        } catch (err) {
            $('opsNotice').textContent = err.message;
        }
    }

    function render() {
        const low = state.tank < CUTOFF;

        $('fieldCards').replaceChildren(...state.fields.map((field) => {
            const running = Boolean(field.startedAt);
            const card = el('article', undefined, 'ui-card ops-field');
            const head = el('div', undefined, 'ops-head');
            head.append(el('strong', field.name), badge(running ? 'Running' : 'Stopped', running ? 'normal' : 'offline'));
            const button = el('button', running ? 'Stop (simulated)' : 'Start (simulated)', 'ops-btn' + (running ? ' is-stop' : ''));
            button.type = 'button';
            button.disabled = low && !running;
            button.addEventListener('click', () => toggle(field));
            card.append(head, button);
            return card;
        }));

        $('opsNotice').textContent = low ? 'Tank is below 20%. Pumps are stopped and cannot start until it is refilled.' : '';
        $('tankPercent').textContent = state.tank + '%';
        $('tankLitres').textContent = (CAPACITY * state.tank / 100).toLocaleString('en-US') + ' / 5,000 L';
        $('tankFill').style.width = state.tank + '%';
        $('tankBadge').textContent = low ? 'Low' : 'Normal';
        $('tankBadge').className = 'status-badge status-' + (low ? 'critical' : 'normal');
        $('tankSimBtn').textContent = low ? 'Refill to 72% (simulated)' : 'Simulate low tank (12%)';
        $('lightStatus').textContent = state.light ? 'On' : 'Off';
        $('lightBtn').textContent = state.light ? 'Turn off (simulated)' : 'Turn on (simulated)';
        $('alarmStatus').textContent = state.alarmStatus || 'Armed, idle';

        $('historyBody').replaceChildren(...state.history.map((r) => {
            const tr = el('tr');
            tr.title = r.notes || '';
            [r.field, r.type, r.start, r.end, r.duration, r.by].forEach((v) => tr.append(el('td', v)));
            const status = el('td');
            status.append(badge(r.status, r.status === 'Running' ? 'normal' : 'offline'));
            tr.append(status);
            return tr;
        }));
        if (!state.history.length) {
            const td = el('td', 'No operations yet. Start a pump or record an entry.');
            td.colSpan = 7;
            const tr = el('tr');
            tr.append(td);
            $('historyBody').append(tr);
        }
    }

    $('tankSimBtn').addEventListener('click', async () => {
        try {
            state = await api('/api/operations/tank', 'POST', {});
            render();
        } catch (err) {
            $('opsNotice').textContent = err.message;
        }
    });

    $('lightBtn').addEventListener('click', async () => {
        try {
            state = await api('/api/operations/light', 'POST', {});
            render();
        } catch (err) {
            $('opsNotice').textContent = err.message;
        }
    });

    $('alarmBtn').addEventListener('click', async () => {
        try {
            state = await api('/api/operations/alarm', 'POST', { status: 'Triggered' });
            render();
            $('alarmBtn').disabled = true;
            setTimeout(async () => {
                try {
                    state = await api('/api/operations/alarm', 'POST', { status: 'Armed, idle' });
                    render();
                } catch (e) { /* ignore */ }
                $('alarmBtn').disabled = false;
            }, 3000);
        } catch (err) {
            $('opsNotice').textContent = err.message;
        }
    });

    const form = $('recordForm');
    state.fields.forEach((f) => $('recordField').append(el('option', f.name)));
    form.elements.date.valueAsDate = new Date();
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = new FormData(form);
        try {
            state = await api('/api/operations/history', 'POST', {
                field: data.get('field'),
                type: data.get('type'),
                start: data.get('date'),
                by: currentUser,
                mode: 'manual',
                notes: data.get('notes')
            });
            form.elements.notes.value = '';
            render();
        } catch (err) {
            $('opsNotice').textContent = err.message;
        }
    });

    setInterval(async () => {
        try { state = await api('/api/operations'); render(); } catch (e) { /* retry */ }
    }, 5000);

    (async function init() {
        try {
            state = await api('/api/operations');
            const select = $('recordField');
            select.replaceChildren();
            state.fields.forEach((f) => select.append(el('option', f.name)));
        } catch (err) {
            $('opsNotice').textContent = 'Could not load operations from backend: ' + err.message;
        }
        render();
    })();
})();
