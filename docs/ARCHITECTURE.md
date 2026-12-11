# Architecture

```mermaid
flowchart LR
    Input[Canvas input and HUD] --> Bridge[JavaScript bridge]
    Bridge -->|default messages| Worker[Web Worker with local Pyodide]
    Bridge -->|optional HTTP| API[FastAPI]
    Worker --> Engine[Python engine API and GameSession]
    API --> Engine
    Engine --> DSA[dsa_core structures and algorithms]
    Engine -->|snapshots and events via bridge| View[Canvas renderer and Web Audio]
    Engine -->|bounded operation log and snapshots| Inspector[X-Ray inspector and viva controls]
    View --> Player[Player]
    Player --> Input
```

**Boot.** A loopback HTTP server supplies static files. The worker loads the local WASM interpreter and copies the Python files named by web/python-manifest.json into its virtual filesystem. The optional HTTP transport exposes the same command interface.

**One placement.** A click sends a tile and tower type. The engine validates the move, tests reachability, charges essence, pushes an undo record and recomputes the weighted path. The renderer reads the resulting path and explored order. Sound effects consume engine events. A hover preview restores the original graph before returning.

**One combat frame.** The browser accumulates time for 30 Hz logic steps. The worker advances Python simulation, then sends updates back. Canvas draws interpolated positions on animation frames. The engine owns damage, targeting, rewards and wave progression. On tab return, combat waits for Resume.

**Inspection.** The inspector requests snapshots on demand and polls while open. The bounded operation history supports captions and stepping without an unbounded combat log. Browser settings and round unlocks use local storage associated with the page origin.
