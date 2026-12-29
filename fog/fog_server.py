"""Fog layer: WebSocket server for devices (8765) + Flask /control (5000)."""
import asyncio
import json
import threading

import requests
import rules
import websockets
from flask import Flask, jsonify, request
from flask_cors import CORS

CLOUD_URL = 'http://127.0.0.1:5001/api/readings'  # your current app.py
LOW, HIGH = 30, 60  # Auto mode: pump ON below LOW, OFF above HIGH

app = Flask(__name__)
CORS(app)

clients = set()
last_values = {}                        # (sensor, field) -> value
modes = {f: 'MANUAL' for f in 'ABCDEFGHIJ'}
loop = None                             # the WebSocket event loop


async def send_pump(field, state):
    message = json.dumps({'field': field, 'pump': state})
    for ws in list(clients):
        try:
            await ws.send(message)
        except websockets.exceptions.ConnectionClosed:
            clients.discard(ws)
    print('Command sent:', message)


async def old_auto(field, moisture):
    if moisture < LOW:
        await send_pump(field, 'ON')
    elif moisture > HIGH:
        await send_pump(field, 'OFF')


CLOUD = CLOUD_URL.rsplit('/', 1)[0]


def load_setup():
    """Get registered devices and irrigation mode from the cloud."""
    fields = requests.get(CLOUD + '/fields', timeout=5).json()
    letters = {f['name']: l for l, f in zip('ABCDEFGHIJ', sorted(fields, key=lambda f: f['id']))}
    mode = requests.get(CLOUD + '/irrigation-mode', timeout=5).json()['mode']
    devices = [{'id': d['id'], 'field': letters.get(d['field'], ''), 'metrics': list(d['readings'])}
               for d in requests.get(CLOUD + '/devices', timeout=5).json() if d['status'] == 'Active']
    return mode, devices


async def sync_device(websocket):
    while True:
        try:
            mode, devices = await asyncio.to_thread(load_setup)
            modes.update({f: mode for f in modes})
            await websocket.send(json.dumps({'devices': devices}))
        except (requests.RequestException, ValueError, KeyError) as error:
            print('Setup failed:', error)
        await asyncio.sleep(20)


async def auto_control(field, moisture):
    if field not in modes or LOW <= moisture <= HIGH:
        return
    on = moisture < LOW
    await send_pump(field, 'ON' if on else 'OFF')
    # Tell the cloud, so the Operations page matches the device
    await asyncio.to_thread(lambda: requests.post(CLOUD + '/operations/pump', timeout=5, json={
        'field': field, 'action': 'start' if on else 'stop', 'mode': 'auto', 'by': 'Fog auto'}))


def forward_to_cloud(reading):
    try:
        response = requests.post(CLOUD_URL, json=reading, timeout=5)
        response.raise_for_status()
        return True
    except requests.RequestException as error:
        print('Cloud error:', error)
        return False


async def handle_device(websocket):
    print('Device connected')
    clients.add(websocket)
    sync = asyncio.create_task(sync_device(websocket))
    try:
        async for message in websocket:
            if message.startswith('{"tank"'):
                url = CLOUD_URL.rsplit('/', 1)[0] + '/operations/tank-level'
                try:
                    await asyncio.to_thread(requests.post, url, json=json.loads(message), timeout=5)
                except requests.RequestException as error:
                    print('Cloud error:', error)
                continue
            try:
                reading = json.loads(message)
                sensor, field = reading['sensor'], reading['field']
                value = float(reading['value'])
            except (ValueError, KeyError, TypeError):
                print('Ignored bad message:', message)
                continue

            # Filtering: send only changes (every motion detection counts)
            key = (sensor, field)
            if last_values.get(key) != value or (sensor == 'motion' and value):
                if await asyncio.to_thread(forward_to_cloud, reading):
                    last_values[key] = value

            await rules.react(reading, clients, send_pump, motion_response, from_edge=True)
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        sync.cancel()
        clients.discard(websocket)
        print('Device disconnected')


@app.route('/control', methods=['PUT'])
def control():
    data = request.get_json(silent=True) or {}
    field = data.get('field')
    command = str(data.get('command', '')).upper()
    if field not in modes or command not in ('ON', 'OFF', 'AUTO', 'MANUAL'):
        return jsonify({'error': 'field must be A-D; command ON, OFF or AUTO'}), 400
    if not clients:
        return jsonify({'error': 'No device connected'}), 503

    if command == 'AUTO':
        modes[field] = 'AUTO'
        moisture = last_values.get(('soil_moisture', field))
        task = auto_control(field, moisture) if moisture is not None else None
    else:
        if command == 'MANUAL':
            modes[field] = 'MANUAL'
            task = None
        else:
            task = send_pump(field, command)
    if task:
        # Flask runs in another thread, so hand the send to the WebSocket loop
        asyncio.run_coroutine_threadsafe(task, loop).result(timeout=5)
    return jsonify({'field': field, 'command': command, 'mode': modes[field]})


HOLD = 20  # seconds the floodlight and alarm stay on after motion
security = {'until': 0, 'running': False}


def cloud_post(path, body):
    requests.post(CLOUD_URL.rsplit('/', 1)[0] + path, json=body, timeout=5)


def set_security(on):
    cloud_post('/operations/light', {'light': on})
    cloud_post('/operations/alarm', {'status': 'Triggered' if on else 'Armed, idle'})


async def motion_response():
    url = CLOUD_URL.rsplit('/', 1)[0] + '/security-mode'
    try:
        mode = (await asyncio.to_thread(requests.get, url, timeout=5)).json()['mode']
        if mode != 'AUTO':
            return
        security['until'] = asyncio.get_running_loop().time() + HOLD
        if security['running']:
            return
        security['running'] = True
        try:
            print('Motion: floodlight and alarm ON')
            await asyncio.to_thread(set_security, True)
            while asyncio.get_running_loop().time() < security['until']:
                await asyncio.sleep(1)
            await asyncio.to_thread(set_security, False)
            print('Area quiet: floodlight and alarm OFF')
        finally:
            security['running'] = False
    except (requests.RequestException, ValueError, KeyError) as error:
        print('Security failed:', error)


async def handle_web(websocket):
    """Manual readings from the web page travel over WebSocket too."""
    async for message in websocket:
        try:
            data = json.loads(message)
            reply = await asyncio.to_thread(lambda: requests.post(CLOUD_URL, json=data, timeout=5))
            result = {'status': reply.status_code, 'body': reply.json()}
            if reply.status_code == 201:
                result['body']['fogActions'] = await rules.react(data, clients, send_pump, motion_response)
        except (ValueError, requests.RequestException) as error:
            result = {'status': 502, 'body': {'error': str(error)}}
        print('Web reading:', message, '->', result['status'])
        await websocket.send(json.dumps(result))


@app.route('/actuator', methods=['PUT'])
def actuator():
    data = request.get_json(silent=True) or {}
    message = json.dumps({'actuator': data.get('name'), 'on': bool(data.get('on'))})
    if not clients:
        return jsonify({'error': 'No device connected'}), 503

    async def send():
        for ws in list(clients):
            await ws.send(message)
    asyncio.run_coroutine_threadsafe(send(), loop).result(timeout=5)
    return jsonify({'success': True})


async def main():
    global loop
    loop = asyncio.get_running_loop()
    threading.Thread(
        target=lambda: app.run(host='127.0.0.1', port=5000), daemon=True
    ).start()
    await websockets.serve(handle_web, '127.0.0.1', 8766)
    async with websockets.serve(handle_device, '127.0.0.1', 8765):
        print('Fog WebSocket server on ws://127.0.0.1:8765')
        await asyncio.Future()


if __name__ == '__main__':
    asyncio.run(main())
