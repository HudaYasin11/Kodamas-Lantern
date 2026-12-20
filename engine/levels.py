"""Immutable map and wave data loaded from web/assets/maps/maps.json."""

from dataclasses import dataclass
import json
from pathlib import Path

from .config import BALANCE

Tile = tuple[int, int]
WallPlacement = tuple[int, int, str]
MAPS_PATH = Path(__file__).resolve().parents[1] / "web" / "assets" / "maps" / "maps.json"


@dataclass(frozen=True)
class Level:
    """Static terrain, walls, build sites, endpoints, and ordered enemy scripts."""

    name: str
    terrain: tuple[str, ...]
    start: Tile
    goal: Tile
    buildable: tuple[Tile, ...]
    walls: tuple[WallPlacement, ...]
    mood: str
    starting_essence: int
    waves: tuple[tuple[str, ...], ...]


def _load_maps() -> dict[str, dict]:
    """Load the authored round grids, walls, and endpoints from maps.json."""
    return json.loads(MAPS_PATH.read_text(encoding="utf-8"))


def _level(
    name: str, map_data: dict,
    mood: str, essence: int, scripts: tuple[str, ...],
) -> Level:
    """Decode map JSON and compact wave notation into immutable level data."""
    names = {"s": "soot_skitterer", "w": "wisp_phantom", "g": "blight_golem"}
    rows = tuple(map_data["grid"])
    start = (int(map_data["start"][0]), int(map_data["start"][1]))
    goal = (int(map_data["goal"][0]), int(map_data["goal"][1]))
    walls = tuple(
        (int(wall["col"]), int(wall["row"]), str(wall["sprite"]))
        for wall in map_data.get("walls", ())
    )
    wall_coords = {(col, row) for col, row, _ in walls}
    sites = tuple(
        (x, y) for y, row in enumerate(rows) for x, symbol in enumerate(row)
        if symbol == "." and (x, y) not in wall_coords
    )
    return Level(
        name, rows, start, goal, sites, walls, mood, essence,
        tuple(tuple(names[symbol] for symbol in wave) for wave in scripts),
    )


_MAPS = _load_maps()

LEVELS = {
    1: _level(
        "Twilight Clearing",
        _MAPS["round1"],
        "clearing",
        BALANCE["starting_essence"][0],
        ("ssssss", "sswssswsss", "swsswsswsswsswss"),
    ),
    2: _level(
        "The Mossy Marsh",
        _MAPS["round2"],
        "marsh",
        BALANCE["starting_essence"][1],
        ("sswss", "wwswsws", "wwwswwwsssww", "swsswwwgssww", "wwsswwgwwssww"),
    ),
    3: _level(
        "Heart-Tree Siege",
        _MAPS["round3"],
        "siege",
        BALANCE["starting_essence"][2],
        ("ssswwwss", "wwwwsswwwwss", "ssgwwwwsswwwwss", "wwwwssgwwwwsswww",
         "swwwwgwwwwgsssswww", "sswwwwsswwwwsswwwws", "wwwwssgwwwwsswwwwg"),
    ),
}
