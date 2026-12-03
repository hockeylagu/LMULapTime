---
target: the setups pages
total_score: 26
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
target_identity: "file:C:\\Documents\\LMULapTime\\src\\components\\setups"
timestamp: 2026-12-02T22-21-50Z
slug: src-components-setups
---
Method: dual-agent (A: design review from 23 headless captures; B: detector). The detector's page scans all timed out (navigation timeout), so rendered evidence comes from A only.

## Design Health Score

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Leave question appears in the footer, about 900px from the Back link that triggered it |
| 2 | Match with the real world | 3 | "Rule", "per-run", "Symmetric" unexplained; bare positions look like values |
| 3 | User control and freedom | 3 | Reset-all and an overwriting Save cannot be undone |
| 4 | Consistency and standards | 2 | The same setting has different names depending on how the builder was entered |
| 5 | Error prevention | 2 | Track, session, conditions prefilled silently; "Save" overwrites without saying so |
| 6 | Recognition rather than recall | 3 | A changed row's start value is hover-only; two "Spa" rows differ only by date |
| 7 | Flexibility and efficiency | 2 | No hold-to-repeat, no typed value, no Ctrl+S, no Edit on a Driven row |
| 8 | Aesthetic and minimalist design | 3 | In the right pane the steppers sit about 120px from their value |
| 9 | Error recovery | 3 | Refusals in plain words; not exercised live |
| 10 | Help and documentation | 2 | Nearly all help is hover-only |
| Total | | 26/40 | Acceptable |

## Design specificity verdict
Grounded in the product (garage order, game labels, tyre square, range meter, compare rows in garage clicks). Generic parts: the identity row and the three small switches. Risk is inconsistency, not blandness.
Detector: 0 findings in src/components/setups and src/components/car-detail; five URL scans failed with navigation timeout; no overlay.

## What's working
- Compare row "F 5.3 → 5.0 cm −3": paired by position, unit once, direction in sign and colour.
- Step count doubles as the row's reset.
- Fixed stays fixed; the value is a real spinbutton, steppers out of the tab order.

## Priority issues
- [P1] One setting, two names: a new setup shows "Brake pressure", "Water radiator", "Steering lock", ducts "67%"/"Closed"; Edit from a driven setup shows "Max pedal force", "Water radiator cover", "Wheel range (lock)", ducts "Open". Fix: one name per setting key everywhere, one rule for value text whatever the start. Command: /impeccable clarify.
- [P1] Overwrite and Reset have no safety net: Save on a saved setup replaces it at once, unlabeled, no success notice; Reset-all is immediate. Fix: "Save changes to <name>", "Saved · Undo" notice, undoable Reset. Command: /impeccable harden.
- [P1] Unknown labels look like real values ("1 of 36" pressure on a never-driven car); 499P gearing lists Gear 1 then 3-7 (Gear 2 missing). Fix: distinct quiet form for positions plus one caveat line; find the missing gear. Command: /impeccable clarify.
- [P2] No fast way to move a value far (single clicks; pressure up to 75 positions, fuel 106). Fix: hold-to-repeat, typed digits, Ctrl+S. Command: /impeccable harden.
- [P2] Compare explains neither its colours nor its scale ("+15" is positions). Fix: legend line, count on "Differences only", swap A/B. Command: /impeccable clarify.

## Persona red flags
- Power user: no hold-repeat, typing or Ctrl+S; heading switches 19px tall; Tab reaches switches before Name; no Edit on Driven rows.
- Keyboard/screen reader: explanations are hover-only; leave question opens away from the focused link.
- First-timer, never-driven car: empty text points at driven setups and game files the car lacks; builder opens on "Bahrain Outer" unexplained; "n of N" values.
- The author: Driven table cannot tell two Spa setups apart beyond the date; suggested name stays "Spa, 30 Nov" after moving the setup to another track.

## Minor observations
- "516 deg(19.7 )" malformed label.
- Top navigation links carry the builder's query string.
- Back label varies across pages.
- Disabled Save reads as another colour role.
- "All settings" in compare lists many identical non-adjustable rows.
- Game file "Folder: Bahrain" reads as a circuit.
- Title "New setup" after clicking Edit on a driven setup.

## Questions to consider
- Versions instead of "Save as new"?
- Driven as one list with a filter rather than a separate table?
- "Compare with the start" as a switch inside the builder?

Not reviewed: a saved setup's sheet, Save as new, the overwrite path, server refusals (needs a write to the user's database).
