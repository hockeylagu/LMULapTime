# Race review log

Written by the `race-review` skill (`.claude/skills/race-review/SKILL.md`). Newest first. Error = predicted − actual,
in % of the lap's actual use; negative = underprediction (car runs short).

## 2026-12-29 — Hypercar, Le Mans (Peugeot 9x8)

**Session**: qualifying `50Q1`, race `2026_12_29_21_38_24-19R1` (40 min, dry, Hypercar and GT3, 62 cars, grid 11 → 10,
12 laps). One unplanned stop (end of lap 1, repair, no tyres). Capture `f51e1a94` (verified). Model version 32.

| # | Box | Result |
|---|---|---|
| 1 | Fuel/VE per lap | OK: fuel median −0.2 %, VE −0.6 % (8 of 10 eligible) |
| 2 | Laps | OK: 12 planned, 12 run; the total held from the green to the flag, through the stop |
| 3 | Start load | OK: VE 0.47 lap at the flag against a 0.21 reserve, fuel 0.55 lap; need 99, set 100 |
| 4 | Formation lap | OK: 0.54 L = 0.08 lap, VE unchanged |
| 5 | Stops | OK: 0 planned, 1 made for contact damage; 27 s stopped against the 25 s repair shown; laps left held |
| 6 | Tyre wear | Miss (one race): per-lap wear above the held-out model on every wheel (FL +19 %, FR +15 %, RL +36 %, RR +40 %). The live projection was right: 0.81 from lap 3, 0.809 at the flag |
| 7 | Incidents | Lap 1: three contacts with one car (205–210 s), about 2 points of tread on FR and RL, the repair stop. Lap 2: one contact (641 s). 10.2 s of wheel slip in all |
| 8 | Weather | n/a: dry |
| 9 | Data | OK: verified, forecasts stored; the garage had race length, leader pace (209.06), measured use |
| 10 | Forecast bias | OK: VE −0.8 % (qualifying, one lap on the game's estimate), −0.6 % (race), inside the band |
| 11 | Result | 11 → 19 on lap 1 (contact and stop), 13 by lap 3, 11 by lap 6, 10 from lap 10 |
| 12 | Traffic | OK: lap 3 flagged (0.7 s ahead, 0.2 s behind), about 2.8 s against the clean laps |
| 13 | Driving | Best 210.659 against the class best 207.149 (+3.51 s), theoretical 209.721, consistency 99.6; qualifying 211.093 against the pole 205.018 (+6.08 s, P11); PB here 210.264 (10-23) not beaten. Takeaway: the lap 1 contact |
| 14 | App output | Not opened |
| 15 | Deployment | Miss (mechanism): no advice while 120 kW drained the battery from 100 % at the green to 40 % at 283 s and 20 % at 293 s; 241 s of the race under 20 %. The driver went to 40 kW in the pit box (449 s). Same in qualifying: the driver went 120 → 40 at 173–202 s, first advice reading at 307 s. "Set deployment 60." (2361 s) was withdrawn by 2399 s and not followed |
| 16 | Last change | n/a for the first stop's plan on the formation lap (no stop planned). Radio fixes: no clear followed by the same car's "car off" |
| 17 | Radio | Miss: no deployment call when it mattered (box 15). The GT3-ahead calls (8 spoken, 9 dropped) are "not really useful" from a Hypercar (driver). No burst; one clear 2.6 s after its call (Mulsanne Corner, 316 s) |

**Driver's remarks**: the energy calculation takes too long to adjust, even in qualifying; the call for the car in front is
not useful from a Hypercar to a GT3.

**Findings**: `DeploymentGuidance` needs a full lap of track on one setting before any advice, restarts at each
change, and moves one step at a time. A Le Mans lap is 210 s and 120 kW empties the battery in about half of one.
The holding setting can be read earlier: setting × charge gained / charge spent since the last change (above 95 %
left out). Two more causes kept lap 1 silent: the formation lap and lap 1 both count 0 laps done, so the distance fell
back at the line and the lap was skipped; and the radio kept deployment calls off the first lap.

**Changed** (v33): `deploymentGuidance.ts` reads the holding setting once per setting when the battery falls to 40 %, down
50 points or more, before a lap is measured, and measures lap 1 from the line. Replayed: Le Mans race 40 kW at 283 s (166 s
before the driver's change; 40 kW then held all race), Le Mans qualifying 20 kW at 172 s (one step under the driver's 40,
as they changed), Spa map 6 → 3 at 222 s; no early reading in the Daytona recordings, where the battery drained slowly.
`liveCalls.ts`: the deployment call is spoken on the race's first lap (still silent in qualifying). `trafficCalls.ts`: no
GT3-ahead call from a Hypercar.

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
- Deployment (Le Mans Dec 29, fixed in v33): at the next hybrid race check the early advice is spoken on lap 1 before
  the battery reaches 20 % and that its setting holds, compare it with the driver's changes, and check advice
  withdrawn soon after its call ("Set deployment 60." at 2361 s).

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
  Le Mans Dec 29 (Peugeot, 16 °C air): all wheels wore 15–40 % more than the October laps' model, rears most. Two
  races on 1.5 now above the model: check whether the update changed wear before blaming the car or the cold.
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
