---
version: 1
slug: "src-components-setups"
primary_target: "src/components/setups"
related_targets: ["src/components/session-detail", "src/components/car-detail"]
---

# Setups driven (`src/components/setups`)

## Scope and mode

The setup the car left the garage with, read from the driver's own telemetry, in three places: a dialog opened from the
session's debrief ("View setup"), a card on the car page, and a page that shows one setup or two side by side (`/car/:id/setups`). Operate mode.
Inherits the app's design system (DESIGN.md) unchanged. Building, saving and exporting a setup are later surfaces
([plan](../../docs/plans/README.md#cars-and-setups-on-hold)).

## Audience and job

The driver, after sessions, at the desk. Jobs (driver, 2026-12-01):

- On a session: **what was the car set to**, and what did I change when I went out again.
- On a car: **which setups have I driven where**, and what is different between two of them.

The sheet only shows and compares (changing a setup is the builder's, reached by "Edit"). It gives no advice and no lap time per setup: a setup's pace is confounded with the
day, the fuel and the driver, and belongs to the setup review (plan, part 6).

## Content and states

- **A setup** reads as the garage does: groups in garage order (tyres, aerodynamics, suspension, chassis, dampers,
  brakes, drivetrain, electronics, engine and cooling, steering, gearing, fuel and energy), each a small table of
  setting name and the game's own label of its position. A per-wheel setting is one row: front and rear when left
  and right read the same on both axles, else the four wheels. Only settings the car lets the driver change show;
  an "All settings" switch adds the one-position ones, muted, "not adjustable on this car" on hover (driver,
  2026-12-01; named "All settings" on 2026-12-02, "Show fixed" being unclear beside fixed setup sessions). A driven
  setup whose session fixed the setup shows only what the session left free; "All settings" shows the whole setup,
  a locked row "locked by the fixed setup session" on hover (driver, 2026-12-01). A setting's place in its range
  (position 24 of 30) is on hover and, for a setting with three or more positions, a hairline meter beside the label.
- **Session setup** (the debrief's "View setup" dialog): the setup of the run with the most laps (driver, 2026-12-01), with which run it is and
  its laps. Under it one line per other run: run number, start time, laps, then what was different from the main run
  ("Rear wing 8.8 deg → 9.5 deg"), the setup's changes in full text and the per-run ones quieter: the load (fuel,
  energy, compound, planned stops) and what the driver adjusts from the cockpit (brake balance, traction control,
  ABS, motor map, regeneration). "Same setup" when only per-run values differ or nothing does: in a fixed-setup
  session the traction control and brake balance move and the setup is still the fixed one (driver, 2026-12-01). A link opens the setup on the car's setups page. Shown for the
  driver's own car only. No button for a session without a recorded setup.
- **Car page card** ("Setups"): one row per distinct setup driven on a circuit, latest first: circuit (short name),
  sessions, runs, first and last driven, a link to the latest session. A row opens the setup; two rows ticked open
  the comparison. Per-run values (the load and the cockpit adjustments) do not make a new setup (driver, 2026-12-01).
- **Setup page** (`/car/:id/setups?a=…&b=…`): back link to the car, the car's name and class, then one setup or two
  side by side on the same rows. With two, a differing setting is marked and "Differences only" hides the rest; each
  column is headed by its circuit and last driven date, with a link to its latest session.
- States: loading, error with retry, unknown car or setup, a car with no recorded setup (one message), two setups of
  the same content (says so, nothing marked).

## Direction contract

THESIS: a setup sheet, not a garage screen. It answers "what was it set to, and what changed" in one read, and refuses
sliders, steppers and any control that suggests the value can be changed here.

OWN-WORLD: the pit wall as it stands: `SectionCard` panels on `lmu-bg`, hairlines, mono readouts under 10px caps
labels. No new colour, face or shadow. A difference is marked by text tier and a neutral marker, never by a signal
colour: gain, loss and warn keep their meanings (time), and red stays selection.

STORY: the driver finishes a session, opens the setup from the debrief, sees the run they changed something on; later, on the
car's page, ticks last week's setup and today's and reads the six lines that differ.

FIRST VIEWPORT (setup page): back link; the car's name and class; the two column headings (circuit, date); the first
groups of settings, differences already visible without scrolling when "Differences only" is on.

FORM: the timing sheet rule turned on a parts list: dense label-and-value rows in columns of groups, one row height
everywhere, so a session's card and a comparison read as the same sheet. seed: none (pinned) — "Inherits the app's
design system (DESIGN.md) unchanged", and the driver's answers of 2026-12-01 (main run + changes, adjustable only,
setups list + compare).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict and DESIGN.md.

## Built

Built 2026-12-01; the look is recorded in DESIGN.md "Setup Sheet". Finish review the same day: first pass "fix"
(eight material fixes, applied), captures and measurements in `.impeccable/review/setups/`.

What the review changed against the first build:

- A per-run row on the car's setups page is always quiet and never a difference; one line under the sheet says the
  muted rows are set per run and show the latest run's values.
- A one-position setting is a readout, never a change (the fuel in litres on a car with virtual energy; the setting
  the driver sets there is the fuel ratio, and is named so).
- Run lines break only between changes and name their per-run part in words ("Per run:").
- Every value in a pane starts on one edge; a value never truncates, the setting name does.
- The car's table links the last-driven date to the latest session; the session card says "Open setup" as it says
  "Fixed setup".

Driver, 2026-12-01, on the built page: "the setup takes too much place in the session detail, it's not a first level
information". The session card is now closed by default: one heading row (disclosure, the run line, whether the setup
changed in another run, the "Car setups" link); opening it shows the sheet and the run lines.

Setup files (2026-12-01, the import's reader): a driven setup that reads the same as one of the game's `.svm` files
takes its name, shown with a file icon in soft text: a "Setup file" column in the car's table (only when the car has
a file), first in a setup page's facts line, and after the rule on the session card's row. Under the car's table a
"Setup files" block lists the car's files (file, the game's folder, saved, runs driven or "Not driven"). A file row
opens the file in the sheet and has the Compare tick, the two ticks shared with the driven setups (built
2026-12-01, captures in `.impeccable/review/setups/files/`): a file's head is its name over "Setup file, folder,
saved date"; its ranges come from the car's driven setups, and a setting none of them has shows with no meter. A
table row with a name is no taller than one without (measured: 33px). In a comparison the name
has a line of its own in the column head, kept on both heads (measured: both 55.7px, the name whole at 129px).
Captures in `.impeccable/review/setups/import/` and `.impeccable/review/setups/names/`.

Driver, 2026-12-01, on the session page's card: "the font is too small for the setup page", then "keep the 12px but
maybe a little more padding": rows are 28px (were 24px), text stays 12px. And: "the card is not the same as the rest
of the app in terms of padding alignements": the session's Setup card is the standard section card like its
neighbours (measured: 24px padding, heading at the same x and y as Laps and Classification); compact stays on the
car pages. Captures in `.impeccable/review/setups/font/`.

Driver, 2026-12-01: "Don't ellipsis the label for the setup screen". Neither a setting's name nor a value is ever
cut; the comparison head gives way instead.

Driver, 2026-12-01, on the session page: "the setup should not be section as a whole but can be in the race strategy,
as a button, same for the quali it would make sense there". The session card is gone: a secondary "View setup" in
the debrief's side pane opens the setup in a dialog (up to 1440px wide, the body scrolling inside), beside "View full
strategy" in a race, under a small "Setup" block (fixed or open, the setup's name) in qualifying and practice. And:
"we have too much value there for the fixed setup race vs a open setup one", "trim it on the car's setups page too, in
fixed we should what can be modified by default and with the toggle we can see the whole setup": a fixed setup hides
what its session locked, as it hides what the car cannot change; "All settings" shows the whole setup; two fixed setups
that differ only in locked settings say how many differ instead of reading the same. Captures in
`.impeccable/review/setups/debrief/`.

Driver, 2026-12-01: "tyre compound should use our tire indicator, car be 4 dots too, front and rear is not ok for the
setup", "the 4 tire can be square to remove the label", then "instead of dots use the tire indicator in the setup
compound": the Compound row is a 2x2 square of the lap table's own lettered indicator per setup (front on top), each
wheel's whole label on hover; the one 48px row of the sheet.

Driver, 2026-12-01, on the session sheet: "the top speed per gear is cool info but not a setup per say?": the gears'
top speeds left the setting groups; then, 2026-12-02, "remove the top speed per gear in the setup for now, we will
check where we put it if we do": no setup page shows them (sheet, comparison, builder); the server keeps them. "tyre
compound should use our tire indicator", "duplicates of compounds?": the axle compound readouts never show beside the
per-wheel square.

Driver, 2026-12-01, on two Spa setups with "Differences only": "in the compare setup it's impossible to see clearly
whats is different without really go row by row". The comparison pairs the values, not the setups: per position A's
value, an arrow, B's value and the steps between them ("F 5.3 → 5.0 cm −3"), the unit once; a differing pair bright,
an equal pair in a differing row stepped down, a row that reads the same quiet; one neutral accent (`lmu-info`) for
the dot, the arrow and the count, never green or red. The heads are "A" and "B" tags before each setup's name and
facts, side by side over the sheet. Meter kept per value, 12px text in 28px rows, nothing cut, two panes. And
"Match on recorded settings": a file names a driven setup when every recorded setting reads the same; beside it, a
setting the recording does not carry reads "not recorded" on the driven side, never a difference. BEFORE and AFTER
captures and measurements in `.impeccable/review/setups/compare/`.

Setup builder (built 2026-12-02, first version; the look in DESIGN.md "Setup Builder", captures and measurements in
`.impeccable/review/setups/builder/`). The direction contract above ("refuses sliders, steppers and any control") is
the sheet's and stays so: the builder is its own surface (`setups/builder/`, `/car/:id/setups/edit?setup=<slot>` and
`/car/:id/setups/new`), reached by "Edit" on any one setup or by "New setup", for a car the data package has a setup
definition for. The driver's decisions (2026-12-01): a copy of an existing setup, the sheet made editable with a stepper on each value and the change in the
comparison's language, every car the package defines, a saved start saved over or as new, a driven or file start
always as new, Symmetric linked by default, a setting the start lacks at the car's default and marked. The load was
first kept from the start; 2026-12-02 reversed it ("the fuel can be changed for a setup"): fuel, virtual energy,
step like any setting, and editable per-run rows read in the normal colours (the quiet tier read as disabled), never
marked. The planned pit stops and each stop's fuel left the builder the same day ("the stop fuel i cannot see them in
the game, even the planned pit stop"): never a builder row; on the sheet only with "All settings", never a difference. Tyre compounds (2026-12-02, "the tyre dropdowns should stay in a square and on
click we see the values"): the Compound row is the sheet's 2x2 square, each tyre's indicator the trigger of its
axle's package list; with no list for the car, the start's square is kept as a readout. No upshift rows: no setup file writes them. Driver, 2026-12-02: < and > side by side after the
value (as the game's garage), a changed row shows the value now and the signed count only, the start in the hover,
and the count is the row's reset (no separate reset button). Upgrades (2026-12-02): one compact shared Select per
upgrade type that changes a range or a label the builder shows, in a wrapping row under the identity, opened on
the level the start fits, never saved with the setup. Not in this version: the shipped ranges file, learning a
definition from telemetry, Export.

Flow (2026-12-02; first "the flow is weird to see/edit setup from the car page … we should streamline these UX
flow", then, on the first build: "the save a copy should be a edit, we have the section to make the save in another
name/override, the track is duplicated. it seems like all this flow is patched together and not planned together"):
one idea, a setup has an identity (name, track, session and conditions tags, note, fixed or open) and values, and the
builder edits both. The car's Setups card keeps its three areas, My setups (New setup, Edit), Driven and Game files,
compare across all three. One verb in: "New setup", or "Edit" on any one setup's sheet (and on My setups' rows). One
of the driver's setups opens as it is; a driven setup opens on its values and track, named "Spa, 30 Nov" and marked
"based on" it (a fixed session's setup opens fixed: "if we edit a fixed setup we can only edit the fixed setup
values"); a game file opens on its values, named after it, on the track a new setup starts on (the car's last-driven
circuit: "default to a track but should be able to change the track"). Driven setups and files never change. The
identity sits in the builder's heading, always in view: Name, Track (the only track control, also the layout the
definition is read on), Session, Conditions and Rule in one row, the note one line under it. One way out: "Save"
overwrites one of the driver's setups (identity and values in one PUT; "Save as new" keeps another) or creates one
from a new or based-on setup; no form, no confirmation, a refusal in the server's words beside the buttons. Gone:
"Save a copy", "Duplicate", "Edit details", the save form and the second track dropdown. The sheet keeps Edit and,
on the driver's setups, Delete.

## Unresolved

- Setting names and groups are the app's own, and stay so: the garage pages will be the app's own too (driver,
  2026-12-01). A car's positions and labels come from three levels (see the plan).
- Settled: a setting only a file has (the LMP2 file's front third spring, which the telemetry does not carry) reads
  "not recorded" on the driven side and never stops a match (driver, 2026-12-01: "Match on recorded settings").
- A name for a setup: the telemetry carries none; a setup has one only when it reads the same as a setup file. Two
  unnamed setups driven on one circuit the same day still cannot be told apart in the car's table.
- Settled: the hairline range meter stays (driver, 2026-12-01, on the meter on/off crops: "Keep the meter").
