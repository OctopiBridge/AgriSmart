# AgriSmart — Smart Agriculture & Precision Farming Management System

A monolithic Flask-based web application for managing agricultural operations, farms, and precision farming data with an interactive 3D visualization dashboard.

## 🌾 Features

- **User Authentication** — Secure login/register system with session management
- **Farm Management** — Create, view, and manage multiple farms with location and size tracking
- **3D Farm Visualization** — Interactive Three.js-powered 3D farm view (`/home`)
- **Responsive Dashboard** — Modern dashboard with sidebar navigation and real-time stats
- **RESTful API** — JSON-based API endpoints for frontend integration
- **SQLite Database** — Lightweight, file-based database (zero-config)
- **Static Asset Serving** — Built-in serving for HTML, CSS, JS, and images

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|------------|
| Backend | Python 3.10+, Flask 3.x, Werkzeug 3.x |
| Database | SQLite 3 (file-based) |
| Frontend | Vanilla HTML5, CSS3, ES6+ JavaScript |
| 3D Graphics | Three.js (via CDN) |
| Icons | Font Awesome 6 (via CDN) |
| Fonts | Inter (Google Fonts, via CDN) |

---

## 📋 Prerequisites

### All Platforms
- **Python 3.10 or higher** (tested on 3.10–3.14)
- **pip** (Python package installer)
- **Git** (for cloning)

### Verify Installation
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

### 2. Create & Activate Virtual Environment
```bash
python3 -m venv venv
source venv/bin/activate
```

### 3. Install Dependencies
```bash
pip install --upgrade pip
pip install -r requirements.txt
```

### 4. Initialize Database & Run
```bash
# Option A: Using the run script (recommended)
chmod +x run.sh
./run.sh

# Option B: Manual steps
mkdir -p database uploads logs
python -c "from app import init_db; init_db()"
python app.py
```

### 5. Access the Application
Open your browser at: **http://localhost:5001**

- **Login Page**: http://localhost:5001/login
- **Dashboard**: http://localhost:5001/dashboard
- **3D Farm View**: http://localhost:5001/home

---

## 🪟 Quick Start (Windows)

### 1. Clone the Repository
```powershell
git clone <repository-url>
cd AgriSmart
```

### 2. Create & Activate Virtual Environment

**Command Prompt (cmd.exe):**
```cmd
python -m venv venv
venv\Scripts\activate.bat
```

**PowerShell:**
```powershell
python -m venv venv
venv\Scripts\Activate.ps1
```

> **PowerShell Execution Policy**: If activation fails, run:
> ```powershell
> Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
> ```

### 3. Install Dependencies
```cmd
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 4. Initialize Database & Run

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

### 5. Access the Application
Open your browser at: **http://localhost:5001**

---

## 🖥 Running in Background / Production

### Linux/macOS (systemd / nohup)
```bash
# Using nohup (simple)
nohup python app.py > logs/app.log 2>&1 &

# Using systemd (recommended for production)
# Create /etc/systemd/system/agrismart.service:
# [Unit]
# Description=AgriSmart Flask App
# After=network.target
#
# [Service]
# Type=simple
# User=youruser
# WorkingDirectory=/path/to/AgriSmart
# Environment=PATH=/path/to/AgriSmart/venv/bin
# ExecStart=/path/to/AgriSmart/venv/bin/python app.py
# Restart=on-failure
#
# [Install]
# WantedBy=multi-user.target

# Then: sudo systemctl enable --now agrismart
```

### Windows (NSSM / Task Scheduler)
1. **NSSM (Non-Sucking Service Manager)** — Install as Windows service:
   ```cmd
   nssm install AgriSmart
   # Path: C:\path\to\AgriSmart\venv\Scripts\python.exe
   # Arguments: app.py
   # Startup directory: C:\path\to\AgriSmart
   nssm start AgriSmart
   ```

2. **Task Scheduler** — Create a task that runs at startup:
   - Program: `C:\path\to\AgriSmart\venv\Scripts\python.exe`
   - Arguments: `app.py`
   - Start in: `C:\path\to\AgriSmart`

> **Production Note**: For production deployments, use a proper WSGI server (Gunicorn, uWSGI) behind a reverse proxy (Nginx, Apache) with HTTPS termination.

---

## 📁 Project Structure

```
AgriSmart/
├── app.py                 # Main Flask application (monolithic server)
├── requirements.txt       # Python dependencies
├── run.sh                 # Linux/macOS run script
├── RUN                    # Shortcut script (source venv && ./run.sh)
├── .env                   # Environment variables (local)
├── .gitignore             # Git ignore rules
├── LICENSE                # MIT License
├── README.md              # This file
├── database/              # SQLite database (auto-created)
│   └── app.db
├── uploads/               # File uploads (auto-created)
├── logs/                  # Application logs (auto-created)
├── images/                # Static images
├── frontend/              # Frontend assets
│   ├── login.html         # Login page
│   ├── dashboard.html     # Main dashboard
│   ├── home.html          # 3D Farm visualization
│   ├── css/
│   │   ├── common.css     # Shared styles
│   │   ├── login.css      # Login page styles
│   │   └── home.css       # 3D view styles
│   ├── js/
│   │   ├── common.js      # Shared utilities
│   │   ├── login.js       # Login logic
│   │   └── home.js        # Three.js 3D logic
│   └── common/
│       ├── header.html    # Header partial
│       ├── sidebar.html   # Sidebar navigation
│       └── footer.html    # Footer partial
└── venv/                  # Virtual environment (git-ignored)
```

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/` | Redirects to login page |
| `GET` | `/login` | Login page |
| `GET` | `/dashboard` | Main dashboard |
| `GET` | `/home` | 3D Farm visualization |
| `GET` | `/common/<path>` | Shared HTML partials |
| `GET` | `/css/<path>` | Stylesheets |
| `GET` | `/js/<path>` | JavaScript files |
| `GET` | `/images/<path>` | Image assets |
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

---

## ⚙️ Environment Variables (`.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `FLASK_APP` | `app.py` | Flask application entry point |
| `FLASK_ENV` | `development` | Flask environment (`development`/`production`) |
| `SECRET_KEY` | `your-secret-key-change-in-production` | Session/CSRF secret (change in prod!) |
| `DATABASE_URL` | `sqlite:///database/app.db` | SQLAlchemy-style database URL |

> **Security**: Never commit `.env` to version control. The `.gitignore` excludes it by default.

---

## 🐛 Troubleshooting

### Port 5001 Already in Use
```bash
# Linux/macOS: Find and kill process
lsof -ti:5001 | xargs kill -9

# Windows (PowerShell):
Get-Process -Id (Get-NetTCPConnection -LocalPort 5001).OwningProcess | Stop-Process -Force
```

### ModuleNotFoundError: No module named 'flask'
```bash
# Ensure virtual environment is activated, then:
pip install -r requirements.txt
```

### Database Errors
```bash
# Reinitialize database (destroys data!)
rm -rf database/app.db
mkdir -p database
python -c "from app import init_db; init_db()"
```

### Permission Denied (run.sh)
```bash
chmod +x run.sh
```

### PowerShell Script Execution Disabled
```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

### Static Files Not Loading
- Ensure you're running from the project root directory
- Check that `frontend/` folder exists with all subdirectories

---

## 🧪 Development

### Running with Auto-reload (Debug Mode)
The default `app.py` runs with `debug=True`, enabling auto-reload on code changes.

### Adding New API Endpoints
Edit `app.py` and follow the existing pattern:
```python
@app.route('/api/your-endpoint', methods=['GET', 'POST'])
def your_endpoint():
    # Your logic here
    return jsonify({'success': True, 'data': ...})
```

### Frontend Development
- Edit files in `frontend/` directly
- Changes to HTML/CSS/JS are served immediately (no build step)
- Browser cache may need clearing (Ctrl+Shift+R / Cmd+Shift+R)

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

## 📞 Support

For issues, questions, or contributions, please open a GitHub Issue or contact the maintainers.

---

**Happy Farming! 🌱**
