export type ClausewitzScalar = string | number;

export interface ClausewitzBlock {
  kind: "block";
  entries: ClausewitzEntry[];
}

export interface ClausewitzEntry {
  key?: string;
  op?: string;
  value: ClausewitzValue;
}

export type ClausewitzValue = ClausewitzScalar | ClausewitzBlock;

export function isBlock(value: ClausewitzValue): value is ClausewitzBlock {
  return typeof value === "object" && value !== null && (value as ClausewitzBlock).kind === "block";
}

export function entriesNamed(block: ClausewitzBlock, key: string): ClausewitzEntry[] {
  return block.entries.filter((e) => e.key === key);
}

export function firstValue(block: ClausewitzBlock, key: string): ClausewitzValue | undefined {
  return block.entries.find((e) => e.key === key)?.value;
}

export function scalarText(value: ClausewitzValue | undefined): string | undefined {
  if (value === undefined || isBlock(value)) return undefined;
  return String(value);
}
