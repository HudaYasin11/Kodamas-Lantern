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
        game.wave = 5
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

    def test_round3_duel_kael_vs_boss(self):
        game = GameSession(3)
        game.start_duel()
        self.assertTrue(game.duel_active)
        self.assertEqual(game.phase, Phase.COMBAT)
        boss, = game.enemies.values()
        self.assertEqual(boss.role, "boss")
        start_hp = boss.hp
        for _ in range(45):
            game.set_duel_input(0.0, 0.0, *boss.position, True)
            game._step()
        self.assertLess(boss.hp, start_hp)
        boss.hp = 100.0
        game.kael_cooldown = 0.0
        for _ in range(45):
            if boss.id in game.enemies:
                game.set_duel_input(0.0, 0.0, *boss.position, True)
            game._step()
            if game.phase == Phase.VICTORY:
                break
        self.assertEqual(game.phase, Phase.VICTORY)
        self.assertIsNotNone(game.result)

        game.new_game(3)
        game.set_duel_finale(True)
        game.wave = len(game.level.waves)
        game.phase = Phase.COMBAT
        game._step()
        self.assertTrue(game.duel_active)
        self.assertEqual(game.phase, Phase.COMBAT)

        game.new_game(3)
        game.start_duel()
        game._damage_kael(100.0)
        self.assertEqual(game.phase, Phase.DEFEAT)

    def test_campaign_lives_carry_over_and_validate(self):
        from dsa_core import InvalidActionError

        game = GameSession(1)
        game.new_game(2, starting_lives=6)
        self.assertEqual(game.lives, 6)
        snap = GameAPI(game).get_snapshot()
        self.assertEqual(snap["lives"], 6)
        self.assertEqual(snap["kills"], 0)
        with self.assertRaises(InvalidActionError):
            game.new_game(2, starting_lives=0)
        with self.assertRaises(InvalidActionError):
            game.new_game(2, starting_lives=11)

        game.new_game(3, starting_lives=4)
        game.start_duel()
        self.assertEqual(game.lives, 4)
        self.assertEqual(game.kael_hp, 40.0)

    def test_duel_boss_stays_stationary_and_is_winnable(self):
        game = GameSession(3)
        game.start_duel()
        boss, = game.enemies.values()
        origin = boss.position
        for _ in range(180):
            if boss.id in game.enemies:
                game.set_duel_input(0.0, 0.0, *boss.position, True)
            game._step()
            if boss.id in game.enemies:
                self.assertEqual(boss.position, origin)
            if game.phase == Phase.VICTORY:
                break
        self.assertEqual(game.phase, Phase.VICTORY)

    def test_lanterns_expire_only_during_combat(self):
        game = GameSession(1)
        self.assertTrue(game.place_tower(4, 4, "glow_lantern"))
        tower = game.towers[(4, 4)]
        initial_ticks = tower.remaining_ticks
        # Tick during PLANNING: timer must not count down.
        game.tick(10_000)
        self.assertEqual(tower.remaining_ticks, initial_ticks)
        self.assertIn((4, 4), game.towers)

        # Start combat waves until combat time exceeds tower lifetime.
        expired_events = []
        for _ in game.level.waves:
            game.start_wave()
            game.get_events()
            game.tick(60_000)
            expired_events.extend(e for e in game.get_events() if e["type"] == "tower_expired")
            if (4, 4) not in game.towers or game.phase == Phase.DEFEAT:
                break
        self.assertNotIn((4, 4), game.towers)
        self.assertFalse(game.graph.is_blocked(4, 4))
        self.assertTrue(expired_events)

