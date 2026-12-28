@echo off
rem Starts Sirdar Studio on this computer and opens it in your browser.
pushd "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "server.ps1" %*
if errorlevel 1 pause
popd
