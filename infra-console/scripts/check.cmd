@echo off
setlocal EnableDelayedExpansion
rem 前端联调检查：类型检查 + 单元测试 + 生产构建。输出 logs\check.log
cd /d "%~dp0\.."
if not exist logs mkdir logs
(
  echo ==== type-check ====
  call npm run type-check
  echo type-check exit=!errorlevel!
  echo ==== unit ====
  call npx vitest run
  echo unit exit=!errorlevel!
  echo ==== build ====
  call npx vite build
  echo build exit=!errorlevel!
) > logs\check.log 2>&1
powershell -NoProfile -Command "Get-Content logs\check.log -Tail 40"
