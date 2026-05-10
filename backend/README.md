# PromptForge

> **AI-powered prompt engineering.** Paste any rough idea — get a precision-crafted instruction your AI executes on the first attempt.

Powered by [DeepSeek v3.2](https://deepseek.ai) via the [NVIDIA AI API](https://integrate.api.nvidia.com), served by a [FastAPI](https://fastapi.tiangolo.com) backend and a zero-dependency vanilla JS/CSS frontend.

---

## Features

- ⚡ **One-click prompt enhancement** — transforms raw ideas into structured, reliable AI instructions
- 🧠 **DeepSeek v3.2** via NVIDIA's inference API (8 192-token output window)
- 🔒 **Rate limiting** — 10 requests / minute per IP via SlowAPI
- 🛡 **Input validation** — Pydantic models, 3 000-char cap, model allowlist
- 📋 **Copy to clipboard** with fallback for older browsers
- ⌨️ **Keyboard shortcut** — `Ctrl+Enter` to submit
- 🎨 **Ambient canvas background**, typewriter output reveal, responsive dark UI
- ♿ **Accessible** — ARIA labels, `aria-live` regions, focus-visible rings
- 🌐 **Offline detection** — graceful error messages when connectivity drops
- 📊 **Latency display** — shows how long each enhancement took

---

## Project Structure

```
Prompt Enhancer/
├── system.txt              # System prompt for the AI model
├── backend/
│   ├── main.py             # FastAPI application (single entrypoint)
│   ├── requirements.txt    # Python dependencies
│   ├── .env                # Secret keys (never commit — see .env.example)
│   └── .env.example        # Template for required environment variables
├── frontend/
│   ├── index.html          # App shell
│   ├── style.css           # All styles (CSS custom properties, responsive)
│   └── script.js           # All client logic (no build step required)
└── static/
    └── favicon.ico
```

---

## Prerequisites

| Tool | Minimum version |
|------|----------------|
| Python | 3.11 |
| pip | 23+ |

---

## Local Development

### 1. Clone & enter the repo

```bash
git clone <your-repo-url>
cd "Prompt Enhancer"
```

### 2. Create a virtual environment

```bash
python -m venv backend/venv
source backend/venv/bin/activate      # macOS / Linux
backend\venv\Scripts\activate         # Windows
```

### 3. Install dependencies

```bash
pip install -r backend/requirements.txt
```

### 4. Configure environment variables

```bash
cp backend/.env.example backend/.env
```

Open `backend/.env` and fill in:

| Variable | Description | Required |
|----------|-------------|----------|
| `NVIDIA_API_KEY` | Your NVIDIA AI API key — get one at [integrate.api.nvidia.com](https://integrate.api.nvidia.com) | ✅ Yes |
| `ALLOWED_ORIGINS` | Comma-separated CORS origins (default `*`) | Optional |

### 5. Start the server

```bash
cd backend
uvicorn main:app --reload --port 8000
```

Open [http://localhost:8000](http://localhost:8000) in your browser.

> The frontend is served as static files by FastAPI — no separate dev server needed.

### 6. API docs

Interactive Swagger UI: [http://localhost:8000/api/docs](http://localhost:8000/api/docs)

---

## API Reference

### `GET /health`

Liveness probe.

**Response `200`**
```json
{ "status": "ok", "version": "1.0.0" }
```

---

### `POST /enhance`

Enhance a raw prompt.

**Rate limit:** 10 requests / minute per IP

**Request body**
```json
{
  "prompt": "Write a Python script that reads CSV files and makes charts",
  "model": "deepseek-ai/deepseek-v3.2"
}
```

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `prompt` | string | ✅ | 1 – 3 000 characters |
| `model` | string | ❌ | Defaults to `deepseek-ai/deepseek-v3.2`. Allowed values: `deepseek-ai/deepseek-v3.2`, `deepseek-ai/deepseek-r1` |

**Response `200`**
```json
{
  "enhanced_prompt": "...",
  "model_used": "deepseek-ai/deepseek-v3.2",
  "latency_ms": 1842
}
```

**Error responses**

| Status | Meaning |
|--------|---------|
| 400 | Invalid request (empty prompt, prompt too long, unsupported model) |
| 429 | Rate limit exceeded |
| 502 | Upstream NVIDIA API error |
| 504 | Upstream request timed out |
| 500 | Unexpected server error |

---

## Deployment

### Option A — Railway / Render / Fly.io

1. Set `NVIDIA_API_KEY` as an environment variable in your platform dashboard.
2. Set the **start command** to:
   ```
   uvicorn main:app --host 0.0.0.0 --port $PORT
   ```
3. Set the **root directory** to `backend/`.
4. The frontend is served automatically as static files by FastAPI.

### Option B — Docker

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV PORT=8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

```bash
docker build -t promptforge .
docker run -p 8000:8000 -e NVIDIA_API_KEY=your_key promptforge
```

### Option C — systemd (VPS)

```ini
[Unit]
Description=PromptForge API
After=network.target

[Service]
WorkingDirectory=/srv/promptforge/backend
ExecStart=/srv/promptforge/backend/venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000 --workers 2
Restart=always
EnvironmentFile=/srv/promptforge/backend/.env

[Install]
WantedBy=multi-user.target
```

---

## Customising the System Prompt

Edit `system.txt` in the project root to change how the AI enhances prompts. The file is loaded once at startup — restart the server after editing.

---

## Security Checklist

- [x] API key loaded exclusively from environment variables — never hard-coded
- [x] Model selection validated against a strict allowlist
- [x] Input length capped at both client and server level
- [x] CORS origins configurable via `ALLOWED_ORIGINS`
- [x] Rate limiting per IP
- [x] No sensitive data returned in error responses to the client
- [x] Structured exception handlers prevent stack-trace leakage

---

## License

MIT — see `LICENSE` for details.
