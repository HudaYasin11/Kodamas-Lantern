# Kodama's Lantern: Shrine Defense

**A Studio Ghibli-inspired Tactical Tower-Defense Simulation Powered by Custom Data Structures & Dynamic Graph Algorithms**  
*Data Structures & Algorithms (BSCS — 3rd Semester) Final Project — UET Lahore*  
**Group Members:** Huda & Amreeha

---

**Quick start:** Install Python 3.11+ and double-click **run.bat** on Windows. On Linux/macOS run **sh run.sh** in this folder. To launch from a file manager, mark run.sh executable and choose Run in Terminal where supported. Keep the terminal open. The launcher prints the address if the default port is busy.

## Cast & Battlefield Roster

- **Heroes:** **Kael** (Apprentice Lantern-Keeper) & **Pip** (Kodama tree-spirit)
- **Landmarks:** **Cursed Torii Gate** (Western Start) -> **Heart-Tree Shrine** (Eastern Goal) on a `16x10` weighted forest clearing (`grass` cost `1`, `swamp` cost `3`, `blocked` Spirit Lantern wall)
- **Spirit Lantern Towers:** `Glow-Lantern`, `Frost-Bell Chime`, `Ember Brazier` (plus Tier-2 evolutions `Blizzard Spire` & `Astral Mirror`)
- **Blight Spirits:** `Soot-Skitterer`, `Wisp Phantom`, `Blight Golem`

---

## Repository Structure

```text
kodamas-lantern/
├── PROJECT_RULES.md       # Strict zero-shortcut rules for dsa_core/
├── README.md
├── dsa_core/              # 100% pure Python custom data structures (no STL shortcuts)
│   ├── __init__.py
│   ├── exceptions.py      # EmptyStructureError, KeyNotFoundError, InvalidActionError
│   ├── linear.py          # Node, LinkedStack, ActionRecord, ActionStack, WaveQueue
│   ├── heap.py            # MinHeap, MaxHeap, Leaderboard
│   ├── graph.py           # WeightedGridGraph, bfs_can_reach_goal, astar_shortest_path, try_place_blocker
│   ├── trees.py           # SkillNode, BuffSummary, NarySkillTree, build_default_skill_tree
│   └── hash_table.py      # HashNode, ChainedHashTable
├── engine/                # Headless game sessions, balance, levels, inspection log
├── web/                   # Canvas, audio, inspector, art and local Pyodide runtime
├── tools/                 # Launch, packaging, simulations and source manifest
├── server/                # Optional FastAPI transport
├── tests/                 # Unit tests + AST rule enforcement
├── demos/                 # Console walkthrough & empirical Big-O benchmarks
└── docs/
    └── DSA_GUIDE.md       # Design notes, structure map and viva questions
```

---

## Setup & Requirements

- **Python 3.11+** (tested on Python 3.14)
- **Standard library only** — zero external `pip` dependencies required.

All commands below should be run from inside the `kodamas-lantern/` directory.

---

## Running Tests

Run the full unit test suite (including `test_forbidden_shortcuts.py`, which parses `dsa_core/` with Python's `ast` module):

```bash
python -m unittest discover -s tests -v
```

---

## Running Demos & Benchmarks

Run the step-by-step console walkthrough of every structure (ASCII A* grid, Undo stack, Wave queue, Heaps, Hash buckets, and Skill tree):

```bash
python demos/demo_all.py
```

Run the empirical runtime benchmarks (`n = 1,000`, `10,000`, `100,000` plus graph scaling):

```bash
python demos/benchmark.py
```

## Browser game

Run these commands from the project root. The default browser mode runs the
same Python engine and DSA package in a Pyodide Web Worker.

**Windows (PowerShell)**

```powershell
.\run.bat
```

**macOS or Linux**

```sh
sh run.sh
```

Both launchers check the pinned Pyodide runtime, generate
the Python source manifest, and open http://127.0.0.1:8000/web/. The complete distribution starts offline, including on its first launch. Only restoring missing runtime files needs internet access. Later launches use the local files under
`web/vendor/pyodide/`. Keep the terminal open while playing and press Ctrl+C
there to stop the server.

To run the steps manually:

```sh
python tools/fetch_pyodide.py
python tools/build_manifest.py
python -m http.server 8000 --bind 127.0.0.1
```

Then open http://127.0.0.1:8000/web/. Use the local HTTP URL to let the worker
fetch the manifest and Python sources.

Choose a level, then press **1**, **2**, or **3** to select a tower. Hover over
the grid to preview the route and click to place. Press **Ctrl+Z** or click
**Undo** to restore the previous route and refund the cost. Click **Start
Wave** to begin combat. Press **P** to pause or resume.

### Optional FastAPI fallback

Stop the static server first if it is using port 8000. Install the optional
server dependencies and start the API from the project root:

```sh
python -m pip install fastapi uvicorn
python -m uvicorn server.app:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000/web/?backend=api. FastAPI serves the same page and
keeps a separate in-memory game for each browser tab.

## Three-round campaign

Start Game opens Twilight Clearing. Round Select remembers the highest round won plus one in this browser. Between waves, choose a node on the skill tree to spend Spirit Essence, then return to building. P opens or resumes the pause menu.

The Mossy Marsh introduces a smaller Golem in wave six. The final Heart-Tree Siege wave warns before the boss arrives. At half health the boss accelerates and sheds Skitterers at its current position. A boss breach costs ten Shrine lives.

Results show combat time (excluding planning and pause), the number of lanterns on the field, and up to five scores from this engine session. Victory stars reflect surviving Shrine lives. Defeat stars reflect completed waves.

To reproduce the balance report from the project folder:

```sh
python tools/playtest_bots.py --first-seed 200 --seeds 64
```

All three rounds use the same bot policy. Each seed changes which build sites it inspects, tower choices, and skill purchases. The campaign tuning table lives in `engine/config.py`; maps and FIFO wave scripts live in `engine/levels.py`.

## X-Ray DSA Inspector

During gameplay press X to open the inspector. The search slider starts on the completed gate-to-shrine search. Drag it left to see the distinct open tiles and exploration sequence after each expansion. The tower selector displays cached heap priorities from the last targeting refresh. The gold line follows the root enemy while that enemy remains on the field.

Press V for quarter-speed combat. Next Step holds the simulation and reads operation captions in sequence. When it reaches the end of the log, it advances complete engine ticks until another instrumented operation or a phase boundary. Operations from the same tick share the resulting board state. Resume ¼× continues slow combat; X closes the inspector and restores normal speed.

Counters measure instrumented engine calls per wall-clock second. The linked ring retains the most recent 256 operations. Snapshots are requested up to five times per second while the inspector is open; the canvas draws independently.
## Screenshots

![Live Round 1 combat with the graph replay, tower heap and target line visible](docs/screenshots/inspector.png)

Captured from the local Pyodide build during wave 1. Press **X** to reproduce this inspection view.

## Presentation controls

| Input | Action |
|---|---|
| Space or Esc / hold Skip | Leave the opening cinematic |
| 1 / 2 / 3, hover, click | Choose a lantern, preview the route, build |
| Ctrl+Z or Cmd+Z | Undo the latest placement |
| Start Wave / Skill tree | Begin combat / spend essence between waves |
| P | Pause or resume. Switching tabs during combat also pauses the game. |
| X / V | Open X-Ray / inspect operations at quarter speed |
| F3 / M | Show frame rate and particle count / mute |
| Settings | Adjust volumes, enter fullscreen, toggle Round 1 hints or reduce decorative effects |

## Viva materials

[Architecture diagram](docs/ARCHITECTURE.md) · [Measured complexity](docs/COMPLEXITY_REPORT.md) · [DSA guide and questions](docs/DSA_GUIDE.md) · [Presentation checklist](CHECKLIST.md) · [Pages deployment](DEPLOY.md) · [Windows desktop packaging](tools/build_exe.md)

