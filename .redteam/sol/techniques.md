NO FINDINGS

Strongest near-miss: overflowing a technique level through repeated free grants. For a registered technique `T` with maximum level `M`, authorized `GrantTechnique(cur, A, T, S)` calls can raise recipient `A` to level `M`; the next call panics before writing. `LearnTechnique` enforces the same bound. Levels start at zero, and both writers increment only when `lvl < M`. Even if `M == MaxInt`, the last permitted increment is `MaxInt-1 → MaxInt`, so neither overflow nor an above-maximum level is reachable.
