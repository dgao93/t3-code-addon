@echo off
chcp 65001 >nul
title Update T3 add-on
set "PY="
if exist "%~dp0python.txt" set /p PY=<"%~dp0python.txt"
if not defined PY goto missing
if not exist "%PY%" goto missing
"%PY%" -I -B "%~dp0update_t3_addon.py" %*
set "END=%ERRORLEVEL%"
echo.
pause
exit /b %END%
:missing
echo Python is missing on this PC, so nothing was changed. Open "Set up T3 add-on" again.
echo.
pause
exit /b 1
