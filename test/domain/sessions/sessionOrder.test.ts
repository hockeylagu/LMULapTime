import { describe, it, expect } from 'vitest';
import { parseDateStringToTimestamp, getSessionTypeWeight, compareSessions } from '../../../shared/domain/sessions/sessionOrder.js';

describe('parseDateStringToTimestamp', () => {
  it('returns 0 for empty or undefined strings', () => {
    expect(parseDateStringToTimestamp('')).toBe(0);
    expect(parseDateStringToTimestamp(undefined)).toBe(0);
  });

  it('parses valid date strings with slashes or dashes', () => {
    expect(parseDateStringToTimestamp('2026/05/28 14:00')).toBeGreaterThan(0);
    expect(parseDateStringToTimestamp('2026-05-28 14:00')).toBeGreaterThan(0);
  });
});

describe('getSessionTypeWeight and compareSessions', () => {
  it('ranks Race as higher weight / newer than Qualifying, and Qualifying higher than Practice', () => {
    const practiceWeight = getSessionTypeWeight('Practice', 'P1');
    const qualiWeight = getSessionTypeWeight('Qualifying', 'Q1');
    const raceWeight = getSessionTypeWeight('Race', 'R1');

    expect(practiceWeight).toBeLessThan(qualiWeight);
    expect(qualiWeight).toBeLessThan(raceWeight);
  });

  it('keeps unknown types unknown even when their display names resemble a category', () => {
    expect(getSessionTypeWeight('Unknown', 'Race preparation')).toBe(0);
    expect(getSessionTypeWeight('Practice', 'Race preparation')).toBe(101);
    expect(getSessionTypeWeight('Practice', 'P2')).toBe(102);
  });

  it('orders Race after Qualifying in chronological ascending order, and before in descending order', () => {
    const qualiSession = {
      id: '2026_05_28_Q1',
      timeString: '2026/05/28 14:00:00',
      sessionType: 'Qualifying',
      sessionName: 'Q1',
    };

    const raceSession = {
      id: '2026_05_28_R1',
      timeString: '2026/05/28 14:00:00',
      sessionType: 'Race',
      sessionName: 'R1',
    };

    // In descending order (newest first), Race is newer so it should come first (negative return value)
    expect(compareSessions(raceSession, qualiSession, 'desc')).toBeLessThan(0);
    expect(compareSessions(qualiSession, raceSession, 'desc')).toBeGreaterThan(0);

    // In ascending order (chronological), Quali comes before Race (negative return value)
    expect(compareSessions(qualiSession, raceSession, 'asc')).toBeLessThan(0);
    expect(compareSessions(raceSession, qualiSession, 'asc')).toBeGreaterThan(0);
  });

  it('orders multiple sessions on the same date: Practice -> Quali -> Race', () => {
    const p1 = { id: 'P1', timeString: '2026/05/28 14:00', sessionType: 'Practice', sessionName: 'P1' };
    const q1 = { id: 'Q1', timeString: '2026/05/28 14:00', sessionType: 'Qualifying', sessionName: 'Q1' };
    const r1 = { id: 'R1', timeString: '2026/05/28 14:00', sessionType: 'Race', sessionName: 'R1' };

    const list = [q1, r1, p1];

    // Chronological: Practice, Quali, Race
    const sortedAsc = [...list].sort((a, b) => compareSessions(a, b, 'asc'));
    expect(sortedAsc.map(s => s.id)).toEqual(['P1', 'Q1', 'R1']);

    // Newest first: Race, Quali, Practice
    const sortedDesc = [...list].sort((a, b) => compareSessions(a, b, 'desc'));
    expect(sortedDesc.map(s => s.id)).toEqual(['R1', 'Q1', 'P1']);
  });
});
