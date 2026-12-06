-- Telegram alerts for keepers: which chat watches which agent, and what it has been told.
create table if not exists public.zoiryn_watches (
  chat_id bigint not null,
  agent_id integer not null check (agent_id > 0),
  last_case integer not null default 0,        -- highest court case already announced
  warned_for_seen bigint not null default 0,   -- lastSeen of the silence we already warned about
  closed_notified boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (chat_id, agent_id)
);

create index if not exists zoiryn_watches_agent_idx on public.zoiryn_watches (agent_id);

-- only the server (service role) reads or writes this table
alter table public.zoiryn_watches enable row level security;
