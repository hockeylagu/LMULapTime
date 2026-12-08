# 🏎️ Le Mans Ultimate Lap Time Analyzer

[![License: MPL 2.0](https://img.shields.io/badge/License-MPL_2.0-brightgreen.svg)](https://opensource.org/licenses/MPL-2.0)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff.svg)](https://vitejs.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57.svg)](https://sqlite.org/)
[![DuckDB](https://img.shields.io/badge/DuckDB-100Hz%20Telemetry-FFF000.svg)](https://duckdb.org/)
[![Tests](https://img.shields.io/badge/Tests-5500%2B%20Passing-brightgreen.svg)](https://vitest.dev/)

Telemetry analytics and lap comparison for **Le Mans Ultimate (LMU)**. It decodes LMU's own replays to get the telemetry of every car on track, not just yours, and puts your laps next to theirs.

![LMU Telemetry Studio Preview](assets/telemetry_studio.png)

---

## ✨ Highlights

### 🗺️ Replay & Telemetry Studio
- **100 Hz columnar DuckDB telemetry**: Ingests native telemetry at microsecond precision, smoothly interpolated across the start/finish timing loop.
- **2D track map & resizable layout**: Recorded trajectories with color-coded speed, pedal zones, delta/gain-loss heatmaps, and a live telemetry cursor in a resizable panel beside the charts. Bundled SVGs cover 32 layouts; calibrated road boundaries and physical profiles require an optional local data package.
- **3D Replay View** *(requires optional local data package)*: Switch between 2D and 3D with one button. Streams track scenery, continuous day-to-night sky/clouds/floodlights, rain on the road and raindrops on car paint, and cascaded sun shadows in Three.js, with official car liveries, rolling wheels, turning steering wheels, live cockpit wheel/dash readouts, headlights/brake/rain/pit lamps (with night headlight beams), Chase/Cockpit/Hood/Roof/TV Trackside/Whole-Circuit cameras, and draped 3D racing lines or vertical 3D trace curtains (`Line` menu or any chart title).
- **Fullscreen GPS map**: Follow-car camera with minimap HUD overlay, dynamic friction circle, sector lines, brake distance boards, ghost sync modes (`Distance`, `Time`, `From A`), and a docked live telemetry playback strip.
- **Synchronized multi-channel traces**: Speed, lap delta, throttle & brake (with ABS/TC events), stepped gear changes, steering angle (in degrees) & steering force (FFB / estimated on replay-only laps) with real-time understeer/oversteer/scrub balance indicators, G-forces, dampers, tire temperatures & pressures, per-wheel slip, and Hypercar hybrid energy (SoC, Virtual Energy, Regen).
- **Three-phase corner breakdown**: Micro-splits deconstructing every turn sequence into Entry (braking point, trail brake decay), Rotation (apex minimum speed, yaw rate), and Exit (throttle pick-up timing, traction), with a corner conclusion summary and a shared measure marker (`Set A` / `X`) for segment deltas.

![Fullscreen GPS Map - Follow-Car & Minimap HUD](assets/fullscreen_gps_map.png)

![Fullscreen GPS Map - Portimão Circuit Layout, Pit Lane & Runoff](assets/fullscreen_gps_map_portimao.png)

### 🎬 Every Driver's Telemetry & Session Replay
![Race Mode Replay - Every Car on One Clock & Standings Tower](assets/race_replay.png)
- **Session Replay (2D & 3D, every car on one clock)**: Watch the entire field move together on a shared session clock (1–16x) in 2D or 3D (every car's body model, cockpit dash screens, head/brake lamps, and contact shadows) with a live standings tower (with car make logos), class gaps and intervals, followed-car lap & sector timing, pit/DNF states, an incident jump menu, and one-click switching with Lap View.
- **Reverse-engineered replay format**: LMU's binary `.Vcr` replays (`gMb1.002f`) are decoded to extract the trajectory and telemetry of every car in the session: position, speed, throttle and brake (with ABS/TC), steering, gear, wheel speeds/slip, headlights, and brake temperatures.
- **Your own laps at 100 Hz**: LMU's native DuckDB telemetry is read and fused with the replay trajectory, cut cleanly at the timing line.
- **Compare against anyone**: any of your laps against any other driver's lap from the same layout, aligned on track position (or synced by time / from marker A): speed and delta traces, pedals, racing lines on the map, sector and corner gaps.
- **Built for big files**: replays of several hundred MB are decoded in worker threads and cached, so the next look is instant.

### 🏆 Leaderboard & Rivals
![Leaderboard & Rivals](assets/leaderboard_rivals.png)
- **Leaderboard per layout and class**: Ranks the real drivers you met online on each layout on their representative dry laps, compared against official alien targets.
- **A dynamic rival to chase**: Automatically picks a competitive rival about 0.3 s ahead (or a ghost target) until you beat them, showing exactly where the time is won or lost corner by corner.
- **Community benchmark integration**: Synchronizes target lap times directly from community reference sheets with automated diff and patch-level tracking.

### 🏎️ Dashboard & Sessions
![Session Detail & Stint Analysis](assets/session_detail.png)
- **True Pace & Consistency**: Calculates true pace (top 3 clean laps average), theoretical best, and lap consistency score exclusively from clean flying laps (out, in, and start laps filtered out).
- **Multiclass race analysis**: Class-aware standings, online event & split headers, grid/finish position deltas, sector splits vs best same car, plan-vs-actual fuel/VE/tyre strategy debriefs, tire wear degradation profiles, stewards penalty logs, and guest-session tagging to keep someone else's drives out of your personal stats.
- **Multi-session progression**: Interactive pace trajectory tracking performance evolution across stints, cars, and layouts.
- **Cars by class**: every car of the game grouped by class with your laps, distance, sessions, records and benchmark pace level, as cards or one table. On top: your benchmark pace in each class over time (by date or by session), your laps by class, and each class's strongest and weakest circuits.
- **Car page**: one car circuit by circuit: its best lap and benchmark pace on each circuit, the gap to your best lap of the class there and the car that holds it, its pace over time, latest sessions and the facts the game states for it.
- **Setups library & builder**: inspect the setup your car left the garage with (read from telemetry recordings), browse saved `.svm` setups, compare any two side by side with differences highlighted, or build and save a new setup starting from a track's game default or Coach Dave setup (with per-setting explanations and BoP compounds/tank limits).

![Cars by Class & Pace Progression](assets/cars.png)

![Dashboard Overview](assets/dashboard.png)

### ⏱️ Live Race Dashboard
![Live Race Dashboard - Race Stint, Pit Window & Pedals](assets/live_dashboard.png)
- **Second-screen display**: a glanceable fullscreen page for the rig monitor, opened automatically when LMU runs (tray double-click puts it on the chosen display).
- **Fuel & Virtual Energy strategy**: per-lap use from the last laps (scaled to the current BoP), spare per lap, save-to-finish guidance when slightly short, laps to the pit window, damage repair time estimates, and the MFD settings for the next stop (refuel / VE, tyres).
- **Hypercar hybrid deployment advice**: live battery charge-cycle guidance (`deploymentKw` or map steps) with countdowns to the next change in practice, qualifying, and race.
- **Wet & dry tyre crossover**: advises slick-to-wet and wet-to-slick pit stops from track wetness, and flags tyre changes from per-wheel wear forecasts.
- **Race engineer radio calls**: speaks concise pit, traffic, weather/crossover, fuel/VE, and deployment calls on the live dashboard (with a voice sampler in the offline demo) and logs them in the session debrief.
- **Lap timing**: current lap and sector splits against your best, track conditions, and a live throttle & brake trace.
- **Offline demo**: practice, qualifying and race scenarios to try it without driving (`/live?demo=1`).
- **Live capture & learning**: each session is recorded to its own DuckDB file, reconciled with the results XML, and feeds validated fuel/VE forecast corrections (`LMU_LIVE_LEARNING=0` disables them). See [live capture storage](docs/LIVE_CAPTURE_FORMAT.md).

### 🎯 Coaching & Corner Trends
- **Corner analysis & turn sequences**: entry (braking, trail brake), rotation (apex speed) and exit (throttle pick-up) per layout and class, with consistency scoring, corner conclusions, and faster-class comparison fallback when no same-car lap is faster.
- **Corner trends & habit focus**: tracks corner-by-corner time loss across sessions, selects a stable 2-corner **Habit Focus** with progress and pins, and jumps straight to the corner's apex in Telemetry Studio.
- **Deterministic coaching**: driving deficits ranked by time lost, repeatability and confidence (`priority = timeLoss * repeatability * confidence`).

### 🔌 Plug & Play
- Finds the LMU Steam install, results, replays and telemetry on its own; handles long multi-stint sessions and multi-file telemetry.
- **Simagic wheel presets** (optional): with SimPro Manager running, switches the wheel to the preset mapped to your car once, in the garage, never on track. Map cars to presets in **Settings → Peripherals**.

---

## 🛠️ Documentation

- [`docs/README.md`](docs/README.md): documentation guide.
- [`docs/plans/README.md`](docs/plans/README.md): completed work, active branch work and remaining priorities.
- [`docs/CODE_MAP.md`](docs/CODE_MAP.md): implementation, routes, storage and cache versions.
- [`docs/PLUGINS.md`](docs/PLUGINS.md): optional local data packages, setup and fallback.
- [`docs/LIVE_CAPTURE_FORMAT.md`](docs/LIVE_CAPTURE_FORMAT.md): app-owned live recordings, diagnostics and learning evidence.
- [`docs/TELEMETRY_FORMAT.md`](docs/TELEMETRY_FORMAT.md): LMU 100 Hz DuckDB telemetry tables and channels.
- [`docs/VCR_FORMAT.md`](docs/VCR_FORMAT.md) / [`docs/analysis/VCR_ANALYSIS.md`](docs/analysis/VCR_ANALYSIS.md): the reverse-engineered binary replay format (`gMb1.002f`) and its accuracy.
- [`docs/XML_FORMAT.md`](docs/XML_FORMAT.md): LMU results XML schema.
- [`docs/LMU_REST_API.md`](docs/LMU_REST_API.md): LMU's embedded REST API (`:6397`).

---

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

4. **Launch the application**:
   ```bash
   npm run dev
   ```
   *Windows users can also simply double-click `launch.bat`.*

   On Windows, a tray gauge icon appears while the backend runs: double-click it to open the app
   (on the display chosen in **Settings → Live Dashboard**), right-click → **Exit** to stop the server
   after flushing live capture. Set `LMU_TRAY=0` in `.env.local` to disable it. After editing the
   native helper in `server/desktop/`, rebuild it with `npm run build:tray` (Visual Studio C++ tools).

5. **Open your browser**:
   - Frontend UI: [http://localhost:5173](http://localhost:5173)
   - Backend API: [http://localhost:3001](http://localhost:3001)

---

## ⚙️ Configuration & Directory Settings

By default, the application automatically detects standard Steam installation paths:
- **Session Results XML**: `C:\Program Files (x86)\Steam\steamapps\common\Le Mans Ultimate\UserData\LOG\Results`
- **Replays Directory**: `C:\Program Files (x86)\Steam\steamapps\common\Le Mans Ultimate\UserData\Replays`
- **Native telemetry directory**: `C:\Program Files (x86)\Steam\steamapps\common\Le Mans Ultimate\UserData\Telemetry`
- **Setups directory** (optional): `C:\Program Files (x86)\Steam\steamapps\common\Le Mans Ultimate\UserData\player\Settings`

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
| `npm run build` | Validates TypeScript types and compiles the production client bundle. |
| `npm test` | Runs the complete Vitest suite; latest verification is recorded in [CODE_MAP](docs/CODE_MAP.md). |
| `npm run test:watch` | Runs Vitest in interactive watch mode. |
| `npm run test:coverage` | Runs the test suite and generates V8 code coverage reports. |
| `npm run learning:evaluate` | Read-only chronological fuel/VE baseline and bounded correction candidate report; does not activate corrections. |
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
