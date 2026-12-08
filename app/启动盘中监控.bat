@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Intraday Monitor ===
echo.
echo Extra args are passed through to the scanner and override defaults:
echo   launch-monitor.bat --no-daily-filter        No daily HJ10/MACD filter
echo   launch-monitor.bat --daily-hj10-down=null   Only cancel HJ10 filter
echo   launch-monitor.bat --min-drop=2             Add a drop filter
echo.
node --max-old-space-size=8192 intraday-monitor.mjs %*
echo.
pause
