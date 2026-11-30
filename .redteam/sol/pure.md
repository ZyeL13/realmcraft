NO FINDINGS

Strongest near-miss: `GuardianChance(-9223372036854775808)` overflows and returns `90` instead of `10`. However, gameplay power from the supplied tables is nonnegative and bounded by `7*20 + 25 + 30/2 + (3+5+3+3+3+3)*10 + 30/5 = 386`, including maximum stage, all available equipment bonuses, and every technique at maximum level. An ordinary player cannot reach the overflow inputs, so this produces no unintended gameplay gain.
