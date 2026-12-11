@echo off
setlocal
cd /d "%~dp0"
echo ========================================
echo Ravand Android - first time setup
echo Source: Ravand 4.14 / OTA 57
echo ========================================
where node >nul 2>nul || (echo ERROR: Node.js LTS is required. Install it from https://nodejs.org/ & pause & exit /b 1)
where npm >nul 2>nul || (echo ERROR: npm was not found. Reinstall Node.js LTS. & pause & exit /b 1)
echo [1/3] Installing Capacitor packages...
call npm install
if errorlevel 1 goto failed
if not exist android\settings.gradle (
  echo [2/3] Generating the native Android Studio project...
  call npx cap add android
  if errorlevel 1 goto failed
) else (
  echo [2/3] Existing Android project found; keeping it.
)
echo [3/3] Syncing web assets and Capacitor...
call npx cap sync android
if errorlevel 1 goto failed
echo.
echo SUCCESS. Open the android folder in Android Studio.
echo Android Studio: https://developer.android.com/studio
pause
exit /b 0
:failed
echo.
echo Setup failed. Read the error above, check your internet connection and Android Studio / Node.js installation.
pause
exit /b 1
