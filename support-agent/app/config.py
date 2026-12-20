"""Settings, read from environment variables (and support-agent/.env)."""
import os

from dotenv import load_dotenv

load_dotenv()


class Settings:
    # Model: Claude via the Anthropic API. The key is read from ANTHROPIC_API_KEY
    # (in .env or the environment). Effort: low | medium | high; "low" keeps
    # support replies fast and cheap.
    LLM_MODEL = os.getenv("LLM_MODEL", "claude-haiku-5-5")
    LLM_EFFORT = os.getenv("LLM_EFFORT", "low")
    # Room for the model's thinking plus the reply; thinking counts toward it.
    LLM_MAX_TOKENS = int(os.getenv("LLM_MAX_TOKENS", "4096"))

    # Conversation memory. DATABASE_URL (postgres://...) wins; otherwise a
    # SQLite file; set CHECKPOINT_SQLITE_PATH empty for in-memory (lost on restart).
    DATABASE_URL = os.getenv("DATABASE_URL", "")
    CHECKPOINT_SQLITE_PATH = os.getenv("CHECKPOINT_SQLITE_PATH", "data/checkpoints.sqlite")

    # The Turbocharged web app (server/). Empty token = built-in mock data.
    APP_API_BASE_URL = os.getenv("APP_API_BASE_URL", "http://localhost:8000/internal/agent").rstrip("/")
    APP_API_TOKEN = os.getenv("APP_API_TOKEN", "")

    # Shared with server/.env: SUPPORT_JWT_SECRET and AGENT_CONSOLE_KEY.
    JWT_SECRET = os.getenv("JWT_SECRET", "change-me")
    AGENT_CONSOLE_KEY = os.getenv("AGENT_CONSOLE_KEY", "change-me-too")

    # Browsers never call this service directly (server/ proxies), so CORS is
    # off unless you list origins here.
    CORS_ORIGINS = [o for o in os.getenv("CORS_ORIGINS", "").split(",") if o]
    MAX_TOOL_ROUNDS = int(os.getenv("MAX_TOOL_ROUNDS", "6"))


settings = Settings()
