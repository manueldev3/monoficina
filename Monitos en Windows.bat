@echo off
rem Doble clic para instalar y abrir Monitos.
title Monitos
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\windows.ps1"
if errorlevel 1 pause
