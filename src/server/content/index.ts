import type { ScenarioInput } from "../sim/definition";
import { customerScenarios } from "./scenarios/customer";
import { engineeringScenarios } from "./scenarios/engineering";
import { financeScenarios } from "./scenarios/finance";
import { productScenarios } from "./scenarios/product";

/** The twelve launch scenarios, as authored. Seeding validates each one before storing it. */
export const SEED_SCENARIOS: ScenarioInput[] = [...productScenarios, ...customerScenarios, ...financeScenarios, ...engineeringScenarios];
