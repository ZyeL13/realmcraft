SEVERITY: Low
TITLE: Unescaped underscores let profile headings impersonate another player's name
LOCATION: realms/r2-players/render.gno:46
REPRODUCTION: Use two ordinary EOAs A and B, initially without characters. A directly calls `players.CreateCharacter("Alice")`; B directly calls `players.CreateCharacter("__Alice__")`. Both names pass `ValidateName`, and their case-folded uniqueness keys differ: `alice` versus `__alice__`. Any reader then calls `players.Render("player/" + A.String())` and `players.Render("player/" + B.String())`. The returned headings are `# Alice` and `# __Alice__`. Markdown interprets B's underscores as strong-emphasis delimiters, so both headings display the name “Alice.” This requires one character creation per address. The same rendering issue affects world dashboards and the other profile headings that interpolate `p.Name`.
IMPACT: An attacker can make their profile display an existing cultivator's visible name. This is cosmetic identity impersonation caused by rendering distinct, valid stored names as the same visible text.
FIX: Escape Markdown metacharacters, particularly underscores, in names before inserting them into headings or emphasized labels.
