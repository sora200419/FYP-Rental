import { NextResponse } from 'next/server';
import { z } from 'zod';

/**
 * Parses and validates a JSON request body with Zod in a single call,
 * returning a consistent 400 error envelope on malformed JSON or schema failure.
 */
export async function parseJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  invalidJsonMessage = 'Invalid JSON body',
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: invalidJsonMessage }, { status: 400 }),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid input' },
        { status: 400 },
      ),
    };
  }

  return { ok: true, data: parsed.data };
}
