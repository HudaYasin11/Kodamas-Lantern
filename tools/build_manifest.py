"""List the real engine and DSA source files for browser installation."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    sources = sorted(
        source.relative_to(ROOT).as_posix()
        for directory in ("dsa_core", "engine")
        for source in (ROOT / directory).rglob("*.py")
    )
    sources.append("web/assets/maps/maps.json")
    output = ROOT / "web" / "python-manifest.json"
    output.write_text(json.dumps(sources, indent=2) + "\n", encoding="utf-8")
    print(f"Manifest: {len(sources)} Python files")


if __name__ == "__main__":
    main()

