"""Share the browser command contract between Pyodide and FastAPI."""

from engine.api import GameAPI
from engine.session import GameSession
from dsa_core import InvalidActionError


class BrowserRuntime:
    """Own one browser game and expose only the supported engine operations."""

    def __init__(self) -> None:
        self.game = GameSession()
        api = GameAPI(self.game)
        self.commands = {
            "newGame": self.game.new_game,
            "setDuelFinale": self.game.set_duel_finale,
            "startDuel": self.game.start_duel,
            "duelInput": self.game.set_duel_input,
            "placeTower": self.game.place_tower,
            "undo": lambda: self.game.undo().to_tuple(),
            "startWave": self.game.start_wave,
            "buySkill": self.game.buy_skill,
            "previewPlace": self.game.preview_place,
            "tick": self.game.tick,
            "combatFrame": api.combat_frame,
            "nextOperation": self.game.next_operation,
            "getSnapshot": api.get_snapshot,
            "xraySnapshot": api.xray_snapshot,
            "getEvents": api.get_events,
        }

    def call(self, command: str, args: list):
        """Dispatch an allowed operation and return a JSON-compatible value."""
        if command not in self.commands:
            raise InvalidActionError(f"Unknown browser command: {command}")
        return self.commands[command](*args)

