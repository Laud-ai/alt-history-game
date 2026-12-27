import type { CountryModule, ScenarioDefinition } from "../schema/types";
import usa from "./modules/usa-2025.json";
import chn from "./modules/chn-2025.json";
import deu from "./modules/deu-2025.json";
import rus from "./modules/rus-2025.json";
import fra from "./modules/fra-2025.json";
import prt from "./modules/prt-2025.json";
import pol from "./modules/pol-2025.json";
import ita from "./modules/ita-2025.json";
import bel from "./modules/bel-2025.json";
import mex from "./modules/mex-2025.json";
import gbr from "./modules/gbr-2025.json";
import bra from "./modules/bra-2025.json";
import usaCrisis from "./modules/usa-fracture-crisis.json";
import prtBonus from "./modules/prt-fifth-empire-bonus.json";
import scenario from "./scenarios/world-2025.json";

export const world2025Modules = [usa, chn, deu, rus, fra, prt, pol, ita, bel, mex, gbr, bra, usaCrisis, prtBonus] as CountryModule[];
export const world2025Scenario = scenario as ScenarioDefinition;
