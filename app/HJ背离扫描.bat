@echo off
setlocal
cd /d "%~dp0"
echo.
echo === HJ10 Divergence Scanner ===
echo.
node --max-old-space-size=8192 hj-pivot-scanner.mjs %*
echo.
pause
