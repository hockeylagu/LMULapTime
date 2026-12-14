/**
 * Client-side anonymizer for demo mode and visual showcase captures.
 * Activated only via URL parameter (?demo=1 or ?anonymize=1).
 * Replaces personal driver names, opponent names, dates/timestamps, server details, and file paths.
 */

const OPPONENT_NAMES = [
  'Jean Girard',
  'Cal Naughton Jr.',
  'Lucius Washington',
  'Pierre Leghorn',
  'Jack Weyland',
  'Terry Cheveaux',
  'Herschell Savage',
  'Carley Bobby',
  'Reese Bobby',
  'Michael Rossi',
  'Davide Catani',
  'Marco Bellini',
  'Lucas Moreau',
  'Henrik Lindqvist',
  'Mateo Alvarez',
  'Julian Richter',
  'Tomasz Kowalski',
  'Nicolas Laurent',
  'Elias Bergstrom',
  'Sandro Conti',
  'Rafael Mendes',
  'Oliver Brennan',
  'Florian Weber',
  'Kenji Takahashi',
  'Bastien Mercier',
  'Liam Gallagher',
  'Matteo Ferretti',
  'Stefan Novak',
  'Hugo Delacroix',
  'Gabriel Santos',
  'Victor Halvorsen',
  'Adrian Molina',
  'Damien Chevalier',
  'Niels Vermeer',
  'Kieran Walsh',
  'Pietro Lombardi',
  'Felix Hartmann',
  'Renato Oliveira',
  'Caleb Mercer',
  'Antoine Girard',
  'Jonas Lindholm',
  'Lorenzo Greco',
  'Callum Reid',
  'Soren Bakker',
  'Emilio Navarro',
  'Dario Pellegrini',
  'Toby Ashworth',
  'Maxime Lefevre',
];

const FALLBACK_FIRST_NAMES = [
  'Alex', 'Bruno', 'Carlos', 'Diego', 'Enzo', 'Franco', 'Gavin', 'Hector',
  'Ivan', 'Jules', 'Karl', 'Leon', 'Milan', 'Nico', 'Oscar', 'Paolo',
  'Quinn', 'Roman', 'Simon', 'Theo', 'Ulrich', 'Vince', 'Wes', 'Xavier',
];

const FALLBACK_LAST_NAMES = [
  'Bauer', 'Castillo', 'Dupont', 'Esposito', 'Fischer', 'Gomez', 'Hansen', 'Iversen',
  'Jansen', 'Keller', 'Larson', 'Marino', 'Niemann', 'Ortega', 'Perkins', 'Rinaldi',
  'Sato', 'Tanner', 'Vargas', 'Wagner', 'Yates', 'Zimmer',
];

/** Fixed deterministic offset (~43 days, 5h 23m 17s) so demo dates/times never match real online races. */
const DEMO_DATE_SHIFT_DAYS = 43;
const DEMO_TIME_SHIFT_SECONDS = DEMO_DATE_SHIFT_DAYS * 86_400 + 5 * 3600 + 23 * 60 + 17;
const DEMO_TIME_SHIFT_MS = DEMO_TIME_SHIFT_SECONDS * 1000;

const DRIVER_NAME_KEYS = new Set([
  'driverName',
  'driver',
  'rivalName',
  'compareDriver',
  'baselineDriverName',
  'bestLapDriver',
  'winnerName',
  'leaderName',
]);

const TIMESTAMP_KEYS = new Set([
  'timestamp',
  'lastDriven',
  'lastDrivenTimestamp',
  'lastSessionTimestamp',
  'eventTimestamp',
  'setAt',
  'endedAt',
]);

const DATE_DAY_KEYS = new Set(['sessionDay', 'day']);

const INCIDENT_TEXT_KEYS = new Set(['description', 'details', 'otherVehicle']);

const nameMapping = new Map<string, string>();
const reverseNameMapping = new Map<string, string>();
let detectedPlayerName: string | null = null;

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isDemoMode(): boolean {
  if (typeof window === 'undefined') return false;
  return [...new URLSearchParams(window.location.search)].some(([key, value]) =>
    /^(demo|anonymize)$/i.test(key) && /^(1|true)?$/i.test(value));
}

export function setDemoPlayerName(name: string): void {
  if (name && name !== 'Ricky Bobby') {
    detectedPlayerName = name;
  }
}

function allocateOpponentName(trimmed: string): string {
  const hash = hashString(trimmed);
  for (let offset = 0; offset < OPPONENT_NAMES.length; offset++) {
    const candidate = OPPONENT_NAMES[(hash + offset) % OPPONENT_NAMES.length];
    if (!reverseNameMapping.has(candidate)) {
      return candidate;
    }
  }

  const totalCombos = FALLBACK_FIRST_NAMES.length * FALLBACK_LAST_NAMES.length;
  for (let offset = 0; offset < totalCombos; offset++) {
    const idx = (hash + offset) % totalCombos;
    const first = FALLBACK_FIRST_NAMES[idx % FALLBACK_FIRST_NAMES.length];
    const last = FALLBACK_LAST_NAMES[Math.floor(idx / FALLBACK_FIRST_NAMES.length)];
    const candidate = `${first} ${last}`;
    if (!reverseNameMapping.has(candidate)) {
      return candidate;
    }
  }

  return `Driver ${(hash % 899) + 100}`;
}

export function anonymizeDriverName(name: string | null | undefined): string {
  if (!name) return name ?? '';
  const trimmed = name.trim();
  if (!trimmed) return trimmed;
  if (trimmed === 'Ricky Bobby' || trimmed.toLowerCase() === 'ai' || trimmed.toLowerCase() === 'ghost') {
    return trimmed;
  }

  if (detectedPlayerName && trimmed.toLowerCase() === detectedPlayerName.toLowerCase()) {
    return 'Ricky Bobby';
  }

  const existing = nameMapping.get(trimmed);
  if (existing) return existing;

  const anonymized = allocateOpponentName(trimmed);
  nameMapping.set(trimmed, anonymized);
  reverseNameMapping.set(anonymized, trimmed);
  return anonymized;
}

export function deanonymizeUrl(url: string): string {
  if (!isDemoMode()) return url;
  let decoded = url;
  if (detectedPlayerName) {
    decoded = decoded
      .replace(/Ricky%20Bobby/gi, encodeURIComponent(detectedPlayerName))
      .replace(/Ricky\+Bobby/gi, encodeURIComponent(detectedPlayerName).replace(/%20/g, '+'))
      .replace(/Ricky Bobby/gi, detectedPlayerName);
  }

  for (const [anonymized, original] of reverseNameMapping.entries()) {
    const encodedAnon = encodeURIComponent(anonymized);
    const plusAnon = encodedAnon.replace(/%20/g, '+');
    const encodedOrig = encodeURIComponent(original);
    const plusOrig = encodedOrig.replace(/%20/g, '+');
    if (decoded.includes(encodedAnon)) {
      decoded = decoded.split(encodedAnon).join(encodedOrig);
    }
    if (decoded.includes(plusAnon)) {
      decoded = decoded.split(plusAnon).join(plusOrig);
    }
    if (decoded.includes(anonymized)) {
      decoded = decoded.split(anonymized).join(original);
    }
  }
  return decoded;
}

export function anonymizePath(pathStr: string): string {
  if (typeof pathStr !== 'string') return pathStr;
  return pathStr
    .replace(/[A-Za-z]:\\[Uu]sers\\[^\\]+\\[^\\/]+/g, 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Le Mans Ultimate')
    .replace(/[A-Za-z]:\/[Uu]sers\/[^/]+\/[^/]+/g, 'C:/Program Files (x86)/Steam/steamapps/common/Le Mans Ultimate')
    .replace(/[A-Za-z]:\\[Dd]ocuments\\[^\\]+/g, 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Le Mans Ultimate')
    .replace(/[A-Za-z]:\/[Dd]ocuments\/[^/]+/g, 'C:/Program Files (x86)/Steam/steamapps/common/Le Mans Ultimate');
}

export function anonymizeTimestamp(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return value;
  const isMs = value >= 1e12;
  const shifted = value - (isMs ? DEMO_TIME_SHIFT_MS : DEMO_TIME_SHIFT_SECONDS);
  return shifted > 0 ? shifted : value;
}

export function anonymizeDateString(value: string): string {
  // Full timestamp: YYYY/MM/DD HH:MM:SS or YYYY-MM-DD HH:MM:SS
  const fullMatch = /^(\d{4})([/-])(\d{2})\2(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (fullMatch) {
    const [, y, sep, m, d, hh, mm, ss] = fullMatch;
    const ms = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
    const shifted = new Date(ms - DEMO_TIME_SHIFT_MS);
    return `${shifted.getUTCFullYear()}${sep}${pad2(shifted.getUTCMonth() + 1)}${sep}${pad2(shifted.getUTCDate())} ${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}:${pad2(shifted.getUTCSeconds())}`;
  }

  // Date only: YYYY/MM/DD or YYYY-MM-DD
  const dayMatch = /^(\d{4})([/-])(\d{2})\2(\d{2})$/.exec(value);
  if (dayMatch) {
    const [, y, sep, m, d] = dayMatch;
    const ms = Date.UTC(Number(y), Number(m) - 1, Number(d));
    const shifted = new Date(ms - DEMO_DATE_SHIFT_DAYS * 86_400_000);
    return `${shifted.getUTCFullYear()}${sep}${pad2(shifted.getUTCMonth() + 1)}${sep}${pad2(shifted.getUTCDate())}`;
  }

  return value;
}

function scrubEmbeddedDates(text: string): string {
  return text.replace(/\b\d{4}[/-]\d{2}[/-]\d{2}(?: \d{2}:\d{2}:\d{2})?\b/g, (match) => anonymizeDateString(match));
}

function scrubPlayerNameInText(text: string): string {
  let result = anonymizePath(text);
  if (detectedPlayerName) {
    result = result.replace(new RegExp(escapeRegExp(detectedPlayerName), 'gi'), 'Ricky Bobby');
  }
  return result;
}

function anonymizeIncidentText(text: string): string {
  let result = scrubPlayerNameInText(text);
  // LMU incident logs format drivers as "Driver Name(12)"
  result = result.replace(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .'-]{1,40})\((\d{1,3})\)/g, (_match, rawName: string, slot: string) => {
    const trimmed = rawName.trim();
    if (!trimmed || /^(immovable|wall|barrier|track|pit|safety car)$/i.test(trimmed)) {
      return `${rawName}(${slot})`;
    }
    return `${anonymizeDriverName(trimmed)}(${slot})`;
  });
  return result;
}

function isDriverObject(obj: Record<string, unknown>): boolean {
  return Boolean(
    obj.carType ||
    obj.carClass ||
    obj.laps ||
    obj.driverSlot !== undefined ||
    obj.slot !== undefined ||
    obj.isPlayer !== undefined ||
    obj.sameClass !== undefined,
  );
}

/**
 * Deep recursive anonymizer for API JSON payloads.
 */
export function anonymizePayload<T>(data: T): T {
  if (!data || typeof data !== 'object') {
    if (typeof data === 'string') {
      return scrubPlayerNameInText(data) as unknown as T;
    }
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item: unknown) => anonymizePayload(item)) as unknown as T;
  }

  const obj = data as Record<string, unknown>;
  const copy: Record<string, unknown> = {};

  if (typeof obj.playerName === 'string' && obj.playerName) {
    setDemoPlayerName(obj.playerName);
  } else if (obj.isPlayer === true) {
    if (typeof obj.name === 'string' && obj.name) setDemoPlayerName(obj.name);
    else if (typeof obj.driverName === 'string' && obj.driverName) setDemoPlayerName(obj.driverName);
  }

  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'string') {
      if (key === 'playerName') {
        copy[key] = 'Ricky Bobby';
      } else if (DRIVER_NAME_KEYS.has(key) || (key === 'name' && isDriverObject(obj))) {
        copy[key] = anonymizeDriverName(value);
      } else if (key === 'timeString' || DATE_DAY_KEYS.has(key)) {
        copy[key] = anonymizeDateString(value);
      } else if (INCIDENT_TEXT_KEYS.has(key)) {
        copy[key] = anonymizeIncidentText(value);
      } else if (key === 'serverName' && value.trim()) {
        copy[key] = 'LMU Online Server';
      } else if (key === 'sublabel' || key === 'title') {
        copy[key] = scrubEmbeddedDates(scrubPlayerNameInText(value));
      } else {
        copy[key] = scrubPlayerNameInText(value);
      }
    } else if (typeof value === 'number') {
      if (TIMESTAMP_KEYS.has(key)) {
        copy[key] = anonymizeTimestamp(value);
      } else if (key === 'splitNo' && value > 0) {
        copy[key] = ((value + 2) % 6) + 1;
      } else {
        copy[key] = value;
      }
    } else {
      copy[key] = anonymizePayload(value);
    }
  }

  return copy as T;
}
