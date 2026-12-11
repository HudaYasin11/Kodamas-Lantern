"""Pure-Python custom data structures for *Kodama's Lantern: Shrine Defense*.

Exports every custom structure, algorithm, and exception without importing
any UI, web, or standard-library container shortcut modules.
"""

from __future__ import annotations

from .exceptions import (
    DSACoreError,
    EmptyStructureError,
    InvalidActionError,
    KeyNotFoundError,
)
from .graph import (
    TILE_BLOCKED,
    TILE_GRASS,
    TILE_SWAMP,
    AStarResult,
    WeightedGridGraph,
    astar_shortest_path,
    bfs_can_reach_goal,
    try_place_blocker,
)
from .hash_table import ChainedHashTable, HashNode
from .heap import Leaderboard, MaxHeap, MinHeap
from .linear import ActionRecord, ActionStack, LinkedStack, Node, WaveQueue
from .trees import BuffSummary, NarySkillTree, SkillNode, build_default_skill_tree

__all__ = [
    "DSACoreError",
    "EmptyStructureError",
    "InvalidActionError",
    "KeyNotFoundError",
    "Node",
    "LinkedStack",
    "ActionRecord",
    "ActionStack",
    "WaveQueue",
    "MinHeap",
    "MaxHeap",
    "Leaderboard",
    "TILE_GRASS",
    "TILE_SWAMP",
    "TILE_BLOCKED",
    "AStarResult",
    "WeightedGridGraph",
    "bfs_can_reach_goal",
    "astar_shortest_path",
    "try_place_blocker",
    "BuffSummary",
    "SkillNode",
    "NarySkillTree",
    "build_default_skill_tree",
    "HashNode",
    "ChainedHashTable",
]
