@echo off
rem Golden-Empire: adds the Excel tool buttons (macros, Tools tab, Sim Results tab)
rem to math\GoldenEmpire.xlsx and saves it as math\GoldenEmpire.xlsm. Safe to run again
rem later: it then refreshes the macros in GoldenEmpire.xlsm.
title Golden-Empire - Install Excel Tools
cd /d "%~dp0"
echo.
echo  This adds the Excel tool buttons to the math workbook.
echo  Save your work and CLOSE EXCEL before continuing.
echo.
pause
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\excel\install-excel-tools.ps1"
echo.
pause
