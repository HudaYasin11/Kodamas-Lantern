"""Play all three maps with a deterministic coverage-based terminal bot."""

from math import hypot
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.api import GameAPI
from engine.config import TICK_MS
from engine.levels import LEVELS
from engine.session import GameSession, Phase


def build_defenses(game: GameSession) -> None:
    """Buy a mixed defense, preferring sites that cover the next route."""
    order = ("glow_lantern", "ember_brazier", "frost_bell")
    while True:
        kind = order[len(game.towers) % len(order)]
        blueprint = game.blueprints.get(kind)
        if game.essence < blueprint.cost:
            return
        best = None
        best_score = 0.0
        for x, y in game.level.buildable:
            preview = game.preview_place(x, y)
            if not preview["valid"]:
                continue
            coverage = sum(
                1 + index / len(preview["path"])
                for index, (px, py) in enumerate(preview["path"])
                if hypot(px - x, py - y) <= blueprint.range + game.buffs.range_bonus
            )
            overlap = sum(hypot(tx - x, ty - y) < 2 for tx, ty in game.towers)
            score = coverage - overlap + 0.15 * len(preview["path"])
            if score > best_score:
                best = (x, y)
                best_score = score
        if best is None:
            return
        game.place_tower(*best, kind)


def play(game: GameSession) -> dict:
    """Play complete waves and return the final API snapshot."""
    api = GameAPI(game)
    for _ in game.level.waves:
        if game.wave:
            for skill_id in ("frost_bell_chime", "blizzard_spire", "ember_brazier"):
                if game.skills.can_unlock(skill_id, game.essence)[0]:
                    game.buy_skill(skill_id)
        build_defenses(game)
        game.start_wave()
        for _ in range(round(180_000 / TICK_MS)):
            game.tick(TICK_MS)
            api.get_events()
            if game.phase != Phase.COMBAT:
                break
        else:
            raise RuntimeError(f"Wave {game.wave} did not terminate.")
        if game.phase in (Phase.VICTORY, Phase.DEFEAT):
            break
    return api.get_snapshot()


def main() -> None:
    game = GameSession()
    for level_id in LEVELS:
        game.new_game(level_id)
        state = play(game)
        wave = state["wave"]
        print(f"{level_id}. {game.level.name} | {state['phase']} | "
              f"waves {wave['current']}/{wave['total']} | lives {state['lives']} | "
              f"kills {game.kills} | towers {len(state['towers'])} | score {state['score']}")
    print(f"Leaderboard: {game.leaderboard.top_k(len(LEVELS))}")


if __name__ == "__main__":
    main()

