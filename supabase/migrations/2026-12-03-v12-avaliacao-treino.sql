-- v0.12: o jogador avalia o treino (nota 1–5) e diz o que quer que melhore.
-- Fica na mesma linha do esforço (wellness): o jogador só vê a sua, a equipa técnica vê todas.
alter table public.wellness add column if not exists rating smallint check (rating between 1 and 5);
alter table public.wellness add column if not exists comment text;
