import type { Database } from 'better-sqlite3';
import { HOLDING_LAPS, holdingMap } from '../../../shared/domain/live/energy/holdingDeployment.js';

export interface DeploymentLapRow {
  /** One measured lap: its recording (or live session) and the session second it ended, so recording it again replaces it. */
  lapKey: string;
  layoutKey: string;
  carModel: string;
  /** The game's motor map position (index in the car's kW list). */
  motorMap: number;
  /** Net battery change over the lap, percentage points. */
  chargeChange: number;
  measuredAt: number;
}

export function recordDeploymentLap(db: Database, row: DeploymentLapRow): void {
  db.prepare(`INSERT INTO live_deployment_laps(lap_key,layout_key,car_model,motor_map,charge_change,measured_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(lap_key) DO UPDATE SET layout_key=excluded.layout_key,car_model=excluded.car_model,
      motor_map=excluded.motor_map,charge_change=excluded.charge_change,measured_at=excluded.measured_at`)
    .run(row.lapKey, row.layoutKey, row.carModel, row.motorMap, row.chargeChange, row.measuredAt);
}

/** The motor map that held the battery on the newest laps of this car on this layout; null when none did. */
export function readHoldingMap(db: Database, layoutKey: string, carModel: string): number | null {
  return holdingMap(db.prepare(`SELECT motor_map AS motorMap, charge_change AS chargeChange FROM live_deployment_laps
    WHERE layout_key=? AND car_model=? ORDER BY measured_at DESC LIMIT ?`).all(layoutKey, carModel, HOLDING_LAPS) as { motorMap: number; chargeChange: number }[]);
}
