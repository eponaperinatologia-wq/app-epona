// embrioesCe.js — Qual embrião de uma coleta (CE) cada inovulação vinculada
// representa.
//
// Uma coleta pode ter vários embriões, cada um com o seu destino (égua nossa,
// receptora de terceiros ou central). Quando um deles é inovulado numa
// receptora nossa, nasce um registro de inovulação ligado à coleta
// (dados.ceOrigemId). Só ESSE embrião passa a ser acompanhado pela
// inovulação; os outros (ex.: o que foi para a central) continuam sendo
// acompanhados pela própria coleta. Antes, qualquer inovulação ligada tirava
// a coleta inteira da lista de embriões — e o embrião da central sumia.

// Destinos por embrião, incluindo os formatos antigos (receptoras/receptora).
export function destinosDaCe(dados = {}) {
  if (Array.isArray(dados.destinos)) return dados.destinos;
  if (Array.isArray(dados.receptoras)) return dados.receptoras.map(nm => ({ tipo: 'egua', eguaNome: nm || '' }));
  if (dados.receptora) return [{ tipo: 'egua', eguaNome: dados.receptora }];
  return [];
}

const posicaoGravada = (inov) => {
  const v = inov?.dados?.destIdx;
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
};

// Destino ainda sem alvo definido: sem destino, égua sem nome nem cadastro,
// ou central sem central escolhida (o padrão do formulário).
const destinoIndefinido = (dest) => !dest
  || (dest.tipo === 'central' && !dest.centralId)
  || (dest.tipo !== 'central' && !dest.receptoraCadastradaId && !(dest.eguaNome || '').trim());

// { porPosicao: Map(posição do embrião → inovulação), semPosicao: [...] }
// semPosicao = inovulações ligadas à coleta que não correspondem a nenhum
// embrião livre (lançadas em dobro, ou mais inovulações que embriões).
//
// Encaixe, nesta ordem:
//  1. destIdx gravado na inovulação criada pela própria coleta;
//  2. embrião cujo destino é essa mesma receptora cadastrada;
//  3. receptora que já ocupa outro embrião desta coleta → semPosicao (dobro);
//  4. embrião com destino ainda indefinido;
//  5. embrião destinado a receptora de terceiros (nome digitado);
//  6. embrião destinado a outra receptora nossa sem inovulação;
//  7. coleta de 1 embrião: a inovulação ligada só pode ser ele.
// Embrião mandado para uma central escolhida nunca é tomado por uma
// inovulação (a não ser pelo destIdx ou pela regra 7).
export function inovulacoesPorEmbriaoDaCe(ce, registros = []) {
  const porPosicao = new Map();
  const semPosicao = [];
  if (!ce) return { porPosicao, semPosicao };
  const d = ce.dados || {};
  const qtd = Math.max(1, Number(d.qtdEmbrioes) || 1);
  const destinos = destinosDaCe(d);
  const inovs = (registros || [])
    .filter(r => r && r.tipo === 'inovulacao_embriao' && r.dados?.ceOrigemId === ce.id)
    .sort((a, b) => (a.data || '').localeCompare(b.data || '') || String(a.id).localeCompare(String(b.id)));
  const livre = (i) => i >= 0 && i < qtd && !porPosicao.has(i);

  let resto = [];
  for (const iv of inovs) {
    const i = posicaoGravada(iv);
    if (i !== null && livre(i)) porPosicao.set(i, iv);
    else resto.push(iv);
  }

  // Mesma receptora de um embrião já ocupado: é a mesma inovulação em dobro.
  const emDobro = (iv) => [...porPosicao.entries()].some(([i, outra]) =>
    outra.eguaId === iv.eguaId || (destinos[i]?.tipo === 'egua' && destinos[i]?.receptoraCadastradaId === iv.eguaId));

  const encaixar = (cond, { checarDobro = true } = {}) => {
    const sobra = [];
    for (const iv of resto) {
      if (checarDobro && emDobro(iv)) { semPosicao.push(iv); continue; }
      let pos = -1;
      for (let i = 0; i < qtd; i++) if (livre(i) && cond(destinos[i], iv)) { pos = i; break; }
      if (pos >= 0) porPosicao.set(pos, iv); else sobra.push(iv);
    }
    resto = sobra;
  };

  encaixar((dest, iv) => dest?.tipo === 'egua' && !!dest.receptoraCadastradaId && dest.receptoraCadastradaId === iv.eguaId,
    { checarDobro: false });
  encaixar((dest) => destinoIndefinido(dest));
  encaixar((dest) => dest?.tipo !== 'central' && !dest?.receptoraCadastradaId);
  encaixar((dest) => dest?.tipo !== 'central');
  if (qtd === 1) encaixar(() => true);

  semPosicao.push(...resto);
  return { porPosicao, semPosicao };
}
