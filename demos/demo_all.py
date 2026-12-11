"""Step-by-step interactive console walkthrough of every structure in dsa_core.

Run from the repository root:
    python demos/demo_all.py
"""

from __future__ import annotations

import pathlib
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from dsa_core import (
    TILE_BLOCKED,
    TILE_SWAMP,
    ActionRecord,
    ActionStack,
    ChainedHashTable,
    InvalidActionError,
    Leaderboard,
    MaxHeap,
    MinHeap,
    SkillNode,
    WaveQueue,
    WeightedGridGraph,
    astar_shortest_path,
    bfs_can_reach_goal,
    build_default_skill_tree,
    try_place_blocker,
)


def _render_ascii_grid(
    graph: WeightedGridGraph,
    start: tuple[int, int],
    goal: tuple[int, int],
    path: list[tuple[int, int]],
) -> str:
    """Render the 16x10 battlefield with S, G, #, ~, *, and . markers."""
    path_coords = {(x, y) for x, y in path}
    lines: list[str] = []
    for y in range(graph.height):
        row_chars: list[str] = []
        for x in range(graph.width):
            pos = (x, y)
            if pos == start:
                row_chars.append("S")
            elif pos == goal:
                row_chars.append("G")
            elif graph.is_blocked(x, y):
                row_chars.append("#")
            elif pos in path_coords:
                row_chars.append("*")
            elif graph.get_tile(x, y) == TILE_SWAMP:
                row_chars.append("~")
            else:
                row_chars.append(".")
        lines.append(" ".join(row_chars))
    return "\n".join(lines)


def _print_heap_tree(keys: list[int | float]) -> None:
    """Print an array-backed binary heap both as an array and level-by-level tree."""
    print(f"  Array order: {keys}")
    if not keys:
        print("  Tree view: <empty>")
        return
    level = 0
    idx = 0
    print("  Tree levels:")
    while idx < len(keys):
        count = 2**level
        slice_keys = keys[idx : idx + count]
        indent = " " * max(0, 12 - level * 4)
        print(f"    L{level}: {indent}" + "  ".join(str(k) for k in slice_keys))
        idx += count
        level += 1


def _print_skill_tree(node: SkillNode, prefix: str = "", is_last: bool = True) -> None:
    """Render the N-ary skill tree in ASCII."""
    branch = "`-- " if is_last else "|-- "
    status = "UNLOCKED" if node.unlocked else f"LOCKED ({node.unlock_cost} essence)"
    print(f"  {prefix}{branch}{node.name} [{node.skill_id}] - {status}")
    child_prefix = prefix + ("    " if is_last else "|   ")
    for idx, child in enumerate(node.children):
        _print_skill_tree(child, child_prefix, idx == len(node.children) - 1)


def demo_graph_and_astar() -> None:
    print("=" * 70)
    print("1. WEIGHTED GRID GRAPH, BFS ANTI-SEAL GUARD & A* GOLDEN PATH")
    print("=" * 70)
    graph = WeightedGridGraph(16, 10)
    start = (0, 5)  # Cursed Torii Gate
    goal = (15, 5)  # Heart-Tree Shrine

    # Add a mossy swamp patch (cost 3) in the center.
    for x in range(6, 10):
        for y in range(3, 7):
            graph.set_tile(x, y, TILE_SWAMP)

    # Kael places a Spirit Lantern maze wall.
    wall_coords = [(4, 2), (4, 3), (4, 4), (4, 5), (4, 6), (11, 4), (11, 5), (11, 6), (11, 7)]
    for wx, wy in wall_coords:
        accepted = try_place_blocker(graph, wx, wy, start, goal)
        print(f"  Place Spirit Lantern at ({wx}, {wy}): accepted={accepted}")

    # Test sealing attempt across column x=13.
    for y in range(9):
        try_place_blocker(graph, 13, y, start, goal)
    seal_accepted = try_place_blocker(graph, 13, 9, start, goal)
    print(f"  Attempt sealing wall at (13, 9): accepted={seal_accepted} (BFS protected Shrine!)")
    print(f"  BFS Shrine reachable: {bfs_can_reach_goal(graph, start, goal)}")

    result = astar_shortest_path(graph, start, goal)
    assert result is not None
    print(
        f"  A* Path Cost: {result.total_cost} | Steps: {len(result.path)} | "
        f"Explored Nodes: {len(result.explored_order)} | Max Open Heap: {result.max_open_size}"
    )
    print("\n  Legend: S=Cursed Torii Gate, G=Heart-Tree Shrine, #=Lantern, ~=Swamp(3), *=A* Path, .=Grass(1)")
    print(_render_ascii_grid(graph, start, goal, result.path))
    print()


def demo_linear_structures() -> None:
    print("=" * 70)
    print("2. LIFO ACTION STACK (UNDO) & FIFO WAVE QUEUE (TORII GATE SPAWNER)")
    print("=" * 70)
    undo_stack = ActionStack()
    moves = [
        ActionRecord("place", 4, 3, "glow_lantern", 50, 0),
        ActionRecord("place", 4, 4, "frost_bell_chime", 80, 0),
        ActionRecord("upgrade", 4, 4, "blizzard_spire", 150, 1),
    ]
    for move in moves:
        undo_stack.push(move)
        print(f"  Push -> {move.action_type} {move.tower_type} at ({move.x},{move.y}) | stack={undo_stack.snapshot()}")

    while not undo_stack.is_empty():
        undone = undo_stack.pop()
        print(f"  Pop (Undo) -> refund {undone.cost_paid} Essence from {undone.tower_type} | remaining={undo_stack.size()}")

    print("\n  WaveQueue (Cursed Torii Gate Spawn Schedule):")
    wave = WaveQueue()
    for enemy in ("Soot-Skitterer #1", "Soot-Skitterer #2", "Wisp Phantom #1", "Blight Golem Boss"):
        wave.enqueue(enemy)
        print(f"  Enqueue -> {enemy} | queue={wave.snapshot()}")
    while not wave.is_empty():
        spawned = wave.dequeue()
        print(f"  Dequeue -> Spawned {spawned} | remaining={wave.snapshot()}")
    print()


def demo_heaps_and_leaderboard() -> None:
    print("=" * 70)
    print("3. BINARY MIN-HEAP, MAX-HEAP TARGETING & NON-DESTRUCTIVE LEADERBOARD")
    print("=" * 70)
    glow_targets = MinHeap()
    for dist, name in ((9, "Blight Golem"), (3, "Soot-Skitterer"), (6, "Wisp Phantom"), (2, "Soot-Skitterer-2")):
        glow_targets.insert(dist, name)
    print("  Glow-Lantern MinHeap (closest distance to Heart-Tree Shrine):")
    _print_heap_tree(glow_targets.snapshot())
    print(f"  Target locked (peek): {glow_targets.peek()}")

    brazier_targets = MaxHeap()
    for hp, name in ((120, "Wisp Phantom"), (500, "Blight Golem"), (45, "Soot-Skitterer"), (350, "Moss-Back Golem")):
        brazier_targets.insert(hp, name)
    print("\n  Ember Brazier MaxHeap (highest HP enemy):")
    _print_heap_tree(brazier_targets.snapshot())
    print(f"  Target locked (peek): {brazier_targets.peek()}")

    board = Leaderboard()
    for player, score in (("Kael", 1400), ("Pip", 1950), ("Huda", 2600), ("Amreeha", 2550)):
        board.add_score(player, score)
    print(f"\n  Leaderboard top_k(3): {board.top_k(3)}")
    print(f"  Leaderboard size after top_k(3): {board.size()} (heap preserved!)")
    print()


def demo_hash_table() -> None:
    print("=" * 70)
    print("4. CHAINED HASH TABLE RULEBOOK (POLYNOMIAL ROLLING HASH)")
    print("=" * 70)
    rulebook = ChainedHashTable(capacity=8)
    entries = [
        ("glow_lantern", ("tower", 50, 15)),
        ("frost_bell_chime", ("tower", 80, 12)),
        ("ember_brazier", ("tower", 100, 40)),
        ("soot_skitterer", ("enemy", 45, 2.4)),
        ("wisp_phantom", ("enemy", 120, 1.8)),
        ("blight_golem", ("enemy", 500, 0.9)),
    ]
    for key, val in entries:
        rulebook.put(key, val)
        print(f"  put({key!r}) -> size={rulebook.size()}, cap={rulebook.capacity()}, load={rulebook.load_factor():.2f}")

    print(f"  Collisions recorded: {rulebook.collision_count}")
    print(f"  Lookup 'ember_brazier': {rulebook.get('ember_brazier')}")
    print("  Bucket chains:")
    for idx, chain in enumerate(rulebook.bucket_snapshot()):
        print(f"    Bucket {idx:02d}: {chain}")
    print()


def demo_skill_tree() -> None:
    print("=" * 70)
    print("5. N-ARY SKILL TREE (KAEL'S SPIRIT LANTERN EVOLUTIONS)")
    print("=" * 70)
    tree = build_default_skill_tree()
    essence = 300
    print(f"  Starting Spirit Essence: {essence}")
    _print_skill_tree(tree.find("glow_lantern"))

    try:
        tree.unlock("blizzard_spire", essence)
    except InvalidActionError as exc:
        print(f"\n  Prerequisite guard test -> blocked: {exc}")

    essence = tree.unlock("frost_bell_chime", essence)
    print(f"  Unlocked Frost-Bell Chime! Remaining Essence: {essence}")
    essence = tree.unlock("blizzard_spire", essence)
    print(f"  Unlocked Blizzard Spire! Remaining Essence: {essence}")
    print(f"  Aggregated Tower Buffs: {tree.aggregate_buffs()}")
    print("\n  Final Skill Tree:")
    _print_skill_tree(tree.find("glow_lantern"))
    print()


def main() -> None:
    print("\nKODAMA'S LANTERN: SHRINE DEFENSE — PURE PYTHON DSA_CORE DEMO\n")
    demo_graph_and_astar()
    demo_linear_structures()
    demo_heaps_and_leaderboard()
    demo_hash_table()
    demo_skill_tree()


if __name__ == "__main__":
    main()
