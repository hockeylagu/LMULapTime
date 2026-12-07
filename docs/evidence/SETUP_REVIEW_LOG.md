# Setup review log

Written by the `setup-review` skill (`.claude/skills/setup-review/SKILL.md`). Newest first. One row per setup change
the driver drove (or "none" for a reviewed drive with no change, as a baseline); the next review fills **result next
drive** and **verdict** from the same measures (`tools/analysis/reviewSetupDrive.ts <session>`). Rules for the app are
written from these rows, not from a textbook.

Columns: **date** of the drive; **car** (class and model); **track** (layout key); **session** id; **complaint** in
the driver's words, or none; **change** as setting, from -> to (labels); **reason**, the box and its numbers;
**expected**, the measure that should move and which way; **result next drive**, that measure on the next drive;
**verdict**: moved, no change, opposite, side effect, or not driven.

| Date | Car | Track | Session | Complaint | Change (from -> to) | Reason | Expected | Result next drive | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-04 | GT3 BMW M4 LMGT3 | fuji_chicane | 2026_12_04_21_43_26-10R1 | none | none (baseline: Coach Dave "CDA_M4_FUJI_Race_Safe" with brake balance 49.5:50.5 -> 49.0:51.0, TC map 8 -> 6, power cut 6 -> 5, slip angle 9 -> 4) | Box 2: mid-corner push slow +2.26 [+0.8..+4.2] 191 s, medium +2.05, against entry +0.70 / +0.38 and exit +0.15 / +0.67. Box 3: tyres cold at track 20.9 C (lap means 63-76 C, middle +4 C over the edges, pressures at minimum). Wheelspin 1 per rear in 20 laps, no lockups. Offered and not taken: diff preload 120 -> 100 Nm, rear bar Detached -> P1, brake ducts one step closed (cool tracks only) | Baseline for the next drive of this car | | |

## Candidate rules

A setting's effect becomes a candidate when at least three changes of it in the same direction, in one car class, on
at least two tracks, moved as expected and none moved the opposite way (skill section 6). None yet.

| Setting and direction | Effect | Class | Rows | Moved / no change / opposite |
|---|---|---|---|---|
