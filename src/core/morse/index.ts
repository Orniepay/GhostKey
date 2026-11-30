// Public API of the Morse core. Pattern, SupportedCharacter and SpecialAction
// are exported once, from the files that define them.
export type {
  DecodeResult,
  EditingState,
  EditorEvent,
  EditorOutput,
  EncodeResult,
  MatchEntry,
} from './morse-types';

export {
  MORSE_CHARACTERS,
  MORSE_TABLE,
  isSupportedCharacter,
  lookupCharacter,
  lookupPattern,
} from './morse-table';
export type { Pattern, SupportedCharacter } from './morse-table';

export { SPECIAL_ACTIONS, SPECIAL_CODE_TABLE, lookupAction } from './special-codes';
export type { SpecialAction } from './special-codes';

export { MAX_PATTERN_LENGTH, decodePattern } from './morse-decoder';
export { encodeCharacter } from './morse-encoder';
export { matchingCharacters } from './prefix-matcher';
export { EMPTY_EDITING_STATE, applyDecodeResult } from './message-editor';

export {
  DEFAULT_TIMING_SETTINGS,
  clampTimingSettings,
  roundHalfUp,
} from './timing-settings';
export type { TimingSettings } from './timing-settings';

export { computeHoldProgress } from './hold-progress';
export type { HoldProgressResult } from './hold-progress';

export {
  EMPTY_RECENT_PRESSES,
  applyAdaptiveStep,
  computeDriftBand,
  isOutlierPress,
  median,
} from './adaptive-timing';
export type { AdaptiveStepResult, DriftBand, RecentPresses } from './adaptive-timing';

export { calibrate } from './calibration';
export type {
  CalibrationFailure,
  CalibrationResult,
  CalibrationSamples,
  CalibrationSuccess,
} from './calibration';

export {
  applyCalibration,
  createInitialInputState,
  pendingPatternOf,
  transition,
} from './switch-input';
export { applyInputEvent } from './input-pipeline';
export type { PipelineResult } from './input-pipeline';

export type {
  InputEvent,
  InputOutput,
  InputState,
  SwitchId,
  SwitchMode,
} from './switch-input';
