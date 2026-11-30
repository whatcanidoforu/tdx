@echo off
setlocal
cd /d "%~dp0"
echo.
echo === HJ10 Divergence Scanner ===
echo.
echo Default: --stream enabled (required for 25-month history, avoids OOM)
echo Extra args from %* take priority.
echo.
node --max-old-space-size=8192 hj-pivot-scanner.mjs --stream %*
echo.
pause
