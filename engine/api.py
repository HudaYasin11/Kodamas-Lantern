"""JSON read interface for a headless game session."""

from typing import Any
from .config import BALANCE, SHRINE_LIVES, TICKS_PER_SECOND

from .session import GameSession


class GameAPI:
    """Expose a detached view of the session and its pending effects."""

    def __init__(self, session: GameSession) -> None:
        self.session = session

    def get_snapshot(self) -> dict[str, Any]:
        """Return a detached JSON object, including fractional enemy positions."""
        return self._snapshot(include_board=True)

    def _snapshot(self, include_board: bool) -> dict[str, Any]:
        game = self.session
        health_weight = BALANCE["pressure_health_weight"]
        intensity = ((1-health_weight)*min(1, len(game.enemies)/BALANCE["pressure_enemy_count"])
                     + health_weight*(1-game.lives/SHRINE_LIVES))
        state = {
            "phase": game.phase.value,
            "level": {"id": game.level_id, "name": game.level.name,
                      "mood": game.level.mood, "start": game.level.start, "goal": game.level.goal},
            "towers": [
                {
                    "type": tower.kind,
                    "x": tower.tile[0],
                    "y": tower.tile[1],
                    "ttl": round(tower.remaining_ticks / TICKS_PER_SECOND, 2),
                    "max_ttl": round(tower.max_ticks / TICKS_PER_SECOND, 2),
                }
                for tower in game.towers.values()
            ],
            "enemies": [
                {"id": enemy.id, "type": enemy.kind, "x": enemy.position[0],
                 "y": enemy.position[1], "hp": enemy.hp, "max_hp": enemy.blueprint.hp,
                 "role": enemy.role, "enraged": enemy.enraged, "slow_percent": enemy.slow}
                for enemy in game.enemies.values()
            ],
            "projectiles": [projectile.copy() for projectile in game.projectiles],
            "essence": game.essence,
            "lives": game.lives,
            "kills": game.kills,
            "wave": {"current": game.wave, "total": len(game.level.waves),
                     "pending_spawns": game.wave_queue.size()},
            "undo_depth": game.actions.size(),
            "score": game.score,
            "max_lives": SHRINE_LIVES, "intensity": intensity,
            "skills": game.skills.snapshot() if (game.phase != "COMBAT" or game.duel_active) else None,
            "result": game.result,
            "duel": {
                "active": game.duel_active,
                "kael": {
                    "x": game.kael_x, "y": game.kael_y,
                    "hp": game.kael_hp, "max_hp": game.kael_max_hp,
                    "facing": game.kael_facing, "invuln": game.kael_invuln_ticks > 0,
                },
                "bolts": [{"x": b["x"], "y": b["y"], "vx": b["vx"], "vy": b["vy"]} for b in game._kael_bolts],
                "boss_orbs": [{"x": o["x"], "y": o["y"], "vx": o["vx"], "vy": o["vy"]} for o in game._boss_orbs],
            } if game.duel_active else None,
        }

        if include_board:
            state.update(
                tiles=game.graph.snapshot(),
                buildable=list(game.level.buildable),
                walls=[{"col": col, "row": row, "sprite": sprite} for col, row, sprite in game.arena_walls],
                path=list(game.path),
            )
        return state

    def combat_frame(self, dt_ms: float, revision: int = -1) -> dict[str, Any]:
        """Return one atomic frame. Send static board data only after a route change."""
        self.session.tick(dt_ms)
        current = self.session.search_revision
        state = self._snapshot(include_board=revision != current)
        return {"snapshot": state, "events": self.get_events(), "revision": current}

    def xray_snapshot(self, selected=None, cursor=0, known_revision=-1) -> dict[str, Any]:
        """Inspect live structures on demand. The slider replays the committed gate search."""
        g = self.session
        selected = tuple(selected) if selected is not None else next(iter(g.towers), None)
        tower = g.towers.get(selected)
        heap = None
        if tower:
            root = None if tower.heap.is_empty() else tower.heap.peek()
            heap = {"tile": selected, "max": tower.blueprint.targets_hp,
                    "array": tower.heap.snapshot(), "root": root}
        buckets = g.blueprints.bucket_snapshot()
        bucket = next((i for i, chain in enumerate(buckets) if g.last_lookup in chain), None)
        graph = None
        if g.search_revision != known_revision:
            search = g.gate_search
            # Replay distinct live candidates. Lazy-deletion copies in the heap
            # share one board tile; only its first discovery opens that tile.
            seen = {g.level.start}
            discoveries = []
            for tile in search.explored_order:
                opened = []
                if tile != g.level.goal:
                    for neighbor in g.graph.neighbors(*tile):
                        if neighbor not in seen:
                            seen.add(neighbor)
                            opened.append(neighbor)
                discoveries.append(opened)
            graph = {"added": discoveries, "order": search.explored_order, "path": search.path, "cost": search.total_cost,
                     "tiles": g.graph.snapshot(), "start": g.level.start, "goal": g.level.goal}
        return {"revision": g.search_revision, "graph": graph, "heap": heap,
                "towers": [[*t.tile, t.kind] for t in g.towers.values()],
                "stack": g.actions.snapshot(), "queue": g.wave_queue.snapshot(),
                "buckets": buckets, "bucket": bucket, "key": g.last_lookup,
                "load": g.blueprints.load_factor(), "collisions": g.blueprints.collision_count,
                "skills": g.skills.snapshot(), "check": g.last_check,
                "counts": dict(g.operations.counts), "ops": g.operations.since(cursor), "total": g.operations.total}

    def get_events(self) -> list[dict[str, Any]]:
        """Drain the events accumulated since the previous call."""
        return self.session.get_events()

