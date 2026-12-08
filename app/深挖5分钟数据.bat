@echo off
REM Deepen 5-min history data (resume-capable)
REM Backs up nothing here - vipdoc already archived in backups\vipdoc-*.zip
setlocal
cd /d "%~dp0"

echo.
echo === Deepen 5min History (all markets) ===
echo.
echo Before starting, make sure:
echo   1. TDX is closed
echo   2. vipdoc backup exists in backups\
echo.
echo Press Ctrl+C to stop at any time - progress is saved automatically.
echo.

node --max-old-space-size=8192 tools\deepen-5min-resume.mjs --all-sh --all-sz --all-bj --resume --force %*

echo.
echo Finished. Check status:
echo   node tools\deepen-5min-resume.mjs --status
echo.
pause
