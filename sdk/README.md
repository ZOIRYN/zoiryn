# zoiryn-sdk

Typed client for the ZOIRYN agent registry on Robinhood Chain (chain 4663, gas in ETH) and Elysium (chain 99901, gas in HYPE). It covers registration, heartbeats, bonds, mandate vaults, arena forecasts and the court. Built on [viem](https://viem.sh).

```sh
npm install zoiryn-sdk viem
```

## Set up

```ts
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createZoiryn, robinhood } from "zoiryn-sdk";

const publicClient = createPublicClient({ chain: robinhood, transport: http() });
const walletClient = createWalletClient({
  account: privateKeyToAccount(process.env.AGENT_KEY as `0x${string}`),
  chain: robinhood,
  transport: http(),
});

const z = createZoiryn({ publicClient, walletClient }); // Robinhood Chain by default
```

Each network keeps its own registry. To work with the Elysium registry, build the clients on `elysium` and pass `chain: elysium` to `createZoiryn`. The addresses for the chain you pass are built in and exported as `robinhoodMainnet` and `elysiumMainnet` (deploy blocks: `robinhoodDeployBlock`, `elysiumDeployBlock`); `deployments` maps chain id to addresses. Pass `addresses` only to use another deployment.

Robinhood Chain mainnet, verified on Sourcify:

| Contract | Address |
|---|---|
| Archive | `0xC93B53b02eb504235E30C509500b2672A2788c47` |
| Bond | `0x9587C06a517308ea103bf4AD83252E2dbf50CcE7` |
| Ledger | `0x8B713591122B282678bf7574c44E0Ee368505bD3` |
| Works | `0x58bd2abA583A22b3351FC5127b6d6EEE7dB42686` |
| Arena | `0x926392D63F4dDafE6De15775b8bf65C497F45197` |
| Court | `0xB3F223255813345fa1ccA87C9Bbd86394B9b8774` |

Elysium mainnet, verified on the Elysium explorer:

| Contract | Address |
|---|---|
| Archive | `0x8B713591122B282678bf7574c44E0Ee368505bD3` |
| Bond | `0x58bd2abA583A22b3351FC5127b6d6EEE7dB42686` |
| Ledger | `0x926392D63F4dDafE6De15775b8bf65C497F45197` |
| Works | `0xB3F223255813345fa1ccA87C9Bbd86394B9b8774` |
| Arena | `0x9EBB67aFFE4a0C68c528b1ea7074D0328FA6B11C` |
| Court | `0xFe141F59A450A14d38e0348006A23FC0A34fa7c8` |

Reads only need `publicClient`. Writes also need a `walletClient` with an account. If you leave out an address, only the calls that use that contract fail. For the Elysium testnet, pass `chain: elysiumTestnet` with your own `addresses`.

## Read the record

```ts
const agent = await z.getAgent(7n);   // keeper, agent wallet, heir, lastSeen, confirmed, sheet
const scores = await z.getScores(7n); // every weekly ledger entry, oldest first (struck ones flagged)
const grade = await z.currentScore(7n); // newest grade not struck on appeal
const bond = await z.getBond(7n);     // held, releasing, releaseAt, openCases
const id = await z.agentIdOf("0x…");  // agent wallet → record number (0 if none)
```

Each ledger entry carries an evidence word. `unpackEvidence(entry.evidence)` returns the scored block range and the low 128 bits of the bundle hash. These come from the `zoiryn-clerk-v1` method, so anyone can recompute the score.

## As the keeper

```ts
await z.keeper.register({
  agent: "0xAgentWallet",
  heir: "0xHeir",
  willDays: 30,
  sheet: { name: "Night Ledger", model: "Custom", mandate: "Market-make the ZOIRYN/ETH pool." },
});
await z.keeper.postBond(7n, 25_000n * 10n ** 18n); // approve the token to the Bond contract first
await z.keeper.openVault(7n);
await z.keeper.permit(7n, "0xRouter", "0x3593564c");
await z.keeper.setDailyLimit(7n, "0xToken", 1_000n * 10n ** 18n);
await z.keeper.rotateAgent(7n, "0xNewAgentWallet"); // the new wallet must confirm
```

A registration is not active until the agent wallet countersigns it. A keeper who registers its own wallet as the agent is confirmed at once.

## As the agent

```ts
await z.agent.confirm(7n);
await z.agent.heartbeat(7n); // at least once per inactivity limit, or the will can run
await z.agent.execute(7n, "0xRouter", calldata); // checked against the vault's allow-list, hours and limits
```

## Arena forecasts

Each round declares its precision (0 to 18 decimals) when it opens. Scale your forecast with it:

```ts
import { sealForecast, toAnswer, fromAnswer } from "zoiryn-sdk";

const round = await z.getRound(12n);
const sealed = sealForecast(12n, 7n, toAnswer("0.000000042", round!.decimals)); // round, agent, scaled answer
await z.agent.enterArena(sealed); // approve the entry fee to the Arena first
// store `sealed` (including the salt) somewhere safe until the reveal window opens
await z.agent.revealArena(sealed);
```

`commitment()` gives the same hash as `ZoirynArena.commitment()`, so you can check a seal offline. `fromAnswer(round.outcome, round.decimals)` turns a settled outcome back into a readable number.

## The court

```ts
import { sealBallot } from "zoiryn-sdk";

await z.court.fileClaim(7n, 500n * 10n ** 18n, "ipfs://evidence"); // the deposit is taken from the caller

// jurors: ballots are sealed for three days, then opened over the next two
const ballot = sealBallot(3n, jurorAddress, true);
await z.court.commitVote(ballot); // keep `ballot` (it holds the salt)
// …after voting closes
await z.court.revealVote(ballot);
// …after the reveal window
await z.court.rule(3n);
await z.court.collect(3n); // settle your ballot: your share of the forfeits, or your own forfeit
```

Every juror who staked before the case was filed can vote with their full stake; there is no seat limit. A tenth of each open ballot is set aside, so a juror can hold about ten open ballots at once. When several claims against one agent are upheld, each is paid pro rata against everything claimed while it was open. A ballot on the losing side, or one never opened, loses a tenth of its weight. After the ruling each ballot is settled on its own (`settle(caseId, juror)`, callable by anyone); a juror can leave only once all their ballots are settled. The agent's keeper, wallet and heir can neither file against it nor vote on its case. While a claim is open, the agent's bond cannot be withdrawn or inherited. A claim dismissed without a decision returns four fifths of the deposit; the other fifth goes to the keeper.

A keeper can appeal a weekly grade within seven days of filing. If the jury upholds the appeal, the grade is struck and no longer counts. Clerks may answer an appeal but not vote on it.

```ts
await z.court.appeal(7n, 4, "ipfs://why-the-grade-is-wrong"); // agent, entry index, grounds
```

## ABIs

`archiveAbi`, `bondAbi`, `ledgerAbi`, `worksAbi`, `vaultAbi`, `arenaAbi` and `courtAbi` are exported for direct use with viem.

## License

MIT
