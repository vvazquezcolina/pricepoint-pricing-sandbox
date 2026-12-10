/**
 * Zero-cost demo pricing engine.
 *
 * Used when OPENAI_API_KEY is not set, so the public demo works end to end
 * without paying for inference. It applies the same principles the LLM is
 * told to follow in lib/llm.ts (occupancy curve, weekend premium, context
 * notes, 70%–250% of base guardrails, intentional-looking prices) as plain,
 * deterministic arithmetic, and explains the result with a template.
 *
 * Same input → same output. No network, no tokens.
 */

import type { PriceCallInput, PriceCallOutput } from './llm';

export const DEMO_ENGINE_ID = 'demo-rules-v1';

const FLOOR_RATIO = 0.7;
const CEILING_RATIO = 2.5;
const WEEKEND_PREMIUM = 0.2;
const EVENT_PREMIUM = 0.15;
const RISK_DISCOUNT = 0.1;

const EVENT_WORDS =
  /\b(event|festival|concert|conference|convention|f1|grand prix|wedding|holiday|christmas|new year|easter|spring break|game|match|tournament|sold out)\b/i;
const RISK_WORDS =
  /\b(hurricane|storm|cancel\w*|outage|construction|low season|slow|quiet|refund)\b/i;

/** Occupancy multiplier: 0.8x when empty, 1.0x at 50%, 1.35x when sold out. */
function occupancyFactor(occupancy: number): number {
  return occupancy >= 0.5
    ? 1 + (occupancy - 0.5) * 0.7
    : 1 - (0.5 - occupancy) * 0.4;
}

/** Fri/Sat, read from the YYYY-MM-DD part so the server timezone can't shift it. */
function isWeekendNight(date: string): boolean {
  const day = new Date(`${date.slice(0, 10)}T00:00:00Z`).getUTCDay();
  return day === 5 || day === 6;
}

const usd = (n: number) => `$${n.toFixed(2).replace(/\.00$/, '')}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function suggestDemoPrice(input: PriceCallInput): PriceCallOutput {
  const { basePrice, occupancy, date, contextNote } = input;
  const floor = Math.round(basePrice * FLOOR_RATIO * 100) / 100;
  const ceiling = Math.round(basePrice * CEILING_RATIO * 100) / 100;

  const weekend = isWeekendNight(date);
  const event = contextNote ? EVENT_WORDS.test(contextNote) : false;
  const risk = contextNote ? RISK_WORDS.test(contextNote) : false;

  let raw = basePrice * occupancyFactor(occupancy);
  if (weekend) raw *= 1 + WEEKEND_PREMIUM;
  if (event) raw *= 1 + EVENT_PREMIUM;
  if (risk) raw *= 1 - RISK_DISCOUNT;

  // Intentional-looking rate ($179, $249) for anything above $50.
  const rounded = raw >= 50 ? Math.round(raw / 10) * 10 - 1 : Math.round(raw);
  const suggestedPrice = Math.min(Math.max(rounded, floor), ceiling);

  const adjustments = [
    `${pct(occupancy)} occupancy (×${occupancyFactor(occupancy).toFixed(2)})`,
    weekend && `+${pct(WEEKEND_PREMIUM)} weekend premium`,
    event && `+${pct(EVENT_PREMIUM)} for the event in the context note`,
    risk && `−${pct(RISK_DISCOUNT)} for the demand risk in the context note`,
  ].filter(Boolean);

  const reasoning =
    `${weekend ? 'Weekend' : 'Weekday'} night priced from the ${usd(basePrice)} base: ` +
    `${adjustments.join(', ')}. ` +
    `Kept inside the ${usd(floor)}–${usd(ceiling)} guardrails (70%–250% of base). ` +
    `Demo mode: rule-based estimate with a templated explanation, no LLM call.`;

  return {
    suggestedPrice,
    reasoning,
    modelUsed: DEMO_ENGINE_ID,
    cacheHit: false,
    tokensIn: 0,
    tokensOut: 0,
  };
}
