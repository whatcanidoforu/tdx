@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Push test (run once and exit) ===
echo.
echo Usage:
echo   test-push.bat                      Scan TODAY and push
echo   test-push.bat --date=2026-11-26    Scan that date and push
echo   test-push.bat --times=14:45        Custom slot times
echo.
node --max-old-space-size=8192 intraday-monitor.mjs --once --force %*
echo.
pause
