@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found on PATH.
  pause
  exit /b 1
)

node scripts/server-ctl.mjs stop
if errorlevel 1 (
  pause
  exit /b 1
)

ping -n 3 127.0.0.1 >nul
