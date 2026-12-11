"""Separate-chaining hash table with polynomial rolling hash.

Stores Spirit Lantern blueprints (``"glow_lantern"``, ``"frost_bell_chime"``,
``"ember_brazier"``) and Blight Spirit bestiary entries (``"soot_skitterer"``,
``"wisp_phantom"``, ``"blight_golem"``) for O(1) average lookup without using
Python's built-in ``dict``.
"""

from __future__ import annotations

from typing import Any

from .exceptions import InvalidActionError, KeyNotFoundError


class HashNode:
    """Linked-list node inside a hash table bucket chain.

    Purpose:
        Stores a ``(key, value)`` pair and a ``next`` pointer to resolve hash
        collisions via separate chaining.
    Time Complexity:
        O(1) to construct.
    Space Complexity:
        O(1) per node.
    """

    __slots__ = ("key", "value", "next")

    def __init__(self, key: str, value: Any, next: HashNode | None = None) -> None:
        """Initialize a hash chain node.

        Purpose:
            Binds key, value, and optional next node in constant time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self.key: str = key
        self.value: Any = value
        self.next: HashNode | None = next


class ChainedHashTable:
    """Custom hash table using polynomial rolling hash and separate chaining.

    Purpose:
        Provides O(1) average-case rulebook lookups for tower and enemy stats
        while tracking collisions and resizing automatically when load factor
        exceeds 0.75.
    Time Complexity:
        put/get/remove/contains: O(1) average, O(n) worst-case;
        keys/bucket_snapshot/snapshot/_resize: O(n + k) where k is capacity.
    Space Complexity:
        O(n + k) for n entries and k bucket slots.
    """

    _HASH_BASE: int = 31
    _HASH_MOD: int = 1_000_000_007
    _MAX_LOAD_FACTOR: float = 0.75

    def __init__(self, capacity: int = 16) -> None:
        """Initialize an empty chained hash table with ``capacity`` buckets.

        Purpose:
            Allocates a fixed array of ``None`` head pointers and initializes
            size and collision counters.
        Time Complexity:
            O(k) where k is ``capacity``.
        Space Complexity:
            O(k)
        """
        if capacity < 1:
            raise InvalidActionError("Hash table capacity must be at least 1.")
        self._capacity: int = capacity
        self._buckets: list[HashNode | None] = [None] * capacity
        self._size: int = 0
        self.collision_count: int = 0

    def _hash(self, key: str, capacity: int | None = None) -> int:
        """Compute bucket index via polynomial rolling hash.

        Purpose:
            Converts string keys deterministically into ``[0, capacity - 1]``
            using ``h = (h * 31 + ord(ch)) % 1_000_000_007``.
        Time Complexity:
            O(L) where L is the string length of ``key``.
        Space Complexity:
            O(1)
        """
        if not isinstance(key, str):
            raise InvalidActionError("ChainedHashTable keys must be strings.")
        mod_cap = self._capacity if capacity is None else capacity
        h = 0
        for ch in key:
            h = (h * self._HASH_BASE + ord(ch)) % self._HASH_MOD
        return h % mod_cap

    def _resize(self, new_capacity: int) -> None:
        """Double bucket capacity and rehash all existing nodes.

        Purpose:
            Keeps average chain lengths small (<= 0.75) so lookups stay O(1)
            even as many entity rules are registered.
        Time Complexity:
            O(n + k) where n is entries and k is new_capacity.
        Space Complexity:
            O(n + k)
        """
        new_buckets: list[HashNode | None] = [None] * new_capacity
        for idx in range(self._capacity):
            current = self._buckets[idx]
            while current is not None:
                next_node = current.next
                new_idx = self._hash(current.key, new_capacity)
                if new_buckets[new_idx] is not None:
                    self.collision_count += 1
                current.next = new_buckets[new_idx]
                new_buckets[new_idx] = current
                current = next_node
        self._buckets = new_buckets
        self._capacity = new_capacity

    def put(self, key: str, value: Any) -> None:
        """Insert a key-value pair or update the value if the key already exists.

        Purpose:
            Registers or updates a tower or enemy blueprint in O(1) average
            time and triggers capacity doubling when load factor > 0.75.
        Time Complexity:
            O(1) average (O(n + k) on resize).
        Space Complexity:
            O(1) amortized.
        """
        idx = self._hash(key)
        current = self._buckets[idx]
        while current is not None:
            if current.key == key:
                current.value = value
                return
            current = current.next

        # Only count a collision when inserting a brand-new key into a
        # bucket that already contains at least one other key.
        if self._buckets[idx] is not None:
            self.collision_count += 1

        self._buckets[idx] = HashNode(key, value, self._buckets[idx])
        self._size += 1

        if self.load_factor() > self._MAX_LOAD_FACTOR:
            self._resize(self._capacity * 2)

    def get(self, key: str) -> Any:
        """Retrieve the value associated with ``key``.

        Purpose:
            Walks only the target bucket's chain and raises ``KeyNotFoundError``
            when the key is absent.
        Time Complexity:
            O(1) average, O(n) worst-case.
        Space Complexity:
            O(1)
        """
        idx = self._hash(key)
        current = self._buckets[idx]
        while current is not None:
            if current.key == key:
                return current.value
            current = current.next
        raise KeyNotFoundError(f"Key {key!r} not found in ChainedHashTable.")

    def remove(self, key: str) -> Any:
        """Delete ``key`` from the table and return its stored value.

        Purpose:
            Unlinks the matching ``HashNode`` from its bucket chain and raises
            ``KeyNotFoundError`` if absent.
        Time Complexity:
            O(1) average, O(n) worst-case.
        Space Complexity:
            O(1)
        """
        idx = self._hash(key)
        prev: HashNode | None = None
        current = self._buckets[idx]
        while current is not None:
            if current.key == key:
                if prev is None:
                    self._buckets[idx] = current.next
                else:
                    prev.next = current.next
                current.next = None
                self._size -= 1
                return current.value
            prev = current
            current = current.next
        raise KeyNotFoundError(f"Cannot remove missing key {key!r}.")

    def contains(self, key: str) -> bool:
        """Return ``True`` if ``key`` is stored in the hash table.

        Purpose:
            Allows membership checks without catching ``KeyNotFoundError``.
        Time Complexity:
            O(1) average, O(n) worst-case.
        Space Complexity:
            O(1)
        """
        idx = self._hash(key)
        current = self._buckets[idx]
        while current is not None:
            if current.key == key:
                return True
            current = current.next
        return False

    def size(self) -> int:
        """Return the number of stored key-value entries.

        Purpose:
            Reports entry count in constant time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._size

    def capacity(self) -> int:
        """Return the current number of hash buckets.

        Purpose:
            Allows tests and the X-Ray inspector to observe table capacity.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._capacity

    def load_factor(self) -> float:
        """Return the current load factor (``size / capacity``).

        Purpose:
            Monitors table fullness against the 0.75 resize threshold.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return self._size / self._capacity

    def keys(self) -> list[str]:
        """Return a list of all keys stored in the hash table.

        Purpose:
            Collects every key across all buckets into a raw sized array.
        Time Complexity:
            O(n + k)
        Space Complexity:
            O(n)
        """
        result: list[Any] = [None] * self._size
        out_idx = 0
        for bucket_idx in range(self._capacity):
            current = self._buckets[bucket_idx]
            while current is not None:
                result[out_idx] = current.key
                out_idx += 1
                current = current.next
        return result

    def bucket_snapshot(self) -> list[list[str]]:
        """Return each bucket's linked chain as a list of key strings.

        Purpose:
            Visualizes exact bucket placement and hash collisions in the
            X-Ray DSA Inspector.
        Time Complexity:
            O(n + k)
        Space Complexity:
            O(n + k)
        """
        buckets_out: list[Any] = [None] * self._capacity
        for bucket_idx in range(self._capacity):
            chain_len = 0
            current = self._buckets[bucket_idx]
            while current is not None:
                chain_len += 1
                current = current.next

            chain_keys: list[Any] = [None] * chain_len
            current = self._buckets[bucket_idx]
            chain_idx = 0
            while current is not None:
                chain_keys[chain_idx] = current.key
                chain_idx += 1
                current = current.next

            buckets_out[bucket_idx] = chain_keys
        return buckets_out

    def snapshot(self) -> list[list[str]]:
        """Return JSON-friendly bucket chains for X-Ray inspection.

        Purpose:
            Satisfies the uniform ``snapshot()`` interface across ``dsa_core``.
        Time Complexity:
            O(n + k)
        Space Complexity:
            O(n + k)
        """
        return self.bucket_snapshot()
