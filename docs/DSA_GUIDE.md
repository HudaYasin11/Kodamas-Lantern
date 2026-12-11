# DSA Guide & Viva Preparation — *Kodama's Lantern: Shrine Defense*

**Course:** Data Structures & Algorithms (BSCS — 3rd Semester), UET Lahore  
**Group Members:** Huda & Amreeha

This guide documents every pure-Python structure in `dsa_core/`: what it is, why *Kodama's Lantern: Shrine Defense* depends on it at runtime, how it is implemented without STL shortcuts, its Big-O justification, and likely viva questions.

---

## 1. Weighted Grid Graph, BFS Reachability & A* Pathfinding (`dsa_core/graph.py`)

### What It Is
A 2D weighted adjacency grid (`WeightedGridGraph`, default `16x10`) where each tile is a graph vertex connected to its 4 cardinal neighbors (`up`, `right`, `down`, `left`). Grass tiles (`TILE_GRASS`) cost `1` to enter, thick mossy swamp tiles (`TILE_SWAMP`) cost `3`, and Spirit Lantern walls (`TILE_BLOCKED`) are impassable.

### Why the Game Needs It
Unlike tower-defense games with fixed roads, Kael and Pip let players carve a maze across the clearing between the western **Cursed Torii Gate** (`start`) and eastern **Heart-Tree Shrine** (`goal`).
- `bfs_can_reach_goal()` + `try_place_blocker()` prevent players from sealing off the Shrine completely.
- `astar_shortest_path()` computes the lowest-cost path around lanterns and expensive swamp tiles, returning `explored_order` and `max_open_size` for the live **X-Ray DSA Inspector**.

### How It Is Implemented Here
- `WeightedGridGraph` stores tile constants in a `height x width` 2D list and computes `neighbors(x, y)` on the fly in $O(1)$.
- `bfs_can_reach_goal()` uses our pointer-based `WaveQueue` and a 2D boolean `visited` array.
- `astar_shortest_path()` uses our `MinHeap` keyed by $f(n) = g(n) + h(n)$ where $h(n) = |x - g_x| + |y - g_y|$ (Manhattan distance), alongside 2D arrays `g_score`, `came_from`, and `closed`.
- **Lazy deletion** replaces decrease-key: when a cheaper path to a neighbor is found, a new `(f_score, (g_score, x, y))` entry is inserted into `MinHeap`; stale entries popped later are skipped in $O(1)$ if `closed[y][x]` is `True` or `popped_g > g_score[y][x]`.
- Path reconstruction reverses `came_from` pointers using `LinkedStack` rather than `list.reverse()`.

### Complexity Justification
- **BFS (`bfs_can_reach_goal`):** Time $O(V + E)$, Space $O(V)$ where $V = W \times H$ and $E \le 4V$. Every vertex is enqueued and visited at most once.
- **A\* (`astar_shortest_path`):** Time $O(E \log V)$, Space $O(V)$. Each edge relaxation pushes at most one entry into `MinHeap` (size $\le E$), and each extract takes $O(\log E) = O(\log V)$.

### 5 Likely Viva Questions
1. **Why is the Manhattan heuristic admissible here?**  
   Because the minimum movement cost of any unblocked tile is `1` (`TILE_GRASS`), Manhattan distance $1 \cdot (|dx| + |dy|)$ never overestimates the true minimum path cost.
2. **Why did you use lazy deletion in A\* instead of decrease-key?**  
   A standard array-backed binary heap does not support $O(\log V)$ decrease-key without an auxiliary vertex-to-index lookup dictionary. Lazy deletion keeps `MinHeap` simple while preserving $O(E \log V)$ time because at most $E$ entries are ever pushed.
3. **Why run BFS on `try_place_blocker` instead of A\*?**  
   BFS checks pure reachability (unweighted existence of any path) in $O(V + E)$ with zero heap overhead, which is strictly faster than A\*'s $O(E \log V)$.
4. **What happens if Kael tries to place a blocker on a swamp tile that seals the Shrine?**  
   `try_place_blocker` saves `previous_tile = graph.get_tile(x, y)` before calling `block(x, y)`, and restores `previous_tile` (`TILE_SWAMP`) if BFS returns `False`.
5. **Why does A\* avoid short swamp paths when a grass detour exists?**  
   Swamp tiles add `+3` to `g_score` whereas grass adds `+1`. Even though Manhattan `h` sees the swamp route as shorter in steps, A\*'s true cost $g(n)$ makes a 3-tile swamp cost `9`, so a 6-step grass detour (`g = 6`) wins cleanly.

---

## 2. LIFO Stack (`LinkedStack` & `ActionStack`) (`dsa_core/linear.py`)

### What It Is
A singly-linked Last-In, First-Out stack built with explicit `Node(value, next)` pointers (`LinkedStack`), wrapped by `ActionStack` storing immutable `ActionRecord` entries.

### Why the Game Needs It
During the Dusk Planning phase, Kael experiments with Spirit Lantern placements and upgrades. Pressing **Undo** must immediately revert the most recent build move and refund exact Spirit Essence.

### How It Is Implemented Here
- `LinkedStack` maintains `_top: Node | None` and `_size: int`, with **zero internal Python lists**.
- `ActionRecord` is a `@dataclass(frozen=True)` storing `action_type` (`"place"` or `"upgrade"`), `x`, `y`, `tower_type`, `cost_paid`, and `previous_level`.
- Empty `pop()`/`peek()` raise `EmptyStructureError` instead of returning `None`.

### Complexity Justification
- `push`, `pop`, `peek`, `is_empty`, `size`, `clear`: **Time $O(1)$**, **Space $O(1)$** per operation (total $O(n)$ space for $n$ nodes) because all updates only re-link `_top`.
- `snapshot`: **Time $O(n)$**, **Space $O(n)$** to serialize top-first order for the X-Ray HUD.

Stack, queue, and heap snapshots copy nested lists and tuples for the inspector. Opaque payloads appear as type labels, circular references appear as `<cycle>`, and non-finite numbers appear as strings. The structures keep their original stored values. Complexity estimates for these snapshots assume scalar values.

### 5 Likely Viva Questions
1. **Why use linked nodes instead of a Python list for `LinkedStack`?**  
   A linked stack guarantees strict $O(1)$ worst-case push/pop without dynamic array reallocation spikes and demonstrates explicit pointer manipulation (`_top = Node(value, _top)`).
2. **Why is `ActionRecord` a frozen dataclass?**  
   Immutability guarantees undo history cannot be accidentally mutated after being pushed, ensuring exact Spirit Essence refunds.
3. **What prevents `size()` from taking $O(n)$ time?**  
   An explicit `_size` integer counter updated on every `push` and `pop` makes `size()` $O(1)$.
4. **Why does `pop()` clear `node.next = None`?**  
   Breaking the outgoing pointer ensures popped nodes do not keep stale references to the rest of the chain, aiding garbage collection.
5. **Where else in `dsa_core` is `LinkedStack` reused?**  
   In `graph.py` (`_reconstruct_path` reverses predecessor pointers without `list.reverse()`) and `trees.py` (iterative DFS in `find()` and `aggregate_buffs()`).

---

## 3. FIFO Queue (`WaveQueue`) (`dsa_core/linear.py`)

### What It Is
A pointer-based First-In, First-Out queue maintaining both `_head` (front) and `_tail` (rear) `Node` references.

### Why the Game Needs It
- **Wave Spawner:** Blight Spirits (**Soot-Skitterers**, **Wisp Phantoms**, **Blight Golems**) queued before a wave must emerge from the Cursed Torii Gate in exact scheduled order.
- **BFS Guard:** `bfs_can_reach_goal` uses `WaveQueue` as its level-order frontier.

### How It Is Implemented Here
- `enqueue` attaches new nodes at `_tail` (setting both `_head` and `_tail` when empty).
- `dequeue` advances `_head` and resets `_tail = None` if the queue becomes empty.

### Complexity Justification
- `enqueue`, `dequeue`, `peek`, `is_empty`, `size`, `clear`: **Time $O(1)$**, **Space $O(1)$** per call ($O(n)$ total space) because `_head` and `_tail` give direct pointers to both ends.

### 5 Likely Viva Questions
1. **Why does `WaveQueue` need both `_head` and `_tail` pointers?**  
   With only `_head`, `enqueue` would have to traverse the entire list to find the end, degrading from $O(1)$ to $O(n)$.
2. **What bug happens if you forget `if self._head is None: self._tail = None` on `dequeue`?**  
   `_tail` becomes a dangling pointer to a dequeued node; the next `enqueue` would attach to the old node instead of updating `_head`, losing the element.
3. **Why not use `list.pop(0)` as a queue?**  
   `list.pop(0)` shifts all remaining elements left in $O(n)$ time, whereas `WaveQueue.dequeue()` is true $O(1)$.
4. **What exception is raised if the spawner dequeues from an empty queue?**  
   `EmptyStructureError`.
5. **How does `WaveQueue.snapshot()` support the X-Ray Inspector?**  
   It walks `_head` to `_tail` once in $O(n)$ and returns a front-first JSON-safe list of queued enemies.

---

## 4. Binary Min-Heap, Max-Heap & Leaderboard (`dsa_core/heap.py`)

### What It Is
Array-backed complete binary trees sharing `_BinaryHeap`, where `MinHeap` and `MaxHeap` override only `_has_higher_priority()`, plus a `Leaderboard` built on `MaxHeap`.

### Why the Game Needs It
- **Glow-Lanterns** use a `MinHeap` keyed by remaining distance to the Heart-Tree Shrine to intercept imminent leaks.
- **Ember Braziers** use a `MaxHeap` keyed by enemy HP to focus heavy **Blight Golems**.
- **A\*** uses `MinHeap` as its priority open set.
- **Leaderboard** ranks survival scores via `MaxHeap`.

### How It Is Implemented Here
- Backing storage is a manually resized raw array (`_data = [None] * _capacity`), doubling capacity by index copying (`_resize`).
- Entries are 3-tuples `(key, tie_counter, item)` so equal keys never compare unorderable `item` payloads and always break ties deterministically in insertion order.
- `build_from(items)` implements Floyd's bottom-up heapify from `(n // 2) - 1` down to `0`.
- `Leaderboard.top_k(k)` extracts `k` entries and immediately re-inserts them with their original tie counters so queries preserve the insertion order of equal scores.

### Complexity Justification
- `insert` / `extract_root`: **Time $O(\log n)$** (tree height $\lfloor \log_2 n \rfloor$).
- `peek`: **Time $O(1)$** (root is always at index `0`).
- `build_from`: **Time $O(n)$** (half the nodes are leaves needing 0 swaps; work sums to $\sum_{h=0}^{\log n} \frac{n}{2^{h+1}} h = O(n)$).
- `Leaderboard.top_k(k)`: **Time $O(k \log n)$**, **Space $O(k)$** temporary buffer.

### 5 Likely Viva Questions
1. **How are parent and child indices computed in an array-backed heap?**  
   For 0-based index `i`: parent is `(i - 1) // 2`, left child is `2 * i + 1`, and right child is `2 * i + 2`.
2. **Why is `tie_counter` included in every heap entry?**  
   If two enemies have equal distance or HP, Python would otherwise try to compare `item` payloads (which can fail with `TypeError` or break FIFO tie stability). `tie_counter` guarantees deterministic ordering.
3. **Why is `build_from` $O(n)$ instead of $O(n \log n)$?**  
   Repeated `insert` sifts deep nodes up by $\log n$, whereas bottom-up `bubble_down` skips all $n/2$ leaves and most nodes sift only 1–2 levels.
4. **How do `MinHeap` and `MaxHeap` share code cleanly?**  
   Both inherit `_BinaryHeap` and only override `_has_higher_priority(candidate, other)`.
5. **How does `Leaderboard.top_k(k)` avoid destroying the heap?**  
   It extracts up to `k` roots into a temporary array, records `(name, score)`, and re-inserts every extracted entry back into the `MaxHeap`.

---

## 5. N-ary Skill Tree (`dsa_core/trees.py`)

### What It Is
A general rooted tree (`NarySkillTree`) of `SkillNode` objects where each node can have any number of children, storing Spirit Lantern evolution dependencies and fixed passive buff fields.

### Why the Game Needs It
Between waves, players spend Spirit Essence to unlock tower evolutions (`Glow-Lantern` -> `Frost-Bell Chime` -> `Blizzard Spire` and `Glow-Lantern` -> `Ember Brazier` -> `Astral Mirror`), while combat queries sum all unlocked passive buffs.

### How It Is Implemented Here
- `find(skill_id)` performs iterative Depth-First Search using `LinkedStack` (avoiding Python recursion limits).
- `depth(skill_id)` walks `parent` pointers up to the root in $O(h)$.
- `can_unlock(skill_id, essence)` checks already-unlocked status, parent unlock prerequisite, and Spirit Essence cost, returning `(bool, reason)`.
- `unlock(skill_id, essence)` raises `InvalidActionError` on illegal attempts or marks the skill unlocked and returns remaining essence.
- `aggregate_buffs()` traverses the whole tree with `LinkedStack`, returning an immutable `BuffSummary`.

### Complexity Justification
- `find` / `add_child` / `aggregate_buffs` / `snapshot`: **Time $O(n)$**, **Space $O(n)$** for $n$ skill nodes.
- Prerequisite parent check given a node reference: **Time $O(1)$** (direct `node.parent.unlocked`), and `depth`: **Time $O(h)$** once node is located.

### 5 Likely Viva Questions
1. **Why use an N-ary tree instead of a binary tree?**  
   A skill tree should allow a tower branch (like `Glow-Lantern`) to evolve into 2, 3, or more specializations without restructuring the data model.
2. **Why does `find()` use `LinkedStack` instead of recursive DFS?**  
   Iterative DFS with our own `LinkedStack` showcases pointer-based stack usage and avoids Python's recursion overhead.
3. **Why push children in reverse order onto `LinkedStack` during DFS?**  
   Because a LIFO stack pops the last-pushed item first; pushing children right-to-left ensures left-to-right pre-order traversal.
4. **What happens if a player tries to unlock `Blizzard Spire` before `Frost-Bell Chime`?**  
   `can_unlock` returns `(False, "Prerequisite 'Frost-Bell Chime' must be unlocked first.")` and `unlock` raises `InvalidActionError`.
5. **Why return `BuffSummary` instead of a `dict` from `aggregate_buffs()`?**  
   `PROJECT_RULES.md` forbids `dict` inside `dsa_core/`; a frozen dataclass gives named attribute access and clean type safety.

---

## 6. Separate-Chaining Hash Table (`dsa_core/hash_table.py`)

### What It Is
A custom hash map (`ChainedHashTable`) mapping string keys to arbitrary blueprint records using a polynomial rolling hash and singly-linked `HashNode` collision chains.

### Why the Game Needs It
Replaces Python `dict` lookups for tower blueprints (`"glow_lantern"`, `"frost_bell_chime"`, `"ember_brazier"`) and enemy bestiary stats (`"soot_skitterer"`, `"wisp_phantom"`, `"blight_golem"`) with genuine $O(1)$ average retrieval and live bucket inspection.

### How It Is Implemented Here
- Polynomial rolling hash: `h = (h * 31 + ord(ch)) % 1_000_000_007`, then `h % capacity`.
- Separate chaining via `HashNode(key, value, next)` linked lists in `_buckets`.
- Tracks `collision_count` whenever a new key lands in a non-empty bucket.
- Automatically doubles capacity and rehashes all nodes when `load_factor() > 0.75`.

### Complexity Justification
- `put` / `get` / `remove` / `contains`: **Time $O(1)$ average** (assuming uniform hashing and load factor $\alpha \le 0.75$), **$O(n)$ worst-case** if all keys collide into one bucket.
- `_resize` / `keys` / `bucket_snapshot`: **Time $O(n + k)$**, **Space $O(n + k)$** for $n$ entries and $k$ buckets.

### 5 Likely Viva Questions
1. **Why use prime multipliers `31` and `1_000_000_007` in the rolling hash?**  
   Multiplying by a prime (`31`) mixes character positions so anagrams like `"ab"` and `"ba"` produce different hashes, while `1_000_000_007` prevents unbounded integer growth before taking `% capacity`.
2. **Why resize when load factor exceeds `0.75`?**  
   By keeping expected chain length $\alpha = n/k \le 0.75$, lookups inspect less than 1 node on average; resizing at `0.75` balances $O(1)$ speed against memory waste.
3. **Why must every node be rehashed during `_resize()` instead of just copying buckets?**  
   Changing `capacity` from $k$ to $2k$ changes `h % capacity`, so existing keys map to new bucket indices.
4. **How does separate chaining compare to open addressing?**  
   Separate chaining handles deletions cleanly without tombstones and gracefully tolerates brief clustering, at the cost of one `next` pointer per node.
5. **What happens when `put()` is called with an existing key?**  
   It walks the chain, updates `node.value` in place, and returns without incrementing `_size`, `collision_count`, or triggering a resize.
## Where each data structure appears in the game

| Structure | Visible action | What to inspect |
|---|---|---|
| Weighted grid graph | A lantern closes a tile and the golden road bends | Replay explored cells, frontier and final cost |
| Linked queue | Wave enemies enter in script order; BFS also visits neighbours in layers | Compare the next spawn with the front of the wave queue |
| Linked stack | Undo lifts the most recently placed lantern | Top action, coordinates and exact refund |
| Min-heap | Glow and Frost prefer the enemy closest to the Shrine by remaining path distance | Compare the root priority and target line |
| Max-heap | Ember prefers high current HP; the leaderboard ranks final scores | Compare Ember’s root with a wounded enemy; inspect results after a round |
| Chained hash table | Tower and enemy names resolve to blueprints | Select a tower and follow its lookup bucket and chain |
| N-ary tree | A prerequisite gates each skill branch | Compare locked children with an unlocked parent |
| Linked ring buffer | Viva mode recalls recent engine operations | Step through captions and watch sequence numbers advance |

### Twenty viva questions with short answers

1. **Why a weighted grid?** Each tile is a vertex. Orthogonal moves are edges, and entering swamp costs more than entering grass.
2. **What does BFS prove before placement?** A traversable gate-to-Shrine route still exists with the candidate wall in place.
3. **Why also run A*?** It finds a least-cost route across terrain with different movement costs.
4. **What is the A* priority?** The known cost to reach a tile plus the heuristic estimate from that tile to the goal.
5. **Why Manhattan distance?** Movement is orthogonal. Manhattan distance times the minimum step cost is a lower bound.
6. **What does the frontier contain?** Discovered candidates waiting for expansion.
7. **Why can a preview be cancelled safely?** The placement probe restores the original tile before returning its result.
8. **What happens to a live enemy after a route edit?** It replans from its current tile, so its path can differ from the gate’s path.
9. **Why use a stack for undo?** Last-in, first-out order reverses the most recent committed placement.
10. **Where does the refund come from?** The action records the amount paid at placement.
11. **Why keep both queue endpoints?** The rear supports constant-time insertion and the front supports constant-time removal.
12. **What determines Glow’s heap root?** The smallest remaining path distance among eligible enemies at the targeting refresh.
13. **What determines Ember’s root?** The greatest current HP among eligible enemies at the targeting refresh.
14. **Is a heap array sorted?** Only the parent–child priority rule holds. Siblings need no total ordering.
15. **Why rebuild heaps during combat?** Movement and damage change range and priorities. Bottom-up rebuild costs O(k) for k candidates.
16. **How do two blueprint keys share a bucket?** Separate chaining stores both entries in the bucket’s linked chain and checks their keys.
17. **What does load factor measure?** Stored entries divided by bucket count. Long chains increase lookup work.
18. **Why use an N-ary skill tree?** Each skill may unlock several child choices; unlocked nodes contribute buffs.
19. **How does the log stay bounded?** Its linked ring reuses storage once full and overwrites the oldest entries.
20. **Why can X-Ray display a snapshot safely?** It receives serializable values. Moving the replay slider explores captured search data without mutating the simulation.
