"""Pointer-based linear data structures for *Kodama's Lantern: Shrine Defense*.

Implements a singly-linked LIFO stack (``LinkedStack``), an immutable build
history record (``ActionRecord``), a build-phase undo stack (``ActionStack``),
and a head/tail pointer-based FIFO queue (``WaveQueue``).
"""

from __future__ import annotations

from dataclasses import dataclass
from math import isfinite
from typing import Any

from .exceptions import EmptyStructureError, InvalidActionError


def _snapshot_value(
    value: Any, ancestors: tuple[Any, Any] | None = None
) -> Any:
    """Convert a payload to detached values for the inspector.

    Purpose:
        Preserve primitive data and display unsupported objects by type name.
        Track ancestor containers by identity so cycles terminate.
    Time Complexity:
        O(p * h) worst case for p payload values and nesting depth h + 1.
    Space Complexity:
        O(p + h) including the snapshot and recursion stack.
    """
    if isinstance(value, ActionRecord):
        value = value.to_tuple()
    if type(value) in (bool, int, str):
        return value
    if type(value) is float:
        return value if isfinite(value) else str(value)
    if type(value) in (list, tuple):
        ancestor = ancestors
        while ancestor is not None:
            container, ancestor = ancestor
            if container is value:
                return "<cycle>"
        lineage = (value, ancestors)
        result: list[Any] = [None] * len(value)
        for index in range(len(value)):
            result[index] = _snapshot_value(value[index], lineage)
        return tuple(result) if type(value) is tuple else result
    return f"<{type(value).__name__}>"


class Node:
    """Singly-linked node storing a value and a reference to the next node.

    Purpose:
        Serves as the atomic building block for pointer-based ``LinkedStack``
        and ``WaveQueue`` without relying on Python ``list`` storage.
    Time Complexity:
        O(1) to construct.
    Space Complexity:
        O(1) per node.
    """

    __slots__ = ("value", "next")

    def __init__(self, value: Any, next: Node | None = None) -> None:
        """Initialize a node with a payload and optional next pointer.

        Purpose:
            Binds ``value`` and links ``next`` in constant time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self.value: Any = value
        self.next: Node | None = next


class LinkedStack:
    """Pointer-based Last-In, First-Out (LIFO) stack.

    Purpose:
        Provides O(1) push, pop, and peek using explicit ``Node`` pointers
        with zero internal Python lists.
    Time Complexity:
        push/pop/peek/is_empty/size/clear: O(1); snapshot: O(n).
    Space Complexity:
        O(n) for n stored elements.
    """

    def __init__(self) -> None:
        """Create an empty pointer-based stack.

        Purpose:
            Initializes the top pointer to ``None`` and size counter to ``0``.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._top: Node | None = None
        self._size: int = 0

    def push(self, value: Any) -> None:
        """Push a value onto the top of the stack.

        Purpose:
            Prepends a new ``Node`` before ``_top`` so the newest element is
            always removed first.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        # Linking the new node directly to the current _top avoids shifting
        # any existing elements and guarantees strict O(1) push.
        self._top = Node(value, self._top)
        self._size += 1

    def pop(self) -> Any:
        """Remove and return the top value from the stack.

        Purpose:
            Advances ``_top`` to the next node and returns the popped payload,
            raising ``EmptyStructureError`` if the stack is empty.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if self._top is None:
            raise EmptyStructureError("Cannot pop from an empty LinkedStack.")
        node = self._top
        self._top = node.next
        # Break the outgoing pointer so popped nodes do not retain references.
        node.next = None
        self._size -= 1
        return node.value

    def peek(self) -> Any:
        """Return the top value without removing it.

        Purpose:
            Allows inspecting the most recent item while keeping stack state
            unchanged.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if self._top is None:
            raise EmptyStructureError("Cannot peek at an empty LinkedStack.")
        return self._top.value

    def is_empty(self) -> bool:
        """Return ``True`` if the stack contains no elements.

        Purpose:
            Provides a constant-time emptiness guard before popping or peeking.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._size == 0

    def size(self) -> int:
        """Return the number of elements currently in the stack.

        Purpose:
            Maintains an explicit counter so size queries run in O(1) instead
            of walking the linked chain in O(n).
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._size

    def clear(self) -> None:
        """Remove all elements from the stack.

        Purpose:
            Resets ``_top`` and ``_size`` in O(1) so the stack can be reused
            between Dusk planning phases.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._top = None
        self._size = 0

    def snapshot(self) -> list[Any]:
        """Return all stacked values in top-first order for X-Ray inspection.

        Purpose:
            Serializes the linked chain into a fixed-size JSON-friendly array
            ordered from top (index 0) to bottom.
        Time Complexity:
            O(n) for scalar values. Nested payloads also incur traversal cost.
        Space Complexity:
            O(n) for scalar values, plus space for copied nested payloads.
        """
        result: list[Any] = [None] * self._size
        current = self._top
        index = 0
        while current is not None:
            result[index] = _snapshot_value(current.value)
            current = current.next
            index += 1
        return result


@dataclass(frozen=True)
class ActionRecord:
    """Immutable record of a single Spirit Lantern placement or upgrade action.

    Purpose:
        Captures everything needed to roll back Kael's latest build-phase
        move and refund exact Spirit Essence without mutating historical state.
    Time Complexity:
        O(1) to construct and validate.
    Space Complexity:
        O(1)
    """

    action_type: str
    x: int
    y: int
    tower_type: str
    cost_paid: int
    previous_level: int

    def __post_init__(self) -> None:
        """Validate action record invariants upon construction.

        Purpose:
            Prevents malformed action records from entering the undo history.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if self.action_type != "place" and self.action_type != "upgrade":
            raise InvalidActionError(
                f"action_type must be 'place' or 'upgrade', got {self.action_type!r}."
            )
        if not self.tower_type:
            raise InvalidActionError("tower_type must be a non-empty string.")
        if self.cost_paid < 0:
            raise InvalidActionError("cost_paid cannot be negative.")
        if self.previous_level < 0:
            raise InvalidActionError("previous_level cannot be negative.")

    def to_tuple(self) -> tuple[str, int, int, str, int, int]:
        """Convert this record into a JSON-friendly tuple.

        Purpose:
            Enables ``ActionStack.snapshot()`` to emit pure primitives without
            using Python dictionaries or custom objects.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return (
            self.action_type,
            self.x,
            self.y,
            self.tower_type,
            self.cost_paid,
            self.previous_level,
        )


class ActionStack:
    """Build-phase undo stack built on top of ``LinkedStack``.

    Purpose:
        Tracks Kael's Spirit Lantern placements and upgrades during the Dusk
        Planning phase so Undo rolls back the newest change in O(1) time.
    Time Complexity:
        push/pop/peek/is_empty/size/clear: O(1); snapshot: O(n).
    Space Complexity:
        O(n) for n recorded build actions.
    """

    def __init__(self) -> None:
        """Initialize an empty build-action undo stack.

        Purpose:
            Composes a ``LinkedStack`` rather than duplicating pointer logic.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._stack: LinkedStack = LinkedStack()

    def push(self, record: ActionRecord) -> None:
        """Push an ``ActionRecord`` onto the undo stack.

        Purpose:
            Records a validated build action so it can be undone in LIFO order.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if not isinstance(record, ActionRecord):
            raise InvalidActionError("ActionStack only accepts ActionRecord instances.")
        self._stack.push(record)

    def pop(self) -> ActionRecord:
        """Pop and return the most recent ``ActionRecord``.

        Purpose:
            Retrieves the latest Spirit Lantern change to revert the grid and
            refund Spirit Essence.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._stack.pop()

    def peek(self) -> ActionRecord:
        """Return the most recent ``ActionRecord`` without removing it.

        Purpose:
            Lets the UI preview which tower action will be undone next.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._stack.peek()

    def is_empty(self) -> bool:
        """Return ``True`` when there are no build actions to undo.

        Purpose:
            Allows the game controller to disable the Undo button when empty.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._stack.is_empty()

    def size(self) -> int:
        """Return the number of recorded actions on the undo stack.

        Purpose:
            Reports stack depth to both gameplay logic and the X-Ray HUD.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._stack.size()

    def clear(self) -> None:
        """Discard all stored build actions.

        Purpose:
            Clears the undo history once a wave starts and placements lock in.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._stack.clear()

    def snapshot(self) -> list[tuple[str, int, int, str, int, int]]:
        """Return action records in top-first order as JSON-friendly tuples.

        Purpose:
            Powers the X-Ray DSA Inspector's Undo Stack view.
        Time Complexity:
            O(n)
        Space Complexity:
            O(n)
        """
        return self._stack.snapshot()


class WaveQueue:
    """Pointer-based First-In, First-Out (FIFO) queue with head and tail pointers.

    Purpose:
        Schedules Blight Spirits (Soot-Skitterers, Wisp Phantoms, Blight Golems)
        emerging from the Cursed Torii Gate and supports O(1) BFS traversal.
    Time Complexity:
        enqueue/dequeue/peek/is_empty/size/clear: O(1); snapshot: O(n).
    Space Complexity:
        O(n) for n queued elements.
    """

    def __init__(self) -> None:
        """Initialize an empty FIFO queue.

        Purpose:
            Sets both ``_head`` (front) and ``_tail`` (rear) pointers to
            ``None`` so both ends operate in O(1) time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._head: Node | None = None
        self._tail: Node | None = None
        self._size: int = 0

    def enqueue(self, value: Any) -> None:
        """Append a value to the rear of the queue.

        Purpose:
            Attaches a new ``Node`` at ``_tail`` so enemies spawn in the exact
            order they were scheduled.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        new_node = Node(value)
        if self._tail is None:
            # When the queue is empty, the new node is simultaneously head and tail.
            self._head = new_node
            self._tail = new_node
        else:
            self._tail.next = new_node
            self._tail = new_node
        self._size += 1

    def dequeue(self) -> Any:
        """Remove and return the front value from the queue.

        Purpose:
            Releases the next enemy from the Cursed Torii Gate or pops the next
            BFS frontier tile, raising ``EmptyStructureError`` when empty.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if self._head is None:
            raise EmptyStructureError("Cannot dequeue from an empty WaveQueue.")
        node = self._head
        self._head = node.next
        if self._head is None:
            # Keep _tail synchronized when the final element leaves the queue.
            self._tail = None
        node.next = None
        self._size -= 1
        return node.value

    def peek(self) -> Any:
        """Return the front value without removing it.

        Purpose:
            Inspects the next scheduled enemy or queued item in O(1) time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if self._head is None:
            raise EmptyStructureError("Cannot peek at an empty WaveQueue.")
        return self._head.value

    def is_empty(self) -> bool:
        """Return ``True`` if the queue holds no elements.

        Purpose:
            Lets the wave spawner and BFS loop check termination in O(1) time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._size == 0

    def size(self) -> int:
        """Return the number of items currently in the queue.

        Purpose:
            Tracks remaining enemies in the wave or current BFS frontier size.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._size

    def clear(self) -> None:
        """Empty the queue in constant time.

        Purpose:
            Resets ``_head``, ``_tail``, and ``_size`` between waves.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._head = None
        self._tail = None
        self._size = 0

    def snapshot(self) -> list[Any]:
        """Return all queued values in front-first order for X-Ray inspection.

        Purpose:
            Exposes the pending wave schedule from front (index 0) to rear.
        Time Complexity:
            O(n) for scalar values. Nested payloads also incur traversal cost.
        Space Complexity:
            O(n) for scalar values, plus space for copied nested payloads.
        """
        result: list[Any] = [None] * self._size
        current = self._head
        index = 0
        while current is not None:
            result[index] = _snapshot_value(current.value)
            current = current.next
            index += 1
        return result
