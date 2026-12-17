/** A driver name as matching compares it: trimmed and case-insensitive; empty for a blank name. */
export function driverNameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Each non-blank name key and its driver, or null when several drivers share it. */
function uniqueByName<T extends { name: string }>(drivers: readonly T[]): Map<string, T | null> {
  const byKey = new Map<string, T | null>();
  for (const driver of drivers) {
    const key = driverNameKey(driver.name);
    if (key) byKey.set(key, byKey.has(key) ? null : driver);
  }
  return byKey;
}

/**
 * The session drivers of a replay's drivers, matched by name: a pair only when the name is unique on both sides, never
 * a guess. Keys are the replay drivers.
 */
export function matchReplayDrivers<S extends { name: string }, R extends { name: string }>(
  sessionDrivers: readonly S[],
  replayDrivers: readonly R[],
): Map<R, S> {
  const sessionByKey = uniqueByName(sessionDrivers);
  const matches = new Map<R, S>();
  for (const [key, replayDriver] of uniqueByName(replayDrivers)) {
    const sessionDriver = sessionByKey.get(key);
    if (replayDriver && sessionDriver) matches.set(replayDriver, sessionDriver);
  }
  return matches;
}
