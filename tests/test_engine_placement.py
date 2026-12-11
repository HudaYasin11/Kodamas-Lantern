"""Exercise placement transactions, undo records, and combat reroutes."""

import unittest

from dsa_core import TILE_BLOCKED, TILE_GRASS
from engine.api import GameAPI
from engine.config import TICK_MS
from engine.session import GameSession


class TestPlacement(unittest.TestCase):
    def test_build_and_undo_publish_the_actual_gate_search(self) -> None:
        from dsa_core import astar_shortest_path
        game = GameSession()
        for event_type in ("tower_placed", "tower_undone"):
            if event_type == "tower_placed":
                self.assertTrue(game.place_tower(4, 5, "glow_lantern"))
            else:
                game.undo()
            event, = game.get_events()
            search = astar_shortest_path(game.graph, game.level.start, game.level.goal)
            self.assertEqual(event["type"], event_type)
            self.assertEqual(event["explored_order"], search.explored_order)
            self.assertEqual(game.path, search.path)

    def test_preview_and_undo_refund_exact_price(self) -> None:
        game = GameSession()
        api = GameAPI(game)
        before = api.get_snapshot()
        preview = game.preview_place(5, 5)
        self.assertTrue(preview["valid"])
        self.assertNotIn((5, 5), preview["path"])
        self.assertEqual(api.get_snapshot(), before)
        self.assertEqual(api.get_events(), [])
        self.assertTrue(game.place_tower(5, 5, "glow_lantern"))
        self.assertEqual(game.graph.get_tile(5, 5), TILE_BLOCKED)
        self.assertEqual(game.essence, before["essence"] - 60)
        self.assertEqual(api.get_snapshot()["undo_depth"], 1)
        self.assertEqual(game.path, preview["path"])
        self.assertEqual(game.undo().cost_paid, 60)
        self.assertEqual(api.get_snapshot(), before)

    def test_maze_seal_is_rejected_atomically(self) -> None:
        game = GameSession()
        for y in range(game.graph.height):
            if y != 5:
                game.graph.block(5, y)
        before = GameAPI(game).get_snapshot()
        self.assertFalse(game.preview_place(5, 5)["valid"])
        self.assertFalse(game.place_tower(5, 5, "glow_lantern"))
        self.assertEqual(GameAPI(game).get_snapshot(), before)
        self.assertEqual(game.get_events()[0]["type"], "invalid_placement")

    def test_combat_placement_replans_without_teleporting(self) -> None:
        game = GameSession()
        game.start_wave()
        game.tick(TICK_MS)
        enemy = next(iter(game.enemies.values()))
        old_position = enemy.position
        old_route = enemy.route[:]
        self.assertIn((5, 5), old_route)
        self.assertFalse(game.preview_place(1, 5)["valid"])
        self.assertTrue(game.place_tower(5, 5, "glow_lantern"))
        self.assertNotIn((5, 5), enemy.route)
        self.assertEqual(enemy.position, old_position)
        self.assertEqual(enemy.route[-1], game.level.goal)
        game.undo()
        self.assertEqual(game.graph.get_tile(5, 5), TILE_GRASS)
        self.assertEqual(enemy.route, old_route)
        self.assertEqual(enemy.position, old_position)

