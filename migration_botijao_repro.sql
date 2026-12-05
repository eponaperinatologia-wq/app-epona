-- ─────────────────────────────────────────────────────────────────
-- App Epona — Botijão de sêmen (Repro Team)
--
-- Botijões e lotes de palhetas da área Veterinária → Botijão.
--   tipo = 'botijao'           dados: { nome, canisters, ordem, vetId, removido }
--   tipo = 'botijao_palheta'   dados: { botijaoId, canister, andar, garanhao,
--                                       cor, proprietario, quantidade, dataEntrada,
--                                       observacao, removido }
--   tipo = 'botijao_movimento' dados: { loteId, tipo (entrada | saida | ajuste |
--                                       transferencia), qtd, motivo, data, local,
--                                       de, para, cancelado }
-- O saldo das palhetas é calculado no app: quantidade cadastrada, mais
-- entradas e correções, menos saídas e o que as inseminações registraram
-- (reproducao_registros.dados.palhetasEstoque). As movimentações só se
-- acrescentam: cancelar uma saída marca a linha, não apaga, e o histórico
-- fica guardado.
--
-- Tabela própria porque reproducao_registros exige égua em todo registro.
-- Só contas da equipe e do Repro Team leem e gravam (proprietários não).
--
-- Rodar uma vez no Supabase → SQL Editor. Idempotente.
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.botijao_repro (
  id TEXT PRIMARY KEY,
  workspace_id TEXT DEFAULT 'repro',
  tipo TEXT NOT NULL,
  dados JSONB NOT NULL DEFAULT '{}',
  autor TEXT DEFAULT '',
  vet_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS botijao_repro_tipo_idx ON public.botijao_repro (tipo);

-- Quem pode mexer no botijão: contas da equipe e do Repro Team.
CREATE OR REPLACE FUNCTION public.botijao_repro_permitido()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.acessos
    WHERE user_id::text = auth.uid()::text
      AND tipo IN ('equipe', 'repro')
  );
$$;
REVOKE ALL ON FUNCTION public.botijao_repro_permitido() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.botijao_repro_permitido() TO authenticated;

ALTER TABLE public.botijao_repro ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS botijao_repro_equipe ON public.botijao_repro;
CREATE POLICY botijao_repro_equipe ON public.botijao_repro
  FOR ALL TO authenticated
  USING (public.botijao_repro_permitido())
  WITH CHECK (public.botijao_repro_permitido());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.botijao_repro TO authenticated;

-- Os três botijões iniciais. Cada um fica com a cor do vet de mesmo nome
-- (Alexandre, Kalvin, Ana); dá para trocar o vet em "Editar" no app.
INSERT INTO public.botijao_repro (id, tipo, dados) VALUES
  ('btj_alexandre', 'botijao', '{"nome": "Alexandre", "canisters": 6, "ordem": 1}'),
  ('btj_kalvin', 'botijao', '{"nome": "Kalvin", "canisters": 6, "ordem": 2}'),
  ('btj_ana', 'botijao', '{"nome": "Ana", "canisters": 6, "ordem": 3}')
ON CONFLICT (id) DO NOTHING;

-- Realtime: palheta cadastrada num aparelho aparece nos outros na hora.
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.botijao_repro;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
