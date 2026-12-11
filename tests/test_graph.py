"""Unit tests for WeightedGridGraph, BFS reachability, try_place_blocker, and A*."""

from __future__ import annotations

import heapq
import random
import unittest

from dsa_core.exceptions import InvalidActionError
from dsa_core.graph import (
    TILE_BLOCKED,
    TILE_GRASS,
    TILE_SWAMP,
    WeightedGridGraph,
    astar_shortest_path,
    bfs_can_reach_goal,
    try_place_blocker,
)


def _reference_dijkstra_cost(
    graph: WeightedGridGraph,
    start: tuple[int, int],
    goal: tuple[int, int],
) -> int | None:
    """Simple Dijkstra reference implemented in tests to verify A* optimality."""
    if graph.is_blocked(*start) or graph.is_blocked(*goal):
        return None
    dist: dict[tuple[int, int], int] = {start: 0}
    pq: list[tuple[int, tuple[int, int]]] = [(0, start)]

    while pq:
        cost, (cx, cy) = heapq.heappop(pq)
        if cost > dist.get((cx, cy), 10**9):
            continue
        if (cx, cy) == goal:
            return cost
        for nx, ny in graph.neighbors(cx, cy):
            next_cost = cost + graph.move_cost(nx, ny)
            if next_cost < dist.get((nx, ny), 10**9):
                dist[(nx, ny)] = next_cost
                heapq.heappush(pq, (next_cost, (nx, ny)))
    return None


class TestWeightedGridGraphAndBFS(unittest.TestCase):
    """Verify grid operations, BFS reachability, and anti-seal blocker guard."""

    def test_open_and_walled_grid_bfs(self) -> None:
        graph = WeightedGridGraph(16, 10)
        start = (0, 5)
        goal = (15, 5)
        self.assertTrue(bfs_can_reach_goal(graph, start, goal))

        for y in range(10):
            graph.block(8, y)
        self.assertFalse(bfs_can_reach_goal(graph, start, goal))

    def test_try_place_blocker_rejects_sealing_and_restores_tile(self) -> None:
        graph = WeightedGridGraph(16, 10)
        start = (0, 5)
        goal = (15, 5)

        # Cannot block start or goal.
        self.assertFalse(try_place_blocker(graph, 0, 5, start, goal))
        self.assertFalse(try_place_blocker(graph, 15, 5, start, goal))
        self.assertFalse(graph.is_blocked(0, 5))
        self.assertFalse(graph.is_blocked(15, 5))

        # Block rows 0..8 at x=7, leaving y=9 as the sole corridor (make it swamp).
        for y in range(9):
            self.assertTrue(try_place_blocker(graph, 7, y, start, goal))
        graph.set_tile(7, 9, TILE_SWAMP)

        # Sealing (7, 9) would isolate the Shrine -> must reject and restore swamp.
        before_snapshot = graph.snapshot()
        self.assertFalse(try_place_blocker(graph, 7, 9, start, goal))
        self.assertEqual(graph.get_tile(7, 9), TILE_SWAMP)
        self.assertEqual(graph.snapshot(), before_snapshot)

    def test_invalid_coordinates_raise(self) -> None:
        graph = WeightedGridGraph(4, 4)
        with self.assertRaises(InvalidActionError):
            graph.get_tile(-1, 0)
        with self.assertRaises(InvalidActionError):
            graph.move_cost(4, 0)
        graph.block(1, 1)
        with self.assertRaises(InvalidActionError):
            graph.move_cost(1, 1)


class TestAStarPathfinding(unittest.TestCase):
    """Verify A* optimality against reference Dijkstra and terrain weights."""

    def test_prefers_longer_grass_detour_over_short_swamp(self) -> None:
        # 5x3 grid: direct middle row (1,1), (2,1), (3,1) is swamp (cost 3 each = 10 total).
        # Upper grass detour via y=0 is (0,1)->(0,0)->(1,0)->(2,0)->(3,0)->(4,0)->(4,1) = cost 6.
        graph = WeightedGridGraph(5, 3)
        start = (0, 1)
        goal = (4, 1)
        for x in (1, 2, 3):
            graph.set_tile(x, 1, TILE_SWAMP)
            graph.block(x, 2)

        result = astar_shortest_path(graph, start, goal)
        self.assertIsNotNone(result)
        assert result is not None
        self.assertEqual(result.total_cost, 6)
        self.assertEqual(result.path[0], start)
        self.assertEqual(result.path[-1], goal)
        for x, y in result.path:
            self.assertNotEqual(graph.get_tile(x, y), TILE_SWAMP)

    def test_astar_matches_dijkstra_on_200_random_grids(self) -> None:
        rng = random.Random(2026)
        for trial in range(200):
            graph = WeightedGridGraph(16, 10)
            start = (0, rng.randint(0, 9))
            goal = (15, rng.randint(0, 9))

            for y in range(10):
                for x in range(16):
                    if (x, y) == start or (x, y) == goal:
                        continue
                    roll = rng.random()
                    if roll < 0.22:
                        graph.set_tile(x, y, TILE_BLOCKED)
                    elif roll < 0.48:
                        graph.set_tile(x, y, TILE_SWAMP)
                    else:
                        graph.set_tile(x, y, TILE_GRASS)

            expected_cost = _reference_dijkstra_cost(graph, start, goal)
            result = astar_shortest_path(graph, start, goal)

            if expected_cost is None:
                self.assertIsNone(result, msg=f"Trial {trial} expected unreachable")
                self.assertFalse(bfs_can_reach_goal(graph, start, goal))
            else:
                self.assertIsNotNone(result, msg=f"Trial {trial} expected reachable")
                assert result is not None
                self.assertEqual(result.total_cost, expected_cost)
                self.assertEqual(result.path[0], start)
                self.assertEqual(result.path[-1], goal)
                self.assertGreaterEqual(result.max_open_size, 1)
                self.assertEqual(result.explored_order[0], start)
                self.assertEqual(result.explored_order[-1], goal)

                # Validate contiguity and exact sum of tile move costs along path.
                computed_cost = 0
                for idx in range(1, len(result.path)):
                    px, py = result.path[idx - 1]
                    cx, cy = result.path[idx]
                    self.assertEqual(abs(px - cx) + abs(py - cy), 1)
                    computed_cost += graph.move_cost(cx, cy)
                self.assertEqual(computed_cost, expected_cost)


if __name__ == "__main__":
    unittest.main()
