@echo off
setlocal enabledelayedexpansion
title QUICK BILL — Build Windows Setup & Portable EXE

echo ==============================================================
echo   QUICK BILL Desktop App Builder (Setup + Portable EXE)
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

for /f "usebackq delims=" %%v in (`node -e "console.log(require('./electron-app/package.json').version)"`) do set CURRENT_VER=%%v
echo Current Desktop Version: v%CURRENT_VER%
set /p NEW_VER=Enter new version (or press ENTER to keep %CURRENT_VER%): 
if not "%NEW_VER%"=="" (
  node -e "const fs=require('fs'); const p='./electron-app/package.json'; const j=JSON.parse(fs.readFileSync(p,'utf8')); j.version='%NEW_VER%'; fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n'); const c='./electron-app/desktop-release.config.json'; const cj=JSON.parse(fs.readFileSync(c,'utf8')); cj.version='%NEW_VER%'; fs.writeFileSync(c,JSON.stringify(cj,null,2)+'\n');"
  set CURRENT_VER=%NEW_VER%
  echo Updated Desktop Version to v%CURRENT_VER%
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
echo [4/4] Building Windows Setup Installer & Portable EXE (with Quick Bill icon)...
call npm run build:win
if errorlevel 1 (
  popd
  echo [ERROR] Electron Builder failed.
  pause
  exit /b 1
)
popd

echo.
echo ==============================================================
echo   BUILD COMPLETE! Version: v%CURRENT_VER%
echo   Output files in: electron-app\release\
echo     - QUICK-BILL-Setup-%CURRENT_VER%.exe  (Next - Next Installer + Auto-Update)
echo     - QUICK-BILL-Portable-%CURRENT_VER%.exe (Portable Single EXE)
echo     - latest.yml (Upload together with Setup EXE to GitHub Releases)
echo ==============================================================
echo.
pause
