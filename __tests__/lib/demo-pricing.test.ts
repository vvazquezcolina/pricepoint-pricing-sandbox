import { describe, it, expect } from 'vitest';
import { suggestDemoPrice, DEMO_ENGINE_ID } from '../../src/lib/demo-pricing';

const base = { basePrice: 180, currentPrice: 180 };
const WEDNESDAY = '2026-12-16';
const FRIDAY = '2026-12-11';
const SATURDAY = '2026-12-12';

describe('suggestDemoPrice (zero-cost rule engine)', () => {
  it('prices a mid-occupancy weekday at base, rounded to an intentional rate', () => {
    const r = suggestDemoPrice({ ...base, date: WEDNESDAY, occupancy: 0.5 });
    expect(r.suggestedPrice).toBe(179);
  });

  it('adds the weekend premium on Friday and Saturday nights', () => {
    const fri = suggestDemoPrice({ ...base, date: FRIDAY, occupancy: 0.5 });
    const sat = suggestDemoPrice({ ...base, date: SATURDAY, occupancy: 0.5 });
    expect(fri.suggestedPrice).toBe(219);
    expect(sat.suggestedPrice).toBe(219);
    expect(fri.reasoning).toMatch(/^Weekend night/);
  });

  it('raises the price with occupancy and lowers it when empty', () => {
    const low = suggestDemoPrice({ ...base, date: WEDNESDAY, occupancy: 0 });
    const high = suggestDemoPrice({ ...base, date: WEDNESDAY, occupancy: 1 });
    expect(low.suggestedPrice).toBeLessThan(179);
    expect(high.suggestedPrice).toBeGreaterThan(179);
  });

  it('reads event and risk signals from the context note', () => {
    const plain = suggestDemoPrice({ ...base, date: WEDNESDAY, occupancy: 0.5 });
    const event = suggestDemoPrice({
      ...base,
      date: WEDNESDAY,
      occupancy: 0.5,
      contextNote: 'F1 weekend in town',
    });
    const risk = suggestDemoPrice({
      ...base,
      date: WEDNESDAY,
      occupancy: 0.5,
      contextNote: 'Hurricane warning issued',
    });
    expect(event.suggestedPrice).toBeGreaterThan(plain.suggestedPrice);
    expect(risk.suggestedPrice).toBeLessThan(plain.suggestedPrice);
    expect(event.reasoning).toContain('event');
    expect(risk.reasoning).toContain('risk');
  });

  it('always stays inside the 70%–250% of base guardrails', () => {
    const notes = [undefined, 'festival', 'storm', 'festival but storm'];
    for (const occupancy of [0, 0.25, 0.5, 0.75, 1]) {
      for (const date of [WEDNESDAY, SATURDAY]) {
        for (const contextNote of notes) {
          const r = suggestDemoPrice({ ...base, date, occupancy, contextNote });
          expect(r.suggestedPrice).toBeGreaterThanOrEqual(180 * 0.7);
          expect(r.suggestedPrice).toBeLessThanOrEqual(180 * 2.5);
        }
      }
    }
  });

  it('is deterministic and reports zero token usage', () => {
    const input = { ...base, date: SATURDAY, occupancy: 0.85, contextNote: 'concert' };
    expect(suggestDemoPrice(input)).toEqual(suggestDemoPrice(input));
    const r = suggestDemoPrice(input);
    expect(r.modelUsed).toBe(DEMO_ENGINE_ID);
    expect(r.tokensIn).toBe(0);
    expect(r.tokensOut).toBe(0);
    expect(r.reasoning).toContain('Demo mode');
  });

  it('uses the calendar date regardless of a time component', () => {
    const r = suggestDemoPrice({ ...base, date: `${SATURDAY}T23:30:00Z`, occupancy: 0.5 });
    expect(r.suggestedPrice).toBe(219);
  });
});
