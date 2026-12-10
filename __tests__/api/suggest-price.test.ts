import { describe, it, expect, beforeEach, vi } from 'vitest';

const room = { id: 'room-1', basePrice: 180, currentPrice: 180 };

vi.mock('@/lib/db', () => ({
  prisma: {
    room: { findUnique: vi.fn(async () => room) },
    occupancyEvent: { findFirst: vi.fn(async () => null) },
    priceSuggestion: { create: vi.fn(async () => ({ id: 'sugg-1' })) },
  },
}));

const openaiCtor = vi.fn();
vi.mock('openai', () => ({ default: openaiCtor }));

function post(body: unknown) {
  return new Request('http://localhost/api/suggest-price', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '1.2.3.4' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/suggest-price without OPENAI_API_KEY (demo mode)', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env.OPENAI_API_KEY;
    openaiCtor.mockClear();
  });

  it('returns a full suggestion from the rule engine, never touching OpenAI', async () => {
    const { POST } = await import('../../src/app/api/suggest-price/route');
    const res = await POST(post({ roomId: 'room-1', date: '2026-12-12', occupancyHint: 0.85 }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.mode).toBe('demo');
    expect(json.suggestionId).toBe('sugg-1');
    expect(json.suggestedPrice).toBe(269);
    expect(json.modelUsed).toBe('demo-rules-v1');
    expect(json.reasoning).toContain('Demo mode');
    expect(openaiCtor).not.toHaveBeenCalled();
  });

  it('is not rate limited, since it costs nothing', async () => {
    const { POST } = await import('../../src/app/api/suggest-price/route');
    for (let i = 0; i < 8; i++) {
      const res = await POST(post({ roomId: 'room-1', date: '2026-12-16' }));
      expect(res.status).toBe(200);
    }
  });

  it('still validates input at the boundary', async () => {
    const { POST } = await import('../../src/app/api/suggest-price/route');
    const res = await POST(post({ roomId: '', date: 'tomorrow' }));
    expect(res.status).toBe(400);
  });
});
