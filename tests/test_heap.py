"""Unit tests for MinHeap, MaxHeap, build_from, and non-destructive Leaderboard."""

from __future__ import annotations

import random
import unittest

from dsa_core.exceptions import EmptyStructureError, InvalidActionError
from dsa_core.heap import Leaderboard, MaxHeap, MinHeap


class TestBinaryHeaps(unittest.TestCase):
    """Verify MinHeap and MaxHeap against Python's sorted() reference."""

    def test_min_heap_1000_random_inserts_and_extracts(self) -> None:
        rng = random.Random(42)
        heap = MinHeap()
        values = [rng.randint(-5000, 5000) for _ in range(1000)]

        for idx, val in enumerate(values):
            heap.insert(val, f"enemy_{idx}")

        self.assertEqual(heap.size(), 1000)
        extracted = [heap.extract_root()[0] for _ in range(1000)]
        self.assertEqual(extracted, sorted(values))
        self.assertTrue(heap.is_empty())

    def test_max_heap_1000_random_inserts_and_extracts(self) -> None:
        rng = random.Random(1337)
        heap = MaxHeap()
        values = [rng.randint(-5000, 5000) for _ in range(1000)]

        for idx, val in enumerate(values):
            heap.insert(val, f"golem_{idx}")

        self.assertEqual(heap.size(), 1000)
        extracted = [heap.extract_root()[0] for _ in range(1000)]
        self.assertEqual(extracted, sorted(values, reverse=True))
        self.assertTrue(heap.is_empty())

    def test_deterministic_tie_breaking(self) -> None:
        heap = MinHeap()
        heap.insert(10, "first")
        heap.insert(10, "second")
        heap.insert(10, "third")

        self.assertEqual(heap.extract_root(), (10, "first"))
        self.assertEqual(heap.extract_root(), (10, "second"))
        self.assertEqual(heap.extract_root(), (10, "third"))

    def test_build_from_bottom_up_heapify(self) -> None:
        rng = random.Random(99)
        pairs = [(rng.randint(0, 1000), f"id_{i}") for i in range(250)]

        min_heap = MinHeap()
        min_heap.build_from(pairs)
        self.assertEqual(min_heap.size(), 250)
        min_out = [min_heap.extract_root()[0] for _ in range(250)]
        self.assertEqual(min_out, sorted(k for k, _ in pairs))

        max_heap = MaxHeap()
        max_heap.build_from(pairs)
        max_out = [max_heap.extract_root()[0] for _ in range(250)]
        self.assertEqual(max_out, sorted((k for k, _ in pairs), reverse=True))

    def test_peek_snapshot_clear_and_empty_errors(self) -> None:
        heap = MinHeap()
        with self.assertRaises(EmptyStructureError):
            heap.extract_root()
        with self.assertRaises(EmptyStructureError):
            heap.peek()

        heap.insert(5, "a")
        heap.insert(2, "b")
        heap.insert(8, "c")
        self.assertEqual(heap.peek(), (2, "b"))
        snap = heap.snapshot()
        self.assertEqual(snap[0], 2)
        self.assertEqual(len(snap), 3)

        heap.clear()
        self.assertTrue(heap.is_empty())
        self.assertEqual(heap.snapshot(), [])


class TestLeaderboard(unittest.TestCase):
    """Verify Leaderboard top_k ordering and non-destructive heap behavior."""

    def test_top_k_preserves_heap(self) -> None:
        board = Leaderboard()
        board.add_score("Kael", 1200)
        board.add_score("Pip", 1850)
        board.add_score("Huda", 2400)
        board.add_score("Amreeha", 2300)
        board.add_score("Kodama", 950)

        top3 = board.top_k(3)
        self.assertEqual(top3, [("Huda", 2400), ("Amreeha", 2300), ("Pip", 1850)])
        # Ensure querying top_k did NOT destroy the underlying MaxHeap.
        self.assertEqual(board.size(), 5)
        self.assertEqual(
            board.top_k(5),
            [
                ("Huda", 2400),
                ("Amreeha", 2300),
                ("Pip", 1850),
                ("Kael", 1200),
                ("Kodama", 950),
            ],
        )
        self.assertEqual(board.top_k(0), [])

    def test_partial_query_preserves_tied_score_order(self) -> None:
        board = Leaderboard()
        board.add_score("Kael", 100)
        board.add_score("Pip", 100)
        self.assertEqual(board.top_k(1), [("Kael", 100)])
        self.assertEqual(board.top_k(1), [("Kael", 100)])
        self.assertEqual(board.top_k(2), [("Kael", 100), ("Pip", 100)])

    def test_invalid_leaderboard_queries(self) -> None:
        board = Leaderboard()
        with self.assertRaises(InvalidActionError):
            board.add_score("", 100)
        with self.assertRaises(InvalidActionError):
            board.top_k(-1)


if __name__ == "__main__":
    unittest.main()
