@echo off
cd /d "%~dp0"
title LMU Lap Time Analyzer

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

rem npm writes this file last, so an interrupted install runs again.
if not exist "node_modules\.package-lock.json" (
  echo First start: installing the app. This takes about a minute.
  call npm install
  if errorlevel 1 (
    echo The install failed. The messages above say why.
    pause
    exit /b 1
  )
)

rem launch-release.bat passes "release": the built app, without Vite or file watching.
if "%~1"=="release" (
  echo Starting LMU Lap Time Analyzer. The browser opens when it is ready.
  node tools\release\launchRelease.mjs
  if errorlevel 1 pause
  exit /b
)

echo Starting LMU Lap Time Analyzer in dev mode. The browser opens when it is ready.
rem vite.config.ts opens the browser once the page can load.
set LMU_OPEN_BROWSER=1
call npm run dev
if errorlevel 1 pause
