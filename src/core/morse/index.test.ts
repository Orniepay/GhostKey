import { describe, expect, it } from 'vitest';
import * as morse from './index';

describe('morse barrel (index.ts)', () => {
  // Requirements 9.11, 10.1
  const names = [
    'clampTimingSettings',
    'DEFAULT_TIMING_SETTINGS',
    'roundHalfUp',
    'computeHoldProgress',
    'EMPTY_RECENT_PRESSES',
    'applyAdaptiveStep',
    'computeDriftBand',
    'isOutlierPress',
    'median',
    'calibrate',
    'applyCalibration',
    'createInitialInputState',
    'pendingPatternOf',
    'transition',
  ] as const;

  it.each(names)('exports %s (Requirement 9.11)', (name) => {
    expect(morse[name]).toBeDefined();
  });

  it('has no default export (Requirement 9.11)', () => {
    expect('default' in morse).toBe(false);
  });
});
