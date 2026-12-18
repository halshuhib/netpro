@echo off
setlocal
title NetPro v2.0.0 - Local Agent
cd /d "%~dp0"
echo ============================================================
echo  NetPro v2.0.0 - Local Agent launcher
echo  This window will NOT disappear on error.
echo  Arabic help is in the NetPro page and README.
echo ============================================================
if not exist "agent\netpro_agent.py" goto missing
if not exist "index.html" goto missing
py -3 --version >nul 2>nul
if not errorlevel 1 goto run_py
python --version >nul 2>nul
if not errorlevel 1 goto run_python
echo [ERROR] Python 3 was not found on this PC.
echo Install Python 3 from python.org, tick "Add python.exe to PATH", then retry.
goto end
:missing
echo [ERROR] Package files are missing. Extract the full ZIP to a new folder and retry.
goto end
:run_py
py -3 "agent\netpro_agent.py"
goto after
:run_python
python "agent\netpro_agent.py"
:after
echo.
echo NetPro agent stopped. Press any key to close this window.
:end
pause >nul
endlocal
