"""Unit tests for pointer-based LinkedStack, ActionStack, and WaveQueue."""

from __future__ import annotations

import unittest

from dsa_core.exceptions import EmptyStructureError, InvalidActionError
from dsa_core.linear import ActionRecord, ActionStack, LinkedStack, WaveQueue


class TestLinkedStack(unittest.TestCase):
    """Verify LIFO ordering, error handling, size tracking, and snapshots."""

    def test_lifo_order_and_size(self) -> None:
        stack = LinkedStack()
        self.assertTrue(stack.is_empty())
        self.assertEqual(stack.size(), 0)

        stack.push("glow_lantern")
        stack.push("frost_bell_chime")
        stack.push("ember_brazier")

        self.assertFalse(stack.is_empty())
        self.assertEqual(stack.size(), 3)
        self.assertEqual(stack.peek(), "ember_brazier")
        self.assertEqual(stack.snapshot(), ["ember_brazier", "frost_bell_chime", "glow_lantern"])

        self.assertEqual(stack.pop(), "ember_brazier")
        self.assertEqual(stack.pop(), "frost_bell_chime")
        self.assertEqual(stack.size(), 1)
        self.assertEqual(stack.pop(), "glow_lantern")
        self.assertTrue(stack.is_empty())
        self.assertEqual(stack.size(), 0)

    def test_empty_pop_and_peek_raise(self) -> None:
        stack = LinkedStack()
        with self.assertRaises(EmptyStructureError):
            stack.pop()
        with self.assertRaises(EmptyStructureError):
            stack.peek()

    def test_clear_resets_stack(self) -> None:
        stack = LinkedStack()
        stack.push(1)
        stack.push(2)
        stack.clear()
        self.assertTrue(stack.is_empty())
        self.assertEqual(stack.size(), 0)
        self.assertEqual(stack.snapshot(), [])
        with self.assertRaises(EmptyStructureError):
            stack.pop()


class TestActionStack(unittest.TestCase):
    """Verify build-phase undo records and JSON-friendly snapshots."""

    def test_action_stack_undo_and_snapshot(self) -> None:
        undo_stack = ActionStack()
        a1 = ActionRecord("place", 3, 4, "glow_lantern", 50, 0)
        a2 = ActionRecord("upgrade", 3, 4, "frost_bell_chime", 80, 1)

        undo_stack.push(a1)
        undo_stack.push(a2)
        self.assertEqual(undo_stack.size(), 2)
        self.assertEqual(undo_stack.peek(), a2)
        self.assertEqual(
            undo_stack.snapshot(),
            [
                ("upgrade", 3, 4, "frost_bell_chime", 80, 1),
                ("place", 3, 4, "glow_lantern", 50, 0),
            ],
        )

        self.assertEqual(undo_stack.pop(), a2)
        self.assertEqual(undo_stack.pop(), a1)
        self.assertTrue(undo_stack.is_empty())

    def test_invalid_action_record_rejected(self) -> None:
        with self.assertRaises(InvalidActionError):
            ActionRecord("destroy", 0, 0, "glow_lantern", 10, 0)
        with self.assertRaises(InvalidActionError):
            ActionRecord("place", 0, 0, "glow_lantern", -5, 0)

        undo_stack = ActionStack()
        with self.assertRaises(InvalidActionError):
            undo_stack.push("not_an_action_record")  # type: ignore[arg-type]


class TestWaveQueue(unittest.TestCase):
    """Verify FIFO ordering, head/tail sync, empty errors, and snapshots."""

    def test_fifo_order_and_snapshot(self) -> None:
        queue = WaveQueue()
        self.assertTrue(queue.is_empty())
        self.assertEqual(queue.size(), 0)

        queue.enqueue("soot_skitterer")
        queue.enqueue("wisp_phantom")
        queue.enqueue("blight_golem")

        self.assertEqual(queue.size(), 3)
        self.assertEqual(queue.peek(), "soot_skitterer")
        self.assertEqual(
            queue.snapshot(), ["soot_skitterer", "wisp_phantom", "blight_golem"]
        )

        self.assertEqual(queue.dequeue(), "soot_skitterer")
        self.assertEqual(queue.dequeue(), "wisp_phantom")
        self.assertEqual(queue.size(), 1)
        self.assertEqual(queue.dequeue(), "blight_golem")
        self.assertTrue(queue.is_empty())

        # Re-enqueue after draining completely to ensure tail pointer was reset.
        queue.enqueue("wisp_phantom")
        self.assertEqual(queue.peek(), "wisp_phantom")
        self.assertEqual(queue.size(), 1)

    def test_empty_dequeue_and_peek_raise(self) -> None:
        queue = WaveQueue()
        with self.assertRaises(EmptyStructureError):
            queue.dequeue()
        with self.assertRaises(EmptyStructureError):
            queue.peek()


if __name__ == "__main__":
    unittest.main()
