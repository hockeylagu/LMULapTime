# Setup balance model: safe or pointy from the setup's numbers

Proposed 2026-12-03. Owner: the setups work ([CARS_SECTION.md](CARS_SECTION.md)). **Parked 2026-12-03** (driver: "we will
stash this work on setup interpretation") after the phase 1 proof below; the rules-based reading was removed from the app the same day (the code is in Git history: f422e5bb7, 591a8c846).

## Outcome

Describe any setup, driven or not (a saved setup, a hub setup, a game default), by how it drives in each phase of a
corner, as physical quantities computed from its values: not a distance from a default. The driver has not driven his
custom setups, so the model works from the setup's numbers alone; laps only check it.

Why: the reading (`shared/domain/setups/setupReading.ts`, removed 2026-12-03) placed each setting against the game's default setups
and added fixed directions. That was a diff, not a measure: it cannot say whether the default itself is safe or pointy
(driver, 2026-12-03: "then it's not satisfying"). A text summary built on it was tried five ways and removed
(DESIGN.md, Setup Sheet).

## Constraints

- Deterministic, no runtime AI (AGENTS.md §3C). The output says "tends to"; no lap-time claim.
- Game values come only from the data package (`server/plugins/`, contract in `shared/packageContract/`); never
  copied into app source. The package is built by the pipeline repo, owned by the exporter session: this repo only
  asks (Part 2) and reads.
- Every quantity per car definition, with the track's upgrade levels and BoP lines applied (`buildCarDefinition`
  already applies them to settings; physics lines must follow the same overrides).
- Nothing of the reading is in the app since 2026-12-03; a phase of the model ships only once it passes its checks.

## Part 1 — the model

### What the Ferrari 296 GT3 physics file holds (read 2026-12-03, `F296GT3.hdv`, game cache v1.28)

| Quantity | Value | Key |
|---|---|---|
| Mass | 1362 kg | `GENERAL.Mass` |
| Rear weight share | 52.65 % (front 47.35 %) | `GENERAL.CGRearRange` |
| CG height | 0.303 m | `GENERAL.CGHeightRange` |
| Wheelbase | 2.661 m | `SUSPENSION.Left/RightWheelBase` |
| Track front / rear | 1.695 / 1.685 m | `SUSPENSION.Front/RearWheelTrackRange` |
| Spring rate front / rear | 260–340 / 170–250 kN/m, `SpringMult=1` | `FRONTLEFT.SpringRange` … |
| Anti-roll bar, per position | front P1 78.5 → P7 113.9 kN/m; rear P1 41.4 → P7 84.6 kN/m (plus roll damping) | 4th field of `Front/RearAntiSwaySpecial`; the `Range` is not the rate |
| Brake torque front / rear | 15 667 / 8 796 Nm | `FRONTLEFT.BrakeTorque` … |
| Brake balance | rear share 0.43–0.57, step 0.0025 | `CONTROLS.RearBrakeRange` |
| Diff | power 0.25, coast 0.62 (fixed), preload 0–200 Nm | `DRIVELINE.Diff*Range` |
| Aero | wing lift/drag params, ride-height lift tables, rake lift, body and diffuser force splits | `FRONTWING`, `REARWING`, `BODYAERO`, `DIFFUSER`, radiator and duct lift |

The package already carries each setting's `Range` (`first`, `step`, `count`) but not the anti-roll bar rates hidden
in the Special lines, nor anything from `GENERAL`, the track widths, brake torques or aero.

### Quantities per phase

1. **Mid-corner, slow and medium (mechanical balance).** Front share of roll stiffness:
   `Kφ = (k_spring + k_bar) · t² / 2` per axle (wheel rates: springs act at the wheel, `× SpringMult`), share =
   `Kφf / (Kφf + Kφr)`, set against the front weight share. More front share than weight → push; less → rotation.
2. **Exit.** The rear's share of roll stiffness (traction under load transfer), the diff's power locking and preload,
   and the traction control maps (kept as today's rules: electronics have no physics equivalent here).
3. **Braking and entry.** Front brake share (from `RearBrake` and the brake torques) against the front weight share
   under braking, `W_f + a·h/L` at a reference deceleration: front brakes below that → the rear locks first → a
   nervous rear when trail braking. Diff coast locking and preload add stability off throttle.
4. **Fast corners (aero balance).** Front share of downforce at a reference speed and the setup's ride heights and
   rake, from the wing, body and diffuser terms, against the front weight share; the mechanical share still adds.
5. **Character.** Downforce and drag totals at the reference speed; ride frequency per axle,
   `f = √(k_wheel / m_corner) / 2π` (a real stiffness, Hz); ride height margin from the static heights and packers.

### What the first numbers show (296, by hand, springs and bars only)

| Setup | Front roll stiffness share | Against front weight 47.4 % |
|---|---|---|
| Game default, Barcelona | 63.3 % | +15.9 points |
| The driver's setup of 24 Nov (Barcelona) | 66.7 % | +19.3 |
| The car's whole range | 50.6 – 73.0 % | |
| Hub "attack" setup (Barcelona sprint, HGR) | 63.6 % | |
| Hub "endurance" setup (same author, "calmer") | 63.8 % | |
| Front share under braking at 1.5 g | 64.4 % of the weight on the front | |

Two lessons, both to resolve before any UI:

- The textbook "neutral" (front roll share about 5 points above the front weight share) would call every default
  strongly pushing. Either GT3 defaults really are built safe, or the simple sum misses something: the bar rate's unit
  and installation, tyre width front 12.5 in / rear 13 in, aero. "Neutral" must be calibrated per class, not taken from
  the textbook.
- The hub author's sharp sprint setup and calm endurance setup read the same on this one number. Their difference is
  the diff preload (60 vs 80 Nm), the TC and the bar split, not the total share. One number per phase is not enough:
  exit and entry need their own terms (diff, brakes), and transient terms (dampers) may matter.

### Phase 1 proof on the schema 34 subset (2026-12-03, before parking)

The exporter built schema 34 (pipeline 2c649b7: `vehicles/physics.json`, and setup labels with `value`/`sets`) for a
subset (296, Vantage, M4, 720S; all layouts) at `F:/LMUTrackPipeline/pipeline-data/review/schema34-subset/`; not
released, the full build waits for the driver. Proof scripts: `docs/local/setup-balance-proof/` (local).

- The 296 Barcelona "Balanced" default reads 63.3 % front roll stiffness, as by hand; bar label values match the hdv.
- The game names its defaults "Balanced" (`GT3_296_Balanced_<track>`); Coach Dave's `Race_Safe` setups read more front
  share than them in 18 of 20 car × track pairs, and the hub "Safe Race Setup" (M4, Le Mans) reads high: the quantity
  orders "safe" the right way within a car.
- **No scale across cars**: "Balanced" defaults sit +15 to +19 points over front weight on the 296, Vantage and M4,
  +1 to +3 on the 720S (the only car with `SpringMult` ≠ 1: 1.21 / 1.03; bar values about a quarter of the others').
  The exporter: springs act along the hdv pushrod line, whose motion ratio needs the unpublished chassis .ini body
  positions; **where the anti-roll bar acts is in no file**, so bar installation cannot be known.
- Hub sprint vs endurance (same author, Barcelona) still read the same (63.6 / 63.8 %): entry and exit terms needed.

Where it stopped: per-car calibration (neutral = the car's mean "Balanced" default, computed, no hand tuning) was the
next step. Confidence then: direction within a car high; relative size medium; "Balanced = neutral" medium-low; feel
low (untested); across cars none. Cheapest check before building more: the computed share against the understeer
estimate on the driver's 24 driven setups.

### Checks before a phase ships

1. Hand numbers: each formula checked on the 296 by hand, as above.
2. Ordering: the game's default and the Coach Dave "Race_Safe" setups per track, and the hub setups whose authors
   state a character (SETUP_EFFECTS.md §11), must order as described.
3. Laps: on driven setups, the measured understeer estimate and the exit wheelspin must move with the computed
   quantity (sign and rough size) across the driver's own setups on one car and track.
4. Only then a reference for "neutral" per class, and the bars change from a diff to positions on that scale, with the
   track's default marked on it.

### Work order

1. Part 2 (package request), then the app reads the new fields (contract version bump, validation).
2. Mechanical balance and ride frequency (springs, bars, weight, tracks): the cheapest, already computable for the 296.
3. Brakes and entry (bias, torques, CG height, diff coast).
4. Aero balance (needs the game's aero terms implemented as the file states them; the largest piece).
5. UI: the bars as positions on a real scale; the hover shows the quantity ("front roll stiffness 66.7 %, weight 47.4 %").

Open: the anti-roll bar rate's exact meaning in this engine (wheel rate per side or bar torsion), checked against the
game's garage readouts or a recorded roll gradient before Part 1.1 is trusted.

## Part 2 — request to the exporter session (package)

For the pipeline that builds `vehicles/setups.json` (personal-v42 today). Per setup definition (one physics file), add
a `physics` object with the values below, as the physics file states them (SI units, no derived numbers), and let
upgrade levels override them like settings (a BoP or track level can change mass, wing or aero lines).

| Group | Fields |
|---|---|
| Mass and CG | `Mass`; `CGHeight`, `CGRear`, `CGRight` (value at their setting: they are Range lines, usually fixed); `Inertia` |
| Geometry | `FrontWheelTrack`, `RearWheelTrack`, `LeftWheelBase`, `RightWheelBase`; per wheel `SpringMult`, `DamperMult` |
| Anti-roll bars | `Front/RearAntiSwayParams`, `Front/RearAntiSwayRate`, and per position the Special line's 4th field parsed: rate and `RollDamping` |
| Springs and stops | per wheel `TenderSpring`/`TenderTravel` ranges, bump stop lines (`BumpStop*`), `CorrectedInnerSuspHeightAll` |
| Brakes | `CONTROLS.RearBrakeRange` (as a setting if not already), per wheel `BrakeTorque` |
| Driveline | wheel drive layout, `DiffPower`/`DiffCoast`/`DiffPreload`/`DiffPump` ranges (already settings), the locking model lines if any |
| Aero | `FRONTWING`, `REARWING`, `BODYAERO`, `DIFFUSER`, fenders, radiator and brake duct sections: lift and drag params, height ranges and lookup tables, rake lift, force distributions with their sub-body positions, centres |
| Tyres | the tyre file each definition uses per track (`.tbc` name) and its front/rear sizes; grip curves later if needed |

Not needed: damage, display, sound, cameras. Questions back to the app session: lines whose meaning is unclear
(anti-roll bar rate, `AntiSwayParams`), and which aero lines vary per upgrade level.
