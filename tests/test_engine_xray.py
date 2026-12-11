"""Check observational snapshots, ordering, and bounded operation history."""

import json
import unittest

from dsa_core import InvalidActionError
from engine.api import GameAPI
from engine.oplog import OperationLog
from engine.session import GameSession


class TestInspector(unittest.TestCase):
    def test_ring_wrap_and_independent_cursors(self):
        log = OperationLog(3)
        for i in range(8):
            log.add("stack", "push", "O(1)", str(i))
        self.assertEqual([r[0] for r in log.since()], [6, 7, 8])
        self.assertEqual([r[0] for r in log.since(6)], [7, 8])
        self.assertEqual(log.since(8), [])

    def test_snapshot_matches_structures_and_does_not_consume_game_events(self):
        game = GameSession()
        api = GameAPI(game)
        game.place_tower(1, 4, "ember_brazier")
        game.start_wave()
        game.next_operation()
        before = game.operations.total
        view = api.xray_snapshot([1, 4])
        json.dumps(view, allow_nan=False)
        self.assertEqual(game.operations.total, before)
        self.assertEqual(view["heap"]["array"], game.towers[1, 4].heap.snapshot())
        self.assertEqual(tuple(view["heap"]["root"]), game.towers[1, 4].heap.peek())
        self.assertEqual(view["queue"], game.wave_queue.snapshot())
        self.assertEqual(view["stack"], game.actions.snapshot())
        self.assertIn(view["key"], view["buckets"][view["bucket"]])
        search = game.gate_search
        self.assertEqual(view["graph"]["order"], search.explored_order)
        self.assertEqual(view["graph"]["cost"], search.total_cost)
        self.assertIsNone(api.xray_snapshot(None, before, view["revision"])["graph"])
        self.assertTrue(game.get_events())
        game.undo()
        self.assertGreater(api.xray_snapshot()["revision"], view["revision"])
        self.assertIn("refunded 100 essence", next(r[-1] for r in game.operations.since(before) if r[3]=="pop"))

    def test_compact_frames_resend_board_after_edit(self):
        game = GameSession()
        api = GameAPI(game)
        full = api.combat_frame(0)
        self.assertEqual(full["snapshot"], api.get_snapshot())
        compact = api.combat_frame(0, full["revision"])
        self.assertNotIn("tiles", compact["snapshot"])
        game.place_tower(4, 5, "glow_lantern")
        changed = api.combat_frame(0, full["revision"])
        self.assertEqual(changed["snapshot"]["path"], game.path)
        self.assertEqual(changed["events"][-1]["type"], "tower_placed")

    def test_rejected_skill_check_is_visible(self):
        game = GameSession()
        with self.assertRaises(InvalidActionError):
            game.buy_skill("blizzard_spire")
        self.assertIn("Frost-Bell", GameAPI(game).xray_snapshot()["check"])

