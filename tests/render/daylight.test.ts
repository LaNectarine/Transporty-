import { describe, expect, it } from 'vitest';
import { skyAt } from '../../src/render/daylight';

describe('cycle jour/nuit', () => {
  it('commence et finit en plein jour, sans saut', () => {
    expect(skyAt(0).night).toBe(0);
    expect(skyAt(0.3).night).toBe(0);
    expect(skyAt(0.999).night).toBeLessThan(0.01);
    expect(skyAt(1)).toEqual(skyAt(0));
    expect(skyAt(2.8).night).toBeCloseTo(skyAt(0.8).night, 6);
  });

  it('fait nuit noire un moment, et jour la plus grande partie du temps', () => {
    expect(skyAt(0.8).night).toBe(1);
    let day = 0;
    for (let i = 0; i < 1000; i++) if (skyAt(i / 1000).night < 0.05) day++;
    expect(day).toBeGreaterThan(600);
  });

  it('passe par un crépuscule et une aube', () => {
    expect(skyAt(0.66).dusk).toBeGreaterThan(0.9);
    expect(skyAt(0.95).dusk).toBeGreaterThan(0.9);
    expect(skyAt(0.3).dusk).toBe(0);
    expect(skyAt(0.8).dusk).toBe(0);
  });
});
