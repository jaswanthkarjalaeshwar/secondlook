import type { ScenarioInput } from "../sim/definition";
import { customerCases } from "./cases/customer";
import { engineeringCases } from "./cases/engineering";
import { financeCases } from "./cases/finance";
import { productCases } from "./cases/product";
import { customerScenarios } from "./scenarios/customer";
import { engineeringScenarios } from "./scenarios/engineering";
import { financeScenarios } from "./scenarios/finance";
import { productScenarios } from "./scenarios/product";

/**
 * One scenario for each of the 72 modules, as authored: twelve long ones and sixty short cases.
 * The long ones come first because the demo data assigns the first of each department.
 * Seeding validates each one before storing it.
 */
export const SEED_SCENARIOS: ScenarioInput[] = [
  ...productScenarios,
  ...customerScenarios,
  ...financeScenarios,
  ...engineeringScenarios,
  ...productCases,
  ...customerCases,
  ...financeCases,
  ...engineeringCases,
];
