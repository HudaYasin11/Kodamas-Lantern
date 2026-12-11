"""Immutable map and wave data shared by all sessions."""

from dataclasses import dataclass

from .config import BALANCE

Tile = tuple[int, int]


@dataclass(frozen=True)
class Level:
    """Static terrain, build sites, endpoints, and ordered enemy scripts."""

    name: str
    terrain: tuple[str, ...]
    start: Tile
    goal: Tile
    buildable: tuple[Tile, ...]
    mood: str
    starting_essence: int
    waves: tuple[tuple[str, ...], ...]


def _level(
    name: str, rows: tuple[str, ...], start: Tile, goal: Tile,
    mood: str, essence: int, scripts: tuple[str, ...],
) -> Level:
    """Decode compact map and wave notation into immutable level data."""
    names = {"s": "soot_skitterer", "w": "wisp_phantom", "g": "blight_golem"}
    sites = tuple(
        (x, y) for y, row in enumerate(rows) for x, symbol in enumerate(row)
        if symbol == "b"
    )
    return Level(name, rows, start, goal, sites, mood, essence,
                 tuple(tuple(names[symbol] for symbol in wave) for wave in scripts))


LEVELS = {
    1: _level(
        "Twilight Clearing",
        (
            "bbbbbbbbbbbbbbbb",
            "bbbbbbbbbbbbbbbb",
            "bbb~~bbbbbbbbbbb",
            "bbb~~bbbbbbbbbbb",
            "bbbbbbbbbbbbbbbb",
            ".bbbbbbbbbbbbbb.",
            "bbbbbbbbbbbbbbbb",
            "bbbbbbbbbbb~~bbb",
            "bbbbbbbbbbb~~bbb",
            "bbbbbbbbbbbbbbbb",
        ),
        (0, 5), (15, 5), "clearing", BALANCE["starting_essence"][0],
        ("ssss", "sssss", "ssssss", "sssswss", "sswssws"),
    ),
    2: _level(
        "The Mossy Marsh",
        (
            "bbbbbbbbbbbbbbbb",
            "bbb#bbbbbbbbbbbb",
            ".bb#bbbbbbbbbbbb",
            "bbbbb~~~~~~bbbbb",
            "bbbbb~~~~~~b#bbb",
            "bbbbb~~~~~~b#bbb",
            "bbbbb~~~~~~bbbbb",
            "bbbbbbbbbbbbbbb.",
            "bbbb#bbbbbbbbbbb",
            "bbbb#bbbbbbbbbbb",
        ),
        (0, 2), (15, 7), "marsh", BALANCE["starting_essence"][1],
        ("sswss", "swssws", "wwswsws", "sswwwssw", "wwwswwwsssww", "swsswwwgssww", "wwsswwgwwssww"),
    ),
    3: _level(
        "Heart-Tree Siege",
        (
            "################",
            "################",
            "######..b#######",
            "##b.....b..b####",
            ".b...##b.......#",
            "....b####b.b#...",
            "###b.......##..#",
            "###########b...#",
            "#############b..",
            "################",
        ),
        (0, 4), (15, 8), "siege", BALANCE["starting_essence"][2],
        ("ssswwwss", "sswwwwssss", "wwwwsswwwwss", "ssswwwwsswwww", "wwwwsswwwwsswww",
         "ssgwwwwsswwwwss", "wwwwssgwwwwsswww", "swwwwgwwwwgsssswww", "sswwwwsswwwwsswwwwg"),
    ),
}

