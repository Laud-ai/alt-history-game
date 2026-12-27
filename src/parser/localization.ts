export function parseLocalization(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || /^l_[a-z_]+:$/i.test(line)) continue;
    const match = line.match(/^([A-Za-z0-9_.-]+):\d*\s+"(.*)"\s*$/);
    if (!match) continue;
    out[match[1]!] = match[2]!.replace(/\\"/g, '"');
  }
  return out;
}
