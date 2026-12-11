"""Empirical Big-O benchmarks at n = 1k, 10k, 100k using time.perf_counter.

Run from the repository root:
    python demos/benchmark.py
"""

from __future__ import annotations

import pathlib
import random
import sys
import time

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from dsa_core import (
    TILE_BLOCKED,
    TILE_SWAMP,
    ChainedHashTable,
    LinkedStack,
    MinHeap,
    WaveQueue,
    WeightedGridGraph,
    astar_shortest_path,
    bfs_can_reach_goal,
)

SIZES: tuple[int, ...] = (1_000, 10_000, 100_000)


def _bench_linear(n: int) -> tuple[float, float]:
    stack = LinkedStack()
    t0 = time.perf_counter()
    for i in range(n):
        stack.push(i)
    for _ in range(n):
        stack.pop()
    stack_sec = time.perf_counter() - t0

    queue = WaveQueue()
    t1 = time.perf_counter()
    for i in range(n):
        queue.enqueue(i)
    for _ in range(n):
        queue.dequeue()
    queue_sec = time.perf_counter() - t1
    return stack_sec, queue_sec


def _bench_heap(n: int) -> tuple[float, float]:
    rng = random.Random(42)
    keys = [rng.randint(0, 1_000_000) for _ in range(n)]

    heap = MinHeap()
    t0 = time.perf_counter()
    for i, k in enumerate(keys):
        heap.insert(k, i)
    for _ in range(n):
        heap.extract_root()
    insert_extract_sec = time.perf_counter() - t0

    pairs = [(k, i) for i, k in enumerate(keys)]
    heap2 = MinHeap()
    t1 = time.perf_counter()
    heap2.build_from(pairs)
    build_from_sec = time.perf_counter() - t1
    return insert_extract_sec, build_from_sec


def _bench_hash_table(n: int) -> float:
    table = ChainedHashTable()
    keys = [f"entity_{i}" for i in range(n)]
    t0 = time.perf_counter()
    for i, key in enumerate(keys):
        table.put(key, i)
    for key in keys:
        table.get(key)
    return time.perf_counter() - t0


def _bench_graph_scales() -> None:
    print("\nGraph BFS & A* Scaling (grid V = width * height):")
    print(f"  {'Grid (V)':<14} {'BFS (ms)':>12} {'A* (ms)':>12} {'A* Explored':>14}")
    rng = random.Random(42)
    for side in (16, 40, 80):
        graph = WeightedGridGraph(side, side)
        start = (0, 0)
        goal = (side - 1, side - 1)
        for y in range(side):
            for x in range(side):
                if (x, y) == start or (x, y) == goal:
                    continue
                r = rng.random()
                if r < 0.12:
                    graph.set_tile(x, y, TILE_BLOCKED)
                elif r < 0.35:
                    graph.set_tile(x, y, TILE_SWAMP)

        t0 = time.perf_counter()
        bfs_can_reach_goal(graph, start, goal)
        bfs_ms = (time.perf_counter() - t0) * 1000.0

        t1 = time.perf_counter()
        res = astar_shortest_path(graph, start, goal)
        astar_ms = (time.perf_counter() - t1) * 1000.0
        explored = len(res.explored_order) if res is not None else 0
        print(f"  {f'{side}x{side} ({side*side})':<14} {bfs_ms:>12.3f} {astar_ms:>12.3f} {explored:>14}")


def main() -> None:
    print("=" * 74)
    print("KODAMA'S LANTERN — EMPIRICAL COMPLEXITY BENCHMARK (1k / 10k / 100k)")
    print("=" * 74)
    print(
        f"{'n':>8} | {'Stack O(n)':>11} | {'Queue O(n)':>11} | "
        f"{'Heap O(n log n)':>15} | {'Heapify O(n)':>12} | {'Hash O(n)':>10}"
    )
    print("-" * 74)
    for n in SIZES:
        stack_s, queue_s = _bench_linear(n)
        heap_s, heapify_s = _bench_heap(n)
        hash_s = _bench_hash_table(n)
        print(
            f"{n:>8,} | {stack_s:>10.4f}s | {queue_s:>10.4f}s | "
            f"{heap_s:>14.4f}s | {heapify_s:>11.4f}s | {hash_s:>9.4f}s"
        )
    _bench_graph_scales()


if __name__ == "__main__":
    main()
