import { describe, expect, it } from 'vitest';
import { distanceInto } from './scroll';

describe('keeping an item in view in its own list', () => {
  const list = { top: 100, bottom: 360 };

  it('leaves the list alone while the item is inside it', () => {
    expect(distanceInto(list, { top: 100, bottom: 134 })).toBe(0);
    expect(distanceInto(list, { top: 326, bottom: 360 })).toBe(0);
  });

  it('moves just far enough, down or up', () => {
    expect(distanceInto(list, { top: 360, bottom: 394 })).toBe(34);
    expect(distanceInto(list, { top: 66, bottom: 100 })).toBe(-34);
  });
});
