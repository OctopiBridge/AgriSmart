"""Sensor simulator: a client that sends readings to the backend."""
import json
import random
import time
import urllib.request

URL = 'http://127.0.0.1:5001/api/readings'

# sensor: (start, biggest step, minimum, maximum)
SENSORS = {'soil_moisture': (50, 4, 5, 95), 'soil_nitrogen': (140, 3, 100, 180),
           'soil_phosphorus': (38, 1, 25, 55), 'soil_potassium': (185, 3, 140, 230),
           'soil_ph': (6.4, 0.1, 5.5, 7.5), 'air_temperature': (29, 0.8, 20, 42),
           'light': (40000, 4000, 0, 100000)}
values = {(s, f): SENSORS[s][0] for s in SENSORS for f in 'ABCD'}


def send(sensor, field, value):
    reading = {'sensor': sensor, 'field': field, 'value': value, 'source': 'simulation'}
    req = urllib.request.Request(URL, json.dumps(reading).encode(),
                                 {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=5):
        pass


while True:
    try:
        for (sensor, field), old in values.items():
            _, step, low, high = SENSORS[sensor]
            new = round(max(low, min(high, old + random.uniform(-step, step))), 1)
            values[sensor, field] = new
            send(sensor, field, new)
        for field in 'ABCD':
            send('motion', field, int(random.random() < 0.1))
        print('Sent readings for fields A-D')
    except OSError as error:
        print('Failed to send:', error)
    time.sleep(5)