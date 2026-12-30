@echo off
chcp 65001 >nul
title Remove T3 add-on
if not exist "%~dp0files\start.ps1" goto missing
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0files\start.ps1" -Remove
set "END=%ERRORLEVEL%"
echo.
pause
exit /b %END%
:missing
echo This folder is not complete. Copy the whole setup folder to this PC, then open this file from there.
echo.
pause
exit /b 1
