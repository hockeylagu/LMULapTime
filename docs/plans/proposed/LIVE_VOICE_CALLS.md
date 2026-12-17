# Live voice calls

Proposed 2026-10-26. Steps 1b, 2, 3 and 4 built and pushed 2026-11-22..26: the scheduler, the radio log and its
debrief list, the player and Settings, the strategy, damage and deployment calls, field incidents, sector yellows,
multiclass traffic, rejoin, clock and penalty calls, all played in George's prepared clips. Owners (details in
[CODE_MAP](../../CODE_MAP.md)): calls in `shared/domain/live/radio/` (`liveCalls.ts`, `racePlanMode.ts`) and its
`field/` (incidents, traffic, rejoin, spoken car names); timing in `server/live/radio/radioScheduler.ts`; the log in
`server/core/live/dbRadioLogStore.ts` (`live_radio_calls`, debrief `GET /api/sessions/:id/radio`); playback in
`src/components/live/display/radioPlayer.ts`; the clip library in `shared/domain/live/radio/radioSentences.ts`, made
by `tools/dev/prepareVoiceClips.ts` into the uncommitted `public/voice/george/`.

Rule: any wording change in `liveCalls` or `radio/field/` is copied into `radioSentences`, and the clips are prepared
again with the game closed.

## Outcome

A spoken engineer that adds what the dashboard cannot say while the driver's eyes are on the road:
decisions (box, set the MFD), consequences (repair costs 30 s) and threats (a Hypercar arriving in
two corners). It never reads out values the driver can glance at, never talks in braking zones, and
stays silent for most of a clean stint. Audio only; every call is kept in a radio log shown in the
post-race debrief so the wording and timing can be refined.

## Driver decisions

General
- No Crew Chief: nothing else talks except LMU's own radio, which gives the lap time at the line (2026-10-26).
- Quiet by default: decisions and safety only. Silence means on plan: no confirmation calls ("On target",
  "fuel is fine"), at any level (2026-10-26).
- Audio only: no call text on the dashboard (read from 50+ inches and already full); voice on/off, volume and output
  live in Settings, the demo's controls stay demo-only (2026-10-26).
- Every call is saved in the radio log for the debrief, spoken or not (2026-10-26).
- Wheel button: nice to have, after the iterations (2026-10-26).
- At most one dashboard tab open, so every connected page plays (2026-11-22).
- Earcon before P1 calls: optional, not planned (2026-11-22).

Timing
- Nothing but an incident in the first 4 s after the line, so the engineer never talks over the game's lap time
  (2026-11-24; the slot right at the line, chosen 2026-11-22, clashed with it and 2 s was still too short). A P1 such
  as "Box this lap." follows once the 4 s end; a P2/P3 waits for a straight (1 s flat out).
- Strategy calls on a straight or just after the line; nothing in braking zones.

Field and incidents
- Incident calls stay on lap 1, since the start is often chaotic: one call per pile-up, the nearest first (a newer,
  closer incident replaces one still waiting), side and line before the car name (2026-11-21).
- Incident level: not Crew Chief's volume, but when the incident is close and affects the driver, say where, which
  side, on track or off, how many cars (2026-10-28).
- No field calls in a private session (LMU's private qualifying or practice, 2026-11-22): its incident calls were all
  false, the other drivers not being on the player's track. Qualifying not yet read as public counts as private.
- Slow cars are called within 8 s, stopped cars within 15 s at the player's pace: slow cars called 11-15 s ahead had
  usually picked up a second later (2026-11-22).
- A car that is said once is not said again as it comes back on track or rejoins (2026-11-24). A car rejoins only
  driving: one retired and moved off by the game is not rejoining (Daytona 2026-12-09: two cars that crashed, stood
  off for 23-30 s and were moved to the infield at 5346-5409 m were each said as "Turn 12. Car rejoining, careful.").
- A call is made only if it ends a second before the car is reached (at 16 characters a second).
- Green: "Green, sector N." only for a yellow that was said, and only while that sector is ahead within 15 s or the
  player is in it (2026-11-26). The yellows said before a stop are forgotten in the pits: a sector still yellow at
  the exit is said again, and gets its green (2026-12-09: "Green, sector 1." at the very reading the player left the
  pits at Daytona, for the yellow said 129 s before, on the way to the pit entry).
- Pit traffic: a car beyond the track edge on the pit lane's side, within 300 m past the fork or before the merge, is
  on the pit road and never said as slow or off; cars on the track itself are always said (2026-11-26). It stays pit
  traffic while within 500 m of the fork or the merge, and so does a car just out of the pits (2026-12-09, the
  driver after the Daytona race: "some call where not right when the car was in the pit lane or exiting"). The game
  measures a car near the pit lane from the pit lane's own path, so it reads on the track: at Daytona from 290 m past
  the fork, in the pits only 380 m past it (5511 m of 5747), out of them 315 m before the merge (599 m against 914 m;
  the player's native Path Lateral, and every car's `inPit` in the replay). Two cars braking for the pit lane were
  said as "Turn 12. Slow car, left. In your path." and "Turn 12. Slow car, right.", the second with its "Turn 12
  clear." 0.2 s later as it entered the pits. The player's own line and pace are not learned on the pit road.
- Shared memory is the source for yellows and incidents; the LMU REST API is only read alongside as a check
  (allowlisted reads, at most 1 Hz) and used only where shared memory has nothing (2026-11-21).
- LMU has local yellows only (no full-course yellow or safety car, 2026-10-26); if a patch adds one, add its call.

Traffic and naming
- Knowing a Hypercar will pass soon is worth a call; the voice adds to the blue flag and the mirrors (2026-10-28).
  The game's blue flag is one more trigger for the call behind since 2026-12-08 (Race director calls below).
- Quiet traffic rule: a faster car behind only when its pass lands in a braking zone or corner, and every group of
  faster cars as one call ("Two Hypers behind."); lone passes on a straight stay silent. Calling every pass measured
  1.8 a lap across 22 race replays, far too chatty; the braking zone/corner rule about 0.9 (2026-10-28).
- Said within 3 s of the pass, and the call names no time: the call is the timing. 6 s with "Passes in 6 seconds"
  came too soon and ran 3.5 s; 4 s was still too far (2026-11-25).
- The pass is predicted by stepping both cars along the lap for up to 10 s: the player on their own speed profile,
  the other car on its class's (kept like the field's, by lap distance), scaled to its pace now; at its speed now
  until a profile is known. Its pass point feeds the corner test. The constant speeds of the moment called too soon
  (Watkins Glen race 2026-12-08, GT3 among P2s: "P2 behind." 6-20 s early): a P2 caught the GT3 on the straight
  before a braking zone at 60-80 km/h more, both braked, and it followed through the corner to pass on the next
  straight. That race replayed through the rule, 44 calls behind against the real pass: before, 5 under 3 s, 6 at
  3-6 s, 32 over 6 s (13 over 10 s), median 7.1 s; on the profiles 17, 17 and 9 (2 over 10 s), median 3.4 s, still
  44 calls. Spa 2026-11-30: 24 calls, median 12.6 s, became 28 calls, median 4.1 s. Of the 15 old calls made under
  6 s before their pass, 14 are still made; the 15th (Watkins Glen, 1666 s) passed at 77 % of the player's top speed,
  a straight to the corner test once the pass point is right.
- One call per train: the cars it named keep its key until they pass (2026-11-25).
- A different car said the same way within 6 s of the last call behind, too late to join its train, still gets its
  call, as "Another Hyper Genesis behind.": twice the same words sounded like a repeat (2026-11-30).
- A faster car that goes by in a corner or braking zone with no call behind is logged in the call log as `missed`
  (the debrief lists it), with the rule's last readings in words in `detail`, so a missed call can be explained
  (2026-11-30: two corner passes unsaid live). Passes on a straight are silent by design and not logged.
- Nothing behind while the player crawls below half the field's usual speed there (a puncture or to the pits: being
  lapped is expected) (2026-11-25).
- Slower cars ahead, for a driver in the faster class, are P3 inside the lap budget, to keep the quiet calls calm at
  Le Mans (2026-11-21). No traffic calls on the race's first lap.
- Naming: the manufacturer, with the class word ("Hyper", "P2", "P3", "GT3") only when it differs from the player's
  ("the Ferrari behind", "Hyper Porsche behind"); long names shortened ("Mercedes", "Aston", "Isotta"); the position
  when the brand does not tell cars apart (two Ferraris); unknown cars fall back to the class (2026-10-26). A class
  with one make is said by the class alone, "P2 behind." (LMP2 is all Oreca; driver, 2026-12-01).

Wording
- "In your path." is the only line word: "on/off your line" sounded alike (2026-11-22), "on track" and
  "clear of your line" were dropped for length (2026-11-25).
- The turn comes first: "Turn 6. Car stopped, left. In your path.", "Turn 2. Two cars off right.",
  "Turn 6. Car rejoining, careful." (2026-11-23).
- "Turn 6 clear." is said only if it ends before the player reaches the spot; never once the spot is behind
  (driver, 2026-12-01).
- Each number or name is a sentence of its own, never paired, so one clip per value covers it: "Energy 38 percent.
  No tyre change.", "GT3 Lexus ahead. 3 seconds." (2026-11-23).
- Fuel in whole litres rounded up ("Fuel 46 litres. New medium.", "Set fuel 46."); the rejoin as "Rejoin P4. Behind the
  Genesis. Ahead of two GT3s."; damage as "Repair 30 seconds. Costs 45 seconds to the flag.", to the nearest 5 s up
  to 5 minutes, "over 5 minutes" past that (2026-11-23).
- Qualifying clock: "One more lap after this." or "Last lap." ("No time for another lap." was too flat, 2026-11-25;
  "Last lap, push." became "Last lap." on 2026-12-08, the driver: "Remove the push it's awkward"), judged on what was
  left at the line and kept through a pit request (2026-11-25).
- Deployment (2026-10-27): the dashboard's advice, never its own logic, once per new target, in kW from the plugin
  ("Set deployment 40.") or the game's map position ("Set deployment map 5."); no reminder, no hold confirmation;
  silent in the pit lane, the lap after it and qualifying; races and practice.
- Weather (2026-12-01, reversing "no weather call" of 2026-10-27): the driver missed the rain, track and tyre calls
  in the Road Atlanta race of 2026-12-01 (50 % rain forecast at lap 5, Damp at lap 5, Slightly wet at lap 7, wets
  around lap 7, back to Damp around lap 11 and Dry near the end). Built in `liveCalls.ts`, family `weather`:
  - Forecast, races and qualifying, on track (P2): "Rain expected around lap 5." / "Rain stopping around lap 13.",
    keyed by the change and its forecast node, so the lap estimate moving by one (5 to 4, 13 to 12 in that race) is
    not said again; never minutes, nothing without a lap.
  - Track condition, races and qualifying, on track (P2): the step from `avgPathWetness` (midpoints between the game's
    steps, against the 0.05 quantizing): "Track now damp." while getting wetter, "Track drying, now damp." or "Track
    now dry." while drying; once per step and direction, silent while the trend is steady (so nothing at the start).
  - Wet/dry crossover, races only (`strategy.crossover`), not in the pit lane nor on the last lap: "Box this lap for
    wets." / "Box this lap for slicks." (P1) when the change is now, unless the planned stop's own "Box this lap. ..."
    is due (never two P1 box calls); with the pit menu wrong, once per stop (P2): "Set new wets." or "Set new
    medium." (the last dry compound, else "Set new slicks.").

Pit menu calls (2026-12-08)
- The driver after the Watkins Glen race of 2026-12-08: "when calling the pit now, last race we said the number of the
  VE needed but not if the MFD was ok so i needed to check". At 2502 s the box call said "Box this lap. Energy 54
  percent. No tyre change." with the MFD already at 54 (`pit.mfd.resourceValue` 54, `race.neededAfterStop` 54); at
  2348 s "Pit menu energy too low. Set 54." had come with the MFD at 50, and the driver set 54 at 2393 s.
- Then: "if we remove the pit menu or MFD call we know how to set it", and of a value read back: "no don't repeat, a
  pit menu ok style of confirmation the repeating the value is introducing questionning". So the box call
  (`box-now-<stop>`, P1) with the MFD read is "Box this lap. Pit menu good." when the load set covers the need, and
  "Box this lap. Set energy 54." (fuel: "Set fuel 46.") when short; without an MFD reading it keeps the whole stop,
  "Box this lap. Energy 54 percent. No tyre change.". Any tyre or fuel-ratio check that fires on the box lap is said in the box call after the load (
  "Box this lap. Set new tyres.", "Box this lap. Set energy 54. Set new tyres.") and not as its own P2 call: "good" only when
  nothing is to be fixed.
- The menu checks say only the setting: "Set energy 54." / "Set fuel 46." (P2, `pit-resource-short-<stop>`, not on the
  box lap, where the box call carries it), "Set new tyres.", "Set new wets.", "Set new medium."; "Fuel ratio too low.
  Set 0.90." stays.

Race director calls (2026-12-08)
- LMU 1.5 added a voiced race director. The driver wants our radio to cover what it says, so theirs can be switched
  off: "our own is better and I don't want them to compete"; and asked for "Race start, penalty detail, pit lane, more
  minutes to go, when blue flag and the call has not been made then we should call it, make sure we know when to call
  it". The game's own event list is the template: grid and countdown to the start, formation lap, green flag by class
  (1.5 starts classes apart online), pit lane open and closed, penalties, the blue flag ("stay predictable", at most
  every 120 s), and a text-only time remaining. Built in `liveCalls.ts` and `radio/field/`:
  - "Formation lap in 1 minute.", "Formation lap in 30 seconds." and "Formation lap in 10 seconds." (P1, keys
    `start-60`, `start-30`, `start-10`): race, on the grid (game phase 0, lifecycle `starting` or `garage`), from the session
    clock: in phase 0 `endSeconds - elapsedSeconds` is the seconds to the formation lap (both online Road Atlanta races
    of 2026-12-01, recordings f6cec8a4 and 668d7e63: `endSeconds` 64 on the grid, the formation from 67 s; Watkins Glen
    offline read 63). Each only within 3 s after its mark, so a late join says no stale one; the driver often gets in
    with 5-20 s left, so the 10 s call matters most. Nothing without `endSeconds`. The 60 s mark since 2026-12-09 (the
    driver: "we are missing the formation lap in 60 sec, the game call that"), said as one minute since 2026-12-16
    (the driver heard "in one minute" and "in 60 seconds" both in the garage: "only call one minute").
  - The countdown's first call (2026-12-09, the driver: "the 60s will be close so, i still want a call when the
    countdown begins"; online the driver gets in with 5-20 s left, joined at 48-59 s of 64 at Road Atlanta): said once
    as the countdown is first seen, in the garage or the car (race, phase 0, lifecycle `garage` or `starting`,
    `endSeconds` known; `startOpening` in `liveCalls.ts`, kept by `FieldWatch` from that first reading). The rule, on
    the seconds left then: inside a mark's 3 s window, that mark; from 60 s, the whole minutes rounded down, "Formation
    lap in 1 minute." (keyed `start-60`, so the 60 s mark is not said again) up to "Formation lap in 10 minutes."
    (nothing earlier: the first reading under 11 minutes is the one); below a minute, the seconds rounded down to a
    multiple of 5: when that is a mark or within 5 s above one, the mark's own call and key ("Formation lap in 10
    seconds." with 17 s left, `start-10`), else "Formation lap in 40 seconds." (P1, key `start-open`); nothing under 5
    s. The later marks follow at their own time: joined at 44 s, "in 40 seconds", then 30 and 10. Kept from the first
    reading, not judged on each: judged again, the next mark's key came early ("in 30 seconds" with 39 s left after "in
    40 seconds"). A key both the field and the snapshot propose is one call in the scheduler.
  - "Formation lap. Pit lane closed." (P1, key `formation`): race, game phase 3. The start calls are said before the
    green (lifecycle `starting`) and in the garage, unlike every other call (garage since 2026-12-15, the driver: "the
    time until the formation lap should be called when in the garage too, not only in the car, same thing for the pit
    open"). In the garage no pedal samples come, so the scheduler runs on the scoring reading's session clock there.
    The start calls and "Pit lane open." are keyed by the session (`sessionCallKey`), not the run, and the garage
    before the session's first drive belongs to the run that drive opens: getting in says none of them again. The key
    is the game's track name, there from the first reading, not the layout: the identity comes later and resolves later
    still, and a key that changed with it said the minute twice at Sarthe (2026-12-16 with no identity first, 2026-12-17
    with the unresolved "Circuit de la Sarthe" first, the resolved `sarthe_full` about 5.5 s later each time).
  - The green flag by class, as the game says it (driver, 2026-12-08: "can we have the same green flag call of the
    multiclass like the game does?"; LMU 1.5's `GreenFlag` event says the class, then "green flag", as each class
    starts). `GreenFlagWatch` (`radio/field/greenFlagCall.ts`), race, first lap: a class is green when its first car's
    own phase (`mIndividualPhase`, decoded for every car) turns green with the session's phase 5; when no car's
    phase ever moves from 0, every class at the session's green. Every class green within 1 s (offline, a single
    start): "Green flag." once (P1, key `green`). Otherwise "Hyper green flag." as each class goes green (keys
    `green-<class>`): the player's own class P1, the classes before it P2 at once (their start says the player's is
    next), nothing for the classes after. Class words as the traffic calls say them (Hyper, P2, P3, GT3, GTE, IC),
    one clip per class. The Innovative class uses "I-C green flag.", with "Eye see" as the speech input for the two
    letter sounds. Unverified until an online 1.5 race: whether LMU sets
    `mIndividualPhase` per class online (no 1.5 online race recorded yet). The race's pit lane opens at the green,
    so no second call.
    As fast as the game's own (2026-12-17, the driver: "remove every hundredths this is the most critical call"):
    the scoring that shows the green comes at 5 Hz, 0-0.16 s after it in four Sarthe races, while a car's telemetry
    lap start (`mLapStartET`) is set within 0.04 s of it. From the formation lap to the player's first line the reader
    reads every car's at 50 Hz (`readLapStarts`) and posts the cars whose lap start was just set; each is its class
    going green, said then (lifecycle still `starting`), and the scoring's reading after it keeps the same call. A
    single start of several classes is said at once when every class's cars start in the same telemetry update.
    Unverified: whether online telemetry sets other cars' lap starts at their green (only the player's car is
    recorded; Indianapolis 2026-12-16, staggered, had the player's GT3 at 192.79 s in both telemetry and scoring);
    without them a multiclass single start waits for the scoring as before. On the page the green clips load with
    the session's first call (`ClipVoice.preload`) and play from memory; their files start at the first sound
    (`trimLeadingSilence` in the clip generator: 0.2-22.4 ms cut, 22.4 ms before "Green flag."). Only the green flag:
    the one time-critical cue (driver: "no need to do it for all").
  - "Pit lane open." (P1, key `pit-lane-open`, `FieldWatch`): practice and qualifying, once, when the game phase turns
    green with the player in the garage or the pits, said there, the garage's monitor included (2026-12-15), and
    nothing once the player is out on track.
  - Time left (P3, keys `to-go-<seconds>`, the rule of "Ten minutes to go."): "Thirty minutes to go.", "Ten minutes
    to go.", "Five minutes to go.", each only in a race longer than the mark plus 5 minutes (a 30-minute race does not
    open with "Thirty minutes to go."); no twenty minutes since 2026-12-09 (the driver: "drop the 20 min remaining");
    in races of 2 hours or more also "One hour to go." and
    each whole hour below the length ("Two hours to go." ... "Twenty-three hours to go."), with the same margin.
  - "Leader on the last lap." (P3, key `leader-last-lap`, clock family; 2026-12-09, the driver: "we dont have the call
    that the leader has entered the last race"; LMU 1.5's race director has the event): race only, once, through the
    overall leader's (place 1, any class) last lap; `LeaderLastLapWatch` (`radio/field/leaderLastLapCall.ts`), since
    the snapshot carries no leader. Decided as the player's race "Last lap." is (`computeLapsLeft` with the player as
    leader): in a timed race the leader's lap is its last when the time left at its line crossing (`endSeconds -
    lapStartEt`) is above 0 and no more than its lap time, the median of its last three laps from its second; in a lap
    race when it has completed `maxLaps - 1` laps (`mMaxLaps`, which a timed race sets past any car's laps; no lap race
    recorded yet). Nothing when the player leads, nor on a reading that proposes the player's own "Last lap." (laps
    left 1). Watkins Glen race of 2026-12-08: the leader crossed at 3751.8 s with 12.2 s left against laps of 95.3-96.2
    s, so the call fires then (the clock ended at 3764 s, the leader took the flag at 3850.0 s; the player's own "Last
    lap." came at about 3790 s).
  - The blue flag is a trigger, not a call (driver, 2026-12-08: "no need to call blue flag only that there's a car
    behind the trigger can be the blue flag with our other detection for a car behind"): when the player's `mFlag`
    turns to 6 (the blue flag online, 2026-10-28/29), "Hyper Porsche behind." for the nearest car behind on the track
    that is further on in the race (a lap up: a faster class or the class leader), the player's own class by its make
    ("Ferrari behind."); nothing when none is seen. P2 at once, `TrafficWatch.blue`, on the call behind's own key and
    `told`, so a car the corner rule named, or names next, is never said twice; a same-class lapper (no traffic call
    covers it) is keyed by the player's lap, so a flickering flag does not repeat it. "Blue flag." is never said.
    The car is looked for within the call behind's reach (10 s at the player's speed), not half a lap: the four blue
    flags of the Daytona race 2026-12-09 came with the lapper 5-60 m behind. One came as the player left the pit lane
    ("IC behind.", 660.2 s, 4 s after the pits): right, the lapping Camaro was 60 m behind on the track and followed
    10 m behind into Turn 1, so a player merging from the pit lane keeps the call.
  - The recording keeps the raw `gamePhase`, `startLight`, `numRedLights`, the player's `individualPhase` and `flag`,
    and each class's first car's phase (`classPhases`), on change (`scoring` observation, LIVE_CAPTURE_FORMAT), so the
    next race shows when the game raised the blue flag and started each class, against our calls.
  - `mStartLight` / `mNumRedLights` are frame counts, not seconds; no phase 4 was seen at Watkins Glen 2026-12-08.
  - Penalty detail is not built: the driver, 2026-12-08, "Ok the penalty call can be removed for now" (see Open).

Voice (settled 2026-11-22/23)
- Kokoro George at 1.2x, pauses cut to 80 ms. Calls play from prepared sentence clips, joined at full stops only with a
  50 ms gap: joined at commas, each piece kept a sentence's end tone and sounded off.
- No synthesis during a race: 3-10 s a call and CPU the game needs. The browser voice is only a fallback for a value
  past the clip ranges (more than six cars in a group, a pit lap past 200, a load past 120 litres, a class place past
  60); no browser voice is the aim. This settles the step 1a listening test and the Piper-vs-Kokoro question.
- Radio output: Settings picks the Windows default or a device; the clips play there (`AudioContext.setSinkId`), an
  unplugged device falls back to the default (2026-11-22).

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
| Is the damage worth fixing? | "Repair 30 seconds. Costs 15 seconds to the flag. Stay out." | First straight after the damage read; never on the last lap, where no stop is possible (Road Atlanta 2026-12-01), nor in the pit lane, leaving it included, where the game's estimate trails the repair (Sarthe 2026-12-17: "Damage. Stop 30 seconds." 1 s after the repair) |
| Will my tyres last? | "Tyres won't reach the flag. Plan a change." | After the line, once |
| Wets or slicks? | "Box this lap for wets." "Box this lap for slicks." "Set new wets." | Races: when the track reaches Slightly wet / Dry, unless the planned stop's box call is due; the menu check per stop; not in the pit lane nor on the last lap (Road Atlanta 2026-12-01) |
| Is rain coming, is the track changing? | "Rain expected around lap 14." "Rain stopping around lap 20." "Track now damp." "Track drying, now damp." | Races and qualifying, on track: once per forecast node, once per step as the track gets wetter or dries (Road Atlanta 2026-12-01) |
| What is that yellow, is my line blocked? | "Yellow, Turn 6. Car stopped, left. In your path." | Within ~15 s of reaching it |
| Who is coming, when do they pass? | "Hyper Ferrari behind." | Within 3 s of the pass |
| Am I catching / being caught? | "Gap to P4 1.2, closing." | After the line |
| How long is left? Time for another quali lap? | "Thirty minutes to go." "One hour to go." "Leader on the last lap." "Last lap." "One more lap after this." | At those moments; each mark only in a race longer than it by 5 minutes (2026-12-08); the leader's last lap unless the player leads (2026-12-09) |
| Are we starting? Is the pit lane open? | "Formation lap in 1 minute." "Formation lap in 10 seconds." "Formation lap. Pit lane closed." "Hyper green flag." "GT3 green flag." / "Green flag." "Pit lane open." | Race grid, formation and each class's green up to the player's; practice and qualifying green with the player in the pits (2026-12-08) |
| Who is the blue flag for? | "Hyper Porsche behind." | When the game raises it and no call behind named the car (2026-12-08) |
| Penalty? | "Penalty pending." ("Drive-through" / "Stop and go" if type is verified) | At once |
| Am I on pace? | Not spoken: the dashboard delta | — |

Built: every row but the gap call (see Open); weather, track and wets/slicks since 2026-12-01.

## Phrasing and timing rules

The scheduler and the call modules own the details in their comments; these are the rules they follow.

- One fact per call, number first, about 8 words (P1 incident calls up to ~12). Order: what, where, side, line,
  action. One verb per action: "Box" (never "pit"), "Save", "Set", "Stay out", "Careful". No filler, no opinions.
- Places: "Turn 6" from the layout's placed turns, else "sector 2"; never metres. Sides in the direction of travel.
- Numbers: energy in percent, fuel in whole litres, fuel ratio to two decimals, deployment as kW or map position.
- Priorities: P1 at once (cuts a P2/P3, waits for another P1); P2/P3 in a slot, one call per slot, dropped when stale
  or no longer true; at most 2 P3 a lap. A P2/P3 key is said once a run; a P1 may come back after 60 s (a stop not
  taken). Reset on a new run or session; the session's first run continues the garage before it.
- Silence on the race's first lap except P1, incident and damage calls (damage since 2026-12-17, the driver: "Allow on
  lap 1", after a Sarthe lap-1 contact's 30 s repair went unsaid until the pits); no strategy, deployment or battle calls on the
  out-lap or in qualifying flying laps except the clock. Only while driving in realtime, not in formation,
  countdown or pause, except the start calls ("Formation lap in 10 seconds.", "Formation lap. Pit lane closed.",
  2026-12-08) and "Pit lane open.", which the garage hears too (2026-12-15).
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
- Start: whether `classPhases` turns green class by class in an online 1.5 start (the green flag call's source,
  unverified), and whether each class's call came at its start; whether the countdown's seconds held online.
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

Gestures, all deterministic: a short press repeats the last call ("Nothing new" when none); a double press gives a
status from the current plan ("Box lap 18. Energy 4 laps. P4, gap 1.2."); a hold is push-to-talk for a question from
a fixed list (fuel/energy left, laps to the stop, tyres, damage and repair, gaps, who is behind, time left, weather,
"what's the plan"), recognized locally with whisper.cpp only while held. Answers are computed, never by AI (AGENTS
rule C). Open: which button, and whether to add push-to-talk.
