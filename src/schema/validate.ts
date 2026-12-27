import type { ValidationIssue, ValidationResult } from "./types";

const OPS = new Set(["<", "<=", "==", "!=", ">=", ">"]);
const CONDITION_KEYS = [
  "allOf", "anyOf", "not", "hasFlag", "hasGlobalFlag", "ideologyIs", "varCompare",
  "focusCompleted", "dateAfter", "dateBefore", "atWarWith", "inFaction", "controlsRegion", "randomChance",
] as const;
const EFFECT_KEYS = [
  "setFlag", "clearFlag", "setGlobalFlag", "clearGlobalFlag", "setVar", "addVar",
  "setIdeology", "setLeader", "completeFocus", "swapModule", "stackModule", "fireEvent",
  "transferRegion", "createFaction", "joinFaction", "leaveFaction", "declareWar", "makePeace",
  "setOpinion", "logChronicle", "randomList",
] as const;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isStr(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}
function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

class Checker {
  errors: ValidationIssue[] = [];
  err(path: string, message: string) {
    this.errors.push({ path, message });
  }
  reqStr(obj: Record<string, unknown>, key: string, path: string) {
    if (!isStr(obj[key])) this.err(path + "." + key, "expected non-empty string");
  }
  optStr(obj: Record<string, unknown>, key: string, path: string) {
    if (obj[key] !== undefined && typeof obj[key] !== "string") this.err(path + "." + key, "expected string");
  }
  reqNum(obj: Record<string, unknown>, key: string, path: string) {
    if (!isNum(obj[key])) this.err(path + "." + key, "expected finite number");
  }
  optNum(obj: Record<string, unknown>, key: string, path: string) {
    if (obj[key] !== undefined && !isNum(obj[key])) this.err(path + "." + key, "expected finite number");
  }
  strArr(v: unknown, path: string, required: boolean) {
    if (v === undefined) {
      if (required) this.err(path, "expected array of strings");
      return;
    }
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) this.err(path, "expected array of strings");
  }
}

function presentKeys(obj: Record<string, unknown>, keys: readonly string[]): string[] {
  return keys.filter((k) => Object.prototype.hasOwnProperty.call(obj, k));
}

interface RefBag {
  focusIds: Set<string>;
  eventIds: Set<string>;
  moduleIds?: Set<string>;
  regionIds?: Set<string>;
}

function checkCondition(c: Checker, value: unknown, path: string) {
  if (!isObj(value)) {
    c.err(path, "expected condition object");
    return;
  }
  const keys = presentKeys(value, CONDITION_KEYS);
  if (keys.length !== 1) {
    c.err(path, "condition must have exactly one operator");
    return;
  }
  const key = keys[0]!;
  const v = value[key];
  switch (key) {
    case "allOf":
    case "anyOf":
      if (!Array.isArray(v)) c.err(path + "." + key, "expected array of conditions");
      else v.forEach((child, i) => checkCondition(c, child, path + "." + key + "[" + i + "]"));
      break;
    case "not":
      checkCondition(c, v, path + ".not");
      break;
    case "hasFlag":
    case "ideologyIs":
    case "focusCompleted":
    case "atWarWith":
    case "inFaction":
    case "controlsRegion":
      if (!isStr(v)) c.err(path + "." + key, "expected non-empty string");
      c.optStr(value, "tag", path);
      break;
    case "hasGlobalFlag":
      if (!isStr(v)) c.err(path + "." + key, "expected non-empty string");
      break;
    case "varCompare":
      if (!isObj(v)) {
        c.err(path + ".varCompare", "expected object");
        break;
      }
      if (!isStr(v.var)) c.err(path + ".varCompare.var", "expected non-empty string");
      if (typeof v.op !== "string" || !OPS.has(v.op)) c.err(path + ".varCompare.op", "expected comparison operator");
      if (!isNum(v.value)) c.err(path + ".varCompare.value", "expected finite number");
      c.optStr(v, "tag", path + ".varCompare");
      break;
    case "dateAfter":
    case "dateBefore":
      if (typeof v !== "string" || !ISO_DATE.test(v)) c.err(path + "." + key, "expected ISO date YYYY-MM-DD");
      break;
    case "randomChance":
      if (!isNum(v) || v < 0 || v > 1) c.err(path + ".randomChance", "expected number between 0 and 1");
      break;
  }
}

function checkAiWeight(c: Checker, value: unknown, path: string) {
  if (!isObj(value)) {
    c.err(path, "expected aiWeight object");
    return;
  }
  if (!isNum(value.base)) c.err(path + ".base", "expected finite number");
  if (value.modifiers !== undefined) {
    if (!Array.isArray(value.modifiers)) {
      c.err(path + ".modifiers", "expected array");
      return;
    }
    value.modifiers.forEach((m, i) => {
      const p = path + ".modifiers[" + i + "]";
      if (!isObj(m)) {
        c.err(p, "expected modifier object");
        return;
      }
      checkCondition(c, m.when, p + ".when");
      c.optNum(m, "add", p);
      c.optNum(m, "factor", p);
    });
  }
}

function checkEffects(c: Checker, value: unknown, path: string, refs: RefBag) {
  if (!Array.isArray(value)) {
    c.err(path, "expected array of effects");
    return;
  }
  value.forEach((e, i) => checkEffect(c, e, path + "[" + i + "]", refs));
}

function checkEffect(c: Checker, value: unknown, path: string, refs: RefBag) {
  if (!isObj(value)) {
    c.err(path, "expected effect object");
    return;
  }
  const keys = presentKeys(value, EFFECT_KEYS);
  if (keys.length !== 1) {
    c.err(path, "effect must have exactly one operator");
    return;
  }
  const key = keys[0]!;
  const v = value[key];
  c.optStr(value, "tag", path);
  switch (key) {
    case "setFlag":
    case "clearFlag":
    case "setGlobalFlag":
    case "clearGlobalFlag":
    case "setIdeology":
    case "setLeader":
    case "logChronicle":
      if (!isStr(v)) c.err(path + "." + key, "expected non-empty string");
      break;
    case "completeFocus":
      if (!isStr(v)) c.err(path + "." + key, "expected non-empty string");
      else if (!refs.focusIds.has(v)) c.err(path + "." + key, "unknown focus '" + v + "'");
      break;
    case "fireEvent":
      if (!isStr(v)) c.err(path + "." + key, "expected non-empty string");
      else if (!refs.eventIds.has(v)) c.err(path + "." + key, "unknown event '" + v + "'");
      break;
    case "swapModule":
    case "stackModule":
      if (!isStr(v)) c.err(path + "." + key, "expected non-empty string");
      else if (refs.moduleIds && !refs.moduleIds.has(v)) c.err(path + "." + key, "unknown module '" + v + "'");
      break;
    case "setVar":
    case "addVar":
      if (!isObj(v)) {
        c.err(path + "." + key, "expected object");
        break;
      }
      if (!isStr(v.var)) c.err(path + "." + key + ".var", "expected non-empty string");
      if (!isNum(v.value)) c.err(path + "." + key + ".value", "expected finite number");
      c.optStr(v, "tag", path + "." + key);
      break;
    case "transferRegion":
      if (!isObj(v)) {
        c.err(path + "." + key, "expected object");
        break;
      }
      if (!isStr(v.region)) c.err(path + "." + key + ".region", "expected non-empty string");
      else if (refs.regionIds && !refs.regionIds.has(v.region)) c.err(path + "." + key + ".region", "unknown region '" + v.region + "'");
      if (!isStr(v.to)) c.err(path + "." + key + ".to", "expected non-empty string");
      break;
    case "createFaction":
      if (!isObj(v)) {
        c.err(path + "." + key, "expected object");
        break;
      }
      if (!isStr(v.id)) c.err(path + "." + key + ".id", "expected non-empty string");
      c.optStr(v, "name", path + "." + key);
      c.optStr(v, "leader", path + "." + key);
      break;
    case "joinFaction":
      if (!isObj(v) || !isStr(v.faction)) c.err(path + "." + key, "expected object with faction");
      else c.optStr(v, "tag", path + "." + key);
      break;
    case "leaveFaction":
      if (v !== true && !isObj(v)) c.err(path + "." + key, "expected true or object");
      else if (isObj(v)) c.optStr(v, "tag", path + "." + key);
      break;
    case "declareWar":
    case "makePeace":
      if (!isObj(v) || !isStr(v.target)) c.err(path + "." + key, "expected object with target");
      break;
    case "setOpinion":
      if (!isObj(v)) {
        c.err(path + "." + key, "expected object");
        break;
      }
      if (!isStr(v.target)) c.err(path + "." + key + ".target", "expected non-empty string");
      if (!isNum(v.value)) c.err(path + "." + key + ".value", "expected finite number");
      break;
    case "randomList":
      if (!Array.isArray(v) || v.length === 0) {
        c.err(path + ".randomList", "expected non-empty array");
        break;
      }
      v.forEach((o, i) => {
        const p = path + ".randomList[" + i + "]";
        if (!isObj(o)) {
          c.err(p, "expected outcome object");
          return;
        }
        if (!isNum(o.weight) || o.weight < 0) c.err(p + ".weight", "expected non-negative number");
        checkEffects(c, o.effects, p + ".effects", refs);
      });
      break;
  }
}

function checkFocus(c: Checker, value: unknown, path: string, refs: RefBag, ids: Set<string>) {
  if (!isObj(value)) {
    c.err(path, "expected focus object");
    return;
  }
  c.reqStr(value, "id", path);
  c.reqStr(value, "name", path);
  if (typeof value.description !== "string") c.err(path + ".description", "expected string");
  c.optStr(value, "icon", path);
  c.reqNum(value, "durationTicks", path);
  if (isNum(value.durationTicks) && value.durationTicks < 0) c.err(path + ".durationTicks", "must be >= 0");
  c.reqNum(value, "x", path);
  c.reqNum(value, "y", path);
  if (!Array.isArray(value.prereqs)) c.err(path + ".prereqs", "expected array of OR-groups");
  else {
    value.prereqs.forEach((group, i) => {
      if (!Array.isArray(group) || group.length === 0 || group.some((x) => typeof x !== "string")) {
        c.err(path + ".prereqs[" + i + "]", "expected non-empty array of focus ids");
        return;
      }
      for (const id of group) {
        if (!ids.has(id)) c.err(path + ".prereqs[" + i + "]", "unknown prerequisite '" + id + "'");
      }
    });
  }
  if (value.mutuallyExclusive !== undefined) {
    if (!Array.isArray(value.mutuallyExclusive) || value.mutuallyExclusive.some((x) => typeof x !== "string")) {
      c.err(path + ".mutuallyExclusive", "expected array of focus ids");
    } else {
      for (const id of value.mutuallyExclusive) {
        if (!ids.has(id)) c.err(path + ".mutuallyExclusive", "unknown mutually exclusive focus '" + id + "'");
      }
    }
  }
  if (value.available !== undefined) checkCondition(c, value.available, path + ".available");
  if (value.bypass !== undefined) checkCondition(c, value.bypass, path + ".bypass");
  checkEffects(c, value.effects, path + ".effects", refs);
  checkAiWeight(c, value.aiWeight, path + ".aiWeight");
}

function checkDecision(c: Checker, value: unknown, path: string, refs: RefBag) {
  if (!isObj(value)) {
    c.err(path, "expected decision object");
    return;
  }
  c.reqStr(value, "id", path);
  c.reqStr(value, "category", path);
  c.reqStr(value, "name", path);
  if (typeof value.description !== "string") c.err(path + ".description", "expected string");
  if (value.visible !== undefined) checkCondition(c, value.visible, path + ".visible");
  if (value.available !== undefined) checkCondition(c, value.available, path + ".available");
  c.optStr(value, "costVar", path);
  c.optNum(value, "cost", path);
  c.optNum(value, "cooldownTicks", path);
  c.optNum(value, "durationTicks", path);
  checkEffects(c, value.effects, path + ".effects", refs);
  if (value.removeEffects !== undefined) checkEffects(c, value.removeEffects, path + ".removeEffects", refs);
  checkAiWeight(c, value.aiWeight, path + ".aiWeight");
}

function checkEvent(c: Checker, value: unknown, path: string, refs: RefBag) {
  if (!isObj(value)) {
    c.err(path, "expected event object");
    return;
  }
  c.reqStr(value, "id", path);
  c.reqStr(value, "title", path);
  if (typeof value.description !== "string") c.err(path + ".description", "expected string");
  if (value.scope !== "country" && value.scope !== "global") c.err(path + ".scope", "expected 'country' or 'global'");
  if (value.isTriggeredOnly !== undefined && typeof value.isTriggeredOnly !== "boolean") {
    c.err(path + ".isTriggeredOnly", "expected boolean");
  }
  if (value.fireOnce !== undefined && typeof value.fireOnce !== "boolean") c.err(path + ".fireOnce", "expected boolean");
  if (value.trigger !== undefined) checkCondition(c, value.trigger, path + ".trigger");
  c.optNum(value, "mtthTicks", path);
  if (!Array.isArray(value.options) || value.options.length === 0) {
    c.err(path + ".options", "expected non-empty array of options");
    return;
  }
  const optIds = new Set<string>();
  value.options.forEach((o, i) => {
    const p = path + ".options[" + i + "]";
    if (!isObj(o)) {
      c.err(p, "expected option object");
      return;
    }
    c.reqStr(o, "id", p);
    c.reqStr(o, "label", p);
    c.optStr(o, "tooltip", p);
    if (typeof o.id === "string") {
      if (optIds.has(o.id)) c.err(p + ".id", "duplicate option id '" + o.id + "'");
      optIds.add(o.id);
    }
    if (o.available !== undefined) checkCondition(c, o.available, p + ".available");
    checkEffects(c, o.effects, p + ".effects", refs);
    if (!isNum(o.aiChance) || o.aiChance < 0) c.err(p + ".aiChance", "expected non-negative number");
  });
}

function collectIds(list: unknown, path: string, c: Checker, label: string): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(list)) {
    c.err(path, "expected array of " + label);
    return ids;
  }
  list.forEach((item, i) => {
    if (!isObj(item) || !isStr(item.id)) return;
    if (ids.has(item.id)) c.err(path + "[" + i + "].id", "duplicate " + label + " id '" + item.id + "'");
    ids.add(item.id);
  });
  return ids;
}

export interface ValidateOptions {
  knownModuleIds?: Iterable<string>;
  knownRegionIds?: Iterable<string>;
  knownTags?: Iterable<string>;
}

export function validateCountryModule(data: unknown, options: ValidateOptions = {}): ValidationResult {
  const c = new Checker();
  if (!isObj(data)) {
    return { ok: false, errors: [{ path: "$", message: "expected country module object" }] };
  }
  for (const key of ["id", "tag", "name", "era", "sourceMod", "color", "startingIdeology", "startingLeader"]) {
    c.reqStr(data, key, "$");
  }
  c.strArr(data.compatibleTags, "$.compatibleTags", true);
  c.strArr(data.tags, "$.tags", true);
  c.strArr(data.startingFlags, "$.startingFlags", true);
  if (!isObj(data.startingVars)) c.err("$.startingVars", "expected object of numbers");
  else {
    for (const [k, v] of Object.entries(data.startingVars)) {
      if (!isNum(v)) c.err("$.startingVars." + k, "expected finite number");
    }
  }
  if (data.replacesModuleId !== undefined && !isStr(data.replacesModuleId)) c.err("$.replacesModuleId", "expected non-empty string");
  if (data.stackable !== undefined && typeof data.stackable !== "boolean") c.err("$.stackable", "expected boolean");
  if (data.chainNext !== undefined) {
    if (typeof data.chainNext === "string") {
      if (!data.chainNext) c.err("$.chainNext", "expected non-empty string");
    } else if (Array.isArray(data.chainNext)) {
      data.chainNext.forEach((item, i) => {
        if (!isObj(item) || !isStr(item.moduleId)) c.err("$.chainNext[" + i + "]", "expected object with moduleId");
        else if (item.weight !== undefined && !isNum(item.weight)) c.err("$.chainNext[" + i + "].weight", "expected number");
      });
    } else c.err("$.chainNext", "expected string or array");
  }

  const focusIds = collectIds(data.focuses, "$.focuses", c, "focus");
  collectIds(data.decisions, "$.decisions", c, "decision");
  const eventIds = collectIds(data.events, "$.events", c, "event");
  const refs: RefBag = {
    focusIds,
    eventIds,
    moduleIds: options.knownModuleIds ? new Set(options.knownModuleIds) : undefined,
    regionIds: options.knownRegionIds ? new Set(options.knownRegionIds) : undefined,
  };
  if (Array.isArray(data.focuses)) data.focuses.forEach((f, i) => checkFocus(c, f, "$.focuses[" + i + "]", refs, focusIds));
  if (Array.isArray(data.decisions)) data.decisions.forEach((d, i) => checkDecision(c, d, "$.decisions[" + i + "]", refs));
  if (Array.isArray(data.events)) data.events.forEach((e, i) => checkEvent(c, e, "$.events[" + i + "]", refs));
  return { ok: c.errors.length === 0, errors: c.errors };
}

export function validateScenario(data: unknown, options: ValidateOptions = {}): ValidationResult {
  const c = new Checker();
  if (!isObj(data)) return { ok: false, errors: [{ path: "$", message: "expected scenario object" }] };
  for (const key of ["id", "name"]) c.reqStr(data, key, "$");
  if (typeof data.description !== "string") c.err("$.description", "expected string");
  if (typeof data.startDate !== "string" || !ISO_DATE.test(data.startDate)) c.err("$.startDate", "expected ISO date YYYY-MM-DD");
  if (data.tickUnit !== "day" && data.tickUnit !== "week") c.err("$.tickUnit", "expected 'day' or 'week'");
  c.strArr(data.globalFlags, "$.globalFlags", true);

  const slotTags = new Set<string>();
  if (!Array.isArray(data.countrySlots)) c.err("$.countrySlots", "expected array");
  else {
    data.countrySlots.forEach((slot, i) => {
      const p = "$.countrySlots[" + i + "]";
      if (!isObj(slot)) {
        c.err(p, "expected country slot");
        return;
      }
      c.reqStr(slot, "tag", p);
      if (typeof slot.tag === "string") {
        if (slotTags.has(slot.tag)) c.err(p + ".tag", "duplicate tag '" + slot.tag + "'");
        slotTags.add(slot.tag);
      }
      if (!Array.isArray(slot.moduleIds) || slot.moduleIds.some((x) => typeof x !== "string")) {
        c.err(p + ".moduleIds", "expected array of module ids");
      } else if (options.knownModuleIds) {
        const known = new Set(options.knownModuleIds);
        for (const id of slot.moduleIds) {
          if (!known.has(id as string)) c.err(p + ".moduleIds", "unknown module '" + String(id) + "'");
        }
      }
      c.optStr(slot, "name", p);
    });
  }

  if (!Array.isArray(data.regions)) c.err("$.regions", "expected array");
  else {
    const regionIds = new Set<string>();
    data.regions.forEach((region, i) => {
      const p = "$.regions[" + i + "]";
      if (!isObj(region)) {
        c.err(p, "expected region object");
        return;
      }
      c.reqStr(region, "id", p);
      c.reqStr(region, "name", p);
      c.reqStr(region, "initialOwnerTag", p);
      c.strArr(region.coreTags, p + ".coreTags", true);
      if (typeof region.id === "string") {
        if (regionIds.has(region.id)) c.err(p + ".id", "duplicate region id '" + region.id + "'");
        regionIds.add(region.id);
      }
      if (typeof region.initialOwnerTag === "string" && slotTags.size && !slotTags.has(region.initialOwnerTag)) {
        c.err(p + ".initialOwnerTag", "unknown owner tag '" + region.initialOwnerTag + "'");
      }
    });
  }

  if (!Array.isArray(data.factions)) c.err("$.factions", "expected array");
  else {
    const factionIds = new Set<string>();
    data.factions.forEach((f, i) => {
      const p = "$.factions[" + i + "]";
      if (!isObj(f)) {
        c.err(p, "expected faction object");
        return;
      }
      c.reqStr(f, "id", p);
      c.reqStr(f, "name", p);
      c.reqStr(f, "leaderTag", p);
      c.strArr(f.memberTags, p + ".memberTags", true);
      if (typeof f.id === "string") {
        if (factionIds.has(f.id)) c.err(p + ".id", "duplicate faction id '" + f.id + "'");
        factionIds.add(f.id);
      }
      if (typeof f.leaderTag === "string" && slotTags.size && !slotTags.has(f.leaderTag)) {
        c.err(p + ".leaderTag", "unknown leader tag '" + f.leaderTag + "'");
      }
    });
  }

  if (!Array.isArray(data.wars)) c.err("$.wars", "expected array");
  else {
    data.wars.forEach((w, i) => {
      const p = "$.wars[" + i + "]";
      if (!isObj(w)) {
        c.err(p, "expected war object");
        return;
      }
      c.reqStr(w, "attackerTag", p);
      c.reqStr(w, "defenderTag", p);
      for (const key of ["attackerTag", "defenderTag"] as const) {
        const tag = w[key];
        if (typeof tag === "string" && slotTags.size && !slotTags.has(tag)) c.err(p + "." + key, "unknown tag '" + tag + "'");
      }
    });
  }

  return { ok: c.errors.length === 0, errors: c.errors };
}
