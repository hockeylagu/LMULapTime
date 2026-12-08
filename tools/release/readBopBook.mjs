import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

// Reads one of LMU's public Balance of Performance books (the help centre's "Balance of Performance Books" PDF) into
// shared/domain/bop/books/<version>.json: one car row per line, per track. Usage:
//   node tools/release/readBopBook.mjs <book.pdf> <version> [out.json]
// The PDF reader is minimal on purpose (no dependency): FlateDecode streams, ToUnicode CMaps, text placed by Tm/Td/cm,
// and a TJ array split into table cells where its kerning jumps more than 1000 units. Each page becomes lines of
// cells (`a | b | c`) by height; the book reader then takes the track, the date and each class table's car rows.
/** @typedef {{s: Buffer}} PdfString
 * @typedef {{name: string}} PdfName
 * @typedef {PdfString | PdfName | number | '[' | ']'} PdfOperand
 * @typedef {[Map<number, string>, number]} PdfFont
 * @typedef {[string, string]} JsonField a key and its JSON text, so a book number keeps the book's own form (1.0)
 */

/** Python's whitespace (str.strip, \s), so the cell text matches the reader this tool was checked against. */
const WS = '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const BYTE_WS = '\\t\\n\\v\\f\\r ';
/** @param {string} text */
const strip = text => text.replace(new RegExp(`^[${WS}]+|[${WS}]+$`, 'g'), '');

/** @param {Buffer} raw @returns {Buffer} */
function inflate(raw) {
  try { return zlib.inflateSync(raw); } catch {
    try { return zlib.inflateSync(raw, {finishFlush: zlib.constants.Z_SYNC_FLUSH}); } catch { return Buffer.alloc(0); }
  }
}

/** Python's round(value, 1): ties to even. @param {number} value */
function round1(value) {
  const tenths = value * 10;
  const floor = Math.floor(tenths);
  if (tenths - floor === 0.5) return (floor % 2 === 0 ? floor : floor + 1) / 10;
  return Number(value.toFixed(1));
}

/** The text of a PDF, one `=== PAGE n` block a page, a line of ` | `-joined cells per height.
 * @param {Buffer} pdf @returns {string[]} each page's text
 */
export function readPdfPages(pdf) {
  const data = pdf.toString('latin1');
  /** @type {Map<number, string>} */
  const objects = new Map();
  for (const m of data.matchAll(/(\d+) 0 obj(.*?)endobj/gs)) objects.set(Number(m[1]), m[2]);
  const object = (/** @type {number} */ n) => {
    const body = objects.get(n);
    if (body === undefined) throw Error(`Missing PDF object ${n}`);
    return body;
  };
  const stream = (/** @type {number} */ n) => {
    const m = /stream\r?\n(.*)endstream/s.exec(object(n));
    return m ? inflate(Buffer.from(m[1], 'latin1')) : Buffer.alloc(0);
  };
  /** @param {number} n @returns {PdfFont} */
  const cmap = n => {
    const text = stream(n).toString('latin1');
    /** @type {Map<number, string>} */
    const map = new Map();
    const utf16 = new TextDecoder('utf-16be');
    for (const block of text.matchAll(/beginbfchar(.*?)endbfchar/gs)) {
      for (const m of block[1].matchAll(new RegExp(`<([0-9A-Fa-f]+)>[${BYTE_WS}]*<([0-9A-Fa-f]+)>`, 'g'))) {
        map.set(parseInt(m[1], 16), utf16.decode(Buffer.from(m[2], 'hex')));
      }
    }
    for (const block of text.matchAll(/beginbfrange(.*?)endbfrange/gs)) {
      for (const m of block[1].matchAll(new RegExp(`<([0-9A-Fa-f]+)>[${BYTE_WS}]*<([0-9A-Fa-f]+)>[${BYTE_WS}]*<([0-9A-Fa-f]+)>`, 'g'))) {
        const first = parseInt(m[1], 16);
        const last = parseInt(m[2], 16);
        // The destination is UTF-16BE and may be several units (a ligature such as `ti`); the range steps its last unit.
        const start = Buffer.from(m[3], 'hex');
        for (let code = first; code <= last; code++) {
          const dst = Buffer.from(start);
          dst.writeUInt16BE(start.readUInt16BE(start.length - 2) + code - first, start.length - 2);
          map.set(code, utf16.decode(dst));
        }
      }
    }
    const wide = new RegExp(`<[0-9A-Fa-f]{4}>[${BYTE_WS}]*<[0-9A-Fa-f]{4}>[${BYTE_WS}]*endcodespacerange`).test(text);
    return [map, wide ? 2 : 1];
  };
  const ref = (/** @type {string} */ body, /** @type {string} */ key) => {
    const m = new RegExp(`/${key}[${BYTE_WS}]*(\\d+) 0 R`).exec(body);
    return m ? Number(m[1]) : null;
  };
  const dictBody = (/** @type {string} */ body, /** @type {string} */ key) => {
    const n = ref(body, key);
    if (n !== null) return object(n);
    const m = new RegExp(`/${key}[${BYTE_WS}]*<<(.*?)>>`, 's').exec(body);
    return m ? m[1] : '';
  };

  /** @type {number[]} */
  const order = [];
  const walk = (/** @type {number} */ n) => {
    const body = object(n);
    if (new RegExp(`/Type[${BYTE_WS}]*/Pages`).test(body)) {
      const kids = /\/Kids[\t\n\v\f\r ]*\[(.*?)\]/s.exec(body);
      for (const m of (kids?.[1] ?? '').matchAll(/(\d+) 0 R/g)) walk(Number(m[1]));
    } else order.push(n);
  };
  const root = [...objects].find(([, body]) => new RegExp(`/Type[${BYTE_WS}]*/Pages`).test(body) && !body.includes('/Parent'));
  if (!root) throw Error('No page tree');
  walk(root[0]);

  // A literal string runs to its first unescaped `)`: a font may give a glyph the code 0x29 (`\)` in the string).
  const token = new RegExp(`\\((?:\\\\[^]|[^\\\\)])*\\)|<[0-9A-Fa-f${BYTE_WS}]*>|\\[|\\]|/[^${BYTE_WS}/\\[\\]()<>]+|[-+]?\\d*\\.?\\d+|[A-Za-z'"*]+`, 'g');
  return order.map(pageNumber => {
    const page = object(pageNumber);
    const fonts = dictBody(dictBody(page, 'Resources'), 'Font');
    /** @type {Map<string, PdfFont>} */
    const fontMap = new Map();
    for (const m of fonts.matchAll(new RegExp(`/(\\w+)[${BYTE_WS}]*(\\d+) 0 R`, 'g'))) {
      const toUnicode = ref(object(Number(m[2])), 'ToUnicode');
      fontMap.set(m[1], toUnicode === null ? [new Map(), 1] : cmap(toUnicode));
    }
    const contents = new RegExp(`/Contents[${BYTE_WS}]*(\\[.*?\\]|\\d+ 0 R)`, 's').exec(page);
    if (!contents) throw Error(`Page object ${pageNumber} has no contents`);
    const content = Buffer.concat([...contents[1].matchAll(/(\d+) 0 R/g)].map(m => stream(Number(m[1])))).toString('latin1');

    /** @type {Array<[number, number, string]>} */
    const items = [];
    /** @type {PdfOperand[]} */
    let stack = [];
    /** @type {PdfFont} */
    let font = [new Map(), 1];
    let tm = [1, 0, 0, 1, 0, 0];
    let lm = [0, 0];
    let ctm = [1, 0, 0, 1, 0, 0];
    /** @type {number[][]} */
    const saved = [];
    const num = (/** @type {number} */ back) => /** @type {number} */ (stack[stack.length - back]);
    const lastNumbers = () => /** @type {number[]} */ (stack.slice(-6));
    const show = (/** @type {Buffer} */ bytes) => {
      const [map, width] = font;
      let text = '';
      for (let i = 0; i < bytes.length; i += width) {
        const code = bytes.subarray(i, i + width).reduce((value, byte) => value * 256 + byte, 0);
        text += map.get(code) ?? (width === 1 ? String.fromCharCode(code) : '?');
      }
      items.push([round1(-(tm[5] * ctm[3] + ctm[5])), tm[4] * ctm[0] + ctm[4], text]);
    };
    for (const [t] of content.matchAll(token)) {
      if (t.startsWith('(')) stack.push({s: unescape(Buffer.from(t.slice(1, -1), 'latin1'))});
      else if (t.startsWith('<')) stack.push({s: Buffer.from(t.slice(1, -1).replace(new RegExp(`[${BYTE_WS}]`, 'g'), ''), 'hex')});
      else if (t === '[' || t === ']') stack.push(t);
      else if (t.startsWith('/')) stack.push({name: t.slice(1)});
      else if (/^[-+]?\d*\.?\d+$/.test(t)) stack.push(Number(t));
      else {
        if (t === 'Tf') {
          const name = stack[stack.length - 2];
          font = (typeof name === 'object' && 'name' in name ? fontMap.get(name.name) : undefined) ?? [new Map(), 1];
        } else if (t === 'Tm') { tm = lastNumbers(); lm = [tm[4], tm[5]]; }
        else if (t === 'Td' || t === 'TD') { lm = [lm[0] + num(2) * tm[0], lm[1] + num(1) * tm[3]]; tm = [...tm.slice(0, 4), ...lm]; }
        else if (t === 'BT') { tm = [1, 0, 0, 1, 0, 0]; lm = [0, 0]; }
        else if (t === 'cm') {
          const a = lastNumbers();
          ctm = [a[0] * ctm[0], 0, 0, a[3] * ctm[3], a[4] * ctm[0] + ctm[4], a[5] * ctm[3] + ctm[5]];
        } else if (t === 'q') saved.push([...ctm]);
        else if (t === 'Q') ctm = saved.pop() ?? ctm;
        else if (t === 'Tj') {
          const top = stack[stack.length - 1];
          if (typeof top === 'object' && 's' in top) show(top.s);
        } else if (t === 'TJ') {
          let start = stack.length - 1;
          while (start >= 0 && stack[start] !== '[') start--;
          let segment = Buffer.alloc(0);
          for (const operand of stack.slice(Math.max(start, 0))) {
            if (typeof operand === 'object' && 's' in operand) segment = Buffer.concat([segment, operand.s]);
            else if (typeof operand === 'number' && operand < -1000) {
              // A wide gap inside one TJ starts a new table cell; the nudge keeps the cells' order.
              if (segment.length) { show(segment); segment = Buffer.alloc(0); }
              tm = [...tm.slice(0, 4), tm[4] + 0.01, tm[5]];
            }
          }
          if (segment.length) show(segment);
        }
        stack = [];
      }
    }
    /** @type {Array<[number, Array<[number, string]>]>} */
    const rows = [];
    for (const [y, x, text] of items) {
      const row = rows.find(([key]) => Math.abs(key - y) < 2) ?? rows[rows.push([y, []]) - 1];
      row[1].push([x, text]);
    }
    rows.sort((a, b) => a[0] - b[0]);
    // A line break inside a cell splits the line as the text dump it was checked against did.
    return rows.map(([, cells]) => cells.sort(byPlace).map(([, text]) => text).join(' | ')).join('\n').replace(/\r/g, '\n');
  });
}

/** Cells of a line left to right (equal places by text). @param {[number, string]} a @param {[number, string]} b */
function byPlace(a, b) {
  if (a[0] !== b[0]) return a[0] - b[0];
  return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0;
}

/** JSON object fields from their texts. @param {JsonField[]} list */
const fields = list => list.map(([name, value]) => `${JSON.stringify(name)}: ${value}`).join(', ');

/** A PDF string's escapes. @param {Buffer} bytes */
function unescape(bytes) {
  /** @type {number[]} */
  const out = [];
  const escapes = new Map([[110, 10], [114, 13], [116, 9], [98, 8], [102, 12]]);
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== 92) { out.push(bytes[i]); continue; }
    i++;
    if (i >= bytes.length) break;
    if (bytes[i] >= 48 && bytes[i] <= 55) {
      let end = i;
      while (end < bytes.length && end < i + 3 && bytes[end] >= 48 && bytes[end] <= 55) end++;
      out.push(parseInt(bytes.subarray(i, end).toString('latin1'), 8) & 255);
      i = end - 1;
      continue;
    }
    out.push(escapes.get(bytes[i]) ?? bytes[i]);
  }
  return Buffer.from(out);
}

/** The book's track headings (lower case) → the app's name and layouts; a new heading stops the tool. */
const TRACKS = new Map(/** @type {Array<[string, [string, string[]]]>} */ ([
  ['bahrain', ['Bahrain', ['bahrain_wec', 'bahrain_endurance', 'bahrain_outer', 'bahrain_paddock']]],
  ['barcelona', ['Barcelona', ['barcelona_gp']]],
  ['cota', ['COTA', ['cota_gp', 'cota_national']]],
  ['daytona', ['Daytona', ['daytona_road_course']]],
  ['fuji', ['Fuji', ['fuji_chicane', 'fuji_classic']]],
  ['imola', ['Imola', ['imola_gp']]],
  ['indianapolis', ['Indianapolis', ['indianapolis_rc']]],
  ['interlagos', ['Interlagos', ['interlagos_gp']]],
  ['laguna seca', ['Laguna Seca', ['laguna_seca']]],
  ['le mans', ['Le Mans', ['sarthe_full']]],
  ['le mans mulsanne', ['Le Mans Mulsanne', ['sarthe_mulsanne']]],
  ['long beach', ['Long Beach', ['long_beach']]],
  ['monza', ['Monza', ['monza_gp']]],
  ['monza grande', ['Monza Grande', ['monza_curvagrande']]],
  ['paul ricard', ['Paul Ricard', ['paul_ricard_3a']]],
  ['paul ricard 1a', ['Paul Ricard 1A', ['paul_ricard_1a', 'paul_ricard_1a_v2', 'paul_ricard_1a_v2_short']]],
  ['portimao', ['Portimao', ['portimao_wec']]],
  ['qatar', ['Qatar', ['qatar_gp', 'qatar_short']]],
  ['road atlanta', ['Road Atlanta', ['road_atlanta']]],
  ['sebring', ['Sebring', ['sebring_full', 'sebring_school']]],
  ['silverstone', ['Silverstone', ['silverstone_wec', 'silverstone_national', 'silverstone_international']]],
  ['spa', ['Spa', ['spa_gp']]],
  ['watkins glen', ['Watkins Glen', ['watkins_glen_gp', 'watkins_glen_short']]],
]));
/** The book's first cell of a car row per class → the app's car id (`carModelId`). */
const CARS = /** @type {Record<string, Record<string, string>>} */ ({
  Hyper: {
    Alpine: 'hyper-alpine-a424', 'Aston Martin': 'hyper-aston-martin-valkyrie-lmh', BMW: 'hyper-bmw-m-hybrid-v8',
    Cadillac: 'hyper-cadillac-v-series-r', Ferrari: 'hyper-ferrari-499p', Genesis: 'hyper-genesis-gmr-001',
    Glickenhaus: 'hyper-glickenhaus-scg007', Isotta: 'hyper-isotta-fraschini-tipo6', Lamborghini: 'hyper-lamborghini-sc63',
    '9x8': 'hyper-peugeot-9x8', '9x8 Evo': 'hyper-peugeot-9x8', Porsche: 'hyper-porsche-963', Toyota: 'hyper-toyota-gr010',
    Vanwall: 'hyper-vanwall-680',
  },
  GT3: {
    'Aston Martin': 'gt3-aston-martin-vantage-amr-lmgt3', BMW: 'gt3-bmw-m4-lmgt3', Corvette: 'gt3-chevrolet-corvette-z06-lmgt3-r',
    Ferrari: 'gt3-ferrari-296-lmgt3', Ford: 'gt3-ford-mustang-lmgt3', Lamborghini: 'gt3-lamborghini-huracan-lmgt3-evo2',
    Lexus: 'gt3-lexus-rcf-lmgt3', McLaren: 'gt3-mclaren-720s-lmgt3-evo', Mercedes: 'gt3-mercedes-amg-lmgt3',
    Porsche: 'gt3-porsche-911-gt3-r-lmgt3',
  },
  GTE: {
    'Aston Martin': 'gte-aston-martin-vantage-amr', Corvette: 'gte-corvette-c8-r-gte', Ferrari: 'gte-ferrari-488-gte-evo',
    Porsche: 'gte-porsche-911-rsr-19',
  },
  LMP2: {'07 ELMS': 'lmp2-elms-oreca-07', '07 WEC': 'lmp2-oreca-07'},
  LMP3: {ADESS: 'lmp3-adess-ad25-lmp3', Duqueine: 'lmp3-duqueine-d09-p3', Ginetta: 'lmp3-ginetta-g61-lt-p325-evo', Ligier: 'lmp3-ligier-js-p325'},
});
const SECTIONS = /** @type {Array<[string, string]>} */ ([['HYPERCAR', 'Hyper'], ['LMGT3', 'GT3'], ['LMGTE', 'GTE'], ['LMP2', 'LMP2'], ['LMP3', 'LMP3']]);
const COLUMNS = /** @type {Record<string, string[]>} */ ({
  Hyper: ['minWeightKg', 'powerStage1Kw', 'stage1EndKph', 'stage2StartKph', 'powerStage2Kw', 'deployMinKph', 'stintEnergyMJ', 'dockingSeconds'],
  GT3: ['minWeightKg', 'powerStage1Pct', 'stage1EndKph', 'stage2StartKph', 'powerStage2Pct', 'stintEnergyMJ', 'rearWingMinDeg', 'rearWingMaxDeg', 'minRideHeightMm'],
  GTE: ['minWeightKg', 'powerPct', 'fuelTankL', 'refuelLitresPerSecond'],
  LMP3: ['minWeightKg'],
});
const WORD = /^[\p{L}\p{N}_]$/u;

/** A book number as JSON text, the change note "(+5)" dropped; null for "-". A decimal point keeps a decimal (1.0).
 * @param {string} cell @returns {string | null}
 */
function bookNumber(cell) {
  const text = strip(cell).replace(new RegExp(`[${WS}]*\\([+-][\\p{Nd}.]*\\)?$`, 'u'), '');
  if (text === '-') return null;
  const value = Number(text);
  if (!text.includes('.')) {
    if (!/^[+-]?\d+$/.test(text)) throw Error(`Not a number: ${cell}`);
    return String(value);
  }
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) || !Number.isFinite(value)) throw Error(`Not a number: ${cell}`);
  if (Object.is(value, -0)) return '-0.0';
  return Number.isInteger(value) ? `${value}.0` : String(value);
}

/** The book's cars per track, from the page texts.
 * @param {string[]} pages @param {string} version @returns {string} the JSON file
 */
export function readBopBook(pages, version) {
  let date = null;
  /** @type {Map<string, {name: string, layoutKeys: string[], compounds: string[] | null, ambient: string | null, cars: JsonField[][]}>} */
  const tracks = new Map();
  for (const page of pages) {
    const lines = strip(page).split('\n').filter(line => strip(line));
    if (lines.length < 3 || !lines[0].includes('Date')) continue;
    const day = /Date (\d\d)\/(\d\d)\/(\d{4})/.exec(lines[0]);
    if (!day) throw Error(`No date in ${lines[0]}`);
    date = `${day[3]}-${day[2]}-${day[1]}`;
    const heading = strip(lines[1]).toLowerCase();
    const known = TRACKS.get(heading);
    if (!known) throw Error(`Unknown track ${heading}: add it to TRACKS`);
    let track = tracks.get(heading);
    if (!track) {
      track = {name: known[0], layoutKeys: known[1], compounds: null, ambient: null, cars: []};
      tracks.set(heading, track);
    }
    const compounds = /Dry Tyre Compounds \|([^\n]*)/.exec(page);
    if (compounds) track.compounds = compounds[1].match(/Soft|Medium|Hard|Wet/g) ?? [];
    let section = null;
    // The GTE table puts the fuel tank before the power in the 1.4 books and after it from 1.5; its units row shows which.
    let gteTankFirst = false;
    for (const line of lines) {
      for (const [prefix, name] of SECTIONS) if (line.startsWith(prefix) && !WORD.test(line.charAt(prefix.length))) section = name;
      if (section === 'GTE' && line.startsWith('[kg]')) gteTankFirst = line.indexOf('[L]') < line.indexOf('[%]');
      if (section === 'Hyper' && /^(?:0\.\p{Nd}+|1)$/u.test(strip(line))) {
        const value = Number(line);
        track.ambient = Number.isInteger(value) ? `${value}.0` : String(value);
      }
      const cells = line.split('|').map(strip);
      if (!section || !Object.hasOwn(CARS[section], cells[0])) continue;
      const key = cells[0];
      let rest = cells.slice(1);
      // A model column when the row has one cell more than the class's numbers (the Porsche 963's model "963" is a number).
      if (section !== 'LMP2' && rest.length > COLUMNS[section].length) rest = rest.slice(1);
      /** @type {JsonField[]} */
      const row = [['class', JSON.stringify(section)], ['car', JSON.stringify(CARS[section][key])]];
      if (key.startsWith('9x8')) row.push(['variant', JSON.stringify(key)]);
      /** @type {Array<[string, string | null]>} */
      let values;
      try {
        if (section === 'LMP2') {
          // The RPM's footnote mark (8500 in 6th gear) is its own cell in some books and joined to the number in others.
          const r = rest.map(cell => cell.replace(/²$/, '')).filter(cell => cell !== '');
          if (r.length < 4) throw Error('missing columns');
          values = [['minWeightKg', bookNumber(r[0])], ['power', JSON.stringify(r[1])], ['maxRpm', bookNumber(r[2])], ['fuelTankL', bookNumber(r[3])]];
        } else {
          const columns = COLUMNS[section];
          if (section === 'LMP3' && !rest.length) throw Error('missing columns');
          const cellsInOrder = section === 'GTE' && gteTankFirst ? [rest[0], rest[2], rest[1], rest[3]] : rest;
          values = cellsInOrder.slice(0, columns.length).map((cell, i) => [columns[i], bookNumber(cell)]);
        }
      } catch (error) {
        throw Error(`${heading} ${section} ${line}: ${error instanceof Error ? error.message : String(error)}`, {cause: error});
      }
      if (values.some(([name, value]) => value === null && name !== 'deployMinKph')) throw Error(`A missing value in ${heading} ${line}`);
      track.cars.push([...row, ...values.map(([name, value]) => /** @type {JsonField} */ ([name, value ?? 'null']))]);
    }
  }
  if (!date) throw Error('No track page found');
  const trackText = [...tracks.values()].map(track => `  {${fields([
    ['name', JSON.stringify(track.name)], ['layoutKeys', `[${track.layoutKeys.map(k => JSON.stringify(k)).join(', ')}]`],
    ['dryHypercarCompounds', track.compounds ? `[${track.compounds.map(c => JSON.stringify(c)).join(', ')}]` : 'null'],
    ['ambientCorrection', track.ambient ?? 'null'],
  ])}, "cars": [\n${track.cars.map(car => `    {${fields(car)}}`).join(',\n')}\n  ]}`);
  return `{\n "version": ${JSON.stringify(version)},\n "date": ${JSON.stringify(date)},\n "tracks": [\n${trackText.join(',\n')}\n ]\n}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [pdfPath, version, outPath] = process.argv.slice(2);
  if (!pdfPath || !version) {
    console.error('Usage: node tools/release/readBopBook.mjs <book.pdf> <version> [out.json]');
    process.exit(1);
  }
  const out = outPath ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '../../shared/domain/bop/books', `${version}.json`);
  fs.writeFileSync(out, readBopBook(readPdfPages(fs.readFileSync(pdfPath)), version));
  console.log(`Wrote ${out}`);
}
