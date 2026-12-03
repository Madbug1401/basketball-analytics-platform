-- v0.11: animação de cada exercício (diagrama com jogadores, bola e movimentos, em JSON).
-- Seguro de correr mais do que uma vez.
alter table public.drills add column if not exists diagram jsonb;
