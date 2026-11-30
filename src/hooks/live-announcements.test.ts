import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createInitialInputState,
  MORSE_CHARACTERS,
  transition,
  type InputEvent,
  type InputState,
} from '../core/morse';
import {
  announcementText,
  pressAnnouncementEvent,
  type AnnouncementEvent,
} from './live-announcements';

const ALL_EVENTS: readonly AnnouncementEvent[] = [
  { kind: 'press-result', result: 'dot' },
  { kind: 'press-result', result: 'dash' },
  { kind: 'press-result', result: 'ignored' },
  ...MORSE_CHARACTERS.map((character): AnnouncementEvent => ({ kind: 'letter', character })),
  { kind: 'action', action: 'space' },
  { kind: 'action', action: 'undo' },
  { kind: 'action', action: 'confirm' },
  { kind: 'action', action: 'sos' },
  { kind: 'action', action: 'speak-nothing' },
  { kind: 'invalid' },
  { kind: 'sos-opened' },
  { kind: 'alert-on' },
  { kind: 'alert-dismissed' },
  { kind: 'sound-unavailable' },
  { kind: 'speech-error' },
  { kind: 'say-again-empty' },
];

describe('announcementText', () => {
  it('gives the expected fixed text for each event kind', () => {
    const text = (e: AnnouncementEvent): string => announcementText(e);
    expect(text({ kind: 'press-result', result: 'dot' })).toBe('dot');
    expect(text({ kind: 'press-result', result: 'dash' })).toBe('dash');
    expect(text({ kind: 'press-result', result: 'ignored' })).toBe('press too short, ignored');
    expect(text({ kind: 'letter', character: 'A' })).toBe('Letter A');
    expect(text({ kind: 'letter', character: '5' })).toBe('Number 5');
    expect(text({ kind: 'letter', character: '.' })).toBe('Period');
    expect(text({ kind: 'letter', character: ',' })).toBe('Comma');
    expect(text({ kind: 'letter', character: '?' })).toBe('Question mark');
    expect(text({ kind: 'action', action: 'space' })).toBe('Space');
    expect(text({ kind: 'action', action: 'undo' })).toBe('Undo');
    expect(text({ kind: 'action', action: 'confirm' })).toBe('Message spoken');
    expect(text({ kind: 'action', action: 'speak-nothing' })).toBe('Nothing to speak');
    expect(text({ kind: 'action', action: 'sos' })).toBe('SOS prompt shown');
    expect(text({ kind: 'invalid' })).toBe('Not a letter');
    expect(text({ kind: 'sos-opened' })).toBe(
      'Send SOS alert? Press any switch to send, or undo to cancel',
    );
    expect(text({ kind: 'alert-on' })).toBe('Alert on');
    expect(text({ kind: 'alert-dismissed' })).toBe('Alert dismissed');
    expect(text({ kind: 'sound-unavailable' })).toBe('Sound is not available');
    expect(text({ kind: 'speech-error' })).toBe('Speech error, the message is kept');
    expect(text({ kind: 'say-again-empty' })).toBe('Nothing to say again');
  });

  it('uses at most 12 words in every sentence', () => {
    for (const event of ALL_EVENTS) {
      const words = announcementText(event).trim().split(/\s+/);
      expect(words.length).toBeLessThanOrEqual(12);
    }
  });

  it('never contains a raw dot or dash character', () => {
    for (const event of ALL_EVENTS) {
      expect(announcementText(event)).not.toMatch(/[.-]/);
    }
  });

  it('is never empty', () => {
    for (const event of ALL_EVENTS) {
      expect(announcementText(event).length).toBeGreaterThan(0);
    }
  });
});

describe('pressAnnouncementEvent', () => {
  const start = createInitialInputState('one-switch');
  const held = transition(start, { kind: 'press-start', switchId: 'main', atMs: 100 }).state;

  it('returns null for events other than the end of a held press', () => {
    const startEvent: InputEvent = { kind: 'press-start', switchId: 'main', atMs: 100 };
    expect(pressAnnouncementEvent(start, startEvent, transition(start, startEvent))).toBeNull();
    const tick: InputEvent = { kind: 'time-passed', atMs: 200 };
    expect(pressAnnouncementEvent(held, tick, transition(held, tick))).toBeNull();
    const strayEnd: InputEvent = { kind: 'press-end', switchId: 'main', atMs: 200 };
    expect(pressAnnouncementEvent(start, strayEnd, transition(start, strayEnd))).toBeNull();
  });

  it('announces dot, dash and ignored for single presses', () => {
    const cases: readonly [number, 'dot' | 'dash' | 'ignored'][] = [
      [10, 'ignored'],
      [150, 'dot'],
      [900, 'dash'],
    ];
    for (const [duration, expected] of cases) {
      const end: InputEvent = { kind: 'press-end', switchId: 'main', atMs: 100 + duration };
      expect(pressAnnouncementEvent(held, end, transition(held, end))).toEqual({
        kind: 'press-result',
        result: expected,
      });
    }
  });
});

describe('press announcements match the core classification', () => {
  // Feature: main-screen, Property 10: The announced press result matches the core's own classification
  // Validates: Requirements 5.8, 16.4, 16.5
  it('announces dot or dash once per counted press and "ignored" otherwise', () => {
    const pressArb = fc.record({
      gapMs: fc.integer({ min: 0, max: 3000 }),
      durationMs: fc.integer({ min: 0, max: 1500 }),
    });
    fc.assert(
      fc.property(fc.array(pressArb, { minLength: 1, maxLength: 20 }), (presses) => {
        let state: InputState = createInitialInputState('one-switch');
        const { minimumPressMs, dashLimitMs } = state.timingSettings;
        let now = 0;
        for (const press of presses) {
          now += press.gapMs;
          const startEvent: InputEvent = { kind: 'press-start', switchId: 'main', atMs: now };
          const started = transition(state, startEvent);
          expect(pressAnnouncementEvent(state, startEvent, started)).toBeNull();
          now += press.durationMs;
          const endEvent: InputEvent = { kind: 'press-end', switchId: 'main', atMs: now };
          const ended = transition(started.state, endEvent);
          const announced = pressAnnouncementEvent(started.state, endEvent, ended);
          const text = announced === null ? null : announcementText(announced);
          if (press.durationMs < minimumPressMs) {
            expect(text).toBe('press too short, ignored');
            expect(ended.state.pendingPattern).toBe(started.state.pendingPattern);
          } else {
            const appended = ended.state.pendingPattern.slice(started.state.pendingPattern.length);
            expect(appended).toBe(press.durationMs >= dashLimitMs ? '-' : '.');
            expect(text).toBe(appended === '-' ? 'dash' : 'dot');
          }
          state = ended.state;
        }
      }),
      { numRuns: 200 },
    );
  });
});