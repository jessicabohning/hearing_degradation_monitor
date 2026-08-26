"""
Hearing Tracker — a small local FastAPI app for tracking hearing threshold
fluctuations over time (built with Meniere's disease symptom tracking in mind).

Run with:
    uvicorn main:app --reload

Then open http://127.0.0.1:8000 in your browser, plug in headphones, and
run a test.
"""
from pathlib import Path
from datetime import datetime, timezone
from typing import List, Optional
import sqlite3

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, field_validator

BASE_DIR = Path(__file__).parent
DB_PATH = BASE_DIR / "hearing_data.db"
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(title="Hearing Tracker")


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------

def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    conn = get_db()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS test_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            notes TEXT,
            symptom_tinnitus INTEGER,
            symptom_vertigo INTEGER,
            symptom_fullness INTEGER
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS test_results (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER NOT NULL,
            ear TEXT NOT NULL CHECK(ear IN ('left', 'right')),
            frequency_hz INTEGER NOT NULL,
            threshold_db REAL NOT NULL,
            FOREIGN KEY (session_id) REFERENCES test_sessions(id) ON DELETE CASCADE
        )
        """
    )
    conn.commit()
    conn.close()


init_db()


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class ResultIn(BaseModel):
    ear: str
    frequency_hz: int
    threshold_db: float

    @field_validator("ear")
    @classmethod
    def ear_valid(cls, v: str) -> str:
        if v not in ("left", "right"):
            raise ValueError("ear must be 'left' or 'right'")
        return v


class SessionIn(BaseModel):
    notes: Optional[str] = None
    symptom_tinnitus: Optional[int] = None   # 0-10 self-rated severity
    symptom_vertigo: Optional[int] = None    # 0-10 self-rated severity
    symptom_fullness: Optional[int] = None   # 0-10 self-rated aural fullness
    results: List[ResultIn]


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------

@app.post("/api/sessions")
def create_session(payload: SessionIn):
    if not payload.results:
        raise HTTPException(400, "A session needs at least one result.")

    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """INSERT INTO test_sessions
           (timestamp, notes, symptom_tinnitus, symptom_vertigo, symptom_fullness)
           VALUES (?, ?, ?, ?, ?)""",
        (
            datetime.now(timezone.utc).isoformat(),
            payload.notes,
            payload.symptom_tinnitus,
            payload.symptom_vertigo,
            payload.symptom_fullness,
        ),
    )
    session_id = cur.lastrowid
    for r in payload.results:
        cur.execute(
            """INSERT INTO test_results (session_id, ear, frequency_hz, threshold_db)
               VALUES (?, ?, ?, ?)""",
            (session_id, r.ear, r.frequency_hz, r.threshold_db),
        )
    conn.commit()
    conn.close()
    return {"id": session_id}


@app.get("/api/sessions")
def list_sessions():
    conn = get_db()
    sessions = conn.execute(
        "SELECT * FROM test_sessions ORDER BY timestamp DESC"
    ).fetchall()
    out = []
    for s in sessions:
        results = conn.execute(
            "SELECT ear, frequency_hz, threshold_db FROM test_results WHERE session_id = ?",
            (s["id"],),
        ).fetchall()
        out.append(
            {
                "id": s["id"],
                "timestamp": s["timestamp"],
                "notes": s["notes"],
                "symptom_tinnitus": s["symptom_tinnitus"],
                "symptom_vertigo": s["symptom_vertigo"],
                "symptom_fullness": s["symptom_fullness"],
                "results": [dict(r) for r in results],
            }
        )
    conn.close()
    return out


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: int):
    conn = get_db()
    cur = conn.execute("DELETE FROM test_sessions WHERE id = ?", (session_id,))
    conn.commit()
    conn.close()
    if cur.rowcount == 0:
        raise HTTPException(404, "Session not found")
    return {"deleted": session_id}


@app.get("/api/export.csv")
def export_csv():
    from fastapi.responses import PlainTextResponse

    conn = get_db()
    rows = conn.execute(
        """SELECT s.timestamp, s.notes, s.symptom_tinnitus, s.symptom_vertigo,
                  s.symptom_fullness, r.ear, r.frequency_hz, r.threshold_db
           FROM test_results r
           JOIN test_sessions s ON s.id = r.session_id
           ORDER BY s.timestamp ASC"""
    ).fetchall()
    conn.close()

    lines = [
        "timestamp,notes,symptom_tinnitus,symptom_vertigo,symptom_fullness,ear,frequency_hz,threshold_db"
    ]
    for r in rows:
        notes = (r["notes"] or "").replace(",", ";").replace("\n", " ")
        lines.append(
            f'{r["timestamp"]},{notes},{r["symptom_tinnitus"] or ""},'
            f'{r["symptom_vertigo"] or ""},{r["symptom_fullness"] or ""},'
            f'{r["ear"]},{r["frequency_hz"]},{r["threshold_db"]}'
        )
    return PlainTextResponse("\n".join(lines), media_type="text/csv")


# Serve the frontend (must be mounted last so /api routes take priority)
app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
