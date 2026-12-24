/* Operations page: simulated actuators, saved in localStorage */
(function () {
    const KEY = 'agrismart.operations', CAPACITY = 5000, CUTOFF = 20;
    const $ = (id) => document.getElementById(id);
    const now = () => new Date().toTimeString().slice(0, 8);
    const USER = 'Dr. Maya Lin';

    let state = {
        tank: 72, light: false,
        fields: ['A (Tomato)', 'B (Chilli)', 'C (Rice)', 'D (Mixed vegetables)']
            .map((n) => ({ name: 'Field ' + n, startedAt: null })),
        history: []
    };
    try { state = JSON.parse(localStorage.getItem(KEY)) || state; } catch (e) { /* use defaults */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } };

    function el(tag, text, className) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    }
    const badge = (text, kind) => el('span', text, 'status-badge status-' + kind);

    function stop(field) {
        const row = state.history.find((r) => r.field === field.name && r.status === 'Running');
        if (row) {
            row.end = now();
            row.duration = Math.max(1, Math.round((Date.now() - field.startedAt) / 60000)) + ' min';
            row.status = 'Completed';
        }
        field.startedAt = null;
    }

    function toggle(field) {
        if (field.startedAt) stop(field);
        else if (state.tank >= CUTOFF) {
            field.startedAt = Date.now();
            state.history.unshift({ field: field.name, type: 'Drip irrigation', start: now(), end: '–', duration: 'Active', by: USER, status: 'Running' });
        }
        render();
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
        save();
    }

    $('tankSimBtn').addEventListener('click', () => {
        state.tank = state.tank < CUTOFF ? 72 : 12;
        if (state.tank < CUTOFF) state.fields.filter((f) => f.startedAt).forEach(stop);
        render();
    });
    $('lightBtn').addEventListener('click', () => { state.light = !state.light; render(); });
    $('alarmBtn').addEventListener('click', () => {
        $('alarmStatus').textContent = 'Triggered';
        $('alarmBtn').disabled = true;
        setTimeout(() => { $('alarmStatus').textContent = 'Armed, idle'; $('alarmBtn').disabled = false; }, 3000);
    });

    const form = $('recordForm');
    state.fields.forEach((f) => $('recordField').append(el('option', f.name)));
    form.elements.date.valueAsDate = new Date();
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const data = new FormData(form);
        state.history.unshift({ field: data.get('field'), type: data.get('type'), start: data.get('date'), end: '–', duration: '–', by: USER, status: 'Completed', notes: data.get('notes') });
        form.elements.notes.value = '';
        render();
    });

    render();
})();