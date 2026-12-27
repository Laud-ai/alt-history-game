import type { Effect } from "../schema/types";

export function summarizeEffect(effect: Effect): string {
  if ("setFlag" in effect) return "Set flag " + effect.setFlag;
  if ("clearFlag" in effect) return "Clear flag " + effect.clearFlag;
  if ("setGlobalFlag" in effect) return "Set global flag " + effect.setGlobalFlag;
  if ("clearGlobalFlag" in effect) return "Clear global flag " + effect.clearGlobalFlag;
  if ("setVar" in effect) return "Set " + effect.setVar.var + " to " + effect.setVar.value;
  if ("addVar" in effect) return "Change " + effect.addVar.var + " by " + effect.addVar.value;
  if ("setIdeology" in effect) return "Ideology becomes " + effect.setIdeology;
  if ("setLeader" in effect) return "Leader becomes " + effect.setLeader;
  if ("completeFocus" in effect) return "Complete focus " + effect.completeFocus;
  if ("swapModule" in effect) return "Swap module to " + effect.swapModule;
  if ("stackModule" in effect) return "Stack module " + effect.stackModule;
  if ("fireEvent" in effect) return "Fire event " + effect.fireEvent;
  if ("transferRegion" in effect) return "Transfer " + effect.transferRegion.region + " to " + effect.transferRegion.to;
  if ("createFaction" in effect) return "Create faction " + (effect.createFaction.name ?? effect.createFaction.id);
  if ("joinFaction" in effect) return "Join faction " + effect.joinFaction.faction;
  if ("leaveFaction" in effect) return "Leave faction";
  if ("declareWar" in effect) return "Declare war on " + effect.declareWar.target;
  if ("makePeace" in effect) return "Make peace with " + effect.makePeace.target;
  if ("setOpinion" in effect) return "Set opinion of " + effect.setOpinion.target + " to " + effect.setOpinion.value;
  if ("logChronicle" in effect) return effect.logChronicle;
  if ("randomList" in effect) return "Random outcome (" + effect.randomList.length + " possibilities)";
  return "Effect";
}

export function summarizeEffects(effects: Effect[] | undefined): string[] {
  if (!effects || effects.length === 0) return ["No effects"];
  return effects.map(summarizeEffect);
}
