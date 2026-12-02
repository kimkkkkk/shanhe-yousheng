@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
  node "db-users.mjs" %*
  echo.
  pause
  exit /b %errorlevel%
)

set "DSH_NODE=%LOCALAPPDATA%\dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if exist "%DSH_NODE%" (
  "%DSH_NODE%" "db-users.mjs" %*
  echo.
  pause
  exit /b %errorlevel%
)

echo Node.js 24+ not found.
pause
exit /b 1
