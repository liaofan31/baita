@echo off
setlocal
cd /d "%~dp0"

set "NODE=C:\Users\Administrator\.workbuddy\binaries\node\versions\22.22.2-6\node.exe"
set "NPM=C:\Users\Administrator\.workbuddy\binaries\node\versions\22.22.2-6\npm.cmd"
if not exist "%NODE%" set "NODE=node"
if not exist "%NPM%" set "NPM=npm.cmd"

if not exist "node_modules\vite\bin\vite.js" (
    echo Installing project dependencies...
    call "%NPM%" install
    if errorlevel 1 (
        echo Dependency installation failed.
        pause
        exit /b 1
    )
)

curl.exe --silent --fail --max-time 2 "http://127.0.0.1:5189/" >nul 2>&1
if errorlevel 1 (
    start "Tidewater Server" /min "%NODE%" "%CD%\node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 5189 --strictPort
)

for /l %%i in (1,1,20) do (
    curl.exe --silent --fail --max-time 2 "http://127.0.0.1:5189/" >nul 2>&1 && goto open_browser
    timeout /t 1 /nobreak >nul
)

echo The server did not respond in time.
pause
exit /b 1

:open_browser
start "" "http://127.0.0.1:5189/"
endlocal
