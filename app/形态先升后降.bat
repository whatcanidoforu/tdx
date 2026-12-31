@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Pattern: HJ10 rise (low-^>high) then fall (high-^>low) then turn-up buy ===
echo.
echo Default: rev=2  low=25  high=75  (T in 2024-01-01..2026-12-17, all A-share stocks)
echo.
echo Examples:
echo   pattern-rise-fall.bat
echo   pattern-rise-fall.bat --rev=1 --low=25 --high=75
echo   pattern-rise-fall.bat --rev=2 --low=20 --high=80 --out=D:\temp\pf.xlsx
echo.
echo rev = allowed HJ10 wobble (points) inside phase 1 / phase 2; smaller = stricter.
echo low/high = phase-1 trough ^<= low, peak ^>= high; phase-2 trough ^<= low.
echo.
node tools\pattern-rise-fall.mjs %*
echo.
pause
