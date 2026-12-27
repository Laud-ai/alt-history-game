import type { ClausewitzBlock, ClausewitzEntry, ClausewitzValue } from "./ast";
import { tokenize, type Token } from "./lexer";

function scalarFrom(token: Token): string | number {
  if (token.kind === "string") return token.value;
  const text = token.value;
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  return text;
}

class Parser {
  tokens: Token[];
  pos = 0;
  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }
  peek(): Token {
    return this.tokens[this.pos]!;
  }
  next(): Token {
    const t = this.peek();
    if (t.kind !== "eof") this.pos++;
    return t;
  }
  parseBlock(stopAtEnd: boolean): ClausewitzBlock {
    const entries: ClausewitzEntry[] = [];
    while (this.peek().kind !== "eof" && this.peek().kind !== "rbrace") {
      entries.push(this.parseEntry());
    }
    if (!stopAtEnd) {
      if (this.peek().kind !== "rbrace") throw new Error("Expected closing brace");
      this.next();
    }
    return { kind: "block", entries };
  }
  parseValue(): ClausewitzValue {
    const t = this.peek();
    if (t.kind === "lbrace") {
      this.next();
      return this.parseBlock(false);
    }
    if (t.kind === "ident" || t.kind === "string") {
      this.next();
      return scalarFrom(t);
    }
    throw new Error("Unexpected token " + t.kind + " at " + t.index);
  }
  parseEntry(): ClausewitzEntry {
    const t = this.peek();
    if (t.kind === "lbrace") {
      return { value: this.parseValue() };
    }
    if (t.kind !== "ident" && t.kind !== "string") {
      throw new Error("Unexpected token " + t.kind + " at " + t.index);
    }
    const keyToken = this.next();
    const maybeOp = this.peek();
    if (maybeOp.kind === "op") {
      this.next();
      return { key: keyToken.value, op: maybeOp.value, value: this.parseValue() };
    }
    return { value: scalarFrom(keyToken) };
  }
}

export function parseClausewitz(source: string): ClausewitzBlock {
  const parser = new Parser(tokenize(source));
  return parser.parseBlock(true);
}
