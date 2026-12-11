"""Optional local FastAPI fallback. Run with uvicorn server.app:app."""

from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from dsa_core import DSACoreError
from engine.browser_api import BrowserRuntime

ROOT = Path(__file__).resolve().parents[1]
app = FastAPI(title="Kodama's Lantern")
sessions: dict[str, BrowserRuntime] = {}


class Command(BaseModel):
    """One bridge call and its positional arguments."""

    command: str
    args: list[Any]


@app.get("/")
async def home():
    return RedirectResponse("/web/?backend=api")


@app.post("/api/session")
async def create_session() -> dict[str, str]:
    # Every browser tab gets its own game, even when sharing a server.
    session_id = uuid4().hex
    sessions[session_id] = BrowserRuntime()
    return {"id": session_id}


@app.post("/api/session/{session_id}")
async def call(session_id: str, request: Command) -> dict[str, Any]:
    game = sessions.get(session_id)
    if game is None:
        raise HTTPException(404, "Game session expired. Reload the page.")
    try:
        return {"value": game.call(request.command, request.args)}
    except (DSACoreError, TypeError, ValueError) as error:
        raise HTTPException(400, str(error)) from error


app.mount("/web", StaticFiles(directory=ROOT / "web", html=True), name="web")

