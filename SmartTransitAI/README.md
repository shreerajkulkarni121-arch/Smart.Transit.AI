# SmartTransitAI

AI-powered transit route planning, live schedule scraping, and conversational assistant.

## Project Structure

```text
SmartTransitAI/
├── frontend/               # React (Vite) frontend
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   ├── pages/          # Application pages (Home, Planner)
│   │   ├── services/       # Backend API client
│   │   └── App.jsx         # Root application component
│   └── package.json
├── backend/                # FastAPI backend
│   ├── main.py             # API entrypoint
│   ├── requirements.txt    # Python dependencies
│   ├── .env                # Environment variables
│   ├── scraper/            # Transit feed & schedule scrapers
│   ├── routes/             # API route handlers
│   ├── services/           # Business logic & AI services
│   └── database/           # Database connection & models
└── README.md
```

## Getting Started

### Backend

```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate
# macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```
