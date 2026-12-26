export async function safeParseJson<T = Record<string, unknown>>(
  res: Response,
): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
