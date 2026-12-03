const textModel = /^(?:gpt-(?:4(?:o|\.\d)|[5-9]|[1-9]\d)|o[1-9](?:-|$))/i;
const specializedModel = /(?:^|[-_])(?:audio|realtime|transcribe|tts|image|search|deep-research|code[x]|moderation|computer-use|daybreak|cyber|instruct)(?:[-_]|$)/i;
const olderModel = /^(?:gpt-4o-2024-05-13|o1-(?:mini|preview))(?:-|$)/i;

export function logybotTextModels(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  const ids = new Set<string>();
  for (const model of data) {
    const id = model?.id;
    if (typeof id !== "string" || !/^[a-z\d_.:-]{1,150}$/i.test(id)) continue;
    const base = id.startsWith("ft:") ? id.split(":")[1] ?? "" : id;
    if (textModel.test(base) && !specializedModel.test(base) && !olderModel.test(base)) ids.add(id);
  }
  return [...ids].sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
}
