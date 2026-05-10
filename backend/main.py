"""
Prompt Enhancer API
Production-grade FastAPI backend for AI-powered prompt engineering.
"""

import logging
import os
import time
from pathlib import Path

import openai
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

# ── Logging ────────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger("prompt_enhancer")

# ── Paths & Environment ────────────────────────────────────────────────────────
BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent

dotenv_path = BASE_DIR / ".env"
if not dotenv_path.exists():
    raise FileNotFoundError(
        f".env file not found at {dotenv_path}. "
        "Copy .env.example and populate it before starting the server."
    )
load_dotenv(dotenv_path)

NVIDIA_API_KEY: str = os.getenv("NVIDIA_API_KEY", "")
if not NVIDIA_API_KEY:
    raise EnvironmentError("NVIDIA_API_KEY is not set in the .env file.")

# ── System Prompt ──────────────────────────────────────────────────────────────
SYSTEM_PROMPT_FILE = ROOT_DIR / "system.txt"
if not SYSTEM_PROMPT_FILE.exists():
    raise RuntimeError(f"system.txt not found at {SYSTEM_PROMPT_FILE}.")

with open(SYSTEM_PROMPT_FILE, "r", encoding="utf-8") as f:
    SYSTEM_PROMPT: str = f.read().strip()

logger.info("System prompt loaded (%d chars).", len(SYSTEM_PROMPT))

# ── Constants ──────────────────────────────────────────────────────────────────
ALLOWED_MODELS: set[str] = {
    "deepseek-ai/deepseek-v3.2",
    "deepseek-ai/deepseek-r1",
}
DEFAULT_MODEL = "deepseek-ai/deepseek-v3.2"
MAX_PROMPT_LENGTH = 3_000
MAX_TOKENS = 8_192
TEMPERATURE = 1.0
TOP_P = 0.95

# ── Rate Limiter ───────────────────────────────────────────────────────────────
limiter = Limiter(key_func=get_remote_address, default_limits=["30/minute"])

# ── FastAPI App ────────────────────────────────────────────────────────────────
app = FastAPI(
    title="Prompt Enhancer API",
    description="AI-powered prompt engineering via NVIDIA-hosted DeepSeek models.",
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)

app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("ALLOWED_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

# ── Exception Handlers ─────────────────────────────────────────────────────────
@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    logger.warning("Rate limit exceeded for %s", get_remote_address(request))
    return JSONResponse(
        status_code=429,
        content={"detail": "Too many requests. Please wait a moment and try again."},
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled exception on %s: %s", request.url.path, exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Please try again."},
    )

# ── Request / Response Models ──────────────────────────────────────────────────
class PromptRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=MAX_PROMPT_LENGTH)
    model: str | None = Field(default=None)

    @field_validator("prompt")
    @classmethod
    def sanitize_prompt(cls, v: str) -> str:
        return v.strip()

    @field_validator("model")
    @classmethod
    def validate_model(cls, v: str | None) -> str | None:
        if v is not None and v not in ALLOWED_MODELS:
            raise ValueError(
                f"Model '{v}' is not supported. "
                f"Allowed: {', '.join(sorted(ALLOWED_MODELS))}"
            )
        return v


class EnhanceResponse(BaseModel):
    enhanced_prompt: str
    model_used: str
    latency_ms: int

# ── OpenAI Client Factory ──────────────────────────────────────────────────────
def _make_client() -> openai.OpenAI:
    return openai.OpenAI(
        base_url="https://integrate.api.nvidia.com/v1",
        api_key=NVIDIA_API_KEY,
    )

# ── Endpoints ──────────────────────────────────────────────────────────────────
@app.get("/health", tags=["System"])
async def health_check() -> dict:
    """Liveness probe for load balancers and uptime monitors."""
    return {"status": "ok", "version": app.version}


@app.post(
    "/enhance",
    response_model=EnhanceResponse,
    tags=["Prompt Engineering"],
    summary="Enhance a raw prompt using an AI model.",
)
@limiter.limit("10/minute")
async def enhance_prompt(
    request: Request,
    body: PromptRequest,
) -> EnhanceResponse:
    """
    Accepts a raw user prompt and returns a refined, production-ready version.

    - Rate-limited to **10 requests per minute** per IP.
    - Prompt is validated and capped at 3,000 characters.
    """
    model = body.model or DEFAULT_MODEL
    logger.info(
        "Enhance request | model=%s | prompt_len=%d | ip=%s",
        model,
        len(body.prompt),
        get_remote_address(request),
    )

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": body.prompt},
    ]

    t0 = time.perf_counter()
    try:
        client = _make_client()
        completion = client.chat.completions.create(
            model=model,
            messages=messages,
            temperature=TEMPERATURE,
            top_p=TOP_P,
            max_tokens=MAX_TOKENS,
        )
        enhanced = completion.choices[0].message.content
        latency_ms = int((time.perf_counter() - t0) * 1000)

        logger.info(
            "Enhance success | model=%s | latency_ms=%d | output_len=%d",
            model,
            latency_ms,
            len(enhanced),
        )
        return EnhanceResponse(
            enhanced_prompt=enhanced,
            model_used=model,
            latency_ms=latency_ms,
        )

    except openai.AuthenticationError:
        logger.error("NVIDIA API authentication failed.")
        raise HTTPException(status_code=502, detail="API authentication failed. Check your NVIDIA_API_KEY.")

    except openai.RateLimitError:
        logger.warning("Upstream NVIDIA rate limit hit.")
        raise HTTPException(status_code=429, detail="Upstream API rate limit reached. Please try again shortly.")

    except openai.APITimeoutError:
        logger.warning("NVIDIA API request timed out.")
        raise HTTPException(status_code=504, detail="The AI service timed out. Please try again.")

    except openai.APIStatusError as exc:
        logger.error("NVIDIA API error: status=%d body=%s", exc.status_code, exc.message)
        raise HTTPException(
            status_code=502,
            detail=f"Upstream API error ({exc.status_code}). Please try again.",
        )

    except Exception as exc:
        logger.exception("Unexpected error during enhancement: %s", exc)
        raise HTTPException(status_code=500, detail="AI completion failed. Please try again.")


# ── Static File Serving ────────────────────────────────────────────────────────
_static_dir = ROOT_DIR / "static"
if _static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(_static_dir)), name="static")
    logger.info("Mounted static dir: %s", _static_dir)

_frontend_dir = ROOT_DIR / "frontend"
if _frontend_dir.exists():
    app.mount("/", StaticFiles(directory=str(_frontend_dir), html=True), name="frontend")
    logger.info("Mounted frontend dir: %s", _frontend_dir)
