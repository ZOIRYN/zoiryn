-- One bot, two networks: every watch names the chain its agent lives on.
-- Rows that exist before this migration were made on Elysium.
-- Apply together with the deploy that ships the network-aware bot, not before:
-- the old code upserts on (chat_id, agent_id).
alter table public.zoiryn_watches add column if not exists chain text not null default 'elysium';
alter table public.zoiryn_watches alter column chain drop default;
alter table public.zoiryn_watches
  add constraint zoiryn_watches_chain_check check (chain in ('robinhood', 'elysium', 'elysium-testnet', 'local'));
alter table public.zoiryn_watches drop constraint zoiryn_watches_pkey;
alter table public.zoiryn_watches add primary key (chat_id, agent_id, chain);
drop index if exists public.zoiryn_watches_agent_idx;
create index if not exists zoiryn_watches_chain_agent_idx on public.zoiryn_watches (chain, agent_id);
