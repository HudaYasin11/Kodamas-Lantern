"""Weighted grid graph, BFS reachability guard, and A* pathfinding.

Models the 16x10 forest clearing between the western Cursed Torii Gate
(start) and the eastern Heart-Tree Shrine (goal), enforcing at least one valid
path whenever Kael places a Spirit Lantern blocker.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .exceptions import InvalidActionError
from .heap import MinHeap
from .linear import LinkedStack, WaveQueue

TILE_GRASS: str = "grass"
TILE_SWAMP: str = "swamp"
TILE_BLOCKED: str = "blocked"

_COST_GRASS: int = 1
_COST_SWAMP: int = 3
_INF_SCORE: int = 1_000_000_000
_CARDINAL_DIRS: tuple[tuple[int, int], ...] = ((0, -1), (1, 0), (0, 1), (-1, 0))


@dataclass(frozen=True)
class AStarResult:
    """Immutable result bundle returned by ``astar_shortest_path``.

    Purpose:
        Provides both the optimal tile path for enemy movement and diagnostic
        metrics (``explored_order``, ``max_open_size``) for the X-Ray DSA
        Inspector.
    Time Complexity:
        O(1) to construct.
    Space Complexity:
        O(V) for path and explored_order arrays.
    """

    path: list[tuple[int, int]]
    total_cost: int
    explored_order: list[tuple[int, int]]
    max_open_size: int


class WeightedGridGraph:
    """2D weighted grid graph representing the 16x10 forest battlefield.

    Purpose:
        Stores terrain types (clear grass cost 1, thick mossy swamp cost 3,
        or Spirit Lantern blocked) in a raw 2D array and exposes 4-directional
        adjacency queries.
    Time Complexity:
        in_bounds/set_tile/get_tile/is_blocked/move_cost/block/unblock/neighbors:
        O(1); __init__/snapshot: O(W * H).
    Space Complexity:
        O(W * H) for width W and height H.
    """

    def __init__(self, width: int = 16, height: int = 10) -> None:
        """Create a ``width x height`` grid graph initialized to clear grass.

        Purpose:
            Allocates the 2D terrain array and validates positive dimensions.
        Time Complexity:
            O(W * H)
        Space Complexity:
            O(W * H)
        """
        if width <= 0 or height <= 0:
            raise InvalidActionError("Grid width and height must be positive.")
        self.width: int = width
        self.height: int = height
        self._grid: list[list[str]] = [[TILE_GRASS] * width for _ in range(height)]

    def in_bounds(self, x: int, y: int) -> bool:
        """Return ``True`` if ``(x, y)`` lies inside the grid boundaries.

        Purpose:
            Prevents out-of-range indexing across all graph operations.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        return 0 <= x < self.width and 0 <= y < self.height

    def _require_in_bounds(self, x: int, y: int) -> None:
        """Raise ``InvalidActionError`` when ``(x, y)`` is outside the grid.

        Purpose:
            Centralizes coordinate validation so callers fail fast with clear
            diagnostics instead of silent errors.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if not self.in_bounds(x, y):
            raise InvalidActionError(
                f"Coordinates ({x}, {y}) out of bounds for {self.width}x{self.height} grid."
            )

    def set_tile(self, x: int, y: int, tile_type: str) -> None:
        """Assign ``tile_type`` to cell ``(x, y)``.

        Purpose:
            Configures grass, mossy swamp, or blocked tiles on the battlefield.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._require_in_bounds(x, y)
        if (
            tile_type != TILE_GRASS
            and tile_type != TILE_SWAMP
            and tile_type != TILE_BLOCKED
        ):
            raise InvalidActionError(f"Unknown tile type: {tile_type!r}.")
        self._grid[y][x] = tile_type

    def get_tile(self, x: int, y: int) -> str:
        """Return the tile constant stored at ``(x, y)``.

        Purpose:
            Reads terrain state for rendering, validation, and blocker rollback.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._require_in_bounds(x, y)
        return self._grid[y][x]

    def is_blocked(self, x: int, y: int) -> bool:
        """Return ``True`` if tile ``(x, y)`` is blocked by a Spirit Lantern.

        Purpose:
            Lets BFS, A*, and placement logic test passability in O(1) time.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self._require_in_bounds(x, y)
        return self._grid[y][x] == TILE_BLOCKED

    def move_cost(self, x: int, y: int) -> int:
        """Return the traversal edge weight for entering tile ``(x, y)``.

        Purpose:
            Returns 1 for clear grass and 3 for thick mossy swamp, raising
            ``InvalidActionError`` if the tile is blocked.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        tile = self.get_tile(x, y)
        if tile == TILE_GRASS:
            return _COST_GRASS
        if tile == TILE_SWAMP:
            return _COST_SWAMP
        raise InvalidActionError(f"Blocked tile ({x}, {y}) has no traversal cost.")

    def neighbors(self, x: int, y: int) -> list[tuple[int, int]]:
        """Return unblocked 4-directional neighbor coordinates of ``(x, y)``.

        Purpose:
            Computes graph adjacency on the fly without storing redundant
            edge lists for every tile.
        Time Complexity:
            O(1) (checks at most 4 cardinal directions).
        Space Complexity:
            O(1)
        """
        self._require_in_bounds(x, y)
        buf: list[Any] = [None] * 4
        count = 0
        for dx, dy in _CARDINAL_DIRS:
            nx = x + dx
            ny = y + dy
            if self.in_bounds(nx, ny) and self._grid[ny][nx] != TILE_BLOCKED:
                buf[count] = (nx, ny)
                count += 1
        return buf[:count]

    def block(self, x: int, y: int) -> None:
        """Mark tile ``(x, y)`` as blocked.

        Purpose:
            Places an obstacle vertex on the grid (e.g., a Spirit Lantern).
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        self.set_tile(x, y, TILE_BLOCKED)

    def unblock(self, x: int, y: int, restore_tile: str = TILE_GRASS) -> None:
        """Clear a blocked tile back to ``restore_tile`` (default grass).

        Purpose:
            Restores passability when undoing or rolling back a placement.
        Time Complexity:
            O(1)
        Space Complexity:
            O(1)
        """
        if restore_tile == TILE_BLOCKED:
            raise InvalidActionError("unblock restore_tile cannot be TILE_BLOCKED.")
        self.set_tile(x, y, restore_tile)

    def snapshot(self) -> list[list[str]]:
        """Return a deep copy of the 2D tile grid as JSON-friendly lists.

        Purpose:
            Lets the X-Ray DSA Inspector serialize terrain weights and walls.
        Time Complexity:
            O(W * H)
        Space Complexity:
            O(W * H)
        """
        grid_copy: list[list[str]] = [[TILE_GRASS] * self.width for _ in range(self.height)]
        for y in range(self.height):
            for x in range(self.width):
                grid_copy[y][x] = self._grid[y][x]
        return grid_copy


def bfs_can_reach_goal(
    graph: WeightedGridGraph,
    start: tuple[int, int],
    goal: tuple[int, int],
) -> bool:
    """Verify whether any unblocked path exists from ``start`` to ``goal``.

    Purpose:
        Guards Spirit Lantern placements so Kael can never completely wall off
        the Heart-Tree Shrine from the Cursed Torii Gate. Uses ``WaveQueue``
        and a 2D ``visited`` array instead of Python ``deque`` or ``set``.
    Time Complexity:
        O(V + E), where V = width * height and E <= 4V.
    Space Complexity:
        O(V) for the 2D visited matrix and BFS frontier queue.
    """
    sx, sy = start
    gx, gy = goal
    if not graph.in_bounds(sx, sy) or not graph.in_bounds(gx, gy):
        raise InvalidActionError("start and goal must lie within grid bounds.")

    if graph.is_blocked(sx, sy) or graph.is_blocked(gx, gy):
        return False
    if sx == gx and sy == gy:
        return True

    visited: list[list[bool]] = [[False] * graph.width for _ in range(graph.height)]
    queue = WaveQueue()
    visited[sy][sx] = True
    queue.enqueue((sx, sy))

    while not queue.is_empty():
        cx, cy = queue.dequeue()
        for nx, ny in graph.neighbors(cx, cy):
            if visited[ny][nx]:
                continue
            if nx == gx and ny == gy:
                return True
            visited[ny][nx] = True
            queue.enqueue((nx, ny))

    return False


def _manhattan(ax: int, ay: int, bx: int, by: int) -> int:
    """Compute Manhattan distance between two grid tiles.

    Purpose:
        Provides an admissible and consistent A* heuristic because every
        unblocked tile step costs at least 1.
    Time Complexity:
        O(1)
    Space Complexity:
        O(1)
    """
    dx = ax - bx if ax >= bx else bx - ax
    dy = ay - by if ay >= by else by - ay
    return dx + dy


def _reconstruct_path(
    came_from: list[list[tuple[int, int] | None]],
    start: tuple[int, int],
    goal: tuple[int, int],
) -> list[tuple[int, int]]:
    """Trace ``came_from`` pointers from ``goal`` to ``start`` using ``LinkedStack``.

    Purpose:
        Reverses the predecessor chain into start-to-goal order without calling
        ``list.reverse()`` or ``list.append()``.
    Time Complexity:
        O(L) where L is the path length (<= V).
    Space Complexity:
        O(L)
    """
    stack = LinkedStack()
    current: tuple[int, int] | None = goal
    while current is not None:
        stack.push(current)
        if current == start:
            break
        cx, cy = current
        current = came_from[cy][cx]

    path_len = stack.size()
    path: list[Any] = [None] * path_len
    for idx in range(path_len):
        path[idx] = stack.pop()
    return path


def astar_shortest_path(
    graph: WeightedGridGraph,
    start: tuple[int, int],
    goal: tuple[int, int],
) -> AStarResult | None:
    """Compute the minimum-cost path from ``start`` to ``goal`` via A* Search.

    Purpose:
        Finds the lowest-cost route for Blight Spirits across grass (cost 1)
        and swamp (cost 3) terrain, recording exploration history for the
        X-Ray DSA Inspector. Returns ``None`` if no valid path exists.
    Time Complexity:
        O(E log V), where V = width * height and E <= 4V.
    Space Complexity:
        O(V) for 2D score/predecessor/closed arrays and the ``MinHeap``.
    """
    sx, sy = start
    gx, gy = goal
    if not graph.in_bounds(sx, sy) or not graph.in_bounds(gx, gy):
        raise InvalidActionError("start and goal must lie within grid bounds.")

    if graph.is_blocked(sx, sy) or graph.is_blocked(gx, gy):
        return None

    width = graph.width
    height = graph.height
    g_score: list[list[int]] = [[_INF_SCORE] * width for _ in range(height)]
    came_from: list[list[tuple[int, int] | None]] = [
        [None] * width for _ in range(height)
    ]
    closed: list[list[bool]] = [[False] * width for _ in range(height)]

    explored_buf: list[Any] = [None] * (width * height)
    explored_count = 0

    g_score[sy][sx] = 0
    open_heap = MinHeap()
    open_heap.insert(_manhattan(sx, sy, gx, gy), (0, sx, sy))
    max_open_size = 1

    while not open_heap.is_empty():
        _f_val, payload = open_heap.extract_root()
        popped_g, cx, cy = payload

        # Lazy deletion: binary heaps do not support O(log V) decrease-key
        # without an extra position map. Instead, whenever a shorter path to a
        # node is discovered, we push a new heap entry and leave older, higher
        # g-score entries in the heap; when those stale entries surface later,
        # either the node is already closed or popped_g > g_score[cy][cx], so
        # we skip them in O(1) while preserving O(E log V) total runtime.
        if closed[cy][cx] or popped_g > g_score[cy][cx]:
            continue

        closed[cy][cx] = True
        explored_buf[explored_count] = (cx, cy)
        explored_count += 1

        if cx == gx and cy == gy:
            path = _reconstruct_path(came_from, start, goal)
            return AStarResult(
                path=path,
                total_cost=g_score[gy][gx],
                explored_order=explored_buf[:explored_count],
                max_open_size=max_open_size,
            )

        for nx, ny in graph.neighbors(cx, cy):
            if closed[ny][nx]:
                continue
            tentative_g = g_score[cy][cx] + graph.move_cost(nx, ny)
            if tentative_g < g_score[ny][nx]:
                g_score[ny][nx] = tentative_g
                came_from[ny][nx] = (cx, cy)
                f_score = tentative_g + _manhattan(nx, ny, gx, gy)
                open_heap.insert(f_score, (tentative_g, nx, ny))
                current_open = open_heap.size()
                if current_open > max_open_size:
                    max_open_size = current_open

    return None


def try_place_blocker(
    graph: WeightedGridGraph,
    x: int,
    y: int,
    start: tuple[int, int],
    goal: tuple[int, int],
) -> bool:
    """Attempt to place a Spirit Lantern blocker at ``(x, y)`` safely.

    Purpose:
        Refuses to block ``start`` or ``goal`` or an already-blocked tile;
        otherwise tentatively blocks ``(x, y)``, checks reachability with BFS,
        and restores the original tile if the Shrine becomes unreachable.
    Time Complexity:
        O(V + E) due to the BFS reachability check.
    Space Complexity:
        O(V)
    """
    sx, sy = start
    gx, gy = goal
    if not graph.in_bounds(sx, sy) or not graph.in_bounds(gx, gy):
        raise InvalidActionError("start and goal must lie within grid bounds.")

    previous_tile = graph.get_tile(x, y)
    if (x, y) == start or (x, y) == goal:
        return False
    if previous_tile == TILE_BLOCKED:
        return False

    graph.block(x, y)
    if bfs_can_reach_goal(graph, start, goal):
        return True

    # Roll back to the exact previous terrain (grass or swamp) on seal-off.
    graph.set_tile(x, y, previous_tile)
    return False
