@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.12+ or 24+ is required.
  pause
  exit /b 1
)
node scripts\serve.mjs
