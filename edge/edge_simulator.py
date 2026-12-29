"""Edge layer: simulates the registered devices and the pumps over WebSocket."""
import asyncio, json, random
import websockets

SENSOR = {'moisture': 'soil_moisture', 'temperature': 'air_temperature', 'illuminance': 'light',
          'motionCount': 'motion', 'nitrogen': 'soil_nitrogen', 'phosphorus': 'soil_phosphorus',
          'potassium': 'soil_potassium', 'ph': 'soil_ph'}
# metric: (start, biggest step, minimum, maximum)
RANGE = {'moisture': (45, 1, 5, 95), 'temperature': (29, .5, 20, 42), 'ph': (6.4, .1, 5.5, 7),
         'illuminance': (40000, 3000, 0, 100000), 'nitrogen': (35, 2, 15, 55),
         'phosphorus': (22, 1, 8, 38), 'potassium': (30, 2, 12, 48)}
devices, values, pumps = [], {}, {}
tank = {'level': 72, 'filling': False}


async def send_readings(ws):
    while True:
        for d in devices:
            for metric in d['metrics']:
                if metric not in SENSOR:
                    continue
                if metric == 'motionCount':
                    value = int(random.random() < .02)
                else:
                    start, step, low, high = RANGE[metric]
                    change = random.uniform(-step, step)
                    if metric == 'moisture':
                        change = 5 if pumps.get(d['field']) else -1
                    value = values.get((d['id'], metric), start) + change
                    value = values[d['id'], metric] = round(max(low, min(high, value)), 1)
                await ws.send(json.dumps({'origin': 'edge', 'device_id': d['id'], 'metric_key': metric,
                    'sensor': SENSOR[metric], 'field': d['field'], 'value': value, 'source': 'simulation'}))
        tank['level'] -= sum(pumps.values())
        if tank['level'] <= 25:
            tank['filling'] = True
        if tank['filling']:
            tank['level'] += 8
        if tank['level'] >= 90:
            tank['filling'] = False
        tank['level'] = max(0, min(100, tank['level']))
        await ws.send(json.dumps({'tank': tank['level']}))
        print('Tank:', tank['level'], '%', '(filling)' if tank['filling'] else '')
        print('Devices sending:', len(devices), '| pumps on:', [f for f in pumps if pumps[f]] or 'none')
        await asyncio.sleep(5)


async def receive(ws):
    async for message in ws:
        data = json.loads(message)
        if 'devices' in data:
            devices[:] = data['devices']
        elif data.get('actuator') == 'tank':
            tank['level'] = 12 if data['on'] else 72
        elif 'actuator' in data:
            print(data['actuator'].upper(), 'ON' if data['on'] else 'OFF')
        else:
            pumps[data['field']] = data['pump'] == 'ON'
            print('Command received:', message)


async def main():
    while True:
        try:
            async with websockets.connect('ws://127.0.0.1:8765') as ws:
                print('Connected to fog')
                await asyncio.gather(receive(ws), send_readings(ws))
        except (OSError, websockets.exceptions.WebSocketException) as error:
            print('Retrying:', error)
        await asyncio.sleep(5)


asyncio.run(main())
