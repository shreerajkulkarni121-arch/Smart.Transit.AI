from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from routes.transit import router as transit_router
from database.supabase_client import is_supabase_configured

load_dotenv()

app = FastAPI(title="SmartTransitAI API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(transit_router, prefix="/api")


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.get("/api/supabase/health")
def supabase_health_check():
    return {"configured": is_supabase_configured()}
