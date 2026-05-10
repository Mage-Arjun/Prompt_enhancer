# Prompt Enhancer (PromptForge)

Turn rough ideas into production-ready AI prompts with a single click.

This repository contains a small full-stack web application: a FastAPI backend that calls an external AI inference API (DeepSeek via NVIDIA in this codebase) and a lightweight, zero-dependency frontend that provides a polished UX for crafting and copying enhanced prompts.

**Note:** the backend in this repository is implemented to call NVIDIA's inference endpoints (DeepSeek models) and expects `NVIDIA_API_KEY` in the environment. See `backend/` for server-specific details.

---

## Features

- One-click prompt enhancement — paste an idea and get a refined, execution-ready instruction
- Small, dependency-light vanilla JS frontend (no build step)
- FastAPI backend with input validation (Pydantic), rate-limiting and structured error handling
- Model allow-list to prevent arbitrary model injection
- Customisable `system.txt` system prompt that guides how prompts are rewritten
- Client-side keyboard shortcut (`Ctrl+Enter`) and copy-to-clipboard UX

---

## Repository layout

```
Prompt Enhancer/
├── backend/                # FastAPI service and server-side logic
│   ├── main.py             # Application entrypoint (endpoints, config)
│   ├── requirements.txt    # Python dependencies
│   └── README.md           # Backend-specific docs and deployment notes
├── frontend/               # Static single-page UI
│   ├── index.html          # Application shell
│   ├── script.js           # Client behaviour, API calls, UI interactions
│   └── style.css           # Styling and layout
├── static/                 # Static assets served by the backend (favicon, etc.)
├── system.txt              # System (instruction) prompt used by the backend
└── README.md               # This top-level overview
```

---

## Quickstart (local development)

These steps assume Windows PowerShell; adapt `activate` and commands for macOS/Linux.

1. Open a terminal and change to the project root:

```powershell
cd "C:\Users\arjun\OneDrive\Desktop\project\Prompt Enhancer"
```

2. Create a Python virtual environment, activate it, and install dependencies:

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

3. Configure secrets:

```powershell
Copy-Item .env.example .env
notepad .env
```

Fill in `NVIDIA_API_KEY` (the code expects this name). Optionally set `ALLOWED_ORIGINS` for CORS.

4. Run the backend:

```powershell
# from backend/
uvicorn main:app --reload --port 8000
```

5. Open the UI:

```powershell
# from project root
start frontend\index.html
```

The frontend will send requests to `/enhance` on the same host (served as static files by the backend when available).

---

## Backend notes

- The backend entrypoint is `backend/main.py`.
- It reads `system.txt` from the repository root at startup and applies it as the system instruction for the AI.
- Authentication with the upstream AI provider is via the `NVIDIA_API_KEY` environment variable.
- Model selection is validated against a hard-coded allow-list in `main.py`.
- Endpoints:
  - `GET /health` — liveness probe returning service status and version.
  - `POST /enhance` — accepts `{ prompt: string, model?: string }` and returns `{ enhanced_prompt, model_used, latency_ms }`.

See [backend/README.md](backend/README.md) for in-depth backend and deployment instructions.

---

## System prompt (`system.txt`)

Edit `system.txt` to change the heuristic and rules that the backend uses when rewriting prompts. The file is loaded at startup — after editing, restart the server to pick up changes.

---

## API Reference (short)

POST /enhance

Request body:

```json
{ "prompt": "Write a short marketing email for a new product", "model": "deepseek-ai/deepseek-v3.2" }
```

- `prompt` (string, required): 1–3000 chars.
- `model` (string, optional): must be in the allow-list in `backend/main.py`. If omitted, the backend uses its default model.

Response (200):

```json
{
  "enhanced_prompt": "...",
  "model_used": "deepseek-ai/deepseek-v3.2",
  "latency_ms": 1234
}
```

Errors: 400 (validation), 429 (rate-limited), 502/504 (upstream API issues), 500 (server error).

---

## Security & operational notes

- Keep `.env` out of source control — `.gitignore` already excludes it.
- The server enforces an allow-list for model names; do not accept arbitrary model strings from untrusted clients.
- Rate limiting is enabled server-side; tune limits to your deployment needs.
- CORS is configurable via `ALLOWED_ORIGINS` in the environment.

---

## Troubleshooting

- `FileNotFoundError: .env file not found` — copy `backend/.env.example` to `backend/.env` and populate keys.
- `RuntimeError: system.txt not found` — ensure `system.txt` is present at the repository root.
- `Authentication failed` — verify `NVIDIA_API_KEY` is correct for the platform you intend to use.

---

## Contributing

Small changes welcome: open issues for bugs, or send a PR. Keep secrets out of commits.

---

## License

MIT — see `LICENSE` if included.
