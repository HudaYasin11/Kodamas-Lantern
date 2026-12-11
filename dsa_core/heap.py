"""Array-backed binary heaps and non-destructive Leaderboard.

Implements ``MinHeap`` (used by Glow-Lanterns for closest-to-Shrine targeting
and by A* as the open set), ``MaxHeap`` (used by Ember Braziers for highest-HP
Golem targeting), and ``Leaderboard`` (top-k survival score queries without
destroying the underlying ``MaxHeap``).
"""

from __future__ import annotations

from typing import Any, Iterable

from .exceptions import EmptyStructureError, InvalidActionError
from .linear import _snapshot_value


class _BinaryHeap:
    """Shared array-backed binary heap base class.

    Purpose:
        Centralizes dynamic array storage, deterministic tie-breaking, and
        heapify algorithms so ``MinHeap`` and ``MaxHeap`` differ only in their
        pairwise priority comparison.
    Time Complexity:
        insert/extract_root: O(log n) amortized; peek/size/is_empty/clear: O(1);
        build_from/snapshot: O(n).
    Space Complexity:
        O(n) for n stored entries.
    """

    _INITIAL_CAPACITY: int = 16

    def __init__(self) -> None:
        """Initialize an empty binary heap with a fixed initial backing array.

        Purpose:
            Allocates a raw index-addressed array instead of calling Python
            list mutators like ``append`` or ``pop``.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._capacity: int = self._INITIAL_CAPACITY
        self._data: list[Any] = [None] * self._capacity
        self._size: int = 0
        self._tie_counter: int = 0

    def _has_higher_priority(
        self,
        candidate: tuple[Any, int, Any],
        other: tuple[Any, int, Any],
    ) -> bool:
        """Return ``True`` if ``candidate`` should sit above ``other`` in the heap.

        Purpose:
            Abstract hook overridden by ``MinHeap`` and ``MaxHeap`` so all
            heap mechanics remain shared without duplicated code.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        raise NotImplementedError("Subclasses must implement _has_higher_priority.")

    def _resize(self, new_capacity: int) -> None:
        """Allocate a new backing array and copy active elements by index.

        Purpose:
            Maintains amortized O(1) array growth while treating Python lists
            strictly as raw index-based buffers.
        Time Complexity:
            O(n)
        Space Complexity:
            O(new_capacity)
        """
        new_data: list[Any] = [None] * new_capacity
        for idx in range(self._size):
            new_data[idx] = self._data[idx]
        self._data = new_data
        self._capacity = new_capacity

    def bubble_up(self, index: int) -> None:
        """Restore heap order upward starting from ``index``.

        Purpose:
            Moves a newly inserted entry toward the root until its parent has
            higher (or equal) priority.
        Time Complexity:
            O(log n)
        Space Complexity:
            O(1)
        """
        current = index
        while current > 0:
            parent = (current - 1) // 2
            if self._has_higher_priority(self._data[current], self._data[parent]):
                temp = self._data[current]
                self._data[current] = self._data[parent]
                self._data[parent] = temp
                current = parent
            else:
                break

    def bubble_down(self, index: int) -> None:
        """Restore heap order downward starting from ``index``.

        Purpose:
            Sifts a displaced root (or Floyd heapify element) down to its
            proper level by swapping with the higher-priority child.
        Time Complexity:
            O(log n)
        Space Complexity:
            O(1)
        """
        current = index
        while True:
            left = 2 * current + 1
            right = 2 * current + 2
            best = current

            if left < self._size and self._has_higher_priority(
                self._data[left], self._data[best]
            ):
                best = left
            if right < self._size and self._has_higher_priority(
                self._data[right], self._data[best]
            ):
                best = right

            if best == current:
                break

            temp = self._data[current]
            self._data[current] = self._data[best]
            self._data[best] = temp
            current = best

    def insert(self, key: Any, item: Any = None) -> None:
        """Insert ``(key, item)`` into the heap using a monotonic tie counter.

        Purpose:
            Assigns a unique ``tie_counter`` to every entry so equal keys
            never compare arbitrary ``item`` payloads and always break ties
            deterministically in insertion order.
        Time Complexity:
            O(log n) amortized (O(n) on rare capacity-doubling resize).
        Space Complexity:
            O(1) amortized.
        """
        entry = (key, self._tie_counter, item)
        self._tie_counter += 1
        self._insert_entry(entry)

    def _insert_entry(self, entry: tuple[Any, int, Any]) -> None:
        """Insert an entry without changing its original tie counter.

        Purpose: Share heap insertion between new and restored entries.
        Time Complexity: O(log n) amortized, O(n) when growing the array.
        Space Complexity: O(1) auxiliary, O(n) when growing the array.
        """
        if self._size == self._capacity:
            self._resize(self._capacity * 2)
        self._data[self._size] = entry
        self._size += 1
        self.bubble_up(self._size - 1)

    def extract_root(self) -> tuple[Any, Any]:
        """Remove and return the root ``(key, item)`` pair.

        Purpose:
            Provides the highest-priority target for towers or minimum f-score
            tile for A*, raising ``EmptyStructureError`` when empty.
        Time Complexity:
            O(log n)
        Space Complexity:
            O(1)
        """
        key, _, item = self._extract_entry()
        return key, item

    def _extract_entry(self) -> tuple[Any, int, Any]:
        """Remove and return the root entry with its tie counter.

        Purpose: Keep the original priority available for leaderboard queries.
        Time Complexity: O(log n).
        Space Complexity: O(1).
        """
        if self._size == 0:
            raise EmptyStructureError("Cannot extract_root from an empty heap.")

        root_entry = self._data[0]
        last_index = self._size - 1
        self._data[0] = self._data[last_index]
        self._data[last_index] = None
        self._size -= 1

        if self._size > 0:
            self.bubble_down(0)

        return root_entry

    def peek(self) -> tuple[Any, Any]:
        """Return the root ``(key, item)`` pair without removing it.

        Purpose:
            Lets towers inspect their primary target in constant time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if self._size == 0:
            raise EmptyStructureError("Cannot peek at an empty heap.")
        root_entry = self._data[0]
        return (root_entry[0], root_entry[2])

    def size(self) -> int:
        """Return the number of entries currently in the heap.

        Purpose:
            Reports active heap size in constant time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._size

    def is_empty(self) -> bool:
        """Return ``True`` if the heap has no entries.

        Purpose:
            Guards extractions and loop conditions in O(1) time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._size == 0

    def clear(self) -> None:
        """Remove all entries and reset the backing array.

        Purpose:
            Resets targeting heaps between combat ticks or waves.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._capacity = self._INITIAL_CAPACITY
        self._data = [None] * self._capacity
        self._size = 0

    def build_from(self, items: Iterable[tuple[Any, Any]]) -> None:
        """Replace heap contents using Floyd's bottom-up O(n) heapify.

        Purpose:
            Builds a valid heap from an iterable of ``(key, item)`` pairs in
            linear time instead of O(n log n) repeated insertions.
        Time Complexity:
            O(n), because most nodes lie near the leaves and sift only a few steps.
        Space Complexity:
            O(n)
        """
        self.clear()
        for pair in items:
            if not isinstance(pair, tuple) or len(pair) != 2:
                raise InvalidActionError(
                    "build_from items must be (key, item) 2-tuples."
                )
            key, item = pair
            if self._size == self._capacity:
                self._resize(self._capacity * 2)
            self._data[self._size] = (key, self._tie_counter, item)
            self._tie_counter += 1
            self._size += 1

        # Bottom-up heapify skips all leaves (indices >= size // 2) because
        # single-node subtrees already satisfy the heap invariant.
        start_index = (self._size // 2) - 1
        for idx in range(start_index, -1, -1):
            self.bubble_down(idx)

    def snapshot(self) -> list[Any]:
        """Return heap keys in level-order array representation.

        Purpose:
            Allows the X-Ray DSA Inspector to draw both the backing array and
            its implicit binary tree structure.
        Time Complexity:
            O(n) for scalar values. Nested payloads also incur traversal cost.
        Space Complexity:
            O(n) for scalar values, plus space for copied nested payloads.
        """
        result: list[Any] = [None] * self._size
        for idx in range(self._size):
            result[idx] = _snapshot_value(self._data[idx][0])
        return result


class MinHeap(_BinaryHeap):
    """Binary Min-Heap ordered by smallest key first.

    Purpose:
        Powers Glow-Lantern targeting (smallest remaining distance to the
        Heart-Tree Shrine) and the A* pathfinder's priority open set.
    Time Complexity:
        insert/extract_root: O(log n); peek: O(1); build_from: O(n).
    Space Complexity:
        O(n)
    """

    def _has_higher_priority(
        self,
        candidate: tuple[Any, int, Any],
        other: tuple[Any, int, Any],
    ) -> bool:
        """Compare two entries so smaller keys (and earlier ties) rise to root.

        Purpose:
            Specializes ``_BinaryHeap`` for minimum-key ordering.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if candidate[0] < other[0]:
            return True
        if candidate[0] == other[0] and candidate[1] < other[1]:
            return True
        return False


class MaxHeap(_BinaryHeap):
    """Binary Max-Heap ordered by largest key first.

    Purpose:
        Powers Ember Brazier targeting (highest-HP Blight Golems) and the
        persistent player survival ``Leaderboard``.
    Time Complexity:
        insert/extract_root: O(log n); peek: O(1); build_from: O(n).
    Space Complexity:
        O(n)
    """

    def _has_higher_priority(
        self,
        candidate: tuple[Any, int, Any],
        other: tuple[Any, int, Any],
    ) -> bool:
        """Compare two entries so larger keys (and earlier ties) rise to root.

        Purpose:
            Specializes ``_BinaryHeap`` for maximum-key ordering.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if candidate[0] > other[0]:
            return True
        if candidate[0] == other[0] and candidate[1] < other[1]:
            return True
        return False


class Leaderboard:
    """High-score leaderboard backed by a persistent ``MaxHeap``.

    Purpose:
        Tracks player survival scores and retrieves the top ``k`` runs without
        destroying the underlying heap state.
    Time Complexity:
        add_score: O(log n); top_k: O(k log n).
    Space Complexity:
        O(n) for stored scores (plus O(k) temporary buffer during top_k).
    """

    def __init__(self) -> None:
        """Initialize an empty ``MaxHeap``-backed leaderboard.

        Purpose:
            Prepares score tracking for player runs.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._heap: MaxHeap = MaxHeap()

    def add_score(self, name: str, score: int | float) -> None:
        """Record a player's score on the leaderboard.

        Purpose:
            Inserts ``(score, name)`` into the ``MaxHeap`` so the highest score
            always remains at the root.
        Time Complexity:
            O(log n)
        Space Complexity:
            O(1) amortized.
        """
        if not isinstance(name, str) or not name:
            raise InvalidActionError("Player name must be a non-empty string.")
        self._heap.insert(score, name)

    def top_k(self, k: int) -> list[tuple[str, int | float]]:
        """Return the top ``k`` ``(name, score)`` entries without destroying the heap.

        Purpose:
            Extracts ``k`` roots into a temporary buffer and immediately
            re-inserts them so subsequent queries see all scores intact.
        Time Complexity:
            O(k log n)
        Space Complexity:
            O(k)
        """
        if k < 0:
            raise InvalidActionError("k must be non-negative.")

        total = self._heap.size()
        count = k if k < total else total
        if count == 0:
            return []

        extracted: list[Any] = [None] * count
        result: list[Any] = [None] * count

        for idx in range(count):
            entry = self._heap._extract_entry()
            extracted[idx] = entry
            score, _, name = entry
            result[idx] = (name, score)

        # Preserve insertion order among ties, including scores left in the heap.
        for idx in range(count):
            self._heap._insert_entry(extracted[idx])

        return result

    def size(self) -> int:
        """Return the number of recorded scores.

        Purpose:
            Reports leaderboard size in O(1) time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._heap.size()

    def is_empty(self) -> bool:
        """Return ``True`` if no scores have been added yet.

        Purpose:
            Checks leaderboard emptiness in O(1) time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._heap.is_empty()

    def snapshot(self) -> list[Any]:
        """Return the underlying ``MaxHeap`` array-order key snapshot.

        Purpose:
            Exposes internal heap structure to the X-Ray DSA Inspector.
        Time Complexity:
            O(n) for scalar values. Nested payloads also incur traversal cost.
        Space Complexity:
            O(n) for scalar values, plus space for copied nested payloads.
        """
        return self._heap.snapshot()
