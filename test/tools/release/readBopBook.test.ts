import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readBopBook, readPdfPages } from '../../../tools/release/readBopBook.mjs';

function stream(text: string): Buffer {
  const data = zlib.deflateSync(Buffer.from(text, 'latin1'));
  return Buffer.concat([Buffer.from(`<< /Length ${data.length} /Filter /FlateDecode >>\nstream\n`), data, Buffer.from('\nendstream')]);
}

/** A one-page PDF with a deflated content stream and a font whose ToUnicode maps two-byte codes. */
function pdf(content: string): Buffer {
  const cmap = '1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0001> <0041> <0002> <00B2> endbfchar '
    + '3 beginbfrange <0010> <0012> <0030> <0029> <0029> <0034> <0022> <0023> <00740069> endbfrange';
  const objects = [
    Buffer.from('<< /Type /Pages /Kids [2 0 R] /Count 1 >>'),
    Buffer.from('<< /Type /Page /Parent 1 0 R /Resources 7 0 R /Contents 4 0 R >>'),
    Buffer.from('<< /Type /Font /ToUnicode 6 0 R >>'),
    stream(content),
    Buffer.from('<< /Type /Font >>'),
    stream(cmap),
    Buffer.from('<< /Font << /F1 3 0 R /F2 5 0 R >> >>'),
  ];
  return Buffer.concat(objects.flatMap((body, i) => [Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from('\nendobj\n')]));
}

const page = [
  'Road Atlanta | Date 06/10/2026',
  'ROAD ATLANTA',
  'Dry Tyre Compounds | Soft | Medium | Version 1.4.3',
  'HYPERCAR | Minimum',
  'Ferrari | 499P | 1163 | 471 | 250 | 250 | 471 | 190 | 901 | 1.2',
  '9x8 Evo | 1162 | 466 | 250 | 250 | 463.4 | 190 | 881 | 1.2',
  'Vanwall | Vandervell 680 | 1112 | 494 | 250 | 250 | 494 | - | 920 | 0.0',
  '0.9494',
  'LMGT3 | Minimum',
  'BMW | M4 | 1427 (+5 | 87 | 190 | 200 | 87.5 | 775 | 0.6 | 3.85 (-0.65 | 51 (+1',
  'LMP2 | Minimum',
  '07 ELMS | 1005 | ² | Base | 8750 | 75',
].join('\n');

/** A page with one GTE row under the given units row, and an LMP2 row whose RPM carries its footnote mark. */
const gteBook = (units: string, row: string) => readBopBook([[
  'Road Atlanta | Date 08/12/2026', 'ROAD ATLANTA', 'LMGTE | Minimum', units, `Porsche | 911 RSR-19 | ${row}`,
  'LMP2 | Minimum', '07 WEC | 1032 | Reduced | 8000² | 63',
].join('\n')], '1.5');

describe('BoP book reader', () => {
  it('reads car rows per class into one line each, keeping the book\'s numbers and the Peugeot generation', () => {
    expect(readBopBook([page], '1.4.3')).toBe(`{
 "version": "1.4.3",
 "date": "2026-10-06",
 "tracks": [
  {"name": "Road Atlanta", "layoutKeys": ["road_atlanta"], "dryHypercarCompounds": ["Soft", "Medium"], "ambientCorrection": 0.9494, "cars": [
    {"class": "Hyper", "car": "hyper-ferrari-499p", "minWeightKg": 1163, "powerStage1Kw": 471, "stage1EndKph": 250, "stage2StartKph": 250, "powerStage2Kw": 471, "deployMinKph": 190, "stintEnergyMJ": 901, "dockingSeconds": 1.2},
    {"class": "Hyper", "car": "hyper-peugeot-9x8", "variant": "9x8 Evo", "minWeightKg": 1162, "powerStage1Kw": 466, "stage1EndKph": 250, "stage2StartKph": 250, "powerStage2Kw": 463.4, "deployMinKph": 190, "stintEnergyMJ": 881, "dockingSeconds": 1.2},
    {"class": "Hyper", "car": "hyper-vanwall-680", "minWeightKg": 1112, "powerStage1Kw": 494, "stage1EndKph": 250, "stage2StartKph": 250, "powerStage2Kw": 494, "deployMinKph": null, "stintEnergyMJ": 920, "dockingSeconds": 0.0},
    {"class": "GT3", "car": "gt3-bmw-m4-lmgt3", "minWeightKg": 1427, "powerStage1Pct": 87, "stage1EndKph": 190, "stage2StartKph": 200, "powerStage2Pct": 87.5, "stintEnergyMJ": 775, "rearWingMinDeg": 0.6, "rearWingMaxDeg": 3.85, "minRideHeightMm": 51},
    {"class": "LMP2", "car": "lmp2-elms-oreca-07", "minWeightKg": 1005, "power": "Base", "maxRpm": 8750, "fuelTankL": 75}
  ]}
 ]
}
`);
  });

  it('reads PDF text into lines of cells, top to bottom, a wide TJ gap starting a cell', () => {
    const content = 'q 1 0 0 1 0 0 cm BT /F2 10 Tf 1 0 0 1 50 700 Tm (Head\\101) Tj ET '
      + 'BT /F1 10 Tf 1 0 0 1 50 650 Tm [<0001> -2000 <00100011> 5 <0012>] TJ 0 -50 Td <0002> Tj ET Q';
    expect(readPdfPages(pdf(content))).toEqual(['HeadA\nA | 012\n²']);
  });

  it('reads an escaped ) in a string as its code and a several-unit range destination as text', () => {
    const content = 'BT /F1 10 Tf 1 0 0 1 50 700 Tm (\\000\\)\\000\\042\\000\\043) Tj ET';
    expect(readPdfPages(pdf(content))).toEqual(['4titj']);
  });

  it('reads the GTE power and tank in the order the units row gives, and an RPM with its footnote mark joined', () => {
    const porsche = '"minWeightKg": 1398, "powerPct": 100, "fuelTankL": 98, "refuelLitresPerSecond": 3.2666';
    expect(gteBook('[kg] | [%] | [L] | [L/s]', '1398 | 100 | 98 | 3.2666 | Standard')).toContain(porsche);
    expect(gteBook('[kg] | [L] | [L/s] | [%]', '1398 | 98 | 100 | 3.2666 | Standard')).toContain(porsche);
    expect(gteBook('[kg] | [%] | [L] | [L/s]', '1398 | 100 | 98 | 3.2666')).toContain('"maxRpm": 8000, "fuelTankL": 63');
  });

  it('stops on a track it does not know', () => {
    expect(() => readBopBook([page.replace('ROAD ATLANTA', 'Nordschleife')], '9.9')).toThrow(/Unknown track nordschleife/);
  });
});
