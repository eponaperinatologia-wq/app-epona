-- ─────────────────────────────────────────────────────────────────
-- App Epona — Migração: vet residente (Epona Repro Team)
--
-- Residente contratada (salário fixo, ex.: Laura). Na divisão das
-- faturas só o km das visitas dela é dela; procedimentos, resultados,
-- avulsos, materiais e assessoria ficam 100% com a Epona.
-- Marcada em Cadastros → Vets externos → Editar dados.
--
-- Idempotente (IF NOT EXISTS). Pode rodar via supabase CLI ou SQL Editor.
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE vets_externos
  ADD COLUMN IF NOT EXISTS residente BOOLEAN DEFAULT FALSE;
