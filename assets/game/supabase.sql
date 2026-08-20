create extension if not exists pgcrypto;

create table if not exists public.game_players (
  username_key text primary key,
  username text not null,
  token_hash text not null,
  best_score integer not null default 0 check (best_score >= 0),
  updated_at timestamptz not null default now(),
  constraint game_players_username_length check (char_length(username_key) between 2 and 16)
);

alter table public.game_players enable row level security;
revoke all on table public.game_players from anon, authenticated;

create or replace function public.claim_game_username(p_username text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  normalized_username text := lower(trim(p_username));
  inserted_count integer;
begin
  if char_length(normalized_username) < 2
    or char_length(normalized_username) > 16
    or normalized_username ~ '[[:space:]]' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  insert into public.game_players (username_key, username, token_hash)
  values (normalized_username, trim(p_username), encode(digest(p_token, 'sha256'), 'hex'))
  on conflict (username_key) do nothing;

  get diagnostics inserted_count = row_count;
  if inserted_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'taken');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.submit_game_score(
  p_username_key text,
  p_token text,
  p_score integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  updated_count integer;
begin
  update public.game_players
  set best_score = greatest(best_score, greatest(p_score, 0)), updated_at = now()
  where username_key = lower(trim(p_username_key))
    and token_hash = encode(digest(p_token, 'sha256'), 'hex');

  get diagnostics updated_count = row_count;
  return jsonb_build_object('ok', updated_count = 1);
end;
$$;

create or replace function public.get_game_leaderboard()
returns table (
  username text,
  username_key text,
  score integer,
  updated_at timestamptz
)
language sql
security definer
set search_path = public, extensions
as $$
  select username, username_key, best_score, updated_at
  from public.game_players
  order by best_score desc, updated_at asc
  limit 100;
$$;

grant execute on function public.claim_game_username(text, text) to anon, authenticated;
grant execute on function public.submit_game_score(text, text, integer) to anon, authenticated;
grant execute on function public.get_game_leaderboard() to anon, authenticated;
