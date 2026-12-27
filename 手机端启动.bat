@echo off
chcp 65001 >nul
cd /d "%~dp0"
python "%~dp0start_mobile.py"
if errorlevel 1 (
  echo.
  echo 启动失败，请确认系统已安装 Python 并在 PATH 中。
  pause
)
