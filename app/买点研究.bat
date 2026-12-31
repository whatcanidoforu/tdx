@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Buy Point Study (T+1 open / limit retrace / 30m HJ10 low etc.) ===
echo.
echo Usage:
echo   buypoint-study.bat                              Auto-pick latest "p???" scan CSV
echo   buypoint-study.bat "path\to\scan.csv"           Study a specific scan result
echo   buypoint-study.bat "scan.csv" --window=5        Trigger window in trading days
echo   buypoint-study.bat "scan.csv" --out=result.xlsx Custom output path
echo.
echo Note: needs local 5-min .lc5 data covering T..T+10 (currently from 2024-11-08).
echo.
node tools\buypoint-study.mjs %*
echo.
pause
