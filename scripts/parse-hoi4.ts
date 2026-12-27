import { readdirSync, readFileSync, statSync, writeFileSync } from "fs";
import { join } from "path";
import { compileHoi4Mod } from "../src/parser/modCompiler";
import { validateCountryModule } from "../src/schema/validate";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

function args(name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === name && process.argv[i + 1]) out.push(process.argv[i + 1]!);
  }
  return out;
}

function listFiles(dir: string, suffix: string): string[] {
  try {
    if (!statSync(dir).isDirectory()) return [];
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listFiles(path, suffix));
    else if (name.endsWith(suffix)) out.push(path);
  }
  return out;
}

function readAll(paths: string[]): string[] {
  return paths.map((path) => readFileSync(path, "utf8"));
}

export function run(argv: string[] = process.argv.slice(2)) {
  process.argv = [process.argv[0] ?? "node", process.argv[1] ?? "parse-hoi4", ...argv];
  const tag = (arg("--tag") ?? "UNK").toUpperCase();
  const id = arg("--id") ?? tag.toLowerCase() + "-hoi4";
  const name = arg("--name") ?? id;
  const dir = arg("--dir");
  const focus = args("--focus");
  const events = args("--events");
  const decisions = args("--decisions");
  const loc = args("--loc");
  if (dir) {
    focus.push(...listFiles(join(dir, "common/national_focus"), ".txt"));
    events.push(...listFiles(join(dir, "events"), ".txt"));
    decisions.push(...listFiles(join(dir, "common/decisions"), ".txt"));
    loc.push(...listFiles(join(dir, "localisation"), ".yml"));
    loc.push(...listFiles(join(dir, "localization"), ".yml"));
  }
  const out = arg("--out");
  if (focus.length === 0 && events.length === 0 && decisions.length === 0) {
    console.error("No HOI4 files found. Pass --focus, --events, --decisions, or --dir.");
    process.exitCode = 1;
    return;
  }
  const bundle = compileHoi4Mod({
    tag,
    id,
    name,
    focusSources: readAll(focus),
    eventSources: readAll(events),
    decisionSources: readAll(decisions),
    localizationSources: readAll(loc),
  });
  const validation = validateCountryModule(bundle.module);
  const json = JSON.stringify(bundle, null, 2) + "\n";
  if (out) writeFileSync(out, json);
  console.log(
    "Compiled " + bundle.module.id +
    ": " + bundle.stats.focuses + " focuses, " +
    bundle.stats.events + " events, " +
    bundle.stats.decisions + " decisions, " +
    validation.errors.length + " validation errors, " +
    bundle.warnings.length + " warnings",
  );
  if (!validation.ok) process.exitCode = 1;
}
