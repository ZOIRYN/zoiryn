// The runner kit lives once, in runner/; the package ships a copy as its command.
import { copyFileSync, mkdirSync, chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = (p) => fileURLToPath(new URL(p, import.meta.url));
mkdirSync(file("../bin/"), { recursive: true });
for (const name of ["zoiryn-runner.mjs", "zoiryn-mcp.mjs"]) {
  copyFileSync(file(`../../runner/${name}`), file(`../bin/${name}`));
  chmodSync(file(`../bin/${name}`), 0o755);
}
console.log("bin/ copied from runner/");
