@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Query My Holdings: HJ10 trend / pivot snapshot ===
echo.
echo   Manual run:        double-click this bat  (or: query-holdings.mjs)
echo   Auto (session):    query-holdings.mjs --auto
echo   Every 15 min:      use the timer bat in this folder
echo.
echo Holdings file:  the .txt file in this folder (one code or name per line)
echo Output:         a timestamped .xlsx in this folder's output subfolder
echo.
node --max-old-space-size=4096 query-holdings.mjs %*
echo.
pause
