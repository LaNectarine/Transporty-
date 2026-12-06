import { describe, expect, it } from 'vitest';
import { inkOn } from '../../src/ui/transitLegend';

describe('légende du réseau réel', () => {
  it('écrit en sombre sur les couleurs claires et en blanc sur les foncées', () => {
    expect(inkOn('#ffd100')).toBe('#3b302a');
    expect(inkOn('#005ca9')).toBe('#fff');
    expect(inkOn('n’importe quoi')).toBe('#fff');
  });
});
