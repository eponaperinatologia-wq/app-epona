// historicoGestacao.js — gestações concluídas (parto, aborto ou natimorto).
// Módulo puro (sem React), testado isolado.
//
// Quando a gestação termina, ela vai inteira para cavalo.historicoGestacional
// (com o acompanhamento em gestacaoCompleta) e a égua sai da lista de
// gestantes. Aqui ficam: o arquivamento no registro do parto, a lista do
// histórico de todas as éguas, o período gestacional, as anotações feitas
// depois ("mais observações") e as linhas do relatório do parto.
import { DESFECHOS, diffDias, previsao330, temGestacaoAtiva, hojeIso, anotacoesDaGestacao } from './desfechoGestacao';

const lista = (x) => (Array.isArray(x) ? x : []);
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const dataValida = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T12:00:00'));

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
        ...anotacoesDaGestacao(g),
      },
    ],
  };
}

// Égua presa na lista de gestantes por um parto registrado antes da
// correção acima: o parto trocou a categoria para Matriz e arquivou a
// gestação, mas "Gestante" ficou na lista de categorias. A assinatura é
// exatamente essa: categoria Matriz, sem gestação (null), e o último item
// do histórico é um parto.
export function presaComoGestanteAposParto(c) {
  if (!c || c.categoria !== 'Matriz' || c.gestacao != null) return false;
  if (!lista(c.categorias).includes('Gestante')) return false;
  const ultimo = lista(c.historicoGestacional).slice(-1)[0];
  return !!ultimo && !ultimo.desfecho && !!ultimo.dataParto;
}

export function corrigirGestanteAposParto(c) {
  return presaComoGestanteAposParto(c) ? categoriasAposParto(c) : null;
}

// ── Gestação que já terminou, mas a égua continua marcada ─────────────
//
// Partos registrados até a correção do registro de parto (18/12/2026)
// podiam deixar a égua marcada como gestante:
// - o registro só atualizava a égua que tinha gestação cadastrada;
// - "Gestante" continuava na lista de categorias, e salvar o cadastro da
//   égua depois recriava uma gestação vazia (sem data de cobertura).
// Desde a correção, todo parto de égua gestante vai para o histórico.
const ULTIMO_DIA_DO_REGISTRO_ANTIGO = '2026-12-18';

const temTexto = (s) => (typeof s === 'string' ? s.trim() !== '' : !!s);
export const marcadaComoGestante = (c) => !!c && (c.categoria === 'Gestante' || lista(c.categorias).includes('Gestante'));

// Gestação sem nenhum dado: sem cobertura, garanhão, mãe biológica,
// sexagem, acompanhamento ou anotações. É o que sobra quando o cadastro é
// salvo com "Gestante" marcada e os campos em branco.
export function gestacaoSemDados(g) {
  if (!g) return true;
  if (dataValida(g.dataCobricao) || temTexto(g.pai) || temTexto(g.mae) || g.sexagem || temTexto(g.anotacoes)) return false;
  const acomp = g.acompanhamento || {};
  return !Object.keys(acomp).some(k => mesTemDados(parseInt(k, 10), acomp[k]));
}

// Fim de gestação mais recente da égua: parto ou desfecho do histórico
// gestacional ou, se ainda não estiver no histórico, um registro de parto
// dela (aba Partos). `antigo`: parto do registro antigo, que pode ter
// deixado a égua marcada como gestante.
export function ultimoFimDeGestacao(c, partos = []) {
  if (!c) return null;
  const hist = lista(c.historicoGestacional);
  let fim = null;
  hist.forEach((h, indice) => {
    const data = h?.dataParto || h?.dataDesfecho;
    if (!dataValida(data) || (fim && data <= fim.data)) return;
    fim = { data, indice, potroId: h.potroId || null, antigo: !h.desfecho && !h.registradoEm && !h.corrigidoEm };
  });
  lista(partos).forEach(pt => {
    if (pt?.eguaId !== c.id || !dataValida(pt.data)) return;
    const noHistorico = hist.some(h => (pt.potroId && h?.potroId === pt.potroId) || h?.dataParto === pt.data);
    if (noHistorico || (fim && pt.data <= fim.data)) return;
    fim = { data: pt.data, indice: null, potroId: pt.potroId || null, antigo: pt.data <= ULTIMO_DIA_DO_REGISTRO_ANTIGO };
  });
  return fim;
}

// A gestação marcada na égua já terminou?
// - com data de cobertura: houve parto ou desfecho depois dela;
// - sem data: ela só continua marcada por causa de um parto antigo (a
//   gestação está vazia). Marcada de novo depois de um parto registrado
//   já com a correção, é uma gestação nova.
export function gestacaoJaEncerrada(c, partos = []) {
  if (!marcadaComoGestante(c)) return false;
  if (presaComoGestanteAposParto(c)) return true;
  const fim = ultimoFimDeGestacao(c, partos);
  if (!fim) return false;
  const cobertura = c.gestacao?.dataCobricao;
  if (dataValida(cobertura)) return fim.data > cobertura;
  return fim.antigo && gestacaoSemDados(c.gestacao);
}

// Patch que deixa o cadastro da égua cuja gestação já terminou como o
// registro de parto de hoje deixaria:
// - parto que ainda não está no histórico: a gestação vai para ele, como
//   no registro do parto;
// - parto que já está no histórico: sai "Gestante" e a gestação vazia, e o
//   item fica marcado como corrigido (se ela for marcada gestante de novo,
//   é uma gestação nova).
// Fora disso (ex.: gestação com dados e parto já no histórico), o cadastro
// não muda: a égua só fica fora da lista de gestantes.
export function corrigirGestacaoEncerrada(c, partos = [], { agora = new Date().toISOString() } = {}) {
  if (!gestacaoJaEncerrada(c, partos)) return null;
  const fim = ultimoFimDeGestacao(c, partos);
  if (!fim) return categoriasAposParto(c);
  if (fim.indice == null) return arquivarGestacaoNoParto(c, { data: fim.data, potroId: fim.potroId }, { agora });
  if (!gestacaoSemDados(c.gestacao)) return null;
  return {
    ...categoriasAposParto(c),
    gestacao: null,
    historicoGestacional: lista(c.historicoGestacional).map((h, i) => (i === fim.indice ? { ...h, corrigidoEm: agora } : h)),
  };
}

// ── Gestantes no haras e fora do haras ───────────────────────────────

// Gestante da lista de Gestações: categoria "Gestante" (a principal ou na
// lista de categorias), menos a égua cuja gestação já terminou (parto ou
// desfecho registrado). `partos`: registros de parto (aba Partos).
export function ehGestante(c, { partos } = {}) {
  return marcadaComoGestante(c) && !gestacaoJaEncerrada(c, partos);
}

// Fora do haras: saída registrada (Movimentar animal → Saída). A entrada de
// volta limpa os dois campos.
export const foraDoHaras = (c) => !!c && (c.presente === false || !!c.dataSaida);

// A aba Gestações e o card do hub listam e contam só as gestantes que estão
// no haras. Quem pariu vai para o Histórico; quem saiu do haras ainda
// gestante também, no acordeão "Éguas fora do haras".
export const gestantesNoHaras = (cavalos, { partos } = {}) => lista(cavalos).filter(c => ehGestante(c, { partos }) && !foraDoHaras(c));
export const gestantesForaDoHaras = (cavalos, { partos } = {}) => lista(cavalos).filter(c => ehGestante(c, { partos }) && foraDoHaras(c));

// A gestação de uma égua que saiu do haras continua em c.gestacao (se ela
// voltar, volta para a lista de gestantes com tudo). No Histórico ela
// aparece no formato de um item do histórico, com a saída no lugar do fim.
export function entradaGestacaoFora(c) {
  const g = c?.gestacao || {};
  return {
    fora: true,
    dataCobricao: g.dataCobricao || null,
    dataPrevisao: previsao330(g.dataCobricao),
    pai: g.pai || '',
    sexagem: g.sexagem || null,
    dataSaida: c?.dataSaida || null,
    gestacaoCompleta: g,
    anotacoes: g.anotacoes || '',
    anotacoesEm: g.anotacoesEm || null,
  };
}

// Acordeão "Éguas fora do haras" do Histórico: a saída mais recente
// primeiro. A busca olha égua, garanhão, mãe biológica e proprietário.
export function listarGestantesForaDoHaras(cavalos, { proprietarios = [], busca = '', partos = [] } = {}) {
  const itens = gestantesForaDoHaras(cavalos, { partos }).map(c => {
    const entrada = entradaGestacaoFora(c);
    return {
      chave: c.id,
      cavalo: c,
      entrada,
      tipo: 'fora',
      ...periodoGestacional(entrada),
      ...cruzamentoDoHistorico(entrada, c),
      proprietario: lista(proprietarios).find(p => p.id === c.proprietarioId) || null,
    };
  });
  const q = norm(busca);
  const filtrados = q
    ? itens.filter(it => [it.cavalo.nome, it.pai, it.maeBiologica, it.proprietario?.nome].some(s => norm(s).includes(q)))
    : itens;
  return filtrados.sort((a, b) => String(b.entrada.dataSaida || '').localeCompare(String(a.entrada.dataSaida || ''))
    || String(a.cavalo.nome || '').localeCompare(String(b.cavalo.nome || ''), 'pt'));
}

// ── Leitura do histórico ─────────────────────────────────────────────

export const tipoDoHistorico = (h) => (DESFECHOS[h?.desfecho] ? h.desfecho : (h?.dataParto ? 'parto' : 'concluida'));

// Período gestacional: da cobrição até o parto (ou o aborto/natimorto; na
// égua fora do haras, até a saída).
// difPrevisao > 0: terminou depois da previsão (cobrição + 330 dias);
// < 0: antes; 0: no dia previsto.
export function periodoGestacional(h) {
  const dataFim = h?.dataParto || h?.dataDesfecho || h?.dataSaida || null;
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

// ── Égua fora do haras: edição da gestação em andamento ──────────────
// As correções vão para c.gestacao, como na tela da gestante.

// Um mês do acompanhamento (no 4º mês, também a sexagem).
export function editarAcompanhamentoGestacao(c, mes, dados, { sexagem } = {}) {
  if (!c) return { erro: 'Égua não encontrada.' };
  const m = Number(mes);
  if (!Number.isInteger(m) || m < 0 || m > 11) return { erro: 'Mês inválido.' };
  const g = c.gestacao || {};
  const nova = { ...g, acompanhamento: { ...(g.acompanhamento || {}), [m]: dados || {} } };
  if (m === 4 && sexagem !== undefined) nova.sexagem = sexagem || null;
  return { patch: { gestacao: nova } };
}

// Data de cobertura e garanhão.
export function editarCoberturaGestacao(c, { dataCobricao, pai } = {}, { hoje = hojeIso() } = {}) {
  if (!c) return { erro: 'Égua não encontrada.' };
  const data = String(dataCobricao || '').trim();
  if (!data) return { erro: 'Informe a data de cobertura.' };
  if (!dataValida(data)) return { erro: 'Data de cobertura inválida.' };
  if (data > hoje) return { erro: 'A data de cobertura não pode ser no futuro.' };
  return { patch: { gestacao: { ...(c.gestacao || {}), dataCobricao: data, pai: String(pai || '').trim() } } };
}

// "Mais observações" da égua fora do haras.
export function editarAnotacoesGestacao(c, texto, { agora = new Date().toISOString() } = {}) {
  if (!c) return { erro: 'Égua não encontrada.' };
  const anotacoes = String(texto || '').trim();
  return { patch: { gestacao: { ...(c.gestacao || {}), anotacoes, anotacoesEm: agora } } };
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
