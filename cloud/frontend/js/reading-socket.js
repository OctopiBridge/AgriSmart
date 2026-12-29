const realFetch = window.fetch.bind(window);
window.fetch = (url, opts = {}) => {
    if (!(String(url).endsWith('/api/readings') && opts.method === 'POST')) return realFetch(url, opts);
    return new Promise((resolve, reject) => {
        const ws = new WebSocket('ws://127.0.0.1:8766');
        ws.onopen = () => ws.send(opts.body);
        ws.onerror = () => reject(new Error('Fog server not reachable'));
        ws.onmessage = event => {
            const reply = JSON.parse(event.data);
            resolve(new Response(JSON.stringify(reply.body), { status: reply.status }));
            ws.close();
        };
    });
};
