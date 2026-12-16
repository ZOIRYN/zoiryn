// The runner kit lives once, in runner/; the package ships a copy as its command.
import { copyFileSync, mkdirSync, chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";

const from = fileURLToPath(new URL("../../runner/zoiryn-runner.mjs", import.meta.url));
const to = fileURLToPath(new URL("../bin/zoiryn-runner.mjs", import.meta.url));
mkdirSync(fileURLToPath(new URL("../bin/", import.meta.url)), { recursive: true });
copyFileSync(from, to);
chmodSync(to, 0o755);
console.log("bin/zoiryn-runner.mjs copied from runner/");
