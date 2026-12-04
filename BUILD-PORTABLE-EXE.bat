@echo off
setlocal enabledelayedexpansion
title QUICK BILL - Build Windows Setup and Portable EXE

echo ==============================================================
echo   QUICK BILL Desktop App Builder (Setup + Portable EXE)
echo   GitHub Repo: gdrasel04-droid/quick-line-phone-main1
echo ==============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm is not installed or not in PATH.
  pause
  exit /b 1
)

if not exist "electron-app\assets\icon.ico" (
  echo [ERROR] Missing app icon: electron-app\assets\icon.ico
  pause
  exit /b 1
)

for /f "usebackq delims=" %%v in (`node -e "console.log(require('./electron-app/package.json').version)"`) do set "CURRENT_VER=%%v"
echo Current Desktop Version: v!CURRENT_VER!
set "NEW_VER="
set /p "NEW_VER=Enter new version (e.g. 1.0.1, or press ENTER to keep !CURRENT_VER!): "

if defined NEW_VER (
  set "NEW_VER=!NEW_VER: =!"
  if /i "!NEW_VER:~0,1!"=="v" set "NEW_VER=!NEW_VER:~1!"
  node -e "const fs=require('fs');const v=(process.env.NEW_VER||'').trim();if(!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(v)){console.error('[ERROR] Invalid version format:',v);process.exit(1);}for(const p of ['./electron-app/package.json','./electron-app/desktop-release.config.json']){const j=JSON.parse(fs.readFileSync(p,'utf8'));j.version=v;fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');}"
  if errorlevel 1 (
    echo [ERROR] Version must follow X.Y.Z format, for example 1.0.1
    pause
    exit /b 1
  )
  set "CURRENT_VER=!NEW_VER!"
  echo Updated Desktop Version to v!CURRENT_VER!
)

echo.
echo [1/4] Installing root dependencies and building web dist...
call npm install
if errorlevel 1 (
  echo [ERROR] Root npm install failed.
  pause
  exit /b 1
)

call npm run build
if errorlevel 1 (
  echo [ERROR] Vite production build failed.
  pause
  exit /b 1
)

echo.
echo [2/4] Copying fresh dist/ into electron-app/app-dist/...
if exist "electron-app\app-dist" rmdir /s /q "electron-app\app-dist"
xcopy "dist" "electron-app\app-dist\" /E /I /Y >nul
if errorlevel 1 (
  echo [ERROR] Failed to copy dist/ into electron-app/app-dist/.
  pause
  exit /b 1
)

echo.
echo [3/4] Installing electron-app desktop dependencies...
pushd electron-app
call npm install
if errorlevel 1 (
  popd
  echo [ERROR] electron-app npm install failed.
  pause
  exit /b 1
)

echo.
echo [4/4] Building Windows Setup Installer and Portable EXE...
call npm run build:win
if errorlevel 1 (
  popd
  echo [ERROR] Electron Builder failed.
  pause
  exit /b 1
)
popd

set "REL_DIR=electron-app\release"
set "SETUP_EXE=QUICK-BILL-Setup-!CURRENT_VER!.exe"
set "PORTABLE_EXE=QUICK-BILL-Portable-!CURRENT_VER!.exe"
set "LATEST_YML=latest.yml"
set "MISSING=0"

echo.
echo Verifying output files in %REL_DIR%\ ...
if exist "%REL_DIR%\%LATEST_YML%" (
  echo   [OK] %LATEST_YML%
) else (
  echo   [MISSING] %LATEST_YML%
  set "MISSING=1"
)
if exist "%REL_DIR%\%PORTABLE_EXE%" (
  echo   [OK] %PORTABLE_EXE%
) else (
  echo   [MISSING] %PORTABLE_EXE%
  set "MISSING=1"
)
if exist "%REL_DIR%\%SETUP_EXE%" (
  echo   [OK] %SETUP_EXE%
) else (
  echo   [MISSING] %SETUP_EXE%
  set "MISSING=1"
)

if "!MISSING!"=="1" (
  echo.
  echo [WARN] One or more expected release files were not found in %REL_DIR%\.
  pause
  exit /b 1
)

echo.
echo ==============================================================
echo   BUILD COMPLETE! Version: v!CURRENT_VER!
echo   Output folder: %REL_DIR%\
echo.
echo   NEXT STEP - Publish on GitHub Releases:
echo   1. Open: https://github.com/gdrasel04-droid/quick-line-phone-main1/releases/new
echo   2. Tag version: v!CURRENT_VER!
echo   3. Upload ALL 3 files from %REL_DIR%\:
echo      - %LATEST_YML%
echo      - %PORTABLE_EXE%
echo      - %SETUP_EXE%
echo   4. Click "Publish release"
echo ==============================================================
echo.
pause
