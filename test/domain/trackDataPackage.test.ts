import { describe, expect, it } from 'vitest';
import { trackDataGap } from '../../shared/domain/trackDataPackage.js';

describe('trackDataGap', () => {
  it('gives a reason only when the package is known not to be loaded', () => {
    expect(trackDataGap('absent', 'Corner times')).toBe('Corner times need the optional track data package, which is not installed.');
    expect(trackDataGap('invalid', 'Corner times')).toContain('could not be loaded');
    expect(trackDataGap('ready', 'Corner times')).toBeNull();
    expect(trackDataGap(undefined, 'Corner times')).toBeNull();
  });
});
