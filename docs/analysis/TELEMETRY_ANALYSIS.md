# Native Telemetry Format — Open Observations

Companion to [TELEMETRY_FORMAT.md](../TELEMETRY_FORMAT.md), which states the established facts. This file keeps what
is observed but not resolved; move a finding into the format doc once it is established.

## CarSetup observations not resolved (391 files, 2026-12-01)

- **`gearGraph.kiloRPM`** (20 numbers): index 0 and 1 are 0; then a pair per forward gear `k` at `2k`, `2k + 1`;
  the pair after the last gear is 0. `kiloRPM[2k]` equals the rev limiter / 1000 (`VM_REV_LIMITER`) in 382 files and
  is the same for every gear in all but 64 files (there the last gear's differs, e.g. 7.06 against 7). `kiloRPM[2k + 1]`
  is close to the revs in gear `k + 1` at gear `k`'s top speed: `kiloRPM[2k] * topSpeed[k] / topSpeed[k + 1]` matches
  within 0.63 % (median 0.03 %), and the gear ratio labels give the same within 0.5 %. The fit is not exact, so the
  pairs are not stored until the rule is known.
- **Fixed-setup free keys** (the open/fixed rule is in the format doc). The fixed files' 6 patterns per class: GT3 21
  keys (94 files) or 19 without the brake ducts (21); LMP3 18 (62) or 16 without the ducts (15); GTE 15 (6); LMP2 ELMS
  18 (4). Every key of the app's per-run set (`isPerRunKey`) that the car has is free in every fixed file; the game
  also frees the traction control and ABS on/off entries, the brake ducts and the front handbrake pressure, which the
  app counts as setup.
- **Brake ducts in fixed setups follow the game version** (202 fixed recordings, counted 2026-12-01 from the stored
  free settings): `VM_BRAKE_DUCTS` and `VM_BRAKE_DUCTS_REAR` are not free (`isFreeSetting` false) in all 42 fixed
  recordings from 2026-09-14 to 2026-09-19, and free in all 160 from 2026-09-23 to 2026-11-30; front and rear never
  differ, and no recording falls between. The game's V1.4.2 update (2026-09-22) lists under Online "Updated brake duct
  pit and setup options to follow fixed setup brake bias availability configuration" (V1.4.2 changelog, as published
  by traxion.gg and overtake.gg). So the flag is what that session's game version allowed, and the app follows each
  recording's own flags: an older fixed recording locks the ducts a newer one frees. The ducts' labels seen are "Open"
  and "33%".
- **Fuel by virtual energy** (335 stored setups, 2026-12-01; the rule is in the format doc): 251 hold
  `VM_VIRTUAL_ENERGY`; in all 251 `VM_FUEL_LEVEL` reads a ratio from 0.68 to 1.20 and `VM_FUEL_CAPACITY` is present at
  one position reading litres ("10.1L (4.6 laps)" .. "98.0L (0.0 laps)"). The other 84 have no `VM_FUEL_CAPACITY`, and
  `VM_FUEL_LEVEL` reads litres. Unresolved: whether the litres in the capacity entry follow the ratio times the virtual
  energy, or the tank as filled.
- **`lastSavedStringValue`**: often the label of the first position rather than a saved value.
- **`numChangesValue`, `diffComparisonValue`**: meaning unknown.
- **`minValue`** above 0 in 115 entries: a Le Mans rear wing (10, value 10 of 10 .. 29) and Road Atlanta ride heights
  (1 or 2). Whether the session limits the range or the car's file does is not checked.
