@echo off
setlocal EnableExtensions
title Resume Filter System - export

rem ===================================================================
rem  Resume Filter System - export for moving to a new PC
rem
rem    export.bat            app + data (database and settings)
rem    export.bat --no-data  app only (new PC starts with an empty database)
rem    export.bat --no-zip   don't create the .zip
rem
rem  Writes export\Resume Filter System\ and a .zip of it. Copy either to
rem  the new PC and run start.bat there: it sets up the app and imports
rem  the data. The real work is in scripts\export.mjs.
rem ===================================================================

pushd "%~dp0" 2>nul
if errorlevel 1 (
  echo ERROR: Cannot open the folder "%~dp0".
  goto :fail
)

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js was not found. Run start.bat once first, it installs Node.js.
  goto :fail
)

node --disable-warning=ExperimentalWarning "scripts\export.mjs" %*
if errorlevel 1 goto :fail

echo.
pause
popd
endlocal
exit /b 0

:fail
echo.
echo The export did not complete. Read the message above, then try again.
pause
popd 2>nul
endlocal
exit /b 1
