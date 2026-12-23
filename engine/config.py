"""Central tuning values for the headless simulation."""

GRID_WIDTH = 16
GRID_HEIGHT = 10
TICKS_PER_SECOND = 30
TICK_MS = 1000 / TICKS_PER_SECOND

# Distances are in tiles, speeds are in tiles/sec, and rates are shots/sec.
BALANCE = {
    "shrine_lives": 10,
    "starting_essence": (180, 240, 320),
    # Per-round entries are in campaign order (linear, monotonic progression).
    "spawn_ticks": (24, 21, 18),
    "hp_multiplier": (0.9, 1.0, 1.08),
    "speed_multiplier": (1.0, 1.08, 1.16),
    "pressure_enemy_count": 12,
    "pressure_health_weight": .45,
    "mini_hp_factor": 0.75,
    "boss_hp_factor": 2.4,
    "boss_threshold": 0.5,
    "boss_speed_factor": 1.6,
    "boss_leak_damage": 10,
    "leak_damage": 1,
    "boss_brood": 6,
    "boss_warning_ticks": 75,
    "star_life_fractions": (0.4, 0.8),
    "star_defeat_wave_fractions": (0.6, 0.9),
    "skills": {
        # Essence, damage, range, slow percent, attack speed bonus
        "glow_lantern": (0, 10, .5, 0, 0),
        "frost_bell_chime": (80, 6, .5, 25, 0),
        "ember_brazier": (100, 25, 0, 0, .1),
        "blizzard_spire": (140, 14, 1, 40, .15),
        "astral_mirror": (180, 35, 1.5, 0, .25),
    },
    "target_refresh_ticks": 3,
    "projectile_ticks": 5,
    "tower_lifetime_seconds": 25.0,
    "minimum_damage": 1,
    "maximum_slow_percent": 80,
    "life_score": 100,
    "kill_score": 10,
    "towers": {
        # cost, damage, range, shots/sec, slow %, slow seconds
        "glow_lantern": (60, 22, 3.3, 2.5, 0, 0),
        "frost_bell": (80, 24, 3.5, 1.5, 35, 1.4),
        "ember_brazier": (100, 95, 3.7, 0.9, 0, 0),
    },
    "enemies": {
        # HP, defense, speed, kill essence
        "soot_skitterer": (175, 0, 2.4, 12),
        "wisp_phantom": (320, 4, 2.8, 18),
        "blight_golem": (900, 16, 1.15, 55),
    },
}
STARTING_ESSENCE = BALANCE["starting_essence"][0]
SHRINE_LIVES = BALANCE["shrine_lives"]

