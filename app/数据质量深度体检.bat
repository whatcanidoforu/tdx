@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Deep Data Quality Check ===
echo.
echo Validates data CORRECTNESS (not just date coverage).
echo   - OHLC internal consistency
echo   - 5min aggregated vs daily file  [key check: catches wrong prices]
echo   - date order / duplicates / zero-volume placeholders
echo.
echo Usage:
echo   check-quality.bat                    Check all (SH/SZ/BJ)
echo   check-quality.bat --market=sh        Only Shanghai
echo   check-quality.bat --codes=600000     Only one code
echo   check-quality.bat --limit=500        Only first 500
echo   check-quality.bat --threshold=0.5    Stricter tolerance
echo   check-quality.bat --out=issues.csv   Export issues to CSV
echo.
node --max-old-space-size=4096 tools\check-data-quality.mjs %*
echo.
pause
