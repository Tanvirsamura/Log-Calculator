@echo off
setlocal
cd /d "%~dp0"

start "Log Calculator Server" cmd /k "npm run dev"
timeout /t 5 /nobreak >nul

set "EDGE="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if defined EDGE (
  start "" "%EDGE%" --app=http://127.0.0.1:5173/
) else (
  start http://127.0.0.1:5173/
)
