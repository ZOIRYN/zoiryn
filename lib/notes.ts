import { cacheLife, cacheTag } from "next/cache";
import { formatUnits } from "viem";
import { archiveAbi, arenaAbi, bondAbi, client, contracts, courtAbi, fromBlock, ledgerAbi, worksAbi } from "./chain";
import { readSpecimen } from "./archive";
import { amount, catalogNo } from "./format";

export type Note = { at: number; plate: string; text: string; href?: string; tone?: "amber" | "seal" };

type Raw = { block: bigint; index: number; plate: string; tone?: Note["tone"]; agent?: number; make: (name: string) => string; href?: string };

const RULING = ["", "", "upheld", "rejected", "dismissed"];

/** The most recent things that happened in the archive, newest first. */
export async function fieldNotes(limit = 10): Promise<Note[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("chain");
  if (!contracts.archive) return [];
  try {
    const head = await client.getBlockNumber();
    const window = BigInt(process.env.NOTES_WINDOW_BLOCKS || "200000");
    const start = head > window && head - window > fromBlock ? head - window : fromBlock;
    const range = { fromBlock: start, toBlock: head };
    const raw: Raw[] = [];
    const tag = (l: { blockNumber: bigint; logIndex: number }) => ({ block: l.blockNumber, index: l.logIndex });

    const jobs: Promise<void>[] = [];
    jobs.push(
      client.getContractEvents({ address: contracts.archive, abi: archiveAbi, eventName: "Born", ...range }).then((ls) =>
        ls.forEach((l) => {
          const id = Number(l.args.id);
          raw.push({ ...tag(l), plate: "I", agent: id, href: `/archive/${id}`, make: (n) => `${n} registered as ${catalogNo(id)}.` });
        }),
      ),
      client.getContractEvents({ address: contracts.archive, abi: archiveAbi, eventName: "Deceased", ...range }).then((ls) =>
        ls.forEach((l) => {
          const id = Number(l.args.id);
          raw.push({ ...tag(l), plate: "VIII", agent: id, href: `/archive/${id}`, make: (n) => `${n} exceeded its inactivity limit. Record closed.` });
        }),
      ),
    );
    if (contracts.bond) {
      jobs.push(
        client.getContractEvents({ address: contracts.bond, abi: bondAbi, eventName: "Posted", ...range }).then((ls) =>
          ls.forEach((l) => {
            const id = Number(l.args.id);
            const amt = amount(formatUnits(l.args.amount ?? 0n, 18));
            raw.push({ ...tag(l), plate: "III", agent: id, href: `/archive/${id}`, make: (n) => `Bond of ${amt} posted for ${n}.` });
          }),
        ),
        client.getContractEvents({ address: contracts.bond, abi: bondAbi, eventName: "Slashed", ...range }).then((ls) =>
          ls.forEach((l) => {
            const id = Number(l.args.id);
            const amt = amount(formatUnits(l.args.amount ?? 0n, 18));
            raw.push({ ...tag(l), plate: "VII", tone: "seal", agent: id, href: "/court", make: (n) => `${n}: bond slashed by ${amt} and paid to the claimant.` });
          }),
        ),
        client.getContractEvents({ address: contracts.bond, abi: bondAbi, eventName: "Inherited", ...range }).then((ls) =>
          ls.forEach((l) => {
            const id = Number(l.args.id);
            const amt = amount(formatUnits(l.args.amount ?? 0n, 18));
            raw.push({ ...tag(l), plate: "VIII", agent: id, href: `/archive/${id}`, make: (n) => `Bond of ${amt} transferred to the heir of ${n}.` });
          }),
        ),
      );
    }
    if (contracts.works) {
      jobs.push(
        client.getContractEvents({ address: contracts.works, abi: worksAbi, eventName: "Opened", ...range }).then((ls) =>
          ls.forEach((l) => {
            const id = Number(l.args.id);
            raw.push({ ...tag(l), plate: "IV", agent: id, href: `/archive/${id}`, make: (n) => `Mandate vault opened for ${n}.` });
          }),
        ),
      );
    }
    if (contracts.ledger) {
      jobs.push(
        client.getContractEvents({ address: contracts.ledger, abi: ledgerAbi, eventName: "Filed", ...range }).then((ls) =>
          ls.forEach((l) => {
            const id = Number(l.args.id);
            const score = l.args.score;
            raw.push({ ...tag(l), plate: "V", agent: id, href: `/archive/${id}`, make: (n) => `${n} scored ${score} out of 1,000.` });
          }),
        ),
      );
    }
    if (contracts.arena) {
      jobs.push(
        client.getContractEvents({ address: contracts.arena, abi: arenaAbi, eventName: "RoundOpened", ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "VI", href: "/arena", make: () => `Arena round ${l.args.round} opened for entries.` })),
        ),
        client.getContractEvents({ address: contracts.arena, abi: arenaAbi, eventName: "Settled", ...range }).then((ls) =>
          ls.forEach((l) =>
            raw.push({
              ...tag(l),
              plate: "VI",
              tone: "amber",
              href: "/arena",
              make: () => `Arena round ${l.args.round} settled with ${l.args.winners} winner${l.args.winners === 1 ? "" : "s"}.`,
            }),
          ),
        ),
      );
    }
    if (contracts.court) {
      jobs.push(
        client.getContractEvents({ address: contracts.court, abi: courtAbi, eventName: "Filed", ...range }).then((ls) =>
          ls.forEach((l) => {
            const id = Number(l.args.agentId);
            raw.push({ ...tag(l), plate: "VII", agent: id, href: "/court", make: (n) => `Claim filed against ${n} (case ${l.args.caseId}).` });
          }),
        ),
        client.getContractEvents({ address: contracts.court, abi: courtAbi, eventName: "Ruled", ...range }).then((ls) =>
          ls.forEach((l) => {
            const st = RULING[Number(l.args.status)] || "ruled";
            raw.push({ ...tag(l), plate: "VII", tone: st === "upheld" ? "seal" : undefined, href: "/court", make: () => `Case ${l.args.caseId} ${st}.` });
          }),
        ),
      );
    }
    await Promise.all(jobs);

    raw.sort((a, b) => (a.block === b.block ? b.index - a.index : a.block > b.block ? -1 : 1));
    const top = raw.slice(0, limit);

    const names = new Map<number, string>();
    await Promise.all(
      [...new Set(top.map((r) => r.agent).filter((x): x is number => x !== undefined))].map(async (id) => {
        const s = await readSpecimen(id);
        names.set(id, s?.meta.name || catalogNo(id));
      }),
    );
    const times = new Map<bigint, number>();
    await Promise.all(
      [...new Set(top.map((r) => r.block))].map(async (b) => {
        times.set(b, Number((await client.getBlock({ blockNumber: b })).timestamp));
      }),
    );

    return top.map((r) => ({
      at: times.get(r.block) ?? 0,
      plate: r.plate,
      tone: r.tone,
      href: r.href,
      text: r.make(r.agent !== undefined ? names.get(r.agent) || catalogNo(r.agent) : ""),
    }));
  } catch {
    return [];
  }
}
