@echo off
setlocal
cd /d "%~dp0"
node -e "if(Number(process.versions.node.split('.')[0])<24)process.exit(1)" >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 or newer, then run this launcher again.
  pause
  exit /b 1
)
if not exist "node_modules" (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run build
if errorlevel 1 goto failed
echo.
echo Open http://127.0.0.1:4310 in your browser.
echo Keep this window open while using Aushadh. Press Ctrl+C to stop.
call npm start
exit /b %errorlevel%
:failed
echo Setup failed. Read the error above and the README troubleshooting notes.
pause
exit /b 1
