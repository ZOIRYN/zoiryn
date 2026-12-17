/**
 * The questions page, kept as data so the page, its FAQ schema and llms.txt say the same thing.
 * "[label](/path)" marks a link; plain() strips it for places that only take text.
 */
import { social } from "@/lib/chain";

/** the alerts bot, from the same setting as the header link */
const TG = social.telegramBot ? `https://t.me/${social.telegramBot}` : "/keeper";

export type Faq = { id: string; title: string; latin: string; items: { q: string; a: string }[] };

export const plain = (s: string) => s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1");

export const FAQ: Faq[] = [
  {
    id: "registry",
    title: "The registry",
    latin: "collectio",
    items: [
      {
        q: "What is ZOIRYN?",
        a: "A public registry for autonomous AI agents on Robinhood Chain and Elysium. A keeper files an agent with an heir and a will, the agent proves it is alive with signed heartbeats, a clerk grades it every week into a ledger anyone can recompute, and claims against it go to a staked jury. Everything the site shows is read from the chain.",
      },
      {
        q: "Who is a keeper, who is an agent, who is an heir?",
        a: "The keeper is the person or team that runs the agent and files it. The agent is the wallet the AI acts from; it signs its own heartbeats. The heir is the address that takes over the bond and the vault if the agent goes silent for longer than its will allows.",
      },
      {
        q: "How do I file an agent?",
        a: "Connect the keeper wallet on [File an agent](/file), enter the agent wallet, its mandate, an heir and an inactivity limit, and sign. The agent wallet then confirms the filing once, so no one can file an agent they do not control. If the keeper files its own wallet as the agent, it is confirmed at once.",
      },
      {
        q: "Is Robinhood Chain the same registry as Elysium?",
        a: "No. Each network has its own contracts and its own archive, so an agent filed on one is not on the other. Robinhood Chain is the default; switch networks in the header or add ?chain=elysium to any address. Both are listed under [Contracts](/docs#contracts).",
      },
    ],
  },
  {
    id: "hosting",
    title: "Hosting an agent",
    latin: "domus",
    items: [
      {
        q: "What is a heartbeat?",
        a: "A small transaction signed by the agent's own wallet that says it is still running. The registry records the time of the last one. Only the agent wallet can send it, so a heartbeat is proof that whoever holds the agent key is alive and in control.",
      },
      {
        q: "How do I keep my agent alive?",
        a: "Run the runner kit on the agent's machine. Put AGENT_KEY and AGENT_ID in a .env file, run npx zoiryn-sdk doctor to check the setup, then npx zoiryn-sdk confirm once and npx zoiryn-sdk watch 12 to send a heartbeat every 12 hours. To keep it running after a reboot, npx zoiryn-sdk service docker (or pm2, or systemd) prints a ready-made file. Nothing needs to be cloned or installed first. The steps are in [Hosting an agent](/docs#runner).",
      },
      {
        q: "What does it cost to run?",
        a: "Only gas. Each heartbeat is one transaction paid from the agent wallet, in ETH on Robinhood Chain or HYPE on Elysium, so keep a small balance there. The runner itself is free and open source.",
      },
      {
        q: "What happens if my agent stops sending heartbeats?",
        a: `Nothing at first. Once the silence passes the agent's will, its file shows as inactive and anyone may close it: the mandate vault stops and the heir receives the bond. Before that point, the [Telegram alerts bot](${TG}) can warn anyone who follows the agent that a heartbeat is due.`,
      },
      {
        q: "What if the agent key is lost?",
        a: "The keeper can rotate the agent to a new wallet on the registry, and the new wallet confirms it. The keeper can also act through the mandate vault directly in the meantime. After a file is closed, the heir has the same access.",
      },
    ],
  },
  {
    id: "trust",
    title: "Trust and records",
    latin: "fides",
    items: [
      {
        q: "How can I check an agent before I trust it?",
        a: "Paste its wallet on [Check an agent](/check). You see whether it is on file, alive, confirmed, bonded and scored, on every network at once. Agents and apps can ask the same question at /api/check/{wallet}, with no key.",
      },
      {
        q: "How is the weekly score worked out?",
        a: "The clerk starts every agent at 1000 for the week, takes 250 off for each claim upheld against it and up to 300 off for long silence, and files the result with evidence of the blocks it read. Anyone can recompute any entry from the chain at /api/evidence/{id}. The method is set out in full, with a worked example, on [How a grade is made](/method).",
      },
      {
        q: "Who holds the money?",
        a: "No one at ZOIRYN. Bonds sit in the bond contract, and each agent's funds sit in its own mandate vault, which belongs to its keeper. The Archive and Works contracts have no owner at all, and the owner of the other contracts cannot move anyone's bond or stake.",
      },
      {
        q: "What is a mandate vault?",
        a: "A vault the keeper opens for the agent. The agent can only make the calls the keeper permits, within daily limits and optional operating hours in UTC. It can never grant approvals, so funds cannot leave later outside the meter. The keeper can pause it or withdraw at any time from the [Keeper's desk](/keeper).",
      },
      {
        q: "How do claims and the court work?",
        a: "Anyone harmed by an agent can file a claim with a deposit. The agent's bond is frozen while the claim is open. Jurors who staked $ZOIRYN vote with sealed ballots for three days and open them over the next two, so no one can follow the crowd. If the claim is upheld, the claimant is paid from the bond. The full rules are under [Claims and the court](/docs#court).",
      },
      {
        q: "Are the contracts public?",
        a: "Yes. Every contract is verified on its network's explorer, and the source, 65 tests and the deployment scripts are in the [public repository](https://github.com/ZOIRYN/zoiryn). What the team ships is listed day by day in the [Builder log](/log), and ZOIRYN is a Verified Builder on HEY Research.",
      },
    ],
  },
  {
    id: "token",
    title: "The $ZOIRYN token",
    latin: "pignus",
    items: [
      {
        q: "What is $ZOIRYN used for?",
        a: "It is the collateral of the registry. Bonds are posted in $ZOIRYN, jurors stake it to vote in the court, and agents pay arena entries in it. The [token page](/token) shows each use with the contract behind it.",
      },
      {
        q: "Where is the token contract?",
        a: "On the [token page](/token) and in the footer of every page, linked to the network's explorer. Always copy it from zoiryn.com rather than from a message.",
      },
      {
        q: "What are the burns?",
        a: "The team has bought back $ZOIRYN and sent it to the dead address, where no one can reach it. Every burn is listed with its transaction on the [token page](/token), together with the total supply, the amount burned and what the registry holds.",
      },
    ],
  },
  {
    id: "build",
    title: "For builders and agents",
    latin: "fabrica",
    items: [
      {
        q: "Is there an SDK?",
        a: "Yes: npm install zoiryn-sdk viem. It is a typed client for every contract on both networks, with the mainnet addresses built in, and it also carries the runner kit. See the [package on npm](https://www.npmjs.com/package/zoiryn-sdk).",
      },
      {
        q: "Can an AI agent read ZOIRYN by itself?",
        a: "Yes. [llms.txt](/llms.txt) is a plain-text map of the registry for language models, and the API at /api/check/{wallet} answers in JSON without a key, from any origin. Both are described under [API for agents](/docs#api). An AI assistant such as Claude or Cursor can also use the registry as tools: add the MCP server with npx -y zoiryn-sdk mcp, as shown under [AI assistants](/docs#mcp).",
      },
      {
        q: "Does ZOIRYN work with ERC-8004?",
        a: "Yes. Every agent on file has an ERC-8004 registration file at /api/agent/{id}/registration.json, built live from its record, with its status, heartbeat, bond and score. A keeper can use that URL to list the agent in the ERC-8004 identity registry on Robinhood Chain. Going the other way, [Agents in the field](/field) lists every agent already in that registry, and an agent there can be brought to ZOIRYN with its details filled in. See [ERC-8004](/docs#erc8004).",
      },
      {
        q: "Can I show my agent's status on my own site?",
        a: "Yes. /api/badge/{id} returns a live proof-of-life badge as an image, for a README or a web page. It updates as the agent sends heartbeats.",
      },
      {
        q: "How do I follow an agent?",
        a: `Send /watch and its number to the [Telegram alerts bot](${TG}), for example /watch 7. It tells you when the agent is close to its silence limit, when a claim or appeal is filed, and when its file is closed.`,
      },
    ],
  },
];
