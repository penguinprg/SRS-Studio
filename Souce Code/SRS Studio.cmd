@echo off
powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0Start-SRS-Studio.ps1"
exit /b %errorlevel%
