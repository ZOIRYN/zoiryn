# ZOIRYN contracts

Solidity 0.8.28 (via IR, EVM `cancun`) with OpenZeppelin 5.6 and Foundry.

| Contract | Owner | What it does |
|---|---|---|
| `ZoirynArchive` | none | Registration, agent confirmation, heartbeats, heirs and succession |
| `ZoirynWorks` | none | Opens one mandate vault per agent, as a deterministic clone |
| `ZoirynVault` | none (keeper-controlled) | Lets the agent act within an allow-list, daily limits and working hours. Approvals and permits are forbidden. |
| `ZoirynBond` | Guarded | Collateral per agent, with a 7-day release delay. Frozen while claims are open. The heir inherits it. |
| `ZoirynLedger` | Guarded | Weekly grades filed by a clerk. Grades can be appealed and struck by the court. |
| `ZoirynArena` | Guarded | Sealed forecasts. Each round declares its decimals; the clerk settles from a Uniswap v4 pool. |
| `ZoirynCourt` | Guarded | Claims and grade appeals, decided by a staked jury with sealed ballots and settled one ballot at a time |
| `Guarded` | | Two-step ownership, a guardian who can pause, a pause that expires after 30 days, and ownership that cannot be renounced |

## Build and test

```sh
npm install                        # OpenZeppelin
forge build
forge test
FOUNDRY_PROFILE=deep forge test    # longer fuzz and invariant runs
```

## Deploy scripts

`script/Deploy.s.sol` contains four scripts, signed by the owner wallet (`--interactives 1` or a hardware wallet).

| Script | Run | Environment |
|---|---|---|
| `Deploy` | once | `CLERK` |
| `SetToken` | once the token exists | `TOKEN`, `BOND`, `ARENA`, `COURT`, `CLAIM_DEPOSIT`, `QUORUM`, `QUORUM_BPS` (keep ≥ 2000), `MIN_VOTE` |
| `SetGuardian` | once | `GUARDIAN`, `BOND`, `LEDGER`, `ARENA`, `COURT` |
| `MoveToSafe` | optional | `SAFE`, `BOND`, `LEDGER`, `ARENA`, `COURT`. The Safe then calls `acceptOwnership()` on each contract. |

Example:

```sh
CLERK=0x... forge script script/Deploy.s.sol:Deploy --tc Deploy \
  --rpc-url https://rpc.mainnet.chain.robinhood.com --sender <owner address> \
  --broadcast --slow --interactives 1
```

For Elysium, use `--rpc-url https://rpc.elysium.kinetiq.xyz`.

`export-abi.sh` regenerates the ABIs used by the website after `forge build`.
