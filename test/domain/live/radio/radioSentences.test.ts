import { describe, expect, it } from 'vitest';
import { radioSentences, spokenTurn } from '../../../../shared/domain/live/radio/radioSentences.js';
import { DEMO_RADIO_CALLS } from '../../../../src/components/live/demo/demoRadio.js';
import { callSentences, clipFile } from '../../../../src/components/live/voice/callPieces.js';

describe("the engineer's clip library", () => {
  const library = radioSentences();
  const known = new Set(library);

  it('covers every sentence of the example calls', () => {
    const missing = DEMO_RADIO_CALLS.flatMap(group => group.calls.flatMap(call => callSentences(call.text))).filter(sentence => !known.has(sentence));
    expect(missing).toEqual([]);
  });

  it('starts with the calls that matter most and gives each sentence its own file', () => {
    expect(library[0]).toBe('Box this lap.');
    expect(known.has('Last lap, push.')).toBe(false);
    for (const sentence of ['IC, green flag.', 'IC green flag.', 'Twenty minutes to go.', 'Formation lap in 1 minutes.', 'Formation lap in 11 minutes.']) {
      expect(known.has(sentence), sentence).toBe(false);
    }
    expect(library.filter(sentence => /^Blue flag|^Pit menu (?!good)/.test(sentence))).toEqual([]);
    expect(new Set(library.map(clipFile)).size).toBe(library.length);
    for (const sentence of ['Front left puncture.', 'Yellow, Turn 10A.', 'Tertre Rouge clear.', 'Energy 0 percent.', 'New wet.', 'Save to pit on lap 200.',
      'Six GT3s behind.', 'Hyper Aston ahead.', '1 second.', '3 seconds.', 'P2 behind.', 'Three cars off both sides.', 'Car rejoining, careful.', 'Set 1.50.',
      'Set deployment 200.', 'Rejoin P60.', 'Behind the Genesis.', 'Ahead of the Hyper Porsche.', 'Behind the car.', 'Ahead of two GT3s.', 'Ahead of six cars.',
      'Repair 125 seconds.', 'Stop costs 65 seconds.', 'Suspension damage 7 percent.', 'Body damage 100 percent.', 'Costs 300 seconds to the flag.', 'Repair over 5 minutes.', 'No tyre change.', 'Fuel 46 litres.', 'Set energy 0.',
      'Rain expected around lap 200.', 'Rain stopping around lap 1.', 'Track now slightly wet.', 'Track drying, now damp.', 'Track now dry.',
      'Box this lap for slicks.', 'Set new wets.', 'Set new hard.', 'Set new slicks.',
      'Formation lap.', 'Pit lane closed.', 'Green flag.', 'Practice.', 'Qualifying.', 'Pit lane open.', 'Ferrari behind.', 'Car behind.',
      'Formation lap in 30 seconds.', 'Formation lap in 10 seconds.', 'Set energy 54.', 'Set fuel 120.', 'Pit menu good.', 'Set new tyres.',
      'Hyper green flag.', 'P2 green flag.', 'P3 green flag.', 'GT3 green flag.', 'GTE green flag.', 'I-C green flag.',
      'Thirty minutes to go.', 'Five minutes to go.', 'One hour to go.', 'Twenty-three hours to go.', 'Last lap.', 'Leader on the last lap.',
      'Formation lap in 5 seconds.', 'Formation lap in 55 seconds.', 'Formation lap in 1 minute.',
      'Formation lap in 10 minutes.']) {
      expect(known.has(sentence), sentence).toBe(true);
    }
  });

  it('calls the one-make IC class by its class word, several of them "IC cars"', () => {
    for (const sentence of ['IC behind.', 'Two IC cars behind.', 'Behind the IC.', 'Ahead of three IC cars.']) expect(known.has(sentence), sentence).toBe(true);
    expect(library.filter(sentence => /\bICs\b|Chevrolet/.test(sentence))).toEqual([]);
  });

  it('names a turn by its number, with its letter, else by its name', () => {
    expect(spokenTurn({ number: 10, suffix: 'A' })).toBe('Turn 10A');
    expect(spokenTurn({ name: 'Arnage' })).toBe('Arnage');
    expect(spokenTurn({})).toBeNull();
  });
});
