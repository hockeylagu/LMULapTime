---
version: 1
slug: "src-components-car-detail"
primary_target: "src/components/car-detail"
related_targets: ["src/components/cars"]
---

# Car page (`/car/:id`)

## Scope and mode

One car of the game with the driver's numbers in it, Operate mode. Inherits the app's design system (DESIGN.md)
unchanged. The 3D showroom and the setups are later surfaces ([plan](../../docs/plans/README.md#cars-and-setups-on-hold)).

## Audience and job

The driver, after sessions, at the desk. Main job (driver, 2026-12-01): **circuit by circuit** — how I do in this car
on each circuit. Each circuit row compares against the benchmark and against **my class best** there (the driver's
best lap on that circuit in any car of the class), so the page shows where this car is the fastest one and where
another car is. One page per model: seasons of a model are one car.

## Content and states

- Header: picture slot (the brand logo until the package ships pictures), model, class badge, the car's totals
  (sessions, laps, km, last driven), its pace level and the circuits where it holds the class best.
- Facts: only what the package states for the car, a missing fact shows no row; no history text.
- A small benchmark-pace-over-time chart for this car alone (by date or by session, the list's chart), with the
  twelve latest sessions in the car beside it; the two cards end flush.
- The circuits table: one row per layout driven in the car, every column sortable. Circuit (short name, link to its
  track page on the car's class), best lap (link to its session, gold where it is the class best), benchmark pace,
  the gap to my class best, then the car that holds it as a link to its page ("Your best" when this car does), laps,
  sessions, last driven.
- States: loading, error with retry, car not found, a car never driven (header and facts, then one message), a car
  with laps but no rated lap (no chart line, dashes in the pace column).

## Direction contract

THESIS: the page answers "where is this car strong for me, and where does another car of the class beat it" before it
shows the car. It refuses the spec-sheet page with the driver's numbers as an afterthought.

OWN-WORLD: the pit wall as it stands: `SectionCard` panels on `lmu-bg`, hairlines, mono readouts under 10px caps
labels, pace colours only on pace figures, gold only for a best. No new colour, face or shadow.

STORY: the driver opens a car from the list, sees whether it is getting faster, reads down the circuits, and opens the
circuit or the session where the gap is.

FIRST VIEWPORT: back link to Cars; the header card with the car's totals; below it the pace chart (two thirds) with
the latest sessions (one third); then the circuits table starts.

FORM: the track page's shape turned around (a circuit page lists cars; a car page lists circuits), so the two read as
a pair. seed: none (pinned) — "Inherits the app's design system (DESIGN.md) unchanged", and the driver's job of
2026-12-01, circuit by circuit.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict and DESIGN.md.

## Unresolved

- The full-detail picture of the car (package, exporter work) and where it sits in the header.
- Which facts the package will state beyond dimensions, steering and hybrid power.
- Whether the circuits table needs a dry/wet split (not asked for: the driver chose the class-best comparison only).

## Built

2026-12-01, finish review passed after three fixes (gap and holder as two columns, the header's pace figure at one
height, the circuits card compact like the two above it). Left to the driver from that review: whether the header
repeats the pace level the chart already shows, and whether a one-car class keeps the class-best columns.
