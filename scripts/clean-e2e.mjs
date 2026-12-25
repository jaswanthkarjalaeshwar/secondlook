// Gives each end-to-end run a fresh database so results do not depend on the previous run.
import { rmSync } from "node:fs";

rmSync(process.env.E2E_PORT ? `.data/e2e-${process.env.E2E_PORT}` : ".data/e2e", { recursive: true, force: true });
