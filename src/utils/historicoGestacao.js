// historicoGestacao.js — gestações concluídas (parto, aborto ou natimorto).
// Módulo puro (sem React), testado isolado.
//
// Quando a gestação termina, ela vai inteira para cavalo.historicoGestacional
// (com o acompanhamento em gestacaoCompleta) e a égua sai da lista de
// gestantes. Aqui ficam: o arquivamento no registro do parto, a lista do
// histórico de todas as éguas, o período gestacional, as anotações feitas
// depois ("mais observações") e as linhas do relatório do parto.
import { DESFECHOS, diffDias, previsao330, temGestacaoAtiva } from './desfechoGestacao';

const lista = (x) => (Array.isArray(x) ? x : []);
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// ── Parto: arquivar a gestação e tirar a égua das gestantes ──────────

// Depois do parto a égua passa a Matriz (como já era) e "Gestante" sai
// também da LISTA de categorias. Antes só a categoria principal mudava:
// a égua continuava na lista de gestantes com a gestação já arquivada.
export function categoriasAposParto(c) {
  const restantes = lista(c?.categorias).filter(x => x !== 'Gestante' && x !== 'Matriz');
  return { categoria: 'Matriz', categorias: ['Matriz', ...restantes] };
}

// Patch do updateCavalo ao registrar o parto. Égua que não estava gestante:
// nada muda (null), como antes.
export function arquivarGestacaoNoParto(egua, { data, potroId } = {}, { agora = new Date().toISOString() } = {}) {
  if (!egua || !(egua.gestacao || temGestacaoAtiva(egua))) return null;
  const g = egua.gestacao || {};
  return {
    ...categoriasAposParto(egua),
    gestacao: null,
    historicoGestacional: [
      ...lista(egua.historicoGestacional),
      {
        dataCobricao: g.dataCobricao || null,
        dataPrevisao: previsao330(g.dataCobricao),
        pai: g.pai || '',
        sexagem: g.sexagem || null,
        dataParto: data,
        potroId: potroId || null,
        gestacaoCompleta: egua.gestacao || {},
        registradoEm: agora,
      },
    ],
  };
}

// Égua presa na lista de gestantes por um parto registrado antes da
// correção acima: o parto trocou a categoria para Matriz e arquivou a
// gestação, mas "Gestante" ficou na lista de categorias. A assinatura é
// exatamente essa: categoria Matriz, sem gestação (null), e o último item
// do histórico é um parto. Uma égua marcada gestante de novo pelo cadastro
// sempre ganha um objeto de gestação, então não cai aqui.
export function presaComoGestanteAposParto(c) {
  if (!c || c.categoria !== 'Matriz' || c.gestacao != null) return false;
  if (!lista(c.categorias).includes('Gestante')) return false;
  const ultimo = lista(c.historicoGestacional).slice(-1)[0];
  return !!ultimo && !ultimo.desfecho && !!ultimo.dataParto;
}

export function corrigirGestanteAposParto(c) {
  return presaComoGestanteAposParto(c) ? categoriasAposParto(c) : null;
}

// ── Leitura do histórico ─────────────────────────────────────────────

export const tipoDoHistorico = (h) => (DESFECHOS[h?.desfecho] ? h.desfecho : (h?.dataParto ? 'parto' : 'concluida'));

// Período gestacional: da cobrição até o parto (ou o aborto/natimorto).
// difPrevisao > 0: terminou depois da previsão (cobrição + 330 dias);
// < 0: antes; 0: no dia previsto.
export function periodoGestacional(h) {
  const dataFim = h?.dataParto || h?.dataDesfecho || null;
  const calculado = Number.isFinite(h?.diasGestacao) ? h.diasGestacao : diffDias(h?.dataCobricao, dataFim);
  const dias = calculado != null && calculado >= 0 ? calculado : null;
  const previsao = h?.dataPrevisao || previsao330(h?.dataCobricao);
  const difPrevisao = dias != null ? diffDias(previsao, dataFim) : null;
  return { dataFim, dias, previsao, difPrevisao };
}

// Cruzamento: garanhão × mãe biológica. Na transferência de embrião a mãe
// biológica é a doadora (gestacao.mae) e a égua do registro é a receptora.
export function cruzamentoDoHistorico(h, egua) {
  const mae = (h?.gestacaoCompleta?.mae || '').trim();
  const nome = egua?.nome || '';
  const receptora = mae && norm(mae) !== norm(nome) ? nome : null;
  return { pai: h?.pai || '', maeBiologica: mae || nome, receptora };
}

// Lista do histórico de todas as éguas, da gestação concluída mais recente
// para a mais antiga. A busca olha égua, garanhão, mãe biológica,
// proprietário e potro.
export function listarHistoricoGestacoes(cavalos, { proprietarios = [], busca = '' } = {}) {
  const todos = lista(cavalos);
  const itens = [];
  todos.forEach(c => {
    lista(c?.historicoGestacional).forEach((h, indice) => {
      if (!h) return;
      const potro = h.potroId ? todos.find(x => x.id === h.potroId) || null : null;
      itens.push({
        chave: `${c.id}:${indice}`,
        cavalo: c,
        entrada: h,
        indice,
        tipo: tipoDoHistorico(h),
        ...periodoGestacional(h),
        ...cruzamentoDoHistorico(h, c),
        proprietario: lista(proprietarios).find(p => p.id === c.proprietarioId) || null,
        potro,
      });
    });
  });
  const q = norm(busca);
  const filtrados = q
    ? itens.filter(it => [it.cavalo.nome, it.pai, it.maeBiologica, it.proprietario?.nome, it.potro?.nome].some(s => norm(s).includes(q)))
    : itens;
  const ref = (it) => it.dataFim || it.entrada.dataCobricao || '';
  return filtrados.sort((a, b) => ref(b).localeCompare(ref(a)) || String(a.cavalo.nome || '').localeCompare(String(b.cavalo.nome || ''), 'pt'));
}

// ── Acompanhamento da gestação concluída (editável, como na gestante) ──

// Meses 0–2: palpações ({ palpacoes: [...] }); 3–11: ultrassom.
const MESES_PALPACAO = new Set([0, 1, 2]);

// Mês com algum dado de verdade (mesma regra da aba Acompanhamento).
export function mesTemDados(mes, d) {
  if (!d) return false;
  if (MESES_PALPACAO.has(mes)) return Array.isArray(d.palpacoes) && d.palpacoes.some(pp => pp && Object.values(pp).some(v => v && v !== ''));
  return Object.values(d).some(v => v && v !== '');
}

export function mesesComDadosHistorico(h) {
  const acomp = h?.gestacaoCompleta?.acompanhamento || {};
  return Object.keys(acomp)
    .map(k => parseInt(k, 10))
    .filter(k => Number.isInteger(k) && k >= 0 && k <= 11 && mesTemDados(k, acomp[k]))
    .sort((a, b) => a - b);
}

// Meses que o acordeão mostra: do 0º até o mês em que a gestação terminou
// (mesma conta de mês da gestante: dias / 30, no máximo 11). Num aborto de
// 92 dias não faz sentido oferecer o 9º mês. Sem data de cobertura, os 12
// meses. Mês com dado registrado depois do fim continua aparecendo.
export function mesesDoAcompanhamentoHistorico(h) {
  const { dias } = periodoGestacional(h);
  const ultimo = dias != null ? Math.min(Math.floor(dias / 30), 11) : 11;
  const comDados = mesesComDadosHistorico(h);
  const ate = Math.max(ultimo, comDados.length ? comDados[comDados.length - 1] : 0);
  return Array.from({ length: ate + 1 }, (_, i) => i);
}

// Salva um mês do acompanhamento dentro do histórico, em
// gestacaoCompleta.acompanhamento (que é o que volta se o registro for
// desfeito). No 4º mês a sexagem também muda, no item e na gestação
// guardada. Se a gestação guardada estiver vazia, recebe a cobertura, o pai
// e a sexagem do item, para que um "desfazer" não devolva uma gestação sem
// data de cobertura.
export function editarAcompanhamentoHistorico(c, indice, mes, dados, { sexagem } = {}) {
  const hist = lista(c?.historicoGestacional);
  const h = hist[indice];
  if (!h) return { erro: 'Registro não encontrado.' };
  const m = Number(mes);
  if (!Number.isInteger(m) || m < 0 || m > 11) return { erro: 'Mês inválido.' };
  const gc = h.gestacaoCompleta || {};
  const novaGc = {
    dataCobricao: h.dataCobricao || '',
    pai: h.pai || '',
    sexagem: h.sexagem || null,
    ...gc,
    acompanhamento: { ...(gc.acompanhamento || {}), [m]: dados || {} },
  };
  const novo = { ...h, gestacaoCompleta: novaGc };
  if (m === 4 && sexagem !== undefined) {
    novo.sexagem = sexagem || null;
    novaGc.sexagem = sexagem || null;
  }
  return { patch: { historicoGestacional: hist.map((x, i) => (i === indice ? novo : x)) } };
}

// "Mais observações": anotações livres feitas depois, no histórico.
export function editarAnotacoesHistorico(c, indice, texto, { agora = new Date().toISOString() } = {}) {
  const hist = lista(c?.historicoGestacional);
  if (!hist[indice]) return { erro: 'Registro não encontrado.' };
  const anotacoes = String(texto || '').trim();
  return {
    patch: {
      historicoGestacional: hist.map((h, i) => (i === indice ? { ...h, anotacoes, anotacoesEm: agora } : h)),
    },
  };
}

// Nome(s) do(s) proprietário(s) da égua (cabeçalho do PDF).
export function nomesProprietarios(c, proprietarios) {
  const ids = lista(c?.proprietarioIds).length ? c.proprietarioIds : [c?.proprietarioId];
  return ids
    .map(id => lista(proprietarios).find(p => p.id === id)?.nome)
    .filter(Boolean)
    .join(', ');
}

// Registro do parto ligado a um item do histórico: pelo potro, senão pela
// égua + data do parto. Aborto e natimorto não têm registro de parto.
export function partoDoHistorico(h, egua, partos) {
  if (!h || DESFECHOS[h.desfecho]) return null;
  const ps = lista(partos);
  return (h.potroId && ps.find(pt => pt.potroId === h.potroId))
    || (egua && h.dataParto && ps.find(pt => pt.eguaId === egua.id && pt.data === h.dataParto))
    || null;
}

// ── Relatório do parto (mesmos itens da aba Relatório do parto) ───────

const MAMOU = {
  mae: 'Mamou na mãe',
  mamadeira_materno: 'Mamadeira — leite materno',
  mamadeira_colostro: 'Mamadeira — banco de colostro',
};

const simNao = (v, hora) => (v === true ? `Sim${hora ? ` às ${hora}` : ''}` : v === false ? 'Não' : '—');

export function avaliacaoNeonatal(pt) {
  if (!pt) return [];
  const linha = (label, v, hora) => ({ label, valor: simNao(v, hora), estado: v === true ? 'sim' : v === false ? 'nao' : null });
  return [
    linha('Posição esternal', pt.posicaoEsternal, pt.horaPosicaoEsternal),
    linha('Reflexo de sucção', pt.reflexoSucao, pt.horaReflexoSucao),
    linha('Levantou', pt.levantou, pt.horaLevantou),
    {
      label: 'Mamou',
      valor: pt.mamou ? `${MAMOU[pt.mamou] || pt.mamou}${pt.horaMamou ? ` às ${pt.horaMamou}` : ''}` : '—',
      estado: pt.mamou ? 'sim' : null,
    },
    linha('Liberou mecônio', pt.liberouMeconio, pt.horaLiberouMeconio),
    linha('Transição para fezes de leite', pt.transicaoFezes, pt.horaTransicaoFezes),
    linha('Urinou', pt.urinou, pt.horaUrinou),
  ];
}
