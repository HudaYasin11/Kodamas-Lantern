"""Unit tests for ChainedHashTable collisions, updates, removals, and resizing."""

from __future__ import annotations

import unittest

from dsa_core.exceptions import InvalidActionError, KeyNotFoundError
from dsa_core.hash_table import ChainedHashTable


class TestChainedHashTable(unittest.TestCase):
    """Verify polynomial rolling hash, separate chaining, and auto-resize."""

    def test_put_get_update_contains(self) -> None:
        table = ChainedHashTable()
        table.put("glow_lantern", ("tower", 50, 15))
        table.put("ember_brazier", ("tower", 100, 40))
        table.put("blight_golem", ("enemy", 500, 1.0))

        self.assertEqual(table.size(), 3)
        self.assertTrue(table.contains("ember_brazier"))
        self.assertFalse(table.contains("soot_skitterer"))
        self.assertEqual(table.get("ember_brazier"), ("tower", 100, 40))

        # Updating an existing key replaces value without growing size.
        table.put("ember_brazier", ("tower", 110, 45))
        self.assertEqual(table.size(), 3)
        self.assertEqual(table.get("ember_brazier"), ("tower", 110, 45))

    def test_forced_collisions_and_remove_in_chain(self) -> None:
        # Force collisions using capacity=4 and enough keys before resize,
        # or test with capacity=1 -> actually capacity=1 resizes immediately on first insert (1/1 > 0.75).
        # With capacity=4, 3 keys fit without resize (3/4 = 0.75 <= 0.75).
        # Find 3 keys that hash to the same bucket modulo 4.
        probe = ChainedHashTable(capacity=4)
        colliding: list[str] = []
        target_bucket = probe._hash("seed_key")
        for idx in range(200):
            candidate = f"entity_{idx}"
            if probe._hash(candidate) == target_bucket:
                colliding.append(candidate)
            if len(colliding) == 3:
                break
        self.assertEqual(len(colliding), 3)

        for idx, key in enumerate(colliding):
            probe.put(key, idx)

        self.assertEqual(probe.capacity(), 4)
        self.assertEqual(probe.collision_count, 2)
        self.assertEqual(probe.load_factor(), 0.75)

        # Remove middle node in the chain and verify remaining keys still work.
        removed_val = probe.remove(colliding[1])
        self.assertEqual(removed_val, 1)
        self.assertFalse(probe.contains(colliding[1]))
        self.assertEqual(probe.get(colliding[0]), 0)
        self.assertEqual(probe.get(colliding[2]), 2)
        self.assertEqual(probe.size(), 2)

        # Remove remaining head/tail nodes.
        self.assertEqual(probe.remove(colliding[2]), 2)
        self.assertEqual(probe.remove(colliding[0]), 0)
        self.assertEqual(probe.size(), 0)

    def test_auto_resize_preserves_all_entries_and_load_factor(self) -> None:
        table = ChainedHashTable(capacity=4)
        for idx in range(40):
            table.put(f"spirit_{idx}", idx * 10)

        self.assertGreaterEqual(table.capacity(), 64)
        self.assertLessEqual(table.load_factor(), 0.75)
        self.assertEqual(table.size(), 40)
        self.assertEqual(len(table.keys()), 40)

        for idx in range(40):
            self.assertEqual(table.get(f"spirit_{idx}"), idx * 10)

        snap = table.bucket_snapshot()
        self.assertEqual(len(snap), table.capacity())
        self.assertEqual(snap, table.snapshot())

    def test_missing_keys_and_invalid_inputs_raise(self) -> None:
        table = ChainedHashTable()
        with self.assertRaises(KeyNotFoundError):
            table.get("missing")
        with self.assertRaises(KeyNotFoundError):
            table.remove("missing")
        with self.assertRaises(InvalidActionError):
            ChainedHashTable(0)
        with self.assertRaises(InvalidActionError):
            table.put(123, "bad_key")  # type: ignore[arg-type]


if __name__ == "__main__":
    unittest.main()
