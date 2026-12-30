# Race review log

Written by the `race-review` skill (`.claude/skills/race-review/SKILL.md`). Newest first. Error = predicted − actual,
in % of the lap's actual use; negative = underprediction (car runs short).

## 2026-12-30 — GT3, Road Atlanta (BMW M4)

**Session**: qualifying `14_04_17-30Q1`, race `2026_12_30_14_40_17-54R1` (30 min, dry, 17 °C, 47 GT3, grid 44 → 26, 23 laps,
no stop). Captures `7ed0e1ef` and `407d50f5` (verified). Model version 34.

| # | Box | Result |
|---|---|---|
| 1 | Fuel/VE per lap | OK: fuel and VE median +0.7 % (8 of 22 eligible); laps 9–10 ran −2 to −4 % after six slow laps |
| 2 | Laps | Miss (mechanism): 23 planned, 23 run, but the total moved 22 ↔ 23 ten times from lap 3. The leader took the flag 1.1 s after the car crossed the line: a true coin flip |
| 3 | Start load | Miss (safe side): 1.98 laps of VE at the flag against a 0.54 reserve. The practice and qualifying rate (2.48 against 2.40 driven, 0.7 lap) and 60 set for the 59 needed (0.4 lap) |
| 4 | Formation lap | OK: 0.06 L, VE unchanged |
| 5 | Stops | n/a: none planned, none made |
| 6 | Tyre wear | Slight miss (safe side): worst tread 0.864 at the flag against 0.831 in the garage; the live projection read 0.851–0.858 from lap 8. No model for this car here yet |
| 7 | Incidents | Lap 1 contact with Hayden Sweet at Turn 7 (231 s); lap 7 wall (708 s, about 6 s); lap 16 wall (1509 s, 8 s, suspension 2 %, repair 30 s, right to stay out). Qualifying: contact on lap 2, front right puncture on lap 5 |
| 8 | Weather | n/a: dry |
| 9 | Data | OK: both verified, forecasts stored, garage had all its inputs |
| 10 | Forecast bias | Event use above race use (+3 %), as on the watch list for this track |
| 11 | Result | 44 → 26: 12 of the cars ahead retired, 7 stopped, 1 was passed on track; 2 cars from behind got by |
| 12 | Traffic | OK: laps 5, 6 and 8 flagged, 2–4 s each |
| 13 | Driving | Best 80.367 (class best 79.438, +0.93), theoretical 80.248, consistency 99.1. Clean median 80.902 against the field's 80.726: +0.18 s, of it S2 +0.25 and S1 +0.09, S3 level. Qualifying 81.739, P44 of 47, 1.4 s off the race's best lap. Takeaways: a clean qualifying lap; S2 |
| 14 | App output | OK: 23 laps and positions match the XML |
| 15 | Deployment | n/a: no battery |
| 16 | Last change | "Practice." and "Qualifying." came 0.2–0.4 s after the load, before "Pit lane open.". The remembered deployment could not act (GT3) |
| 17 | Radio | Miss: "Last lap." at 1977 s, a lap early. Every call since 12:51 is logged `locked`: a second dashboard page (the review's own preview, never clicked) answered before the driver's page. What was heard is not known |

**Findings**: "Last lap." was a lap early in 3 of 38 races (Nov 24, Dec 16, Dec 30). Here the total flipped 44 s into lap 22, for
15 s. Said only in a lap's first 30 s (or once the leader has the flag), this call would have come at the line, on the right
lap; the other two flipped at the line itself and stay. Of the two pages, the first answer to a call wins, so a page that cannot
speak hides one that does.

**Changed** (approved at the Le Mans review, finished now, v34): the deployment setting that held the battery is remembered per
car and layout, called at 60 % from a full battery, in qualifying too. Replayed on the 11 hybrid recordings: Le Mans qualifying
172 → 145 s and 195 → 169 s, both naming 40 kW instead of 20; races 284 → 258 s and 279 → 273 s; Daytona only earlier; no new false
call.

**Driver's remarks after both Road Atlanta races, and what was built (v35)**:
- "The practice call was done before the game was completely loaded": it came at 0.2 s on a clock that then jumped to 78 and 102 s.
  Practice is now named once its clock passes 20 s, or with the lane if that is open: "Practice. Pit lane open."; qualifying keeps the
  name about 30 s before.
- "The hyper green flag was slow in the Le Mans race": lap start 188.60 s, call 189.76 s (1.0 s late on Dec 29). The rule waited 1 s for the
  other classes; the player's own class is now said at once.
- "The last lap was called while the leader was on it but I was ahead": as measured. It no longer
  comes from the laps left estimate: it is said once known, the leader having the flag or running its last lap ahead of the player on
  the road. Replayed over 61 finished races: at the player's line in 59, as the leader came by in 2, never early. P2, on the next
  straight, so the budget of two P3 calls a lap cannot drop it.
- "Good data for damage calculation and pit stops": 16 repair stops since October all stood longer than the game's estimate (1–7 s,
  median 2.8), stops without a repair within about 1 s. Half the game's random repair delay (5 s) is now added to a stop with a repair.

Not changed: the first damage verdict of the Ferrari race (`13_39_32-13R1`) read 3.3 s a lap from three laps slowed by traffic; the car
then lost 0.1. "Stay out" was right anyway. Its drive-through stored 49.1 s as the GT3 pit lane loss of Road Atlanta, with
wall hits on both laps; another car's whole stop cost 27.7 s. Fixed on the driver's yes: a contact on the in-lap or out-lap leaves the stop out,
and that row was deleted (the plan uses 30 s there until a clean stop).

## 2026-12-30 — GT3, Road Atlanta (Ferrari 296), short review

**Session**: race `2026_12_30_13_39_32-13R1` (30 min, dry, grid 48 → 38, 19 laps, two repair stops and a drive-through). Capture
`cf86f8cd` (verified). Only the boxes with something to say.

- Fuel/VE OK (median +0.5 % / +0.9 %), forecasts and links OK. The race total fell 23 → 19 with the laps really lost. 6.6 laps of VE left for that reason.
- Incidents: a tangle on the formation lap (90–97 s, no damage); contact at 213 s (body 1 %, right rear suspension 7 %); hit by another
  car at 369 s (front left puncture, suspension 28 %), called 0.2 s after; wall on lap 9 (22 s, then three slow laps).
- Time in the pit lane: 67 s (33 standing), 92 s (58 standing), drive-through 32 s. The drive-through was track limits: two 1.25
  point warnings on the first two laps, then 0.5 on lap 18.
- Clean median 81.91, 40th of 43 (field 80.80); the BMW an hour later 80.90, 25th of 41. Laps 4–8 here were on a repaired car.
- Damage call: the first stop was called only as "Damage. Stop 35 seconds."; it cost 67 s in the lane. The later verdict also
  weighs the repair alone against the loss to the flag, so between the two (30 s of repair, about 60 s with the lane) "Stay out." was
  not said when staying out is the faster choice. Changed on the driver's yes: the whole stop counts unless one is planned anyway, and
  the damage percent is said and shown (driver: "i was not going to do the whole race with a yellow suspension, but at 7%"). The
  repair takes about 180 s times the suspension share, 30 s at least (16 races). Check both in the next damaged race.

## 2026-12-30 — Hypercar, Le Mans (Peugeot 9x8)

**Session**: qualifying `18Q1`, race `2026_12_30_12_34_21-30R1` (40 min, dry, 16 °C, Hypercar, LMP2 and GT3, grid 10 → 6,
12 laps, no stop). Captures `1c141fbc` and `1755f920` (verified). Model version 33.

| # | Box | Result |
|---|---|---|
| 1 | Fuel/VE per lap | OK: fuel median −0.2 %, VE 0.0 % (5 of 8 eligible) |
| 2 | Laps | OK: 12 planned, 12 run; the total held from the green to the flag |
| 3 | Start load | OK: VE 0.44 lap at the flag against a 0.22 reserve, fuel 0.55 lap |
| 4 | Formation lap | OK: 0.80 L = 0.12 lap, VE unchanged |
| 5 | Stops | n/a: none planned, none made |
| 6 | Tyre wear | Miss (second race): per-lap wear above the held-out model on every wheel (FL +18 %, FR +13 %, RL +22 %, RR +25 %). Tread at the flag 0.816 against 0.844 in the garage projection (inside 3 points); the live projection was right from lap 4 (0.819–0.825) |
| 7 | Incidents | Lap 11: four contacts with one car (2373–2381 s), no pace lost (best lap of the race). Qualifying: a wall contact on the out-lap (87 s). 5.0 s of wheel slip in the race |
| 8 | Weather | n/a: dry |
| 9 | Data | OK: both verified, forecasts stored, garage had all its inputs |
| 10 | Forecast bias | OK: inside the band in qualifying (one lap) and race |
| 11 | Result | 10 → 7 on lap 1, 4 on laps 4–5, 6–7 from lap 6 (traffic), 6 at the flag |
| 12 | Traffic | OK: laps 6 and 7 flagged, about 3 s each against the clean laps, 2.5 s of it in S1 |
| 13 | Driving | Best 210.743 against the class best 207.473 (+3.27 s), theoretical 209.588, consistency 99.6. Qualifying 209.038, a new PB by 1.2 s (P10, +3.97 s to the pole). Takeaways: Porsche Curves braking (0.7 s/lap in the debrief); track limits took laps 2, 5 and 9 |
| 14 | App output | OK: session page against the database (laps, positions, sectors, VE at the finish, radio count) |
| 15 | Deployment | Race OK: the driver went 80 → 60 → 40 kW on lap 1 before any advice was due; "Set deployment 60." at 1320 s (lap high 81 %) and "Set deployment 40." at 1544 s (lap low 24 %), both followed within 20 s. Qualifying Miss (mechanism): 120 kW from the line, first advice at 197 s with 35 % left, on screen only, and it named 20 kW; the driver took 40 at about 207 s |
| 16 | Last change | Partly: the early reading came, but late and one step too low in qualifying; not exercised in the race. No GT3-ahead call: right |
| 17 | Radio | OK: 25 of 25 said, no burst. One clear 1.8 s after its call (Daytona Chicane, 662 s) |

**Driver's remark**: in qualifying the deployment call came too late.

**Findings**: reading earlier does not work. Replayed at 60 % and 70 % charge, the charge gained against spent names 0–27 kW
at Le Mans, where 40 kW holds: a lap starts on the parts that spend. 40 kW did hold here on every lap of both days (21 laps,
−5 to +15 points a lap). A setting remembered from the last event on the same car and layout needs no measurement, so it can
be called at 60 %: 169 s in this qualifying, 145 s on Dec 29 (172 s with v33), 258 s in the Dec 29 race (283 s), 273 s in this race.
Qualifying is also silent by an earlier driver decision.

**Changed**: `fieldCalls.ts` says "Practice." or "Qualifying." as the session loads, about 30 s before "Pit lane open." (driver's
request, not a review fix). Deployment: built after the review (see above).

**Watch list** — recheck at each review. The observations below span October–December 2026.
Keep the latest scorecard and carry unresolved items forward. Earlier scorecards are in Git.

### Plan and fuel

- v32 measured the timed-out qualifying lap (Le Mans Dec 17: need 42 on 6.49 L/lap, 0.61 lap at the flag).
  Separate driver overrides (Fuji +4% on Dec 4) from forecast errors and session-start placeholders.
- Watch v30 history versus game estimates, especially after a crash, a car change within a class or a
  session transition. Verify the layout and car. A wet garage without wet event laps used a dry estimate.
- Practice and qualifying use ran high against race use at Spa, Road Atlanta and Fuji (+1% on Dec 15).
  Road Atlanta Dec 30: +3 % (BMW), 2 laps of VE left at the flag. Rounding left 0.3–0.5 lap extra in several races, but Le Mans ran 0.13 lap short on Nov 24.
  Keep the reserve unchanged. Watch fuel lag as the track dries (+2% late at Le Mans on Nov 10).
- Check whether formation fuel is covered by the ratio (Fuji Dec 3 needed 0.86 versus 0.84).
  The garage can miss the actual setting before grid departure. Keeping the checklist up on the grid is deferred.
- Exercise save-to-finish at the 10% limit without a box call. Recheck the lowest-two-of-five meter.
- Deployment (v34): the remembered setting is still to be seen live in a hybrid: spoken at 60 % in qualifying and on lap 1 of
  a race, and holding afterwards. Check advice withdrawn soon after its call ("Set deployment 60."
  at 2361 s on Dec 29; not seen on Dec 30).

### Lap count and stops

- Near a lap boundary the estimate flipped in eleven races (Road Atlanta Dec 30 with a wrong "Last lap.") (Le Mans Dec 17: 6 → 7 → 5 → 6 in 0.2 s at the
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
- Pit lane loss: two stops in a row (Watkins Glen Dec 8: 43 and 63 s) are stored too long. Repair stops (v35): check the stop stands within 2–3 s of the estimate.
- Verify v29 holds stop cost and box energy through a stop (Fuji Dec 4 had 624 flips in one leader lap).
  Check v31 lane loss on a layout's first stop. During repair, check when laps left fall and that the
  leader's flag estimate adds no extra stop. Compare damage pace and repair estimates with actual loss.
- Check whether late pit requests were deliberate. Tyres selected after service began at Daytona were not fitted.

### Conditions, driving and radio

- Separate used qualifying sets from new race sets (Bahrain Nov 21 predicted 77%, finished 93.5%).
  Spa wear differed by about three points twice, then −0.6. Check incident laps trigger no tyre warning.
  Indianapolis Dec 20: rears wore 15–19 % less than forecast (safe side); recheck at the next Ferrari race there.
  Fuji Dec 21 (Ginetta): fronts wore 17–24 % more than forecast, tread at the flag 1 point under the plan.
  Le Mans Dec 29 and 30 (Peugeot, 16 °C air): all wheels wore 13–40 % more than the held-out model, rears most. Three
  races on 1.5 now above the model (Road Atlanta Dec 30 wore less than planned): check whether the update changed wear before blaming the car or the cold.
- Check grid forecast timing against green, including false rain and missed starts. Road Atlanta race 2
  went from Damp to Slightly wet seconds after the driver boxed. Keep crossover thresholds until multiple
  races agree. Confirm grip levels 0 and 1.
- Check for traffic assigned after a lockup when a car closes from behind (Spa Nov 25 and 26).
  Investigate a third occurrence before changing classification. Bump `DB_PARSER_VERSION` for a rule change.
  Revisit Le Mans pace, Spa and Road Atlanta S2, front lockups, starts and contact losses.
- Keep the call volume the driver liked at wet Road Atlanta. Check missed passes, interrupted warnings,
  repeated queues, bursts, expired off-road calls and same-car repeats after a clear. The one-second hold
  prevented repeats at Le Mans. Check v35: "Practice." only once the garage is up, "Hyper green flag." at the line, "Last lap." on the right lap. Close every other live page before a race. Check first-lap damage, pit-lane and last-lap suppression, and repair wording.
  A clear as the car leaves the road, then that car's own "car off": Le Mans Dec 16 (expired), Indianapolis
  Dec 20 (spoken, with the slow-car call: three calls in 1.4 s). Multiclass traffic: "P2 behind" 70 times in
  60 min at Indianapolis Dec 20 was right (driver: they were there and passing); not a burst to cut.
  See [radio checks](../plans/proposed/LIVE_VOICE_CALLS.md#open).

### Capture integrity

- Check empty or fragmented starts (Barcelona Nov 24 had four recordings in 17 s). A second server
  recorded duplicates despite a port conflict at Road Atlanta. If repeated, check whether deleted,
  unlinked captures still compete for XML ownership in `reconcile.ts`.
