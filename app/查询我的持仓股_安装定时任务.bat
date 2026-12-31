@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Install Windows scheduled task: DSH_QueryMyHoldings ===
echo     daily 09:46, repeat every 15 min for 6 hours, hidden window;
echo     the script itself skips non-trading hours / non-trading days.
echo.
set "VBS=%~dp0query-holdings-hidden.vbs"
schtasks /Create /F /TN "DSH_QueryMyHoldings" /SC DAILY /ST 09:46 /RI 15 /DU 06:00 /TR "wscript.exe %VBS%"
if errorlevel 1 (
  echo.
  echo Install FAILED - try running this bat as administrator.
) else (
  echo.
  echo Installed. Task name: DSH_QueryMyHoldings
  echo To remove it, run the uninstall bat in this folder.
)
echo.
pause
