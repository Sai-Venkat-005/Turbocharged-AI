FROM python:3.13-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
# Default SQLite checkpoint file lives here; mount a volume, or set DATABASE_URL (Postgres).
RUN mkdir -p data && chown nobody data
USER nobody
EXPOSE 8100
CMD ["uvicorn", "app.api:app", "--host", "0.0.0.0", "--port", "8100", "--workers", "2"]
