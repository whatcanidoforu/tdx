@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Daily Horizon Evaluation (T+1 .. T+10) ===
echo.
echo Usage:
echo   daily-horizon.bat                              Auto-pick latest "p???" scan CSV in hj-pivot-scan
echo   daily-horizon.bat "path\to\scan.csv"           Evaluate a specific scan result
echo   daily-horizon.bat "scan.csv" --horizon=10      Change horizon
echo   daily-horizon.bat "scan.csv" --out=result.xlsx Custom output path
echo.
node tools\daily-horizon.mjs %*
echo.
pause
