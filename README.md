# 🏎️ Le Mans Ultimate Lap Time Analyzer

[![License: MPL 2.0](https://img.shields.io/badge/License-MPL_2.0-brightgreen.svg)](https://opensource.org/licenses/MPL-2.0)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff.svg)](https://vitejs.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57.svg)](https://sqlite.org/)
[![DuckDB](https://img.shields.io/badge/DuckDB-100Hz%20Telemetry-FFF000.svg)](https://duckdb.org/)
[![Tests](https://img.shields.io/badge/Tests-5600%2B%20Passing-brightgreen.svg)](https://vitest.dev/)

Telemetry analytics and lap comparison for **Le Mans Ultimate (LMU)**. It decodes LMU's own replays to get the telemetry of every car on track, not just yours, and puts your laps next to theirs.

![LMU Telemetry Studio Preview](assets/telemetry_studio.png)

---

## ✨ Highlights

### 🗺️ Replay & Telemetry Studio
- **100 Hz telemetry fused with replays**: Reads LMU's native DuckDB telemetry at microsecond precision, fused with the replay trajectory in shared compact binary lap storage, streamed in a columnar binary format (`LMTL`), and interpolated cleanly across the start/finish line.
- **2D GPS map & fullscreen HUD**: Resizable map beside the charts with speed, pedal, delta, and gain/loss heatmaps, follow-car minimap, friction circle, brake boards, ghost sync (`Distance`, `Time`, `From A`), a redesigned corner pass-history card, and a docked playback strip. Bundled SVGs cover all 35 LMU 1.5 layouts (including Watkins Glen and Indianapolis); calibrated road boundaries require an optional local data package.
- **3D Replay View** *(optional local data package)*: Instant 2D/3D toggle in Three.js with streamed scenery, sun-elevation day-to-night sky/floodlights, irradiance-probe lighting, wet roads & paint raindrops, cascaded shadows, official liveries, live cockpit dash readouts, working car & backfire lamps, multiple camera modes (Chase, Cockpit, Hood, Roof, TV Trackside, Whole-Circuit), and draped 3D racing lines or vertical 3D trace curtains.
- **Synchronized multi-channel traces**: Speed, delta, throttle & brake (ABS/TC), gear, steering angle & force (FFB / replay-estimated) with understeer/oversteer/scrub markers, G-forces, dampers, tyres, wheel slip, and Hypercar hybrid energy (SoC, VE, Regen), plus a shared `Set A` (`X`) segment-delta marker.

![Fullscreen GPS Map - Follow-Car & Minimap HUD](assets/fullscreen_gps_map.png)

![Fullscreen GPS Map - Portimão Circuit Layout, Pit Lane & Runoff](assets/fullscreen_gps_map_portimao.png)

### 🎬 Every Driver's Telemetry & Session Replay
![Session Replay - Every Car on One Clock & Standings Tower](assets/race_replay.png)
- **Session Replay (2D & 3D)**: Watch the whole field on one shared clock (1–16x) in 2D or 3D (car models, cockpit dash screens, lamps, contact shadows) with a live standings tower, class gaps/intervals, followed-car timing, pit/DNF states, incident jumps, synchronized race-engineer radio captions, and one-click switching with Lap View.
- **Reverse-engineered `.Vcr` replays**: Decodes LMU's binary replay format (`gMb1.002f`) in worker threads (cached in SQLite) to extract every car's trajectory, pedals, ABS/TC, steering, gear, wheel slip, lamps, and brake temps.
- **Compare against anyone**: Align any of your laps against any other driver on the same layout (by distance, time, or from marker A) across traces, racing lines, sectors, and corners.

### 🏆 Leaderboard & Rivals
![Leaderboard & Rivals](assets/leaderboard_rivals.png)
- **Leaderboard per layout and class**: Ranks the real drivers you met online on each layout on their representative dry laps, compared against official alien targets.
- **A dynamic rival to chase**: Automatically picks a competitive rival about 0.3 s ahead (or a ghost target) until you beat them, showing exactly where the time is won or lost corner by corner.
- **Community benchmark integration**: Synchronizes target lap times directly from community reference sheets with patch-level tracking and a diff view filtered to the tracks and classes you race.

### 🏎️ Dashboard & Sessions
![Session Detail & Stint Analysis](assets/session_detail.png)
- **Session wins, highlights & career facts**: Surfaces race wins, poles, podiums, top-5s, personal bests (lap, true pace, consistency), clean-race badges, and earned highlights (rival beaten, fastest lap, biggest recovery, sector PBs, streaks) on the Dashboard and Session Summary, alongside rotating career-wide Global Facts in the Totals card.
- **True Pace & Consistency**: Top-3 clean-lap average, theoretical best, and consistency score computed exclusively from clean flying laps (out, in, start, and cold-tyre warmup laps excluded).
- **Multiclass race analysis**: Class-aware standings, online event & split headers, position deltas, sector splits vs best same car (and vs your best on hover), plan-vs-actual fuel/VE/tyre strategy debriefs, tire wear profiles, stewards logs, and guest-session tagging.
- **Multi-session progression**: Interactive pace trajectory across stints, cars, and layouts—with track-page best sectors, theoretical best, and consistent hover cursors and tooltips across every chart.

![Dashboard Overview](assets/dashboard.png)

### 🚗 Cars & Setups
![Cars by Class & Pace Progression](assets/cars.png)
- **Cars by class**: Every LMU 1.5 car grouped by class (including Hypercar, LMP2, LMP3, LMGT3, GTE, and the Innovative Garage 56 Camaro ZL1) with laps, distance, records, benchmark pace over time (by date or session), and each class's strongest and weakest circuits.
- **Car page**: Circuit-by-circuit best laps, benchmark pace, gap to your class best, pace history, recent sessions, and car specs.
- **Setups library & builder**: Inspect setups driven from telemetry, browse saved `.svm` files, diff any two side by side, or build and save a new setup from a track's game default or Coach Dave setup (with per-setting explanations and LMU 1.5 BoP compounds/tank limits).

### ⏱️ Live Race Dashboard
![Live Race Dashboard - Race Stint, Pit Window & Pedals](assets/live_dashboard.png)
- **Second-screen display**: a glanceable fullscreen page for the rig monitor, opened automatically when LMU runs (tray double-click puts it on the chosen display).
- **Fuel & Virtual Energy strategy**: one-slot-per-question race plan (lead action, energy/MFD, tyres, car systems) with per-lap use scaled to current BoP, spare per lap, save-to-finish guidance, laps to the pit window, damage repair time estimates, and a pre-start grid/formation-lap checklist verifying load, fuel ratio, and tyres against the plan.
- **Hypercar hybrid deployment advice**: live battery charge-cycle guidance (`deploymentKw` or map steps) with countdowns to the next change in practice, qualifying, and race.
- **Wet & dry tyre crossover**: advises slick-to-wet and wet-to-slick pit stops from track wetness, and flags tyre changes from per-wheel wear forecasts.
- **Race engineer & race director radio calls**: speaks concise pit, traffic, weather/crossover, fuel/VE, deployment, damage (including lap 1), crash-ahead, and race-director calls (pit lane open, formation countdown, green flag, flags, safety car, penalties, leader's last lap — so LMU 1.5's built-in calls can be turned off), logs them in the session debrief, and replays them as captions in Session Replay.
- **Lap timing**: current lap and sector splits against your best, laps left alongside race total in the session bar, track conditions, and a live throttle & brake trace.
- **Offline demo**: practice, qualifying, and race scenarios with keyboard (`←`/`→`) stepping to try it without driving (`/live?demo=1`).
- **Live capture**: each session is recorded to its own DuckDB file, reconciled with the results XML, and keeps each lap's fuel/VE forecast against its use for race reviews. See [live capture storage](docs/LIVE_CAPTURE_FORMAT.md).

### 🎯 Coaching & Corner Trends
- **Corner analysis & shared pass history**: entry (braking, trail brake), rotation (apex speed), and exit (throttle pick-up) per layout and class with a unified lap-by-lap pass-history card across Lap, Fullscreen Map, 3D, and Race views, consistency scoring, corner conclusions, and faster-class comparison fallback when no same-car lap is faster.
- **Corner trends, focus maps & race mistakes**: tracks corner-by-corner time loss across sessions, selects a stable 2-corner **Habit Focus** with mini circuit focus maps, progress, and pins, lists a race's biggest mistakes in the debrief, and jumps straight to any corner's apex in Telemetry Studio.
- **Deterministic coaching**: driving deficits ranked by time lost, repeatability and confidence (`priority = timeLoss * repeatability * confidence`).

### 🔌 Plug & Play
- Finds LMU in any Steam library, with its results, replays, telemetry, and setups on its own; handles long multi-stint sessions and multi-file telemetry.
- **Simagic wheel presets** (optional): with SimPro Manager running, switches the wheel to the preset mapped to your car once, in the garage, never on track. Map cars to presets in **Settings → Peripherals**.

---

See the [documentation index](docs/README.md) for data formats, [plugin setup](docs/PLUGINS.md),
the [code map](docs/CODE_MAP.md) and [open work](docs/plans/README.md).

## 🚀 Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) 24.15+ on the 24.x line (also supported by the installed stack: 22.22.2+ on 22.x, or 26+)
- [Le Mans Ultimate](https://lemansultimate.com/) installed on your PC

### Installation

1. **Clone the repository**:
   ```bash
   git clone https://github.com/hockeylagu/LMULapTime.git
   cd LMULapTime
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment (Optional)**:
   Optional detailed track/vehicle data uses `LMU_PLUGIN_ROOT` in an ignored `.env.local` file in the project root, which `dev:server` loads; see [local package setup](docs/PLUGINS.md).
   The package is made from the game's own files and is not offered for download. Without it the app has no 3D view, road edges or
   corner times; sessions, lap times, telemetry traces, race replay, strategy and the live dashboard all work.

4. **Launch the application**:
   ```bash
   npm run dev
   ```
   *On Windows, double-clicking `launch.bat` does steps 2, 4 and 5: it installs the app on its first start and opens the browser when the page is ready.*

   On Windows, a tray gauge icon appears while the backend runs: double-click it to open the app
   (on the display chosen in **Settings → Live Dashboard**), right-click → **Exit** to stop the server
   after flushing live capture. Set `LMU_TRAY=0` in `.env.local` to disable it. After editing the
   native helper in `server/desktop/`, rebuild it with `npm run build:tray` (Visual Studio C++ tools).

5. **Open your browser**:
   - Frontend UI: [http://localhost:5173](http://localhost:5173)
   - Backend API: [http://localhost:3001](http://localhost:3001)

   Until the first session is stored, the dashboard shows the found game folder, the driver name and the scan's progress, and asks for the
   folder if the game was not found.

6. **Prepare the race engineer's voice (Optional)**:
   ```bash
   npm run voice:prepare
   ```
   Makes the radio clips (about 180 MB) in `public/voice/george/`. The first run downloads the voice model. It uses the CPU heavily for
   about an hour on 16 cores, so close the game first; a stopped run continues where it left off. Without the clips, the radio
   uses the browser's own voice, on the Windows default output only.

---

## ⚙️ Configuration & Directory Settings

The app looks for the game in every library Steam lists and reads these folders of its `UserData`:
- **Session results XML**: `LOG\Results`
- **Replays**: `Replays`
- **Native telemetry**: `Telemetry`
- **Setups** (optional): `player\Settings`

The game writes replays while "Record Replays" is on in its settings, and telemetry while "Automatically Record Telemetry" is on.
Both are optional: results alone give sessions and lap times.

Folders and a driver name set in **Settings → Folder Paths & Driver** are kept across restarts.

App recordings default to `server/live-captures/` (`LMU_LIVE_CAPTURE_DIR` override). There is no
automatic disk quota; manually remove closed recordings or disposable diagnostic sidecars when needed.
Diagnostic sidecars are off unless turned on in Settings → Live dashboard. These settings are backend environment variables.

To adjust your paths or driver profile:
1. Click **Settings** in the top navigation bar.
2. Enter your custom results, replays, telemetry, or setups directories (live status badges verify that each directory exists).
3. Set your **In-Game Driver Profile Name** to automatically prioritize your laps.
4. Click **Rescan & Load Telemetry**.

---

## 🧪 Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts frontend (Vite) and backend (Express) concurrently with hot-reload. |
| `npm run dev:server` | Starts the backend server using `tsx watch`. |
| `npm run dev:client` | Starts the Vite development server. |
| `npm run voice:prepare` | Makes the race engineer's radio clips, or only the missing ones. |
| `npm run build` | Validates TypeScript types and compiles the production client bundle. |
| `npm run lint` | Runs type-aware oxlint checks (zero warnings enforced). |
| `npm test` | Runs the complete Vitest suite. |
| `npm run test:watch` | Runs Vitest in interactive watch mode. |
| `npm run test:coverage` | Runs the test suite and generates V8 code coverage reports. |
| `npm run telemetry:probe` | Probes live memory-mapped telemetry structures via TypeScript diagnostic tool. |
| `npm run telemetry:record`| Records live session telemetry to disk via TypeScript diagnostic tool. |
| `npm run telemetry:dump` | One-shot diagnostic dump of shared memory buffers via TypeScript diagnostic tool. |
| `npm run vcr:correlate` | Runs offline correlation between XML results and binary replay streams. |
| `npm run check:local-data` | Checks release inputs for forbidden detailed local data. |
| `npm run screenshots` | Captures application screenshots with the configured tooling. |

---

## 🛠️ Tech Stack

- **Frontend**: [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Vite 8](https://vitejs.dev/), [Tailwind CSS v4](https://tailwindcss.com/), [Three.js](https://threejs.org/), [Recharts](https://recharts.org/), [Lucide React](https://lucide.dev/)
- **Backend**: [Node.js](https://nodejs.org/), [Express 5](https://expressjs.com/), [Better-SQLite3](https://github.com/WiseLibs/better-sqlite3) (WAL Mode), [DuckDB](https://duckdb.org/), [Fast-XML-Parser](https://github.com/NaturalIntelligence/fast-xml-parser)
- **Diagnostics & Tooling**: TypeScript Telemetry Recorder (`tools/telemetryRecorder.ts`), TSX analysis scripts
- **Test Suite**: [Vitest](https://vitest.dev/), Testing Library, happy-dom

---

## 📄 License

Distributed under the **Mozilla Public License 2.0** (`MPL-2.0`). See [`LICENSE`](LICENSE) for the full license text and third-party software usage and trademark notices.

---

## 🤝 Contributing

Contributions, feedback, and feature suggestions are welcome! Feel free to open an issue or submit a pull request.
