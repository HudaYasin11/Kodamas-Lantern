"""Bounded, chronological instrumentation of engine-level DSA operations."""

from dataclasses import dataclass
from time import monotonic


@dataclass(slots=True)
class Link:
    value: tuple = ()
    next: "Link | None" = None


class OperationLog:
    """Overwrite the oldest linked slot in O(1), with bounded storage."""

    def __init__(self, capacity: int = 256):
        if capacity < 1:
            raise ValueError("A ring needs at least one slot.")
        self.capacity = capacity
        self.first = self.write = Link()
        tail = self.first
        for _ in range(capacity - 1):
            tail.next = Link()
            tail = tail.next
        tail.next = self.first
        self.total = 0
        self.counts = {}

    def add(self, group: str, action: str, complexity: str, caption: str):
        self.total += 1
        self.counts[group] = self.counts.get(group, 0) + 1
        self.write.value = (self.total, monotonic(), group, action, complexity, caption)
        self.write = self.write.next
        if self.total >= self.capacity:
            self.first = self.write

    def since(self, cursor: int = 0) -> list:
        """Read without draining, so polling cannot change simulation state."""
        records = []
        slot = self.first
        for _ in range(min(self.total, self.capacity)):
            if slot.value[0] > cursor:
                records.append(slot.value)
            slot = slot.next
        return records

