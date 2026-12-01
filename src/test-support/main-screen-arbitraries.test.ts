import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  anyKey,
  blockingModifierFlags,
  corruptedSettingsText,
  decodeResultList,
  letterSwitchKey,
  mappedKey,
  modeWithHeldSwitches,
  modifierFlags,
  pendingPattern,
  pressReleaseTimestamps,
  savedSettings,
  switchMode,
  unmappedKey,
} from './main-screen-arbitraries';

const MODES = ['one-switch', 'two-switch', 'three-switch'];
const SWITCH_IDS = ['main', 'dot', 'dash', 'next'];

function sample<T>(arb: fc.Arbitrary<T>, numRuns = 300): T[] {
  return fc.sample(arb, { numRuns, seed: 42 });
}

describe('main-screen arbitraries', () => {
  it('switchMode gives only the three modes', () => {
    for (const mode of sample(switchMode)) expect(MODES).toContain(mode);
  });

  it('keys: mapped keys are Space, F or J, unmapped keys are never mapped', () => {
    for (const key of sample(mappedKey)) expect([' ', 'f', 'j', 'F', 'J']).toContain(key);
    for (const key of sample(unmappedKey)) {
      expect([' ', 'f', 'j', 'F', 'J']).not.toContain(key);
      expect(key.length).toBeGreaterThan(0);
    }
    const letters = sample(letterSwitchKey);
    expect(letters.some((k) => k === k.toUpperCase())).toBe(true);
    expect(letters.some((k) => k === k.toLowerCase())).toBe(true);
    expect(sample(anyKey).every((k) => typeof k === 'string')).toBe(true);
  });

  it('modifier flags are booleans and blocking flags set one of Control, Alt, Meta', () => {
    for (const m of sample(modifierFlags)) {
      expect(Object.keys(m).sort()).toEqual(['altKey', 'ctrlKey', 'metaKey', 'shiftKey']);
    }
    for (const m of sample(blockingModifierFlags)) {
      expect(m.ctrlKey || m.altKey || m.metaKey).toBe(true);
    }
  });

  it('held switch sets only hold switches valid for the mode', () => {
    const valid: Record<string, string[]> = {
      'one-switch': ['main'],
      'two-switch': ['dot', 'dash'],
      'three-switch': ['dot', 'dash', 'next'],
    };
    for (const { mode, held } of sample(modeWithHeldSwitches)) {
      for (const id of held) {
        expect(SWITCH_IDS).toContain(id);
        expect(valid[mode]).toContain(id);
      }
    }
  });

  it('pending patterns include empty, matched-length, and unmatched strings', () => {
    const values = sample(pendingPattern, 500);
    expect(values).toContain('');
    expect(values.every((p) => /^[.-]*$/.test(p))).toBe(true);
    expect(values.some((p) => p.length >= 10)).toBe(true);
  });

  it('decode result lists hold valid results', () => {
    for (const list of sample(decodeResultList, 100)) {
      for (const r of list) expect(['character', 'action', 'invalid']).toContain(r.kind);
    }
  });

  it('saved settings have the expected shape', () => {
    for (const s of sample(savedSettings)) {
      expect(typeof s.calmMode).toBe('boolean');
      expect(MODES).toContain(s.switchMode);
    }
  });

  it('corrupted settings text covers empty, non-JSON, wrong-type, and very long strings', () => {
    const values = sample(corruptedSettingsText, 500);
    const parses = (s: string): boolean => {
      try {
        JSON.parse(s);
        return true;
      } catch {
        return false;
      }
    };
    expect(values).toContain('');
    expect(values.some((s) => s !== '' && !parses(s))).toBe(true);
    expect(
      values.some((s) => {
        if (!parses(s)) return false;
        const v: unknown = JSON.parse(s);
        return typeof v !== 'object' || v === null || Array.isArray(v) || 'calmMode' in v;
      }),
    ).toBe(true);
    expect(values.some((s) => s.length > 10000)).toBe(true);
  });

  it('press and release timestamps are paired and ordered', () => {
    for (const { pressMs, releaseMs } of sample(pressReleaseTimestamps)) {
      expect(pressMs.length).toBe(releaseMs.length);
      pressMs.forEach((p, i) => {
        expect(releaseMs[i]).toBeGreaterThanOrEqual(p);
        if (i > 0) expect(p).toBeGreaterThanOrEqual(releaseMs[i - 1]);
      });
    }
  });
});
