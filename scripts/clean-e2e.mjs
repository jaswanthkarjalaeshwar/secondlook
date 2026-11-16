// Gives each end-to-end run a fresh database so results do not depend on the previous run.
import { rmSync } from "node:fs";

rmSync(".data/e2e", { recursive: true, force: true });
