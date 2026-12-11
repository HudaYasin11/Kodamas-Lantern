"""Bundle the static game and local Python runtime into a Windows folder."""

from pathlib import Path
import subprocess
import sys


def main() -> None:
    if sys.platform != "win32":
        raise SystemExit("Build this Windows package on Windows.")
    root = Path(__file__).resolve().parents[1]
    for script in ["fetch_pyodide.py", "build_manifest.py"]:
        subprocess.run([sys.executable, "tools/" + script], cwd=root, check=True)
    command = [sys.executable, "-m", "PyInstaller", "--onedir", "--windowed",
               "--name", "KodamasLantern", "--collect-all", "webview"]
    for folder in ["web", "engine", "dsa_core"]:
        command.extend(["--add-data", f"{folder}:{folder}"])
    subprocess.run(command + ["tools/desktop_app.py"], cwd=root, check=True)


if __name__ == "__main__":
    main()
