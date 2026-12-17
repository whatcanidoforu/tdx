@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Intraday Monitor ===
echo.
echo Push control:
echo   --push=true      Push to DingTalk (default)
echo   --push=false     Scan and save locally only, no DingTalk
echo   --no-push        Same as --push=false
echo.
echo Other pass-through args (override scan defaults):
echo   --no-daily-filter        Drop daily HJ10/MACD filter
echo   --daily-hj10-down=null   Only cancel HJ10 filter
echo   --min-drop=2             Add a drop filter
echo   --include-bond=only      Only scan convertible bonds
echo.
node --max-old-space-size=8192 intraday-monitor.mjs %*
echo.
pause
