# Project Rules — Kodama's Lantern: Shrine Defense

**Course:** Data Structures & Algorithms (BSCS — 3rd Semester), UET Lahore  
**Project:** *Kodama's Lantern: Shrine Defense*  
**Group Members:** Huda & Amreeha

These rules are mandatory for every module, commit, and future phase (`dsa_core/`, `engine/`, `web/`, `tests/`, `demos/`, `docs/`).

---

## Core Engineering & Viva Rules

1. **Python 3.11+, Standard Library Only.**  
   No third-party `pip` packages are allowed inside `dsa_core/`.

2. **Strict Separation of Concerns.**  
   `dsa_core/` is **100% pure Python**. It must never import from `engine/`, `web/`, or any UI, web, or game library.

3. **Zero STL / Built-in Shortcuts Inside `dsa_core/`.**  
   Forbidden inside `dsa_core/`:
   - Importing `heapq`, `collections`, `queue`, or `bisect`.
   - Calling `sorted()`, `list.sort()`, `min()`, `max()`, `set()`, or `dict()`.
   - Using `dict` or `set` literals (`{...}`) or `dict`/`set` comprehensions.
   - Python `list` objects may be used **only** as raw index-based arrays (`arr[i]`).

4. **Complete Complexity Documentation.**  
   Every class and every method inside `dsa_core/` must have a docstring specifying:
   - **Purpose** (what it does and why it exists in the game)
   - **Time Complexity** (Big-O)
   - **Space Complexity** (Big-O)

5. **JSON-Friendly Inspection via `snapshot()`.**  
   Every data structure must implement a `snapshot()` method returning only `list`, `tuple`, `int`, `float`, `str`, and `bool` values so the future **X-Ray DSA Inspector** UI can serialize and render internal state live.

6. **Viva-Ready Clarity.**  
   Use explicit type hints, descriptive variable and method names, small single-purpose functions, and comments that explain **WHY** design choices were made.

7. **Explicit Error Handling.**  
   Raise custom domain exceptions (`EmptyStructureError`, `KeyNotFoundError`, `InvalidActionError`) instead of silently returning `None` on invalid operations.

8. **Test Verification Gate.**  
   After every development step, run the full test suite (`python -m unittest discover -s tests -v`) and verify all tests—including the AST-based `test_forbidden_shortcuts.py`—pass cleanly.
