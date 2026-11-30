// Input pipeline: one input event in, one result out.
// transition -> decodePattern -> applyDecodeResult, in that order.
// Pure functions only. No UI, no browser code, no clock: every time is in the event.

import { applyDecodeResult } from './message-editor';
import { decodePattern } from './morse-decoder';
import type { DecodeResult, EditingState, EditorEvent } from './morse-types';
import { transition, type InputEvent, type InputState } from './switch-input';

export interface PipelineResult {
  readonly inputState: InputState;
  /** The same reference as the input when `finishedPattern` is null. */
  readonly editingState: EditingState;
  readonly finishedPattern: string | null;
  /** Null when no letter finished. */
  readonly decodedResult: DecodeResult | null;
  /** Null when no letter finished. */
  readonly event: EditorEvent | null;
  readonly recalibrationFlag: boolean;
}

export function applyInputEvent(
  inputState: InputState,
  editingState: EditingState,
  event: InputEvent,
): PipelineResult {
  const output = transition(inputState, event);

  if (output.finishedPattern === null) {
    return {
      inputState: output.state,
      editingState,
      finishedPattern: null,
      decodedResult: null,
      event: null,
      recalibrationFlag: output.recalibrationFlag,
    };
  }

  const decodedResult = decodePattern(output.finishedPattern);
  const edited = applyDecodeResult(editingState, decodedResult);
  return {
    inputState: output.state,
    editingState: edited.state,
    finishedPattern: output.finishedPattern,
    decodedResult,
    event: edited.event,
    recalibrationFlag: output.recalibrationFlag,
  };
}
