@echo off
setlocal EnableExtensions
title Resume Filter System

rem ===================================================================
rem  Resume Filter System - one-click launcher
rem
rem    start.bat              set up on first run, then launch the app
rem    start.bat --setup      redo the whole setup (repair)
rem    start.bat --no-launch  set up / rebuild only
rem    start.bat --no-browser launch, but don't open the applicant portal in the browser
rem
rem  First run: installs Node.js if missing (via winget), installs npm
rem  dependencies and builds the app. Later runs skip what is already
rem  done and just launch. The real work is in scripts\launcher.mjs.
rem ===================================================================

rem pushd (not cd) so this also works from a network share (\\server\...).
pushd "%~dp0" 2>nul
if errorlevel 1 (
  echo ERROR: Cannot open the folder "%~dp0".
  goto :fail
)

if not exist "package.json" (
  echo ERROR: package.json not found. start.bat must stay in the Resume Filter System folder.
  goto :fail
)

call :find_node
if not defined NODE_OK (
  echo Node.js was not found. It is required to set up and run the system.
  where winget >nul 2>nul
  if errorlevel 1 goto :no_node
  echo Installing Node.js LTS with winget. Accept any Windows prompt that appears...
  winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
  rem The new install is not on this window's PATH yet, so add the default location.
  set "PATH=%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%PATH%"
  call :find_node
  if not defined NODE_OK goto :no_node
)

node "scripts\launcher.mjs" %*
if errorlevel 1 goto :fail

popd
endlocal
exit /b 0

:find_node
set "NODE_OK="
where node >nul 2>nul && set "NODE_OK=1"
exit /b 0

:no_node
echo.
echo ERROR: Node.js could not be installed automatically.
echo   1. Download and install the LTS version from https://nodejs.org
echo   2. Close this window and run start.bat again.
goto :fail

:fail
echo.
echo Setup or launch did not complete. Read the message above, fix it, then run start.bat again.
pause
popd 2>nul
endlocal
exit /b 1
