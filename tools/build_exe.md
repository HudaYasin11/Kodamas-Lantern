# Optional Windows desktop package

Use the browser launcher for the assessed demo. The optional executable opens the same local Pyodide game inside Microsoft Edge WebView2. Prepare a Windows PC with Python 3.11+ and the WebView2 Evergreen Runtime installed.

From the project root in PowerShell, build in an isolated environment. Installing the packaging dependencies requires internet once.

```powershell
python -m venv .desktop-env
.\.desktop-env\Scripts\python -m pip install "pyinstaller>=6,<7" pywebview
.\.desktop-env\Scripts\python tools\build_exe.py
.\dist\KodamasLantern\KodamasLantern.exe
```

Copy the **entire** dist/KodamasLantern folder to the presentation laptop. Keep the executable beside its supporting files. Disconnect Wi-Fi, launch the executable, skip the intro, place and undo a tower, and start a wave. Close the window to stop its loopback server. Each launch uses a free port, so browser-origin preferences and campaign unlocks can differ between desktop sessions. The browser launcher uses a stable origin for the campaign.

[pywebview packaging guide](https://pywebview.flowrl.com/guide/freezing) · [PyInstaller command options](https://pyinstaller.org/en/stable/usage.html)
