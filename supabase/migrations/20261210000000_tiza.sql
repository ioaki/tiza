-- Documentos (pruebas, ejercicios, guías) de cada docente
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'Sin título',
  subject text,
  grade text,
  content text not null default '',
  version int not null default 1,
  forked_from uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Mensajes del chat
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  text text not null,
  document_id uuid references public.documents(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Sala de profes: lo que se publica para la comunidad
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  author_name text not null,
  school text,
  city text,
  title text not null,
  subject text,
  grade text,
  content text not null,
  uses int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.documents enable row level security;
alter table public.messages enable row level security;
alter table public.posts enable row level security;

create policy "docs propios" on public.documents for all
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy "mensajes propios" on public.messages for all
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy "sala visible para todos" on public.posts for select using (true);
create policy "publicar como uno mismo" on public.posts for insert
  with check (owner = auth.uid());
create policy "borrar lo propio" on public.posts for delete using (owner = auth.uid());

-- "Usar esta": suma un uso sin dar permiso de edición sobre el post ajeno
create function public.use_post(post_id uuid) returns void
language sql security definer set search_path = public as $$
  update public.posts set uses = uses + 1 where id = post_id;
$$;
grant execute on function public.use_post(uuid) to authenticated;

alter publication supabase_realtime add table public.posts;
