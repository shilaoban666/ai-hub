@echo off
setlocal
rem Restart AI Hub locally: stop the old backend and frontend, seed demo data, start the supervisor.
rem The supervisor runs the backend (15174) and the frontend dev server (15173) and restarts them on its own.
cd /d "%~dp0"
set "LOG=%~dp0backend.local.log"
if exist "%LOG%" del /q "%LOG%"
set "PY=%~dp0.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=python"
set "PYTHONIOENCODING=utf-8"

echo [1/3] Stopping the old backend and frontend ...
taskkill /FI "WINDOWTITLE eq AI Hub backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq AI Hub frontend*" /T /F >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetTCPConnection -LocalPort 15174 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { $p = Get-Process -Id $_ -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -match 'python|uvicorn') { Write-Host ('      stopping ' + $p.ProcessName + ' pid ' + $p.Id); taskkill /PID $p.Id /T /F | Out-Null } elseif ($p) { Write-Host ('      port 15174 is used by ' + $p.ProcessName + ', left untouched') } }"
timeout /t 2 /nobreak >nul

echo [2/3] Seeding demo assets and synthetic AI Infra traffic ...
pushd "%~dp0backend"
"%PY%" seed_fde_demo.py >> "%LOG%" 2>&1
"%PY%" seed_infra_traffic.py >> "%LOG%" 2>&1
popd

echo [3/3] Starting the supervisor (backend + frontend, auto-restart) ...
start "AI Hub backend" /D "%~dp0backend" "%PY%" dev_supervisor.py

echo.
echo Workbench:  http://localhost:15173            (admin / admin123 unless changed)
echo AI Infra:   http://localhost:15173/admin/infra/overview
echo Both run inside the "AI Hub backend" window; close it to stop them.
echo Logs: backend.local.log and frontend.local.log
timeout /t 8
