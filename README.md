# AgriSmart — Smart Agriculture & Precision Farming Management System

A web application for managing fields, devices, events, operations and analytics, built as an Edge–Fog–Cloud IoT system for EEI5376 Embedded Systems and IoT. Sensors and actuators are **simulated**.

## Architecture

| Layer | Program | Job | Ports |
|---|---|---|---|
| Edge | `edge/edge_simulator.py` | Simulates sensors, pumps, water tank, floodlight and alarm | client only |
| Fog | `fog/fog_server.py` | Filters readings, applies rules, sends commands | 8765 (devices, WebSocket), 8766 (web page, WebSocket), 5000 (REST) |
| Cloud | `cloud/app.py` | Web pages, REST API, SQLite database, alerts, analytics | 5001 |

```
Edge  <── WebSocket ──>  Fog  <── REST ──>  Cloud  <── HTTP ──>  Browser
                          ^                                        |
                          └────── WebSocket (manual readings) ─────┘
```

## Requirements

Python 3.10 or higher, pip and Git.

## Setup (once)

```bash
git clone https://github.com/OctopiBridge/AgriSmart.git
cd AgriSmart
git switch feature/Edge-Fog-Cloud
```

Linux or macOS:

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

Windows (Command Prompt):

```bat
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

## Run

Open three terminals in the project folder, activate the virtual environment in each, and start one program in each:

```bash
python cloud/app.py
python fog/fog_server.py
python edge/edge_simulator.py
```

Open http://localhost:5001/login.html, choose **Create Account**, then log in. Press `Ctrl+C` to stop a program.

On the first run, the database is created and filled with sample fields, devices, motion sensors and 7 days of simulated history.

## Pages

| Page | What you can do |
|---|---|
| Dashboard | See fields, devices, alerts, moisture, tank and recent readings |
| Field Management | Add, edit and delete fields |
| Device Management | Manage devices and device types, view history |
| Event Processing | View, acknowledge and resolve alerts |
| Analytics | Charts by field and time range, CSV export |
| Operations | Irrigation, water tank, floodlight, alarm, maintenance log |
| Sensor Simulator | Send readings, run demo scenarios, set thresholds |
| User Guide | Instructions for each module |

## Modes

| Setting | Where | Options |
|---|---|---|
| Input source | Sensor Simulator | **Manual** (default): only readings sent from the page are saved. **Edge simulator**: readings from the edge are saved |
| Irrigation | Operations | **Manual** (default): you start and stop pumps. **Auto**: pump starts at or below the Low moisture threshold and stops 30 points higher (never above High) |
| Security | Operations | **Manual** (default): you control floodlight and alarm. **Auto**: motion switches both on until 20 seconds pass without motion |

The water tank drains while pumps run and refills automatically at 25%. Pumps stop below 20%.

A new alert is raised only when the same problem has no unresolved alert.

## Demo checklist

1. Start all three programs and log in.
2. Set Input source to **Edge simulator** and show readings changing.
3. Start a pump and show `Command received` in the edge terminal.
4. Click **Temperature 43 °C** and show the fan response and the alert.
5. Set Security to **Auto**, click **Night motion**, and show the floodlight and alarm.
6. Click **Simulate low tank** and show it refilling.
7. Open Analytics and export the CSV.

## Project structure

```
AgriSmart/
├── edge/edge_simulator.py
├── fog/fog_server.py, rules.py
├── cloud/
│   ├── app.py                 login, pages, startup
│   ├── db.py                  database schema and sample data
│   ├── readings.py            readings and alert rules
│   ├── devices.py, fields.py
│   ├── operations.py          pumps, tank, light, alarm
│   ├── thresholds_alerts.py
│   ├── insights.py            events and analytics
│   ├── sensor_mode.py         input, irrigation and security modes
│   ├── seed_history.py        simulated history
│   ├── frontend/              HTML, CSS, JavaScript, images
│   └── tests/
├── requirements.txt
└── LICENSE
```

## Troubleshooting

- **Cannot connect:** check that all three programs are running.
- **`ModuleNotFoundError`:** activate the virtual environment and install the requirements again.
- **Edge readings not appearing:** set Input source to **Edge simulator**.
- **Reset all data:** stop the programs, move `cloud/database/app.db` somewhere safe, and start again.

## License

This project is licensed under the MIT License — see [LICENSE](https://github.com/OctopiBridge/AgriSmart/blob/main/LICENSE).
