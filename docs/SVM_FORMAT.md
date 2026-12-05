# Game Setup File Format (`.svm`)

The setups the driver saves in the game's garage. Companion notes: [SVM analysis](analysis/SVM_ANALYSIS.md) (counts,
evidence, what is not resolved). The telemetry form of a setup is in [TELEMETRY_FORMAT.md](TELEMETRY_FORMAT.md),
CarSetup.

## Location

`<LMU>\UserData\player\Settings\<folder>\<name>.svm`: one subfolder per track as the game names it ("Bahrain",
"Lemans", "Silverstone_National"). The same folders hold `.rrbin` and `.wet` files, which are no setups. The app reads
`.svm` files one folder down only. The folder is the optional "Setups" field in Settings, Folder Paths & Driver.

## Encoding and lines

Plain text, ASCII, no byte-order mark, CRLF line ends. One entry per line; blank lines separate sections. A line
starting with `//` is a comment.

## Header

Before the first section:

| Line | Meaning |
| --- | --- |
| `VehicleClassSetting="<tokens>"` | Space-separated tokens naming the car, its class and a season, in no fixed order: `"BMW_M4_LMGT3 GT3 WEC2026"`, `"ELMS2025 LMP2_ELMS Oreca_07"`. The car token is the car name `VEHICLE_MODELS` keys on. |
| `UpgradeSetting=(<n>,0,0,0)` | Four numbers. |
| `//VEH=<path>` | The full path of the vehicle file the setup was saved with (`...\Installed\Vehicles\<car folder>\<version>\<entry>.VEH`). |
| `//<name>=<value>` | Further comment lines (`//UpgradeClass=`, `//BOP=10`, `//Note: settings commented out if using the default`). |

## Sections

`[GENERAL]`, `[LEFTFENDER]`, `[RIGHTFENDER]`, `[FRONTWING]`, `[REARWING]`, `[BODYAERO]`, `[SUSPENSION]`,
`[CONTROLS]`, `[ENGINE]`, `[DRIVELINE]`, `[FRONTLEFT]`, `[FRONTRIGHT]`, `[REARLEFT]`, `[REARRIGHT]`, `[BASIC]`, in this
order. The four wheel sections carry the same lines, one wheel each.

`[GENERAL]` starts with `Notes="<text>"` (the driver's notes, quoted; `""` when none) and `Symmetric=<0|1>`, then
setting lines. `[BASIC]` holds plain numbers (`Downforce=0.500000` .. `Custom=1`), no setting lines.

## Setting lines

`<Name>=<index>//<label>`: the index of the choice and the game's label of it, as the garage shows it
(`RWSetting=9//3.3 deg`, `[FRONTLEFT] CamberSetting=27//-2.30 deg`). A label may start with a space
(`BrakeMigrationSetting=0// 0.0`). A setting the car does not have reads `N/A` (`WedgeSetting=0//N/A`); a setting the
car has at one position reads its value (`Non-adjustable`, `Fixed`, `3.60 cm`).

A line's label is the label the telemetry `CarSetup` entry of the same setting gives (`stringValue`), and the index
its position (`value`), so a driven setup and a file compare setting by setting.

## Name map

Each setting line to its telemetry key (`server/setups/svmNames.ts`). Per-wheel lines give the key with the section's
wheel: `[FRONTLEFT]` `-W_FL`, `[FRONTRIGHT]` `-W_FR`, `[REARLEFT]` `-W_RL`, `[REARRIGHT]` `-W_RR`.

| Section | Line | Telemetry key |
| --- | --- | --- |
| GENERAL | `CGHeightSetting`, `CGRightSetting`, `CGRearSetting` | `VM_WEIGHT_VERTICAL`, `VM_WEIGHT_LATERAL`, `VM_WEIGHT_DISTRIB` |
| GENERAL | `WedgeSetting` | `VM_WEIGHT_WEDGE` |
| GENERAL | `FrontTireCompoundSetting`, `RearTireCompoundSetting` | `VM_FRONT_TIRE_COMPOUND`, `VM_REAR_TIRE_COMPOUND` |
| GENERAL | `FuelSetting`, `FuelCapacitySetting`, `VirtualEnergySetting` | `VM_FUEL_LEVEL`, `VM_FUEL_CAPACITY`, `VM_VIRTUAL_ENERGY` |
| GENERAL | `NumPitstopsSetting`, `Pitstop1Setting` .. `Pitstop3Setting` | `VM_NUM_PITSTOPS`, `VM_PITSTOP_1` .. `VM_PITSTOP_3` |
| LEFTFENDER, RIGHTFENDER | `FenderFlareSetting` | `VM_LEFT_FENDER_FLARE`, `VM_RIGHT_FENDER_FLARE` |
| FRONTWING, REARWING | `FWSetting`, `RWSetting` | `VM_FRONT_WING`, `VM_REAR_WING` |
| BODYAERO | `WaterRadiatorSetting`, `OilRadiatorSetting` | `VM_WATER_RADIATOR`, `VM_OIL_RADIATOR` |
| BODYAERO | `BrakeDuctSetting`, `BrakeDuctRearSetting` | `VM_BRAKE_DUCTS`, `VM_BRAKE_DUCTS_REAR` |
| SUSPENSION | `FrontWheelTrackSetting`, `RearWheelTrackSetting` | `VM_FRONT_WHEEL_TRACK`, `VM_REAR_WHEEL_TRACK` |
| SUSPENSION | `FrontAntiSwaySetting`, `RearAntiSwaySetting` | `VM_FRONT_ANTISWAY`, `VM_REAR_ANTISWAY` |
| SUSPENSION | `FrontToeInSetting`, `FrontToeOffsetSetting`, `RearToeInSetting`, `RearToeOffsetSetting` | `VM_FRONT_TOEIN`, `VM_FRONT_TOEOFFSET`, `VM_REAR_TOEIN`, `VM_REAR_TOEOFFSET` |
| SUSPENSION | `LeftCasterSetting`, `RightCasterSetting` | `VM_LEFT_CASTER`, `VM_RIGHT_CASTER` |
| SUSPENSION | `LeftTrackBarSetting`, `RightTrackBarSetting` | `VM_LEFT_TRACK_BAR`, `VM_RIGHT_TRACK_BAR` |
| SUSPENSION | `<End>3rdPackerSetting`, `<End>3rdSpringSetting`, `<End>3rdTenderSpringSetting`, `<End>3rdTenderTravelSetting` (`<End>` `Front` or `Rear`) | `VM_<END>_3RD_PACKERS`, `VM_<END>_3RD_SPRING`, `VM_<END>_3RD_TENDERSPRING`, `VM_<END>_3RD_TENDERSPRINGTRAVEL` |
| SUSPENSION | `<End>3rdSlowBumpSetting`, `<End>3rdFastBumpSetting`, `<End>3rdSlowReboundSetting`, `<End>3rdFastReboundSetting` | `VM_<END>_3RD_SLOWBUMP`, `VM_<END>_3RD_FASTBUMP`, `VM_<END>_3RD_SLOWREBOUND`, `VM_<END>_3RD_FASTREBOUND` |
| SUSPENSION | `ChassisAdj00Setting` .. `ChassisAdj11Setting` | `VM_CHASSIS_ADJ_00` .. `VM_CHASSIS_ADJ_11` |
| CONTROLS | `SteerLockSetting`, `RearBrakeSetting`, `BrakeMigrationSetting`, `BrakePressureSetting` | `VM_STEER_LOCK`, `VM_BRAKE_BALANCE`, `VM_BRAKE_MIGRATION`, `VM_BRAKE_PRESSURE` |
| CONTROLS | `HandfrontbrakePressSetting`, `HandbrakePressSetting` | `VM_HANDFRONTBRAKE_PRESSURE`, `VM_HANDBRAKE_PRESSURE` |
| CONTROLS | `TCSetting`, `ABSSetting` | `VM_TRACTION_CONTROL`, `VM_ANTILOCK_BRAKES` |
| CONTROLS | `TractionControlMapSetting`, `TCPowerCutMapSetting`, `TCSlipAngleMapSetting`, `AntilockBrakeSystemMapSetting` | `VM_TRACTIONCONTROLMAP`, `VM_TRACTIONCONTROLPOWERCUTMAP`, `VM_TRACTIONCONTROLSLIPANGLEMAP`, `VM_ANTILOCKBRAKESYSTEMMAP` |
| ENGINE | `RevLimitSetting`, `EngineBoostSetting`, `EngineMixtureSetting`, `EngineBrakingMapSetting` | `VM_REV_LIMITER`, `VM_ENGINE_BOOST`, `VM_ENGINE_MIXTURE`, `VM_ENGINE_BRAKEMAP` |
| ENGINE | `RegenerationMapSetting`, `ElectricMotorMapSetting` | `VM_REGEN_LEVEL`, `VM_ELECTRIC_MOTOR_MAP` |
| DRIVELINE | `FinalDriveSetting`, `ReverseSetting`, `Gear1Setting` .. `Gear9Setting`, `RatioSetSetting` | `VM_GEAR_FINAL`, `VM_GEAR_REVERSE`, `VM_GEAR_1` .. `VM_GEAR_9`, `VM_RATIO_SET` |
| DRIVELINE | `DiffPumpSetting`, `DiffPowerSetting`, `DiffCoastSetting`, `DiffPreloadSetting` | `VM_DIFF_PUMP`, `VM_DIFF_POWER`, `VM_DIFF_COAST`, `VM_DIFF_PRELOAD` |
| DRIVELINE | `FrontDiffPumpSetting`, `FrontDiffPowerSetting`, `FrontDiffCoastSetting`, `FrontDiffPreloadSetting` | `VM_FRONT_DIFF_PUMP`, `VM_FRONT_DIFF_POWER`, `VM_FRONT_DIFF_COAST`, `VM_FRONT_DIFF_PRELOAD` |
| DRIVELINE | `RearSplitSetting`, `GearAutoUpShiftSetting`, `GearAutoDownShiftSetting` | `VM_TORQUE_SPLIT`, `VM_GEAR_AUTOUPSHIFT`, `VM_GEAR_AUTODOWNSHIFT` |
| wheel sections | `CamberSetting`, `PressureSetting`, `PackerSetting`, `SpringSetting` | `WM_CAMBER`, `WM_PRESSURE`, `WM_PACKERS`, `WM_SPRING` |
| wheel sections | `TenderSpringSetting`, `TenderTravelSetting`, `SpringRubberSetting`, `RideHeightSetting` | `WM_TENDERSPRING`, `WM_TENDERSPRINGTRAVEL`, `WM_SRUBBER`, `WM_RIDEHEIGHT` |
| wheel sections | `SlowBumpSetting`, `FastBumpSetting`, `SlowReboundSetting`, `FastReboundSetting` | `WM_SLOWBUMP`, `WM_FASTBUMP`, `WM_SLOWREBOUND`, `WM_FASTREBOUND` |
| wheel sections | `BrakeDiscSetting`, `BrakePadSetting`, `CompoundSetting` | `WM_BRAKEDISC`, `WM_BRAKEPAD`, `WM_COMPOUND` |

The axle compound lines and `Gear7Setting` .. `Gear9Setting` were not seen in a setup file: each is the line a
package setup definition setting `<name>` names (`<name>Setting` in its section, `definitionSettingKey`), with one
exception: the definition's `Fender` is the line `FenderFlareSetting`. A definition name the map lacks matches its line
whatever the case; a definition setting with no line here (`EngineMap`, the per-gear `Gear<n>UpshiftRPM`) has no key.
Telemetry keys with no file line: `VM_GEAR_UPSHIFT_RPM_1` .. `VM_GEAR_UPSHIFT_RPM_8`. File lines with no telemetry key:
the `[BASIC]` lines; `Notes` and
`Symmetric` are the file's own (`Symmetric` matches the telemetry setup's `symmetric`).

## What the app reads

`server/setups/` reads a file when asked (no stored copy): `svmReader.ts` takes the `VehicleClassSetting` tokens, the
`//VEH=` path, `Notes`, `Symmetric` and every setting line the name map knows (index, trimmed label), skipping other
comment lines, unknown lines and lines not of the setting form; `setupFolder.ts` lists the files with their folder, name
without `.svm` and last write time, cached by path, write time and size.

The file's car is its `//VEH=` vehicle file through `resolveVehicle`; when that gives no model and class, the
`VehicleClassSetting` tokens complete it (a car name for the model, a class label through `knownCarClass`). A file whose
model or class stays unknown, whose tokens name two, or whose pair is no car of the list belongs to no car.

A driven setup reads the same as a file of its car (`setupMatch.ts`) when every setting its telemetry records that is
not per run (`isPerRunKey`) has the same label in the file. A line for a setting the recording does not carry at all
(the Oreca 07's front third spring) does not count, whatever its label. Labels compare, not indexes. `GET /api/cars/:id/setups` lists the car's files
(`CarSetups.files`) and names them on its setups (`CarSetupUse.fileNames`); `GET /api/sessions/:id/setups` names them on
each run (`SessionSetupRun.fileNames`).

`GET /api/cars/:id/setup-files/:folder/:name` reads one file of the car as a setup (`setupFileView.ts`,
`SetupViewContent`). The file is found by its exact folder and name among the car's listed files; the address never
makes a path. Its settings are the lines the name map knows whose label is not `N/A`, each at the line's index with the
line's label, grouped and named like a driven setup. A file states no range, caption or gear top speed: each setting
takes its range and caption from the car's latest driven setup that has it (a range does not depend on the session).
A setting no driven setup of the car has, or any setting of a car never driven with telemetry, has an unknown range
(`firstPosition` and `lastPosition` null). The view has no gears; `symmetric` is the file's `Symmetric`, false without
the line. An unknown car or a file the car does not have answers 404.
