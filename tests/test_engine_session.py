"""Verify terminal states, authored maps, and per-run score recording."""

import unittest

from dsa_core import InvalidActionError
from engine.config import GRID_HEIGHT, GRID_WIDTH
from engine.levels import LEVELS
from engine.session import GameSession, Phase


class TestSession(unittest.TestCase):
    def test_level_data_and_initial_routes(self) -> None:
        self.assertEqual([len(level.waves) for level in LEVELS.values()], [5, 7, 9])
        self.assertEqual(LEVELS[3].waves[-1][-1], "blight_golem")
        for level_id, level in LEVELS.items():
            with self.subTest(level=level_id):
                game = GameSession(level_id)
                self.assertEqual(len(level.terrain), GRID_HEIGHT)
                self.assertTrue(all(len(row) == GRID_WIDTH for row in level.terrain))
                self.assertEqual(game.path[0], level.start)
                self.assertEqual(game.path[-1], level.goal)

    def test_victory_and_defeat_record_once(self) -> None:
        game = GameSession()
        # Four actual leaks in wave one plus five in wave two leave one life.
        for expected_wave in (1, 2):
            game.start_wave()
            game.tick(60_000)
            self.assertEqual(game.wave, expected_wave)
            self.assertEqual(game.phase, Phase.WAVE_CLEAR)
        self.assertEqual(game.lives, 1)
        game.start_wave()
        game.tick(60_000)
        self.assertEqual(game.phase, Phase.DEFEAT)
        self.assertEqual(game.lives, 0)
        game.tick(60_000)
        self.assertEqual(game.leaderboard.size(), 1)

        game.new_game(1)
        for x in (2, 6, 10):
            self.assertTrue(game.place_tower(x, 4, "glow_lantern"))
        initial_essence = game.essence
        for _ in game.level.waves:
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

