# Backend (FastAPI + sqlite3)

## Install
```powershell
cd backend
python -m pip install -r requirements.txt
```

## Put GIFs
Put your GIF files under:
- `backend/public/gifs/`
Example:
- `demo1.gif`
- `demo2.gif`

## Run
```powershell
cd backend
python -m uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```

Try:
- http://127.0.0.1:8000/api/molecules
- http://127.0.0.1:8000/gifs/demo1.gif
