@echo off
REM Start the ticketing system (API + web) on Windows.
cd /d "%~dp0"
echo Starting Ticketing System (API :4000 + Web :5173)...
call npm run dev:all
