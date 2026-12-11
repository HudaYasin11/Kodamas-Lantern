# Complexity report

Run `python demos/benchmark.py` from the project root. These are single-run wall-clock measurements from the Windows development machine. They include Python allocation and interpreter overhead.

| n | Stack push + pop (s) | Queue enqueue + dequeue (s) | Heap insert + extract (s) | Bottom-up heapify (s) | Hash put + get (s) |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 0.0013 | 0.0025 | 0.0266 | 0.0036 | 0.0211 |
| 10,000 | 0.0242 | 0.0174 | 0.2383 | 0.0235 | 0.1861 |
| 100,000 | 0.0977 | 0.1701 | 3.5746 | 0.3443 | 2.7747 |

Each stack or queue column covers n insertions and n removals. Each operation takes O(1), giving O(n) total time. Binary heap insertion and extraction take O(log n) worst case, giving O(n log n) for the batch. Bottom-up heapify needs O(n) work because most nodes lie close to the leaves. At 100,000 elements the build took 0.3443 s. The 3.5746 s comparison includes both insertion and extraction.

Hash operations average O(1) for bounded key length and controlled load, amortizing resizes. Computing a string hash also costs O(key length). In the worst case a single long chain takes O(n) to search. All five structures store O(n) elements.

| Grid | BFS (ms) | A* (ms) | A* explored |
|---|---:|---:|---:|
| 16 × 16 | 1.192 | 5.791 | 193 |
| 40 × 40 | 12.387 | 24.246 | 748 |
| 80 × 80 | 51.137 | 61.698 | 1,779 |

BFS validates connectivity in O(V + E). A* includes movement costs, uses a binary heap and has an O(E log V) bound on this bounded-degree grid with a consistent heuristic. Both need O(V) auxiliary space here. The largest case explored 1,779 of 6,400 tiles. BFS and A* answer different questions, so their timings do not rank interchangeable placement algorithms.
