@echo off
rem Doble clic para instalar y abrir Monoficina.
title Monoficina
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\windows.ps1"
if errorlevel 1 pause
