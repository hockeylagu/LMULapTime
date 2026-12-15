import { useEffect, useRef, useState } from 'react';
import { SECONDARY_BUTTON } from '../../common/buttonStyles.js';
import { Select } from '../../common/dropdown/Select.js';
import { RadioPlayer } from '../display/radioPlayer.js';
import { radioVoiceSupported } from '../voice/browserVoice.js';
import { ClipVoice } from '../voice/clipVoice.js';
import { DEMO_RADIO_CALLS } from './demoRadio.js';

const ALL = DEMO_RADIO_CALLS.flatMap(group => group.calls);
const OPTIONS = DEMO_RADIO_CALLS.map(({ group, calls }) => ({
  group, options: calls.map(entry => ({ value: String(ALL.indexOf(entry)), label: `P${entry.priority} · ${entry.text}` })),
}));
const VOICE_OPTIONS = [
  { value: 'browser', label: 'Browser voice' },
  { value: 'clips-sentence', label: 'George clips · by sentence' },
  { value: 'clips-whole', label: 'George clips · whole' },
];
/** Silence added where prepared pieces join, on top of the 20 ms each clip keeps at its ends. */
const GAP_OPTIONS = ['0', '40', '50', '80', '120'].map(value => ({ value, label: `${value} ms` }));

/**
 * Plays example radio calls at the Settings volume, to judge voice and wording: the browser voice through the
 * dashboard's own player, or George's prepared clips, whole or joined by sentence (`tools/dev/prepareVoiceClips.ts`).
 */
export function DemoRadioSampler({ volume, output = null }: { volume: number; output?: string | null }) {
  const [player] = useState(() => new RadioPlayer(() => {}));
  const [clips] = useState(() => new ClipVoice());
  const [gap, setGap] = useState('50');
  const [clipNote, setClipNote] = useState('');
  const [selected, setSelected] = useState('0');
  const [voice, setVoice] = useState('browser');
  const run = useRef(0);
  const supported = radioVoiceSupported();
  useEffect(() => () => { player.stop(); clips.dispose(); }, [player, clips]);
  useEffect(() => { clips.setOutput(output); }, [clips, output]);

  const stop = () => { run.current += 1; player.stop(); clips.stop(); };
  // Each play starts from a click, so the browser lets it speak.
  const play = (indexes: number[]) => {
    stop();
    if (voice === 'browser') {
      player.configure(volume, true);
      for (const index of indexes) {
        const { text, priority } = ALL[index];
        player.play({ id: index, text, priority: indexes.length > 1 ? 3 : priority, expiresAt: Number.POSITIVE_INFINITY });
      }
      return;
    }
    const current = run.current;
    let missing = 0;
    const clipFrom = (position: number): void => {
      if (run.current !== current) return;
      if (position >= indexes.length) { setClipNote(missing ? `No clips for ${missing} of ${indexes.length} calls` : ''); return; }
      clips.say(ALL[indexes[position]].text, voice === 'clips-whole', Number(gap), volume)
        .then((heard) => { if (!heard) missing += 1; clipFrom(position + 1); }, () => setClipNote('Clips failed to play'));
    };
    setClipNote('');
    clipFrom(0);
  };
  return <>
    <label htmlFor="demo-radio">Radio call</label>
    <Select id="demo-radio" value={selected} onChange={setSelected} options={OPTIONS} size="compact" className="w-96" />
    <label htmlFor="demo-voice">Voice</label>
    <Select id="demo-voice" value={voice} onChange={setVoice} options={VOICE_OPTIONS} size="compact" className="w-44" />
    {voice === 'clips-sentence' && <>
      <label htmlFor="demo-gap">Join gap</label>
      <Select id="demo-gap" value={gap} onChange={setGap} options={GAP_OPTIONS} size="compact" className="w-24" />
    </>}
    <button type="button" className={SECONDARY_BUTTON} disabled={voice === 'browser' && !supported} onClick={() => play([Number(selected)])}>Play</button>
    <button type="button" className={SECONDARY_BUTTON} disabled={voice === 'browser' && !supported} onClick={() => play(ALL.map((_, index) => index))}>Play all</button>
    <button type="button" className={SECONDARY_BUTTON} onClick={stop}>Stop</button>
    {voice !== 'browser' && <span role="status" className="font-mono text-lmu-text-soft">{clipNote}</span>}
  </>;
}
