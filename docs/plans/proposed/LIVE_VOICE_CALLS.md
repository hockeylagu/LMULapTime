# Live voice calls

The dashboard plays prepared clips for strategy, damage, deployment, weather, incidents,
traffic and race control. See [radio ownership](../../CODE_MAP.md#radio-calls)
and [outstanding checks](#open).

When changing wording in `liveCalls` or `radio/field/`, update `radioSentences` and run
`npm run voice:prepare` with the game closed.

## Driver decisions

- Speak decisions, consequences and threats. Silence means on plan. Keep call text off the
  dashboard. Log outcomes for the debrief, including missed passes. Assume one dashboard tab.
- Use George at 1.2× with pauses trimmed to 80 ms. Join sentences at full stops with a 50 ms gap.
  Comma splits sounded final mid-sentence. Live generation cost 3–10 s per call. Browser speech
  is a fallback. Settings control playback, volume and output, with default output on disconnect.
- Keep four seconds clear after the line for LMU's lap time, except incidents. Two seconds
  still overlapped. Ordinary P2/P3 calls wait for a straight. Immediate warnings take priority.
- Suppress field calls in private sessions and qualifying of unknown visibility. Call one
  incident per pile-up, nearest first. Allow time to finish a second before arrival. Use the
  turn, side and “In your path.” Say clear only before reaching the spot. Forget pre-stop
  yellows in the pits. Exclude pit traffic near the fork and merge even when its reference
  path changes. A retired car moved by the game is not rejoining.
- Short of time, shorten rather than drop (Le Mans 2026-12-17, P2 off at the Michelin
  Chicane 2.7 s ahead): the full name, the short name ("Michelin", `shortName` in the turn
  lists, its own clips), then for a car off under a yellow the yellow and place alone, then
  the car alone. A car slow off the track is called without the 1.5 s wait (lag freezes a
  car on its line), and a car-off call that must start within 3 s goes at once, not on a
  straight. A car off carries the game's yellow too. A sector yellow is said alone only when
  no car was seen slow or off in that sector during it: those said for cars behind the
  player or a minute ahead were noise to the driver.
- A sector's green is said only while the trouble is ahead (Indianapolis 2026-12-20, five of
  eight greens came 175-850 m past the car the yellow was for): the yellow keeps where each
  car first went slow or off in the sector during it, and the green must end before the
  nearest such spot ahead, within 15 s. A yellow no car was seen for keeps the sector rule
  (the player in the sector or reaching it within 15 s).
- A car still slow at a spot holds it once it slides off: no "clear" while it crawls at the
  edge, and its car-off call keeps the slow car's key, so it is not said again (Indianapolis
  2026-12-20 at 3455.8 s: slow car, clear and car off for one car in 1.4 s).
- Group faster cars behind. Prioritize passes in braking zones and corners, stay quiet on
  ordinary straight passes and while crawling. Use “Another” for a second similar call.
  Profiles by lap distance reduced median warning lead from 7.1 to 3.4 s at Watkins Glen
  and 12.6 to 4.1 s at Spa. Instantaneous closing speed overpredicted through braking.
- A blue flag can trigger a nearby lapper call, including on pit exit. Deduplicate against
  the normal traffic call. Identify cars by make and class where needed, class alone for
  a single-make class. Keep slower cars ahead within the P3 budget,
  but no GT3 ahead from a Hypercar (driver, Le Mans 2026-12-29).
- The box call combines load, tyres and ratio. Confirm the menu only if it covers every
  check. Without a reading, give the full stop instruction. Use the dashboard deployment
  target once per change. Avoid duplicate crossover and planned-stop calls.
- For staggered starts call each class through the player's class, with the player's green
  at P1. Group simultaneous starts. Telemetry lap starts can precede scoring by 0.16 s.
  Preload green clips and trim initial silence. See `GreenFlagWatch` for fallback logic.
  Start-light counts are frames, not seconds.

## The driver's questions, answered unasked

The test for every call: does it answer a question the driver would otherwise ask, at the moment they
would ask it? Silence is an answer too: no call means "on plan".

| Question while driving | Answer | When |
|---|---|---|
| Will my energy/fuel last to the stop or the flag? | Silence = yes; "Energy use too high. Save to pit on lap 18." | After the line, when the plan breaks |
| When do I pit, and what do I set? | "Box in 2 laps." "Box this lap. Pit menu good." / "Box this lap. Set energy 62."; without an MFD reading "Box this lap. Energy 62 percent. New medium." | After the line; last straight before pit entry (2026-12-08) |
| Hypercar: should I change the deployment? | Silence = keep it; "Set deployment 40." | Next straight, when the advice changes |
| Is my pit menu right? | Silence = yes; "Set energy 62." "Set new tyres." | When a stop is planned and the MFD is wrong (2026-12-08) |
| Puncture, wheel gone? | "Front right puncture. Box this lap." | At once; never in the pit lane, leaving it included, nor on the last lap (Road Atlanta 2026-12-01) |
| Where do I rejoin after the stop? | "Rejoin P6. Behind the BMW. Ahead of two Hypers." | With "Box in 2 laps" and on the box lap |
| Is the damage worth fixing? | "Suspension damage 7 percent. Stop costs 65 seconds." "Suspension damage 4 percent. Costs 25 seconds to the flag. Stop costs 65 seconds. Stay out." With a stop planned anyway, "Repair 30 seconds." (2026-12-30) | First straight after the damage read; never on the last lap, where no stop is possible (Road Atlanta 2026-12-01), nor in the pit lane, leaving it included, where the game's estimate trails the repair (Sarthe 2026-12-17: "Damage. Stop 30 seconds." 1 s after the repair) |
| Will my tyres last? | "Tyres won't reach the flag. Plan a change." | After the line, once |
| Wets or slicks? | "Box this lap for wets." "Box this lap for slicks." "Set new wets." | Races: when the track reaches Slightly wet / Dry, unless the planned stop's box call is due; the menu check per stop; not in the pit lane nor on the last lap (Road Atlanta 2026-12-01) |
| Is rain coming, is the track changing? | "Rain expected around lap 14." "Rain stopping around lap 20." "Track now damp." "Track drying, now damp." | Races and qualifying, on track: once per forecast node, once per step as the track gets wetter or dries (Road Atlanta 2026-12-01) |
| What is that yellow, is my line blocked? | "Yellow, Turn 6. Car stopped, left. In your path." | Within ~15 s of reaching it |
| Who is coming, when do they pass? | "Hyper Ferrari behind." | Within 3 s of the pass |
| Am I catching / being caught? | "Gap to P4 1.2, closing." | After the line |
| How long is left? Time for another quali lap? | "Thirty minutes to go." "One hour to go." "Leader on the last lap." "Last lap." "One more lap after this." | At those moments; each mark only in a race longer than it by 5 minutes (2026-12-08); the leader's last lap unless the player leads (2026-12-09); the player's once known, never estimated: the leader has the flag, or is on its last lap ahead on the road (2026-12-30) |
| Which session loaded? Are we starting? Is the pit lane open? | "Practice." "Qualifying." "Formation lap in 1 minute." "Formation lap in 10 seconds." "Formation lap. Pit lane closed." "Hyper green flag." "GT3 green flag." / "Green flag." "Pit lane open." | Race grid, formation and each class's green up to the player's; qualifying: the name as the session loads, about 30 s before the lane opens at the green (2026-12-30); practice only once its clock passes 20 s, since it reads before the game has loaded; with the lane already open, both at once. The player's own class is said at its green, without waiting for the others |
| Who is the blue flag for? | "Hyper Porsche behind." | When the game raises it and no call behind named the car (2026-12-08) |
| Penalty? | "Penalty pending." ("Drive-through" / "Stop and go" if type is verified) | At once |
| Am I on pace? | Not spoken: the dashboard delta | — |

The gap call remains a proposal. Penalty wording stays generic.

## Phrasing and timing rules

The scheduler and the call modules own the details in their comments; these are the rules they follow.

- One fact per call, number first, about 8 words (P1 incident calls up to ~12). Order: what, where, side, line,
  action. One verb per action: "Box" (never "pit"), "Save", "Set", "Stay out", "Careful". No filler, no opinions.
- Places: "Turn 6" from the layout's placed turns, else "sector 2"; never metres. Sides in the direction of travel.
- Numbers: energy in percent, fuel in whole litres, fuel ratio to two decimals, deployment as kW or map position.
- Priorities: P1 at once (cuts a P2/P3, waits for another P1); ordinary P2/P3 in a slot, one call per slot, dropped when stale
  or no longer true; at most 2 P3 a lap. A P2/P3 key is said once a run; a P1 may come back after 60 s (a stop not
  taken). Reset on a new run or session. The session's first run continues the garage before it.
- Silence on the race's first lap except P1, incident, damage and deployment calls (damage since 2026-12-17, the driver: "Allow on
  lap 1", after a Sarthe lap-1 contact's 30 s repair went unsaid until the pits; deployment since 2026-12-29, 120 kW emptying the battery
  there half a lap after the green); no strategy or battle calls on the
  out-lap or in qualifying flying laps except the clock and the deployment (2026-12-30, called too late to use when silent). Only while driving in realtime, not in formation,
  countdown or pause, except the start calls ("Formation lap in 10 seconds.", "Formation lap. Pit lane closed.",
  2026-12-08), the session's name and "Pit lane open.", which the garage hears too (2026-12-15).
- Chrome plays audio only after a click in the page; after a reload with the voice on, the dashboard shows one
  "Click to enable radio" notice. Calls no page could say (`no-client`, `locked`) are proposed again while they
  still apply once a page can speak.

## Not wanted, or not possible

Not possible with the data we have:
- Predicting a crash before it happens; we only know it within about a second.
- Who caused an incident, or contact between other cars: no impact data for remote cars we can trust online.
- Penalty type and reason live: shared memory gives a count only (the replay has the type, after the race).
- Rivals' tyres online, and rivals' VE or fuel (`mFuelFraction` reads 0 for remote cars online, 2026-10-29).
- Exact debris location, or another driver's damage.

Not proposed for now:
- Left/right proximity spotter: a late call is worse than none; optional step 6 once call latency is measured.
- Lap times, sector times, PB announcements, tyre temperatures: the dashboard and LMU's radio cover them.
- Track limits: the HUD marker covers it (2026-10-26), and the warnings exist only in the results XML after the
  session: no live source (2026-12-08). The race start is called since 2026-12-08 (Race director calls).
- "Car ahead pitting": not for now.
- Coaching calls: rejected 2026-10-18.
- "Energy to spare, push" (2026-10-28), a stop check such as "Tyres not changed" (the stop always does what the MFD
  says, 2026-10-28), "Penalty served" (the game makes it clear, 2026-10-28), "Limiter!" on pit entry (2026-10-29).
- Rival and undercut calls are not rejected: a future step 7 (below).

What the online checks settled (2026-10-29..11-05; LIVE_CAPTURE_FORMAT points here):
- Remote car positions, speeds and gaps in shared memory are clean online; off track needs a ~3 m margin beyond
  `trackEdge` (kerbs read up to 2 m, real offs 10-38 m); positive `pathLateral` is right of the path.
- Sector flags: value 1 yellow, 11 green, index 0-2 = sectors 1-3; every yellow had a slow car in that sector,
  flagged about 1.2 s after it slowed, so our detector names the spot with no loss of warning.
- The entry name is the livery; the car comes from `mVehFilename` through the data package's `vehicleIds`.
- A driverless parked car stays in the field: said once, not every lap.
- Lagging cars freeze and jump on (rare, a few cars; median 2.7 s, 76 % at least 1 s): no wait short enough to keep
  the warning filters them, so a car that froze is marked lagging and its next stall waits longer.

## Open

Next race checks (radio log)
- No `interrupted` P1 and no `failed` rows since the player and timing fixes of 2026-11-23.
- The practice call load: the first online practice made ~6 calls a lap, above the 1-2.6 simulated.

Live yellow test with the voice on (step 3)
- Set the incident thresholds and the confirmation for lagging cars from what the driver heard: do live shared
  memory freezes look like the replays'?
- The far yellow: no "Yellow far ahead, sector 3." call is built (said for every slow car 15-60 s ahead it was the
  busiest call, 15-27 a race); drop it, or keep it for the game's own sector yellow only.
- Whether any REST read adds something shared memory lacks for yellows or incidents.

Next race checks (race director calls, 2026-12-08), from the recording's `scoring` observation
- Blue flag: when `flag` turned 6 against the calls behind (`live_radio_calls`), and whether the nearest car lapping
  the player was the one the game showed it for.
- Compare telemetry lap starts, scoring `classPhases` and audible green timing in a staggered
  online start. Verify the countdown under the same conditions.
- Pit lane open: whether practice and qualifying online go from a waiting phase to green at all (the call needs the
  change, seen in the session).

Penalty detail (not built; driver, 2026-12-08: "Ok the penalty call can be removed for now")
- "Penalty pending." and "Penalty. No service on this stop." stay as they are.
- The type is only partly known live: the REST pit estimate's `penalties` (`strategy.pit.penaltySeconds`) read 10
  while the driver's "Stop/Go, 10s, Speeding In Pitlane" was pending (Watkins Glen 2026-12-08); a drive-through is
  expected to read 0 there, unverified. The estimate is read every 60 s on track, so it may predate the penalty.
- The reason ("Speeding In Pitlane") and time penalties added to the result have no live source (results XML only);
  disqualification would read `mFinishStatus` 3.

Checks
- Track condition labels: grip 0 and 1 (likely Green and Low) when a session shows them; 2-4 and every wetness step
  are mapped.
- Damage: the pace cost of each damage level and parts falling off, unchecked with LMU open (deferred 2026-10-16),
  before a call promises a number.
- Targets: no P2/P3 inside a braking zone; P1 starts within 1 s; a clean stint under one call a lap traffic aside;
  a multiclass race in the slower class about 1.5 a lap with traffic; a Hypercar driver about 0.9-1.3 a lap for
  slower cars passed in braking zones and corners.

Not built yet
- Grip and forecast changes (P2): "Grip now high." (dry only, held ~20 s) needs `trackGripLevel` in the snapshot,
  which it lacks; "Forecast changed." is not built either. The rain, track and crossover calls are built (Driver decisions,
  2026-12-01).
- Step 5: same-class battle and gaps ("The Porsche behind, 0.6, closing.", "Gap to P4 1.2, closing." once a lap
  while the gap moves more than 0.2 s a lap), only if steps 1-4 stay quiet enough.
- Step 6 (optional): left/right spotter if latency allows; the wheel button (below).
- Step 7: rival resource and undercut ("P4 on 12 % energy, stops this lap"); needs an online source for rivals' VE
  or fuel first, then rivals' expected pit laps.
- Step 8: engine and brake temperatures ("Water temp high", "Front brakes hot") from `overheating`,
  `engineWaterTemp`, `engineOilTemp` and `brakeTemp` (`rf2Layout.ts`), with per-car thresholds from recordings
  first (2026-10-28).

### Wheel button: repeat and questions

The app has no controller input; the Simagic plugin talks only to SimPro. LMU keeps the focus, so the browser
Gamepad API is a poor fit (to confirm); read the button on the server in a small koffi worker: Windows
`joyGetPosEx` (no new dependency, buttons 1-32 only; check the number in `joy.cpl`) or SDL3 with background events
(any button, hot-plug, adds SDL3.dll). The button stays unbound in LMU; Settings learns it ("Press the button"),
stored by device GUID.

Proposed gestures are a short press to repeat the last call and a double press for plan status.
A hold for questions about resources, tyres, damage, gaps, time, weather or strategy remains
undecided. Any implementation must use deterministic input and answers under AGENTS rule C.
Open: which button, and whether to add push-to-talk.
