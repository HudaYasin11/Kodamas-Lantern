"""Install the pinned Pyodide runtime locally without third-party dependencies."""

from pathlib import Path
from shutil import copyfileobj
from urllib.request import urlopen

VERSION = "0.27.7"
BASE_URL = f"https://cdn.jsdelivr.net/pyodide/v{VERSION}/full"
FILES = ("pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm",
         "python_stdlib.zip", "pyodide-lock.json")
DESTINATION = Path(__file__).resolve().parents[1] / "web/vendor/pyodide"


def main() -> None:
    DESTINATION.mkdir(parents=True, exist_ok=True)
    marker = DESTINATION / ".version"
    same_version = marker.exists() and marker.read_text(encoding="ascii").strip() == VERSION
    for name in FILES:
        destination = DESTINATION / name
        if same_version and destination.is_file() and destination.stat().st_size:
            print(f"Present: {name}", flush=True)
            continue
        temporary = destination.with_suffix(destination.suffix + ".part")
        print(f"Downloading {name}", flush=True)
        try:
            with urlopen(f"{BASE_URL}/{name}", timeout=60) as response, temporary.open("wb") as output:
                copyfileobj(response, output)
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)
    marker.write_text(VERSION + "\n", encoding="ascii")
    print(f"Pyodide {VERSION} ready in {DESTINATION}")


if __name__ == "__main__":
    main()

