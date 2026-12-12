"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createWalletClient, custom, maxUint256, type Address, type EIP1193Provider, type Hash, type WalletClient } from "viem";
import { erc20Abi, type Net } from "./chain";
import { useNet } from "./net-client";
import { chainChanged } from "@/app/actions";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

type Via = "browser" | "walletconnect";

type Ctx = {
  account?: Address;
  via?: Via;
  getWallet: () => WalletClient | undefined;
  /** Connect with the given route, or the best one available. */
  connect: (via?: Via) => Promise<void>;
  disconnect: () => Promise<void>;
  canBrowser: boolean;
  canWalletConnect: boolean;
  error?: string;
};

const WalletCtx = createContext<Ctx>({
  connect: async () => {},
  disconnect: async () => {},
  getWallet: () => undefined,
  canBrowser: false,
  canWalletConnect: false,
});

// a shared clock, ticking every 15 s, so components never call Date.now() while rendering
let nowValue = Math.floor(Date.now() / 1000);
const subscribeNow = (cb: () => void) => {
  const t = setInterval(() => {
    nowValue = Math.floor(Date.now() / 1000);
    cb();
  }, 15_000);
  return () => clearInterval(t);
};
export const useNow = () => useSyncExternalStore(subscribeNow, () => nowValue, () => nowValue);

const WC_PROJECT = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || "";

type WcProvider = EIP1193Provider & {
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  accounts: string[];
  session?: unknown;
  on: (e: string, f: (...a: unknown[]) => void) => void;
};

/** WalletConnect for phone wallets, loaded only when someone asks for it. */
async function walletConnectProvider({ chain, network }: Net): Promise<WcProvider> {
  const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
  const rpc = chain.rpcUrls.default.http[0];
  return (await EthereumProvider.init({
    projectId: WC_PROJECT,
    chains: [chain.id],
    showQrModal: true,
    rpcMap: { [chain.id]: rpc },
    metadata: {
      name: "ZOIRYN",
      description: `An archive of living agents on ${network.name}`,
      url: typeof window !== "undefined" ? window.location.origin : "https://zoiryn.com",
      icons: [typeof window !== "undefined" ? `${window.location.origin}/icon.svg` : ""],
    },
  })) as unknown as WcProvider;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<Address>();
  const [via, setVia] = useState<Via>();
  const [error, setError] = useState<string>();
  const [canBrowser, setCanBrowser] = useState(false);
  const walletRef = useRef<WalletClient | undefined>(undefined);
  const wcRef = useRef<WcProvider | undefined>(undefined);
  const n = useNet();
  const { chain } = n;

  // wallets may inject late, so look again whenever we need one
  const getWallet = useCallback(() => {
    if (!walletRef.current && typeof window !== "undefined" && window.ethereum) {
      walletRef.current = createWalletClient({ chain, transport: custom(window.ethereum) });
    }
    return walletRef.current;
  }, [chain]);

  useEffect(() => {
    const id = requestAnimationFrame(() => setCanBrowser(Boolean(window.ethereum)));
    const w = getWallet();
    if (!w) return () => cancelAnimationFrame(id);
    w.getAddresses()
      .then((a) => {
        if (a[0]) {
          setAccount(a[0]);
          setVia("browser");
        }
      })
      .catch(() => {});
    const eth = window.ethereum as EIP1193Provider & { on?: (e: string, f: (a: Address[]) => void) => void; removeListener?: (e: string, f: (a: Address[]) => void) => void };
    const onChange = (a: Address[]) => setAccount(a[0]);
    eth.on?.("accountsChanged", onChange);
    return () => {
      cancelAnimationFrame(id);
      eth.removeListener?.("accountsChanged", onChange);
    };
  }, [getWallet]);

  const connect = useCallback(
    async (route?: Via) => {
      setError(undefined);
      const pick: Via | undefined = route ?? (typeof window !== "undefined" && window.ethereum ? "browser" : WC_PROJECT ? "walletconnect" : undefined);
      try {
        if (pick === "browser") {
          const wallet = getWallet();
          if (!wallet) throw new Error("No browser wallet found in this browser.");
          const [a] = await wallet.requestAddresses();
          setAccount(a);
          setVia("browser");
          return;
        }
        if (pick === "walletconnect") {
          if (!WC_PROJECT) throw new Error("WalletConnect is not configured yet.");
          const p = wcRef.current ?? (wcRef.current = await walletConnectProvider(n));
          if (!p.session) await p.connect();
          p.on("accountsChanged", (a) => setAccount((a as Address[])[0]));
          p.on("disconnect", () => {
            setAccount(undefined);
            setVia(undefined);
            walletRef.current = undefined;
          });
          walletRef.current = createWalletClient({ chain, transport: custom(p) });
          setAccount(p.accounts[0] as Address);
          setVia("walletconnect");
          return;
        }
        throw new Error("No wallet found. Open this page in a wallet browser, or use WalletConnect.");
      } catch (e) {
        const msg = e instanceof Error ? e.message.split("\n")[0] : "Could not connect.";
        // closing the wallet dialog or declining in the wallet is a choice, not an error
        if (/reset|rejected|denied|closed|cancel/i.test(msg)) return;
        setError(msg);
      }
    },
    [getWallet, chain, n],
  );

  const disconnect = useCallback(async () => {
    if (via === "walletconnect") await wcRef.current?.disconnect().catch(() => {});
    walletRef.current = undefined;
    setAccount(undefined);
    setVia(undefined);
  }, [via]);

  return (
    <WalletCtx.Provider value={{ account, via, getWallet, connect, disconnect, canBrowser, canWalletConnect: Boolean(WC_PROJECT), error }}>
      {children}
    </WalletCtx.Provider>
  );
}

export const useWallet = () => useContext(WalletCtx);

async function onNetwork(wallet: WalletClient, { chain }: Net) {
  try {
    await wallet.switchChain({ id: chain.id });
  } catch {
    await wallet.addChain({ chain });
  }
}

export type TxState = { busy: boolean; note?: string; error?: string; hash?: Hash };

/** Runs one or more wallet steps, waits for each receipt, and reports progress. */
export function useTx(onDone?: () => void) {
  const { account, getWallet, connect } = useWallet();
  const [state, setState] = useState<TxState>({ busy: false });
  const n = useNet();

  const run = useCallback(
    async (steps: { note: string; send: (w: WalletClient, a: Address) => Promise<Hash> }[]) => {
      const wallet = getWallet();
      if (!wallet || !account) {
        await connect();
        return;
      }
      try {
        await onNetwork(wallet, n);
        let hash: Hash | undefined;
        for (const s of steps) {
          setState({ busy: true, note: s.note });
          hash = await s.send(wallet, account);
          setState({ busy: true, note: `Waiting for ${n.network.name}…`, hash });
          const r = await n.client.waitForTransactionReceipt({ hash });
          if (r.status !== "success") throw new Error("The transaction reverted.");
        }
        // refresh the server's cached reads before the page re-renders
        if (hash) await chainChanged(n.key, hash).catch(() => {});
        setState({ busy: false, note: "Done.", hash });
        onDone?.();
      } catch (e) {
        const msg = (e as { shortMessage?: string }).shortMessage || (e instanceof Error ? e.message.split("\n")[0] : "Something went wrong.");
        setState({ busy: false, error: msg });
      }
    },
    [getWallet, account, connect, onDone, n],
  );

  return { state, run, account };
}

/** Approve the token for a spender if the allowance is short. Returns a step or nothing. */
export async function approveStep({ chain, client, contracts }: Net, owner: Address, spender: Address, amount: bigint) {
  if (!contracts.token) throw new Error("The collateral token is not live yet.");
  const allowance = await client.readContract({ address: contracts.token, abi: erc20Abi, functionName: "allowance", args: [owner, spender] });
  if (allowance >= amount) return [];
  return [
    {
      note: "Approve the token in your wallet…",
      send: (w: WalletClient, a: Address) =>
        w.writeContract({ account: a, chain, address: contracts.token!, abi: erc20Abi, functionName: "approve", args: [spender, maxUint256] }),
    },
  ];
}

export function TxNote({ state }: { state: TxState }) {
  const { explorer } = useNet();
  if (state.error) return <p className="mt-3 font-mono text-[12px] text-seal">{state.error}</p>;
  if (!state.note) return null;
  if (!state.busy && state.hash) {
    return (
      <p className="mt-3 flex flex-wrap items-center gap-3">
        <span className="stamp pin-on text-[11px]">On the record</span>
        <a className="link-ink font-mono text-[12px] text-ink-soft" href={explorer("tx", state.hash)} target="_blank" rel="noreferrer">
          see the transaction
        </a>
      </p>
    );
  }
  return (
    <p className="mt-3 flex items-center gap-2 font-mono text-[12px] text-ink-soft">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber" />
      {state.note}
    </p>
  );
}

export function ConnectBar() {
  const { account, via, connect, disconnect, canBrowser, canWalletConnect, error } = useWallet();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {account ? (
        <>
          <span className="font-mono text-[13px] text-ink-soft">
            Signed in as {account.slice(0, 6)}…{account.slice(-4)}
            {via === "walletconnect" ? " via WalletConnect" : ""}
          </span>
          <button onClick={disconnect} className="link-ink text-[13px] text-ink-faint">
            Sign out
          </button>
        </>
      ) : (
        <>
          {(canBrowser || !canWalletConnect) && (
            <button onClick={() => connect("browser")} className="btn-line btn-sm">
              Browser wallet
            </button>
          )}
          {canWalletConnect && (
            <button onClick={() => connect("walletconnect")} className="btn-line btn-sm">
              WalletConnect
            </button>
          )}
        </>
      )}
      {error && <span className="font-mono text-[12px] text-seal">{error}</span>}
    </div>
  );
}
