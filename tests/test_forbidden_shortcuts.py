"""AST-based static guard enforcing PROJECT_RULES.md inside dsa_core/."""

from __future__ import annotations

import ast
import json
import pathlib
import unittest

from dsa_core import (
    ActionRecord,
    ActionStack,
    ChainedHashTable,
    Leaderboard,
    LinkedStack,
    MaxHeap,
    MinHeap,
    WaveQueue,
    WeightedGridGraph,
    build_default_skill_tree,
)

BANNED_MODULES: set[str] = {
    "heapq",
    "collections",
    "queue",
    "bisect",
    "engine",
    "web",
    "pygame",
    "tkinter",
    "fastapi",
}

BANNED_CALL_NAMES: set[str] = {"sorted", "min", "max", "set", "dict"}
BANNED_LIST_ATTRS: set[str] = {"sort", "append", "extend", "reverse"}


def _is_json_friendly(value: object) -> bool:
    """Recursively verify that snapshot() values contain only JSON-safe primitives."""
    if isinstance(value, (bool, int, float, str)):
        return True
    if isinstance(value, (list, tuple)):
        return all(_is_json_friendly(item) for item in value)
    return False


class TestForbiddenShortcuts(unittest.TestCase):
    """Parse every Python file in dsa_core/ via ast to catch banned shortcuts."""

    def test_dsa_core_ast_rules(self) -> None:
        repo_root = pathlib.Path(__file__).resolve().parent.parent
        dsa_dir = repo_root / "dsa_core"
        py_files = sorted(dsa_dir.rglob("*.py"))
        self.assertGreater(len(py_files), 0)

        for py_path in py_files:
            source = py_path.read_text(encoding="utf-8")
            tree = ast.parse(source, filename=str(py_path))

            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top_mod = alias.name.split(".")[0]
                        self.assertNotIn(
                            top_mod,
                            BANNED_MODULES,
                            f"Banned import {alias.name!r} in {py_path.name}:{node.lineno}",
                        )
                elif isinstance(node, ast.ImportFrom):
                    if node.module is not None:
                        top_mod = node.module.split(".")[0]
                        self.assertNotIn(
                            top_mod,
                            BANNED_MODULES,
                            f"Banned import-from {node.module!r} in {py_path.name}:{node.lineno}",
                        )
                elif isinstance(node, ast.Call):
                    if isinstance(node.func, ast.Name):
                        self.assertNotIn(
                            node.func.id,
                            BANNED_CALL_NAMES,
                            f"Banned call {node.func.id}() in {py_path.name}:{node.lineno}",
                        )
                    elif isinstance(node.func, ast.Attribute):
                        if node.func.attr in BANNED_LIST_ATTRS | BANNED_CALL_NAMES:
                            self.fail(
                                f"Banned list method .{node.func.attr}() in {py_path.name}:{node.lineno}"
                            )
                elif isinstance(node, ast.Dict):
                    self.fail(f"Banned dict literal in {py_path.name}:{node.lineno}")
                elif isinstance(node, ast.Set):
                    self.fail(f"Banned set literal in {py_path.name}:{node.lineno}")
                elif isinstance(node, ast.DictComp):
                    self.fail(f"Banned dict comprehension in {py_path.name}:{node.lineno}")
                elif isinstance(node, ast.SetComp):
                    self.fail(f"Banned set comprehension in {py_path.name}:{node.lineno}")

    def test_all_snapshots_are_json_friendly(self) -> None:
        stack = LinkedStack()
        stack.push("kael")
        self.assertTrue(_is_json_friendly(stack.snapshot()))

        actions = ActionStack()
        actions.push(ActionRecord("place", 2, 3, "glow_lantern", 50, 0))
        self.assertTrue(_is_json_friendly(actions.snapshot()))

        queue = WaveQueue()
        queue.enqueue("soot_skitterer")
        self.assertTrue(_is_json_friendly(queue.snapshot()))

        min_h = MinHeap()
        min_h.insert(4, "wisp_phantom")
        self.assertTrue(_is_json_friendly(min_h.snapshot()))

        max_h = MaxHeap()
        max_h.insert(500, "blight_golem")
        self.assertTrue(_is_json_friendly(max_h.snapshot()))

        board = Leaderboard()
        board.add_score("Kael", 1000)
        self.assertTrue(_is_json_friendly(board.snapshot()))

        graph = WeightedGridGraph(4, 3)
        self.assertTrue(_is_json_friendly(graph.snapshot()))

        tree = build_default_skill_tree()
        self.assertTrue(_is_json_friendly(tree.snapshot()))

        table = ChainedHashTable()
        table.put("ember_brazier", ("tower", 100))
        self.assertTrue(_is_json_friendly(table.snapshot()))


    def test_snapshots_convert_opaque_payloads_without_changing_storage(self) -> None:
        payload = [object(), float("inf")]
        payload.append(payload)
        stack = LinkedStack()
        stack.push(payload)
        queue = WaveQueue()
        queue.enqueue(payload)
        heap = MinHeap()
        heap.insert(object())
        for structure in (stack, queue, heap):
            snapshot = structure.snapshot()
            self.assertTrue(_is_json_friendly(snapshot))
            json.dumps(snapshot, allow_nan=False)
        self.assertEqual(stack.snapshot(), [["<object>", "inf", "<cycle>"]])
        self.assertIs(stack.peek(), payload)
        self.assertIs(queue.peek(), payload)


if __name__ == "__main__":
    unittest.main()
