@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to start N-UP PDF Imposer.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

node scripts/server-ctl.mjs start
if errorlevel 1 (
  pause
  exit /b 1
)

ping -n 3 127.0.0.1 >nul
