# AgriSmart — Smart Agriculture & Precision Farming Management System

A full-stack web application for managing agricultural operations, farms, and precision farming data with an interactive farm overview dashboard.

This project runs as **two separate servers**:

- **Backend API server** (Flask) on port **5001** — handles the database and API requests.
- **Frontend static server** on port **3000** — serves the HTML, CSS, JS, and images.

The frontend sends API requests to the backend over HTTP. The two servers can run on the same machine or on different machines.

## 🌾 Features

- **User Authentication** — Login and register with SQLite storage
- **Farm Management** — Database tables for farms and users
- **Farm Overview Dashboard** — Interactive card view (`home.html`)
- **Responsive Dashboard** — Dashboard with sidebar navigation (`dashboard.html`)
- **RESTful API** — JSON API with CORS enabled for the frontend origin
- **SQLite Database** — Lightweight, file-based database (zero-config)

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|------------|
| Backend | Python 3.10+, Flask 3.x, Flask-CORS, Werkzeug 3.x |
| Database | SQLite 3 (file-based) |
| Frontend | Vanilla HTML5, CSS3, ES6+ JavaScript |
| Icons | Google Material Symbols (via CDN) |
| Fonts | Google Fonts (via CDN) |

---

## 📋 Prerequisites

- **Python 3.10 or higher**
- **pip** (Python package installer)
- **Git** (for cloning)

```bash
python3 --version   # or: python --version on Windows
pip --version       # or: pip3 --version
```

---

## 🚀 Quick Start (Linux / macOS / WSL)

### 1. Clone the Repository
```bash
git clone <repository-url>
cd AgriSmart
```


### 2. Install Dependencies
```bash
pip install --upgrade pip
pip install -r requirements.txt
```

### 3. Start the Backend API Server (Terminal 1)
```bash
chmod +x run.sh run_frontend.sh
./run.sh
```

### 4. Start the Frontend Server (Terminal 2)
```bash
./run_frontend.sh
```



## 🪟 Quick Start (Windows)

### 1. Clone the Repository
```powershell
git clone <repository-url>
cd AgriSmart
```


### 2. Install Dependencies
```cmd
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 3. Start the Backend API Server (Terminal 1)

**Command Prompt:**
```cmd
mkdir database uploads logs
python -c "from app import init_db; init_db()"
python app.py
```

**PowerShell:**
```powershell
New-Item -ItemType Directory -Force -Path database, uploads, logs
python -c "from app import init_db; init_db()"
python app.py
```

### 4. Start the Frontend Server (Terminal 2)

**Command Prompt:**
```cmd
cd frontend
python -m http.server 3000
```

**PowerShell:**
```powershell
cd frontend
python -m http.server 3000
```


---

## 🖥 Running in Background / Production

### Backend (Linux/macOS)
```bash
# Simple
nohup python app.py > logs/app.log 2>&1 &

# systemd example: /etc/systemd/system/agrismart-backend.service
# [Unit]
# Description=AgriSmart Backend API
# After=network.target
#
# [Service]
# Type=simple
# User=youruser
# WorkingDirectory=/path/to/AgriSmart
# Environment=PATH=/path/to/AgriSmart/venv/bin
# Environment=CORS_ORIGINS=http://your-frontend-host:3000
# ExecStart=/path/to/AgriSmart/venv/bin/python app.py
# Restart=on-failure
#
# [Install]
# WantedBy=multi-user.target
#
# Then: sudo systemctl enable --now agrismart-backend
```

### Frontend (Linux/macOS)
Serve the `frontend/` folder with Nginx, Apache, or another static server.
Do not use `python -m http.server` for public production hosting.

### Windows
Use NSSM or Task Scheduler to run the backend:
- Program: `C:\path\to\AgriSmart\venv\Scripts\python.exe`
- Arguments: `app.py`
- Start in: `C:\path\to\AgriSmart`

For the frontend, use IIS, Nginx, or another static server that points to the `frontend` folder.

> **Production Note**: For production, run Flask with a WSGI server (Gunicorn, uWSGI) behind a reverse proxy (Nginx, Apache) with HTTPS.

---

## 📁 Project Structure

```
AgriSmart/
├── app.py                     # Backend Flask API server (API only)
├── requirements.txt           # Python dependencies
├── run.sh                     # Start backend API server (Linux/macOS)
├── run_frontend.sh            # Start frontend static server (Linux/macOS)
├── RUN                        # Shortcut script (source venv && ./run.sh)
├── .env                       # Environment variables (local, git-ignored)
├── .gitignore                 # Git ignore rules
├── LICENSE                    # MIT License
├── README.md                  # This file
├── database/                  # SQLite database (auto-created)
│   └── app.db
├── uploads/                   # File uploads (auto-created)
├── logs/                      # Application logs (auto-created)
├── frontend/                  # Frontend server root (static files)
│   ├── login.html             # Login page
│   ├── dashboard.html         # Main dashboard
│   ├── home.html              # 3D Farm visualization
│   ├── css/
│   │   ├── common.css         # Shared styles
│   │   ├── login.css          # Login page styles
│   │   └── home.css           # 3D view styles
│   ├── js/
│   │   ├── config.js          # Backend API URL setting
│   │   ├── common.js          # Shared utilities
│   │   ├── login.js           # Login logic (calls backend API)
│   │   └── home.js            # 3D view logic
│   ├── images/                # Static images (served by frontend)
│   └── common/
│       ├── header.html        # Header partial
│       ├── sidebar.html       # Sidebar navigation
│       └── footer.html        # Footer partial
└── venv/                      # Virtual environment (git-ignored)
```

---

## 🔌 API Endpoints (Backend)

The backend serves only JSON API routes. It does not serve frontend pages.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check |
| `POST` | `/api/login` | User authentication |
| `POST` | `/api/register` | User registration |

### Example API Usage

**Login:**
```bash
curl -X POST http://localhost:5001/api/login \
  -H "Content-Type: application/json" \
  -d '{"username": "demo", "password": "demo123"}'
```

**Register:**
```bash
curl -X POST http://localhost:5001/api/register \
  -H "Content-Type: application/json" \
  -d '{"username": "newuser", "password": "securepass", "email": "user@example.com"}'
```



## 🧪 Development

### Backend Auto-reload
`app.py` runs with `debug=True`, so the backend reloads when Python code changes.

### Adding New API Endpoints
Edit `app.py` and follow the existing pattern:
```python
@app.route('/api/your-endpoint', methods=['GET', 'POST'])
def your_endpoint():
    return jsonify({'success': True, 'data': ...})
```

### Frontend Development
- Edit files in `frontend/` directly.
- Refresh the browser to see changes (no build step).
- Clear the browser cache if needed (Ctrl+Shift+R / Cmd+Shift+R).

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

**Happy Farming! 🌱**
