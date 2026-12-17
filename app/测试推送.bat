@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Test Push (run once) ===
echo.
echo Push control:
echo   --push=true      Push to DingTalk (default)
echo   --push=false     Scan and save locally only, no DingTalk
echo   --no-push        Same as --push=false
echo.
echo Dry run (print the scanner command only, no scan, no push):
echo   --dry-run
echo.
node --max-old-space-size=8192 intraday-monitor.mjs --once --force %*
echo.
pause
