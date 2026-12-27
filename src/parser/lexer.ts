export type TokenKind = "ident" | "string" | "lbrace" | "rbrace" | "op" | "eof";

export interface Token {
  kind: TokenKind;
  value: string;
  index: number;
}

const OPS = new Set(["=", ">", "<", ">=", "<="]);

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      i++;
      continue;
    }
    if (ch === "#") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "{") {
      tokens.push({ kind: "lbrace", value: "{", index: i });
      i++;
      continue;
    }
    if (ch === "}") {
      tokens.push({ kind: "rbrace", value: "}", index: i });
      i++;
      continue;
    }
    if (ch === "\"") {
      const start = i;
      i++;
      let value = "";
      while (i < source.length && source[i] !== "\"") {
        if (source[i] === "\\" && i + 1 < source.length) {
          value += source[i + 1];
          i += 2;
          continue;
        }
        value += source[i];
        i++;
      }
      if (source[i] === "\"") i++;
      tokens.push({ kind: "string", value, index: start });
      continue;
    }
    if (ch === ">" || ch === "<" || ch === "=") {
      const two = source.slice(i, i + 2);
      if (two === ">=" || two === "<=") {
        tokens.push({ kind: "op", value: two, index: i });
        i += 2;
      } else {
        tokens.push({ kind: "op", value: ch, index: i });
        i++;
      }
      continue;
    }
    const start = i;
    while (i < source.length) {
      const c = source[i]!;
      if (c === " " || c === "\t" || c === "\r" || c === "\n" || c === "{" || c === "}" || c === "#" || c === "\"" || OPS.has(c)) break;
      i++;
    }
    if (i === start) {
      i++;
      continue;
    }
    tokens.push({ kind: "ident", value: source.slice(start, i), index: start });
  }
  tokens.push({ kind: "eof", value: "", index: source.length });
  return tokens;
}
