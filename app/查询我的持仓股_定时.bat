@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Query My Holdings: every 15 min (K-line close + 30s) ===
echo.
echo Keep this window open while monitoring. Ctrl+C to stop.
echo Times: 09:45:30 .. 11:30:30 and 13:15:30 .. 15:00:30 (Mon-Fri)
echo.
node --max-old-space-size=4096 query-holdings.mjs --daemon %*
echo.
pause
