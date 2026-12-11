"""Seeded headless campaign playtests. Run python tools/playtest_bots.py --seeds 40."""

import argparse
import random
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.levels import LEVELS
from engine.session import GameSession, Phase


def play(level_id: int, seed: int) -> GameSession:
    """Use a sampled-site builder; the seed affects choices, never enemy stats."""
    rng = random.Random(seed)
    game = GameSession(level_id)
    skills = ["frost_bell_chime", "ember_brazier", "blizzard_spire", "astral_mirror"]
    for _ in game.level.waves:
        if game.wave and rng.random() < .65:
            eligible = [s for s in skills if game.skills.can_unlock(s, game.essence)[0]]
            if eligible:
                game.buy_skill(rng.choice(eligible))
        while True:
            kinds = [k for k in ("glow_lantern", "frost_bell", "ember_brazier")
                     if game.blueprints.get(k).cost <= game.essence]
            sites = [p for p in game.level.buildable if p not in game.towers]
            if not kinds or not sites:
                break
            kind = rng.choice(kinds)
            radius = game.blueprints.get(kind).range + game.buffs.range_bonus
            candidates = rng.sample(sites, min(6, len(sites)))
            def coverage(site):
                x, y = site
                return sum((x-px)**2 + (y-py)**2 <= radius**2 for px, py in game.path)
            if not any(game.place_tower(*site, kind) for site in sorted(candidates, key=coverage, reverse=True)):
                break
        game.start_wave()
        while game.phase == Phase.COMBAT:
            game.tick(1000)
            game.get_events()
        if game.result:
            return game
    raise AssertionError("All waves played without a result")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", type=int, default=32)
    parser.add_argument("--first-seed", type=int, default=0)
    args = parser.parse_args()
    if args.seeds < 1:
        parser.error("--seeds must be positive")
    print(f"Seeds {args.first_seed}–{args.first_seed+args.seeds-1}, same policy each round", flush=True)
    for level_id, level in LEVELS.items():
        wins = total_lives = total_waves = 0
        for seed in range(args.first_seed, args.first_seed + args.seeds):
            game = play(level_id, seed)
            wins += game.phase == Phase.VICTORY
            total_lives += game.lives
            total_waves += game.wave
        print(f"{level.name}: {wins}/{args.seeds} wins ({wins/args.seeds:.1%}), "
              f"mean lives {total_lives/args.seeds:.1f}, mean wave reached {total_waves/args.seeds:.1f}",
              flush=True)


if __name__ == "__main__":
    main()

