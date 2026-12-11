"""Campaign invariants for authored waves, boss behaviour, and result scoring."""

import unittest
from engine.config import BALANCE
from engine.session import GameSession, Phase, Tower
from engine.api import GameAPI


class TestCampaign(unittest.TestCase):
    def test_warning_precedes_boss_and_brood_spawns_at_half_hp_once(self):
        game = GameSession(3)
        game.wave = len(game.level.waves)
        game.phase = Phase.COMBAT
        game.wave_queue.enqueue("blight_golem")
        game._step()
        self.assertEqual([event["type"] for event in game.get_events()], ["boss_warning"])
        for _ in range(BALANCE["boss_warning_ticks"] - 1):
            game._step()
        self.assertFalse(game.enemies)
        game._step()
        boss, = game.enemies.values()
        self.assertEqual(boss.role, "boss")
        before = boss.progress
        game._move(boss)
        normal_step = boss.progress - before
        origin = boss.position
        boss.hp = boss.blueprint.hp * BALANCE["boss_threshold"] + 1
        tower = Tower("ember_brazier", (0, 0), game.blueprints.get("ember_brazier"))
        game._fire(tower, boss)
        brood = [e for e in game.enemies.values() if e is not boss]
        self.assertEqual(len(brood), BALANCE["boss_brood"])
        self.assertTrue(all(e.kind == "soot_skitterer" and e.position == origin for e in brood))
        before = boss.progress
        game._move(boss)
        self.assertAlmostEqual(boss.progress-before, normal_step * BALANCE["boss_speed_factor"])
        game._fire(tower, boss)
        self.assertEqual(len(game.enemies), len(brood)+1)

    def test_mini_golem_and_end_screen(self):
        game = GameSession(2)
        game.wave = 6
        game.wave_queue.enqueue("blight_golem")
        game._spawn()
        mini, = game.enemies.values()
        normal = game._new_enemy("blight_golem", game.path)
        self.assertEqual(mini.role, "mini")
        self.assertLess(mini.hp, normal.hp)
        for _ in range(6):
            game.new_game(1)
            game._finish(Phase.VICTORY)
        state = GameAPI(game).get_snapshot()
        self.assertEqual(state["result"]["stars"], 3)
        self.assertEqual(len(state["result"]["top_five"]), 5)
        self.assertEqual(game.leaderboard.size(), 6)

