#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp ".env.example" ".env"
  echo "[INFO] Created .env from .env.example. Add GEMINI_API_KEY and SARVAM_API_KEY in .env."
fi

echo "[1/3] Building and starting Chitthi containers..."
docker compose up --build -d

echo "[2/3] Waiting for Chitthi API health check..."
for i in $(seq 1 20); do
  if curl -fsS "http://localhost:4000/api/v1/health" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "[3/3] Chitthi is running at http://localhost:5173"
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:5173" >/dev/null 2>&1 || true
elif command -v open >/dev/null 2>&1; then
  open "http://localhost:5173" || true
fi
