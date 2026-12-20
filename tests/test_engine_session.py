"""Verify terminal states, authored maps, and per-run score recording."""

import json
import unittest

from dsa_core import InvalidActionError, bfs_can_reach_goal
from engine.config import GRID_HEIGHT, GRID_WIDTH
from engine.levels import LEVELS, MAPS_PATH
from engine.session import GameSession, Phase


class TestSession(unittest.TestCase):
    def test_level_data_and_initial_routes(self) -> None:
        self.assertEqual([len(level.waves) for level in LEVELS.values()], [3, 5, 7])
        self.assertEqual(LEVELS[3].waves[-1][-1], "blight_golem")
        for level_id, level in LEVELS.items():
            with self.subTest(level=level_id):
                game = GameSession(level_id)
                self.assertEqual(len(level.terrain), GRID_HEIGHT)
                self.assertTrue(all(len(row) == GRID_WIDTH for row in level.terrain))
                self.assertEqual(game.path[0], level.start)
                self.assertEqual(game.path[-1], level.goal)

    def test_maps_json_solvable_and_matches_astar_cost(self) -> None:
        raw_maps = json.loads(MAPS_PATH.read_text(encoding="utf-8"))
        for level_id in (1, 2, 3):
            key = f"round{level_id}"
            with self.subTest(round=key):
                game = GameSession(level_id)
                self.assertTrue(bfs_can_reach_goal(game.graph, game.level.start, game.level.goal))
                self.assertEqual(game.gate_search.total_cost, raw_maps[key]["a_star_cost"])
                for wall in raw_maps[key]["walls"]:
                    col, row = wall["col"], wall["row"]
                    self.assertTrue(game.graph.is_blocked(col, row))
                    self.assertNotIn((col, row), game.buildable)
                    self.assertFalse(game.preview_place(col, row)["valid"])

    def test_victory_and_defeat_record_once(self) -> None:
        game = GameSession()
        # With no towers every spawned enemy leaks, so the Shrine must fall.
        # Play wave by wave so the test does not depend on how big each wave is.
        for _ in game.level.waves:
            game.start_wave()
            game.tick(60_000)
            if game.phase == Phase.DEFEAT:
                break
            self.assertEqual(game.phase, Phase.WAVE_CLEAR)
        self.assertEqual(game.phase, Phase.DEFEAT)
        self.assertEqual(game.lives, 0)
        game.tick(60_000)
        self.assertEqual(game.leaderboard.size(), 1)

        game.new_game(1)
        for tx, ty in ((1, 5), (6, 4), (9, 1)):
            self.assertTrue(game.place_tower(tx, ty, "glow_lantern"))
        initial_essence = game.essence
        extra_towers = [(1, 7), (5, 2), (6, 2), (13, 1)]
        for _ in game.level.waves:
            if extra_towers and game.essence >= 60:
                tx, ty = extra_towers.pop(0)
                self.assertTrue(game.place_tower(tx, ty, "glow_lantern"))
            game.start_wave()
            game.tick(60_000)
        self.assertEqual(game.phase, Phase.VICTORY)
        self.assertGreater(game.essence, initial_essence)
        self.assertEqual(game.leaderboard.size(), 2)
        self.assertEqual(game.leaderboard.top_k(1), [(game.level.name, game.score)])
        with self.assertRaises(InvalidActionError):
            game.start_wave()
        game.tick(60_000)
        self.assertEqual(game.leaderboard.size(), 2)

