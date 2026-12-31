@echo off
setlocal
echo.
echo === Remove Windows scheduled task: DSH_QueryMyHoldings ===
echo.
schtasks /Delete /F /TN "DSH_QueryMyHoldings"
echo.
pause
