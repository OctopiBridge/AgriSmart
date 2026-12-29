const API = window.AGRISMART_CONFIG?.API_BASE_URL || 'http://localhost:5001';
const $ = id => document.getElementById(id);

async function change(id, status) {
    await fetch(`${API}/api/alerts/${id}`, { method: 'PATCH',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
    load();
}
async function load() {
    const data = await (await fetch(`${API}/api/events?status=${$('status').value}`)).json();
    $('total').textContent = `${data.total} events (newest 50 shown)`;
    $('list').replaceChildren(...data.events.map(e => {
        const item = document.createElement('li');
        const text = document.createElement('span');
        text.textContent = `${e.severity.toUpperCase()}: ${e.message} (${e.created_at} UTC)`;
        item.append(text);
        for (const [label, status] of [['Acknowledge', 'acknowledged'], ['Resolve', 'resolved']]) {
            if (e.status === status || e.status === 'resolved') continue;
            const button = document.createElement('button');
            button.className = 'dash-btn';
            button.textContent = label;
            button.onclick = () => change(e.id, status);
            item.append(button);
        }
        return item;
    }));
}
$('status').onchange = load;
load();
setInterval(load, 10000);
