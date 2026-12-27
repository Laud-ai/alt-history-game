import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { tokenize } from "../src/parser/lexer";
import { parseClausewitz } from "../src/parser/parse";
import { parseLocalization } from "../src/parser/localization";
import { extractCountryModule, extractFocusTree } from "../src/parser/focusExtractor";
import { isBlock } from "../src/parser/ast";
import { validateCountryModule } from "../src/schema/validate";

const focusText = readFileSync(new URL("./fixtures/sample_hoi4_focus.txt", import.meta.url), "utf8");
const locText = readFileSync(new URL("./fixtures/sample_l_english.yml", import.meta.url), "utf8");

describe("clausewitz parser", () => {
  it("tokenizes comments, operators, strings, negatives, and dates", () => {
    const tokens = tokenize('# c\nfoo = "bar baz"\nx >= -2\ndate = 1936.1.1\n');
    const values = tokens.filter((t) => t.kind !== "eof").map((t) => t.value);
    expect(values).toContain("foo");
    expect(values).toContain("bar baz");
    expect(values).toContain(">=");
    expect(values).toContain("-2");
    expect(values).toContain("1936.1.1");
    expect(values).not.toContain("# c");
  });

  it("preserves duplicate keys in order", () => {
    const root = parseClausewitz("prerequisite = { focus = A }\nprerequisite = { focus = B focus = C }\n");
    const keys = root.entries.map((e) => e.key);
    expect(keys).toEqual(["prerequisite", "prerequisite"]);
    const second = root.entries[1]!.value;
    expect(isBlock(second)).toBe(true);
    if (isBlock(second)) {
      expect(second.entries.map((e) => e.value)).toEqual(["B", "C"]);
    }
  });

  it("parses localization yml", () => {
    const loc = parseLocalization(locText);
    expect(loc.USA_new_reconstruction).toBe("New Reconstruction");
    expect(loc.USA_inaugural_settlement_desc).toBe("Open the 2025 settlement.");
  });

  it("resolves relative positions, AND/OR prereqs, and mutual exclusivity", () => {
    const tree = extractFocusTree(focusText);
    const byId = Object.fromEntries(tree.focuses.map((f) => [f.id, f]));
    expect(tree.countryTag).toBe("USA");
    expect(byId.USA_inaugural_settlement!.x).toBe(4);
    expect(byId.USA_new_reconstruction!.x).toBe(2);
    expect(byId.USA_new_reconstruction!.y).toBe(1);
    expect(byId.USA_institutional_continuity!.x).toBe(6);
    expect(byId.USA_atlantic_pact!.x).toBe(2);
    expect(byId.USA_atlantic_pact!.y).toBe(2);
    expect(byId.USA_shared_watch!.x).toBe(3);
    expect(byId.USA_atlantic_pact!.prerequisites).toEqual([
      ["USA_new_reconstruction", "USA_institutional_continuity"],
      ["USA_inaugural_settlement"],
    ]);
    expect(byId.USA_new_reconstruction!.mutuallyExclusive).toEqual(["USA_institutional_continuity"]);
    expect(byId.USA_new_reconstruction!.rawCompletionReward).toBeTruthy();
    expect(byId.USA_new_reconstruction!.aiWeight.base).toBe(3);
    expect(byId.USA_new_reconstruction!.aiWeight.modifiers?.[0]?.factor).toBe(1.5);
  });

  it("builds a valid skeleton country module with localization", () => {
    const loc = parseLocalization(locText);
    const extracted = extractCountryModule(focusText, { localization: loc, ticksPerCost: 7 });
    const result = validateCountryModule(extracted.module);
    expect(result.errors).toEqual([]);
    const recon = extracted.module.focuses.find((f) => f.id === "USA_new_reconstruction")!;
    expect(recon.name).toBe("New Reconstruction");
    expect(recon.description).toBe("A reformist left reconstruction.");
    expect(recon.durationTicks).toBe(70);
    expect(extracted.rawClausewitz.USA_new_reconstruction?.available).toBeTruthy();
    expect(extracted.module.focuses.some((f) => f.id === "USA_shared_watch")).toBe(true);
  });
});
