@echo off
setlocal
cd /d "%~dp0"
node --max-old-space-size=8192 intraday-monitor.mjs --once --force
echo.
pause
