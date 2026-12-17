# Race review log

Written by the `race-review` skill (`.claude/skills/race-review/SKILL.md`). Newest first. Error = predicted − actual,
in % of the lap's actual use; negative = underprediction (car runs short).

## 2026-12-16 — GTE, Le Mans (Corvette C8.R GTE)

**Session**: qualifying `95Q1`, race `2026_12_16_14_29_53-92R1` (20 min, dry, GTE only, 20 cars, grid 7 → 11, 6 laps).
No stop. Capture `1f2357c8` (verified), replay `Circuit de la Sarthe R1 55.Vcr` and native DuckDB linked. Model version 31.
The Indianapolis GT3 race the same day (`2026_12_16_13_40_28-72R1`) is not reviewed here.

| # | Box | Result |
|---|---|---|
| 1 | Fuel/VE per lap | OK: laps 3–4 measured +1.1 / −0.7 %; lap 2 on the game's 8.42 (+29.5 %, excluded) |
| 2 | Laps | OK: 6 planned, 6 run; the total held from the green to the flag (no change) |
| 3 | Start load | Miss (Mechanism): 2.39 laps at the flag against a 0.19 reserve; the garage needed 55 on the game's 8.46 L/lap against 6.50 raced, the driver set 54 |
| 4 | Formation lap | OK: 0.73 L = 0.11 lap |
| 5 | Stops | n/a: no stop |
| 6 | Tyre wear | n/a: no wear model for the Corvette here |
| 7 | Incidents | Lap 5 invalid (250.6, +11 s on the best); lap 2 sector 3 +8 s (flagged traffic); slip events on laps 1–2 (FL 0.72 s lockup, rears 0.62 s) |
| 8 | Weather | n/a: dry |
| 9 | Data | Miss (Mechanism): the garage had no use per lap: qualifying's only flying lap (lap 2, 239.848) crossed the line after the clock ran out (game phase 8 from 450 s), and `followLaps` leaves out every lap not run under phase 5 or 9; the earlier Le Mans GTE races (August) predate the live captures |
| 10 | Forecast bias | n/a: first Corvette race here with forecasts |
| 11 | Result | 7 → 8 on lap 1, 10 on lap 2 (sector 3), 9 on lap 4, 12 on lap 5 (invalid lap), 11 at the flag |
| 12 | Traffic | OK: lap 2 flagged (gaps 1.8 s ahead, 2.1 s behind); the field in 1–2 s gaps to lap 4 |
| 13 | Driving | Best 239.351 (PB here, was 239.77 in practice) against the class best 235.121 (+4.2 s), theoretical 239.245, consistency 99.7; qualifying 239.848 against the pole 236.188 (+3.7 s). Takeaways: lap 5 (+11 s, invalid) and lap 2 sector 3 (+8 s) |
| 14 | App output | Not opened |
| 15 | Deployment | n/a: no battery |
| 16 | Last change | n/a: the Fuji review changed nothing; the 12-10 clear hold acted (3 clears, none doubled) |
| 17 | Radio | OK: 31 calls, 25 spoken, 6 car-off calls expired (P2, off the road); each clear (Michelin twice, Dunlop) came 2–6 s after its slow-car call as the car went off, and that car's own "car off" then expired unheard |

**Findings**: one mechanism, two boxes (3, 9): a qualifying or practice lap that ends after the clock runs out is a
full flying lap, but the meter drops it. With a 7-minute qualifying at Le Mans that was the only lap, so the race
started on the game's +30 % estimate (about 13 L more than needed).

**Changed**: `followLaps` (`shared/domain/live/liveStrategyTracker.ts`) counts laps under the checkered phase (8) like
green ones; `LIVE_MODEL_VERSION` 31 → 32. Test: the lap ending after the clock is measured
(`test/domain/live/liveStrategyTracker.test.ts`). Expected next time: the race garage on the qualifying lap's use (about
6.5 L/lap here), need ≈ 42 L instead of 55.

**Watch list** — recheck at each review. The observations below span October–December 2026.
Keep the latest scorecard and carry unresolved items forward. Earlier scorecards are in Git.

### Plan and fuel

- Check v32 after a timed-out qualifying lap. Compare garage source, actual load, planned laps and flag reserve.
  Separate driver overrides (Fuji +4% on Dec 4) from forecast errors and session-start placeholders.
- Watch v30 history versus game estimates, especially after a crash, a car change within a class or a
  session transition. Verify the layout and car. A wet garage without wet event laps used a dry estimate.
- Practice and qualifying use ran high against race use at Spa, Road Atlanta and Fuji (+1% on Dec 15).
  Rounding left 0.3–0.5 lap extra in several races, but Le Mans ran 0.13 lap short on Nov 24.
  Keep the reserve unchanged. Watch fuel lag as the track dries (+2% late at Le Mans on Nov 10).
- Check whether formation fuel is covered by the ratio (Fuji Dec 3 needed 0.86 versus 0.84).
  The garage can miss the actual setting before grid departure. Keeping the checklist up on the grid is deferred.
- Exercise save-to-finish at the 10% limit without a box call. Recheck the lowest-two-of-five meter.
  At the next hybrid race compare deployment advice with the driver's actual changes.

### Lap count and stops

- Near a lap boundary the estimate flipped in nine races. At Daytona on Dec 10 the first leader
  crossing reading moved 0.7–1.1 s. Replay settled crossings and isolate start, traffic and incident
  laps in the pace median before changing rules. Check v28 within 1% of another lap. Fuji Dec 5 and
  Watkins Glen Short Dec 9 carried an extra lap and finished with 1.72 and 1.98 laps left.
- For faster-class leaders compare pole, slow start, actual pace and flag margin against the garage
  estimate. Barcelona Nov 12 ran one more lap than planned. Daytona Dec 10 held at 24.
- Verify v29 holds stop cost and box energy through a stop (Fuji Dec 4 had 624 flips in one leader lap).
  Check v31 lane loss on a layout's first stop. During repair, check when laps left fall and that the
  leader's flag estimate adds no extra stop. Compare damage pace and repair estimates with actual loss.
- Check whether late pit requests were deliberate. Tyres selected after service began at Daytona were not fitted.

### Conditions, driving and radio

- Separate used qualifying sets from new race sets (Bahrain Nov 21 predicted 77%, finished 93.5%).
  Spa wear differed by about three points twice, then −0.6. Check incident laps trigger no tyre warning.
- Check grid forecast timing against green, including false rain and missed starts. Road Atlanta race 2
  went from Damp to Slightly wet seconds after the driver boxed. Keep crossover thresholds until multiple
  races agree. Confirm grip levels 0 and 1.
- Check for traffic assigned after a lockup when a car closes from behind (Spa Nov 25 and 26).
  Investigate a third occurrence before changing classification. Bump `DB_PARSER_VERSION` for a rule change.
  Revisit Le Mans pace, Spa and Road Atlanta S2, front lockups, starts and contact losses.
- Keep the call volume the driver liked at wet Road Atlanta. Check missed passes, interrupted warnings,
  repeated queues, bursts, expired off-road calls and same-car repeats after a clear. The one-second hold
  prevented repeats at Le Mans. Check first-lap damage, pit-lane and last-lap suppression, and repair wording.
  See [radio checks](../plans/proposed/LIVE_VOICE_CALLS.md#open).

### Capture integrity

- Check empty or fragmented starts (Barcelona Nov 24 had four recordings in 17 s). A second server
  recorded duplicates despite a port conflict at Road Atlanta. If repeated, check whether deleted,
  unlinked captures still compete for XML ownership in `reconcile.ts`.
