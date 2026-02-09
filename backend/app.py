from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Optional, Dict, Any

from fastapi import FastAPI, Query, Body, HTTPException
from fastapi.staticfiles import StaticFiles

# ----------------------------
# Paths
# ----------------------------
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
PUBLIC_DIR = BASE_DIR / "public"
DB_PATH = DATA_DIR / "molecules.db"

DATA_DIR.mkdir(parents=True, exist_ok=True)
(PUBLIC_DIR / "gifs").mkdir(parents=True, exist_ok=True)

# ----------------------------
# SQLite helpers
# ----------------------------
def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS molecules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                smile TEXT NOT NULL,
                status TEXT NOT NULL,
                gif_path TEXT NOT NULL
            );"""
        )
        conn.commit()

def seed_if_empty() -> None:
    """Demo seed: if DB is empty, insert demo1..demo6 so UI can show growth."""
    with get_conn() as conn:
        c = conn.execute("SELECT COUNT(*) AS c FROM molecules").fetchone()["c"]
        if c == 0:
            demo_rows = [
                ("CCO", "ok", "/gifs/demo1.gif"),
                ("c1ccccc1", "ok", "/gifs/demo2.gif"),
                ("CC(=O)O", "pending", "/gifs/demo3.gif"),
                ("CCN", "processing", "/gifs/demo4.gif"),
                ("C#N", "failed", "/gifs/demo5.gif"),
                ("O=C=O", "completed", "/gifs/demo6.gif"),
            ]
            conn.executemany(
                "INSERT INTO molecules (smile, status, gif_path) VALUES (?, ?, ?)",
                demo_rows,
            )
            conn.commit()

def gif_exists(gif_path: str) -> bool:
    if not gif_path:
        return False
    # only handle our served gifs: /gifs/xxx.gif
    if gif_path.startswith("/gifs/"):
        rel = gif_path[len("/gifs/"):]
        return (PUBLIC_DIR / "gifs" / rel).exists()
    # if it's an http url, assume exists (optional)
    if gif_path.startswith("http://") or gif_path.startswith("https://"):
        return True
    return False


init_db()
seed_if_empty()

# ----------------------------
# FastAPI app
# ----------------------------
app = FastAPI(title="Molecule Viewer API")

# Serve GIFs: /gifs/demo1.gif
app.mount("/gifs", StaticFiles(directory=str(PUBLIC_DIR / "gifs"), html=False), name="gifs")

@app.get("/api/molecules")
def list_molecules(
    limit: int = Query(50, ge=1, le=200),
    status: Optional[str] = Query(None),
):
    where = ""
    params: list[Any] = []
    if status and status.strip():
        where = "WHERE status = ?"
        params.append(status.strip())
    params.append(limit)

    q = f"""SELECT id, smile, status, gif_path
              FROM molecules
              {where}
              ORDER BY id DESC
              LIMIT ?"""

    with get_conn() as conn:
        rows = conn.execute(q, params).fetchall()

    result = []
    for r in rows:
        gp = r["gif_path"]
        if not gif_exists(gp):
            continue
        result.append({"id": r["id"], "smile": r["smile"], "status": r["status"], "gif_path": gp})
    return result


@app.get("/api/molecules/updates")
def list_molecule_updates(
    after_id: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    """
    Incremental updates:
    return rows with id > after_id, ordered ASC (old -> new).
    Frontend can prepend them (newest first) to look like a live feed.
    """
    q = """SELECT id, smile, status, gif_path
           FROM molecules
           WHERE id > ?
           ORDER BY id ASC
           LIMIT ?"""

    with get_conn() as conn:
        rows = conn.execute(q, (after_id, limit)).fetchall()

    result = []
    for r in rows:
        gp = r["gif_path"]
        if not gif_exists(gp):
            continue
        result.append({"id": r["id"], "smile": r["smile"], "status": r["status"], "gif_path": gp})
    return result


@app.post("/api/molecules")
def create_molecule(payload: Dict[str, Any] = Body(...)):
    smile = str(payload.get("smile", "")).strip()
    status = str(payload.get("status", "")).strip()
    gif_path = str(payload.get("gif_path", "")).strip()

    if not smile or not status or not gif_path:
        raise HTTPException(status_code=400, detail="smile/status/gif_path are required")

    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO molecules (smile, status, gif_path) VALUES (?, ?, ?)",
            (smile, status, gif_path),
        )
        new_id = cur.lastrowid
        row = conn.execute(
            "SELECT id, smile, status, gif_path FROM molecules WHERE id = ?",
            (new_id,),
        ).fetchone()
        conn.commit()

    return {"id": row["id"], "smile": row["smile"], "status": row["status"], "gif_path": row["gif_path"]}
