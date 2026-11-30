@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Fill 5min Latest Data ===
echo.
echo This tool fills the LATEST trading day into 5min .lc5 files.
echo   deepen-5min is for OLD history; this is for NEW data.
echo.
echo Usage:
echo   fill-5min.bat              Fill all markets up to today
echo   fill-5min.bat --status     Show gap only, no download
echo   fill-5min.bat --dry-run    Test run, no write
echo   fill-5min.bat --date=20261130   Fill to a specific date
echo.
node --max-old-space-size=4096 tools\fill-5min-latest.mjs %*
echo.
pause
