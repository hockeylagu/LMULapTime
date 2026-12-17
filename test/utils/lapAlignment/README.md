# Lap comparison safety net

Regression harness for the lap comparison pipeline (telemetry channels, corner analysis,
map ghost / pedal markers / corner flags, corner consistency), run on real laps.

| File | Role |
|---|---|
| `lapPairFixture.ts` | Loads the fixtures and runs the same client pipeline the replay inspector runs |
| `lapAlignmentGolden.test.ts` | Characterization snapshot: **every** change in output shows up as a diff |
| `lapAlignmentInvariants.test.ts` | Checks I0–I7 below |

Run `npm test -- test/utils/lapAlignment` with `LMU_PERSONAL_FIXTURES` pointing to a private
root containing `replays/*.json` and `__snapshots__/`. Keep both out of Git. The private suites
skip without these fixtures. Synthetic alignment and timing tests run separately.

| Fixture | Class | Primary | Baseline | Why it is here |
|---|---|---|---|---|
| `daytona-r1-10-lap-pair` | Hypercar (Peugeot 9X8 vs Cadillac V-Series.R) | player lap 2, DuckDB 100 Hz (97.810) | Mack Pearmain lap 9, VCR (95.907) | Baseline's timing event lands 11.3 m after the line (remote timing latency); the server cuts it at the line |
| `sarthe-r1-41-lap-pair` | GT3 (Corvette vs Lexus) | player lap 4, DuckDB 100 Hz (249.940) | Richard Faber lap 3, VCR (239.249) | 13.6 km lap (5.7 m/sample); primary's timing slice starts 0.5 m **before** the line; primary is **stationary ~2 s in T5** (+10 s incident) |
| `bahrain-r1-10-lap-pair` | GT3 (BMW M4 vs Porsche 911 GT3 R) | player lap 10, DuckDB 100 Hz (120.837) | Harold Hooverson lap 4, VCR (120.301) | Small Δ (0.536 s); baseline's timing event lands 8.9 m after the line |
| `spa-r1-38-lap-pair` | GTE (Aston Vantage vs Porsche RSR-19) | player lap 3, DuckDB 100 Hz (140.067) | Gabriel Neves lap 4, VCR (140.413) | Primary **faster** (negative Δ); primary's slice starts before the line, baseline's timing event lands 14.9 m after it |

The pairs use High resolution (2 m). Fixed point budgets missed pedal events on long tracks.
The server cuts at the timing line using neighbouring samples where available. Extrapolation
is limited to 25 m. Check that an unsupported end remains marked `lineCut: 'none'`.

## Rules

- A golden snapshot diff must be explained in the commit that causes it. A refactor produces none.
  Update with `npx vitest run -u test/utils/lapAlignment`, after reviewing the diff.
- When a fix makes a known invariant violation hold, its `it.fails` fails: remove the entry
  from `KNOWN_VIOLATIONS` in the same commit.
- Never loosen an invariant tolerance to make a change pass.

## Invariants

| # | Property |
|---|---|
| I0 | Final channel Δ = official lap-time Δ (±0.02 s) |
| I1 | Segment Δs add up to the lap Δ |
| I2 | Pedal points sit where the channel crosses the threshold, and the map draws them there |
| I3 | A baseline whose recording starts 10 m past the line compares the same once the server extends it to the line |
| I4 | Swapping the laps flips the Δ sign |
| I5 | Halving the resolution with the server downsampler keeps pedal points within one sample |
| I6 | Samples recorded before the S/F line change nothing |
| I7 | Corner flags don't move when a comparison lap is added |

## Manual checks

- Load the Daytona and Le Mans pairs above. Check ghost alignment at the line, first and last
  segment deltas and the final delta against official lap times. Compare Daytona T4 and Mulsanne
  chicane brake markers with the pedal trace. Toggle comparison and check corner flags stay put.
- Repeat Le Mans with a cross-session baseline (R1 27, Andrzej Nycz, lap 4) to exercise the selector.
- Switch between Standard (4 m), High (2 m) and Full Raw. Scrub and pan at Full Raw on Le Mans.
