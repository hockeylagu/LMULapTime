# Race review log

Written by the `race-review` skill (`.claude/skills/race-review/SKILL.md`). Newest first. Error = predicted − actual,
in % of the lap's actual use; negative = underprediction (car runs short).

## 2026-12-17 — GTE, Le Mans (Corvette C8.R GTE), third race of the evening

**Session**: qualifying `05Q1`, race `2026_12_17_23_19_26-20R1` (20 min, dry, GTE only, 20 cars, class grid 3 → 2,
6 laps). No stop. Capture `f82fa668` (verified). Model version 32. The other 12-16/12-17 races (Indianapolis GT3, and
Le Mans in the Ferrari and the Corvette: `94R1`, `36R1`, `74R1`, `57R1`) are not reviewed.

| # | Box | Result |
|---|---|---|
| 1 | Fuel/VE per lap | OK: fuel median −0.2 % (3 of 3 eligible), none under −2 % |
| 2 | Laps | Miss (lap edge): 6 planned, 6 run; the total went 6 → 7 → 5 → 6 within 0.2 s at 661.8 s, at the class leader's line crossing 6 s ahead of the player (one reading showed a pit on lap 6, need 34/8); no call came of it |
| 3 | Start load | OK: 0.61 lap at the flag against a 0.19 reserve; need 42 on the measured 6.49 L/lap, set 43 (0.15 lap the driver's) |
| 4 | Formation lap | OK: 0.98 L = 0.15 lap |
| 5 | Stops | n/a: no stop |
| 6 | Tyre wear | n/a: no wear model for the Corvette here |
| 7 | Incidents | None: three short FR lockups (0.36 s in all); laps 1 and 5 invalid (lap 5 238.22, +0.4 s on the best) |
| 8 | Weather | n/a: dry |
| 9 | Data | OK: verified; the garage had race length, lap time (234.09) and the qualifying lap's use (6.49 measured) |
| 10 | Forecast bias | n/a: second Corvette race here with forecasts (+1.1 / −0.2 % medians) |
| 11 | Result | Class 3 to lap 3, 2 from lap 4 to the flag (gap ahead 1.7 → 13.1 s by lap 5) |
| 12 | Traffic | OK: none flagged; gaps 1.2–4.2 s |
| 13 | Driving | Best 237.798 against the class best 234.407 (+3.4 s), theoretical 237.735, consistency 99.9; qualifying 237.471 (PB here) against the pole 233.590 (+3.9 s). Takeaway: the gap to the front is pace, not mistakes (laps 2–5 within 0.5 s) |
| 14 | App output | Not opened; the XML has lap 6 without a time (5 timed laps of 6 run) |
| 15 | Deployment | n/a: no battery |
| 16 | Last change | OK: qualifying again ran out mid-lap (phase 8 from 450 s); v32 measured that lap (6.49 L at 510.2 s) and the race garage planned 42 L where 12-16 asked for 55 |
| 17 | Radio | OK: 12 calls, all spoken, no burst; the two sector 2 yellows got no green as the player had left the sector (by rule) |

**Findings**: no new miss. The lap-edge flicker is the known watch-list item (tenth race).

**Changed**: nothing.

**Watch list** — recheck at each review. The observations below span October–December 2026.
Keep the latest scorecard and carry unresolved items forward. Earlier scorecards are in Git.

### Plan and fuel

- v32 measured the timed-out qualifying lap (Le Mans Dec 17: need 42 on 6.49 L/lap, 0.61 lap at the flag).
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

- Near a lap boundary the estimate flipped in ten races (Le Mans Dec 17: 6 → 7 → 5 → 6 in 0.2 s at the
  class leader's crossing, one reading with a lap-6 stop). At Daytona on Dec 10 the first leader
  crossing reading moved 0.7–1.1 s. Replay settled crossings and isolate start, traffic and incident
  laps in the pace median before changing rules. Check v28 within 1% of another lap. Fuji Dec 5 and
  Watkins Glen Short Dec 9 carried an extra lap and finished with 1.72 and 1.98 laps left.
  Cause traced Dec 17 (all 57 race captures): at the edge, the extra lap asks for a stop, the leader is then taken
  to stop too and loses that lap, so no stop, so the lap comes back. Seen at Le Mans Dec 17 twice (0.2 s; 5 s of
  6 ↔ 7 with a lap-6 pit shown), no call. A hold within 0.01 lap of the edge only narrows it; ending it needs the
  leader's stop assumed only when the leader needs one too. Not changed: rare, short, no call yet. Watkins Glen GP
  Dec 8 "Set 54." came on a 10 s 33 → 34 wobble (pace, not this loop).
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
