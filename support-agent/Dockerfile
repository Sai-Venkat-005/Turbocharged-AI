FROM python:3.13-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
# Default SQLite checkpoint file lives here; mount a volume, or set DATABASE_URL (Postgres).
RUN mkdir -p data && chown nobody data
USER nobody
EXPOSE 8100
# One worker: with the default SQLite file, several workers starting together lock
# each other out ("database is locked"). It still serves many chats at once (async).
# With Postgres (DATABASE_URL), set WEB_CONCURRENCY=2 or more to add workers.
CMD ["uvicorn", "app.api:app", "--host", "0.0.0.0", "--port", "8100"]
