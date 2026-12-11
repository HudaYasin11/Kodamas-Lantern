@echo off
setlocal
cd /d "%~dp0"
set "PYTHON=py -3"
%PYTHON% -c "import sys; sys.exit(sys.version_info < (3,11))" >nul 2>&1
if not errorlevel 1 goto ready
set "PYTHON=python"
%PYTHON% -c "import sys; sys.exit(sys.version_info < (3,11))" >nul 2>&1
if errorlevel 1 goto missing
:ready
%PYTHON% tools\fetch_pyodide.py || goto failed
%PYTHON% tools\build_manifest.py || goto failed
%PYTHON% tools\open_browser.py || goto failed
exit /b 0
:missing
echo Install Python 3.11 or newer, then run this launcher again.
:failed
pause
exit /b 1
