import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WalletProvider } from "@/lib/wallet";
import { NetProvider } from "@/lib/net-client";
import { CHAIN_KEYS, isChainKey } from "@/lib/chain";

/** Every page exists once per network; proxy.ts picks which one a visitor sees. */
export function generateStaticParams() {
  return CHAIN_KEYS.map((chain) => ({ chain }));
}

export default async function ChainLayout({ children, params }: LayoutProps<"/[chain]">) {
  const { chain } = await params;
  if (!isChainKey(chain)) notFound();
  return (
    <NetProvider chain={chain}>
      <WalletProvider>
        <Header />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        <Footer chain={chain} />
      </WalletProvider>
    </NetProvider>
  );
}
