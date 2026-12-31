@echo off
setlocal
cd /d "%~dp0"
set "NODE_EXE=D:\MyTools\nvm\.nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
"%NODE_EXE%" --max-old-space-size=4096 query-holdings.mjs --auto
