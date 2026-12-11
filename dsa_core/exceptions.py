"""Custom exceptions for the pure-Python ``dsa_core`` package.

Every structure raises one of these explicit errors instead of silently
returning ``None`` when an invalid operation or lookup occurs.
"""

from __future__ import annotations


class DSACoreError(Exception):
    """Base exception for all custom data structure errors.

    Purpose:
        Provides a single root exception class so callers can catch any
        ``dsa_core`` failure uniformly.
    Time Complexity:
        O(1)
    Space Complexity:
        O(1)
    """


class EmptyStructureError(DSACoreError):
    """Raised when popping, dequeuing, or peeking an empty structure.

    Purpose:
        Prevents silent ``None`` bugs when callers access an empty stack,
        queue, or heap.
    Time Complexity:
        O(1)
    Space Complexity:
        O(1)
    """


class KeyNotFoundError(DSACoreError):
    """Raised when a requested key or skill ID does not exist.

    Purpose:
        Makes missing lookups explicit in the hash table and skill tree.
    Time Complexity:
        O(1)
    Space Complexity:
        O(1)
    """


class InvalidActionError(DSACoreError):
    """Raised when an operation receives invalid arguments or violates rules.

    Purpose:
        Enforces invariants such as valid grid coordinates, legal action
        records, positive capacities, and skill-tree prerequisite rules.
    Time Complexity:
        O(1)
    Space Complexity:
        O(1)
    """
