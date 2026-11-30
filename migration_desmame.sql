-- Desmame de potros: a partir desta data o potro deixa de ser "ao pé"
-- (cobrado só pelo consumo de ração/feno) e passa a pagar mensalidade
-- proporcional, com ração e feno inclusos.
ALTER TABLE cavalos
  ADD COLUMN IF NOT EXISTS data_desmame DATE;
