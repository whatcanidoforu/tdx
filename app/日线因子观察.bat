@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Daily Factor Study (which conditions raise win rate) ===
echo.
echo Usage:
echo   daily-factors.bat                              Auto-pick latest "p???" scan CSV in hj-pivot-scan
echo   daily-factors.bat "path\to\scan.csv"           Study a specific scan result
echo   daily-factors.bat "scan.csv" --min-n=100       Min sample per bucket (default 80)
echo   daily-factors.bat "scan.csv" --out=report.xlsx Custom output path
echo.
node tools\daily-factors.mjs %*
echo.
pause
