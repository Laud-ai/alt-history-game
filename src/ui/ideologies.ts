export const IDEOLOGY_COLORS: Record<string, string> = {
  liberal_democracy: "#4f8fd6",
  reformist_left: "#4f8fd6",
  eco_socialism: "#3faf78",
  atlantic_green: "#2f9e6b",
  green_technocracy: "#3faf78",
  national_populism: "#c47a3a",
  neo_maoism: "#c4453c",
  neo_maoist: "#c4453c",
  technocracy: "#5aa7b8",
  authoritarian_nationalism: "#7a5ea8",
  party_state: "#a33b45",
  monarchism: "#c6a15a",
  fifth_empire: "#b0893e",
  neo_bonapartism: "#6d6aa8",
  syndicalism: "#b5526a",
  emergency_junta: "#8a5a44",
  neutral: "#8b95a3",
};

export const IDEOLOGY_LABELS: Record<string, string> = {
  liberal_democracy: "Liberal Democracy",
  eco_socialism: "Eco-Socialism",
  atlantic_green: "Atlantic Green",
  national_populism: "National Populism",
  neo_maoism: "Neo-Maoism",
  technocracy: "Technocracy",
  authoritarian_nationalism: "Authoritarian Nationalism",
  party_state: "Party State",
  monarchism: "Monarchism",
  fifth_empire: "Fifth Empire",
  neo_bonapartism: "Neo-Bonapartism",
  syndicalism: "Syndicalism",
  emergency_junta: "Emergency Junta",
};

export function ideologyColor(ideology: string): string {
  const known = IDEOLOGY_COLORS[ideology];
  if (known) return known;
  let hash = 0;
  for (let i = 0; i < ideology.length; i++) hash = (hash * 31 + ideology.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  return "hsl(" + hue + " 42% 46%)";
}

export function ideologyLabel(ideology: string): string {
  return IDEOLOGY_LABELS[ideology] ?? ideology.replaceAll("_", " ");
}

export const FACTION_COLORS: Record<string, string> = {
  atlantic_green: "#2f9e6b",
  revivalist_axis: "#c47a3a",
  red_international: "#c4453c",
  kleptocratic_axis: "#8a6a3a",
  new_burgundy: "#6d8aa8",
};
