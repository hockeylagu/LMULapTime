---
version: 1
slug: "src-components-cars"
primary_target: "src/components/cars"
related_targets: ["src/components/cars/CarsPage.tsx"]
---

# Cars list (`/cars`)

## Scope and mode

The car list page, Operate mode. Inherits the app's design system (DESIGN.md) unchanged. The car page (`/car/:id`), showroom and setups are later surfaces with their own decisions ([plan](../../docs/plans/README.md#cars-and-setups-on-hold)).

## Audience and job

The driver, after sessions, at the desk. First job (driver, 2026-12-01): see their driving by car and class. Second: find a car and open it. Usage (laps, km) leads on each car; pace lives in the chart and later on the car page.

## Content and states

- Every car of the game, grouped by class, filtered by the site's class selector.
- Driven cars first with their numbers; undriven cars after them in the same class, quieter, with no numbers.
- Cards and list views behind the session list's own toggle.
- Picture slot: the brand logo until the package ships pictures.
- Loading, error with retry, no sessions yet, a class with no benchmarked sessions.

## Direction contract

THESIS: the page answers "where did my driving go, and is it getting faster" before it lists anything. It refuses the catalogue of equal cards with a strip of totals above.

OWN-WORLD: the pit wall as it stands: `lmu-card` panels on `lmu-bg`, hairlines, mono readouts under 10px caps labels. Class hues only on class marks and chart lines. No new colour, face or shadow.

STORY: the driver sees which class is closing on the benchmark, which cars and circuits took the laps, then opens a car.

FIRST VIEWPORT: title row with sort, the cards/list toggle and the class selector. Below, a two-thirds panel "Gap to benchmark over time", one line per class, latest gap per class under it in large mono; a one-third column with Laps by class and Strongest and weakest circuits (the driver replaced the first build's most used cars / circuits lists: a dashboard repeat, and a car ranking is empty in a one-car class). Then the first class heading with its totals and the first row of four picture cards.

FORM: the driver's own mix of dealt structures 2 (top) and 4 (cars as picture cards), plus a list view; seed: none (unavailable).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- The picture on the list is an outline SVG of the car, muted (driver, 2026-12-01); the full-detail PNG is for the
  car page, to be judged there. Open: the outline's view (side or three-quarter), aspect and stroke role.
- Whether the card links to the car page or stays inert until that page exists.
- Whether the chart's period (all, year, 3 months, month, week) should also filter the panels and the cars' totals.

## Built 2026-12-01

The panel is titled "Benchmark pace over time" and uses the site's notation (102.2% of the benchmark lap), not a
"+2.2% gap". Finish review fixes applied: each car's best pace (the request's "lap time"), a class's line ending on
its last rated day, a line sample beside each class badge (dashed for LMP2 ELMS), the best day as a button to its
session, one totals line when one class is selected, a steady height under the chart.

Driver's review the same day: title "Cars" with no count; a class heading is its badge alone (size md); the list is
one table in one panel with a row per class and a laps bar per car in the class colour; each car carries its pace
level and its records. Top row: both sides end flush (the plot absorbs the difference); the class split's bars are
neutral, since the badge carries the class hue; pace colours stay on the circuits card's percentages. The two right panels share one row system (24px header line, six 28px rows, 64px badge
column, classes most driven first) and split the column equally; a Laps by class row selects its class. The top row
keeps one height in every class, and a class level's pace badge sits under its figure ("Competitive" did not fit
beside it in a 139px column).
