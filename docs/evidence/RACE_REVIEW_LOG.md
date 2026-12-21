# Race review log

Written by the `race-review` skill (`.claude/skills/race-review/SKILL.md`). Newest first. Error = predicted − actual,
in % of the lap's actual use; negative = underprediction (car runs short).

## 2026-12-21 — LMP3, Fuji Chicane (Ginetta G61-LT-P325 Evo)

**Session**: qualifying `95Q1`, race `2026_12_21_13_24_56-88R1` (20 min, dry, LMP3 only, 19 cars, grid 7 → 6, 13 laps).
No stop. Capture `d44daf06` (verified). Model version 32. The radio session's two incident-call fixes from the
Indianapolis 12-20 review were in the working tree, uncommitted; which code the app server ran is not recorded.

| # | Box | Result |
|---|---|---|
| 1 | Fuel/VE per lap | OK: fuel median +1.1 % (8 of 11 eligible); one lap under −2 % (lap 4, −2.4 %), not a run |
| 2 | Laps | OK: 13 planned, 13 run; the total held from the green to the flag (no change) |
| 3 | Start load | OK: 0.84 lap at the flag against a 0.46 reserve; need 29 = set 29 |
| 4 | Formation lap | OK: 0.47 L = 0.23 lap |
| 5 | Stops | n/a: no stop |
| 6 | Tyre wear | OK: worst tread 0.953 at the flag against 0.962 planned (−1.0 point); fronts wore 17–24 % more than the model per lap (FL 0.0031 against 0.0025), rears on it |
| 7 | Incidents | Contact on lap 13 (97.36, +0.8 s on the best); lap 7 invalid; 3.5 s of wheel slip, mostly RR wheelspin (5) |
| 8 | Weather | n/a: dry |
| 9 | Data | OK: verified; the garage had race length, leader pace, lap time (97.72) and measured use |
| 10 | Forecast bias | OK: Ginetta at Fuji +0.4 % (12-15), +1.1 % (12-21): same sign, both within ±1.5 % |
| 11 | Result | 7 → 11 on the start lap (113.8 s), 10, 8, 7 by lap 4, 6 by lap 6, 5 on laps 8–10, passed on lap 11 (gap behind 0.06 s), 6 at the flag |
| 12 | Traffic | OK: laps 2 and 3 flagged (gaps 2.0–2.2 s ahead), about 2.6 s against the clean median (97.1) |
| 13 | Driving | Best 96.546 against the class best 95.100 (+1.45 s), theoretical 96.353, consistency 99.6; qualifying 96.693 against the pole 95.893 (+0.80 s); PB here 96.363 (12-15) not beaten. Takeaway: the start (four places on lap 1) |
| 14 | App output | Not opened |
| 15 | Deployment | n/a: no battery |
| 16 | Last change | OK, not verified: no "clear" followed by the same car's "car off" (three clears, 2.2–7.6 s after their calls), and no green said for the five yellows called; consistent with the radio session's fixes, but whether the server ran them is not recorded |
| 17 | Radio | OK: 19 calls, all spoken, no burst; the two Turn 12 stopped-car calls (201.8, 301.2) were different cars |

**Findings**: nothing to fix. The +1.1 % fuel median and the front wear above the model are one race each.

**Changed**: nothing.

## 2026-12-20 — GT3, Indianapolis (Ferrari 296 LMGT3)

**Session**: qualifying `88Q1`, race `2026_12_20_16_39_27-64R1` (60 min, dry, Hypercar, LMP2, LMP3 and GT3, 50 cars,
class grid 20 → 18, overall 36th, 41 laps). One stop (lap 29, no tyres). Capture `cc04e0b6` (verified). Model version 32.

| # | Box | Result |
|---|---|---|
| 1 | Fuel/VE per lap | OK: fuel median +0.2 %, VE +0.4 % (24 of 35 eligible) |
| 2 | Laps | Miss (lap edge, garage pace): 42 planned, 41 run. The total went 43 → 42 at the green (the leader's lap start read 190.9 then 181.5), 42 → 40 → 41 on laps 2–3 as the Hypercar leader's laps (76.5–76.8 s) replaced its pole, then 41 → 42 → 41 for 10.8 s twice (885 s, 2192 s); 41 from lap 3 to the flag |
| 3 | Start load | OK: VE 0.76 lap at the flag against a 0.52 reserve, fuel 1.07 laps; garage need 100 = set 100 (a stop race) |
| 4 | Formation lap | OK: VE unchanged; fuel 1.04 L = 0.45 lap, over `formationLapUse` (0.25) but fuel was not the limit |
| 5 | Stops | OK: 1 planned, 1 made; the pit lap moved 28 → 29 on lap 2 and held; 16 s stopped against 16.0 s planned; laps left and the load (43 %) held from pit entry; lane loss 42.8 s measured and stored (the first at this layout in GT3; the plan used the 30 s default) |
| 6 | Tyre wear | OK (safe side): no change at the stop; fronts within 1–7 % of the model, rears wore 15–19 % less than forecast (RL +0.0015, RR +0.0012 a lap) |
| 7 | Incidents | Contact laps 2, 4 and 11 (lap 11 101.7 s, +14.5 s and 6 places); 4.9 s of wheel slip in all, mostly RR wheelspin (14) |
| 8 | Weather | n/a: dry |
| 9 | Data | OK: verified, forecasts measured; the garage had race length, leader pace, lap time (86.05), measured use and fuel cap |
| 10 | Forecast bias | OK: Ferrari at Indianapolis −0.8 % (qualifying), +0.2 % (race): no same sign |
| 11 | Result | Class 20 → 18; overall 41 → 39 by lap 2, 37 by lap 10, 43 after the lap 11 contact, 39 by lap 17, 36 from lap 38 |
| 12 | Traffic | OK: laps 5, 6, 13, 14, 26, 27, 35 flagged, about 8.4 s against the clean median (87.2) |
| 13 | Driving | Best 86.324 against the class best 84.430 (+1.89 s), theoretical 86.014, consistency 99.5; qualifying 85.870 against the pole 84.151 (+1.72 s, P20); PB here 85.823 (12-16) not beaten. Takeaways: lap 11 contact (−6 places) and the start (lap 1 103.9 s) |
| 14 | App output | Not opened |
| 15 | Deployment | n/a: GT3, no battery |
| 16 | Last change | n/a: the 12-17 review changed nothing |
| 17 | Radio | Miss (bursts): 138 calls, 133 spoken. Three calls within 1.2–1.4 s twice: 3073.6 "Turn 14. Slow car, right." / "Yellow, sector 1." / "Turn 14 clear." (late), and 3455.8 "Turn 4. Slow car, right. In your path." / "Turn 4 clear." (late) / "Turn 4. Car off right." (the clear as the car left the road, then its own car-off, now spoken). "P2 behind" 70 times (traffic 79 of 138), right (driver: they were there and passing) |

**Findings**: nothing in the plan to fix: the lap count settled on lap 3 and the stop ran as planned. The garage's
one lap over is race pace again (86.05 planned against 87.1 average with the start and the contact laps).

**Changed** (by the radio session, `shared/domain/live/radio/field/incidentCalls.ts`, uncommitted on 12-21): a sector's
green is said only while the nearest car that slowed or went off under its yellow is ahead within 15 s (greens at 2050,
3334, 3430 go); a car still slow near a called spot holds it after it leaves the track, so no "clear" then its own
"car off" (3455.8).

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
- The garage plans on the clean lap: Daytona Dec 14 (24 for 23) and Indianapolis Dec 20 (42 for 41, 86.05
  against an 87.1 average) ran one lap fewer, a lap of extra load (the driver's choice: finish over a light car).
- Verify v29 holds stop cost and box energy through a stop (Fuji Dec 4 had 624 flips in one leader lap).
  Check v31 lane loss on a layout's first stop. During repair, check when laps left fall and that the
  leader's flag estimate adds no extra stop. Compare damage pace and repair estimates with actual loss.
- Check whether late pit requests were deliberate. Tyres selected after service began at Daytona were not fitted.

### Conditions, driving and radio

- Separate used qualifying sets from new race sets (Bahrain Nov 21 predicted 77%, finished 93.5%).
  Spa wear differed by about three points twice, then −0.6. Check incident laps trigger no tyre warning.
  Indianapolis Dec 20: rears wore 15–19 % less than forecast (safe side); recheck at the next Ferrari race there.
  Fuji Dec 21 (Ginetta): fronts wore 17–24 % more than forecast, tread at the flag 1 point under the plan.
- Check grid forecast timing against green, including false rain and missed starts. Road Atlanta race 2
  went from Damp to Slightly wet seconds after the driver boxed. Keep crossover thresholds until multiple
  races agree. Confirm grip levels 0 and 1.
- Check for traffic assigned after a lockup when a car closes from behind (Spa Nov 25 and 26).
  Investigate a third occurrence before changing classification. Bump `DB_PARSER_VERSION` for a rule change.
  Revisit Le Mans pace, Spa and Road Atlanta S2, front lockups, starts and contact losses.
- Keep the call volume the driver liked at wet Road Atlanta. Check missed passes, interrupted warnings,
  repeated queues, bursts, expired off-road calls and same-car repeats after a clear. The one-second hold
  prevented repeats at Le Mans. Check first-lap damage, pit-lane and last-lap suppression, and repair wording.
  A clear as the car leaves the road, then that car's own "car off": Le Mans Dec 16 (expired), Indianapolis
  Dec 20 (spoken, with the slow-car call: three calls in 1.4 s). Multiclass traffic: "P2 behind" 70 times in
  60 min at Indianapolis Dec 20 was right (driver: they were there and passing); not a burst to cut.
  See [radio checks](../plans/proposed/LIVE_VOICE_CALLS.md#open).

### Capture integrity

- Check empty or fragmented starts (Barcelona Nov 24 had four recordings in 17 s). A second server
  recorded duplicates despite a port conflict at Road Atlanta. If repeated, check whether deleted,
  unlinked captures still compete for XML ownership in `reconcile.ts`.
