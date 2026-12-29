"""Fog rules: react to readings using the thresholds saved in the cloud."""
import asyncio, json, time
from datetime import datetime
import requests

API = 'http://127.0.0.1:5001/api'
cache = {'time': 0}
state = {}  # (actuator, field) -> on


def load():
    if time.time() - cache['time'] > 3:
        get = lambda path: requests.get(API + path, timeout=5).json()
        fields = sorted(get('/fields'), key=lambda f: f['id'])
        cache.update(time=time.time(), thresholds=get('/thresholds'),
                     devices={d['id']: d for d in get('/devices')},
                     letters={f['name']: l for l, f in zip('ABCDEFGHIJ', fields)},
                     irrigation=get('/irrigation-mode')['mode'], source=get('/sensor-mode')['mode'])
    return cache


async def react(reading, clients, send_pump, motion, from_edge=False):
    try:
        c = await asyncio.to_thread(load)
        device = c['devices'].get(reading.get('device_id'))
        if not device or (from_edge and c['source'] != 'auto'):
            return []
        metric, value, field = reading['metric_key'], float(reading['value']), device['field']
        t = dict(c['thresholds']['defaults'])
        t.update(c['thresholds']['fields'].get(field) or
                 c['thresholds']['fields'].get(field.lower().replace(' ', '-')) or {})
        t.update(c['thresholds']['sensors'].get(device['id'], {}))

        async def switch(name, on):
            if state.get((name, field)) != on:
                state[name, field] = on
                for ws in list(clients):
                    await ws.send(json.dumps({'actuator': f'{name} ({field})', 'on': on}))
            return [f'{name} {"ON" if on else "OFF"} for {field}']

        if metric == 'motionCount' and value >= 1:
            asyncio.create_task(motion())
            return ['motion passed to the security rule']
        if metric == 'temperature':
            return await switch('fan', value > t['tempHigh'])
        if metric == 'illuminance':
            now = datetime.now().strftime('%H:%M')
            start, end = t['nightStart'], t['nightEnd']
            night = start <= now < end if start < end else now >= start or now < end
            return await switch('grow light', value < t['lightNightLux' if night else 'lightDayLux'])
        limits = {'nitrogen': 'nMin', 'phosphorus': 'pMin', 'potassium': 'kMin'}
        if metric in limits:
            return await switch(f'{metric} doser', value < t[limits[metric]])
        if metric == 'ph':
            return await switch('pH warning lamp', not t['phMin'] <= value <= t['phMax'])
        if metric == 'moisture':
            letter = c['letters'].get(field)
            if c['irrigation'] != 'AUTO' or not letter:
                return ['no pump action: irrigation is Manual']
            if t['soilLow'] < value < min(t['soilLow'] + 30, t['soilHigh']):
                return ['pump unchanged']
            on = value <= t['soilLow']
            if state.get(('pump', field)) != on:
                state['pump', field] = on
                await send_pump(letter, 'ON' if on else 'OFF')
                await asyncio.to_thread(lambda: requests.post(API + '/operations/pump', timeout=5, json={
                    'field': letter, 'action': 'start' if on else 'stop', 'mode': 'auto', 'by': 'Fog auto'}))
            return [f'pump {"ON" if on else "OFF"} for {field}']
        return []
    except (requests.RequestException, ValueError, KeyError, TypeError) as error:
        print('Rule failed:', repr(error))
        return []
