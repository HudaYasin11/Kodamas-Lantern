"""N-ary skill tree for Spirit Lantern tower evolutions and passive buffs.

Enforces hierarchical parent-to-child unlocks (e.g., Glow-Lantern ->
Frost-Bell Chime -> Blizzard Spire, and Glow-Lantern -> Ember Brazier ->
Astral Mirror) and aggregates unlocked passive stat bonuses via traversal.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .exceptions import InvalidActionError, KeyNotFoundError
from .linear import LinkedStack


@dataclass(frozen=True)
class BuffSummary:
    """Aggregated passive stat bonuses across all unlocked skills.

    Purpose:
        Replaces a Python ``dict`` return value with a strongly-typed,
        immutable summary of active tower buffs.
    Time Complexity:
        O(1)
    Space Complexity:
        O(1)
    """

    damage_bonus: float
    range_bonus: float
    slow_percent: float
    attack_speed_bonus: float

    def to_tuple(self) -> tuple[float, float, float, float]:
        """Return buffs as a JSON-friendly 4-tuple.

        Purpose:
            Supports serialization for the X-Ray inspector and UI overlays.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return (
            self.damage_bonus,
            self.range_bonus,
            self.slow_percent,
            self.attack_speed_bonus,
        )


class SkillNode:
    """Node inside the N-ary Spirit Lantern evolution tree.

    Purpose:
        Stores a skill's identity, unlock cost, unlock state, parent link,
        children array, and fixed passive combat buff modifiers.
    Time Complexity:
        __init__: O(1); attach_child: O(c) for c children of this node;
        snapshot: O(s) for subtree size s.
    Space Complexity:
        O(c) per node for c direct children.
    """

    def __init__(
        self,
        skill_id: str,
        name: str,
        unlock_cost: int,
        unlocked: bool = False,
        parent: SkillNode | None = None,
        damage_bonus: float = 0.0,
        range_bonus: float = 0.0,
        slow_percent: float = 0.0,
        attack_speed_bonus: float = 0.0,
    ) -> None:
        """Initialize a skill tree node with fixed buff fields.

        Purpose:
            Validates metadata and creates an empty child pointer array.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if not skill_id or not name:
            raise InvalidActionError("skill_id and name must be non-empty strings.")
        if unlock_cost < 0:
            raise InvalidActionError("unlock_cost cannot be negative.")
        self.skill_id: str = skill_id
        self.name: str = name
        self.unlock_cost: int = unlock_cost
        self.unlocked: bool = unlocked
        self.parent: SkillNode | None = parent
        self.children: list[SkillNode] = []
        self.damage_bonus: float = float(damage_bonus)
        self.range_bonus: float = float(range_bonus)
        self.slow_percent: float = float(slow_percent)
        self.attack_speed_bonus: float = float(attack_speed_bonus)

    def _append_child_array(self, child: SkillNode) -> None:
        """Attach ``child`` by reallocating the raw children array by index.

        Purpose:
            Avoids ``list.append()`` so ``dsa_core`` uses Python lists strictly
            as raw index-addressed arrays.
        Time Complexity:
            O(c) where c is the node's current child count.
        Space Complexity:
            O(c)
        """
        old_len = len(self.children)
        new_children: list[Any] = [None] * (old_len + 1)
        for idx in range(old_len):
            new_children[idx] = self.children[idx]
        new_children[old_len] = child
        self.children = new_children

    def snapshot(self) -> list[Any]:
        """Serialize this node and its subtree into nested JSON-friendly lists.

        Purpose:
            Produces a recursive list representation for the X-Ray Inspector.
        Time Complexity:
            O(s) for subtree size s.
        Space Complexity:
            O(s)
        """
        child_count = len(self.children)
        child_snaps: list[Any] = [None] * child_count
        for idx in range(child_count):
            child_snaps[idx] = self.children[idx].snapshot()

        return [
            self.skill_id,
            self.name,
            self.unlock_cost,
            self.unlocked,
            self.damage_bonus,
            self.range_bonus,
            self.slow_percent,
            self.attack_speed_bonus,
            child_snaps,
        ]


class NarySkillTree:
    """N-ary tree managing tower evolution prerequisites and buff aggregation.

    Purpose:
        Enforces parent-before-child Spirit Essence unlocks and computes total
        active tower buffs across all unlocked nodes.
    Time Complexity:
        find/add_child/aggregate_buffs/snapshot: O(n); depth/can_unlock/unlock:
        O(n) for lookup (O(h) once node reference is held).
    Space Complexity:
        O(n) for n skill nodes.
    """

    def __init__(self, root: SkillNode) -> None:
        """Create an N-ary skill tree anchored at ``root``.

        Purpose:
            Sets the root node (typically the starting Glow-Lantern skill).
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if root.parent is not None:
            raise InvalidActionError("Root SkillNode must not have a parent.")
        self._root: SkillNode = root

    def find(self, skill_id: str) -> SkillNode:
        """Locate a ``SkillNode`` by ``skill_id`` via iterative DFS.

        Purpose:
            Searches the tree using our custom ``LinkedStack`` instead of
            Python recursion, raising ``KeyNotFoundError`` if absent.
        Time Complexity:
            O(n) where n is the total number of skill nodes.
        Space Complexity:
            O(n) worst-case stack depth.
        """
        stack = LinkedStack()
        stack.push(self._root)
        while not stack.is_empty():
            node: SkillNode = stack.pop()
            if node.skill_id == skill_id:
                return node
            # Push children in reverse order so leftmost branches visit first.
            for idx in range(len(node.children) - 1, -1, -1):
                stack.push(node.children[idx])
        raise KeyNotFoundError(f"Skill {skill_id!r} not found in NarySkillTree.")

    def _contains_id(self, skill_id: str) -> bool:
        """Return ``True`` if ``skill_id`` already exists in the tree.

        Purpose:
            Prevents duplicate skill IDs during ``add_child``.
        Time Complexity:
            O(n)
        Space Complexity:
            O(n)
        """
        try:
            self.find(skill_id)
            return True
        except KeyNotFoundError:
            return False

    def add_child(self, parent_id: str, child: SkillNode) -> None:
        """Attach ``child`` under the node identified by ``parent_id``.

        Purpose:
            Builds the branching tower evolution hierarchy while rejecting
            missing parents or duplicate skill IDs.
        Time Complexity:
            O(n)
        Space Complexity:
            O(n)
        """
        if self._contains_id(child.skill_id):
            raise InvalidActionError(
                f"Duplicate skill_id {child.skill_id!r} cannot be added."
            )
        parent = self.find(parent_id)
        child.parent = parent
        parent._append_child_array(child)

    def depth(self, skill_id: str) -> int:
        """Return the depth of ``skill_id`` (root has depth 0).

        Purpose:
            Walks ``parent`` pointers up to the root in O(h) after locating the
            node.
        Time Complexity:
            O(n) to find the node, O(h) to walk parent pointers.
        Space Complexity:
            O(n)
        """
        node = self.find(skill_id)
        level = 0
        current = node.parent
        while current is not None:
            level += 1
            current = current.parent
        return level

    def can_unlock(self, skill_id: str, essence: int) -> tuple[bool, str]:
        """Check whether ``skill_id`` can be unlocked with ``essence`` Spirit Essence.

        Purpose:
            Validates unlock rules (not already unlocked, parent unlocked, and
            sufficient essence) and returns a clear reason string for the UI.
        Time Complexity:
            O(n)
        Space Complexity:
            O(n)
        """
        node = self.find(skill_id)
        if node.unlocked:
            return (False, f"{node.name} is already unlocked.")
        if node.parent is not None and not node.parent.unlocked:
            return (
                False,
                f"Prerequisite '{node.parent.name}' must be unlocked first.",
            )
        if essence < node.unlock_cost:
            return (
                False,
                f"Insufficient Spirit Essence: need {node.unlock_cost}, have {essence}.",
            )
        return (True, f"{node.name} is ready to unlock.")

    def unlock(self, skill_id: str, essence: int) -> int:
        """Unlock ``skill_id`` and return remaining Spirit Essence.

        Purpose:
            Enforces prerequisite and cost checks, marks the skill unlocked,
            and raises ``InvalidActionError`` if unlocking is illegal.
        Time Complexity:
            O(n)
        Space Complexity:
            O(n)
        """
        ok, reason = self.can_unlock(skill_id, essence)
        if not ok:
            raise InvalidActionError(reason)
        node = self.find(skill_id)
        node.unlocked = True
        return essence - node.unlock_cost

    def aggregate_buffs(self) -> BuffSummary:
        """Traverse the tree and sum passive buffs across all unlocked nodes.

        Purpose:
            Demonstrates O(n) tree traversal to compute cumulative Spirit
            Lantern combat bonuses without caching stale values.
        Time Complexity:
            O(n)
        Space Complexity:
            O(n)
        """
        total_damage = 0.0
        total_range = 0.0
        total_slow = 0.0
        total_speed = 0.0

        stack = LinkedStack()
        stack.push(self._root)
        while not stack.is_empty():
            node: SkillNode = stack.pop()
            if node.unlocked:
                total_damage += node.damage_bonus
                total_range += node.range_bonus
                total_slow += node.slow_percent
                total_speed += node.attack_speed_bonus
            for idx in range(len(node.children) - 1, -1, -1):
                stack.push(node.children[idx])

        return BuffSummary(
            damage_bonus=total_damage,
            range_bonus=total_range,
            slow_percent=total_slow,
            attack_speed_bonus=total_speed,
        )

    def snapshot(self) -> list[Any]:
        """Return nested lists representing the full skill tree for X-Ray view.

        Purpose:
            Serializes hierarchy, unlock states, and buff values without dicts.
        Time Complexity:
            O(n)
        Space Complexity:
            O(n)
        """
        return self._root.snapshot()


def build_default_skill_tree() -> NarySkillTree:
    """Construct the canonical *Kodama's Lantern* N-ary skill tree.

    Purpose:
        Creates the project's default evolution tree:
        Glow-Lantern (root, unlocked, 0) -> Frost-Bell Chime (80) &
        Ember Brazier (100); Frost-Bell Chime -> Blizzard Spire (150);
        Ember Brazier -> Astral Mirror (200).
    Time Complexity:
        O(1) (fixed 5-node tree).
    Space Complexity:
        O(1)
    """
    root = SkillNode(
        skill_id="glow_lantern",
        name="Glow-Lantern",
        unlock_cost=0,
        unlocked=True,
        damage_bonus=10.0,
        range_bonus=0.5,
        slow_percent=0.0,
        attack_speed_bonus=0.0,
    )
    tree = NarySkillTree(root)

    tree.add_child(
        "glow_lantern",
        SkillNode(
            skill_id="frost_bell_chime",
            name="Frost-Bell Chime",
            unlock_cost=80,
            unlocked=False,
            damage_bonus=5.0,
            range_bonus=0.5,
            slow_percent=25.0,
            attack_speed_bonus=0.0,
        ),
    )
    tree.add_child(
        "glow_lantern",
        SkillNode(
            skill_id="ember_brazier",
            name="Ember Brazier",
            unlock_cost=100,
            unlocked=False,
            damage_bonus=25.0,
            range_bonus=0.0,
            slow_percent=0.0,
            attack_speed_bonus=0.1,
        ),
    )
    tree.add_child(
        "frost_bell_chime",
        SkillNode(
            skill_id="blizzard_spire",
            name="Blizzard Spire",
            unlock_cost=150,
            unlocked=False,
            damage_bonus=12.0,
            range_bonus=1.0,
            slow_percent=40.0,
            attack_speed_bonus=0.15,
        ),
    )
    tree.add_child(
        "ember_brazier",
        SkillNode(
            skill_id="astral_mirror",
            name="Astral Mirror",
            unlock_cost=200,
            unlocked=False,
            damage_bonus=35.0,
            range_bonus=1.5,
            slow_percent=0.0,
            attack_speed_bonus=0.25,
        ),
    )

    return tree
