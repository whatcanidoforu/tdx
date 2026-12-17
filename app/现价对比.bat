@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Compare Current Price vs Buy Price ===
echo.
echo Usage:
echo   compare-price.bat "D:\path\to\result.xlsx"
echo   compare-price.bat "result.xlsx" --local        Use local data only
echo   compare-price.bat "result.xlsx" --out=my.xlsx  Custom output path
echo.
echo Output keeps the EXACT row order of the input file (no sorting).
echo You can also drag an xlsx file onto this bat.
echo.
node tools\compare-price.mjs %*
echo.
pause
