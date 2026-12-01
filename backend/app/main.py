"""FastAPI application entrypoint for SalesIQ."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.services.state import app_state


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Load and validate CSV and run initial ML evaluation on startup."""
    app_state.initialize()
    yield


app = FastAPI(
    title="SalesIQ API",
    description="AI-Powered Sales Forecasting & Business Intelligence Platform API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.get("/")
def root():
    """Root landing summary pointing to API health and interactive docs."""
    return {
        "application": "SalesIQ Backend",
        "docs": "/docs",
        "health": "/api/health",
    }
