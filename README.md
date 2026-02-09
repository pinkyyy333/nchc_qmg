# Molecule Viewer (Python backend)

- Backend: FastAPI + built-in sqlite3 (no Visual Studio needed)
- Frontend: Vue 3 + Vite
- `gif_path` is treated as a URL path (e.g. `/gifs/demo1.gif`) served by backend static files.

## Run backend
```powershell
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```

Put GIF files under `backend/public/gifs/` (e.g. `demo1.gif`, `demo2.gif`).

## Run frontend
```powershell
cd frontend
npm i
npm run dev
```

Open the URL printed by Vite (usually http://localhost:5173).
