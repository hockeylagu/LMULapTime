# Game Setup File Format — Open Observations

Companion to [SVM_FORMAT.md](../SVM_FORMAT.md), which states the established facts. This file keeps the evidence and
what is observed but not resolved.

## Files seen (2026-12-01)

Two `.svm` files across 22 settings folders: the game's GT3 BMW M4 preset in `Bahrain` and a bought LMP2 ELMS Oreca
07 setup in `Lemans`; both with `Notes=""`, `Symmetric=1`, ASCII, CRLF. The other files of the folders are 18 `.rrbin`
and 9 `.wet`.

## Name map evidence

Checked against the 55 driven BMW M4 LMGT3 setups and 7 driven LMP2 ELMS Oreca 07 setups stored, and the raw `CarSetup`
metadata (all 170 keys) of one recording of each car:

- Every mapped line whose label equals a stored label of its key also has the stored position as its index, except the
  per-run compound (`WM_COMPOUND`: one label at several positions) and the Oreca's `TCSlipAngleMapSetting` ("Linked" at
  index 6 in the file, position 5 stored).
- Lines mapped only by the not-available form (both sides `N/A`, no driven setup has the key): `WedgeSetting`,
  `Pitstop1..3Setting`, `FrontToeOffsetSetting`, `RearToeOffsetSetting`, the track bars, `ChassisAdj00..11Setting`,
  `HandbrakePressSetting`, `EngineBoostSetting`, `EngineBrakingMapSetting`, `DiffPumpSetting`; on the BMW also the
  fender flares, the third springs and dampers, `SpringRubberSetting` and `HandfrontbrakePressSetting`. The Pitstop
  lines also share the raw position (50).
- `CGHeightSetting`, `CGRightSetting`, `CGRearSetting` read `Non-adjustable` at 0 in both files, as do
  `VM_WEIGHT_VERTICAL`, `VM_WEIGHT_LATERAL`, `VM_WEIGHT_DISTRIB`: the data cannot tell the three apart; they are paired
  by name.
- `Gear7Setting` .. `Gear9Setting` were never seen (both cars have six gears); they are not mapped, so a file of a
  seven-gear car (stored `VM_GEAR_7`: 27 setups) cannot read the same as a driven setup until a file shows the line.

## Match rule measurement

Per-run settings left out, labels compared:

- **BMW preset**: 25 of the 55 driven BMW setups read the same (one `carSetupKey`; Bahrain GP, Outer and Paddock, open
  and fixed-setup sessions alike). The 30 others differ in real settings (front toe, front anti-roll bar, ride heights,
  camber, rear wing, dampers, springs, packers, ratio set, diff preload, rear anti-roll bar, rear toe); no difference
  came from the label's form (spacing, units, decimals).
- **Oreca file**: none of the 7 (two `carSetupKey`s, both Le Mans: 5 setups and 2). The closest, the 5, differs in 13
  settings: diff power
  (FF6-30 / FF6-55 deg), diff preload (160 / 70 Nm), front third packer (1.0 / 0.0 cm), front anti-roll bar (D25 H-H /
  D25 S-H), front toe (-0.00 / -0.06 deg), rear anti-roll bar (D7.5 S-S / Detached), rear toe (-0.00 / 0.18 deg), fast
  bump all wheels (3 / 2), rear fast rebound (3 / 2), rear packers (1.0 / 1.3 cm), rear ride height (6.7 / 7.3 cm),
  front slow rebound (3 / 4), front spring (220 / 280 N/mm); and the file sets the front third spring (1000 lbf/in),
  a setting no stored Oreca setup has at all. The other 2 also differ in rear wing.
- **The Oreca's front third spring is a real setting the telemetry leaves out** (exporter session, 2026-12-01, from
  the installed car files and the setups the game ships with the car): the car defines an adjustable front third
  spring of five positions, the first meaning none, the same on the WEC and ELMS cars, and the game's own shipped
  setups use every position. Nothing in the car's files marks it hidden. The telemetry `CarSetup` of the Oreca has no
  entry for it (8 stored setups checked), though it lists the front third packers, tender springs and dampers. Other
  cars' telemetry does list a front third spring (Peugeot 9x8, Genesis GMR-001, Ginetta LMP3). The one visible
  difference in the files is how position 0 is labelled; whether that is the cause is not known. The rear third
  spring has one position (`N/A`), and the telemetry leaves it out as well. So a driven Oreca setup's front third
  spring is unknown to the app: a file that sets it cannot be checked on that setting.
- Fixed-setup sessions store the same labels as open ones; no collapsed range or other oddity changed a label.

## Not resolved

- How the game writes a setting "commented out if using the default" (the header's note): no file shows one. Such a
  line would be skipped as a comment, and a setup would then not read the same as the file.
- `UpgradeSetting` numbers, the `//BOP=`, `//AI Tweaks=`, `//Estimates=`, `//Gear ratios=`, `//Atmos Conditions=`,
  `//Aero Package=`, `//Dive planes=`, `//...gurney=`, `//Visor Mod=` comment values: meaning not checked.
- `[BASIC]` (`Downforce`, `Balance`, `Ride`, `Gearing` 0.5, `Custom=1`): the garage's simple setup sliders, presumably;
  not checked whether the game reads them when `Custom=1`.
- Whether the game reads the index or the label when it loads a file, and what it does with a line it does not know.
- Why the telemetry leaves out the Oreca's front third spring, and whether other cars have such a setting (a real
  one in the file, none in the telemetry): only this one is known. The match no longer depends on it: the driver chose
  to match on the recorded settings (2026-12-01), so a file names a driven Oreca setup whatever its front third
  spring, and the name can be wrong on that one setting.
- How `Notes` escapes quotes or line breaks: only empty notes seen.
- The file's encoding beyond ASCII (a non-ASCII note): not seen.
