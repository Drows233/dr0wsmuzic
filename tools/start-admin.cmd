@echo off
rem dr0ws - open the admin console (starts the local server if needed)
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0open-admin.ps1"
