# AI Hub local startup: backend (FastAPI :15174) + workbench & AI Infra console (Vite :15173)
#
#   .\start-local.ps1                  # start backend and frontend
#   .\start-local.ps1 -SeedInfraTraffic  # also write 7 days of synthetic gateway traffic for the AI Infra pages
param(
    [switch]$SeedInfraTraffic
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Python = if (Test-Path "$Root\.venv\Scripts\python.exe") { "$Root\.venv\Scripts\python.exe" } else { "python" }

# Run from backend\: settings load ../.env and SQLite paths are relative to it.
Push-Location "$Root\backend"
try {
    Write-Host "Seeding FDE demo assets (idempotent)..."
    & $Python "seed_fde_demo.py"
    if ($SeedInfraTraffic) {
        Write-Host "Writing synthetic gateway traffic (origin=synthetic, removable with --clear)..."
        & $Python "seed_infra_traffic.py"
    }
} finally { Pop-Location }

Write-Host "Starting AI Hub backend on http://127.0.0.1:15174 ..."
$Backend = Start-Process -FilePath $Python -ArgumentList "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "15174" -WorkingDirectory "$Root\backend" -PassThru

Write-Host "Starting AI Hub frontend on http://localhost:15173 ..."
$Frontend = Start-Process -FilePath "npm.cmd" -ArgumentList "run", "dev" -WorkingDirectory "$Root\frontend" -PassThru

Write-Host ""
Write-Host "Backend PID: $($Backend.Id), Frontend PID: $($Frontend.Id)"
Write-Host "Workbench:        http://localhost:15173            (default admin: admin / admin123)"
Write-Host "AI Infra console: http://localhost:15173/admin/infra/overview   (superusers only)"
Write-Host "API docs:         http://127.0.0.1:15174/docs"
