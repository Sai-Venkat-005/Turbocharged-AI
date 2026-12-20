# Fixed settings for tests, set before app.config reads the environment
# (load_dotenv never overrides variables that are already set).
import os

os.environ.update({
    "JWT_SECRET": "test-secret-0123456789abcdef0123456789abcdef",
    "AGENT_CONSOLE_KEY": "test-console-key",
    "APP_API_TOKEN": "",
    "CHECKPOINT_SQLITE_PATH": "",
    "DATABASE_URL": "",
})
