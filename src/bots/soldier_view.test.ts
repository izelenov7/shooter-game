import { describe, expect, it } from 'vitest';

import { pickLocomotionClip } from './soldier_view.js';

const WALK = 2.6;
const RUN = 4.6;

describe('pickLocomotionClip', () => {
  it('idles when the bot barely moves', () => {
    expect(pickLocomotionClip(0, WALK, RUN)).toBe('Idle');
    expect(pickLocomotionClip(0.29, WALK, RUN)).toBe('Idle');
  });

  it('walks at patrol speed', () => {
    expect(pickLocomotionClip(WALK, WALK, RUN)).toBe('Walk');
    expect(pickLocomotionClip(1.2, WALK, RUN)).toBe('Walk');
  });

  it('runs at engage speed', () => {
    expect(pickLocomotionClip(RUN, WALK, RUN)).toBe('Run');
    expect(pickLocomotionClip(4.0, WALK, RUN)).toBe('Run');
  });

  it('switches at the midpoint between the two speeds', () => {
    const midpoint = (WALK + RUN) / 2;
    expect(pickLocomotionClip(midpoint - 0.01, WALK, RUN)).toBe('Walk');
    expect(pickLocomotionClip(midpoint, WALK, RUN)).toBe('Run');
  });
});
