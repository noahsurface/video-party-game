@echo off
title Clipo Clipo - game server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed.
  echo  Download the LTS version from https://nodejs.org , install it, then run this again.
  echo.
  start "" https://nodejs.org/en/download
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing game files for the first time...
  call npm install --no-audit --no-fund
)
node server.js
pause
