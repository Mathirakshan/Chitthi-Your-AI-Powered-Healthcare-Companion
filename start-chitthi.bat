@echo off
setlocal
cd /d "%~dp0"

echo ==================================================
echo   CHITTHI - One-Click Docker Launcher
echo ==================================================

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo [INFO] Created .env from .env.example. Please add GEMINI_API_KEY and SARVAM_API_KEY in .env if needed.
  )
)

where docker >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Docker Desktop is not installed or not in PATH.
  pause
  exit /b 1
)

echo [1/3] Building and starting Chitthi containers...
docker compose up --build -d
if errorlevel 1 (
  echo [ERROR] Failed to start Docker containers. Ensure Docker Desktop is running.
  pause
  exit /b 1
)

echo [2/3] Waiting for Chitthi API health check...
set /a retries=0
:wait_loop
set /a retries+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://localhost:4000/api/v1/health' -TimeoutSec 2 -UseBasicParsing; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 goto ready
if %retries% GEQ 20 (
  echo [WARN] API did not respond in time, opening browser anyway...
  goto ready
)
timeout /t 2 /nobreak >nul
goto wait_loop

:ready
echo [3/3] Opening http://localhost:5173 ...
start "" "http://localhost:5173"
echo Chitthi is running! Use "docker compose down" to stop.
endlocal
