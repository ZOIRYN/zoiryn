#!/bin/sh
# Re-export ABIs to the web app after `forge build`.
cd "$(dirname "$0")/.."
for c in ZoirynArchive ZoirynBond ZoirynLedger ZoirynWorks ZoirynVault ZoirynArena ZoirynCourt; do
  node -e "const j=require('./contracts/out/$c.sol/$c.json');process.stdout.write('export const abi = '+JSON.stringify(j.abi)+' as const;\n')" > lib/abi/$c.ts
done
