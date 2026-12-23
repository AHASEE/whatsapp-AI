
@echo off
title WhatsApp Chrome

set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"

if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"

if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if not exist "%CHROME%" (
    echo Chrome executable nahi mila.
    pause
    exit /b 1
)

start "" "%CHROME%" --remote-debugging-port=9222 --user-data-dir="%~dp0wa-profile" https://web.whatsapp.com

echo Chrome starting...
pause
