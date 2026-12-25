"""Deterministic, fixed-step game simulation using the custom DSA package."""

from dataclasses import dataclass, field, replace
from enum import StrEnum
from math import ceil, cos, hypot, isfinite, sin
from typing import Any

from dsa_core import (
    TILE_BLOCKED, TILE_GRASS, TILE_SWAMP, AStarResult, ActionRecord, ActionStack,
    InvalidActionError, KeyNotFoundError, Leaderboard, MaxHeap, MinHeap, WaveQueue,
    WeightedGridGraph, astar_shortest_path, bfs_can_reach_goal,
    build_default_skill_tree, try_place_blocker,
)

from .blueprints import EnemyBlueprint, TowerBlueprint, build_blueprints
from .config import BALANCE, GRID_HEIGHT, GRID_WIDTH, SHRINE_LIVES, TICKS_PER_SECOND
from .oplog import OperationLog
from .levels import LEVELS, Tile


class Phase(StrEnum):
    """Public lifecycle states shared by the simulator and future UI."""

    PLANNING = "PLANNING"
    COMBAT = "COMBAT"
    WAVE_CLEAR = "WAVE_CLEAR"
    VICTORY = "VICTORY"
    DEFEAT = "DEFEAT"


@dataclass
class Tower:
    """Placed tower and the cached priority queue for its next shot."""

    kind: str
    tile: Tile
    blueprint: TowerBlueprint
    heap: MinHeap | MaxHeap = field(init=False)
    cooldown: float = 0.0
    next_refresh: int = 0
    max_ticks: int = field(init=False)
    remaining_ticks: int = field(init=False)

    def __post_init__(self) -> None:
        self.heap = MaxHeap() if self.blueprint.targets_hp else MinHeap()
        self.max_ticks = round(BALANCE["tower_lifetime_seconds"] * TICKS_PER_SECOND)
        self.remaining_ticks = self.max_ticks


@dataclass
class Enemy:
    """An enemy moves along one edge at a time, with fractional progress."""

    id: int
    kind: str
    blueprint: EnemyBlueprint
    hp: float
    route: list[Tile]
    index: int = 0
    progress: float = 0.0
    slow: float = 0.0
    slow_ticks: int = 0
    role: str = "normal"
    enraged: bool = False

    @property
    def position(self) -> tuple[float, float]:
        x, y = self.route[self.index]
        if self.progress:
            nx, ny = self.route[self.index + 1]
            return x + (nx - x) * self.progress, y + (ny - y) * self.progress
        return float(x), float(y)

    @property
    def remaining_distance(self) -> float:
        return len(self.route) - 1 - self.index - self.progress

    @property
    def replan_tile(self) -> Tile:
        # Finish an edge already in progress so rerouting cannot teleport a unit.
        return self.route[self.index + bool(self.progress)]

    def reroute(self, route: list[Tile]) -> None:
        if self.progress:
            route = [self.route[self.index], *route]
        self.route = route
        self.index = 0


class GameSession:
    """Own one active run and retain its completed scores across resets."""

    def __init__(self, level_id: int = 1) -> None:
        self.blueprints = build_blueprints()
        self.leaderboard = Leaderboard()
        self.new_game(level_id)

    def new_game(self, level_id: int, starting_lives: int | None = None) -> None:
        """Reset gameplay state and load one of the three level definitions."""
        if type(level_id) is not int or level_id not in LEVELS:
            raise InvalidActionError(f"Unknown level: {level_id!r}.")
        if starting_lives is not None and (
            type(starting_lives) is not int or not 1 <= starting_lives <= SHRINE_LIVES
        ):
            raise InvalidActionError(f"Starting lives must be between 1 and {SHRINE_LIVES}.")
        self.level_id = level_id
        self.level = LEVELS[level_id]
        self.graph = WeightedGridGraph(GRID_WIDTH, GRID_HEIGHT)
        terrain = {"#": TILE_BLOCKED, "~": TILE_SWAMP}
        for y, row in enumerate(self.level.terrain):
            for x, symbol in enumerate(row):
                self.graph.set_tile(x, y, terrain.get(symbol, TILE_GRASS))
        for col, row, _ in self.level.walls:
            self.graph.set_tile(col, row, TILE_BLOCKED)
        self.buildable = frozenset(self.level.buildable) - {(col, row) for col, row, _ in self.level.walls}
        self.operations = OperationLog()
        self.last_lookup = self.last_check = None
        self.search_revision = 0
        reachable = bfs_can_reach_goal(self.graph, self.level.start, self.level.goal)
        self.operations.add("graph", "BFS", "O(V+E)", f"Checked initial reachability from {self.level.start} to {self.level.goal}: {reachable}.")
        if not reachable:
            raise InvalidActionError("Level has no route from gate to shrine.")
        search = self._search(self.level.start)
        if search is None:
            raise InvalidActionError("Level has no route from gate to shrine.")
        self._save_search(search)
        self.actions = ActionStack()
        self.wave_queue = WaveQueue()
        self.skills = build_default_skill_tree()
        for skill_id, values in BALANCE["skills"].items():
            node = self.skills.find(skill_id)
            (node.unlock_cost, node.damage_bonus, node.range_bonus,
             node.slow_percent, node.attack_speed_bonus) = values
        self.boss_announced = False
        self.result = None
        self.buffs = self.skills.aggregate_buffs()
        self.towers: dict[Tile, Tower] = {}
        self.enemies: dict[int, Enemy] = {}
        self.projectiles: list[dict[str, Any]] = []
        self._events: list[dict[str, Any]] = []
        self.phase = Phase.PLANNING
        self.essence = self.level.starting_essence
        self.lives = SHRINE_LIVES if starting_lives is None else starting_lives
        self.wave = 0
        self.kills = 0
        self.score: int | None = None
        self._elapsed_steps = 0.0
        self._step_number = 0
        self._spawn_at = 0
        self._enemy_id = 0
        self.duel_active = False
        self.duel_finale = False
        self.kael_x = float(self.level.start[0]) + 1.0
        self.kael_y = float(self.level.start[1])
        self.kael_hp = min(100.0, float(self.lives * 10))
        self.kael_max_hp = 100.0
        self.kael_cooldown = 0.0
        self.kael_invuln_ticks = 0
        self.kael_facing = 1.0
        self._duel_input: list[Any] = [0.0, 0.0, float(self.level.goal[0]), float(self.level.goal[1]), False]
        self._kael_bolts: list[dict[str, Any]] = []
        self._boss_orbs: list[dict[str, Any]] = []
        self._boss_fire_cd = 1.35
        self._boss_repath_tick = 0
        self.arena_walls = list(self.level.walls)

    def _save_search(self, search: AStarResult) -> None:
        self.gate_search = search
        self.path = search.path
        self.search_revision += 1
    
    def _search(self, start: Tile) -> AStarResult | None:
        search = astar_shortest_path(self.graph, start, self.level.goal)
        outcome = (f"cost {search.total_cost} after exploring {len(search.explored_order)} tiles"
                   if search else "no reachable path")
        self.operations.add("graph", "A*", "O(E log V)", f"Searched from {start} to the shrine: {outcome}.")
        return search

    def _blueprint(self, key: str):
        value = self.blueprints.get(key)
        self.last_lookup = key
        self.operations.add("hash", "get", "O(key length + chain length)", f"Looked up {key} in the blueprint table.")
        return value

    def _route(self, start: Tile) -> list[Tile] | None:
        result = self._search(start)
        return None if result is None else result.path

    def _emit(self, kind: str, **data: Any) -> None:
        self._events.append({"type": kind, "tick": self._step_number, **data})

    def _can_build(self) -> bool:
        return self.phase in (Phase.PLANNING, Phase.WAVE_CLEAR, Phase.COMBAT)

    def _probe_blocker(
        self, tile: Tile, *, commit: bool,
    ) -> tuple[str, AStarResult | None, list[tuple[Enemy, list[Tile]]]]:
        """Check the gate route and each live enemy route as one transaction."""
        if not self._can_build():
            return "The game has ended.", None, []
        if any(type(coordinate) is not int for coordinate in tile):
            return "Tile coordinates must be integers.", None, []
        if tile not in self.buildable or self.graph.is_blocked(*tile):
            return "Tile is unavailable for building.", None, []
        for enemy in self.enemies.values():
            if tile in (enemy.route[enemy.index], enemy.replan_tile):
                return "An enemy occupies this tile or is moving onto it.", None, []
        original = self.graph.get_tile(*tile)
        allowed = try_place_blocker(self.graph, *tile, self.level.start, self.level.goal)
        self.operations.add("graph", "BFS", "O(V+E)", f"Checked whether blocking {tile} leaves the shrine reachable: {allowed}.")
        if not allowed:
            return "Placement would seal the gate-to-shrine route.", None, []

        keep_block = False
        try:
            search = self._search(self.level.start)
            if search is None:
                return "Placement would seal the gate-to-shrine route.", None, []
            routes = []
            for enemy in self.enemies.values():
                route = self._route(enemy.replan_tile)
                if route is None:
                    return "Placement would trap a live enemy.", None, []
                routes.append((enemy, route))
            keep_block = commit
            return "", search, routes
        finally:
            if not keep_block:
                self.graph.set_tile(*tile, original)

    def preview_place(self, x: int, y: int) -> dict[str, Any]:
        """Preview tile legality and its proposed route without emitting events."""
        reason, search, _ = self._probe_blocker((x, y), commit=False)
        return {"valid": not reason, "reason": reason, "path": search.path if search else []}

    def place_tower(self, x: int, y: int, tower_type: str) -> bool:
        """Pay for a legal tower and update the gate and live enemy routes."""
        tile = (x, y)
        blueprint = self._blueprint(tower_type) if (
            isinstance(tower_type, str) and self.blueprints.contains(tower_type)
        ) else None
        if not isinstance(blueprint, TowerBlueprint):
            reason = "Unknown tower type."
        elif self.duel_active:
            reason = "1-on-1 Boss Duel: aim and click to shoot!"
        elif self.essence < blueprint.cost:
            reason = "Not enough essence."
        else:
            reason, search, routes = self._probe_blocker(tile, commit=True)
            if search is not None:
                tower = Tower(tower_type, tile, blueprint)
                self.towers[tile] = tower
                self.essence -= blueprint.cost
                self.actions.push(ActionRecord("place", x, y, tower_type, blueprint.cost, 0))
                self.operations.add("stack", "push", "O(1)", f"Pushed the lantern at {tile} onto the undo stack.")
                self._save_search(search)
                for enemy, route in routes:
                    enemy.reroute(route)
                self._emit("tower_placed", x=x, y=y, tower_type=tower_type,
                           explored_order=search.explored_order)
                return True
        self._emit("invalid_placement", x=x, y=y, tower_type=tower_type, reason=reason)
        return False

    def undo(self) -> ActionRecord:
        """Remove the last placed live tower and refund its recorded purchase price."""
        if not self._can_build():
            raise InvalidActionError("The game has ended.")
        while True:
            action = self.actions.pop()
            tile = (action.x, action.y)
            if tile in self.towers:
                break
        self.operations.add("stack", "pop", "O(1)", f"Popped the undo stack: removed the lantern at {tile}, refunded {action.cost_paid} essence.")
        del self.towers[tile]
        terrain = TILE_SWAMP if self.level.terrain[action.y][action.x] == "~" else TILE_GRASS
        self.graph.unblock(*tile, terrain)
        self.essence += action.cost_paid
        search = self._search(self.level.start)
        self._save_search(search)
        self._emit("tower_undone", x=action.x, y=action.y, tower_type=action.tower_type,
                   explored_order=search.explored_order)
        for enemy in self.enemies.values():
            enemy.reroute(self._route(enemy.replan_tile))
        return action

    def buy_skill(self, skill_id: str) -> int:
        """Unlock a prerequisite-checked skill and apply its aggregate buffs."""
        if not self._can_build():
            raise InvalidActionError("The game has ended.")
        try:
            self.essence = self.skills.unlock(skill_id, self.essence)
        except (InvalidActionError, KeyNotFoundError) as exc:
            self.last_check = f"{skill_id}: {exc}"
            self.operations.add("skills", "prerequisite", "O(n)", self.last_check)
            raise
        self.last_check = f"{skill_id}: prerequisites and essence checked; skill unlocked."
        self.operations.add("skills", "unlock", "O(n)", self.last_check)
        self.buffs = self.skills.aggregate_buffs()
        self._emit("skill_unlocked", skill_id=skill_id, essence=self.essence)
        return self.essence

    def start_wave(self) -> None:
        """Load the next script in FIFO order and begin fixed-step combat."""
        if self.phase not in (Phase.PLANNING, Phase.WAVE_CLEAR):
            raise InvalidActionError("A wave cannot start in this phase.")
        self.wave += 1
        for kind in self.level.waves[self.wave - 1]:
            self.wave_queue.enqueue(kind)
            self.operations.add("queue", "enqueue", "O(1)", f"Added {kind} at the rear of the spawn queue.")
        self.phase = Phase.COMBAT
        self._spawn_at = self._step_number + 1
        self._emit("wave_started", wave=self.wave, count=self.wave_queue.size())

    def tick(self, dt_ms: float) -> None:
        """Consume elapsed milliseconds in deterministic 30 Hz steps."""
        if not isfinite(dt_ms) or dt_ms < 0:
            raise InvalidActionError("Elapsed milliseconds must be finite and non-negative.")
        if self.phase != Phase.COMBAT:
            return
        self._elapsed_steps += dt_ms * TICKS_PER_SECOND / 1000
        # A small tolerance absorbs rounding at exact tick boundaries.
        while self._elapsed_steps >= 1 - 1e-9 and self.phase == Phase.COMBAT:
            self._elapsed_steps = max(0.0, self._elapsed_steps - 1)
            self._step()
        if self.phase != Phase.COMBAT:
            self._elapsed_steps = 0.0

    def next_operation(self) -> None:
        """Advance complete simulation ticks until an operation or a phase boundary."""
        total = self.operations.total
        while self.phase == Phase.COMBAT and self.operations.total == total:
            self._step()

    def set_duel_finale(self, enabled: bool) -> None:
        """Enable transitioning into the 1-on-1 Boss Duel after clearing the final wave."""
        self.duel_finale = bool(enabled)

    def start_duel(self) -> None:
        """Start Round 3 as a direct 1-on-1 arena duel between Kael and the Elder Blight Golem."""
        if self.level_id != 3:
            raise InvalidActionError("Duel mode is only available on Round 3.")
        self.duel_active = True
        self.boss_announced = True
        self.towers.clear()
        self.enemies.clear()
        self.projectiles.clear()
        while not self.wave_queue.is_empty():
            self.wave_queue.dequeue()

        # Convert Round 3 into an open Boss Arena with 6 tactical cover pillars.
        for y, row in enumerate(self.level.terrain):
            for x, symbol in enumerate(row):
                self.graph.set_tile(x, y, TILE_SWAMP if symbol == "~" else TILE_GRASS)
        pillar_coords = ((4, 3), (4, 6), (7, 2), (8, 7), (11, 3), (11, 6))
        self.arena_walls = []
        for idx, (px, py) in enumerate(pillar_coords):
            sprite_name = f"level3_wall_{'lantern' if idx % 3 == 0 else 'a' if idx % 2 else 'b'}"
            self.graph.set_tile(px, py, TILE_BLOCKED)
            self.arena_walls.append((px, py, sprite_name))
        self.buildable = frozenset()
        self.search_revision += 1

        self.wave = len(self.level.waves)
        self.phase = Phase.COMBAT
        self.kael_x = 1.5
        self.kael_y = 4.0
        self.kael_max_hp = 100.0
        self.kael_hp = max(40.0, min(self.kael_max_hp, float(self.lives * 10)))
        self.kael_cooldown = 0.0
        self.kael_invuln_ticks = 0
        self.kael_facing = 1.0
        self._kael_bolts.clear()
        self._boss_orbs.clear()
        self._boss_fire_cd = 1.9
        self._boss_repath_tick = 0
        self._spawn_at = 0
        boss_tile = (9, 4)
        if self.graph.is_blocked(*boss_tile):
            self.graph.unblock(*boss_tile, TILE_GRASS)
            self.arena_walls = [w for w in self.arena_walls if (w[0], w[1]) != boss_tile]
        route = [boss_tile]
        base = self._blueprint("blight_golem")
        duel_hp = round(base.hp * 1.6)
        stats = replace(base, hp=duel_hp, speed=0.0, essence_reward=120)
        self._enemy_id += 1
        boss = Enemy(self._enemy_id, "blight_golem", stats, float(duel_hp), route, 0, 0.0, role="boss")
        self.enemies[boss.id] = boss
        self._emit("boss_warning")
        self._emit("enemy_spawned", enemy_id=boss.id, enemy_type="blight_golem", role="boss", position=boss.position)

    def set_duel_input(self, move_x: float, move_y: float, aim_x: float, aim_y: float, shoot: bool) -> None:
        """Store Kael's latest movement vector, aim tile, and fire state."""
        self._duel_input = [float(move_x), float(move_y), float(aim_x), float(aim_y), bool(shoot)]

    def _route_between(self, start: Tile, dest: Tile) -> list[Tile] | None:
        result = astar_shortest_path(self.graph, start, dest)
        return None if result is None else result.path

    def _can_stand_at(self, x: float, y: float) -> bool:
        if x < 0.0 or x > GRID_WIDTH - 1.0 or y < 0.0 or y > GRID_HEIGHT - 1.0:
            return False
        for ox in (-0.16, 0.16):
            for oy in (-0.16, 0.16):
                cx = max(0, min(GRID_WIDTH - 1, round(x + ox)))
                cy = max(0, min(GRID_HEIGHT - 1, round(y + oy)))
                if self.graph.is_blocked(cx, cy):
                    return False
        return True

    def _step(self) -> None:
        self._step_number += 1
        self.projectiles = [
            tracer for tracer in self.projectiles if tracer["expires_at"] > self._step_number
        ]
        if self.duel_active:
            self._step_duel()
            return
        if self._step_number >= self._spawn_at and not self.wave_queue.is_empty():
            self._spawn()
        for enemy in tuple(self.enemies.values()):
            self._move(enemy)
            if self.phase == Phase.DEFEAT:
                return
        for tower in self.towers.values():
            self._attack(tower)
        self._tick_tower_lifetimes()
        if self.wave_queue.is_empty() and not self.enemies:
            self._emit("wave_cleared", wave=self.wave)
            if self.wave == len(self.level.waves):
                if self.level_id == 3 and self.duel_finale:
                    self.start_duel()
                else:
                    self._finish(Phase.VICTORY)
            else:
                self.phase = Phase.WAVE_CLEAR

    def _tick_tower_lifetimes(self) -> None:
        """Age placed lanterns during combat only and remove expired ones."""
        expired: list[tuple[Tile, str]] = []
        for tile, tower in list(self.towers.items()):
            tower.remaining_ticks -= 1
            if tower.remaining_ticks <= 0:
                expired.append((tile, tower.kind))
                del self.towers[tile]
                terrain = TILE_SWAMP if self.level.terrain[tile[1]][tile[0]] == "~" else TILE_GRASS
                self.graph.unblock(*tile, terrain)
        if not expired:
            return
        search = self._search(self.level.start)
        if search is not None:
            self._save_search(search)
            explored = search.explored_order
        else:
            explored = []
        for enemy in self.enemies.values():
            rerouted = self._route(enemy.replan_tile)
            if rerouted is not None:
                enemy.reroute(rerouted)
        for tile, kind in expired:
            self.operations.add("stack", "expire", "O(1)", f"Lantern at {tile} burned out after combat duration.")
            self._emit("tower_expired", x=tile[0], y=tile[1], tower_type=kind, explored_order=explored)

    def _step_duel(self) -> None:
        dt = 1.0 / TICKS_PER_SECOND
        mx, my, ax, ay, shoot = self._duel_input
        mag = hypot(mx, my)
        if mag > 1e-6:
            nx, ny = mx / max(1.0, mag), my / max(1.0, mag)
            speed = 5.2 * dt
            tx = self.kael_x + nx * speed
            if self._can_stand_at(tx, self.kael_y):
                self.kael_x = tx
            ty = self.kael_y + ny * speed
            if self._can_stand_at(self.kael_x, ty):
                self.kael_y = ty
        self.kael_facing = -1.0 if ax < self.kael_x else 1.0
        self.kael_cooldown = max(0.0, self.kael_cooldown - dt)
        if self.kael_invuln_ticks > 0:
            self.kael_invuln_ticks -= 1

        if shoot and self.kael_cooldown <= 1e-9:
            rate = 3.8 * (1.0 + self.buffs.attack_speed_bonus)
            self.kael_cooldown = 1.0 / rate
            dx, dy = ax - self.kael_x, ay - self.kael_y
            dist = hypot(dx, dy)
            vx, vy = ((dx / dist, dy / dist) if dist > 1e-4 else (self.kael_facing, 0.0))
            bolt_speed = 26.0
            self._kael_bolts.append({
                "x": self.kael_x, "y": self.kael_y,
                "vx": vx * bolt_speed, "vy": vy * bolt_speed,
            })
            self._emit("tower_fired", tower_type="glow_lantern",
                       tile=(round(self.kael_x), round(self.kael_y)), position=(self.kael_x, self.kael_y))

        boss = next(iter(self.enemies.values()), None)
        kept_bolts: list[dict[str, Any]] = []
        for bolt in self._kael_bolts:
            bolt["x"] += bolt["vx"] * dt
            bolt["y"] += bolt["vy"] * dt
            bx, by = bolt["x"], bolt["y"]
            if bx < -0.5 or bx > GRID_WIDTH - 0.5 or by < -0.5 or by > GRID_HEIGHT - 0.5:
                continue
            if boss is not None:
                ex, ey = boss.position
                if hypot(bx - ex, by - ey) <= 1.25:
                    dmg = max(BALANCE["minimum_damage"], 165.0 + self.buffs.damage_bonus - boss.blueprint.defense)
                    boss.hp = max(0.0, boss.hp - dmg)
                    if self.buffs.slow_percent > 0:
                        boss.slow = min(BALANCE["maximum_slow_percent"], self.buffs.slow_percent)
                        boss.slow_ticks = round(1.2 * TICKS_PER_SECOND)
                    if not boss.enraged and boss.hp <= boss.blueprint.hp * BALANCE["boss_threshold"]:
                        boss.enraged = True
                        self._emit("boss_enraged", enemy_id=boss.id, position=boss.position)
                        for k in range(4):
                            ang = k * (6.283185307179586 / 4.0)
                            self._boss_orbs.append({"x": ex, "y": ey, "vx": cos(ang) * 3.8, "vy": sin(ang) * 3.8})
                    self._emit("enemy_hit", enemy_id=boss.id, damage=dmg, hp=boss.hp, slow=boss.slow,
                               position=boss.position, enemy_type=boss.kind)
                    if boss.hp <= 0.0:
                        del self.enemies[boss.id]
                        self.kills += 1
                        self.essence += boss.blueprint.essence_reward
                        self._emit("enemy_died", enemy_id=boss.id, enemy_type=boss.kind,
                                   reward=boss.blueprint.essence_reward, position=boss.position)
                        self._finish(Phase.VICTORY)
                        return
                    continue
            kept_bolts.append(bolt)
        self._kael_bolts = kept_bolts

        if boss is not None:
            # The Elder Blight Golem stays anchored at its arena perch so Kael can strafe and dodge.
            if boss.slow_ticks:
                boss.slow_ticks -= 1
                if not boss.slow_ticks:
                    boss.slow = 0.0

            ex, ey = boss.position
            self._boss_fire_cd -= dt
            if self._boss_fire_cd <= 0.0:
                self._boss_fire_cd = 1.45 if boss.enraged else 1.9
                dx, dy = self.kael_x - ex, self.kael_y - ey
                dist = hypot(dx, dy)
                if dist > 1e-4:
                    ux, uy = dx / dist, dy / dist
                    orb_speed = 5.0 if boss.enraged else 4.2
                    spreads = (-0.16, 0.16) if boss.enraged else (0.0,)
                    for ang in spreads:
                        ca, sa = cos(ang), sin(ang)
                        self._boss_orbs.append({
                            "x": ex, "y": ey,
                            "vx": (ux * ca - uy * sa) * orb_speed,
                            "vy": (ux * sa + uy * ca) * orb_speed,
                        })

            if hypot(ex - self.kael_x, ey - self.kael_y) <= 0.78 and self.kael_invuln_ticks == 0:
                self._damage_kael(15.0)
                if self.phase == Phase.DEFEAT:
                    return

        kept_orbs: list[dict[str, Any]] = []
        for orb in self._boss_orbs:
            orb["x"] += orb["vx"] * dt
            orb["y"] += orb["vy"] * dt
            ox, oy = orb["x"], orb["y"]
            if ox < -0.5 or ox > GRID_WIDTH - 0.5 or oy < -0.5 or oy > GRID_HEIGHT - 0.5:
                continue
            tx = max(0, min(GRID_WIDTH - 1, round(ox)))
            ty = max(0, min(GRID_HEIGHT - 1, round(oy)))
            if self.graph.is_blocked(tx, ty):
                continue
            if hypot(ox - self.kael_x, oy - self.kael_y) <= 0.48 and self.kael_invuln_ticks == 0:
                self._damage_kael(12.0)
                if self.phase == Phase.DEFEAT:
                    return
                continue
            kept_orbs.append(orb)
        self._boss_orbs = kept_orbs

    def _damage_kael(self, amount: float) -> None:
        self.kael_hp = max(0.0, self.kael_hp - amount)
        self.kael_invuln_ticks = 22
        self.lives = max(0, min(SHRINE_LIVES, ceil(self.kael_hp / 10.0)))
        self._emit("enemy_leaked", enemy_id=0, lives=self.lives)
        if self.kael_hp <= 0.0:
            self._finish(Phase.DEFEAT)

    def _spawn(self) -> None:
        final_boss = (not self.duel_finale and self.level_id == 3 and self.wave == len(self.level.waves)
                      and self.wave_queue.size() == 1 and self.wave_queue.peek() == "blight_golem")
        if final_boss and not self.boss_announced:
            self.boss_announced = True
            self._spawn_at = self._step_number + BALANCE["boss_warning_ticks"]
            self._emit("boss_warning")
            return
        kind = self.wave_queue.dequeue()
        self.operations.add("queue", "dequeue", "O(1)", f"Removed {kind} from the front of the spawn queue.")
        role = "normal"
        if final_boss:
            role = "boss"
        elif self.level_id == 2 and self.wave >= len(self.level.waves) and kind == "blight_golem":
            role = "mini"
        elif self.level_id == 3 and self.duel_finale and kind == "blight_golem":
            role = "mini"
        self._new_enemy(kind, self.path, role)
        self._spawn_at = self._step_number + BALANCE["spawn_ticks"][self.level_id - 1]

    def _new_enemy(self, kind: str, route: list[Tile], role: str = "normal",
                   index: int = 0, progress: float = 0.0) -> Enemy:
        base = self._blueprint(kind)
        factor = BALANCE["hp_multiplier"][self.level_id - 1]
        reward = base.essence_reward
        if role == "boss":
            factor *= BALANCE["boss_hp_factor"]
            reward = 120
        elif role == "mini":
            factor *= BALANCE["mini_hp_factor"]
            reward = round(base.essence_reward * BALANCE["mini_hp_factor"])
        stats = replace(base, hp=round(base.hp * factor),
                        speed=base.speed * BALANCE["speed_multiplier"][self.level_id - 1],
                        essence_reward=reward)
        self._enemy_id += 1
        enemy = Enemy(self._enemy_id, kind, stats, float(stats.hp), route, index, progress, role=role)
        self.enemies[enemy.id] = enemy
        self._emit("enemy_spawned", enemy_id=enemy.id, enemy_type=kind, role=role, position=enemy.position)
        return enemy

    def _move(self, enemy: Enemy) -> None:
        budget = enemy.blueprint.speed * (1 - enemy.slow / 100) / TICKS_PER_SECOND
        if enemy.enraged:
            budget *= BALANCE["boss_speed_factor"]
        if enemy.slow_ticks:
            enemy.slow_ticks -= 1
            if not enemy.slow_ticks:
                enemy.slow = 0.0
        while budget > 0 and enemy.index + 1 < len(enemy.route):
            cost = self.graph.move_cost(*enemy.route[enemy.index + 1])
            edge_remaining = (1 - enemy.progress) * cost
            if budget < edge_remaining:
                enemy.progress += budget / cost
                return
            budget -= edge_remaining
            enemy.index += 1
            enemy.progress = 0.0
        if enemy.index + 1 == len(enemy.route):
            del self.enemies[enemy.id]
            penalty = BALANCE["boss_leak_damage" if enemy.role == "boss" else "leak_damage"]
            self.lives = max(0, self.lives - penalty)
            self._emit("enemy_leaked", enemy_id=enemy.id, lives=self.lives)
            if not self.lives:
                self._finish(Phase.DEFEAT)

    def _in_range(self, tower: Tower, enemy: Enemy) -> bool:
        x, y = enemy.position
        tx, ty = tower.tile
        return hypot(x - tx, y - ty) <= tower.blueprint.range + self.buffs.range_bonus

    def _attack(self, tower: Tower) -> None:
        if self._step_number >= tower.next_refresh:
            tower.heap.build_from(
                (enemy.hp if tower.blueprint.targets_hp else enemy.remaining_distance, enemy.id)
                for enemy in self.enemies.values() if self._in_range(tower, enemy)
            )
            self.operations.add("heap", "heapify", "O(k)", f"Heapified {tower.heap.size()} in-range candidates at {tower.tile}.")
            tower.next_refresh = self._step_number + BALANCE["target_refresh_ticks"]
        tower.cooldown = max(0.0, tower.cooldown - 1 / TICKS_PER_SECOND)
        if tower.cooldown > 1e-9:
            return
        while not tower.heap.is_empty():
            _, enemy_id = tower.heap.peek()
            self.operations.add("heap", "peek", "O(1)", f"Read enemy #{enemy_id} from the root at {tower.tile}.")
            enemy = self.enemies.get(enemy_id)
            if enemy is not None and self._in_range(tower, enemy):
                self._fire(tower, enemy)
                return
            tower.heap.extract_root()
            self.operations.add("heap", "extract", "O(log k)", f"Removed stale target #{enemy_id} from the heap.")

    def _fire(self, tower: Tower, enemy: Enemy) -> None:
        stats = tower.blueprint
        tower.cooldown = 1 / (stats.shots_per_second * (1 + self.buffs.attack_speed_bonus))
        damage = max(BALANCE["minimum_damage"], stats.damage + self.buffs.damage_bonus
                     - enemy.blueprint.defense)
        self.projectiles.append({
            "from": tower.tile, "to": enemy.position, "enemy_id": enemy.id,
            "tower_type": tower.kind,
            "expires_at": self._step_number + BALANCE["projectile_ticks"],
        })
        self._emit("tower_fired", tower_type=tower.kind, tile=tower.tile, enemy_id=enemy.id, position=enemy.position)
        enemy.hp = max(0.0, enemy.hp - damage)
        if enemy.role == "boss" and not enemy.enraged and enemy.hp <= enemy.blueprint.hp * BALANCE["boss_threshold"]:
            enemy.enraged = True
            self._emit("boss_enraged", enemy_id=enemy.id, position=enemy.position)
            for _ in range(BALANCE["boss_brood"]):
                self._new_enemy("soot_skitterer", enemy.route, index=enemy.index, progress=enemy.progress)
        if stats.slow_percent:
            slow = min(BALANCE["maximum_slow_percent"], stats.slow_percent + self.buffs.slow_percent)
            if slow >= enemy.slow:
                enemy.slow = slow
                enemy.slow_ticks = round(stats.slow_seconds * TICKS_PER_SECOND)
        self._emit("enemy_hit", enemy_id=enemy.id, damage=damage, hp=enemy.hp, slow=enemy.slow,
                   position=enemy.position, enemy_type=enemy.kind)
        if not enemy.hp:
            del self.enemies[enemy.id]
            self.kills += 1
            reward = enemy.blueprint.essence_reward
            self.essence += reward
            self._emit("enemy_died", enemy_id=enemy.id, enemy_type=enemy.kind, reward=reward, position=enemy.position)

    def _finish(self, phase: Phase) -> None:
        self.phase = phase
        self.score = self.lives * BALANCE["life_score"] + self.kills * BALANCE["kill_score"]
        self.leaderboard.add_score(self.level.name, self.score)
        self.operations.add("heap", "score insert", "O(log n)", f"Inserted score {self.score} into the leaderboard Max-Heap.")
        if phase == Phase.VICTORY:
            fraction = self.lives / SHRINE_LIVES
            thresholds = BALANCE["star_life_fractions"]
        else:
            fraction = (self.wave - 1) / len(self.level.waves)
            thresholds = BALANCE["star_defeat_wave_fractions"]
        self.result = {
            "stars": 1 + sum(fraction >= threshold for threshold in thresholds),
            "seconds": round(self._step_number / TICKS_PER_SECOND),
            "lanterns": len(self.towers),
            "top_five": self.leaderboard.top_k(5),
        }

    def get_events(self) -> list[dict[str, Any]]:
        """Transfer buffered events to the caller in chronological order."""
        events, self._events = self._events, []
        return events

