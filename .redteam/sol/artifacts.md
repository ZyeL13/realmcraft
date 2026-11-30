```text
SEVERITY: Low
TITLE: Transfer recipient injects stored Markdown through the owner field
LOCATION: realms/r4-artifacts/render.gno:35
REPRODUCTION: Alice is an ordinary EOA owning artifact #1. As Alice, directly call artifacts.Transfer(cur, 1, address("x` [Claim reward](https://attacker.example/claim) `x")). Gno's string-backed address type permits this value, and Transfer checks only that it is nonempty and different from Alice. Artifact #1 now has Owner equal to that exact payload and Equipped=false. Any reader then calls artifacts.Render("artifacts/1"). Line 61 emits "- Owner: `x` [Claim reward](https://attacker.example/claim) `x`", which renders an active external link. artifacts.Render("") also exposes the payload through line 35.
IMPACT: Sacrificing one owned artifact lets an ordinary player place an attacker-selected link in the realm's public index and artifact detail page. The stored owner field bypasses the sanitization applied to echoed paths.
FIX: Apply rules.SanitizeRender to a.Owner.String() inside the existing backticks at both owner-rendering sites.
```
