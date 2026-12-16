-- Placar global da prova de combos (Harry Potter Battlegrounds).
-- Rodar uma vez no SQL Editor do projeto Supabase. Pode ser executado de novo sem erro.
-- O jogo usa só a chave publishable/anon. A chave service_role nunca vai para o cliente.

create table if not exists public.placar (
  id         bigint generated always as identity primary key,
  iniciais   text        not null,
  pontos     integer     not null,
  tempo      numeric(7,2) not null,          -- segundos da prova inteira
  acertos    smallint    not null,
  completos  smallint    not null,
  versao     text        not null default '1', -- versão da fórmula de pontos
  criado_em  timestamptz not null default now(),

  constraint placar_iniciais   check (iniciais ~ '^[A-Z]{3}$'),
  constraint placar_pontos     check (pontos between 0 and 100000),
  constraint placar_tempo      check (tempo between 5 and 3600),
  constraint placar_acertos    check (acertos between 0 and 100),
  constraint placar_completos  check (completos between 0 and acertos),
  constraint placar_versao     check (versao ~ '^[0-9]{1,3}$')
);

-- O servidor decide a data: o cliente não tem permissão de enviar criado_em (nem id),
-- e o gatilho grava now() mesmo assim.
create or replace function public.placar_data_servidor()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.criado_em := now();
  return new;
end $$;

drop trigger if exists placar_data_servidor on public.placar;
create trigger placar_data_servidor
  before insert on public.placar
  for each row execute function public.placar_data_servidor();

-- A função só roda como gatilho: ninguém a chama pela API.
revoke execute on function public.placar_data_servidor() from public, anon, authenticated;

-- Índice na ordem do desempate: pontos, tempo, acertos, completos.
create index if not exists placar_ranking
  on public.placar (pontos desc, tempo asc, acertos desc, completos desc);

-- RLS: o papel anônimo só lê e insere. Não pode alterar nem apagar.
alter table public.placar enable row level security;

revoke all on public.placar from anon, authenticated;
grant select on public.placar to anon, authenticated;
grant insert (iniciais, pontos, tempo, acertos, completos, versao)
  on public.placar to anon, authenticated;

drop policy if exists placar_leitura on public.placar;
create policy placar_leitura on public.placar
  for select to anon, authenticated using (true);

drop policy if exists placar_insercao on public.placar;
create policy placar_insercao on public.placar
  for insert to anon, authenticated with check (true);

-- Não existem políticas de update nem de delete. Com RLS ativo, essas operações ficam negadas.

-- Ajuste do projeto (aviso do Security Advisor): a função rls_auto_enable, criada pelo Supabase
-- para o gatilho de evento ensure_rls, vinha executável por anon/authenticated via /rpc.
-- O gatilho de evento continua funcionando sem esse privilégio.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- Consulta usada pelo jogo (equivalente REST):
--   GET /rest/v1/placar?select=iniciais,pontos,tempo,acertos,completos,criado_em
--       &order=pontos.desc,tempo.asc,acertos.desc,completos.desc&limit=10
