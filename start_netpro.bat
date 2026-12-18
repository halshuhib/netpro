@echo off
setlocal EnableExtensions
chcp 65001 >nul
title NetPro v1.4.4 - Local Agent
cd /d "%~dp0"
set "LOG=%~dp0netpro-diagnostic.log"
set "FAIL_MSG="
set "PORT=8765"

>>"%LOG%" echo ============================================================
>>"%LOG%" echo NetPro diagnostic %DATE% %TIME%
>>"%LOG%" echo folder=%~dp0
>>"%LOG%" echo تقرير تشخيص نت برو: فحص الملفات وبايثون والمنفذ فقط، دون كلمة مرور أو رمز اقتران.
echo ============================================
echo   NetPro v1.4.4 - Local Agent launcher
echo   This window will NOT disappear on error.
echo   Arabic help is in the NetPro page and README.
echo   Diagnostic report: netpro-diagnostic.log
echo ============================================
echo.

rem ---- 1) Check package files ----
call :check_file netpro_agent.py
if errorlevel 1 goto :fail
call :check_file home_network_system.html
if errorlevel 1 goto :fail

rem ---- 2) Check a real Python 3 (not the Microsoft Store shortcut) ----
set "PY_CMD="
set "PY_VER="
for /f "delims=" %%V in ('py -3 --version 2^>nul') do set "PY_VER=%%V"
echo %PY_VER%| findstr /B /C:"Python 3." >nul
if not errorlevel 1 set "PY_CMD=py -3"
if defined PY_CMD goto :python_ok
set "PY_VER="
for /f "delims=" %%V in ('python --version 2^>nul') do set "PY_VER=%%V"
echo %PY_VER%| findstr /B /C:"Python 3." >nul
if not errorlevel 1 set "PY_CMD=python"
if defined PY_CMD goto :python_ok
echo [ERROR] No working Python 3 found on this PC.
echo If the Microsoft Store opened, that is only a shortcut, not Python.
echo Fix: install Python 3 from python.org, enable "Add python.exe to PATH", then run this file again.
>>"%LOG%" echo python=NOT_FOUND
>>"%LOG%" echo لم يتم العثور على بايثون 3 يعمل فعليا على هذا الجهاز.
set "FAIL_MSG=Python 3 is not installed or not on PATH."
goto :fail

:python_ok
echo [OK] Found %PY_VER% via: %PY_CMD%
>>"%LOG%" echo python_cmd=%PY_CMD%
>>"%LOG%" echo python_version=%PY_VER%
for /f "delims=" %%P in ('where py 2^>nul') do >>"%LOG%" echo where_py=%%P
for /f "delims=" %%P in ('where python 2^>nul') do >>"%LOG%" echo where_python=%%P

rem ---- 3) Check port 8765 and identify who holds it (never kill anything) ----
set "CHECK="
set "PREV_VER="
for /f "tokens=1,2" %%A in ('%PY_CMD% -u "%~dp0netpro_agent.py" --check-port 8765') do (
  set "CHECK=%%A"
  set "PREV_VER=%%B"
)
>>"%LOG%" echo port_8765_check=%CHECK% %PREV_VER%
if "%CHECK%"=="FREE" goto :port_free
if "%CHECK%"=="OTHER" goto :port_other
if "%CHECK%"=="NETPRO" goto :port_netpro
echo [ERROR] Could not check port 8765.
set "FAIL_MSG=Port check failed unexpectedly."
goto :fail

:port_free
echo [OK] Port 8765 is free.
>>"%LOG%" echo port_8765=FREE
goto :run_agent

:port_other
echo [NOTE] Port 8765 is used by another program (not NetPro).
echo Nothing was stopped. NetPro will use an alternate port automatically.
>>"%LOG%" echo port_8765=OTHER_PROGRAM
>>"%LOG%" echo المنفذ 8765 مشغول ببرنامج آخر، وسيستخدم نت برو منفذا بديلا تلقائيا دون إيقاف أي عملية.
goto :alternate_port

:port_netpro
>>"%LOG%" echo port_8765=PREVIOUS_NETPRO version=%PREV_VER%
>>"%LOG%" echo المنفذ 8765 مشغول بوسيط نت برو سابق، وسيختار المستخدم إيقافه بأمان أو إعادة استخدامه أو منفذا بديلا.
set "TRIES=0"
:menu
echo.
echo [NOTE] A previous NetPro agent v%PREV_VER% is already running on port 8765.
echo   [1] Stop it safely and start fresh here (recommended)
echo   [2] Reuse it: open the page only (pairing code is in its window)
echo   [3] Start this copy on an alternate port (both keep running)
echo   [4] Cancel
if not "%PREV_VER%"=="1.4.2" if not "%PREV_VER%"=="1.4.3" if not "%PREV_VER%"=="1.4.4" echo Note: this older agent may refuse safe stop; then choose 3 or close its window.
set "CHOICE="
set /p "CHOICE=Type 1, 2, 3 or 4 then press Enter: "
if "%CHOICE%"=="1" goto :stop_previous
if "%CHOICE%"=="2" goto :reuse_previous
if "%CHOICE%"=="3" goto :alternate_port
if "%CHOICE%"=="4" goto :cancelled
set /a TRIES+=1
if %TRIES% GEQ 3 goto :cancelled
echo Please type only 1, 2, 3 or 4.
goto :menu

:stop_previous
echo Stopping the previous NetPro agent safely...
set "STOP_RESULT="
for /f "tokens=1" %%A in ('%PY_CMD% -u "%~dp0netpro_agent.py" --stop-port 8765') do set "STOP_RESULT=%%A"
>>"%LOG%" echo stop_previous=%STOP_RESULT%
if "%STOP_RESULT%"=="STOPPED" goto :stopped_ok
echo [ERROR] The previous agent did not stop. Nothing was forced or killed.
echo Close its window yourself, or run this file again and choose 3 for an alternate port.
set "FAIL_MSG=Previous NetPro agent did not stop safely."
goto :fail
:stopped_ok
echo [OK] Previous agent stopped. Port 8765 is free now.
>>"%LOG%" echo أوقف وسيط نت برو السابق بأمان وتحرر المنفذ 8765.
set "PORT=8765"
goto :run_agent

:reuse_previous
echo Opening the NetPro page for the agent already running on port 8765.
echo Enter the pairing code shown in that agent window.
echo If the code expired (5 minutes), run this file again and choose 1.
>>"%LOG%" echo reuse_previous=1
start "" "http://127.0.0.1:8765/?agentPort=8765"
echo Press any key to close this launcher window. The agent keeps running.
pause >nul
exit /b 0

:alternate_port
set "ALT_PORT="
for /f "tokens=1" %%A in ('%PY_CMD% -u "%~dp0netpro_agent.py" --find-free-port 8766') do set "ALT_PORT=%%A"
if "%ALT_PORT%"=="NONE" goto :no_alternate
if not defined ALT_PORT goto :no_alternate
set "PORT=%ALT_PORT%"
echo [OK] Using alternate port %PORT%. The page will open on that port.
>>"%LOG%" echo alternate_port=%PORT%
goto :run_agent
:no_alternate
echo [ERROR] No free alternate port found near 8765.
set "FAIL_MSG=No free alternate port found."
goto :fail

:cancelled
echo Cancelled. Nothing was started or stopped.
>>"%LOG%" echo result=CANCELLED
echo Press any key to close.
pause >nul
exit /b 0

rem ---- 4) Run the agent in this same window; it opens the page itself ----
:run_agent
echo.
echo Starting the agent on port %PORT% in this window.
echo The one-time pairing code will appear below. Type it in the page.
echo Do not share the code. Keep this window open while testing.
echo Stop the agent from the page button, or press Ctrl+C here.
echo.
>>"%LOG%" echo agent_port=%PORT%
>>"%LOG%" echo agent_starting=1
%PY_CMD% -u "%~dp0netpro_agent.py" --port %PORT% --open-ui
set "AGENT_EXIT=%ERRORLEVEL%"
>>"%LOG%" echo agent_exit_code=%AGENT_EXIT%
echo.
echo Agent stopped (exit code %AGENT_EXIT%).
if not "%AGENT_EXIT%"=="0" echo [NOTE] The agent stopped with an error. Read the line above, and send netpro-diagnostic.log without any pairing code.
echo Press any key to close this window.
pause >nul
exit /b %AGENT_EXIT%

:fail
echo.
echo [STOPPED] %FAIL_MSG%
echo Diagnostic report saved to: %LOG%
echo Send a photo of this window or the report file, without modem password or pairing code.
>>"%LOG%" echo result=FAIL
>>"%LOG%" echo fail_reason=%FAIL_MSG%
>>"%LOG%" echo توقف التشغيل؛ راجع سبب الفشل أعلاه وأرسل التقرير دون كلمة مرور أو رمز اقتران.
echo Press any key to close.
pause >nul
exit /b 1

:check_file
if exist "%~dp0%~1" goto :check_file_ok
echo [ERROR] Missing package file: %~1
echo Fix: unzip the whole package into a new folder and run this file from inside it.
>>"%LOG%" echo file_%~1=MISSING
set "FAIL_MSG=Missing package file: %~1"
exit /b 1
:check_file_ok
for %%S in ("%~dp0%~1") do >>"%LOG%" echo file_%~1=present size=%%~zS
echo [OK] Found file %~1
exit /b 0
