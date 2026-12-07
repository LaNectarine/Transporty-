import { describe, expect, it } from 'vitest';
import { createConfirm } from '../../src/ui/confirm';

describe('confirmation en deux temps', () => {
  it("ignore le second clic d'un double-clic", () => {
    let now = 0;
    const c = createConfirm(600, () => now);
    expect(c.press()).toBe('armed');
    now = 250;
    expect(c.press()).toBe('ignored');
    expect(c.armed()).toBe(true);
  });

  it('confirme un second clic réfléchi', () => {
    let now = 0;
    const c = createConfirm(600, () => now);
    c.press();
    now = 900;
    expect(c.press()).toBe('confirmed');
  });

  it('se désarme', () => {
    let now = 0;
    const c = createConfirm(600, () => now);
    c.press();
    c.reset();
    now = 5000;
    expect(c.armed()).toBe(false);
    expect(c.press()).toBe('armed');
  });
});
