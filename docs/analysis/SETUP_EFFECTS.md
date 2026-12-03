# Setup effects in LMU (research, for review)

What each garage setting does to the car, why, and what it costs. Drafted 2026-12-02 from web sources, general
vehicle dynamics and the package's own garage data (personal-v41, per-track game defaults from personal-v42). Every claim has a
verdict in §10 (true, partly true, disputed, unverified). Its purpose: explain a setup as linked choices (§6 is the first draft of that), then,
as a next step, propose changes from the driver's own laps. It feeds "Reading a setup" in
docs/plans/proposed/CARS_SECTION.md; app wording uses only claims §10 marks true.

**Evidence levels**, on every claim:

- **[Game]**: read from the game's own data in the package (ranges, labels, defaults). A fact about LMU.
- **[LMU]**: an official LMU source (the LMP3 quick setup guide, patch notes). Short and LMP3-centred.
- **[Community]**: LMU or rFactor 2 guides and players (Coach Dave Academy, Traxion, Trophi, SimRacingCockpit,
  A. Hoekstra, Steam). Useful, sometimes outdated: LMU reworked its tyres (1.2.3, 1.4, Dec 2025) and brake thermals (1.4).
- **[Physics]**: general vehicle dynamics (race engineering texts, iRacing/ACC guides). True in principle; how strongly
  LMU's model shows it is to be checked in the car.

The wording says "tends to": a setting's effect depends on the others, and none promises lap time.

## 1. The few ideas everything else follows from

1. **Load transfer decides which end slides first.** In a corner, weight moves to the outside tyres. The *total* moved
   is fixed by mass, centre-of-gravity height and track width; springs and anti-roll bars only decide **how it is
   shared between front and rear** [Physics]. A tyre gives less grip per kilo the more it carries, so the axle that
   takes the larger share loses grip first: a stiffer front makes the front slide first (understeer), a stiffer rear
   makes the rear slide first (oversteer). This is why bars and springs are balance tools.
2. **Springs and bars set how much; dampers set how fast.** Springs and bars decide the balance once the car has
   settled in the corner (mid-corner). Dampers decide how quickly weight moves while it is changing: braking, turn-in,
   getting back on the throttle, kerbs [Physics]. So dampers shape entry and exit, not the steady middle.
3. **Slow corners are mechanical, fast corners are aero.** Below a certain speed downforce is small; balance comes from
   springs, bars, diff and tyres. In fast corners wing, splitter, rake and ride height dominate [Physics][Community].
   A setup can understeer in hairpins and oversteer in fast sweepers at the same time.
4. **The platform keeps the aero working.** Ride height, third (heave) springs and packers hold the car at the height
   where the floor makes downforce, under braking and at speed [Physics]. Too low or too soft and it bottoms or loses
   downforce suddenly; too high and it gives downforce away.
5. **The differential trades rotation for stability.** Locking the driven wheels together resists the car turning.
   Off the throttle that is stability on entry; on the throttle it is traction, at the cost of push or a late snap
   [Physics][LMU].
6. **Tyres must be in their window.** Pressure, camber, toe and brake ducts set the tyres' temperature and contact
   patch; balance work on tyres out of their window misleads [Physics]. LMU's own advice: start on minimum pressures,
   leave camber as shipped, tyres best at 85-95 C [LMU].
7. **Stability against rotation, one lap against a stint.** Nearly every tool moves the car between "turns easily"
   and "stays straight". A qualifying setup leans to rotation and low drag; an endurance setup leans to stability and
   tyre life, and must work on full fuel [Community].
8. **Change one thing at a time, judge it over a run, on the fuel you race with** [Community].

## 2. How LMU's garage shows each setting [Game]

From the package (personal-v41) on five cars at Spa: BMW M4 LMGT3, Oreca 07 LMP2 (WEC), Porsche 963 Hypercar,
Ligier JS P325 LMP3, Porsche 911 RSR GTE. "First .. last" is the garage's left end to its right end; "default" is the
car's own default before any track setup.

| Setting | First .. last position | Default | Direction to know |
|---|---|---|---|
| Rear wing | GT3 -2.3 .. 4.6 deg; LMP3 2.5 .. 14.5 deg; others P1 .. P9/P12/P7 | middle-low; GT3 at max | right = more wing |
| Anti-roll bars | "Detached" .. "P10 (hard)" (GT3), D-sizes (LMP2), mm sizes (LMP3) | mid-low | right = stiffer; "Detached" = bar disconnected |
| Springs | "1 (soft)" .. "6 (hard)" (GT3), N/mm or lbf/in (others) | mid | right = stiffer |
| Third springs | "detached"/N/A .. stiffest (prototypes, Hypercars) | varies | right = stiffer |
| Ride height | GT3 5.0 .. 9.0 cm; LMP2 3.5 .. 8.0 cm; LMP3 40 .. 60 mm | often the minimum | right = higher; shown static, without fuel [LMU] |
| Packers | 0.0 .. 4.0 cm (GT3), 5 .. 35 mm (LMP3) | 0 (GT3) | more = engages earlier (to confirm, §9 Q4) |
| Dampers | "0 (soft)" .. "18 (hard)" (GT3), "1 (soft)" .. "12 (hard)" (LMP2, 963), plain clicks (LMP3), or inverted numbers like "B41" .. "B1" (Vantage GTE) | soft-middle | right = stiffer (never infer direction from the number alone; some cars count down as they stiffen) |
| Camber | GT3 -5.00 .. -1.00 deg; LMP2 -2.6 .. -1.5; LMP3 -4.0 .. 0.0 | GT3 -1.00, LMP2 -2.6 | right = **less** negative |
| Pressure | GT3 136 .. 210 kPa; 963 131 .. 166; LMP3 150 .. 196 | the minimum on all five | right = higher |
| Toe | about -0.94 .. +0.94 deg front and rear | LMP2 front -0.41, rear +0.41 | sign convention: §9 Q5 |
| Brake balance | "57.0:43.0" .. "43.0:57.0" (front:rear) | about 48-54 % front | right = more rear |
| Brake migration | "2.5% F" .. "Disabled" (963) | 2.5% F | left = more forward shift under full pedal |
| Pedal force | 40 kgf (33 %) .. 120 kgf (100 %) | 67-100 % | right = more force |
| Brake ducts | "Open" .. "Closed" (4-11 steps) | open or part-closed | right = more closed |
| Radiators | "Open" .. "Closed", or "No tape" .. "100%" | open | right = more closed |
| Diff preload | 0 .. 150 Nm (GT3), 0 .. 500 Nm (LMP2), 48 .. 90 Nm (LMP3) | mid | right = more |
| Diff power / coast | 963: 10 % .. 100 %; LMP2 ramp "FF6-60 deg" .. "FF6-25 deg"; LMP3 "4F/60 deg (24.9%)" .. "8F/30 deg (73.2%)" | | right = **more lock** in all three (a smaller ramp angle and more friction faces lock more: the LMP3 labels give the %) |
| TC map, power cut, slip angle | "0 (Off)" .. 11 (GT3, 963), .. 8 (LMP2, LMP3, GTE); LMP2/LMP3 slip angle "Linked" | 2-8 | right = more intervention |
| ABS map | "0 (Off)" .. "9 (Understeer)", default "5 (Balanced)" (GT3) | 5 | right = more intervention, labelled toward understeer; Hypercars have none |
| Engine mixture | "Safety-car" .. "Race" (GT3, LMP2, GTE) | Race | a safety-car mode, not a fuel map |
| Motor map, regen | 963: Off .. 50 kW; Off .. 170 kW | max | right = more |
| Gearing | ratio sets ("Low Speed" .. "Le Mans", "Short" .. "Long"); some single gears | | |
| Steering lock | 240 .. 516 deg (GT3) | the maximum | right = more wheel rotation |

Things the package shows that sources do not: the Hypercar and LMP2 have no ABS map; LMP2/LMP3 TC slip angle is
"Linked"; LMGT3 camber defaults to the *least* negative end; every car defaults to minimum tyre pressure.

## 3. Each setting

Format: what it is; what it does by phase (turn-in = braking and entry, mid = steady cornering, exit = getting on the
throttle, speed = fast corners and straights); more / less; what it costs; what it works with; LMU notes; evidence.

### Aero and platform

**Wing × rake × front aero: the fast-corner balance.** The rear wing sets *how much* rear downforce there is (and
drag); rake (rear ride height minus front) moves *where* the total lands, forward as it grows; front aero (splitter,
dive planes, fender flares, where adjustable) adds at the front [Physics][LMU]. Their relation:

- More wing alone moves the balance rearward: a stable rear at speed and under high-speed braking, harder to rotate
  in fast corners, slower on the straights, more fuel or energy per lap. Slow corners: almost no effect.
- More rake alone moves it forward: sharper turn-in at speed, a lighter rear in fast corners (LMU warns of turn-in
  oversteer) [LMU], with little drag cost but a lower front to protect (next relation).
- Together they set total grip *and* balance: maximum wing with big rake = the most downforce at a neutral balance and
  the most drag (Aston GTE at Road Atlanta, §6.2); little wing with little rake = low drag at the same balance (long
  straights: Spa, Monza, Le Mans) [Community]. So more wing usually comes with more rake [Community].
- To fix only the fast-corner balance, move the rake first, which barely costs speed; move the wing when the aim is
  more total grip or more top speed (Ultimate Setup Hub's flowchart says the same, §8).

**Front ride height × springs × third springs × packers: the platform.** The lower the front, the more the splitter and
floor work, and the less margin before the car touches the road [Physics][LMU]. Soft springs give grip over bumps but
let the car sink further at speed and under braking. Something has to stop the last centimetres:

- a **stiffer third spring** (prototypes, Hypercars) holds the height under braking and at speed without stiffening the
  car in roll: it acts only when both wheels of an axle move together [Physics];
- **packers** stop the travel near its end without raising the car [LMU]; when an end sits on them it becomes stiff
  there and loses grip, and touching and leaving them makes the car unpredictable [Physics][Community];
- **more ride height** gives margin and gives downforce away.

Their relation: low + soft + nothing to stop it is the grippiest platform and the one that bottoms. The game's Road
Atlanta Aston is exactly that (§6.2); the Oreca at Sebring keeps soft springs and adds a 1 cm packer instead (§7.1).
Re-check the packers after any change of ride height or springs, because both move where the packer engages.
Packer numbers: thickness or gap, §9 Q4.

**Springs × anti-roll bars: the mechanical balance.** Both decide how the cornering load transfer is shared between
front and rear (§1.1); the axle taking the larger share slides first [Physics]:

- stiffer front (spring or bar) = more understeer; stiffer rear = more rotation and throttle oversteer; a softer rear
  keeps the rear planted on power [LMU][Community];
- springs set the base and also carry the platform (above); bars only resist roll, so **bars are the balance tool that
  leaves the platform alone** [Physics]. Hence the common pattern: soften the springs for bumps and kerbs, and let the
  bars take the roll back (Ferrari 296 at Barcelona: softest springs, stiffer bars, §7.2);
- stiffening both ends in the same proportion keeps the balance and only reduces lean [Physics];
- very stiff bars lift the inside wheel and skip over kerbs; slightly softer bars were more drivable over a stint
  [Community]. "Detached" disconnects a bar [Game].

**Slow against fast: mechanical against aero.** In slow corners there is little downforce, so springs, bars, diff and
tyres set the balance; in fast corners wing and rake dominate (§1.3). The two can point opposite ways, on purpose: the
Corvette (§7.3) and the Aston (§6) are set stiff at the front mechanically (push in slow corners) with aero moved
forward (rotation at speed).

**The front bar on a low-nose car: two jobs (unverified).** Besides adding understeer, a very stiff front bar may hold
the low nose and splitter level in corners, so front downforce stays steady. That would explain the hardest front bar
at every track on the Aston and the Corvette, and the 963 guide's "stiffer front bar for high-speed turn-in" (§9 Q1).
Unverified; kept out of app wording until checked (§10).

### Dampers

**Slow bump / slow rebound** (driver-input motion: braking, turning, throttle) and **fast bump / fast rebound**
(kerbs and bumps). Bump = compression, rebound = extension [Physics][Community].

- Entry (braking and turn-in, weight moving forward): controlled by **front slow bump** (nose compressing) and
  **rear slow rebound** (tail rising). Stiffer front slow bump or stiffer rear slow rebound tends to stabilize entry
  and push toward entry understeer; softer rear slow rebound lets the tail unload faster for sharper turn-in (or entry
  oversteer) [Physics].
- Exit (getting on throttle, weight moving rearward): controlled by **rear slow bump** (squat) and **front slow
  rebound** (nose lifting). Stiffer rear slow bump or stiffer front slow rebound tends to add exit oversteer; softer
  helps rear traction [Physics]. Because bump and rebound act on opposite weight transfers, entry and exit can be
  tuned largely independently.
- Mid-corner: little effect once the car has settled (§1.2).
- Kerbs: fast settings decide whether the tyre stays on the road; too stiff skips, too soft wallows [Physics][Community].
- Costs: stiffer slow bump is more responsive and stable under braking but works the tyres harder [Community].
- LMU: left = softer in the garage [LMU][Game]; the garage tooltips explain each [LMU]. Third springs have their own
  four dampers on Hypercars [Game]. Common rules of thumb ("rebound above bump", "fast below slow") are community
  folklore [Community].

### Tyres and alignment

**Tyre pressure** (cold). Contact patch, carcass stiffness, how fast the tyre heats. LMU: start on the minimum [LMU];
every car's default is the minimum [Game]; players find LMU's tyre model rewards it [Community]. Lower = more grip and
traction, less precise, more heat; at minimum over a long hot stint the tyre can overheat [Community]. Pressure
rises as the tyre heats. Works with camber, toe and ducts (§5). Evidence: [LMU][Game][Community].

**Camber.** The tyre's lean in at the top. More negative = more grip in corners, less under straight braking and
traction, hotter inside edge [Physics]. LMU: camber is already set for most tracks in the defaults, leave it [LMU].
Read tyre temperatures across the tread: inside much hotter than outside = too much camber [Physics].

**Toe** (front, rear). LMU, from the LMP3 guide: more front toe-in = steadier at speed, more tyre heat and scrub;
less toe-in or toe-out = sharper turn-in, less stable. Rear: more toe-in = a stable rear on entry and exit; less =
more rotation, a less stable rear [LMU]. Any toe costs a little speed and heat; zero is fastest on a straight
[Community]. Which sign means toe-in in the garage: §9 Q5.

**Compound.** Soft to hard trades grip for life; Hypercars get a track-picked list (the BoP), wet tyres for rain
[Game][Community]. The app edits it per wheel; the game's own setups always set both wheels of an axle the same [Game].

### Brakes

**Brake balance** (front:rear). More front = stable under braking, entry understeer, front lock-ups; more rear =
rotation on entry, rear lock-ups, worse as the stint wears the brakes [Physics][Community]. GT3s carry more rear bias
thanks to ABS; Hypercars want safer values [Community]. Cockpit-adjustable, so per run.

**Brake migration** (Hypercars). Moves the balance forward with pedal pressure: more front at full pedal, back to the
base as the pedal comes off, which helps the car turn while trail braking [Community]. "2.5% F" is the default and the
advice [Game][Community].

**Max pedal force.** Scales braking force at full pedal (confirm exact kgf direction in §9 Q9). Lower = fewer
lock-ups, longer stops; set to the driver's pedal [LMU][Community].

**Brake ducts.** Cooling air to the brakes, and through them to the tyres [LMU]. Closed = hotter brakes and tyres
(useful when cold), less drag; open = cooler. Brake temperature too high fades, too low grips poorly [Community].

### Drivetrain and electronics

**Diff preload.** A constant lock between the driven wheels, on and off throttle. More = stable on entry, harder to
rotate, better traction, can snap at the limit on exit; less = rotates on entry, more reactive on worn tyres
[LMU][Community][Physics]. One LMGT3 driver calls it "pretty much irrelevant" in LMU (§9 Q2).

**Diff coast** (lock off throttle). More = stable under braking and on lift, understeer on turn-in; less = rotation on
entry, a loose rear on lift-off [Physics][Community].

**Diff power** (lock on throttle). More = traction out of slow corners; direction on balance disputed (§9 Q3). LMU car
tips use more power lock to calm throttle oversteer [Community].

**Traction control: map, power cut, slip angle.** How much wheelspin is allowed and how hard power is cut; slip angle
acts on sideways slip [Community]. Right = more help [Game][Community]: safer, less tyre wear, slower out of corners;
very high settings were reported to cost top speed [Community]. Low settings let the car rotate on throttle but give
spins in slow corners [Community]. Cockpit-adjustable, so per run. The values players use differ a lot (§9 Q6).

**ABS map.** Brake lock intervention, LMGT3 only [Game]. Right = more help; the game labels the top end "Understeer"
and the middle "Balanced" [Game]: more help tends to keep the car from rotating on the brakes. Choose the map first,
then the brake balance [Community]. Cockpit-adjustable.

**Motor map and regeneration** (Hypercars). Regen at max is the advice; the motor map spends the battery to keep it
off full and empty [Community]. A full battery cannot regenerate, so braking shifts: an LMH (front motor) can lock the
rears, an LMDh (rear motor) the fronts [Community]. LMH front deployment (above a set speed) can push on throttle in
fast corners [Community]. Cockpit-adjustable.

**Gearing.** Longer = top speed, shorter = acceleration; no balance effect. Mostly a track-picked ratio set [Game].

**Radiators.** Cooling against drag; keep water and oil under 120 C [LMU]. Following another car raises
temperatures [Physics].

**Engine mixture.** A two-position "Safety-car" / "Race" switch on GT3, LMP2 and GTE [Game]: not a fuel map.

**Steering lock.** Wheel rotation: more = finer steering, less lock per degree of wheel. A driver preference.

**Fuel and virtual energy.** Fuel is mass: a setup that feels good on low fuel can push or wallow on a full tank;
endurance setups are checked on full fuel [Community]. Virtual energy is per run (the app treats fuel, energy and
stops as per run).

## 4. Settings that work together

| Pairing | How | Evidence |
|---|---|---|
| Rear wing + rake | more wing usually needs more rake for the same balance; both are the fast-corner balance | [Community] |
| Springs + bars + third springs | springs set the base, bars fine-tune balance, third springs hold the platform | [Physics][Community] |
| Ride height + packers + third springs | lower car needs packers or stiffer third springs to stop bottoming | [Physics][LMU] |
| Dampers + springs | stiffer springs need more damping | [Physics] |
| Pressure + camber + toe + ducts | together set tyre temperature and its spread across the tread | [Physics][LMU] |
| Brake balance + migration + ABS + pedal force | all change lock-ups; pick the ABS map first, then balance | [Community] |
| Brake balance + regen + battery (Hypercar) | a full battery removes regen braking and shifts the balance | [Community] |
| Diff coast + preload + engine braking + rear bias | all add entry stability and take away rotation; they stack | [Physics] |
| Diff power + TC | a more open diff leans on TC to catch inside-wheel spin | [Physics] |

## 5. Symptom → what to look at first

| The car... | First look at | Evidence |
|---|---|---|
| won't turn in slow corners | front bar softer, rear bar stiffer, less preload or coast lock | [LMU][Community] |
| pushes in fast corners | less rear wing or more front aero, more rake | [Physics][Community] |
| rear steps out in fast corners | more rear wing, less rake | [Physics][Community] |
| rear loose when lifting | more diff coast or preload, more rear toe-in | [Physics][LMU] |
| snaps or spins on throttle | softer rear bar or springs, more TC, diff power (see §9 Q3) | [Community] |
| wheelspin on exit | more TC, softer rear | [Community] |
| unstable under braking | brake balance forward, more coast lock, rear toe-in | [Physics][LMU] |
| locks the fronts | balance rearward, less pedal force, more ABS (GT3) | [Community] |
| bottoms or sparks | higher ride height, packers, stiffer third springs | [LMU][Physics] |
| skips over kerbs | softer fast bump, softer springs, less packer | [Physics][Community] |
| tyres overheat | open ducts; check pressure and camber | [LMU][Community] |
| tyres won't warm | close ducts | [Community] |

## 6. Your setup, explained: Aston Martin Vantage GTE at Road Atlanta (draft)

A first try at the explanation the app should give, for review before any of it becomes app wording. The setup is
the one raced on 2026-12-01 (both races). It is the game's own Road Atlanta setup (`GTE_Vantage_HDF_Balanced_RoadAtlanta`)
in every garage setting; only the fuel differs, and fuel is per run. Values come from the package (personal-v42), read
across all 19 of the game's track setups for this car [Game]. The "why" is ours, from §1 to §5, to be checked
[Physics].

The explanation has two layers, because many values never change from track to track.

### 6.1 The car's standard: the same at every track

These are the same in every game track setup and every Coach Dave setup for this car. None of them is a Road Atlanta
choice; they are how the game runs the car everywhere. The car's own file default differs (in brackets), but no track
uses it.

| Setting | Every track | Car file default |
|---|---|---|
| Tyre pressures | 140 kPa (the minimum) | 140 |
| Camber F / R | -1.8 / -1.0 deg (the end nearest zero) | -2.3 / -1.6 |
| Front ride height | 5.0 cm (the minimum) | 5.5 |
| Front anti-roll bar | 7 (the hardest) | 3 |
| TC slip angle | 8 (the maximum) | 4 |
| Rear brake duct | Open | 33 % |

In one line: **a low, stiff-in-roll front on flat tyres at minimum pressure.** The low, hard front holds the splitter
at one height (the same pattern as the Corvette, §7.3); flat camber and minimum pressure are the game's tyre choice
for this class (§9 Q10). The app says this once, as "how this car is run", not as part of the track's story.

Pressure is the same on every car, not only this one: every game and Coach Dave track setup uses one pressure per
axle, the car's minimum. Camber is constant on this car, the Corvette C8.R and the 911 RSR, almost on the 488 GTE;
on most other cars it moves with the track (§9 Q10).

### 6.2 What Road Atlanta changes

Where Road Atlanta sits in the range the game uses across its 19 tracks for this car is the useful part: it shows how
far this track pushes each setting.

| Setting | Road Atlanta | Game's range across tracks | Where RA sits |
|---|---|---|---|
| Rear wing | P10 | P2 .. P10 | the most wing of any track |
| Rear ride height | 7.2 cm | 5.2 .. 7.4 | near the highest: big rake |
| Springs F / R | 200 / 180 N/mm | 200-280 / 180-200 | the softest |
| Dampers (slow and fast) | B30 B40 R30 R40, all four corners | front slow bump B17 .. B30 | the softest (numbers count down as they stiffen on this car) |
| Packers F / R | 0.0 / 0.0 cm | 0.0-2.0 / 0.0-1.0 | none |
| Rear anti-roll bar | 1 (soft) | Detached or 1 | soft either way |
| Diff preload | 125 Nm | 125 .. 150 | the least lock |
| Brake balance | 50.0 % front | 52.0 .. 50.0 | the most rearward |
| Pedal force | 68 kgf (85 %) | 68 .. 72 | the least |
| TC map / power cut | 6 / 6 | 6-8 / 5-8 | low end |

Read as linked choices:

1. **The softest car the game builds, with nothing to stop it.** Softest springs, softest dampers, no packers. *Why:*
   mechanical grip and the tyres kept on the road over Road Atlanta's bumps, crests and kerbs. *Cost:* with the front
   already at its minimum height (6.1) and no packers, nothing catches it if it bottoms.
2. **The most downforce, balanced by rake.** Maximum wing for the fast esses, with a high rear (2.2 cm of rake) to move
   aero grip forward so the car still turns at speed. *Cost:* the most drag, so the lowest top speed on the back
   straight.
3. **The most rotation this car gets anywhere.** The least diff preload, the most rearward brake balance, TC at the
   low end of its range. *Why:* with a front bar always at its hardest (6.1), the car tends to push in slow corners,
   and Road Atlanta has several. The game gives rotation back on entry (brakes) and mid-corner (less diff lock).
   *Cost:* a livelier rear on a late, trailing brake and on throttle. *In the cockpit:* brake balance and TC can be
   adjusted on track if the rear locks on entry or TC holds you back on exit, without changing the garage setup.
4. **The softest brake pedal it gets.** No ABS on this car; the least pedal force of any track, which is less braking at
   full pedal (measured, §9 Q9): fewer lock-ups, longer stops.

**In one line:** at Road Atlanta, the game makes this car as soft, as planted at speed and as willing to rotate as it
ever runs it.

### 6.3 What your laps can confirm

These lead to the next step, changes from driving:

- Slow-corner understeer (the car's standard front bar, partly undone by 3): steering against speed and yaw in the
  slowest corners.
- Front bottoming (the price of 1): ride height or floor contact under braking and over crests.
- Rear lock-ups or entry oversteer (the price of 3): rear wheel lock on braking, the app's lock-up detection.
- TC working on exit (3): how often and where TC cuts power.
- Top speed on the back straight against other GTEs (the price of 2).

For review: is this the right depth and shape? The car's standard first, then the track's changes placed in the
game's own range, then what your laps can show.

### 6.4 Safe or edgy: what makes the difference

"Safe" here means stable and forgiving: the rear stays behind the driver and the car warns before it lets go. "Edgy"
means it rotates readily and asks the driver to catch it. Every setting can move the car between the two (§1.7), but
the moves differ by corner phase. A setup is rarely safe or edgy everywhere: the Road Atlanta Aston rotates on entry
and is stable on exit.

**Evidence: the game's "Balanced" against Coach Dave's "Race_Safe".** The package ships both for 20 cars, 894
car-and-layout pairs (personal-v42) [Game]. They are two engineers' setups, not one setup in a safe and a fast
version, so a difference is a lean, not proof. Where Coach Dave differs from the game (counts are pairs where the two
differ, out of all pairs that carry the setting):

| Move | Coach Dave "Safe" against the game | Reads as |
|---|---|---|
| More traction control | TC map up in 523, down in 73, on every class; slip angle up 567 / down 58 | the one universal safe marker |
| More ABS (GT3) | up 78, down 0 | safe |
| Brake balance | forward on cars without ABS (Hypercar 292 / 26, GTE 81 / 15); *rearward* on cars with ABS (GT3 219 / 107, LMP3 65 / 4) | with ABS, the ABS catches rear lock-ups, so rearward rotation is affordable; without it, safe = forward. Supports "GT3s run more rear balance thanks to ABS" (§10) |
| Softer rear (bar, springs) | rear bar softer GT3 212 / 55, LMP2 13 / 1, LMP3 42 / 0; rear springs softer 409 / 215 overall; GTE the other way (36 / 10 stiffer) | rear grip and traction over rotation |
| Stiffer front springs | 394 / 243 | push before the rear lets go |
| More diff preload | Hypercar 213 / 117, LMP2 16 / 0, GTE 53 / 27; LMP3 the other way (38 / 4 less) | stable entry and exit |
| More rear wing, less rake | Hypercar: wing up 177 / 29, rake less 298 / 42. GT3: wing up 164 / 56 but rake *more* 204 / 102. LMP3 and GTE: less wing | stable at speed on Hypercars; mixed elsewhere |
| Stiffer front slow bump | 513 / 249 | a calmer entry |
| Flatter camber | front less negative 495 / 43 | even nearer zero than the game |
| Pressures, brake ducts | never differ | not part of safe or edgy |

**So, by phase** (each move marked True in §10):

| Phase | Safe | Edgy |
|---|---|---|
| Braking and entry | balance forward (unless ABS); more ABS; more coast lock and preload; stiffer front slow bump; more brake migration | balance rearward without ABS; less preload; softer front slow bump |
| Mid-corner, slow | stiffer front, softer rear (bars, springs) | softer front, stiffer rear |
| Exit | more TC; softer rear; more preload | less TC; stiffer rear |
| Fast corners | more rear wing; less rake | less wing; more rake |
| Over kerbs and bumps | more ride height or packers | low, soft, no packers (bottoming is a sudden loss of grip) |

Not safe or edgy: tyre pressures (always the minimum), cooling, gearing.

**The app can read it per phase.** The car's standard and each value's place in the game's range across tracks are
known (§6.1, §6.2), so each phase can be placed on the safe-to-edgy line from the moves above. The Road Atlanta Aston:
entry edgy (the most rearward balance of any track, no ABS); exit safe (TC 6, the softest rear bar); fast corners
neutral (maximum wing balanced by big rake); kerbs edgy (low, soft, no packers).

### 6.5 GT3 in open-setup races: what a change does

The driver's main use (2026-12-02): GT3s in open-setup races, mostly the Ferrari 296 (288 laps, open) and the Aston
Vantage GT3 (202 laps). The goal: knowing what a change would do to how the car drives (drivability), not a lap
time: lap time has too many variables to pin on a setup change (driver, 2026-12-02). Only claims marked True in §10.

**Which settings matter per track.** Across the 10 LMGT3 cars, the game's track setups and Coach Dave's were compared:
how much of each setting's range they use from track to track [Game].

| Moved most (per track) | Moved a little | Never moved |
|---|---|---|
| Rear wing (about 80 % of its range across tracks, on every car) | camber, toe, pedal force | tyre pressures, brake ducts, radiators, engine mixture |
| Dampers, all four (35-60 %) | TC maps, brake balance (cockpit settings) | ABS map (2 of 10 cars, game only) |
| Front spring, front bar, diff preload (35-55 %) | | |
| Rear spring, ride heights, packers, rear bar (25-35 %) | | |

LMGT3s have only the diff preload: power and coast are not adjustable [Game].

**What one change does, in the order to try them.** One change at a time; the cockpit settings first, because they
cost no garage visit.

| Change | What it does | Try it when | Linked with |
|---|---|---|---|
| Brake balance (cockpit) | rearward = rotation on entry; forward = stability. ABS catches rear lock-ups, so GT3s can run more rearward than cars without (§6.4) | won't turn in on the brakes → rearward; rear steps out on entry → forward | ABS map |
| TC map, power cut, slip angle (cockpit) | more = less wheelspin, safer exits, slower exits | wheelspin or snaps on exit → more; TC cutting in where the rear is fine → less | rear bar, preload |
| ABS map (cockpit) | more = fewer lock-ups, less rotation on the brakes (top end labelled "Understeer") | lock-ups → more; car won't rotate on the brakes → less | brake balance |
| Front anti-roll bar | softer = more front grip mid-corner, less understeer; stiffer = the reverse, and a steadier front | slow or mid-corner understeer → softer | leaves the platform alone (§3), so it comes before the springs |
| Rear anti-roll bar | softer = traction and a planted rear on exit; stiffer = rotation | exit wheelspin or snap → softer; lazy mid-corner rotation → stiffer | TC |
| Diff preload | more = stable on entry and lift-off, harder to rotate; less = rotates more | unstable on entry or lift-off → more; slow-corner understeer → less | brake balance (both act on entry). The game and Coach Dave use very different values (Lexus at Spa: 170 against 60 Nm), so this setting is a real choice |
| Rear wing | more = planted rear in fast corners and high-speed braking, slower on the straights | rear loose in fast corners → more; stable but slow on the straights → less | rake |
| Rake (rear height minus front) | more = front bite in fast corners, a lighter rear at speed | fast-corner understeer → more | wing; the front is often at its minimum already |
| Springs | as the bars, but they also carry the platform: softer = grip over bumps, more sink | the bars are at their ends, or the car is harsh over bumps | ride height, packers, dampers |
| Fast dampers | softer = the tyre follows kerbs and bumps; too soft wallows | skipping over kerbs → softer fast bump | ride height |
| Slow dampers | front slow bump stiffer = calmer entry; rear slow bump stiffer = rotation on exit (the other two are disputed, §10) | entry too nervous → stiffer front slow bump | springs |

Leave alone: tyre pressures (the minimum), camber and toe (experts barely move them), cooling.

**Same direction on every car, not the same size.** The direction of each change is physics and holds on every
GT3. How much one click does is set by each car: the package gives the stiffness behind every position [Game]. One
anti-roll bar click changes the bar by about 1-2 % on the Corvette (29 positions), 5 % front and 10 % rear on the
Ferrari 296, 6-7 % on the Aston Vantage, and 15-17 % on the BMW M4 and the Porsche 911. A bar's whole range spans
1.5 times stiffer on the Corvette and the 296, against 12 to 15 times on the BMW and the McLaren. Spring clicks run
from 3 % (296) to 22 % (Corvette front). So the explanation says "one click on this car is small or large", from these
numbers. The car's own balance (engine position, weight distribution) also sets how far it is from pushing or
sliding, which the game's base setup already reflects. These are the game's parameter values; how each maps to the
wheel (the suspension geometry) is not in the package, so the comparison is within one car, roughly between cars.

**What the driver's own data shows.** At three tracks the 296 was driven on two shipped setups that differ in 15 to 18
garage settings (Barcelona, COTA, Silverstone), and the Lexus at two (COTA, Spa). At Barcelona both raced to the same
best lap, 1:43.84. Lap time did not separate two very different setups, as expected: it mixes the driver, the
track, the fuel and the session. What a setup changes is how the car behaves in each phase (§6.4), and that is what
the table describes: one change against one behaviour the driver feels.

### 6.6 The track decides: where the lap is spent

The driver (2026-12-02): "the setup is highly impacted by the track and where the time is found in the track". The
setup only matters where the track uses it: a fast-corner trait is wasted on a track of hairpins.

**What the app already knows about each track.** Corner passes give every official turn's speed through the turn on
every replay (`replay_corner_passes`, 24 layouts). Taking each turn's median slowest speed, turns are slow (under
100 km/h), medium, or fast (160 km/h and over). Counted over all cars in the replays:

| Layout | Slow / medium / fast turns | GT3 rear wing in the game's setups (share of range, 10 cars) |
|---|---|---|
| Le Mans | 5 / 7 / 8 | 0.18 |
| Monza GP | 4 / 6 / 1 | 0.26 |
| Paul Ricard (Mistral) | 5 / 7 / 2 | 0.42 |
| Spa | 4 / 8 / 7 | 0.55 |
| Barcelona | 3 / 11 / 0 | 0.61 |
| Daytona | 4 / 5 / 3 | 0.63 |
| Silverstone | 6 / 8 / 4 | 0.75 |
| Road Atlanta | 2 / 9 / 4 | 0.77 |
| Bahrain | 6 / 8 / 1 | 0.79 |
| Fuji (chicane) | 8 / 5 / 3 | 0.84 |
| Qatar (short) | 0 / 6 / 4 | 0.84 |
| Interlagos | 6 / 7 / 2 | 0.84 |
| Laguna Seca | 4 / 7 / 1 | 0.87 |
| COTA | 8 / 11 / 1 | 0.88 |
| Imola | 4 / 9 / 6 | 0.88 |
| Sebring | 6 / 11 / 0 | 0.89 |
| Portimão | 6 / 7 / 2 | 0.92 |

**What it shows.** The wing follows the straights, not the corners. The least wing goes to the long-straight tracks (Le
Mans, Monza, the Mistral, Spa) even though Le Mans and Spa have the most fast turns. The most goes to tracks made of
turns (Portimão, Sebring, COTA, Laguna Seca, Imola) [Game]. Top speed on the straights outweighs grip in a few fast
turns. The suspension settings (bars, springs, preload) move much less on average per track. They follow each car more
than any simple track measure.

**For the explanation:** each trait of a setup is tied to the turns of this track it serves, from the turn list:
- "maximum wing: for the four fast turns of the esses";
- "the most rearward brake balance: for the nine medium-speed turns you brake into";
- "the least wing of any track: for the straights, which weigh more than the eight fast turns here".

And for tuning drivability: the phase and speed where this track has the most turns is where a change matters most.
Changing the slow-corner rotation matters at COTA (8 slow turns) and hardly at Qatar (none). Where the driver
personally loses time per turn is already measured by the corner analysis, which points to the turns to look at first.

## 7. Worked examples: shared setups read against the car's default

Three setups from Ultimate Setup Hub (read 2026-12-02), each set against the car's own default [Game]. The car's
default, not the track's: these were read before the per-track defaults shipped (personal-v42). The track default
may move ride height, wing or gearing at these tracks. §6 reads the Road Atlanta track default against the car's 19
track setups. "Why" in
quotes is the author's; the checks are ours. The hub's own value table is incomplete (it shows "N/A" for the
Corvette's diff preload, which the car has), so values come from the setup's own page and the reasoning from the
package.

### 7.1 Oreca 07 (ELMS) at Sebring: three versions of one setup

One author (HyperGrid Racing) published qualifying, 30-minute and endurance versions. Shared by all three, against
the default:

| Setting | Default | Setup | What it does |
|---|---|---|---|
| Springs F / R | 280 N/mm / 1100 lbf/in | 220 / 950 | softer both ends: rides Sebring's concrete slabs |
| Dampers F (SB, FB, SR, FR) | 8, 8, 5, 9 | 3, 1, 3, 1 | much softer, fast bump and rebound at the minimum: the tyre follows the bumps |
| Dampers R | 4, 4, 4, 4 | 3, 1, 3, 1 | same |
| Third-spring packers F / R | 0.0 / 0.0 cm | 1.0 / 1.0 cm | the soft car is caught by the packers before the floor touches |
| Front third spring | 1400 lbf/in | the hub shows "N/A", the garage's first position | removed, if the hub reads it right: the packer takes its job |
| Ride height F / R | 5.3 / 7.8 cm | 4.7 / 8.2 | front lower, rear higher: rake 3.5 cm instead of 2.5 |
| Anti-roll bars F / R | D18 H-H / D10.1 S-H | D18 S-S / D7.5 S-S | both at their softest attached position |
| Rear wing | P6 | P7 | a little more rear downforce |
| Camber F / R | -2.6 / -1.5 deg | -1.5 / -0.9 | both at the *least* negative end of the range |
| Toe F / R | -0.41 / +0.41 deg | -0.06 / +0.23 | both closer to zero |
| Diff coast | FF6-30 deg | FF6-45 deg | less lock off throttle: rotates on entry |
| Brakes | 54.1 % front, 100 kgf | 54.1 %, 94 kgf | same balance, a little less pedal force |

What the three versions change, and nothing else: fuel; TC map / power cut 4/3, 5/4, 6/5 (default 3/3); diff preload
40, 50, 70 Nm (default 50); front brake duct 25 % closed in qualifying only.

What we take from it:

- **The format is a few cockpit-level settings, not a new setup.** Qualifying to endurance moves only TC, preload,
  fuel and cooling, each toward stability for longer runs: §1.7 in practice. A builder could offer "the race version
  of this setup" as just these four.
- **Balance through two opposite moves.** More rake moves aero grip forward (rotation at speed); the softest rear bar
  and one more wing click keep the rear planted. The author's "a stiff rear bar is the quickest way to make this
  circuit feel nervous" agrees with §3. The same pattern shows on the Corvette (7.3).
- **Soft car with packers** is §4's "ride height + packers + third springs" pairing: compliance over small bumps,
  packers to stop the floor touching under big loads. The author's "high enough to clear the slabs" is only half true:
  the *front* is 6 mm lower than default, so the packers are doing the clearing. [Physics]
- **Camber at the least negative end.** The author gives "lateral grip without cooking the inside shoulder". Less
  negative camber gives *less* peak cornering grip, not more [Physics]. It does help braking and traction in a straight
  line and cools the inside edge, which suits Sebring's heavy braking. The claim is half wrong. §9 Q10 asks whether
  this is a pattern.
- **Two of the author's statements contradict each other.** On the rear locking under braking, the sprint text says
  "lower brake pressure two clicks; do not move the bias", and the endurance text says "bias 54.1 % → 55.0 %". Moving
  the balance forward is the textbook fix [Physics]. Whether lowering the pedal force helps depends on what LMU's kgf
  means (§9 Q9).
- **Fuel unit.** Two of the descriptions say the file stores fuel "in LITRES" and one says "an index". The file
  stores an index [Game, SVM_FORMAT]. On this car the index starts at 5 L, so index 70 is 75 L. The "litres" claim is
  5 L off.

### 7.2 Ferrari 296 GT3 at Barcelona: sprint against endurance

Same author. The endurance text lists eight changes, and the values match them: rear bar P4 → P2, front bar P6 → P5,
front spring 3 → 2, ride height +1 mm both ends, preload 60 → 80 Nm, TC 5/4 → 6/5, cooling fully open, more fuel.
Each change is toward stability or tyre life (§1.7). The stated reasons check out [Physics][Community]:

- "Rear bar softer: the rear axle rolls, the inside tyre stays loaded, traction stops being a gamble": correct.
- "Softer front bar saves the front tyres": plausible, less load transfer on the front axle [Community].
- "Rear feels lazy: rear bar one step stiffer. That is where the rotation comes from": correct (§3).

Against the default (springs 7 / 6 of 9, bars P4 / P3, ride height 5.0 / 6.8 cm, camber -2.7 / -2.4, toe
-0.38 / +0.25, preload 80 Nm, TC 2/2, balance 54.0 %, pedal 85 kgf), both versions:

- **Roll stiffness moved from the springs to the bars.** The springs are very soft (front 3 or 2, rear at the minimum,
  1), and the bars are stiffer than default in the sprint version. The soft springs give compliance over Barcelona's
  kerbs. The bars still set the balance in roll: §4, "springs set the base, bars fine-tune".
- **Less rake** (0.8 cm against 1.8): aero balance moved rearward, a calmer rear in Barcelona's long fast corners.
  Opposite to the Oreca (7.1): rake follows the track and the car, it is not a rule.
- **Toe closer to zero, front camber at the least negative end (-2.0)**: the same pattern as the Oreca.
- **Balance 53.0 % (more rear) with 120 kgf, the maximum**: on a car with ABS, more pedal force is more braking and
  the ABS catches the lock-ups. Compare the Oreca, which has no ABS and runs below its default.
- **Description and file disagree once.** The text says front ducts "25%". This car's ducts go Open / 33 % / 67 % /
  Closed, and the file has 33 %. The fuel "43 L" is the index; the garage shows GT3 fuel as a fraction (0.01 .. 1.20)
  [Game].
- "Not adjustable on this car: diff power/coast" agrees with the package (Non-adjustable) [Game].

### 7.3 Corvette Z06 GT3.R at Silverstone International: no description, read from the values

Baller Squad Racing, a 1:59.4 lap on video. Against the default:

| Setting | Default | Setup |
|---|---|---|
| Springs F / R | 800 / 1400 lbf/in | 1200 (the hardest) / 1000 (the softest) |
| Anti-roll bars F / R | first position / Detached | P28 (the hardest) / Detached |
| Ride height F / R | 6.0 / 6.9 cm | 5.0 (the minimum) / 7.7: rake 2.7 cm instead of 0.9 |
| Rear wing | 4.5 deg | 8.5 deg |
| Dampers F (SB, FB, SR, FR) | 16, 16, 5, 5 | 10, 22, 21, 26 |
| Dampers R | 4, 4, 10, 10 | 6, 25, 12, 28 |
| Camber R, toe R | -1.4 deg, +0.12 deg | -2.0, +0.23 |
| TC map / cut / slip | 2 / 2 / 8 | 5 / 5 / 8 |
| Pedal force | 80 kgf | 120 kgf |

Our reading, to test, not the author's [Physics]:

- **A very stiff, very low front holds the splitter at one height.** The hardest front springs, the hardest front
  bar and much more front rebound keep the nose from moving, so front downforce is steady. This supports §9 Q1: a
  stiff front can be about the platform as much as the balance.
- **Mechanical understeer, aero rotation.** Stiff front with a soft rear is the textbook understeer setup. Large rake
  and much more wing restore the balance at speed, with more total downforce. Silverstone is mostly fast corners,
  where aero dominates. The pattern matches the Oreca (7.1).
- **Rear stability on top**: more rear camber, more rear toe-in, TC 5/5.

This is the kind of setup a driver needs explained. "Front bar P28" alone says nothing. "The front is held stiff
and low for the splitter, and the rake and wing make it turn" is the why.

### 7.4 What repeats across the three

| Pattern | Seen in | Read |
|---|---|---|
| Cold pressures at the minimum | all | matches [LMU] and the default [Game] |
| TC higher than default (+2 to +3) | all | stability and tyre protection; TC is per run anyway |
| Toe closer to zero than default | Oreca, 296 | less scrub and drag; costs a little turn-in and rear stability |
| Front camber at the least negative end | Oreca, 296 | §9 Q10 |
| Pedal force at the maximum with ABS, below default without | GT3s vs Oreca | consistent with ABS doing the lock-up work |
| Rake as the main aero-balance tool | all three, in both directions | track- and car-specific; no rule |

## 8. A published diagnosis flowchart, checked

Ultimate Setup Hub's Race Engineer
([ultimatesetuphub.com/race-engineer](https://ultimatesetuphub.com/race-engineer)) is a symptom tree. Its branches are
straight-line speed, RPM limiter (top gear, before braking), bottoming (over bumps, under braking), tyre temperature
(outside, centre or inside edge hot, too hot, too cold), understeer and oversteer (entry, mid-corner and exit, each at
low and high speed), handling (twitchy, bouncy) and braking. Each leaf lists settings "from more to less influence",
with the direction. It is the same shape as §5, split by corner phase and speed, which §5 is not.

Where it agrees with this document: rake first for balance; aero only at high speed; entry rotation from a softer
front, rearward balance, less coast lock and preload, softer front slow bump with softer rear rebound; exit traction
from a softer rear; lowest tyre pressures always; one change at a time. It also confirms the toe signs: "rear toe-in
(positive value)", "front toe-out (negative value)" (§9 Q5).

Where it is wrong or contradicts itself (our check) [Physics]:

- **Mid-corner understeer, low speed**: lists *less* front negative camber. Entry understeer lists *more*, and more
  negative front camber is more front cornering grip. Likely an error.
- **Mid-corner oversteer, low speed**: marks traction control "decrease" while its own text says increasing TC
  helps. The icon is wrong.
- **Hot outside edge**: lists "less rear toe-in", but the text talks about the front toe.
- **Too cold**: "more front toe-in and rear toe-out" contradicts its own sign convention. More toe either way adds
  scrub heat, so the intent is "more toe", not those directions.
- **High-speed entry oversteer**: the list says more rear toe-in and the text says less. More is right.
- **Straight-line speed**: suggests a richer fuel mixture. In LMU the mixture is a Safety-car / Race switch on GT3,
  LMP2 and GTE [Game], so this does not apply.
- **Water temperature**: gives a 100 C limit for water and 120 C for oil. §3 has 120 C for both [LMU]; to recheck in
  the LMP3 guide.

One point it does not settle, and one it gets wrong:

- **Exit oversteer and the diff.** The tree says less power lock and less preload. The HGR Oreca text says more
  preload ("before you touch the rear bar"). Both can be right, depending on the cause. If the *inside* rear wheel spins
  up, more lock helps; if *both* rears slide in a turn, more lock pushes them further. The app measures wheelspin per
  wheel (its wheel slip detection), so it can tell which case the driver has. §9 Q3.
- **Pedal force: the tree is wrong.** "Increase overall brake pressure if locking all wheels easily" is backwards:
  measured on the driver's recordings, a higher setting gives more braking at full pedal, so more lock-ups (§9 Q9).

What the app can take from the tree: its layout (symptom → phase → speed → settings ranked by influence, with the
cost of each) is the right shape for §5. The settings and directions must come from this document, after review.

## 9. For the review: disagreements and open questions

1. **Front bar and high-speed turn-in.** Textbook: stiffer front bar = more understeer. One Porsche 963 guide advises a
   stiffer front bar *for* high-speed turn-in. Both can hold (a stiffer front holds the platform and the splitter's
   height at speed). Which does the 963 feel like?
2. **Diff preload matters?** The official guide treats it as an entry-rotation control; an LMGT3 driver calls it
   "pretty much irrelevant" in LMU. Worth a back-to-back test on the BMW.
3. **Diff power lock direction.** One school: more power lock = push on throttle, then a snap at the limit. LMU car
   tips: more power lock *calms* throttle oversteer. The same split shows for preload (§8: the flowchart lowers it for
   exit oversteer, HGR raises it). Likely both, by cause: inside-wheel spin wants more lock, both rears sliding wants
   less. The app's per-wheel slip can tell the two apart in the driver's own laps.
4. **Packer numbers.** Is the garage's packer value a thickness (more = engages sooner) or a gap (more = later)? To
   check in the game's tooltip.
5. **Toe sign.** Is negative toe in the garage toe-out? Every default checked reads front negative, rear positive
   (LMP2 -0.41 / +0.41, 296 -0.38 / +0.25, Corvette -0.12 / +0.12), the usual race car choice of front toe-out and rear
   toe-in. Ultimate Setup Hub's flowchart uses the same convention (§8). Likely settled; one look at the game tooltip
   would close it.
6. **Traction control values.** Players' numbers differ widely (7-7-7 vs 4-6-8 vs high TC with low power cut). The app
   should explain what each of the three does, not recommend numbers.
7. **Tyre pressures.** Minimum is the official start and the game default; one source reports overheating at minimum in
   hot long stints. Pressure advice should wait for the app's own tyre temperatures per stint.
8. **What is not found anywhere:** LMU's dive planes and fender flares, caster, LMU hot pressure targets by class,
   whether third-spring packers behave like corner packers.
9. **What the pedal force (kgf) means: answered (2026-12-02, measured).** It is the braking you get at full pedal.
   The game's track setups give the same car different settings, so the driver's recordings hold the comparison
   without any setup change: at full pedal the recorded `Brakes Force` of each axle equals pedal position × the
   setting's % × that axle's balance share, within 0.002 on four cars (WRT Hypercar 85 / 88 / 90 %, DKR LMP2 87 / 98 %,
   Aston GTE 85 / 90 %, Ferrari 296 GT3 93 / 98 / 100 % at its peak, its median lower where ABS releases), and half
   pedal gives half. So a lower setting = less braking at
   full pedal = fewer lock-ups and longer stops; the pedal travel itself is unchanged. The HGR sprint advice ("lower
   brake pressure" for lock-ups) is right; the flowchart's ("increase") is wrong (§8).
10. **Camber at the end nearest zero.** Mostly answered by the game itself. Its own track setups (personal-v42)
    put camber there on both axles at nearly every track for every GTE, on nearly every Oreca track, and at the rear on most
    Hypercars. GT3s seldom do (BMW M4 never; Ferrari 296 front 15 of 20). So it is the game's engineering choice, not
    community copying [Game]. The range itself is the car's realistic window, so its end nearest zero still has
    camber. Why the game picks that end is our inference: braking and traction on a flatter tyre, a cooler inside
    shoulder over a stint [Physics]. Still open: whether the driver's tyre temperatures across the tread agree.

Each claim is checked for truth in §10, by evidence, not by vote; the laps settle what evidence cannot.

## 10. First pass: is each claim true? (2026-12-02)

Each claim of §1 to §4 checked for truth, not by vote. Verdicts:

- **True**: general vehicle dynamics agree, and nothing in LMU's data or official advice says otherwise.
- **True in LMU**: also seen in the game's own data (its setups across tracks, its labels).
- **Partly true**: one part holds and one does not; the part that holds is named.
- **Disputed**: sources split, usually because the answer depends on a cause the claim does not name.
- **Unverified**: no evidence either way.

"Laps" names what the driver's recordings can settle in LMU itself. The driver races the game's and Coach Dave's
shipped setups unchanged (the game's are named "Balanced", Coach Dave's "Race_Safe"), so the laps never hold a
before-and-after of one setting. They can settle two kinds of claim:

- **how the raced setup behaves**: lock-ups, wheelspin per wheel, tyre temperatures across the tread, ride height
  and packer contact, top speed;
- **differences the game already made**: the game's own track setups vary some settings for the same car, so
  recordings at two tracks compare them (pedal force was settled this way, §9 Q9).

A claim about what *changing* a setting does (the damper pairs, the cost of rake) needs a source that changed it: the
game's high- and low-downforce versions of a car (HDF and LDF), the game's setup against Coach Dave's for the same
car and track, or shared families like the HGR ones (§7). The app's wording may use True and True-in-LMU claims.

### Principles (§1)

| Claim | Verdict | Why |
|---|---|---|
| The total load transfer in a corner is fixed by mass, centre-of-gravity height and track; springs and bars only share it front to rear | True | Standard steady-state result. Roll centres also share it, but LMU exposes them only indirectly through ride height |
| The axle taking the larger share loses grip first | True | Tyre load sensitivity: grip grows less than load |
| Springs and bars set the mid-corner balance; dampers only shape the transitions | True | Dampers produce force only while the suspension moves |
| Slow corners are mechanical, fast corners aero | True | Downforce grows with the square of speed |
| The platform (ride height, third springs, packers) keeps the aero working | True | |
| The diff trades rotation for stability | True for preload and coast lock; Disputed on power (see Drivetrain) | |
| Tyres must be in their window before balance work means anything | True | |
| Qualifying leans to rotation and low drag, endurance to stability and tyre life | True in LMU | The HGR Oreca and Ferrari families change exactly those settings in that direction (§7) |

### Aero and platform

| Claim | Verdict | Why / Laps |
|---|---|---|
| More rear wing: stable rear at speed, more drag; little effect in slow corners | True | Downforce and drag both grow with speed squared |
| More rake moves aero grip forward | True in LMU | Ground-effect floors work this way; LMU's own guide warns of turn-in oversteer with more rake [LMU]; the game pairs its biggest wing with its biggest rake (§6.2) |
| More wing usually comes with more rake | True in LMU | The game's Aston setups move them together across tracks |
| Fix the fast-corner balance with rake first, it barely costs speed | Partly true | True that rake costs less drag than wing; but rake also changes total downforce and lowers one end, so it is not free. Laps: top speed and fast-corner balance before and after |
| Low + soft + nothing to stop it bottoms | True | |
| A third spring resists heave and pitch, not roll | True | By construction: it links both wheels of an axle |
| Packers stop travel without raising the car; a car on its packers goes stiff and loses grip there | True | Laps: ride height and suspension travel channels show when the packers are touched |
| Stiffer front (spring or bar) = understeer; stiffer rear = oversteer | True | Follows from the load-transfer principle |
| A softer rear keeps the rear planted on power | True | Less rear share of the lateral load transfer |
| Bars leave the platform alone; springs carry both | True | A bar only acts when the two sides move differently |
| Stiffening both ends in proportion keeps the balance | Partly true | The share stays the same; less roll still changes camber in the corner and the aero platform, so the balance can move a little |
| Very stiff bars lift the inside wheel and skip over kerbs | True | |
| A very stiff front bar also holds a low nose level for the splitter | Unverified | Plausible, and it would explain the Aston and Corvette patterns; no source measures it. Laps: front ride height left against right in fast corners |

### Dampers

| Claim | Verdict | Why / Laps |
|---|---|---|
| Slow = motions the driver causes, fast = motions the road causes | True | The split is by how fast the damper moves |
| More damping at one end makes that end slide first *during transitions* | True | In a transition, damping acts like extra stiffness at that end |
| Entry pair: stiffer front slow bump = calmer entry, toward understeer | True | It is that end's damping (row above) |
| Entry pair: stiffer rear slow rebound = calmer entry | Disputed | In pitch (straight braking) it keeps load on the rear: calmer. In roll (turning in) it adds rear damping: looser. Which wins depends on how much the driver trail-brakes |
| Exit pair: stiffer rear slow bump = more rotation on exit | True | Both views agree: less rear load arrives in squat, and the rear damps more in roll |
| Exit pair: stiffer front slow rebound = more rotation on exit | Disputed | Pitch: the nose stays loaded, so more rotation. Roll: more front damping, so more push |
| Stiffer springs need more damping, or the car bounces | True | |
| Fast bump: too stiff skips, too soft wallows; a little more stops slight bottoming | True | |
| "Rebound above bump", "fast below slow" | Partly true | Usual real-car practice, not a law; nothing LMU-specific found |
| Direction in the garage: never read it from the number | True in LMU | The Vantage GTE counts B41 soft to B1 hard [Game] |

### Tyres and alignment

| Claim | Verdict | Why / Laps |
|---|---|---|
| Start at minimum pressure | True in LMU | Official advice, and every game and Coach Dave track setup on every car uses the minimum |
| Lower pressure = more grip and more heat | True | Laps: hot pressures and temperatures per stint |
| More negative camber = more cornering grip, less in straight braking and traction, a hotter inside edge | True | |
| The right camber in LMU is near the end nearest zero | True in LMU for GTE, Oreca and the Hypercar rear; not for most GT3s | The game's own track setups (§9 Q10). Laps: inside, middle and outside temperatures |
| Front toe-out = sharper turn-in; rear toe-in = stable rear; any toe costs speed and heat | True | |
| In the garage, negative = toe-out (front), positive = toe-in (rear) | True in LMU, near certain | Every default checked reads that way, and the flowchart uses it (§9 Q5) |
| Softer compound: more grip, shorter life | True | |

### Brakes

| Claim | Verdict | Why / Laps |
|---|---|---|
| Balance forward = stable, front locks; rearward = rotation, rear locks | True | Laps: the app's lock-up detection per wheel |
| Migration moves the balance forward with pedal pressure | True in LMU | The label says so ("2.5% F") [Game] |
| Less pedal force = fewer lock-ups | True in LMU, measured | The setting scales the braking at full pedal (§9 Q9) |
| Closed ducts = hotter brakes and tyres, less drag | True | |
| GT3s run more rear balance thanks to ABS | True in LMU | Coach Dave moves the balance rearward of the game on cars with ABS and forward on cars without (§6.4) |

### Drivetrain and electronics

| Claim | Verdict | Why / Laps |
|---|---|---|
| Preload adds lock on and off throttle: stable entry, harder rotation | True | |
| More coast lock = stable entry and lift-off, understeer on turn-in | True | |
| More power lock: traction, then push or a snap | Disputed, by cause | If the inside rear spins up, more lock helps; if both rears slide, more lock makes it worse. Laps: per-wheel wheelspin tells which (§9 Q3) |
| More TC = less wheelspin, safer, slower exits | True | |
| Very high TC costs top speed | Unverified | One community report |
| More ABS = less rotation under braking | True in LMU | The game labels the top end "Understeer" [Game] |
| A full battery stops regen, shifting the brake balance | True | Regen is braking on one axle; it stops when the battery is full |
| Gearing has no balance effect | Partly true | Not directly, but it changes engine braking and torque at the wheel, which change entry and exit |
| Water and oil under 120 C | Unverified for water | LMU guide gives 120 C; the flowchart says 100 C for water |
| Fuel mass changes the balance over a stint | True | |

### What this changes

The disputed damper pairs and the power-lock direction stay out of app wording until the laps settle them. Everything
marked True or True in LMU can be used to explain a setup now.

## 11. The app's reading checked against hub setups (2026-12-02)

The builder and setups page read a setup on four axes (`shared/domain/setups/setupReading.ts`): the balance per
phase of a corner, then downforce, ride height and stiffness, each against the band the game's own setups of the car
span across its tracks. To check it, eight of the most downloaded GT3 setups on Ultimate Setup Hub (455 setups listed,
201 GT3) were read three ways: by the app's rules; blind, by an analyst given only the values, the ranges and the game's
bands (no names, no descriptions); and against what the authors wrote, where they wrote anything.

| # | Setup (downloads) | Author's claim |
|---|---|---|
| 1 | 296 at Spa, "high downforce" (2582) | "quite safe but very grippy"; needs smoothness at the corner after the straight |
| 2 | 296 at Monza, BSR (2647) | none |
| 3 | 296 at Le Mans, BSR (2142) | none |
| 4 | 296 at Barcelona, sprint (52) | "built to attack": sharp turn-in, mid-corner rotation, rear lets go if you stamp on it |
| 5 | 296 at Barcelona, endurance (50) | the sprint made calmer on exit, rotation "without the edge", softer front spring for kerbs |
| 6 | Vantage at Spa (1852) | none |
| 7 | M4 at Le Mans, "Safe Race Setup" (3823) | safe; tips only |
| 8 | 720S at Monza (4202, the most downloaded GT3) | none |

**The app against the blind read** (56 readings): 27 the same, 26 one step apart, 3 opposite. Downforce and ride height
agree best (6 of 8 each the same, the rest one step). The balance phases agree in direction almost everywhere: both
read setups 2 and 3 as stiff-fronted low-drag trims that push in slow corners, and setup 4 as pointier than setup 5.

**Against the authors.** Setups 4 → 5: the app reads exit "much pointier" → "pointier", slow corners pointier in both,
stiffness softer: what the author says changed. Setup 1: more downforce and a much pointier entry (no rear toe, little
TC), which fits "smoothness at the corner after the straight"; both reads find it pointier than "quite safe".

**What it changed in the rules.**
- Stiffness counts each axle's slow dampers (one input with bump and rebound): both opposite readings on stiffness
  came from dampers the app did not read (the M4's front slow rebound 15 against the game's 3-6; the 720S's dampers
  softer than any the game runs). Dampers shape the transitions, which is what response means (§10).
- Diff preload no longer reads on exit: more lock on power is disputed by cause (§10), and the blind read took high
  preload as a power-oversteer risk.
- Brake balance moved rearward stays pointier on entry, ABS or not. The game data alone did not settle it (Coach Dave's
  safe setups move it rearward on ABS cars, §6.4; the M4 "Safe" setup runs 45.5:54.5); the blind read and the driver
  both take it as pointy (driver, 2026-12-02: "with gt3 back bias is pointy"). Where it shows: under trail braking, not in a
  straight line (driver, 2026-12-02: "Bias rearward is nervous in the tail brake, in straight it's fine"), as the
  friction circle says: braking straight, the rear only brakes and ABS caps it; trail braking, braking takes the rear
  grip that turning needs. The change line says so.

**What the hub setups do that the game's own do not** (each against the game's band for that car):

| Pattern | Seen in | Read |
|---|---|---|
| TC map below the game's band | 6 of 8 (296 4-5 against 6-7; M4 5 against 6-7; 720S 4 against 5-7) | the most common pointy move; against the car's garage default (296: 2) the same setups read *more* TC (§7.4): the reference decides the word |
| Rear toe-in below the game's band, or at its minimum | 296: 4 of 5 (0.000-0.125 against 0.188-0.251); M4, 720S at the minimum | the blind read's main reason for "pointier" on entry and exit |
| Front ride height at the floor | 6 of 8 at the minimum, 2 one millimetre above | the rear height sets the rake: rake is the aero balance tool, not the front |
| Wing below anything the game runs, with a stiff front and a free rear | 296 Monza and Le Mans (0.60 deg against 1.25-4.50, front bar P7, rear bar detached), M4 Le Mans (-2.3 against -0.4) | low-drag trims hold a light aero rear with mechanical understeer: the Corvette pattern of §7.3 |
| Wing at the game's maximum | 296 Spa and both Barcelona builds (4.50 deg) | the game's own top, never past it |
| Camber outside the game's band, both ways | 296: rear -2.0 to -2.1 against -1.5 to -1.7 in all five; M4: -1.0 / -0.4, flatter than the game; 720S, Vantage at the game's least negative end | no one rule (§9 Q10): the 296 setups add rear grip, the others flatten both ends. The reading leaves camber out |
| Pedal force at the maximum | all 8 (M4 120 against the game's 102-113) | ABS does the lock-up work (§7.4) |
| Cold pressures at the minimum | all 8 | as the game (§7.4) |

The hub's own type tag (Sprint, Endurance) is the uploader's: the 720S and the Vantage are tagged Endurance and read
low-TC and pointy in slow corners respectively; only the Barcelona pair, by one author, reads in the order its tags say.

Camber stays out of the reading (driver, 2026-12-02: "If uncertain keep it out"): mid-corner its direction is
clear (more negative front pointier, more negative rear safer), but the game's band is too narrow to place a click,
the right amount is read from tyre temperatures, not from the value, and §9 Q10 is open.

Left as is: the third opposite reading is exit on setups 2 and 8, where the blind read weighs low TC above a soft rear;
nothing here settles which weighs more.

## 12. Sources

| Source | Covers | Trust |
|---|---|---|
| [LMU LMP3 quick setup guide](https://lemansultimate.com/?p=3955) | springs, bars, ride height, rake, packers, toe, pressure, camber, ducts, brakes, diff, radiators | high, short, LMP3 only |
| [LMU 1.2.3 notes](https://lemansultimate.com/?p=2229) | Hypercar tyre model, compound restrictions | high |
| [Coach Dave: LMU setup guide](https://coachdaveacademy.com/tutorials/the-ultimate-le-mans-ultimate-setup-guide/) | general, aero, springs, diff, TC | medium, sells setups |
| [Coach Dave: Porsche 963 guide](https://coachdaveacademy.com/tutorials/lmu-porsche-963-guide-the-inside-line/) | ride height, packers, front bar, battery | medium |
| [Coach Dave: Hypercar motor maps](https://coachdaveacademy.com/tutorials/hypercar-electric-motor-maps-in-le-mans-ultimate-explained/) | motor map, regen, virtual energy | medium-high |
| [Trophi: Hypercar braking](https://www.trophi.ai/post/le-mans-ultimate-hypercar-braking-guide) | balance, migration, regen, ducts | medium |
| [Traxion: Hypercar braking](https://traxion.gg/le-mans-ultimate-how-to-master-hypercar-braking/) | migration, regen, battery | medium |
| [Traxion: LMU 1.4](https://traxion.gg/?p=106494) | tyre and brake thermal rework | medium |
| [A. Hoekstra: TC](https://arnouthoekstra.substack.com/p/confused-by-tc-you-should-be), [fixed setups](https://arnouthoekstra.substack.com/p/fixed-setups-are-a-blessing-in-lmu) | TC, wing, ride height, packers, preload | medium, opinionated |
| [SimRacingCockpit: car tips](https://simracingcockpit.gg/le-mans-ultimate-complete-car-list-every-car-ranked-with-setup-tips/) | per-car diff and TC tips | medium |
| [Steam: LMU setup thread](https://steamcommunity.com/app/2399420/discussions/0/4853281047676507449) | relayed older guide | low, partly outdated |
| [F1Technical: dampers](https://www.f1technical.net/features/10696) | damper balance by phase | high for physics |
| [iRacing: bump stops](https://www.iracing.com/commodores-garage-20-bumpstops-crossweight/), [HP Academy: bump stops](https://www.hpacademy.com/technical-articles/overlooked-performance-bump-stops-explained) | packers | high for physics |
| [Learn setup (iRacing): differentials](https://learnsetup.gitbook.io/learn-car-setup-for-iracing/setup-changes/differentials) | diff physics, fixes | medium-high, not LMU |
| [rF setup matrix](https://www.oocities.org/cbarnett/SetupMatrix.html) | direction table for rF-era settings | low-medium, old |
| [J21C: high-downforce setups](https://j21ccorner.blogspot.com/2022/09/the-art-of-setup-building-part-7-high.html) | third springs, packers, platform | medium |
| [Ultimate Setup Hub: setups](https://ultimatesetuphub.com/setups) | shared setups with values; some with the author's reasons (§7) | low-medium: descriptions and files disagree in places |
| [Ultimate Setup Hub: Race Engineer](https://ultimatesetuphub.com/race-engineer) | symptom → phase → speed → settings tree (§8) | medium: right shape, some wrong directions |
| [Wikipedia: anti-roll bar](https://en.wikipedia.org/wiki/Anti-roll_bar) | load transfer | high for physics |
