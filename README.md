# AgriSmart — Smart Agriculture & Precision Farming Management System

A full-stack web application for managing agricultural operations, farms, and precision farming data with an interactive dashboard.

This project runs as **two separate servers**:

- **Backend API server** (Flask) on port **5001** — handles the database and API requests.
- **Frontend static server** on port **3000** — serves the HTML, CSS, JS, and images.

The frontend sends API requests to the backend over HTTP. The two servers can run on the same machine or on different machines.

## 🌾 Features

- **User Authentication** — Login and register with SQLite storage
- **Farm Management** — Database tables for farms and users
- **Dashboard** — Main dashboard with sidebar navigation and farm overview sections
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

## 🚀 How to Run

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

Create the required folders and start the backend:

```bash
mkdir -p database uploads logs
python3 -c "from app import init_db; init_db()"
python3 app.py
```

The API starts at `http://localhost:5001/api`.

### 4. Start the Frontend Server (Terminal 2)

From the project root folder, run:

```bash
python3 frontend_server.py
```

The frontend starts at `http://localhost:3000/login.html`.

### 5. Open the App

Open this URL in your browser:

```
http://localhost:3000/login.html
```

Register a new user, then log in. After login, the app goes directly to the dashboard.

---

## 🖥 Running in Background / Production

### Backend (Linux/macOS)
```bash
nohup python3 app.py > logs/app.log 2>&1 &
```

For production, run Flask with a WSGI server (Gunicorn, uWSGI) behind a reverse proxy (Nginx, Apache) with HTTPS.

### Frontend (Linux/macOS)
Serve the `frontend/` folder with Nginx, Apache, or another static server.
Do not use the simple Python server for public production hosting.

---

## 📁 Project Structure

```
AgriSmart/
├── app.py                     # Backend Flask API server (API only)
├── frontend_server.py         # Frontend static server (port 3000)
├── requirements.txt           # Python dependencies
├── .gitignore                 # Git ignore rules
├── LICENSE                    # MIT License
├── README.md                  # This file
├── database/                  # SQLite database (auto-created)
│   └── app.db
├── uploads/                   # File uploads (auto-created)
├── logs/                      # Application logs (auto-created)
└── frontend/                  # Frontend server root (static files)
    ├── login.html             # Login and register page
    ├── dashboard.html         # Main dashboard
    ├── css/
    │   ├── common.css         # Shared styles
    │   ├── login.css          # Login page styles
    │   └── dashboard.css      # Dashboard page styles
    ├── js/
    │   ├── config.js          # Backend API URL setting
    │   ├── common.js          # Shared utilities and layout loader
    │   ├── login.js           # Login logic (calls backend API)
    │   └── dashboard.js       # Dashboard logic
    ├── images/                # Static images (served by frontend)
    └── common/
        ├── header.html        # Header partial
        ├── sidebar.html       # Sidebar navigation
        └── footer.html        # Footer partial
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

---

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
