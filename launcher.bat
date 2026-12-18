@echo off
chcp 65001 >nul
cd /d "%~dp0"

if exist "%~dp0.venv\Scripts\pythonw.exe" (
  start "" "%~dp0.venv\Scripts\pythonw.exe" "%~dp0launcher.py"
) else if exist "%~dp0.venv\Scripts\python.exe" (
  start "" "%~dp0.venv\Scripts\python.exe" "%~dp0launcher.py"
) else (
  echo Не найдено виртуальное окружение .venv
  echo Установите зависимости: python -m venv .venv ^&^& .venv\Scripts\pip install -r requirements-dev.txt
  pause
)
