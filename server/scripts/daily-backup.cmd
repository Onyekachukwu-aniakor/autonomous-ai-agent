@echo off
rem Started once a day by Windows Task Scheduler. See "Backups" in README.md.
cd /d "%~dp0.."
set "LOG=%USERPROFILE%\Delivery Agent Backups\backup-log.txt"
echo %date% %time% >> "%LOG%"
node scripts\backup.js save >> "%LOG%" 2>&1
exit /b %errorlevel%
