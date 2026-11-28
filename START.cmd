@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "NODE_EXE=node"
where node >nul 2>nul
if errorlevel 1 set "NODE_EXE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%NODE_EXE%" --version >nul 2>nul
if errorlevel 1 (echo Установите Node.js 22 или новее. & pause & exit /b 1)
if not exist data\auth.json "%NODE_EXE%" server\setup.mjs
if not exist data\auth.json (pause & exit /b 1)
echo Откройте http://127.0.0.1:3000
"%NODE_EXE%" server\index.mjs
pause
784902
784902
