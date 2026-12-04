@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Twin Server

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found.
  echo Install it from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

if not exist "server\.env" (
  copy "server\.env.example" "server\.env" >nul
)

findstr /R /C:"^OPENAI_API_KEY=." "server\.env" >nul
if errorlevel 1 (
  echo.
  echo No API key found in server\.env
  echo Fill this line:  OPENAI_API_KEY=sk-...
  echo Save the file, then run start.bat again.
  echo.
  start notepad "server\.env"
  pause
  exit /b 0
)

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:8787/'"
node server\server.mjs
pause
