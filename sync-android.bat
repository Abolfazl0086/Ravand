@echo off
setlocal
cd /d "%~dp0"
call npm install
if errorlevel 1 exit /b 1
call npx cap sync android
if errorlevel 1 exit /b 1
echo Android assets synchronized.
pause
