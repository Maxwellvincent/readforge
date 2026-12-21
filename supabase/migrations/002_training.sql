-- Comprehension Training: real skill tracking, separate from medical knowledge.

-- One row per training session (diagnostic, lecture, vignette, recall)
create table if not exists public.training_sessions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles on delete cascade not null,
  mode text not null,            -- 'diagnostic' | 'lecture' | 'vignette' | 'recall'
  domain text not null default 'nonmedical', -- 'medical' | 'nonmedical'
  title text,
  data jsonb,                    -- passages, questions, answers, feedback
  started_at timestamptz default now(),
  completed_at timestamptz
);

-- One row per scored skill attempt. Everything on the Power Level dashboard
-- is computed from this table, so every number is a real measurement.
create table if not exists public.skill_attempts (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles on delete cascade not null,
  session_id uuid references public.training_sessions on delete cascade,
  mode text not null,
  skill text not null,           -- see src/lib/training/skills.ts
  domain text not null default 'nonmedical',
  score integer not null check (score between 0 and 100),
  hints_used integer not null default 0,  -- 0 = fully independent
  confidence integer check (confidence between 1 and 5),
  rereads integer,
  seconds integer,
  words integer,
  error_tags text[] default '{}', -- 'K' knowledge, 'C' concept, 'M' mechanism, 'R' reading
  created_at timestamptz default now()
);

create index if not exists skill_attempts_user_skill_idx
  on public.skill_attempts (user_id, skill, created_at);

-- Items to explain again from memory ~24h later (delayed retrieval).
create table if not exists public.recall_items (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles on delete cascade not null,
  session_id uuid references public.training_sessions on delete cascade,
  domain text not null default 'nonmedical',
  title text not null,
  prompt text not null,
  source_text text not null,
  idea_units jsonb not null,     -- [{ id, text, kind }]
  due_at timestamptz not null,
  completed_at timestamptz,
  score integer,
  created_at timestamptz default now()
);

create index if not exists recall_items_due_idx
  on public.recall_items (user_id, completed_at, due_at);

alter table public.training_sessions enable row level security;
alter table public.skill_attempts enable row level security;
alter table public.recall_items enable row level security;

create policy "Users own training sessions" on public.training_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users own skill attempts" on public.skill_attempts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users own recall items" on public.recall_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
