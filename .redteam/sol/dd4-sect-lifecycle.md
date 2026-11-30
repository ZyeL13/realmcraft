NO FINDINGS

Strongest near-miss: retained techniques and a deleted sect’s registry could appear to permit leveling through stale membership. Let P know technique `t`, registered to sect A, with P otherwise eligible to level it. Execute: `P: LeaveSect(cur)`; `L` (A’s sole remaining Leader): `LeaveSect(cur)`; `L: CreateSect(cur, "Sect B", "")` spending 100 XP and returning B; `P: JoinSect(cur, B)`; `P: LearnTechnique(cur, t)`.

P’s first leave atomically removes its membership and sets `SectID = 0`. L’s leave deletes A. B receives the next sect ID and has no registration for `t`. P’s level-up therefore panics at the registry check against B, preserving its previous technique level and spirit. That check applies to both first learning and subsequent levels. A’s surviving registry entry supplies no access: no lifecycle call restores membership in deleted A. Retaining and using previously learned levels is documented behavior.
