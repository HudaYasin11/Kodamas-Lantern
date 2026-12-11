"""Unit tests for NarySkillTree, SkillNode, and build_default_skill_tree."""

from __future__ import annotations

import unittest

from dsa_core.exceptions import InvalidActionError, KeyNotFoundError
from dsa_core.trees import SkillNode, build_default_skill_tree


class TestNarySkillTree(unittest.TestCase):
    """Verify prerequisite rules, essence spending, buff aggregation, and snapshots."""

    def test_default_tree_structure_and_depths(self) -> None:
        tree = build_default_skill_tree()
        self.assertEqual(tree.depth("glow_lantern"), 0)
        self.assertEqual(tree.depth("frost_bell_chime"), 1)
        self.assertEqual(tree.depth("ember_brazier"), 1)
        self.assertEqual(tree.depth("blizzard_spire"), 2)
        self.assertEqual(tree.depth("astral_mirror"), 2)

        with self.assertRaises(KeyNotFoundError):
            tree.find("unknown_tower")

    def test_cannot_unlock_child_before_parent(self) -> None:
        tree = build_default_skill_tree()
        can_unlock, reason = tree.can_unlock("blizzard_spire", 500)
        self.assertFalse(can_unlock)
        self.assertIn("Frost-Bell Chime", reason)

        with self.assertRaises(InvalidActionError):
            tree.unlock("blizzard_spire", 500)

    def test_insufficient_essence_raises(self) -> None:
        tree = build_default_skill_tree()
        can_unlock, reason = tree.can_unlock("frost_bell_chime", 50)
        self.assertFalse(can_unlock)
        self.assertIn("Insufficient", reason)

        with self.assertRaises(InvalidActionError):
            tree.unlock("frost_bell_chime", 50)

    def test_valid_unlocks_and_aggregate_buffs(self) -> None:
        tree = build_default_skill_tree()

        # Initially only Glow-Lantern is unlocked.
        initial_buffs = tree.aggregate_buffs()
        self.assertAlmostEqual(initial_buffs.damage_bonus, 10.0)
        self.assertAlmostEqual(initial_buffs.range_bonus, 0.5)
        self.assertAlmostEqual(initial_buffs.slow_percent, 0.0)
        self.assertAlmostEqual(initial_buffs.attack_speed_bonus, 0.0)

        essence = 300
        essence = tree.unlock("frost_bell_chime", essence)
        self.assertEqual(essence, 220)
        essence = tree.unlock("blizzard_spire", essence)
        self.assertEqual(essence, 70)

        # Re-unlocking an already unlocked node must fail.
        with self.assertRaises(InvalidActionError):
            tree.unlock("frost_bell_chime", 500)

        buffs = tree.aggregate_buffs()
        self.assertAlmostEqual(buffs.damage_bonus, 27.0)
        self.assertAlmostEqual(buffs.range_bonus, 2.0)
        self.assertAlmostEqual(buffs.slow_percent, 65.0)
        self.assertAlmostEqual(buffs.attack_speed_bonus, 0.15)

    def test_duplicate_skill_id_and_snapshot(self) -> None:
        tree = build_default_skill_tree()
        with self.assertRaises(InvalidActionError):
            tree.add_child("glow_lantern", SkillNode("ember_brazier", "Dup", 10))

        snap = tree.snapshot()
        self.assertIsInstance(snap, list)
        self.assertEqual(snap[0], "glow_lantern")
        self.assertEqual(len(snap[8]), 2)


if __name__ == "__main__":
    unittest.main()
