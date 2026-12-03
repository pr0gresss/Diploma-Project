/**
 * Models.list supplies IDs, not modality/endpoint capability metadata. Keep a
 * conservative policy for current GPT chat aliases used by our JSON generator.
 * Dated snapshots and specialized/Responses-only variants are intentionally absent.
 */
export function isTextModel(id: string): boolean {
  return (
    id === 'chatgpt-4o-latest' ||
    /^gpt-(?:4o|4\.[1-9]\d*|[5-9](?:\.\d+)?)(?:-(?:mini|nano|astra|sol|luna))?(?:-chat-latest)?$/.test(
      id,
    )
  );
}

export function textModelIds(ids: string[]): string[] {
  return [...new Set(ids.filter(isTextModel))].sort((a, b) =>
    b.localeCompare(a, 'en', { numeric: true }),
  );
}
