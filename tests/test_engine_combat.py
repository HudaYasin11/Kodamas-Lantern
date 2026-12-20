"""Verify heap targeting, skill buffs, and tick-driven wave behavior."""

import json
import unittest
from unittest.mock import patch

from dsa_core import InvalidActionError, MaxHeap, MinHeap
from engine.api import GameAPI
from engine.config import BALANCE, TICK_MS
from engine.session import Enemy, GameSession


class TestCombat(unittest.TestCase):
    def test_fifo_spawn_order_and_event_drain(self) -> None:
        game = GameSession(2)
        api = GameAPI(game)
        game.start_wave()
        script = game.level.waves[0]
        self.assertEqual(game.wave_queue.snapshot(), list(script))
        half_tick = TICK_MS / 2
        game.tick(half_tick)
        self.assertEqual(api.get_snapshot()["enemies"], [])
        game.tick(half_tick)
        for _ in script[1:]:
            game.tick(TICK_MS * BALANCE["spawn_ticks"][game.level_id - 1])
        events = api.get_events()
        self.assertEqual(events[0]["type"], "wave_started")
        self.assertEqual([e["enemy_type"] for e in events if e["type"] == "enemy_spawned"],
                         list(script))
        self.assertEqual(api.get_events(), [])
        state = api.get_snapshot()
        self.assertTrue(all(isinstance(enemy["x"], float) for enemy in state["enemies"]))
        json.dumps(state, allow_nan=False)
        json.dumps(events, allow_nan=False)

    def test_heap_root_drives_each_tower(self) -> None:
        for kind, heap_class, expected in (
            ("glow_lantern", MinHeap, 2),
            ("frost_bell", MinHeap, 2),
            ("ember_brazier", MaxHeap, 1),
        ):
            with self.subTest(tower=kind):
                game = GameSession()
                game.place_tower(6, 4, kind)
                tower = game.towers[(6, 4)]
                self.assertIsInstance(tower.heap, heap_class)
                stats = game.blueprints.get("blight_golem")
                game.enemies = {
                    1: Enemy(1, "blight_golem", stats, 500, game.path, index=11),
                    2: Enemy(2, "blight_golem", stats, 100, game.path, index=12),
                }
                game._attack(tower)
                fired = [event for event in game.get_events() if event["type"] == "tower_fired"]
                self.assertEqual([event["enemy_id"] for event in fired], [expected])
                self.assertLess(game.enemies[expected].hp, 500 if expected == 1 else 100)
                self.assertEqual(game.enemies[expected].slow > 0, kind == "frost_bell")

    def test_each_tower_rebuilds_at_most_ten_times_per_second(self) -> None:
        game = GameSession()
        game.place_tower(3, 4, "glow_lantern")
        tower = game.towers[(3, 4)]
        game.start_wave()
        with patch.object(tower.heap, "build_from", wraps=tower.heap.build_from) as build:
            game.tick(1000)
            self.assertEqual(build.call_count, 10)

    def test_skill_prerequisites_and_buffs_affect_damage_and_slow(self) -> None:
        game = GameSession(2)
        with self.assertRaises(InvalidActionError):
            game.buy_skill("blizzard_spire")
        original = game.essence
        self.assertEqual(game.buy_skill("frost_bell_chime"), original - 80)
        self.assertEqual(game.buffs, game.skills.aggregate_buffs())
        self.assertTrue(game.place_tower(3, 4, "frost_bell"))
        tower = game.towers[(3, 4)]
        stats = game.blueprints.get("wisp_phantom")
        enemy = Enemy(1, "wisp_phantom", stats, stats.hp, [(2, 4), (3, 4)])
        game.enemies[1] = enemy
        game._attack(tower)
        self.assertEqual(enemy.hp, stats.hp - (tower.blueprint.damage
                         + game.buffs.damage_bonus - stats.defense))
        self.assertEqual(enemy.slow, tower.blueprint.slow_percent + game.buffs.slow_percent)
        self.assertIn("skill_unlocked", [event["type"] for event in game.get_events()])

