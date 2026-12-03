@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Fill Daily Data (latest) ===
echo.
echo This tool fills the LATEST trading day into daily .day files.
echo   5min and daily are separate files; they go stale independently.
echo.
echo Usage:
echo   fill-daily.bat                     Fill all markets up to today
echo   fill-daily.bat --status            Show gap only, no download
echo   fill-daily.bat --dry-run           Test run, no write
echo   fill-daily.bat --market=sh         Only Shanghai
echo   fill-daily.bat --date=20261203     Fill to a specific date
echo.
node --max-old-space-size=4096 tools\fill-daily-latest.mjs %*
echo.
pause
