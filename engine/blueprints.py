"""Immutable unit blueprints indexed by the custom chained hash table."""

from dataclasses import dataclass

from dsa_core import ChainedHashTable

from .config import BALANCE


@dataclass(frozen=True)
class TowerBlueprint:
    """Tower prices, shot attributes, and targeting policy."""

    cost: int
    damage: int
    range: float
    shots_per_second: float
    slow_percent: float
    slow_seconds: float
    targets_hp: bool


@dataclass(frozen=True)
class EnemyBlueprint:
    """Enemy combat and movement attributes."""

    hp: int
    defense: int
    speed: float
    essence_reward: int


def build_blueprints() -> ChainedHashTable:
    """Build a fresh registry so sessions can tune independently."""
    registry = ChainedHashTable()
    for key, values in BALANCE["towers"].items():
        registry.put(key, TowerBlueprint(*values, targets_hp=key == "ember_brazier"))
    for key, values in BALANCE["enemies"].items():
        registry.put(key, EnemyBlueprint(*values))
    return registry

