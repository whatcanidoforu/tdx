@echo off
setlocal
cd /d "%~dp0"
echo.
echo === Repair 5min Intraday Gaps ===
echo.
echo Some trading days are missing a few 5-minute bars.
echo   This tool refetches those whole days from the server.
echo.
echo Why a separate tool:
echo   fill-5min.bat only checks the LAST DATE of each stock.
echo   A stock with a gap on an older day still looks up-to-date,
echo   so that gap is never found or fixed.
echo.
echo Usage:
echo   repair-5min-gaps.bat               Repair last 60 trading days
echo   repair-5min-gaps.bat --status      Report gaps only, no download
echo   repair-5min-gaps.bat --dry-run     Preview, no write
echo   repair-5min-gaps.bat --days=120    Scan last 120 trading days
echo   repair-5min-gaps.bat --all         Scan all history (slow)
echo   repair-5min-gaps.bat --market=sh   Only Shanghai
echo.
echo Speed:
echo   Default runs 6 connections in parallel (about 6x faster).
echo   repair-5min-gaps.bat --concurrency=12   Even faster
echo   repair-5min-gaps.bat --serial           Single connection (slowest)
echo.
node --max-old-space-size=8192 tools\repair-5min-gaps.mjs %*
echo.
pause
