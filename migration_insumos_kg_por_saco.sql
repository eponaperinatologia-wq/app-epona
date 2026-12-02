-- ─────────────────────────────────────────────────────────────────
-- Migração: peso do saco das rações
--
-- Campo "Peso do saco (kg)" no cadastro de insumos de categoria ração.
-- Usado no Pedido de ração e no Consumo para mostrar quantidades em
-- sacos (a maioria é 30 kg, algumas 25 kg). Vazio = ração não tratada
-- em sacos.
--
-- O app só envia esta coluna ao salvar rações, então os demais insumos
-- continuam salvando mesmo antes desta migração. Rode antes de publicar.
-- Idempotente.
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE insumos ADD COLUMN IF NOT EXISTS kg_por_saco NUMERIC;

NOTIFY pgrst, 'reload schema';
