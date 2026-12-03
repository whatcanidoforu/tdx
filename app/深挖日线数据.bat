@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Deepen Daily History (backward) ===
echo.
echo Pulls earlier daily history from the server when local is truncated.
echo   NOTE: TDX daily history is usually already complete, so this
echo   tool will often report "nothing to deepen" - that is normal.
echo.
echo Usage:
echo   deepen-daily.bat                   Sample check (60 stocks, ~17s)
echo   deepen-daily.bat --full            Check every stock (~22 min)
echo   deepen-daily.bat --status          Only report gaps, no download
echo   deepen-daily.bat --dry-run         Test run, no write
echo   deepen-daily.bat --sample=200      Adjust sample size
echo   deepen-daily.bat --market=sh       Only Shanghai
echo.
node --max-old-space-size=4096 tools\deepen-daily-resume.mjs %*
echo.
pause
