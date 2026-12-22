// custoOperacional.js — custos fixos médios e o rateio do custo operacional.
//
// O rateio do custo operacional (cobrado só dos cavalos marcados "pagar o
// custo") dividia pelos cavalos do haras a soma das saídas lançadas no mês
// em Custos Fixos. Sem lançar as saídas todo mês, o rateio saía zerado ou
// incompleto. Agora Custos Fixos é uma lista de custos MÉDIOS por mês,
// cadastrada uma vez e editada quando precisar (sem controle de pagamento),
// e a base do rateio é:
//
//   salários do cadastro de funcionários
//   + provisão de encargos (FGTS, férias + 1/3, 13º, INSS…), pelo % de
//     encargos do cadastro de cada funcionário (vem marcada; dá para tirar)
//   + itens da lista que entram no rateio (energia, internet, diesel…)
//
// Versionado por mês: cada mudança vale a partir do mês em que é feita;
// meses anteriores ficam com o valor que tinham, e meses antes da 1ª
// versão continuam com a regra antiga (saídas lançadas).
//
// Guardado em dois lugares, de propósito:
//  - DETALHE (salários, encargos e lista de custos): linha especial da tabela
//    custos_fixos, a mesma que já guarda as parcelas de salário — quem não
//    vê salários não passa a ver.
//  - TOTAIS ({ desde, total } por versão): linha 'custo_operacional' da
//    tabela configuracoes, lida por todos os perfis e com realtime. É a
//    cópia que os outros perfis usam (ex.: estimativa do app do
//    proprietário), sem expor a folha separada. O admin fatura pelo
//    detalhe, que é gravado primeiro.
//
// Módulo puro (sem React), testável isoladamente.

export const ID_CONFIG_CUSTO_OPERACIONAL = 'custo_operacional'; // configuracoes (totais)
export const ID_DETALHE_CUSTO_OPERACIONAL = 'cfg_custo_operacional'; // custos_fixos (detalhe)
export const CATEGORIA_DETALHE_CUSTO_OPERACIONAL = 'config_custo_operacional';
const MES_DETALHE = 'config';

// Categorias de Custos Fixos que entram no rateio pela regra antiga.
export const CATEGORIAS_RATEAVEIS = ['salario', 'contabilidade', 'energia', 'internet', 'extras'];

// Categorias da lista de custos médios. Nutrição, suplementação e farmácia
// ficam fora do rateio: já são cobradas no consumo/procedimentos de cada
// cavalo (entram só para o haras ver quanto gasta).
export const CATEGORIAS_ITEM = [
  { id: 'energia', nome: 'Energia', rateavel: true },
  { id: 'internet', nome: 'Internet', rateavel: true },
  { id: 'contabilidade', nome: 'Contabilidade', rateavel: true },
  { id: 'diesel', nome: 'Diesel e combustível', rateavel: true },
  { id: 'manutencao', nome: 'Manutenção', rateavel: true },
  { id: 'equipe', nome: 'Outros custos da equipe', rateavel: true, hint: 'Benefícios, vale-transporte, alimentação, uniformes, exames…' },
  { id: 'extras', nome: 'Outros custos', rateavel: true },
  { id: 'nutricao', nome: 'Nutrição', rateavel: false, hint: 'Ração, feno, sal… Não entra no rateio: já é cobrado no consumo de cada cavalo.' },
  { id: 'suplementacao', nome: 'Suplementação', rateavel: false, hint: 'Não entra no rateio: já é cobrada no consumo de cada cavalo.' },
  { id: 'farmacia', nome: 'Farmácia', rateavel: false, hint: 'Não entra no rateio: já é cobrada nos procedimentos.' },
];
export const categoriaItem = (id) => CATEGORIAS_ITEM.find(c => c.id === id) || { id, nome: id || 'Outros', rateavel: true };

const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (v) => Math.round(num(v) * 100) / 100;
const ehMes = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

export const chaveMes = (ano, mes) => `${ano}-${String(mes).padStart(2, '0')}`;
export const somarMeses = (mesKey, delta) => {
  const [a, m] = mesKey.split('-').map(Number);
  const d = new Date(a, m - 1 + delta, 1);
  return chaveMes(d.getFullYear(), d.getMonth() + 1);
};
export const rotuloMes = (mesKey) => {
  if (!ehMes(mesKey)) return '';
  const [a, m] = mesKey.split('-').map(Number);
  return `${MESES_ABREV[m - 1]}/${a}`;
};

// Valor em reais digitado no formato brasileiro: "1.500", "1.500,00",
// "1500,5", "1500," e "1500.50" viram números; texto vazio vira 0; o
// resto, NaN.
export function parseValorBR(entrada) {
  let t = String(entrada ?? '').replace(/R\$|\s/g, '');
  if (!t) return 0;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  // Aceita separador no fim ("1500," enquanto digita os centavos).
  if (!/^\d+(\.\d*)?$/.test(t)) return NaN;
  return Number(t);
}

// ── Detalhe (só admin) ───────────────────────────────────────
// { versoes: [{ desde, salarios, encargos, incluirEncargos, itens: [{ id, categoria, descricao, valor }], atualizadoEm }] }
// em ordem crescente de "desde", uma versão por mês.
const normalizarItens = (itens) => (Array.isArray(itens) ? itens : [])
  .filter(i => i && typeof i.id === 'string' && i.id)
  .map(i => ({ id: i.id, categoria: String(i.categoria || 'extras'), descricao: String(i.descricao || ''), valor: r2(i.valor) }));

export function normalizarConfig(raw) {
  const lista = Array.isArray(raw?.versoes) ? raw.versoes : [];
  const porMes = new Map();
  for (const v of lista) {
    if (!v || !ehMes(v.desde)) continue;
    porMes.set(v.desde, {
      desde: v.desde,
      salarios: r2(v.salarios),
      encargos: r2(v.encargos),
      incluirEncargos: !!v.incluirEncargos,
      itens: normalizarItens(v.itens),
      atualizadoEm: typeof v.atualizadoEm === 'string' ? v.atualizadoEm : '',
    });
  }
  return { versoes: [...porMes.values()].sort((a, b) => a.desde.localeCompare(b.desde)) };
}

export const encargosDaVersao = (v) => (v?.incluirEncargos ? num(v.encargos) : 0);
export const itensRateaveis = (v) => (v?.itens || []).filter(i => categoriaItem(i.categoria).rateavel);
export const somaItens = (itens) => r2((itens || []).reduce((s, i) => s + num(i.valor), 0));
// Total de uma versão de detalhe ou de totais (base do rateio).
export const totalVersao = (v) => {
  if (!v) return 0;
  if (v.salarios === undefined && v.itens === undefined) return r2(v.total);
  return r2(num(v.salarios) + encargosDaVersao(v) + somaItens(itensRateaveis(v)));
};

// ── Totais (todos os perfis) ─────────────────────────────────
// { versoes: [{ desde, total }] }
export function normalizarTotais(raw) {
  const lista = Array.isArray(raw?.versoes) ? raw.versoes : [];
  const porMes = new Map();
  for (const v of lista) {
    if (!v || !ehMes(v.desde)) continue;
    porMes.set(v.desde, { desde: v.desde, total: totalVersao(v) });
  }
  return { versoes: [...porMes.values()].sort((a, b) => a.desde.localeCompare(b.desde)) };
}
export const totaisDoDetalhe = (detalhe) => normalizarTotais({
  versoes: normalizarConfig(detalhe).versoes.map(v => ({ desde: v.desde, total: totalVersao(v) })),
});
export function totaisIguais(a, b) {
  const x = normalizarTotais(a).versoes;
  const y = normalizarTotais(b).versoes;
  return x.length === y.length && x.every((v, i) => v.desde === y[i].desde && Math.abs(v.total - y[i].total) < 0.005);
}

export const temValorFixo = (config) => normalizarTotais(config).versoes.length > 0;

// Versão que vale no mês: a de "desde" mais recente que não passa do mês.
// Serve para detalhe e para totais.
export function versaoVigente(config, mesKey) {
  const versoes = Array.isArray(config?.versoes) ? config.versoes : [];
  let atual = null;
  for (const v of versoes) {
    if (v && ehMes(v.desde) && v.desde <= mesKey && (!atual || v.desde > atual.desde)) atual = v;
  }
  return atual;
}

// Base mensal do rateio. Com valor fixo vigente no mês (totais), usa o
// valor fixo e ignora as saídas lançadas; sem ele, regra antiga (saídas
// rateáveis do mês + provisão de encargos sobre os salários lançados).
export function baseRateioMes(custosFixos, mesKey, totais) {
  const v = versaoVigente(normalizarTotais(totais), mesKey);
  if (v) return { fixo: true, versao: v, total: v.total };
  const doMes = (custosFixos || []).filter(c => c.mes === mesKey);
  const actuals = doMes.reduce((s, c) => (CATEGORIAS_RATEAVEIS.includes(c.categoria) ? s + num(c.valor) : s), 0);
  const provisao = doMes
    .filter(c => c.categoria === 'salario')
    .reduce((s, c) => s + num(c.valor) * num(c.encargosPct) / 100, 0);
  return { fixo: false, versao: null, actuals, provisao, total: actuals + provisao };
}

// Soma dos salários do cadastro de funcionários (só quem tem salário) e a
// provisão de encargos de cada um (mesmo % usado em "Gerar parcelas").
// semEncargos: quem tem salário mas está com 0% de encargos no cadastro
// (entra sem encargos — a tela avisa para conferir).
export function salariosDoCadastro(funcionarios) {
  let salarios = 0;
  let encargos = 0;
  let n = 0;
  const semEncargos = [];
  for (const f of funcionarios || []) {
    const sal = num(f?.salarioBase);
    if (sal <= 0) continue;
    salarios += sal;
    encargos += sal * num(f.encargosPct) / 100;
    n += 1;
    if (num(f.encargosPct) <= 0) semEncargos.push({ id: f.id, nome: f.nome || '' });
  }
  return { salarios: r2(salarios), encargos: r2(encargos), n, semEncargos };
}

// O cadastro mudou em relação à versão? Encargos só contam se a versão
// soma encargos. null = igual.
export function divergenciaSalarios(versao, cadastro) {
  if (!versao || !cadastro) return null;
  const salarios = Math.abs(num(versao.salarios) - num(cadastro.salarios)) >= 0.005;
  const encargos = !!versao.incluirEncargos && Math.abs(num(versao.encargos) - num(cadastro.encargos)) >= 0.005;
  return salarios || encargos ? { salarios, encargos } : null;
}

// Grava a versão que vale a partir de X e substitui as que estavam
// salvas para depois de X (senão continuariam valendo nesses meses).
export function salvarVersao(config, versao, agoraIso = new Date().toISOString()) {
  if (!versao || !ehMes(versao.desde)) throw new Error('Mês de início inválido');
  const nova = {
    desde: versao.desde,
    salarios: r2(versao.salarios),
    encargos: r2(versao.encargos),
    incluirEncargos: !!versao.incluirEncargos,
    itens: normalizarItens(versao.itens),
    atualizadoEm: agoraIso,
  };
  const anteriores = normalizarConfig(config).versoes.filter(v => v.desde < nova.desde);
  return normalizarConfig({ versoes: [...anteriores, nova] });
}

export const ultimaVersao = (config) => {
  const vs = normalizarConfig(config).versoes;
  return vs[vs.length - 1] || null;
};

// Uma mudança na tela (incluir/editar/excluir item, marcar encargos,
// atualizar salários): parte da última versão salva, aplica a mudança e
// grava como versão do mês atual, com os salários e encargos do cadastro.
// Sem versão ainda, começa com encargos marcados e lista vazia.
export function aplicarMudanca(config, mudar, { mesAtual, cadastro }, agoraIso) {
  const base = ultimaVersao(config) || { incluirEncargos: true, itens: [] };
  const mudada = mudar({ incluirEncargos: base.incluirEncargos, itens: base.itens.map(i => ({ ...i })) });
  return salvarVersao(config, {
    desde: mesAtual,
    salarios: cadastro.salarios,
    encargos: cadastro.encargos,
    incluirEncargos: mudada.incluirEncargos,
    itens: mudada.itens,
  }, agoraIso);
}
export const versoesSubstituidas = (config, desde) => normalizarConfig(config).versoes.filter(v => v.desde >= desde);

export function removerVersao(config, desde) {
  return normalizarConfig({ versoes: normalizarConfig(config).versoes.filter(v => v.desde !== desde) });
}

// ── Linhas do banco ──────────────────────────────────────────
// Totais: tabela configuracoes (reaproveita a coluna jsonb "empresa").
export const linhaTotaisCustoOperacional = (detalhe) => ({
  id: ID_CONFIG_CUSTO_OPERACIONAL,
  empresa: totaisDoDetalhe(detalhe),
});
export const totaisDaLinha = (row) => normalizarTotais(row?.empresa);

// Detalhe: linha especial de custos_fixos, valor 0 e mês 'config' — não
// soma em nenhum mês, nem na RPC que entrega o rateio ao proprietário.
export const ehLinhaDetalheCustoOperacional = (c) => c?.id === ID_DETALHE_CUSTO_OPERACIONAL;
export const linhaDetalheCustoOperacional = (detalhe) => ({
  id: ID_DETALHE_CUSTO_OPERACIONAL,
  categoria: CATEGORIA_DETALHE_CUSTO_OPERACIONAL,
  descricao: 'Custos fixos médios e rateio (configuração, não é uma saída)',
  valor: 0,
  mes: MES_DETALHE,
  pago: false,
  encargos_pct: 0,
  observacoes: JSON.stringify(normalizarConfig(detalhe)),
});
// Aceita a linha do banco ou o objeto já convertido (ambos têm observacoes).
export function detalheDaLinha(row) {
  if (!row?.observacoes) return normalizarConfig(null);
  try {
    return normalizarConfig(JSON.parse(row.observacoes));
  } catch {
    return normalizarConfig(null);
  }
}

// ── Gravação ─────────────────────────────────────────────────
// Lê o detalhe que está no BANCO (não o deste aparelho), aplica a
// mudança e grava o detalhe e, depois, os totais derivados. Assim um
// aparelho desatualizado não apaga versões salvas em outro. Sem fila
// offline: sem conexão, nada é gravado.
// io: { lerDetalhe(), gravarDetalhe(linha), gravarTotais(linha) } — cada
// um devolve { data?, error? } (o formato do supabase-js).
// Resultado: { ok, etapa?: 'ler'|'op'|'detalhe'|'totais', erro?, detalhe?, totais? }
export async function gravarValorFixo(io, op) {
  const tentar = (fn) => Promise.resolve().then(fn).then(r => r || {}, e => ({ error: e }));
  const lido = await tentar(() => io.lerDetalhe());
  if (lido.error) return { ok: false, etapa: 'ler' };
  let novo;
  try {
    novo = normalizarConfig(op(detalheDaLinha(lido.data)));
  } catch (e) {
    return { ok: false, etapa: 'op', erro: e?.message || String(e) };
  }
  const gravou = await tentar(() => io.gravarDetalhe(linhaDetalheCustoOperacional(novo)));
  if (gravou.error) return { ok: false, etapa: 'detalhe' };
  const linhaTotais = linhaTotaisCustoOperacional(novo);
  const totais = await tentar(() => io.gravarTotais(linhaTotais));
  if (totais.error) return { ok: false, etapa: 'totais', detalhe: novo };
  return { ok: true, detalhe: novo, totais: linhaTotais.empresa };
}
