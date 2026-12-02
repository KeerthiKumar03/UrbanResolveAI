# UrbanResolve AI

**Full Project Title:** UrbanResolve AI: An Intelligent Smart City Platform for Automated Civic Issue Detection and Resolution

---

## Project Purpose

UrbanResolve AI is an intelligent civic issue detection and resolution platform designed to streamline the reporting, validation, automated classification, and tracking of urban infrastructure and public grievances (such as road damage, garbage overflow, street lighting faults, and water leakage). 

The platform leverages modern web technologies and decoupled microservices to empower citizens, field workers, and municipal authorities with automated detection, evidence verification, and transparent resolution tracking.

---

## Technology Stack

- **Frontend (`client/`):** React.js, Vite, Tailwind CSS
- **Backend (`server/`):** Node.js, Express.js
- **Database:** MongoDB with Mongoose (configuration placeholder in place)
- **AI Service (`ai-service/`):** Python, FastAPI (YOLOv8 to be integrated in future phases)
- **Documentation (`docs/`):** Project rules and architectural guidelines

---

## Folder Structure

```text
UrbanResolve-AI/
├── client/                     # Frontend Application (React + Vite + Tailwind CSS)
│   ├── public/                 # Static public assets
│   ├── src/
│   │   ├── components/         # Reusable UI components
│   │   ├── pages/              # View pages
│   │   ├── services/           # API integration clients
│   │   ├── context/            # React context providers
│   │   ├── App.jsx             # Main homepage component
│   │   ├── index.css           # Tailwind base styles
│   │   └── main.jsx            # React application entry point
│   ├── index.html              # HTML entry template
│   ├── vite.config.js          # Vite bundler configuration
│   ├── tailwind.config.js      # Tailwind CSS configuration
│   ├── postcss.config.js       # PostCSS configuration
│   ├── package.json            # Frontend dependencies and npm scripts
│   ├── .gitignore              # Client gitignore
│   └── .env.example            # Frontend environment variable template
│
├── server/                     # Backend Application (Node.js + Express)
│   ├── config/
│   │   └── db.js               # MongoDB connection setup
│   ├── controllers/
│   │   └── healthController.js # Health check controller
│   ├── models/                 # Mongoose schema models (future step)
│   ├── routes/
│   │   └── healthRoutes.js     # Health check route definitions
│   ├── middleware/             # Express middlewares (future step)
│   ├── services/               # Backend business logic services
│   ├── server.js               # Express application entry point
│   ├── package.json            # Backend dependencies and scripts
│   ├── .gitignore              # Server gitignore
│   └── .env.example            # Backend environment variable template
│
├── ai-service/                 # AI Microservice (Python + FastAPI)
│   ├── app/
│   │   ├── api/                # AI route endpoints
│   │   ├── core/
│   │   │   └── config.py       # AI service configuration
│   │   └── __init__.py         # Python app package
│   ├── main.py                 # FastAPI application entry point
│   ├── requirements.txt        # Python dependencies
│   ├── .gitignore              # AI service gitignore
│   └── .env.example            # AI service environment variable template
│
├── docs/                       # Project Documentation
│   └── PROJECT_RULES.md        # Core rules and guidelines
│
├── .gitignore                  # Root gitignore
└── README.md                   # Project overview and run instructions
```

---

## Basic Run Instructions

### 1. Prerequisites
- **Node.js**: v18+ (tested with v22.14.0)
- **npm**: v10+
- **Python**: v3.9+ (tested with v3.15.0a1 / 3.11+)

---

### 2. Frontend (`client`)
```bash
cd client
npm install
npm run dev
```
- Available at: `http://localhost:5173`

---

### 3. Backend (`server`)
```bash
cd server
npm install
npm run dev
# or for standard node run:
npm start
```
- Available at: `http://localhost:5000`
- Health Check: `http://localhost:5000/api/health`

---

### 4. AI Service (`ai-service`)
```bash
cd ai-service
python -m venv venv

# Activate virtual environment:
# Windows (PowerShell):
.\venv\Scripts\Activate.ps1
# Windows (cmd):
.\venv\Scripts\activate.bat
# Linux/macOS:
source venv/bin/activate

pip install -r requirements.txt
python main.py
# or with uvicorn:
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
- Available at: `http://localhost:8000`
- Health Check: `http://localhost:8000/health`
- Interactive API Docs: `http://localhost:8000/docs`

---

## Development Guidelines

Please review [docs/PROJECT_RULES.md](docs/PROJECT_RULES.md) before contributing or building new features.
