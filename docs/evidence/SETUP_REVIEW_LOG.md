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

## Candidate rules

A setting's effect becomes a candidate when at least three changes of it in the same direction, in one car class, on
at least two tracks, moved as expected and none moved the opposite way (skill section 6). None yet.

| Setting and direction | Effect | Class | Rows | Moved / no change / opposite |
|---|---|---|---|---|
