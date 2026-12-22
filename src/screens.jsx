// screens.jsx — All app screens for App Epona
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Icon, CATEGORIA_ICONS } from './icons';
import { getEmpresa, saveEmpresa, isProprietarioProprio, getProprietarioProprioId } from './utils/empresa';
import { gerarPdfFatura, nomePdfFatura } from './utils/pdfFatura';
import { NOMES_SERVICOS_INTERNOS, SERVICO_ASSISTENCIA_PARTO, custoAssistenciaParto, qtdAssistenciaDoProcedimento } from './utils/cobrancasRepro';
import { kgPorSacoDe } from './utils/pedidoRacao';
import { baseRateioMes, chaveMes } from './utils/custoOperacional';
// Import circular com gestacao.jsx (que importa TopBar daqui): seguro porque
// os dois lados só usam o que importam ao renderizar, nunca no carregamento.
import { HistoricoGestacional } from './gestacao';
import { GorroNatal, SaudacaoNatal } from './natal';
import { criarCredencialProprietario } from './auth-proprietario';
import {
  CAVALOS, PROPRIETARIOS, INSUMOS, CATEGORIAS_CAVALO, CATEGORIAS_INSUMOS,
  AVISOS, ATIVIDADES, CATEGORIAS_SERVICOS, SERVICOS,
  getCavalo, getInsumo, getCategoria, idade, formatBRL,
  consumoDiarioCavalo, norm, dedupPorNome,
  periodosProprietariosNoMes, diasComoProprietarioNoMes, donosEmData,
} from './data';

const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

const TUBOS_CORES = {
  i_tubo_roxo:     { nome: 'Tubo Roxo',     cor: '#7c3aed' },
  i_tubo_vermelho: { nome: 'Tubo Vermelho',  cor: '#dc2626' },
  i_tubo_verde:    { nome: 'Tubo Verde',     cor: '#16a34a' },
  i_tubo_cinza:    { nome: 'Tubo Cinza',     cor: '#6b7280' },
  i_tubo_amarelo:  { nome: 'Tubo Amarelo',   cor: '#eab308' },
  i_swab_stuart:   { nome: 'Swab + Stuart',  cor: '#0ea5e9' },
  i_swab_seco:     { nome: 'Swab Seco',       cor: '#f97316' },
};

// ── Presença do cavalo em dias inteiros ─────────────────────────────
// Trabalha com "número do dia" (UTC puro) para não sofrer com fuso/horário.
// Eventos: movimentações (entrada/saída) + dataEntrada do cadastro (entrada)
// + dataSaida do cadastro (saída, se a movimentação correspondente não
// existir). O dia da saída é cobrado; o dia da entrada também.
//
// Corrige: cavalo com dataEntrada e saída registrada em mês anterior era
// considerado presente (a saída era ignorada) e cobrado o mês cheio todo mês.
const _diaNum = (y, m0, d) => Date.UTC(y, m0, d) / 86400000;
const _isoDia = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return _diaNum(y, m - 1, d);
};
// Override opcional de "hoje" — usado quando a admin precisa antecipar
// o fechamento da fatura (ex: fechar outubro no dia 30 calculando como
// se fosse 31). Setado via window.__eponaFakeHoje = 'YYYY-MM-DD' e
// limpo depois. Afeta todos os consumidores de _hojeDia (calcDias,
// diasPresencaRange, _diasDecorridos no calcFaturaProprietario).
const _hojeDia = () => {
  const fake = typeof window !== 'undefined' ? window.__eponaFakeHoje : null;
  if (fake) {
    const [y, m, d] = String(fake).slice(0, 10).split('-').map(Number);
    if (y && m && d) return _diaNum(y, m - 1, d);
  }
  const t = new Date();
  return _diaNum(t.getFullYear(), t.getMonth(), t.getDate());
};
const _hojeDate = () => {
  const fake = typeof window !== 'undefined' ? window.__eponaFakeHoje : null;
  if (fake) return new Date(String(fake).slice(0, 10) + 'T12:00:00');
  return new Date();
};
const _eventosPresenca = (cav, movimentacoes) => {
  const evs = (movimentacoes || [])
    .filter(m => m.cavaloId === cav.id && m.data && (m.tipo === 'entrada' || m.tipo === 'saida'))
    .map(m => ({ tipo: m.tipo, n: _isoDia(m.data) }));
  if (cav.dataEntrada && !evs.some(e => e.tipo === 'entrada' && e.n === _isoDia(cav.dataEntrada))) {
    evs.push({ tipo: 'entrada', n: _isoDia(cav.dataEntrada) });
  }
  if (cav.dataSaida && !evs.some(e => e.tipo === 'saida' && e.n === _isoDia(cav.dataSaida))) {
    evs.push({ tipo: 'saida', n: _isoDia(cav.dataSaida) });
  }
  evs.sort((x, y) => x.n - y.n || (x.tipo === 'entrada' ? -1 : 1));
  return evs;
};
// Dias de presença no intervalo [a, b] (números de dia, inclusivo),
// limitado a hoje (mês corrente conta até hoje).
const diasPresencaRange = (cav, movimentacoes, a, b) => {
  // Janela de fase (desmame): limita a contagem a um trecho do mês.
  if (cav?._janela) {
    if (cav._janela.de != null) a = Math.max(a, cav._janela.de);
    if (cav._janela.ate != null) b = Math.min(b, cav._janela.ate);
  }
  b = Math.min(b, _hojeDia());
  if (b < a) return 0;
  const evs = _eventosPresenca(cav, movimentacoes);
  // Estado antes do 1º evento: se o 1º evento é uma saída, estava presente.
  let pres = evs.length ? evs[0].tipo === 'saida' : true;
  let dias = 0;
  let cur = a;
  for (const e of evs) {
    if (e.n < a) { pres = e.tipo === 'entrada'; continue; }
    if (e.n > b) break;
    if (e.tipo === 'saida') {
      if (pres) dias += e.n - cur + 1;
      pres = false;
    } else {
      if (!pres) cur = e.n;
      pres = true;
    }
  }
  if (pres) dias += b - cur + 1;
  return Math.max(0, dias);
};

const calcDias = (cavalo, ref, movimentacoes) => {
  const diasTotais = new Date(ref.ano, ref.mes, 0).getDate();
  const a = _diaNum(ref.ano, ref.mes - 1, 1);
  const b = _diaNum(ref.ano, ref.mes - 1, diasTotais);
  const dias = diasPresencaRange(cavalo, movimentacoes, a, b);
  return { dias: Math.min(dias, diasTotais), total: diasTotais, parcial: true };
};

// Cavalo só aparece em fatura/cálculo do mês se: teve dias de presença OU
// teve algum registro/procedimento dentro do mês. Animais que já saíram em meses
// anteriores e sem atividade no mês corrente são descartados.
const cavaloAtivoNoMes = (cav, ref, movimentacoes, registros = [], procedimentos = []) => {
  const { dias } = calcDias(cav, ref, movimentacoes);
  if (dias > 0) return true;
  const checaData = (s) => {
    if (!s) return false;
    const d = new Date(s + 'T12:00:00');
    return d.getFullYear() === ref.ano && d.getMonth() + 1 === ref.mes;
  };
  for (const r of registros) if (r.cavaloId === cav.id && checaData(r.data)) return true;
  for (const p of procedimentos) if (p.cavaloId === cav.id && checaData(p.data)) return true;
  return false;
};

const calcDiasItem = (cav, ref, movimentacoes, dataInicio, dataFim) => {
  if (!dataInicio && !dataFim) return calcDias(cav, ref, movimentacoes).dias;
  const diasTotais = new Date(ref.ano, ref.mes, 0).getDate();
  let a = _diaNum(ref.ano, ref.mes - 1, 1);
  let b = _diaNum(ref.ano, ref.mes - 1, diasTotais);
  if (dataInicio) a = Math.max(a, _isoDia(dataInicio));
  if (dataFim) b = Math.min(b, _isoDia(dataFim));
  return diasPresencaRange(cav, movimentacoes, a, b);
};

// Cota do proprietário no mês, em "dias-cavalo": para cada período de
// titularidade que inclui propId, soma os dias de PRESENÇA do cavalo nesse
// período divididos pelo nº de donos DAQUELE período.
// Mensalidade/custo fixo = valor mensal × cota / dias do mês;
// perfil nutricional = total do perfil × cota / dias presentes.
// Corrige o rateio antigo, que comparava dias de titularidade (calendário)
// com dias de presença e dividia pelo nº de donos ATUAL — em transferências
// isso cobrava em dobro de um dono e a menos de outro.
const _cotaDiasDono = (cav, propId, ref, movimentacoes) => {
  const periodos = periodosProprietariosNoMes(cav, ref);
  let cota = 0, diasDono = 0;
  for (const p of periodos) {
    if (!p.propIds.includes(propId)) continue;
    const a = _diaNum(p.di.getFullYear(), p.di.getMonth(), p.di.getDate());
    const b = _diaNum(p.df.getFullYear(), p.df.getMonth(), p.df.getDate());
    const d = diasPresencaRange(cav, movimentacoes, a, b);
    diasDono += d;
    cota += d / Math.max(1, p.propIds.length);
  }
  return { cota, diasDono, transferido: periodos.length > 1 };
};

const calcMensalidadeProporcional = (cav, ref, movimentacoes) => {
  const { dias, total, parcial } = calcDias(cav, ref, movimentacoes);
  const rawBase = Number(cav.mensalidade);
  const valorBase = Number.isFinite(rawBase) ? rawBase : 0;
  return { dias, total, parcial, valor: total > 0 ? valorBase * (dias / total) : 0, valorBase };
};

// Conta quantas doses de um insumo periódico ocorrem no mês de referência,
// considerando presença do cavalo (movimentacoes + dataEntrada) e a data
// de início/fim do programa. Semanal/Quinzenal usam diaSemana como âncora;
// quinzenal mantém o ciclo de 14 dias ancorado em dataInicio se houver.
const calcDosesPeriodico = (p, ref, cav, movimentacoes) => {
  const inicioMes = new Date(ref.ano, ref.mes - 1, 1);
  const fimMes = new Date(ref.ano, ref.mes, 0);
  const today = _hojeDate(); today.setHours(23, 59, 59, 999);
  const isCurrentMonth = today.getFullYear() === ref.ano && today.getMonth() + 1 === ref.mes;
  const fimEfetivo = isCurrentMonth ? new Date(Math.min(today.getTime(), fimMes.getTime())) : new Date(fimMes);
  const dataInicioP = p.dataInicio ? new Date(p.dataInicio + 'T00:00:00') : null;
  const dataFimP = p.dataFim ? new Date(p.dataFim + 'T00:00:00') : null;
  const effStart = new Date(Math.max((dataInicioP || inicioMes).getTime(), inicioMes.getTime()));
  const effEnd = new Date(Math.min((dataFimP || fimEfetivo).getTime(), fimEfetivo.getTime()));
  if (effEnd < effStart) return 0;

  const freqDias = p.frequencia === 'quinzenal' ? 14 : p.frequencia === 'semanal' ? 7 :
    p.frequencia === 'diario' ? 1 : p.frequencia?.startsWith('cada') ? (parseInt(p.frequencia.replace('cada', '')) || 7) : 7;

  const cavMovs = cav ? (movimentacoes || [])
    .filter(m => m.cavaloId === cav.id)
    .map(m => ({ ...m, d: new Date(m.data + 'T12:00:00') }))
    .sort((a, b) => a.d - b.d) : [];
  const cavPresenteEm = (target) => {
    if (!cav) return true;
    const t = new Date(target); t.setHours(12, 0, 0, 0);
    if (cav._janela) {
      const n = _diaNum(t.getFullYear(), t.getMonth(), t.getDate());
      if (cav._janela.de != null && n < cav._janela.de) return false;
      if (cav._janela.ate != null && n > cav._janela.ate) return false;
    }
    let presente = true;
    if (cav.dataEntrada) presente = new Date(cav.dataEntrada + 'T00:00:00') <= t;
    for (const m of cavMovs) {
      if (m.d > t) break;
      presente = m.tipo === 'entrada';
    }
    return presente;
  };

  let cursor = new Date(effStart);
  if (p.frequencia === 'semanal' || p.frequencia === 'quinzenal') {
    const targetDay = p.diaSemana != null ? p.diaSemana : cursor.getDay();
    if (p.frequencia === 'quinzenal' && dataInicioP) {
      const anchor = new Date(dataInicioP);
      const anchorOffset = (targetDay - anchor.getDay() + 7) % 7;
      anchor.setDate(anchor.getDate() + anchorOffset);
      while (anchor < effStart) anchor.setDate(anchor.getDate() + freqDias);
      cursor = anchor;
    } else {
      const offset = (targetDay - cursor.getDay() + 7) % 7;
      cursor.setDate(cursor.getDate() + offset);
    }
  }

  let doses = 0;
  while (cursor <= effEnd) {
    if (cavPresenteEm(cursor)) doses++;
    cursor.setDate(cursor.getDate() + freqDias);
  }
  return doses;
};

const _labelFreq = (freq) => {
  if (freq === 'quinzenal') return 'quinzenal';
  if (freq === 'semanal') return 'semanal';
  if (freq === 'diario') return 'diário';
  if (freq?.startsWith('cada')) return `cada ${freq.replace('cada', '')}d`;
  return '';
};

// Suplemento ou insumo periódico que o proprietário comprou e trouxe
// (Cadastros → Insumos de proprietários): o consumo segue organizado, mas
// não entra na fatura dele nem no custo do haras. Não volta a cobrar
// quando o estoque acaba — só alerta (regra do negócio).
// `insumosDoDono` vem do estoque, anotado na origem (app.jsx:
// anotarInsumosDoDono); `fornecidoProp` é o flag antigo gravado no item.
const _trazidoPeloDono = (cav, item) => !!item?.fornecidoProp
  || (Array.isArray(cav?.insumosDoDono) && cav.insumosDoDono.includes(item?.insumoId));

const calcPerfilMes = (cav, ref, movimentacoes, insumos) => {
  const { dias } = calcDias(cav, ref, movimentacoes);
  if (!cav.nutricao || dias === 0) return { linhas: [], total: 0, dias };
  const findIns = (id) => (insumos || []).find(i => i.id === id);
  // Potro ao pé e "pagar o custo" pagam tudo (inclusive ração/feno/sal),
  // pois não pagam mensalidade que cobre esses insumos
  const ehPotroAoPe = (cav.categorias || []).includes('Potro ao pé') || cav.categoria === 'Potro ao pé';
  const pagaCusto = !!cav.pagarOCusto || ehPotroAoPe;
  const isIncluso = (ins) => !pagaCusto && (!!ins?.incluidoMensalidade || ins?.categoria === 'nutricao_base' || ins?.categoria === 'racao');
  const linhas = [];

  // Ração e feno — só adicionados quando paga o custo (potro ao pé / pagarOCusto)
  if (pagaCusto) {
    // Ração
    if (cav.nutricao.racaoId) {
      const racao = findIns(cav.nutricao.racaoId);
      const kgDia = (cav.nutricao.racaoKgManha || 0) + (cav.nutricao.racaoKgTarde || 0) + (cav.nutricao.comeAlmoco ? (cav.nutricao.racaoKgAlmoco || 0) : 0);
      if (racao && kgDia > 0) {
        linhas.push({ insumoId: racao.id, nome: racao.nome, qtdDia: kgDia, unidade: racao.unidade || 'kg', valorUnit: racao.valorVenda || 0, valorDia: (racao.valorVenda || 0) * kgDia, valorMes: (racao.valorVenda || 0) * kgDia * dias, dias });
      }
    }
    // Feno
    if ((cav.nutricao.fenoKgDia || 0) > 0) {
      const feno = (insumos || []).find(i => i.nome?.toLowerCase().includes('feno'));
      if (feno) linhas.push({ insumoId: feno.id, nome: feno.nome, qtdDia: cav.nutricao.fenoKgDia, unidade: feno.unidade || 'kg', valorUnit: feno.valorVenda || 0, valorDia: (feno.valorVenda || 0) * cav.nutricao.fenoKgDia, valorMes: (feno.valorVenda || 0) * cav.nutricao.fenoKgDia * dias, dias });
    }
    // Sal Kromium — nutrição base (cobrado só quando paga custo, igual ração/feno)
    const _salKgDia = (Number(cav.nutricao.salKromiumGManha) || 0) + (Number(cav.nutricao.salKromiumGTarde) || 0);
    if (_salKgDia > 0) {
      const sal = (insumos || []).find(i => /sal/i.test(i.nome || '') && /kromium/i.test(i.nome || ''));
      if (sal) linhas.push({ insumoId: sal.id, nome: sal.nome, qtdDia: _salKgDia, unidade: sal.unidade || 'g', valorUnit: sal.valorVenda || 0, valorDia: (sal.valorVenda || 0) * _salKgDia, valorMes: (sal.valorVenda || 0) * _salKgDia * dias, dias });
    }
  }

  if (cav.nutricao.oleoMlDia > 0) {
    const oleoIns = findIns('i_oleo') || (insumos || []).find(i => i.nome?.toLowerCase().includes('óleo') || i.nome?.toLowerCase().includes('oleo'));
    if (oleoIns && !isIncluso(oleoIns)) linhas.push({ insumoId: oleoIns.id, nome: oleoIns.nome, qtdDia: cav.nutricao.oleoMlDia, unidade: oleoIns.unidade, valorUnit: oleoIns.valorVenda, valorDia: oleoIns.valorVenda * cav.nutricao.oleoMlDia, valorMes: oleoIns.valorVenda * cav.nutricao.oleoMlDia * dias, tipoLinha: 'nutricional', diasUsados: dias, dias });
  }
  for (const s of (cav.nutricao.suplementos || [])) {
    const ins = findIns(s.insumoId);
    if (!ins || isIncluso(ins)) continue;
    // Trazido pelo proprietário: não entra na fatura dele.
    if (_trazidoPeloDono(cav, s)) continue;
    const diasEfetivos = calcDiasItem(cav, ref, movimentacoes, s.dataInicio, s.dataFim);
    linhas.push({ insumoId: ins.id, nome: ins.nome, qtdDia: s.qtdDia, unidade: ins.unidade, valorUnit: ins.valorVenda, valorDia: ins.valorVenda * s.qtdDia, valorMes: ins.valorVenda * s.qtdDia * diasEfetivos, dias: diasEfetivos });
  }
  for (const p of (cav.nutricao.periodicos || [])) {
    const ins = findIns(p.insumoId);
    if (!ins || isIncluso(ins)) continue;
    // Idem para o periódico (ex.: medicação de rotina que ele trouxe).
    if (_trazidoPeloDono(cav, p)) continue;
    const doses = calcDosesPeriodico(p, ref, cav, movimentacoes);
    if (doses === 0) continue;
    const dosePorVez = Number(p.qtd) || 0;
    const qtdMes = dosePorVez * doses;
    linhas.push({
      insumoId: ins.id,
      nome: ins.nome + ' (periódico)',
      qtdDia: dosePorVez, // dose por administração (não é mais média/dia)
      qtdMes,
      dosesMes: doses,
      unidade: ins.unidade,
      valorUnit: ins.valorVenda,
      valorMes: (Number(ins.valorVenda) || 0) * qtdMes,
      dias: doses, // compat: nº de doses no mês
      periodico: true,
      freqLabel: _labelFreq(p.frequencia),
    });
  }
  return { linhas, total: linhas.reduce((s, l) => s + l.valorMes, 0), dias };
};

// ─────────────────────────────────────────────────────────────
// CÁLCULO ÚNICO DE FATURA — fonte da verdade
// Usado por FaturaLista, FaturaDetalhe, Resumo, auto-fechar e Próxima fatura.
// Mantém a regra:
//   total = mensalidade + perfilNutricional + insumosAvulsos + procedimentos + custoFixoRateado
// Cobra cota = valor / shareCount(cavalo)
// Filtros de insumos:
//   - se cavalo paga o custo (potroAoPe ou pagarOCusto): TODOS os insumos entram
//   - se NÃO paga: pula insumos com incluidoMensalidade=true ou categoria ração/nutricao_base
// Custo fixo: só cobra de cavalos pagarOCusto, proporcional aos dias.
// ─────────────────────────────────────────────────────────────
// ── Desmame ──────────────────────────────────────────────────
// Com data de desmame registrada, o potro é "ao pé" (paga só consumo:
// ração, feno, sal, suplementos) até a véspera do desmame e, A PARTIR do
// dia do desmame, vira um cavalo comum: mensalidade proporcional (ração e
// feno inclusos, não cobrados à parte). Vale independente da categoria
// atual — assim trocar "Potro ao pé" → "Potro" não cobra o mês inteiro.
const _desmameDia = (c) => (c?.dataDesmame ? _isoDia(c.dataDesmame) : null);
const _catAoPe = (c) => (c?.categorias || []).includes('Potro ao pé') || c?.categoria === 'Potro ao pé';
const ehPotroAoPeEmDia = (c, n) => {
  const d = _desmameDia(c);
  if (d != null) return n < d;
  return _catAoPe(c);
};
const ehPotroAoPeHoje = (c) => ehPotroAoPeEmDia(c || {}, _hojeDia());
// Divide o cavalo em "fases" no mês ref. Sem desmame → [cavalo]. Com
// desmame → clones com _janela (diasPresencaRange respeita) e categoria
// ajustada: fase ao pé (até D-1) e/ou fase desmamado (de D em diante).
const _fasesDesmame = (c, ref) => {
  const D = _desmameDia(c);
  if (D == null) return [c];
  const tot = new Date(ref.ano, ref.mes, 0).getDate();
  const a = _diaNum(ref.ano, ref.mes - 1, 1);
  const b = _diaNum(ref.ano, ref.mes - 1, tot);
  const semAoPe = (c.categorias || []).filter(x => x !== 'Potro ao pé');
  const catBase = c.categoria && c.categoria !== 'Potro ao pé' ? c.categoria : (semAoPe[0] || 'Potro');
  const dm = String(c.dataDesmame).slice(0, 10).split('-').reverse().slice(0, 2).join('/');
  const noMes = D > a && D <= b;
  const aoPe = { ...c, categorias: [...semAoPe, 'Potro ao pé'], categoria: 'Potro ao pé', dataDesmame: '', _faseDesmame: 'aoPe', _janela: { ate: D - 1 } };
  const desmamado = { ...c, categorias: semAoPe, categoria: noMes ? `${catBase} · desmame ${dm}` : catBase, dataDesmame: '', _faseDesmame: 'desmamado', _janela: { de: D } };
  if (D <= a) return [desmamado];
  if (D > b) return [aoPe];
  return [aoPe, desmamado];
};
const _ehPotroAoPe = (c) => ehPotroAoPeHoje(c);
const _cavPagaCusto = (c) => !!c?.pagarOCusto || _ehPotroAoPe(c || {});
const _shareCount = (c) => Math.max(1, (c?.proprietarioIds || []).length || 1);
// Share considerando a data específica (rateio entre coproprietários
// vigentes naquela data). Fallback: share atual.
const _shareCountEmData = (c, dataIso) => {
  const donos = donosEmData(c, dataIso);
  return Math.max(1, donos.length || 1);
};

// Verifica se propId era um dos donos do cavalo em algum momento
// do mês ref (via historicoProprietarios).
const _foiDonoNoMes = (cavalo, propId, ref) => {
  const periodos = periodosProprietariosNoMes(cavalo, ref);
  return periodos.some(p => p.propIds.includes(propId));
};

// Composição de um procedimento (o total dele = serviço + descartáveis +
// insumos adicionais + exames + motoboy). Valores já na cota do proprietário.
// Se o total gravado no registro diferir da soma (ex.: preço de insumo mudou
// depois), inclui uma linha de ajuste para que o detalhe feche com o total.
const detalharProcedimento = (pr, sv, insumos = [], share = 1) => {
  const findIns = (iid) => insumos.find(i => i.id === iid) || getInsumo(iid);
  const itens = [];
  const valorServico = Number(pr.valorServico) || 0;
  if (valorServico > 0) itens.push({ nome: sv?.nome || NOMES_SERVICOS_INTERNOS[pr.servicoId] || 'Serviço', valor: valorServico });
  const addInsumo = (d) => {
    const ins = findIns(d.insumoId);
    const qtd = Number(d.qtd) || 0;
    const v = (Number(ins?.valorVenda ?? ins?.valor) || 0) * qtd;
    if (qtd > 0) itens.push({ nome: ins?.nome || 'Insumo', qtd, unidade: ins?.unidade || '', valor: v });
  };
  (pr.descartaveisObrigatorios || []).forEach(addInsumo);
  (pr.insumosAdicionais || []).forEach(addInsumo);
  (pr.examesSelecionados || []).forEach(e => itens.push({ nome: e.nome || 'Exame', valor: Number(e.valor) || 0, exame: true }));
  const mb = pr.motoboy;
  if (mb?.ativo && (Number(mb.valor) || 0) > 0) itens.push({ nome: `Motoboy${mb.nome ? ` — ${mb.nome}` : ''}`, valor: Number(mb.valor) || 0, motoboy: true });
  const soma = itens.reduce((t, i) => t + i.valor, 0);
  const total = Number(pr.total) || 0;
  if (itens.length > 0 && Math.abs(total - soma) > 0.009) {
    itens.push({ nome: 'Ajuste (valores na data do registro)', valor: total - soma, ajuste: true });
  }
  const sh = Math.max(1, share || 1);
  return itens.map(i => ({ ...i, valor: i.valor / sh }));
};

// Linhas congeladas no fechamento da fatura (fonte única para o fechamento
// manual e o automático). Guarda o suficiente para reexibir a fatura fechada
// SEM recalcular: tela, PDF e WhatsApp da fatura fechada saem daqui.
const montarLinhasFechamento = (r) => [
  ...r.propMens.map(m => ({
    tipo: 'mensalidade', cavaloId: m.cav.id, cavaloNome: m.cav.nome,
    categoria: m.cav.categoria || '', baia: m.cav.baia || '',
    dias: m.dias, totalDias: m.total, parcial: m.parcial,
    transferido: !!m.transferido, diasComoProp: m.diasComoProp ?? null,
    valor: m.valor / m.share, valorBase: m.valorBase, share: m.share,
  })),
  ...r.propPerfil.flatMap(pp => pp.linhas.map(l => {
    const shareValor = (l.valorMes || l.valor || 0) / pp.share;
    return {
      tipo: 'perfil', cavaloId: pp.cav.id, cavaloNome: pp.cav.nome, dias: pp.dias,
      transferido: !!pp.transferido, diasComoProp: pp.diasComoProp ?? null,
      ...l, valorMes: shareValor, valor: shareValor, share: pp.share,
    };
  })),
  ...r.insumosLinhas.map(l => ({
    tipo: 'insumo', cavaloId: l.cav?.id, cavaloNome: l.cav?.nome,
    regId: l.reg.id, insumoId: l.ins?.id, insumoNome: l.ins?.nome, unidade: l.ins?.unidade || '',
    // Quantidade cobrada: num uso parcialmente coberto pelo estoque do
    // proprietário, o snapshot precisa casar com o valor, senão a fatura
    // fechada mostra quantidade cheia com preço reduzido.
    qtd: l.qtdCobrada ?? l.reg.qtd, qtdCoberta: l.qtdCoberta || 0,
    valor: l.total, share: l.share, data: l.reg.data,
  })),
  ...r.procLinhas.map(l => ({
    tipo: 'procedimento', cavaloId: l.cav?.id, cavaloNome: l.cav?.nome,
    procId: l.proc.id, servicoId: l.proc.servicoId, servicoNome: l.nomeSv,
    data: l.proc.data, laboratorio: l.proc.laboratorio || '',
    detalhe: l.detalhe || [], valor: l.total, share: l.share,
  })),
  ...r.cfLinhas.map(l => ({
    tipo: 'custoFixo', cavaloId: l.cav.id, cavaloNome: l.cav.nome,
    dias: l.dias, totalDias: l.totalDias, transferido: !!l.transferido, diasComoProp: l.diasComoProp ?? null,
    valor: l.valor, share: l.share, cotaMensal: l.cotaMensal,
  })),
];

// Reconstrói, a partir do snapshot de uma fatura fechada, as mesmas
// estruturas que a tela/PDF usam para a fatura aberta. Assim a fatura
// fechada mostra exatamente o que foi cobrado (antes misturava itens
// recalculados com o total congelado).
const exibicaoFaturaFechada = (ff, cavalos = [], insumos = []) => {
  const linhas = ff?.linhas || [];
  const cavDe = (l) => cavalos.find(c => c.id === l.cavaloId) || { id: l.cavaloId, nome: l.cavaloNome };
  const cavSnap = (l) => ({ ...cavDe(l), nome: l.cavaloNome || cavDe(l).nome, categoria: l.categoria ?? cavDe(l).categoria, baia: l.baia ?? cavDe(l).baia });
  const soma = (tipo) => linhas.filter(l => l.tipo === tipo).reduce((t, l) => t + (Number(l.valor) || 0), 0);

  // Mesma convenção da fatura aberta: exibido = valor / share. No snapshot o
  // valor gravado já é a cota do proprietário, então valor = cota × share.
  const propMens = linhas.filter(l => l.tipo === 'mensalidade').map(l => {
    const share = l.share || 1;
    return {
      cav: cavSnap(l), dias: l.dias, total: l.totalDias, parcial: l.parcial,
      transferido: !!l.transferido, diasComoProp: l.diasComoProp,
      share, valor: (Number(l.valor) || 0) * share, valorBase: l.valorBase,
    };
  });
  // Agrupa perfil por cavalo
  const perfilPorCav = new Map();
  linhas.filter(l => l.tipo === 'perfil').forEach(l => {
    const share = l.share || 1;
    if (!perfilPorCav.has(l.cavaloId)) perfilPorCav.set(l.cavaloId, { cav: cavSnap(l), dias: l.dias, share, transferido: !!l.transferido, diasComoProp: l.diasComoProp, linhas: [], total: 0 });
    const pp = perfilPorCav.get(l.cavaloId);
    const cota = Number(l.valorMes ?? l.valor) || 0;
    pp.linhas.push({ ...l, valorMes: cota * pp.share });
    pp.total += cota * pp.share;
  });
  const propPerfil = [...perfilPorCav.values()];
  const insumosLinhas = linhas.filter(l => l.tipo === 'insumo').map((l, i) => {
    const ins = insumos.find(x => x.id === l.insumoId) || { id: l.insumoId, nome: l.insumoNome, unidade: l.unidade };
    return {
      reg: { id: l.regId || `ff_ins_${i}`, qtd: l.qtd, data: l.data },
      ins: { ...ins, nome: l.insumoNome || ins.nome, unidade: l.unidade ?? ins.unidade },
      cav: cavSnap(l), share: l.share || 1, total: Number(l.valor) || 0,
    };
  });
  const procLinhas = linhas.filter(l => l.tipo === 'procedimento').map((l, i) => ({
    proc: { id: l.procId || `ff_proc_${i}`, data: l.data, servicoId: l.servicoId, laboratorio: l.laboratorio || '' },
    cav: cavSnap(l), nomeSv: l.servicoNome || 'Procedimento', share: l.share || 1,
    total: Number(l.valor) || 0, detalhe: l.detalhe || [],
  }));
  const cfLinhas = linhas.filter(l => l.tipo === 'custoFixo').map(l => ({
    cav: cavSnap(l), dias: l.dias, totalDias: l.totalDias, share: l.share || 1,
    transferido: !!l.transferido, diasComoProp: l.diasComoProp, valor: Number(l.valor) || 0,
  }));
  const temLinhas = linhas.length > 0;
  return {
    propMens, propPerfil, insumosLinhas, procLinhas, cfLinhas,
    // Subtotais: preferem os gravados; custo fixo (não gravado em coluna) vem das linhas.
    mensTotal: temLinhas ? soma('mensalidade') : (ff.mensalidades || 0),
    perfilTotal: temLinhas ? soma('perfil') : (ff.perfilNutricional || 0),
    insumosTotal: temLinhas ? soma('insumo') : (ff.insumosAvulsos || 0),
    procedimentosTotal: temLinhas ? soma('procedimento') : (ff.procedimentosAvulsos || 0),
    custoFixoTotal: temLinhas ? soma('custoFixo') : (ff.custoFixoRateado || 0),
    // null = fatura antiga sem cota gravada; 0 gravado continua 0.
    cotaMensalCf: (() => { const l = linhas.find(x => x.tipo === 'custoFixo' && x.cotaMensal != null); return l ? (Number(l.cotaMensal) || 0) : null; })(),
    total: ff.total || 0,
  };
};

// Divisor do rateio do custo fixo no mês: cavalos do HARAS (não o repro)
// não-potro, ponderados pelos dias de presença NO MÊS. Antes contava quem
// está presente HOJE e incluía éguas do repro quando chamado com todos os
// cavalos (auto-fechar), o que baixava a cota e cobrava custo fixo a menos.
// No mês corrente a presença é medida sobre os dias já decorridos; potro
// conta como pagante só nos dias após o desmame. Exportado para a tela de
// Custos Fixos mostrar a mesma cota da fatura.
const divisorRateioMes = (cavalos, ref, movimentacoes) => {
  const diasDecorridos = (() => {
    const t = _hojeDate();
    const tot = new Date(ref.ano, ref.mes, 0).getDate();
    if (t.getFullYear() === ref.ano && t.getMonth() + 1 === ref.mes) return t.getDate();
    return tot;
  })();
  return (cavalos || [])
    .filter(c => (c.workspaceId || 'haras') === 'haras')
    .flatMap(c => _fasesDesmame(c, ref).filter(f => !_catAoPe(f)))
    .reduce((s, c) => s + (diasDecorridos > 0 ? calcDias(c, ref, movimentacoes).dias / diasDecorridos : 0), 0);
};

const calcFaturaProprietario = (propId, ref, deps) => {
  const { cavalos = [], registros = [], procedimentos = [], servicos = [], insumos = [], movimentacoes = [], custosFixos = [], custoOperacional = null } = deps;
  // Considera cavalo se propId foi dono em qualquer momento do mês
  const cavalosObj = cavalos
    .filter(c => _foiDonoNoMes(c, propId, ref))
    .filter(c => cavaloAtivoNoMes(c, ref, movimentacoes, registros, procedimentos));
  const cavIds = new Set(cavalosObj.map(c => c.id));
  const findInsumo = (iid) => insumos.find(i => i.id === iid);

  // Mensalidade — potros ao pé / pagarOCusto não pagam.
  // Se cavalo teve transferência no mês, o valor é rateado
  // proporcionalmente aos dias em que propId foi dono.
  // Convenção mantida para todos os consumidores (tela, PDF, fechamento):
  // valor exibido/cobrado do proprietário = m.valor / m.share. Por isso
  // os valores abaixo são guardados como (parte do proprietário × share).
  const propMens = cavalosObj.map(c0 => {
    const share = _shareCount(c0);
    // Desmame: mensalidade só na fase desmamado (do dia do desmame em diante).
    const c = _fasesDesmame(c0, ref).find(f => !_cavPagaCusto(f));
    if (!c) {
      const dd = calcDias(c0, ref, movimentacoes);
      return { cav: c0, dias: dd.dias, total: dd.total, valor: 0, valorBase: 0, share, parcial: false };
    }
    const base = { cav: c, ...calcMensalidadeProporcional(c, ref, movimentacoes), share };
    const { cota, diasDono, transferido } = _cotaDiasDono(c, propId, ref, movimentacoes);
    const parteDono = base.total > 0 ? base.valorBase * (cota / base.total) : 0;
    base.valor = parteDono * share;
    if (transferido) {
      base.diasComoProp = diasDono;
      base.transferido = true;
    }
    return base;
  });
  const mensTotal = propMens.reduce((s, m) => s + m.valor / m.share, 0);

  // Perfil nutricional — calcPerfilMes já trata pagaCusto internamente.
  // Também aplica rateio se cavalo teve transferência.
  const perfilFase = (c, share) => {
    const base = { cav: c, ...calcPerfilMes(c, ref, movimentacoes, insumos), share };
    const diasPresentes = base.dias || 0;
    const { cota, diasDono, transferido } = _cotaDiasDono(c, propId, ref, movimentacoes);
    // fator = fração do perfil do mês que cabe a propId, já na convenção ×share
    const fator = diasPresentes > 0 ? (cota / diasPresentes) * share : 0;
    base.total = base.total * fator;
    base.linhas = base.linhas.map(l => ({ ...l, valorMes: (l.valorMes ?? l.valor ?? 0) * fator }));
    if (transferido) {
      base.transferido = true;
      base.diasComoProp = diasDono;
    }
    return base;
  };
  const propPerfil = cavalosObj
    .map(c => {
      const share = _shareCount(c);
      const fases = _fasesDesmame(c, ref);
      if (fases.length === 1) return { ...perfilFase(fases[0], share), cav: c };
      // Desmame no mês: consumo de ração/feno só até a véspera do desmame;
      // depois disso só o que não é incluso na mensalidade (óleo, suplementos…).
      const dm = String(c.dataDesmame).slice(0, 10).split('-').reverse().slice(0, 2).join('/');
      const _v = new Date(String(c.dataDesmame).slice(0, 10) + 'T12:00:00'); _v.setDate(_v.getDate() - 1);
      const vesp = `${String(_v.getDate()).padStart(2, '0')}/${String(_v.getMonth() + 1).padStart(2, '0')}`;
      const partes = fases.map(f => perfilFase(f, share));
      const linhas = partes.flatMap((pt, i) => pt.linhas.map(l => ({
        ...l, nome: `${l.nome} (${fases[i]._faseDesmame === 'aoPe' ? `ao pé, até ${vesp}` : `desde o desmame ${dm}`})`,
      })));
      const transferido = partes.some(pt => pt.transferido);
      return {
        cav: c, share, linhas,
        total: partes.reduce((t, pt) => t + pt.total, 0),
        dias: partes.reduce((t, pt) => t + (pt.dias || 0), 0),
        ...(transferido ? { transferido: true, diasComoProp: partes.reduce((t, pt) => t + (pt.transferido ? (pt.diasComoProp || 0) : (pt.dias || 0)), 0) } : {}),
      };
    })
    .filter(pp => pp.linhas.length > 0 && pp.total > 0);
  const perfilTotal = propPerfil.reduce((s, pp) => s + pp.total / pp.share, 0);

  // Insumos avulsos — cada registro vai pro dono na data do registro.
  const myReg = registros.filter(r => {
    if (!cavIds.has(r.cavaloId)) return false;
    // Filtra pela titularidade na data do registro
    const cav = cavalosObj.find(x => x.id === r.cavaloId);
    const donos = donosEmData(cav, r.data);
    if (!donos.includes(propId)) return false;
    const ins = findInsumo(r.insumoId);
    // Potro: ao pé (paga ração/feno avulsos) só antes da data do desmame.
    const paga = !!cav?.pagarOCusto || (r.data ? ehPotroAoPeEmDia(cav, _isoDia(r.data)) : _ehPotroAoPe(cav));
    // r.cobrarAvulso força cobrança mesmo se insumo é incluidoMensalidade
    // ou categoria ração/nutrição (uso: entrega na saída do haras)
    if (!paga && !r.cobrarAvulso) {
      if (ins?.incluidoMensalidade) return false;
      if (ins?.categoria === 'nutricao_base' || ins?.categoria === 'racao') return false;
    }
    // Sem data não dá pra saber o mês: antes entrava em TODAS as faturas.
    if (!r.data) return false;
    const d = new Date(r.data + 'T12:00:00');
    return d.getFullYear() === ref.ano && d.getMonth() + 1 === ref.mes;
  });
  const insumosLinhas = myReg.map(r => {
    const ins = findInsumo(r.insumoId);
    const cav = cavalos.find(c => c.id === r.cavaloId);
    const share = _shareCountEmData(cav, r.data);
    // Insumo que o proprietário trouxe: o saldo do estoque dele cobre o
    // uso, e só o excedente é cobrado. qtdCobertaProp é anexada aos
    // registros na origem (app.jsx), pra que todo consumidor desta
    // função herde a regra sem precisar de parâmetro novo.
    const qtdTotal = Number(r.qtd) || 0;
    const qtdCoberta = Math.min(qtdTotal, Number(r.qtdCobertaProp) || 0);
    const qtdCobrada = Math.max(0, qtdTotal - qtdCoberta);
    const subtotal = (Number(ins?.valorVenda) || 0) * qtdCobrada;
    return { reg: r, ins, cav, subtotal, total: subtotal / share, share, qtdCoberta, qtdCobrada };
  // Uso totalmente coberto some da fatura: não é cobrança, é insumo dele.
  }).filter(l => l.qtdCobrada > 0 || l.qtdCoberta === 0);
  const insumosTotal = insumosLinhas.reduce((s, l) => s + l.total, 0);

  // Procedimentos avulsos — vai pro dono na data do procedimento.
  const procLinhas = procedimentos.filter(pr => {
    if (!cavIds.has(pr.cavaloId)) return false;
    if (!pr.data) return false;
    const cav = cavalosObj.find(x => x.id === pr.cavaloId);
    const donos = donosEmData(cav, pr.data);
    if (!donos.includes(propId)) return false;
    const d = new Date(pr.data + 'T12:00:00');
    return d.getFullYear() === ref.ano && d.getMonth() + 1 === ref.mes;
  }).map(pr => {
    const cav = cavalos.find(c => c.id === pr.cavaloId);
    const sv = servicos.find(s => s.id === pr.servicoId);
    const share = _shareCountEmData(cav, pr.data);
    const nomeSv = NOMES_SERVICOS_INTERNOS[pr.servicoId] || sv?.nome || 'Procedimento';
    return { proc: pr, cav, sv, nomeSv, share, total: (Number(pr.total) || 0) / share, detalhe: detalharProcedimento(pr, sv, insumos, share) };
  });
  const procedimentosTotal = procLinhas.reduce((s, l) => s + l.total, 0);

  // Custo fixo rateado — só cobra de cavalos pagarOCusto.
  // Base do mês: valor fixo do custo operacional (salários + diesel e
  // manutenção) quando configurado; senão, as saídas lançadas no mês.
  const cfTotalMes = baseRateioMes(custosFixos, chaveMes(ref.ano, ref.mes), custoOperacional).total;
  const nPagantesHaras = divisorRateioMes(cavalos, ref, movimentacoes);
  const cfPorCavaloMes = nPagantesHaras > 0 ? cfTotalMes / nPagantesHaras : 0;
  const cfLinhas = cavalosObj
    .filter(c => !!c.pagarOCusto)
    .map(c => {
      const { dias, total: totalDias } = calcDias(c, ref, movimentacoes);
      const share = _shareCount(c);
      const { cota, diasDono, transferido } = _cotaDiasDono(c, propId, ref, movimentacoes);
      const valor = totalDias > 0 ? cfPorCavaloMes * (cota / totalDias) : 0;
      return { cav: c, dias, totalDias, diasComoProp: diasDono, transferido, share, valor, cotaMensal: cfPorCavaloMes };
    });
  const custoFixoTotal = cfLinhas.reduce((s, l) => s + l.valor, 0);

  const total = mensTotal + perfilTotal + insumosTotal + procedimentosTotal + custoFixoTotal;
  return {
    cavalosObj, total,
    mensalidades: mensTotal, perfilNutricional: perfilTotal,
    insumosAvulsos: insumosTotal, procedimentosAvulsos: procedimentosTotal,
    custoFixoRateado: custoFixoTotal,
    propMens, propPerfil, insumosLinhas, procLinhas, cfLinhas,
    cfPorCavaloMes,
  };
};

// Versão "custo real" do perfil nutricional: usa valorCompra (com fallback p/ valorVenda).
// Sempre inclui ração, feno, óleo, suplementos e periódicos — para o haras, todo
// consumo é gasto real, independente de "incluído na mensalidade".
const calcCustoCompraPerfilMes = (cav, ref, movimentacoes, insumos) => {
  const { dias } = calcDias(cav, ref, movimentacoes);
  if (!cav.nutricao || dias === 0) return { linhas: [], total: 0, dias };
  const findIns = (id) => (insumos || []).find(i => i.id === id);
  const v = (ins) => Number(ins?.valorCompra ?? ins?.valorVenda ?? 0) || 0;
  const linhas = [];
  if (cav.nutricao.racaoId) {
    const racao = findIns(cav.nutricao.racaoId);
    const kgDia = (cav.nutricao.racaoKgManha || 0) + (cav.nutricao.racaoKgTarde || 0) + (cav.nutricao.comeAlmoco ? (cav.nutricao.racaoKgAlmoco || 0) : 0);
    if (racao && kgDia > 0) linhas.push({ nome: racao.nome, valorMes: v(racao) * kgDia * dias });
  }
  if ((cav.nutricao.fenoKgDia || 0) > 0) {
    const feno = (insumos || []).find(i => i.nome?.toLowerCase().includes('feno'));
    if (feno) linhas.push({ nome: feno.nome, valorMes: v(feno) * cav.nutricao.fenoKgDia * dias });
  }
  if (cav.nutricao.oleoMlDia > 0) {
    const oleoIns = findIns('i_oleo') || (insumos || []).find(i => i.nome?.toLowerCase().includes('óleo') || i.nome?.toLowerCase().includes('oleo'));
    if (oleoIns) linhas.push({ nome: oleoIns.nome, valorMes: v(oleoIns) * cav.nutricao.oleoMlDia * dias });
  }
  const _salKgDiaC = (Number(cav.nutricao.salKromiumGManha) || 0) + (Number(cav.nutricao.salKromiumGTarde) || 0);
  if (_salKgDiaC > 0) {
    const sal = (insumos || []).find(i => /sal/i.test(i.nome || '') && /kromium/i.test(i.nome || ''));
    if (sal) linhas.push({ nome: sal.nome, valorMes: v(sal) * _salKgDiaC * dias });
  }
  for (const s of (cav.nutricao.suplementos || [])) {
    const ins = findIns(s.insumoId);
    if (!ins) continue;
    // Entregue pelo proprietário: o dinheiro foi dele, então não é gasto
    // do haras também.
    if (_trazidoPeloDono(cav, s)) continue;
    const diasEf = calcDiasItem(cav, ref, movimentacoes, s.dataInicio, s.dataFim);
    linhas.push({ nome: ins.nome, valorMes: v(ins) * s.qtdDia * diasEf });
  }
  for (const p of (cav.nutricao.periodicos || [])) {
    const ins = findIns(p.insumoId);
    if (!ins) continue;
    if (_trazidoPeloDono(cav, p)) continue;
    const freqDias = p.frequencia === 'quinzenal' ? 14 : p.frequencia === 'semanal' ? 7 : p.frequencia === 'diario' ? 1 : p.frequencia?.startsWith('cada') ? parseInt(p.frequencia.replace('cada', '')) || 7 : 7;
    const qtdDia = p.qtd / freqDias;
    const diasEf = calcDiasItem(cav, ref, movimentacoes, p.dataInicio, p.dataFim);
    linhas.push({ nome: ins.nome + ' (per.)', valorMes: v(ins) * qtdDia * diasEf });
  }
  return { linhas, total: linhas.reduce((s, l) => s + l.valorMes, 0), dias };
};

// ─────────────────────────────────────────────────────────────
// Shared chrome
// ─────────────────────────────────────────────────────────────
const TopBar = ({ title, onBack, action, subtitle }) => (
  <div style={{
    padding: '8px 20px 14px', display: 'flex', alignItems: 'flex-start',
    gap: 12, borderBottom: '1px solid var(--line)', background: 'var(--bg)',
  }}>
    {onBack && (
      <button onClick={onBack} style={{
        width: 36, height: 36, borderRadius: 12, border: '1px solid var(--line)',
        background: 'var(--card)', display: 'grid', placeItems: 'center',
        marginTop: 2, color: 'var(--ink)',
      }}>
        <Icon name="arrow-left" size={18} />
      </button>
    )}
    <div style={{ flex: 1, minWidth: 0 }}>
      <h1 style={{
        fontFamily: 'var(--serif)', fontWeight: 400, fontSize: 26, lineHeight: 1.1,
        margin: 0, color: 'var(--ink)', letterSpacing: '-0.01em',
      }}>{title}</h1>
      {subtitle && <div style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 4 }}>{subtitle}</div>}
    </div>
    {action}
  </div>
);

const TabBarBase = ({ tabs, tab, setTab }) => (
  <div style={{
    position: 'absolute', bottom: 0, left: 0, right: 0,
    background: 'var(--bg)', borderTop: '1px solid var(--line)',
    paddingTop: 8, paddingBottom: 28,
    display: 'grid', gridTemplateColumns: `repeat(${tabs.length}, 1fr)`, gap: 0,
    zIndex: 5,
  }}>
    {tabs.map(t => (
      <button key={t.id} onClick={() => setTab(t.id)} style={{
        background: 'none', border: 'none', display: 'flex', flexDirection: 'column',
        alignItems: 'center', gap: 3, padding: '6px 0',
        color: tab === t.id ? 'var(--accent)' : 'var(--ink-3)',
        fontFamily: 'var(--sans)', fontSize: 11, fontWeight: 500,
      }}>
        <Icon name={t.icon} size={22} />
        <span>{t.label}</span>
      </button>
    ))}
  </div>
);

const TabBar = ({ tab, setTab, role = 'admin' }) => {
  const adminTabs = [
    { id: 'home', label: 'Hoje', icon: 'home' },
    { id: 'cavalos', label: 'Cavalos', icon: 'horse' },
    { id: 'partos', label: 'Veterinária', icon: 'stethoscope' },
    { id: 'cadastros', label: 'Cadastros', icon: 'package' },
    { id: 'nutricional', label: 'Nutrição', icon: 'wheat' },
    { id: 'faturas', label: 'Financeiro', icon: 'doc' },
    { id: 'equipe', label: 'Equipe', icon: 'users' },
  ];
  const vetTabs = [
    { id: 'home', label: 'Hoje', icon: 'home' },
    { id: 'cavalos', label: 'Cavalos', icon: 'horse' },
    { id: 'partos', label: 'Veterinária', icon: 'stethoscope' },
    { id: 'cadastros', label: 'Cadastros', icon: 'package' },
    { id: 'nutricional', label: 'Nutrição', icon: 'wheat' },
    { id: 'compras', label: 'Compras', icon: 'cart' },
    { id: 'equipe', label: 'Equipe', icon: 'users' },
  ];
  const tabs = role === 'vet' ? vetTabs : adminTabs;
  return <TabBarBase tabs={tabs} tab={tab} setTab={setTab} />;
};

const OperacionalTabBar = ({ tab, setTab }) => {
  const tabs = [
    { id: 'avisos', label: 'Avisos', icon: 'bell' },
    { id: 'nutricional', label: 'Nutrição', icon: 'leaf' },
    { id: 'compras', label: 'Compras', icon: 'cart' },
    { id: 'equipe', label: 'Equipe', icon: 'users' },
  ];
  return <TabBarBase tabs={tabs} tab={tab} setTab={setTab} />;
};

// Avatar for cavalos — abstract pelagem swatch with monogram
const HorseAvatar = ({ cavalo, size = 44 }) => {
  const palette = {
    'Tordilho': ['#d4d4d8', '#a1a1aa'],
    'Alazã': ['#c2410c', '#9a3412'],
    'Castanho': ['#78350f', '#5a2509'],
    'Preto': ['#1f1d1a', '#0a0908'],
    'Baia': ['#a16207', '#854d0e'],
    'Rosilha': ['#a8a29e', '#78716c'],
  };
  const [c1, c2] = palette[cavalo.pelagem] || ['#a8a29e', '#78716c'];
  return (
    <div style={{
      width: size, height: size, borderRadius: size,
      background: `linear-gradient(135deg, ${c1}, ${c2})`,
      display: 'grid', placeItems: 'center', flexShrink: 0,
      boxShadow: 'inset 0 -1px 2px rgba(0,0,0,0.15), inset 0 1px 1px rgba(255,255,255,0.15)',
      color: '#fff', fontFamily: 'var(--serif)', fontSize: size * 0.42,
      letterSpacing: '-0.02em',
    }}>
      {cavalo.nome[0]}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// Activity row — used in Home and Histórico
// ─────────────────────────────────────────────────────────────
const fmtDataHora = (dataStr, horaStr) => {
  if (!dataStr && !horaStr) return '';
  if (!dataStr) return horaStr || '';
  const hoje = new Date().toLocaleDateString('sv-SE');
  const ontem = new Date(Date.now() - 86400000).toLocaleDateString('sv-SE');
  const t = horaStr || '';
  if (dataStr === hoje) return t;
  if (dataStr === ontem) return 'Ontem ' + t;
  const d = dataStr.split('-');
  return `${d[2]}/${d[1]} ${t}`;
};
const ActivityRow = ({ a, first, currentUser, removeAtividade, insumos = [], cavalos = [] }) => {
  const cav = a.cavaloId && (cavalos.find(c => c.id === a.cavaloId) || getCavalo(a.cavaloId));
  let icon, color, title, sub;
  if (a.tipo === 'insumo') {
    const ins = insumos.find(i => i.id === a.insumoId) || getInsumo(a.insumoId);
    const cat = ins ? getCategoria(ins.categoria) : undefined;
    icon = cat?.id ? CATEGORIA_ICONS[cat.id] : 'package';
    color = cat?.cor || '#888';
    title = `${cav?.nome || a.cavaloId} · ${ins?.nome || a.insumoId}`;
    sub = `${a.qtd} ${ins?.unidade || 'un'} · ${a.usuario}`;
  } else if (a.tipo === 'entrada') {
    icon = 'plus'; color = '#3d6043';
    title = `Entrada · ${cav?.nome || a.cavaloId}`;
    sub = `${a.motivo} · ${a.usuario}`;
  } else if (a.tipo === 'saida') {
    icon = 'arrow-left'; color = '#854d0e';
    title = `Saída · ${cav?.nome || a.cavaloId}`;
    sub = `${a.motivo} · ${a.usuario}`;
  } else if (a.tipo === 'cadastro') {
    icon = 'plus'; color = '#0f766e';
    title = `Novo cavalo · ${cav?.nome || a.cavaloId}`;
    sub = `Cadastrado por ${a.usuario}`;
  } else if (a.tipo === 'aviso') {
    icon = 'bell'; color = '#7c2d12';
    title = `Aviso · ${a.autor}`;
    sub = a.texto;
  } else if (a.tipo === 'nutricao') {
    icon = 'wheat'; color = '#3d6043';
    title = `Nutrição · ${cav?.nome || ''}`;
    sub = a.texto || `Atualizado por ${a.usuario}`;
  } else if (a.tipo === 'gestacao') {
    icon = 'heart'; color = '#7c3aed';
    title = a.texto || `Acompanhamento gestacional · ${cav?.nome || ''}`;
    sub = `Por ${a.usuario}`;
  } else if (a.tipo === 'procedimento') {
    icon = 'stethoscope'; color = '#0369a1';
    const linhas = (a.texto || '').split('\n');
    title = linhas[0] || 'Procedimento';
    sub = linhas.slice(1).join('\n');
  } else if (a.tipo === 'vacinacao') {
    const ins = insumos.find(i => i.id === a.insumoId) || getInsumo(a.insumoId);
    icon = 'syringe'; color = '#1d4ed8';
    title = `Vacinação · ${cav?.nome || a.cavaloId || ''}`;
    sub = `${ins?.nome || ''}${a.motivo ? ' · ' + a.motivo : ''} · ${a.usuario || ''}`;
  } else if (a.tipo === 'vermifugacao') {
    const ins = insumos.find(i => i.id === a.insumoId) || getInsumo(a.insumoId);
    icon = 'worm'; color = '#15803d';
    title = `Vermifugação · ${cav?.nome || a.cavaloId || ''}`;
    sub = `${ins?.nome || ''}${a.motivo ? ' · ' + a.motivo : ''} · ${a.usuario || ''}`;
  } else {
    // Fallback pra tipos não mapeados — mostra o que tiver em vez de ficar em branco
    icon = 'package'; color = '#6b7280';
    title = `${cav?.nome || a.cavaloId || ''}${a.motivo ? ' · ' + a.motivo : ''}`.trim() || (a.tipo || 'Atividade');
    sub = a.texto || a.usuario || '';
  }
  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 14px',
      borderTop: first ? 'none' : '1px solid var(--line)',
    }}>
      {cav ? <HorseAvatar cavalo={cav} size={36} /> : (
        <div style={{ width: 36, height: 36, borderRadius: 36, background: color + '20', color, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <Icon name={icon} size={18} />
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 500, lineHeight: 1.3 }}>{title}</div>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1, lineHeight: 1.5, whiteSpace: 'pre-line' }}>{sub}</div>
      </div>
      <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: 6 }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{fmtDataHora(a.data, a.hora)}</div>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 2,
            fontSize: 9, color, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600,
          }}>
            <Icon name={icon} size={10} />
            <span>{a.tipo === 'insumo' ? (getCategoria((insumos.find(i => i.id === a.insumoId) || getInsumo(a.insumoId))?.categoria)?.nome || 'insumo') : a.tipo}</span>
          </div>
        </div>
        {currentUser?.role === 'admin' && removeAtividade && (
          <button onClick={() => removeAtividade(a.id)} style={{
            background: 'none', border: 'none', padding: '2px 4px', cursor: 'pointer',
            color: '#dc2626', fontSize: 16, lineHeight: 1, flexShrink: 0,
          }}>×</button>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// HOME · Resumo do dia
// ─────────────────────────────────────────────────────────────
const DIAS_SEMANA = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const MESES_HOME = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

const getSaudacao = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
};

const getDataFmt = () => {
  const d = new Date();
  return `${DIAS_SEMANA[d.getDay()]} · ${d.getDate()} de ${MESES_HOME[d.getMonth()]}`;
};

// Acordeão discreto da Home: o próprio título da seção abre e fecha, e cada
// aparelho lembra como a pessoa deixou (localStorage; sem ele, usa o padrão).
const HomeAcordeao = ({ chave, titulo, padraoAberto = false, selo = null, acao = null, padding = '20px 20px 0', children }) => {
  const storageKey = 'epona_home_aberto_' + chave;
  const [aberto, setAberto] = useState(() => {
    try {
      const v = window.localStorage.getItem(storageKey);
      return v === null ? padraoAberto : v === '1';
    } catch { return padraoAberto; }
  });
  const alternar = () => {
    const novo = !aberto;
    setAberto(novo);
    try { window.localStorage.setItem(storageKey, novo ? '1' : '0'); } catch {}
  };
  return (
    <div style={{ padding }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: aberto ? 10 : 0 }}>
        <button onClick={alternar} aria-expanded={aberto} style={{
          flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8,
          background: 'transparent', border: 'none', padding: '2px 0', margin: 0,
          cursor: 'pointer', textAlign: 'left', color: 'var(--ink)', fontFamily: 'var(--sans)',
        }}>
          <span style={{ fontFamily: 'var(--serif)', fontSize: 18, fontWeight: 400, color: 'var(--ink)', lineHeight: 1.2 }}>{titulo}</span>
          {selo}
        </button>
        {aberto && acao}
        <button onClick={alternar} aria-label={aberto ? 'Fechar' : 'Abrir'} style={{
          background: 'transparent', border: 'none', padding: 2, cursor: 'pointer',
          color: 'var(--ink-3)', display: 'grid', placeItems: 'center',
        }}>
          <span style={{ display: 'inline-flex', transform: aberto ? 'none' : 'rotate(-90deg)', transition: 'transform 0.15s' }}>
            <Icon name="chevron-down" size={16} />
          </span>
        </button>
      </div>
      {aberto && children}
    </div>
  );
};

const HomeScreen = ({ registros, setScreen, density, avisos = AVISOS, atividades = ATIVIDADES, cavalos = [], compras = [], currentUser, onSeed, removeAviso, removeAtividade, insumos = [], cronograma = null, reproducao = null }) => {
  const hojeStr = new Date().toLocaleDateString('sv-SE');
  const totalHoje = atividades.filter(a => a.data === hojeStr).length;
  const totalCavalos = cavalos.filter(c => c.presente).length;
  // Avisos "hoje" = postados hoje + urgentes/GTA pendentes não resolvidos.
  // Zera dia a dia; os urgentes/GTA continuam contando até resolver.
  const totalAvisos = avisos.filter(a =>
    a.data_entrada === hojeStr ||
    ((a.urgente || a.tipo === 'gta_pendente') && !a.resolvido)
  ).length;
  const avisosUrgentes = avisos.filter(a => a.urgente && !a.resolvido).length;
  const comprasPendentes = compras.filter(c => !c.comprado);

  const recentes = [...atividades]
    .sort((a, b) => (b.data + 'T' + b.hora).localeCompare(a.data + 'T' + a.hora))
    .slice(0, density === 'compact' ? 6 : 5);
  const ultimosAvisos = [...avisos]
    .sort((a, b) => {
      const aUrg = a.urgente && !a.resolvido ? 0 : 1;
      const bUrg = b.urgente && !b.resolvido ? 0 : 1;
      if (aUrg !== bUrg) return aUrg - bUrg;
      return ((b.data_entrada || '') + 'T' + (b.tempo || '')).localeCompare((a.data_entrada || '') + 'T' + (a.tempo || ''));
    })
    .slice(0, density === 'compact' ? 4 : 5);

  return (
    <div style={{ paddingBottom: 90 }}>
      <div style={{ padding: '12px 20px 0', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ position: 'relative', width: 28, height: 28, flexShrink: 0 }}>
          <img src="assets/logo-epona.png" style={{ width: 28, height: 28, objectFit: 'contain', display: 'block' }} alt="" />
          <GorroNatal style={{ top: -4, left: 8, width: 15, transform: 'rotate(10deg)' }} />
        </div>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 17, color: 'var(--accent)', letterSpacing: '0.04em' }}>EPONA</div>
        <div style={{ flex: 1 }} />
        <button onClick={() => setScreen('avisos')} style={{
          width: 36, height: 36, borderRadius: 12, border: '1px solid var(--line)',
          background: 'var(--card)', display: 'grid', placeItems: 'center', color: 'var(--ink-2)',
          position: 'relative',
        }}>
          <Icon name="bell" size={18} />
          {avisosUrgentes > 0 && (
            <span style={{
              position: 'absolute', top: -2, right: -2, width: 14, height: 14,
              borderRadius: 14, background: '#c0392b', color: '#fff', fontSize: 9,
              fontWeight: 700, display: 'grid', placeItems: 'center',
              border: '2px solid var(--bg)',
            }}>{avisosUrgentes}</span>
          )}
        </button>
      </div>
      <div style={{ padding: '18px 20px 8px' }}>
        <div style={{ fontSize: 13, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          {getDataFmt()}
        </div>
        <h1 style={{
          fontFamily: 'var(--serif)', fontWeight: 400, fontSize: 30, lineHeight: 1.1,
          margin: '6px 0 0', color: 'var(--ink)', letterSpacing: '-0.01em',
        }}>{getSaudacao()}, {currentUser ? currentUser.nome.split(' ')[0] : 'bem-vindo'}.</h1>
        <SaudacaoNatal style={{ marginTop: 6 }} />
      </div>

      {/* Stats */}
      <div style={{ padding: '12px 20px 0', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {[
          { label: 'Avisos hoje', value: totalAvisos, onClick: () => setScreen('avisos') },
          { label: 'Registros hoje', value: totalHoje, onClick: () => setScreen('historico') },
          { label: 'Cavalos no haras', value: totalCavalos, onClick: () => setScreen('cavalos') },
        ].map(s => (
          <button key={s.label} onClick={s.onClick} style={{
            background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
            padding: '12px 12px', textAlign: 'left', color: 'var(--ink)', cursor: 'pointer',
          }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 22, color: 'var(--ink)', letterSpacing: '-0.02em' }}>{s.value}</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 2 }}>{s.label}</div>
          </button>
        ))}
      </div>

      {/* Banner: cronograma veterinário */}
      <div style={{ padding: '12px 20px 0' }}>
        <button onClick={() => setScreen('cronogramaVet')} style={{
          width: '100%', border: 'none', cursor: 'pointer',
          background: 'linear-gradient(90deg, #0f766e 0%, #0d9488 100%)',
          color: '#fff', borderRadius: 14, padding: '12px 14px',
          display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
          boxShadow: '0 6px 16px rgba(15,118,110,0.25)',
          fontFamily: 'var(--sans)',
        }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10, background: 'rgba(255,255,255,0.18)',
            display: 'grid', placeItems: 'center', flexShrink: 0,
          }}>
            <Icon name="clock" size={18} color="#fff" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 16, lineHeight: 1.15 }}>Acompanhe as tarefas do dia</div>
            <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2 }}>Cronograma veterinário</div>
          </div>
          <span style={{ fontSize: 18, opacity: 0.85 }}>›</span>
        </button>
      </div>

      {/* CTAs de registro */}
      <div style={{ padding: '18px 20px 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <button onClick={() => setScreen('registrar')} style={{
          background: 'var(--accent)', color: 'var(--accent-ink)',
          border: 'none', borderRadius: 18, padding: '18px 16px',
          display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left',
          boxShadow: '0 8px 20px rgba(61, 96, 67, 0.18)',
        }}>
          <div style={{
            width: 40, height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.18)',
            display: 'grid', placeItems: 'center',
          }}>
            <Icon name="plus" size={22} color="#fff" />
          </div>
          <div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 17, lineHeight: 1.1 }}>Registrar insumo</div>
            <div style={{ fontSize: 11, opacity: 0.8, marginTop: 2 }}>Ração, suplemento…</div>
          </div>
        </button>
        <button onClick={() => setScreen('registrarProcedimento')} style={{
          background: '#0f766e', color: '#fff',
          border: 'none', borderRadius: 18, padding: '18px 16px',
          display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left',
          boxShadow: '0 8px 20px rgba(15, 118, 110, 0.22)',
        }}>
          <div style={{
            width: 40, height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.18)',
            display: 'grid', placeItems: 'center',
          }}>
            <Icon name="stethoscope" size={22} color="#fff" />
          </div>
          <div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 17, lineHeight: 1.1 }}>Registrar procedimento</div>
            <div style={{ fontSize: 11, opacity: 0.8, marginTop: 2 }}>Serviços veterinários…</div>
          </div>
        </button>
      </div>

      {/* Atalhos: Entrada/Saída · Avisos · Cavalos · Faturas */}
      <div style={{ padding: '10px 20px 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button onClick={() => setScreen('movimentacao')} style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
          padding: '14px 14px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', color: 'var(--ink)',
        }}>
          <div style={{
            width: 34, height: 34, borderRadius: 10, background: '#e8d8c4', color: '#854d0e',
            display: 'grid', placeItems: 'center',
          }}>
            <Icon name="truck" size={18} />
          </div>
          <div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 15, lineHeight: 1.1 }}>Entrada / Saída</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>Movimentar animal</div>
          </div>
        </button>
        <button onClick={() => setScreen('avisos')} style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
          padding: '14px 14px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', color: 'var(--ink)',
          position: 'relative',
        }}>
          <div style={{
            width: 34, height: 34, borderRadius: 10, background: 'var(--accent-soft)', color: 'var(--accent)',
            display: 'grid', placeItems: 'center',
          }}>
            <Icon name="bell" size={18} />
          </div>
          <div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 15, lineHeight: 1.1 }}>Avisos</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>{totalAvisos} no mural</div>
          </div>
        </button>
      </div>

      {/* Seed button — admin only */}
      {onSeed && currentUser?.role === 'admin' && cavalos.length === 0 && (
        <div style={{ padding: '10px 20px 0' }}>
          <button onClick={onSeed} style={{
            width: '100%', padding: '10px 16px', borderRadius: 12,
            border: '1px dashed var(--accent)', background: 'var(--accent-soft)',
            color: 'var(--accent)', fontSize: 12, fontWeight: 600, letterSpacing: '0.05em',
          }}>
            Banco vazio — Clique para popular com dados iniciais
          </button>
        </div>
      )}

      {/* Cronograma veterinário (acordeão, aberto por padrão) */}
      {cronograma && (
        <HomeAcordeao chave="cronograma" titulo="Cronograma veterinário" padraoAberto>
          {cronograma}
        </HomeAcordeao>
      )}

      {/* Kanban da reprodução do Epona Stud (espelho do Repro Team) */}
      {reproducao}

      {/* Avisos preview no Home (acordeão; o selo URGENTE aparece mesmo fechado) */}
      {ultimosAvisos.length > 0 && (
        <HomeAcordeao
          chave="mural"
          titulo="Mural de avisos"
          selo={avisosUrgentes > 0 && (
            <span style={{ fontSize: 9, padding: '1px 6px', borderRadius: 4, background: '#fef2e8', color: '#c0392b', fontWeight: 700, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
              {avisosUrgentes > 1 ? `${avisosUrgentes} URGENTES` : 'URGENTE'}
            </span>
          )}
          acao={<button onClick={() => setScreen('avisos')} style={{ background: 'transparent', border: 'none', fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>Ver tudo</button>}
        >
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            {ultimosAvisos.map((a, i) => (
              <div key={a.id} style={{
                padding: '12px 14px', borderTop: i === 0 ? 'none' : '1px solid var(--line)',
                display: 'flex', gap: 10,
              }}>
                <div style={{
                  width: 28, height: 28, borderRadius: 28, flexShrink: 0,
                  background: a.urgente ? '#fef2e8' : 'var(--soft)',
                  color: a.urgente ? '#c0392b' : 'var(--ink-2)',
                  display: 'grid', placeItems: 'center',
                  fontSize: 10, fontWeight: 700, fontFamily: 'var(--sans)',
                }}>{a.avatar}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink)' }}>{a.autor}</span>
                    <span style={{ fontSize: 10, color: 'var(--ink-3)' }}>{fmtDataHora(a.data_entrada, a.tempo)}</span>
                    {a.urgente && <span style={{ fontSize: 9, padding: '1px 6px', borderRadius: 4, background: '#fef2e8', color: '#c0392b', fontWeight: 700, letterSpacing: '0.04em' }}>URGENTE</span>}
                    {currentUser?.role === 'admin' && removeAviso && (
                      <button onClick={() => removeAviso(a.id)} style={{
                        marginLeft: 'auto', background: 'none', border: 'none', padding: 0,
                        cursor: 'pointer', color: '#dc2626', fontSize: 14, lineHeight: 1,
                      }}>×</button>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 2, lineHeight: 1.4 }}>{a.texto}</div>
                </div>
              </div>
            ))}
          </div>
        </HomeAcordeao>
      )}
      {currentUser?.role === 'admin' && (
        <div style={{ padding: '20px 20px 0' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
            <h2 style={{ fontFamily: 'var(--serif)', fontSize: 18, fontWeight: 400, margin: 0, color: 'var(--ink)' }}>Lista de Compras</h2>
            <button onClick={() => setScreen('compras')} style={{ background: 'transparent', border: 'none', fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>Ver tudo</button>
          </div>
          {comprasPendentes.length === 0 ? (
            <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '20px', textAlign: 'center', fontSize: 13, color: 'var(--ink-3)' }}>
              Nenhum item pendente.
            </div>
          ) : (
            <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
              {comprasPendentes.slice(0, 5).map((c, i) => (
                <div key={c.id} style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px',
                  borderTop: i === 0 ? 'none' : '1px solid var(--line)',
                }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: 8, border: '1.5px solid var(--line-2)',
                    display: 'grid', placeItems: 'center', flexShrink: 0,
                  }}>
                    <Icon name="cart" size={14} color="var(--ink-3)" />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)' }}>{c.nome}</div>
                    {c.quantidade && (
                      <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>{c.quantidade}</div>
                    )}
                  </div>
                </div>
              ))}
              {comprasPendentes.length > 5 && (
                <div style={{ padding: '10px 14px', textAlign: 'center', borderTop: '1px solid var(--line)' }}>
                  <button onClick={() => setScreen('compras')} style={{ background: 'transparent', border: 'none', fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                    +{comprasPendentes.length - 5} itens pendentes
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <HomeAcordeao
        chave="atividade"
        titulo="Atividade recente"
        padding="24px 20px 0"
        acao={<button onClick={() => setScreen('historico')} style={{ background: 'transparent', border: 'none', fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>Histórico</button>}
      >
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
          {recentes.length === 0 && (
            <div style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
              Sem atividade hoje ainda.
            </div>
          )}
          {recentes.map((a, i) => <ActivityRow key={a.id} a={a} first={i === 0} currentUser={currentUser} removeAtividade={removeAtividade} insumos={insumos} cavalos={cavalos} />)}
        </div>
      </HomeAcordeao>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// HISTÓRICO · Registro eterno de atividades
// ─────────────────────────────────────────────────────────────
const HistoricoScreen = ({ setScreen, atividades = ATIVIDADES, currentUser, removeAtividade, insumos = [], cavalos = [] }) => {
  const [filtro, setFiltro] = useState('todos');
  const tipos = [
    { id: 'todos', nome: 'Tudo' },
    { id: 'nutricao', nome: 'Nutrição' },
    { id: 'insumo', nome: 'Insumos' },
    { id: 'entrada', nome: 'Entradas' },
    { id: 'saida', nome: 'Saídas' },
    { id: 'cadastro', nome: 'Cadastros' },
    { id: 'aviso', nome: 'Avisos' },
  ];
  const all = [...atividades].sort((a, b) =>
    (b.data + 'T' + b.hora).localeCompare(a.data + 'T' + a.hora)
  );
  const filtered = filtro === 'todos' ? all : all.filter(a => a.tipo === filtro);
  // group by data
  const grupos = {};
  for (const a of filtered) {
    grupos[a.data] = grupos[a.data] || [];
    grupos[a.data].push(a);
  }
  const formatDia = (d) => {
    const dt = new Date(d + 'T00:00:00');
    const hoje = new Date(); hoje.setHours(0,0,0,0);
    const ontem = new Date(hoje); ontem.setDate(ontem.getDate() - 1);
    const dia = new Date(d + 'T00:00:00');
    if (dia.getTime() === hoje.getTime()) return 'Hoje';
    if (dia.getTime() === ontem.getTime()) return 'Ontem';
    return dt.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
  };

  return (
    <div style={{ paddingBottom: 90 }}>
      <TopBar title="Histórico" subtitle="Registro eterno de atividades" onBack={() => setScreen('home')} />
      <div style={{ padding: '12px 20px 4px', display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
        {tipos.map(t => (
          <button key={t.id} onClick={() => setFiltro(t.id)} style={{
            padding: '7px 12px', borderRadius: 999, fontSize: 12, fontWeight: 500,
            border: '1px solid ' + (filtro === t.id ? 'var(--accent)' : 'var(--line)'),
            background: filtro === t.id ? 'var(--accent)' : 'var(--card)',
            color: filtro === t.id ? '#fff' : 'var(--ink-2)',
            whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'var(--sans)',
          }}>{t.nome}</button>
        ))}
      </div>
      <div style={{ padding: '8px 20px 0' }}>
        {Object.keys(grupos).map(dia => (
          <div key={dia} style={{ marginBottom: 14 }}>
            <div style={{
              fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase',
              letterSpacing: '0.08em', padding: '8px 4px 6px', fontWeight: 600,
            }}>{formatDia(dia)} · {grupos[dia].length}</div>
            <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
              {grupos[dia].map((a, i) => <ActivityRow key={a.id} a={a} first={i === 0} currentUser={currentUser} removeAtividade={removeAtividade} insumos={insumos} cavalos={cavalos} />)}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>Nada por aqui.</div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// CAVALOS · Lista
// ─────────────────────────────────────────────────────────────
// Sexo como texto. Vazio volta null: o cadastro não tem sexo marcado, e
// antes a ficha caía em "Fêmea" por exclusão — o que contradizia o filtro
// de Fêmeas da lista, que (corretamente) deixa esses cavalos de fora.
const rotuloSexo = (sx) => (sx === 'M' ? 'Macho' : sx === 'F' ? 'Fêmea' : null);

const CavalosScreen = ({ setScreen, setSelected, density, cavalos = CAVALOS, setCavalos, proprietarios = PROPRIETARIOS }) => {
  const getProprietarioLocal = (id) => proprietarios.find(p => p.id === id);
  const [search, setSearch] = useState('');
  const [categoriasSelecionadas, setCategoriasSelecionadas] = useState([]);
  // Sexo é uma dimensão separada das categorias: combina com elas por E
  // (ex.: Fêmeas + Potro = potrancas), enquanto as categorias entre si
  // seguem por OU. Seleção única — tocar de novo na tag ativa desmarca.
  const [sexoFiltro, setSexoFiltro] = useState(null); // null | 'M' | 'F'

  const presentes = cavalos.filter(c => c.presente).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  const ausentes = cavalos.filter(c => !c.presente).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

  // Categorias disponíveis (com contagem dinâmica entre presentes)
  const CATEGORIAS_FILTRO = [
    'Potro ao pé', 'Potro', 'Jovem', 'Adulto', 'Gestante', 'Receptora',
    'Doadora', 'Matriz', 'Garanhão', 'Castrado',
  ];
  const cavaloEmCategoria = (c, cat) => (c.categorias || []).includes(cat) || c.categoria === cat;
  const categoriasComContagem = CATEGORIAS_FILTRO
    .map(cat => ({ cat, count: presentes.filter(c => cavaloEmCategoria(c, cat)).length }))
    .filter(x => x.count > 0);

  const matchCategoria = (c) => categoriasSelecionadas.length === 0 || categoriasSelecionadas.some(cat => cavaloEmCategoria(c, cat));
  const matchBusca = (c) => norm(c.nome).includes(norm(search)) || norm(c.baia).includes(norm(search));

  // Cavalo sem sexo informado não entra em nenhuma das duas tags.
  const matchSexo = (c) => !sexoFiltro || c.sexo === sexoFiltro;
  const sexosComContagem = [
    { s: 'M', label: 'Machos', count: presentes.filter(c => c.sexo === 'M').length },
    { s: 'F', label: 'Fêmeas', count: presentes.filter(c => c.sexo === 'F').length },
  ].filter(x => x.count > 0);

  const filteredPresentes = presentes.filter(c => matchBusca(c) && matchCategoria(c) && matchSexo(c));
  const filteredAusentes = ausentes.filter(c => matchBusca(c) && matchCategoria(c) && matchSexo(c));

  const toggleCategoria = (cat) => setCategoriasSelecionadas(prev =>
    prev.includes(cat) ? prev.filter(x => x !== cat) : [...prev, cat]
  );
  const toggleSexo = (sx) => setSexoFiltro(prev => (prev === sx ? null : sx));
  const temFiltro = categoriasSelecionadas.length > 0 || !!sexoFiltro;
  const limparFiltros = () => { setCategoriasSelecionadas([]); setSexoFiltro(null); };
  const estiloChip = (ativo) => ({
    flexShrink: 0, padding: '5px 12px', borderRadius: 16, fontSize: 11, fontWeight: 600,
    border: `1px solid ${ativo ? 'var(--accent)' : 'var(--line)'}`,
    background: ativo ? 'var(--accent)' : 'var(--card)',
    color: ativo ? '#fff' : 'var(--ink-2)',
    cursor: 'pointer', fontFamily: 'var(--sans)', whiteSpace: 'nowrap',
    display: 'flex', alignItems: 'center', gap: 5,
  });

  const renderCavalo = (c) => {
    const prop = getProprietarioLocal(c.proprietarioId);
    return (
      <button key={c.id} onClick={() => { setSelected(c.id); setScreen('cavaloDetalhe'); }} style={{
        width: '100%', background: 'var(--card)', border: '1px solid var(--line)',
        borderRadius: 14, padding: density === 'compact' ? '10px 12px' : '14px 14px',
        marginBottom: 8, display: 'flex', alignItems: 'center', gap: 12,
        textAlign: 'left', color: 'var(--ink)',
      }}>
        <HorseAvatar cavalo={c} size={density === 'compact' ? 38 : 46} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontFamily: 'var(--serif)', fontSize: density === 'compact' ? 15 : 17, color: 'var(--ink)' }}>{c.nome}</span>
            <span style={{ fontSize: 11, color: 'var(--ink-3)', fontFamily: 'var(--mono)', letterSpacing: '0.04em' }}>{c.baia}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
            {c.pelagem} · {c.categoria} · {c.idade || idade(c.nascimento)}
          </div>
          {density !== 'compact' && (
            <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 4 }}>
              {prop?.nome || 'Sem proprietário'}
            </div>
          )}
        </div>
        <Icon name="chevron-right" size={16} color="var(--ink-3)" />
      </button>
    );
  };

  return (
    <div style={{ paddingBottom: 90 }}>
      <TopBar title="Cavalos" subtitle={`${presentes.length} no haras`} action={
        <button onClick={() => setScreen('addCavalo')} style={{
          width: 36, height: 36, borderRadius: 12, border: '1px solid var(--line)',
          background: 'var(--card)', display: 'grid', placeItems: 'center', color: 'var(--ink-2)',
          cursor: 'pointer',
        }}>
          <Icon name="plus" size={18} />
        </button>
      } />
      <div style={{ padding: '12px 20px 0' }}>
        <div style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12,
          padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <Icon name="search" size={16} color="var(--ink-3)" />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Buscar nome ou baia"
            style={{
              flex: 1, border: 'none', outline: 'none', background: 'transparent',
              fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)',
            }}
          />
        </div>
      </div>

      {/* Chips de filtro: sexo (seleção única) + categorias (múltipla) */}
      {(sexosComContagem.length > 0 || categoriasComContagem.length > 0) && (
        <div style={{ padding: '10px 20px 0', display: 'flex', gap: 6, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {temFiltro && (
            <button onClick={limparFiltros} style={{
              flexShrink: 0, padding: '5px 10px', borderRadius: 16, fontSize: 11, fontWeight: 600,
              border: '1px solid var(--line)', background: 'var(--soft)', color: 'var(--ink-3)',
              cursor: 'pointer', fontFamily: 'var(--sans)', whiteSpace: 'nowrap',
            }}>× Limpar</button>
          )}
          {sexosComContagem.map(({ s: sx, label, count }) => {
            const ativo = sexoFiltro === sx;
            return (
              <button key={sx} onClick={() => toggleSexo(sx)} style={estiloChip(ativo)}>
                {ativo && <span style={{ fontSize: 10 }}>✓</span>}
                {label} <span style={{ opacity: 0.7, fontSize: 10 }}>({count})</span>
              </button>
            );
          })}
          {sexosComContagem.length > 0 && categoriasComContagem.length > 0 && (
            <div style={{ flexShrink: 0, width: 1, alignSelf: 'stretch', margin: '2px 2px', background: 'var(--line)' }} />
          )}
          {categoriasComContagem.map(({ cat, count }) => {
            const ativo = categoriasSelecionadas.includes(cat);
            return (
              <button key={cat} onClick={() => toggleCategoria(cat)} style={estiloChip(ativo)}>
                {ativo && <span style={{ fontSize: 10 }}>✓</span>}
                {cat} <span style={{ opacity: 0.7, fontSize: 10 }}>({count})</span>
              </button>
            );
          })}
        </div>
      )}

      <div style={{ padding: '12px 20px 0' }}>
        {filteredPresentes.length > 0 && (
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600, padding: '4px 4px 8px' }}>
            No haras · {filteredPresentes.length}
          </div>
        )}
        {filteredPresentes.map(renderCavalo)}
        {filteredAusentes.length > 0 && (
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600, padding: '16px 4px 8px', borderTop: '1px solid var(--line)', marginTop: 8 }}>
            Fora do haras · {filteredAusentes.length}
          </div>
        )}
        {filteredAusentes.map(renderCavalo)}
        {filteredPresentes.length === 0 && filteredAusentes.length === 0 && (
          <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>Nenhum cavalo encontrado.</div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// CAVALO DETALHE
// ─────────────────────────────────────────────────────────────
const CavaloDetalheScreen = ({ id, setScreen, registros, procedimentos = [], servicos = SERVICOS, setSelected, cavalos = CAVALOS, updateCavalo, deleteCavalo, proprietarios = PROPRIETARIOS, deleteRegistro, updateRegistro, deleteProcedimento, insumos, partos = [] }) => {
  const c = cavalos.find(cav => cav.id === id) || getCavalo(id);
  const getProprietarioLocal = (id) => proprietarios.find(p => p.id === id);
  const props = (c.proprietarioIds || [c.proprietarioId]).map(id => getProprietarioLocal(id) || { nome: 'Sem proprietário' });
  // Registros e procedimentos agrupados por mês, com navegação ‹ mês ›
  const mesKeyDe = (data) => data ? data.slice(0, 7) : 'sem-data';
  const ordenaMeses = (arr) => arr.sort((a, b) => {
    if (a === 'sem-data') return 1;
    if (b === 'sem-data') return -1;
    return b.localeCompare(a);
  });
  const regsCavalo = registros.filter(r => r.cavaloId === id);
  const procsCavalo = procedimentos.filter(p => p.cavaloId === id);
  const mesesReg = ordenaMeses([...new Set(regsCavalo.map(r => mesKeyDe(r.data)))]);
  const mesesProc = ordenaMeses([...new Set(procsCavalo.map(p => mesKeyDe(p.data)))]);
  const [mesRegIdx, setMesRegIdx] = useState(0);
  const [mesProcIdx, setMesProcIdx] = useState(0);
  const mesRegSel = mesesReg[Math.min(mesRegIdx, Math.max(0, mesesReg.length - 1))];
  const mesProcSel = mesesProc[Math.min(mesProcIdx, Math.max(0, mesesProc.length - 1))];
  const ordDesc = (a, b) => ((b.data || '') + (b.hora || '')).localeCompare((a.data || '') + (a.hora || ''));
  const meusRegistros = regsCavalo.filter(r => mesKeyDe(r.data) === mesRegSel).sort(ordDesc);
  const meusProcedimentos = procsCavalo.filter(p => mesKeyDe(p.data) === mesProcSel).sort(ordDesc);
  const fmtMesLabel = (k) => {
    if (k === 'sem-data') return 'Sem data';
    const nome = new Date(parseInt(k.slice(0, 4)), parseInt(k.slice(5, 7)) - 1, 15).toLocaleDateString('pt-BR', { month: 'long' });
    return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${k.slice(0, 4)}`;
  };
  const fmtDia = (d) => { if (!d) return null; const [a, m, dd] = d.split('-'); return `${dd}/${m}/${a.slice(2)}`; };
  const [editRegQtd, setEditRegQtd] = useState(null);
  const racao = c.nutricao && ((insumos || []).find(i => i.id === c.nutricao.racaoId) || getInsumo(c.nutricao.racaoId));
  const consumoDia = consumoDiarioCavalo(c.id, insumos);

  return (
    <div style={{ paddingBottom: 110 }}>
      <TopBar 
        title={c.nome} 
        subtitle={`${c.baia || 'Sem local'} · ${rotuloSexo(c.sexo) || 'Sexo não informado'}`} 
        onBack={() => setScreen('cavalos')}
        action={
          <div style={{ display: 'flex', gap: 8 }}>
            {updateCavalo && (
              <button onClick={() => { setSelected(id); setScreen('editarCavalo'); }} style={{
                width: 36, height: 36, borderRadius: 12, border: '1px solid var(--line)',
                background: 'var(--card)', display: 'grid', placeItems: 'center', color: 'var(--ink)',
              }}>
                <Icon name="pencil" size={18} />
              </button>
            )}
            {deleteCavalo && (
              <button onClick={() => {
                if (window.confirm(`Deseja excluir ${c.nome}? Esta ação não pode ser desfeita.`)) {
                  deleteCavalo(id);
                  setScreen('cavalos');
                }
              }} style={{
                width: 36, height: 36, borderRadius: 12, border: '1px solid var(--line)',
                background: '#fee2e2', display: 'grid', placeItems: 'center', color: '#dc2626',
              }}>
                <Icon name="trash" size={18} />
              </button>
            )}
          </div>
        } 
      />

      <div style={{ padding: '14px 20px 0' }}>
        <div style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16,
          padding: '16px', display: 'flex', alignItems: 'center', gap: 14,
        }}>
          <HorseAvatar cavalo={c} size={64} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{c.categoria}</div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 18, marginTop: 2, color: 'var(--ink)' }}>{c.pelagem}</div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 2 }}>{c.idade || idade(c.nascimento)}</div>
          </div>
        </div>
      </div>

      <div style={{ padding: '12px 20px 0' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
          <DetailRow label="Proprietário(s)" value={props.map(p => p.nome).join(', ')} />
          <DetailRow label="Mensalidade" value={formatBRL(c.mensalidade)} />
          <DetailRow label="Sexo" value={rotuloSexo(c.sexo) || 'Não informado'} />
          <DetailRow label="Idade" value={c.idade || idade(c.nascimento)} />
          <DetailRow label="Nascimento" value={c.nascimento ? new Date(c.nascimento + 'T12:00:00').toLocaleDateString('pt-BR') : '—'} />
          {c.obs && <DetailRow label="Observações" value={c.obs} />}
        </div>
      </div>

      {/* Histórico gestacional: partos, abortos e natimortos. Depois de um
          aborto a égua sai da lista de gestantes — é aqui que o registro
          continua visível (e pode ser desfeito, se foi engano). */}
      {(c.historicoGestacional || []).length > 0 && (
        <div style={{ padding: '20px 20px 0' }}>
          <HistoricoGestacional c={c} partos={partos} cavalos={cavalos} insumos={insumos || []} proprietarios={proprietarios} setScreen={setScreen} setSelected={setSelected} updateCavalo={updateCavalo} />
        </div>
      )}

      {/* Plano nutricional */}
      <div style={{ padding: '20px 20px 0' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ fontFamily: 'var(--serif)', fontSize: 17, fontWeight: 400, margin: 0, color: 'var(--ink)' }}>Plano nutricional</h2>
          <span style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>por dia</span>
        </div>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
          {racao && (() => {
            const n = c.nutricao || {};
            const manha = n.racaoKgManha ?? (n.racaoKgDia ? n.racaoKgDia / 2 : 0);
            const tarde = n.racaoKgTarde ?? (n.racaoKgDia ? n.racaoKgDia / 2 : 0);
            const total = n.racaoKgDia ?? (manha + tarde);
            return (
              <>
                <NutritionRow
                  icon="package" color="#a16207"
                  nome={racao.nome}
                  qtd={`${total} kg/dia (🌅${manha}kg + 🌇${tarde}kg${n.comeAlmoco ? ` + 🍽️${n.racaoKgAlmoco ?? 0}kg` : ''})`}
                  valor="incluso na mensalidade" first
                />
              </>
            );
          })()}
          {c.nutricao && c.nutricao.oleoMlDia > 0 && (
            <NutritionRow
              icon="package" color="#b45309"
              nome="Óleo de soja" qtd={`${c.nutricao.oleoMlDia} ml`}
              valor={formatBRL(c.nutricao.oleoMlDia * (getInsumo('i_oleo')?.valorVenda ?? 0)) + ' / dia'}
            />
          )}
          {(() => {
            const salDia = (Number(c.nutricao?.salKromiumGManha) || 0) + (Number(c.nutricao?.salKromiumGTarde) || 0);
            if (salDia <= 0) return null;
            const salIns = (insumos || []).find(i => /sal/i.test(i.nome || '') && /kromium/i.test(i.nome || ''));
            return (
              <NutritionRow
                icon="package" color="#525b76"
                nome={salIns?.nome || 'Sal Kromium'} qtd={`${salDia} g (🌅${c.nutricao.salKromiumGManha || 0}g + 🌇${c.nutricao.salKromiumGTarde || 0}g)`}
                valor={salIns ? formatBRL(salDia * (salIns.valorVenda || 0)) + ' / dia' : 'incluso na mensalidade'}
              />
            );
          })()}
          {(c.nutricao?.suplementos || []).map(s => {
            const ins = (insumos || []).find(i => i.id === s.insumoId) || getInsumo(s.insumoId);
            if (!ins) return null;
            return (
              <NutritionRow key={s.insumoId}
                icon="suplemento" color="#7c2d12"
                nome={ins.nome} qtd={`${s.qtdDia} ${ins.unidade}`}
                valor={formatBRL(s.qtdDia * ins.valorVenda) + ' / dia'}
              />
            );
          })}
          {(!racao && consumoDia.length === 0) && (
            <div style={{ padding: 18, fontSize: 12, color: 'var(--ink-3)', textAlign: 'center' }}>Sem plano cadastrado.</div>
          )}
          <div style={{
            display: 'flex', justifyContent: 'space-between', padding: '12px 14px',
            borderTop: '1px solid var(--line)', background: 'var(--soft)',
            fontFamily: 'var(--sans)',
          }}>
            <span style={{ fontSize: 12, color: 'var(--ink-2)' }}>Custo extra/dia (óleo + suplementos)</span>
            <span style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>
              {formatBRL(consumoDia.reduce((s, l) => s + l.valorDia, 0))}
            </span>
          </div>
        </div>
      </div>

      {/* Registros avulsos por mês */}
      <div style={{ padding: '20px 20px 0' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ fontFamily: 'var(--serif)', fontSize: 17, fontWeight: 400, margin: 0, color: 'var(--ink)' }}>Insumos avulsos</h2>
          <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{meusRegistros.length} registro{meusRegistros.length !== 1 ? 's' : ''} no mês</span>
        </div>
        <MesNavegador meses={mesesReg} idx={mesRegIdx} setIdx={setMesRegIdx} fmtMesLabel={fmtMesLabel} />
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
          {meusRegistros.length === 0 && (
            <div style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
              {mesesReg.length === 0 ? 'Nenhum insumo avulso registrado.' : 'Sem registros neste mês.'}
            </div>
          )}
          {meusRegistros.map((r, i) => {
            const ins = (insumos || []).find(x => x.id === r.insumoId) || getInsumo(r.insumoId);
            if (!ins) return null;
            const cat = getCategoria(ins.categoria) || { cor: '#888', id: 'outro' };
            const editing = editRegQtd === r.id;
            return (
              <div key={r.id} style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px',
                borderTop: i === 0 ? 'none' : '1px solid var(--line)',
              }}>
                <div style={{
                  width: 32, height: 32, borderRadius: 10, display: 'grid', placeItems: 'center',
                  background: cat.cor + '15', color: cat.cor,
                }}>
                  <Icon name={CATEGORIA_ICONS[cat.id]} size={16} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 500 }}>{ins.nome}</div>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>
                    {fmtDia(r.data) && <span style={{ fontWeight: 700, color: 'var(--ink-2)' }}>{fmtDia(r.data)}</span>}
                    {fmtDia(r.data) && ' · '}{r.hora} ·
                    {editing ? (
                      // Grava só ao sair do campo/Enter (antes gravava a cada tecla:
                      // apagar "1" e digitar "3" salvava 0.5 e depois 0.53).
                      <input type="number" min="0" step="0.5" defaultValue={r.qtd} autoFocus
                        onBlur={e => { const q = parseFloat(String(e.target.value).replace(',', '.')); if (q > 0 && q !== r.qtd) updateRegistro(r.id, { qtd: q }); setEditRegQtd(null); }}
                        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditRegQtd(null); }}
                        style={{ width: 50, border: '1px solid var(--line)', borderRadius: 4, padding: '2px 4px', fontSize: 11, textAlign: 'center', marginLeft: 4 }}
                      />
                    ) : (
                      <span onClick={() => { if (deleteRegistro) setEditRegQtd(r.id); }} style={{ cursor: deleteRegistro ? 'pointer' : 'default' }}> {r.qtd} {ins.unidade}</span>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 13, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>
                  {formatBRL((ins.valorVenda ?? 0) * r.qtd)}
                </div>
                {deleteRegistro && (
                  <>
                    <button onClick={() => setEditRegQtd(editing ? null : r.id)} style={{
                      background: 'none', border: 'none', color: 'var(--accent)', fontSize: 14, cursor: 'pointer', padding: 4,
                      opacity: editing ? 0.5 : 1,
                    }}>
                      <Icon name="pencil" size={14} />
                    </button>
                    <button onClick={() => { if (window.confirm(`Remover ${ins.nome}?`)) deleteRegistro(r.id); }} style={{
                      background: 'none', border: 'none', color: '#dc2626', fontSize: 14, cursor: 'pointer', padding: 4,
                    }}>✕</button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Procedimentos por mês */}
      {procsCavalo.length > 0 && (
        <div style={{ padding: '20px 20px 0' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
            <h2 style={{ fontFamily: 'var(--serif)', fontSize: 17, fontWeight: 400, margin: 0, color: 'var(--ink)' }}>Registro Veterinário</h2>
            <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{meusProcedimentos.length} registro{meusProcedimentos.length !== 1 ? 's' : ''} no mês</span>
          </div>
          <MesNavegador meses={mesesProc} idx={mesProcIdx} setIdx={setMesProcIdx} fmtMesLabel={fmtMesLabel} />
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            {meusProcedimentos.length === 0 && (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>Sem procedimentos neste mês.</div>
            )}
            {meusProcedimentos.map((p, i) => {
              const sv = servicos.find(s => s.id === p.servicoId);
              const cat = CATEGORIAS_SERVICOS.find(c => c.id === sv?.categoria);
              return (
                <div key={p.id} style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px',
                  borderTop: i === 0 ? 'none' : '1px solid var(--line)',
                }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: 10, display: 'grid', placeItems: 'center',
                    background: (cat?.cor || '#888') + '15', color: cat?.cor || '#888',
                  }}>
                    <Icon name="stethoscope" size={16} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 500 }}>{sv?.nome || NOMES_SERVICOS_INTERNOS[p.servicoId] || 'Procedimento'}</div>
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>
                      {fmtDia(p.data) && <span style={{ fontWeight: 700, color: 'var(--ink-2)' }}>{fmtDia(p.data)} · </span>}
                      {p.hora}{p.laboratorio ? ` · ${p.laboratorio}` : ''} · total {formatBRL(p.total || 0)}
                    </div>
                    {p.motoboy?.ativo && (
                      <div style={{ fontSize: 11, color: '#1e40af', marginTop: 1 }}>
                        Motoboy: {p.motoboy.nome || '—'} ({formatBRL(p.motoboy.valor || 0)})
                      </div>
                    )}
                    {p.tubosSelecionados?.length > 0 && (
                      <div style={{ fontSize: 11, color: '#7c3aed', marginTop: 2, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {p.tubosSelecionados.map(tId => {
                          const nome = TUBOS_CORES[tId]?.nome || tId.replace('i_tubo_', '').replace('i_swab_', '').replace('_', ' ');
                          return <span key={tId} style={{ background: '#7c3aed12', padding: '1px 7px', borderRadius: 6 }}>{nome}</span>;
                        })}
                      </div>
                    )}
                    {p.examesSelecionados?.length > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                        {p.examesSelecionados.map((e, i) => (
                          <span key={e.id || i}>{e.nome}{i < p.examesSelecionados.length - 1 ? ', ' : ''}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  {deleteProcedimento && (
                    <button onClick={() => { if (window.confirm(`Remover ${sv?.nome || 'procedimento'}?`)) deleteProcedimento(p.id); }} style={{
                      background: 'none', border: 'none', color: '#dc2626', fontSize: 14, cursor: 'pointer', padding: 4,
                    }}>✕</button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick action */}
      <div style={{ padding: '20px 20px 0' }}>
        {/* Sem updateCavalo (proprietário) não há lançamento por aqui */}
        {updateCavalo && (
        <button onClick={() => { setSelected(id); setScreen('registrar'); }} style={{
          width: '100%', background: 'var(--accent)', color: 'var(--accent-ink)',
          border: 'none', borderRadius: 14, padding: '14px',
          fontFamily: 'var(--sans)', fontSize: 15, fontWeight: 600,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        }}>
          <Icon name="plus" size={18} color="#fff" />
          Registrar insumo p/ {c.nome.split(' ')[0]}
        </button>
        )}
      </div>
    </div>
  );
};

// Navegação horizontal ‹ mês › (idx 0 = mês mais recente)
const MesNavegador = ({ meses, idx, setIdx, fmtMesLabel }) => {
  if (meses.length === 0) return null;
  const i = Math.min(idx, meses.length - 1);
  const btnSt = (disabled) => ({
    background: 'none', border: 'none', fontSize: 20, padding: '2px 14px', lineHeight: 1,
    color: disabled ? 'var(--ink-3)' : 'var(--accent)', opacity: disabled ? 0.35 : 1,
    cursor: disabled ? 'default' : 'pointer', fontFamily: 'var(--sans)',
  });
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      background: 'var(--soft)', border: '1px solid var(--line)', borderRadius: 10,
      padding: '5px 6px', marginBottom: 10,
    }}>
      <button onClick={() => setIdx(Math.min(i + 1, meses.length - 1))} disabled={i >= meses.length - 1} style={btnSt(i >= meses.length - 1)}>‹</button>
      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', fontFamily: 'var(--sans)' }}>
        {fmtMesLabel(meses[i])}
      </span>
      <button onClick={() => setIdx(Math.max(i - 1, 0))} disabled={i <= 0} style={btnSt(i <= 0)}>›</button>
    </div>
  );
};

const DetailRow = ({ label, value }) => (
  <div style={{
    display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
    padding: '12px 14px', borderTop: '1px solid var(--line)',
    ...(label === 'Proprietário' ? { borderTop: 'none' } : {}),
  }}>
    <span style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span>
    <span style={{ fontSize: 13, color: 'var(--ink)', textAlign: 'right', maxWidth: '60%' }}>{value}</span>
  </div>
);

const NutritionRow = ({ icon, color, nome, qtd, valor, first }) => (
  <div style={{
    display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
    borderTop: first ? 'none' : '1px solid var(--line)',
  }}>
    <div style={{
      width: 32, height: 32, borderRadius: 10, display: 'grid', placeItems: 'center',
      background: color + '15', color,
    }}>
      <Icon name={icon} size={16} />
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 500 }}>{nome}</div>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1, fontFamily: 'var(--mono)' }}>{qtd} / dia</div>
    </div>
    <div style={{ fontSize: 11, color: 'var(--ink-2)', textAlign: 'right', maxWidth: 120 }}>{valor}</div>
  </div>
);

// ─────────────────────────────────────────────────────────────
// CADASTROS hub
// ─────────────────────────────────────────────────────────────
const CadastrosScreen = ({ setScreen, currentUser, cavalosCount = 0, proprietariosCount = 0, insumosCount = 0, servicosCount = 0, insumosPropCount = 0 }) => {
  const items = [
    { id: 'cadProprietarios', label: 'Proprietários', count: proprietariosCount, icon: 'users' },
    { id: 'cadCavalos', label: 'Cavalos', count: cavalosCount, icon: 'horse' },
    { id: 'cadInsumos', label: 'Insumos', count: insumosCount, icon: 'package' },
    { id: 'insumosProprietario', label: 'Insumos de proprietários', count: insumosPropCount, icon: 'package', sub: 'Trazidos pelo dono — não cobrados' },
    { id: 'cadServicos', label: 'Serviços', count: servicosCount, icon: 'stethoscope' },
    { id: 'cadMensalidades', label: 'Mensalidades', count: cavalosCount, icon: 'calendar' },
    { id: 'cadEmpresa', label: 'Dados da empresa', count: null, icon: 'building', sub: 'Endereço, pagamento e fatura' },
    ...(currentUser?.role === 'admin' ? [
      { id: 'funcionarios', label: 'Funcionários', count: null, icon: 'user', sub: 'Equipe e escalas' },
      { id: 'cadVetsExternos', label: 'Epona Repro Team', count: null, icon: 'stethoscope', sub: 'Vets externos (login separado)' },
    ] : []),
  ];
  return (
    <div style={{ paddingBottom: 90 }}>
      <TopBar title="Cadastros" subtitle="Gerencie os dados base do haras" />
      <div style={{ padding: '14px 20px 0' }}>
        {items.map(it => (
          <button key={it.id} onClick={() => setScreen(it.id)} style={{
            width: '100%', background: 'var(--card)', border: '1px solid var(--line)',
            borderRadius: 14, padding: '16px', marginBottom: 8,
            display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', color: 'var(--ink)',
          }}>
            <div style={{
              width: 42, height: 42, borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent)',
              display: 'grid', placeItems: 'center',
            }}>
              <Icon name={it.icon} size={20} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 17, color: 'var(--ink)' }}>{it.label}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
                {it.sub ?? (it.count !== null ? `${it.count} cadastrados` : 'Equipe e escalas')}
              </div>
            </div>
            <Icon name="chevron-right" size={16} color="var(--ink-3)" />
          </button>
        ))}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// CADASTRO · Proprietários
// ─────────────────────────────────────────────────────────────
// Barra de busca reutilizável — usada nas telas de cadastro e faturas.
// Estilo consistente com o resto do app (card + borda).
const SearchBar = ({ value, onChange, placeholder = 'Buscar…' }) => (
  <div style={{
    display: 'flex', alignItems: 'center', gap: 10,
    background: 'var(--card)', border: '1px solid var(--line)',
    borderRadius: 12, padding: '9px 14px',
  }}>
    <Icon name="search" size={16} color="var(--ink-3)" />
    <input
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      style={{
        flex: 1, border: 'none', outline: 'none', background: 'transparent',
        fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)',
      }}
    />
    {value && (
      <button onClick={() => onChange('')} style={{
        background: 'none', border: 'none', padding: 0, cursor: 'pointer',
        color: 'var(--ink-3)', fontSize: 16, lineHeight: 1,
      }}>×</button>
    )}
  </div>
);

const CadProprietariosScreen = ({ setScreen, setSelected, proprietarios = PROPRIETARIOS, cavalos = CAVALOS, addProprietario, deleteProprietario }) => {
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [busca, setBusca] = useState('');
  const getCavalosDoProprietario = (propId) => cavalos.filter(c => (c.proprietarioIds || []).includes(propId) || c.proprietarioId === propId);

  const handleCreateProprietario = () => {
    if (!addProprietario) return;
    const newId = addProprietario('Novo proprietário');
    setSelected(newId);
    setScreen('proprietarioDetalhe');
  };

  const handleEditProprietario = (id) => {
    setSelected(id);
    setScreen('proprietarioDetalhe');
  };

  // Ordem alfabética + filtro por busca (nome ou CPF ou email).
  const lista = [...proprietarios]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(p => {
      const q = busca.trim();
      if (!q) return true;
      const alvo = `${p.nome || ''} ${p.nomeCompleto || ''} ${p.email || ''} ${p.cpf || ''} ${p.telefone || ''}`;
      return norm(alvo).includes(norm(q));
    });

  return (
    <div style={{ paddingBottom: 90 }}>
      <TopBar title="Proprietários" onBack={() => setScreen('cadastros')} action={
        <button onClick={handleCreateProprietario} style={{
          width: 36, height: 36, borderRadius: 12, background: 'var(--accent)',
          display: 'grid', placeItems: 'center', border: 'none', cursor: 'pointer',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      } />
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar por nome, CPF, email…" />
      </div>
      <div style={{ padding: '12px 20px 0' }}>
        {lista.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nenhum proprietário encontrado.' : 'Nenhum proprietário cadastrado.'}
          </div>
        )}
        {lista.map(p => {
          const ownedCavalos = getCavalosDoProprietario(p.id);
          return (
            <div key={p.id} style={{
              background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
              padding: '14px', marginBottom: 8,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: 40, background: 'var(--accent-soft)',
                  display: 'grid', placeItems: 'center',
                  fontFamily: 'var(--serif)', color: 'var(--accent)', fontSize: 16,
                }}>
                  {p.nome.split(' ').map(n => n[0]).slice(0, 2).join('')}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{p.nome}</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
                    {ownedCavalos.length} cavalo{ownedCavalos.length !== 1 ? 's' : ''} · {p.telefone || 'Sem telefone'}
                  </div>
                </div>
                <button onClick={() => handleEditProprietario(p.id)} style={{
                  width: 32, height: 32, borderRadius: 10, border: '1px solid var(--line)',
                  background: 'transparent', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', cursor: 'pointer',
                }}>
                  <Icon name="edit" size={14} />
                </button>
                {deleteProprietario && (
                  <button onClick={() => setConfirmDelete(p)} style={{
                    width: 32, height: 32, borderRadius: 10, border: '1px solid #dc262630',
                    background: 'transparent', display: 'grid', placeItems: 'center', color: '#dc2626', cursor: 'pointer',
                  }}>
                    <Icon name="trash" size={14} />
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, paddingLeft: 52 }}>
                {ownedCavalos.length > 0 ? ownedCavalos.map(cav => (
                  <span key={cav.id} style={{
                    fontSize: 11, padding: '3px 8px', borderRadius: 6,
                    background: 'var(--soft)', color: 'var(--ink-2)',
                  }}>{cav.nome} · {formatBRL(cav.mensalidade)}</span>
                )) : (
                  <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>Nenhum cavalo cadastrado.</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {confirmDelete && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: 'var(--bg)', borderRadius: 16, padding: 24, margin: 20, maxWidth: 360, width: '100%' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink)', marginBottom: 8 }}>Excluir proprietário?</div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)', marginBottom: 16, lineHeight: 1.4 }}>
              Tem certeza que deseja excluir <strong>{confirmDelete.nome}</strong>?{getCavalosDoProprietario(confirmDelete.id).length > 0 ? ` Ele será removido de ${getCavalosDoProprietario(confirmDelete.id).length} cavalo(s).` : ''}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setConfirmDelete(null)} style={{
                flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--line)',
                background: 'var(--card)', fontSize: 13, fontWeight: 600, color: 'var(--ink)', cursor: 'pointer',
              }}>Cancelar</button>
              <button onClick={() => { deleteProprietario(confirmDelete.id); setConfirmDelete(null); }} style={{
                flex: 1, padding: '10px', borderRadius: 10, border: 'none',
                background: '#dc2626', fontSize: 13, fontWeight: 600, color: '#fff', cursor: 'pointer',
              }}>Excluir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// CADASTRO · Insumos
// ─────────────────────────────────────────────────────────────
const CadInsumosScreen = ({ setScreen, setSelected, insumos = [], addInsumo, updateInsumo }) => {
  const [filtro, setFiltro] = useState('all');
  const [busca, setBusca] = useState('');
  const cats = [{ id: 'all', nome: 'Todos', cor: '#3d6043' }, ...CATEGORIAS_INSUMOS];
  // Dedup por nome — remove duplicatas visuais (herança do sistema
  // antigo com workspace repro/haras). Editar/excluir opera no item
  // visível (com melhor score).
  const insumosDedup = dedupPorNome(insumos);
  const filtered = (filtro === 'all' ? insumosDedup : insumosDedup.filter(i => i.categoria === filtro))
    .filter(i => !busca.trim() || norm(i.nome).includes(norm(busca.trim())))
    .slice()
    .sort((a, b) => (a.nome||'').localeCompare(b.nome||'', 'pt'));

  return (
    <div style={{ paddingBottom: 90 }}>
      <TopBar title="Insumos" onBack={() => setScreen('cadastros')} action={
        <button onClick={() => setScreen('addInsumo')} style={{
          width: 36, height: 36, borderRadius: 12, background: 'var(--accent)',
          display: 'grid', placeItems: 'center', border: 'none',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      } />
      <div style={{
        padding: '12px 20px 4px', display: 'flex', gap: 6,
        overflowX: 'auto', scrollbarWidth: 'none',
      }}>
        {cats.map(c => (
          <button key={c.id} onClick={() => setFiltro(c.id)} style={{
            padding: '7px 12px', borderRadius: 999, fontSize: 12, fontWeight: 500,
            border: '1px solid ' + (filtro === c.id ? c.cor : 'var(--line)'),
            background: filtro === c.id ? c.cor : 'var(--card)',
            color: filtro === c.id ? '#fff' : 'var(--ink-2)',
            whiteSpace: 'nowrap', flexShrink: 0,
            fontFamily: 'var(--sans)',
          }}>{c.nome}</button>
        ))}
      </div>
      <div style={{ padding: '8px 20px 4px' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar insumo…" />
      </div>
      <div style={{ padding: '8px 20px 0' }}>
        {filtered.map(i => {
          const cat = getCategoria(i.categoria);
          const temDescartaveis = i.descartaveis?.length > 0;
          return (
            <button key={i.id} onClick={() => { setSelected(i.id); setScreen('editarInsumo'); }} style={{
              width: '100%', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
              padding: '12px 14px', marginBottom: 6,
              display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: 'var(--ink)',
            }}>
              <div style={{
                width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center',
                background: (cat?.cor || '#888') + '15', color: cat?.cor || '#888',
              }}>
                <Icon name={CATEGORIA_ICONS[cat?.id] || 'package'} size={18} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 14, color: 'var(--ink)', fontWeight: 500 }}>{i.nome}</div>
                  {i.injetavel && (
                    <span style={{
                      fontSize: 9, padding: '2px 6px', borderRadius: 4,
                      background: '#fef2e8', color: '#c0392b', fontWeight: 700, letterSpacing: '0.06em',
                    }}>INJETÁVEL</span>
                  )}
                  {temDescartaveis && !i.injetavel && (
                    <span style={{
                      fontSize: 9, padding: '2px 6px', borderRadius: 4,
                      background: '#f0f4ff', color: '#3b4fc3', fontWeight: 700, letterSpacing: '0.06em',
                    }}>+{i.descartaveis.length} DESC.</span>
                  )}
                </div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>
                  por {i.unidade}
                  {i.fornecedor && <span style={{ marginLeft: 6 }}>· {i.fornecedor}</span>}
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>
                  {formatBRL(i.valorVenda ?? i.valor ?? 0)}
                </div>
                {i.markup > 0 && (
                  <div style={{ fontSize: 10, color: 'var(--ink-3)' }}>+{i.markup}% markup</div>
                )}
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && (
          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
            Nenhum insumo nesta categoria.
          </div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// CADASTRO · Mensalidades (por cavalo)
// ─────────────────────────────────────────────────────────────
const CadMensalidadesScreen = ({ setScreen, cavalos = CAVALOS }) => {
  const [busca, setBusca] = useState('');
  const lista = [...cavalos]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(c => {
      const q = busca.trim();
      if (!q) return true;
      return norm(`${c.nome || ''} ${c.baia || ''} ${c.categoria || ''}`).includes(norm(q));
    });
  return (
    <div style={{ paddingBottom: 90 }}>
      <TopBar title="Mensalidades" onBack={() => setScreen('cadastros')} subtitle="Valor por cavalo" />
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar cavalo…" />
      </div>
      <div style={{ padding: '14px 20px 0' }}>
        <div style={{
          background: 'var(--accent-soft)', border: '1px solid #b8c8b0', borderRadius: 12,
          padding: '12px 14px', marginBottom: 12, fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.5,
        }}>
          A mensalidade <strong style={{ color: 'var(--ink)' }}>já inclui Nutrição Base (ração, feno, sal mineral)</strong>. Óleo, suplementos e insumos avulsos são cobrados à parte.
        </div>
        {lista.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nenhum cavalo encontrado.' : 'Nenhum cavalo cadastrado.'}
          </div>
        )}
        {lista.map(c => (
          <div key={c.id} style={{
            background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
            padding: '12px', marginBottom: 6,
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <HorseAvatar cavalo={c} size={40} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{c.nome}</div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                {c.categoria} · {c.baia}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink)', letterSpacing: '-0.01em' }}>{formatBRL(c.mensalidade)}</div>
              <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>por mês</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// CADASTRO · Cavalos (placeholder simples)
// ─────────────────────────────────────────────────────────────
const CadCavalosScreen = ({ setScreen, setSelected, cavalos = CAVALOS, deleteCavalo, proprietarios = PROPRIETARIOS }) => {
  const [busca, setBusca] = useState('');
  const getProprietarioLocal = (id) => proprietarios.find(p => p.id === id);
  // Ordem alfabética + filtro (nome, baia, categoria, proprietário)
  const filtrarEordenar = (arr) => [...arr]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(c => {
      const q = busca.trim();
      if (!q) return true;
      const prop = getProprietarioLocal(c.proprietarioId);
      const alvo = `${c.nome || ''} ${c.baia || ''} ${c.categoria || ''} ${prop?.nome || ''}`;
      return norm(alvo).includes(norm(q));
    });
  const presentes = filtrarEordenar(cavalos.filter(c => c.presente));
  const ausentes = filtrarEordenar(cavalos.filter(c => !c.presente));
  const renderCavalo = (c) => {
    const prop = getProprietarioLocal(c.proprietarioId);
    return (
      <div key={c.id} style={{
        background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
        padding: '12px', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 12,
        textAlign: 'left', color: 'var(--ink)',
      }}>
        <button onClick={() => { setSelected(c.id); setScreen('cavaloDetalhe'); }} style={{
          flex: 1, background: 'none', border: 'none', display: 'flex', alignItems: 'center', gap: 12,
          textAlign: 'left', color: 'var(--ink)', cursor: 'pointer', padding: 0,
        }}>
          <HorseAvatar cavalo={c} size={40} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{c.nome}</span>
              <span style={{ fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-3)' }}>{c.baia}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{prop.nome} · {c.categoria}</div>
          </div>
          <Icon name="chevron-right" size={16} color="var(--ink-3)" />
        </button>
        {deleteCavalo && (
          <button 
            onClick={() => { 
              if (window.confirm(`Deseja excluir ${c.nome}?`)) {
                deleteCavalo(c.id);
              }
            }}
            style={{
              width: 36, height: 36, borderRadius: 10, border: '1px solid var(--line)',
              background: '#fee2e2', display: 'grid', placeItems: 'center', color: '#dc2626',
              cursor: 'pointer',
            }}
          >
            <Icon name="trash" size={16} />
          </button>
        )}
      </div>
    );
  };
  return (
    <div style={{ paddingBottom: 90 }}>
    <TopBar title="Cadastro de cavalos" onBack={() => setScreen('cadastros')} action={
      <button onClick={() => setScreen('addCavalo')} style={{
        width: 36, height: 36, borderRadius: 12, background: 'var(--accent)',
        display: 'grid', placeItems: 'center', border: 'none', cursor: 'pointer',
      }}>
        <Icon name="plus" size={18} color="#fff" />
      </button>
    } />
    <div style={{ padding: '12px 20px 0'}}>
      <SearchBar value={busca} onChange={setBusca} placeholder="Buscar por nome, baia, proprietário…" />
    </div>
    <div style={{ padding: '12px 20px 0'}}>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600, padding: '4px 4px 8px' }}>
        No haras · {presentes.length}
      </div>
      {presentes.map(renderCavalo)}
      {ausentes.length > 0 && (
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600, padding: '16px 4px 8px', borderTop: '1px solid var(--line)', marginTop: 8 }}>
          Fora do haras · {ausentes.length}
        </div>
      )}
      {ausentes.map(renderCavalo)}
    </div>
  </div>
  );
};

// ─────────────────────────────────────────────────────────────
// EDITAR CAVALO
// ─────────────────────────────────────────────────────────────
const EditarCavaloScreen = ({ id, setScreen, cavalos = CAVALOS, updateCavalo, deleteCavalo, proprietarios = PROPRIETARIOS, addAviso, addAtividade, currentUser, insumos: insumosProp = INSUMOS }) => {
  const c = cavalos.find(cav => cav.id === id) || getCavalo(id);
  const getProprietarioLocal = (pid) => proprietarios.find(p => p.id === pid);
  const prop = getProprietarioLocal(c.proprietarioId);

  const [nome, setNome] = useState(c.nome);
  const [baia, setBaia] = useState(c.baia);
  const [piquete, setPiquete] = useState(c.piquete || c.baia || '');
  const existingLocais = useMemo(() => {
    const vals = new Set();
    cavalos.forEach(cv => { if (cv.baia) vals.add(cv.baia); if (cv.piquete) vals.add(cv.piquete); });
    return [...vals].sort((a, b) => a.localeCompare(b, 'pt'));
  }, [cavalos]);
  const [mensalidade, setMensalidade] = useState(Number.isFinite(Number(c.mensalidade)) ? c.mensalidade : 0);
  const [pagarOCusto, setPagarOCusto] = useState(!!c.pagarOCusto);
  const [obs, setObs] = useState(c.obs || '');
  const [sexo, setSexo] = useState(c.sexo || '');
  const [pelagem, setPelagem] = useState(c.pelagem || 'Tordilho');
  const pelagenOptions = ['Tordilho', 'Alazã', 'Castanho', 'Preto', 'Baia', 'Rosilha'];
  const [dataEntrada, setDataEntrada] = useState(c.dataEntrada || '');
  const [nascimento, setNascimento] = useState(c.nascimento || '');
  const [selectedProprietarios, setSelectedProprietarios] = useState(c.proprietarioIds || (c.proprietarioId ? [c.proprietarioId] : []));
  const [showPropSelector, setShowPropSelector] = useState(false);
  const [propSearch, setPropSearch] = useState('');
  // Histórico de transferências de proprietário
  const [historicoProps, setHistoricoProps] = useState(c.historicoProprietarios || []);
  const [showTransferirForm, setShowTransferirForm] = useState(false);
  const [transferData, setTransferData] = useState(new Date().toLocaleDateString('sv-SE'));
  const [transferProps, setTransferProps] = useState([]);
  const [transferPropSearch, setTransferPropSearch] = useState('');
  const sortedProprietarios = [...proprietarios].sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  const filteredProprietarios = propSearch.trim()
    ? sortedProprietarios.filter(p => norm(p.nome).includes(norm(propSearch)))
    : sortedProprietarios;
  const [categorias, setCategorias] = useState(new Set(c.categorias || (c.categoria ? [c.categoria] : [])));
  const [dataCobricao, setDataCobricao] = useState(c.gestacao?.dataCobricao || c.dataCobertura || '');
  const [pai, setPai] = useState(c.gestacao?.pai || '');
  const [mae, setMae] = useState(c.gestacao?.mae || '');
  const [maeId, setMaeId] = useState(c.maeId || '');
  const [dataDesmame, setDataDesmame] = useState(c.dataDesmame || '');
  const isGestante = categorias.has('Gestante');
  const isReceptora = categorias.has('Receptora');
  const isPotroAoPe = categorias.has('Potro ao pé');
  const possiveisMaes = cavalos
    .filter(cav => cav.id !== c.id && cav.sexo === 'F')
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  const handleToggleCategoria = cat => setCategorias(prev => {
    const next = new Set(prev);
    if (next.has(cat)) next.delete(cat); else next.add(cat);
    return next;
  });
  const [savedMessage, setSavedMessage] = useState(false);

  // Nutritional state
  const [racaoId, setRacaoId] = useState(c.nutricao?.racaoId || 'i2');
  // Rações do cadastro de insumos (categoria Rações), em ordem alfabética.
  const racoes = insumosProp.filter(i => i.categoria === 'racao').sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'));
  const fallbackMeio = c.nutricao?.racaoKgDia ? c.nutricao.racaoKgDia / 2 : 2;
  const [racaoKgManha, setRacaoKgManha] = useState(String(c.nutricao?.racaoKgManha ?? fallbackMeio));
  const [racaoKgTarde, setRacaoKgTarde] = useState(String(c.nutricao?.racaoKgTarde ?? fallbackMeio));
  const [comeAlmoco, setComeAlmoco] = useState(c.nutricao?.comeAlmoco || false);
  const [racaoKgAlmoco, setRacaoKgAlmoco] = useState(String(c.nutricao?.racaoKgAlmoco ?? 0));
  const [oleoMlManha, setOleoMlManha] = useState(String(c.nutricao?.oleoMlManha ?? (c.nutricao?.oleoMlDia ? c.nutricao.oleoMlDia / 2 : 0)));
  const [oleoMlTarde, setOleoMlTarde] = useState(String(c.nutricao?.oleoMlTarde ?? (c.nutricao?.oleoMlDia ? c.nutricao.oleoMlDia / 2 : 0)));
  const [fenoKgDia, setFenoKgDia] = useState(String(c.nutricao?.fenoKgDia ?? 0));
  // ── Sal Kromium — virou nutrição base (ex-suplemento). Migração dos cadastros antigos:
  //    se o cavalo ainda tem um item em suplementos cujo nome bate "sal/kromium",
  //    aproveita a qtdDia, dividida pela metade entre manhã e tarde.
  const _salKromiumIns = (insumosProp || []).find(i => /sal/i.test(i.nome || '') && /kromium/i.test(i.nome || ''));
  const _legacySal = (c.nutricao?.suplementos || []).find(s => _salKromiumIns && s.insumoId === _salKromiumIns.id);
  const _legacySalDia = _legacySal ? (Number(_legacySal.qtdDia) || 0) : 0;
  const [salKromiumGManha, setSalKromiumGManha] = useState(
    String(c.nutricao?.salKromiumGManha ?? (_legacySalDia / 2))
  );
  const [salKromiumGTarde, setSalKromiumGTarde] = useState(
    String(c.nutricao?.salKromiumGTarde ?? (_legacySalDia / 2))
  );
  // Esconde o Sal Kromium da lista de suplementos no form (passou a ser nutrição base).
  const [suplementos, setSuplementos] = useState(
    (c.nutricao?.suplementos || []).filter(s => !_salKromiumIns || s.insumoId !== _salKromiumIns.id)
  );
  const [periodicos, setPeriodicos] = useState(c.nutricao?.periodicos || []);
  // Refs sincronizados com o state — garantem que handleSave sempre leia o
  // valor mais recente mesmo se o usuário clicar Adicionar/Remover e Salvar
  // no mesmo tick (antes do React re-renderizar) — o Save otherwise pegava a
  // closure antiga e persistia sem o item recém-adicionado.
  const suplementosRef = useRef(suplementos);
  suplementosRef.current = suplementos;
  const periodicosRef = useRef(periodicos);
  periodicosRef.current = periodicos;
  const [novoPerInsumoId, setNovoPerInsumoId] = useState('');
  const [novoPerQtd, setNovoPerQtd] = useState('');
  const [novoPerFreq, setNovoPerFreq] = useState('semanal');
  const [novoPerDia, setNovoPerDia] = useState(1);
  const [novoPerTurno, setNovoPerTurno] = useState('manha');
  const [novoPerDataInicio, setNovoPerDataInicio] = useState('');
  const [novoPerDataFim, setNovoPerDataFim] = useState('');
  const [showPerForm, setShowPerForm] = useState(false);
  const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const FREQ_OPTIONS = [
    { value: 'diario', label: 'Diário' },
    { value: 'cada2', label: 'Cada 2 dias' },
    { value: 'cada3', label: 'Cada 3 dias' },
    { value: 'cada4', label: 'Cada 4 dias' },
    { value: 'cada5', label: 'Cada 5 dias' },
    { value: 'cada6', label: 'Cada 6 dias' },
    { value: 'semanal', label: 'Semanal' },
    { value: 'quinzenal', label: 'Quinzenal' },
  ];
  const TURNO_OPTIONS = [
    { value: 'manha', label: '🌅 Manhã' },
    { value: 'tarde', label: '🌇 Tarde' },
    { value: 'ambos', label: 'Ambos' },
  ];

  // Helpers para atualizar suplementos/periodicos sincronizando o ref + state.
  // Sempre operar em cima do ref (não do state em closure) — evita race quando
  // o usuário faz add + salvar antes do React re-renderizar.
  const setSupList = (next) => { suplementosRef.current = next; setSuplementos(next); };
  const setPerList = (next) => { periodicosRef.current = next; setPeriodicos(next); };

  const handleAddSuplemento = (insumoId) => {
    if (suplementosRef.current.find(s => s.insumoId === insumoId)) return;
    setSupList([...suplementosRef.current, { insumoId, qtdDia: 1, manha: true, tarde: false }]);
  };
  const handleRemoveSuplemento = (insumoId) => setSupList(suplementosRef.current.filter(s => s.insumoId !== insumoId));
  const handleUpdateSuplementoQtd = (insumoId, qtd) =>
    setSupList(suplementosRef.current.map(s => s.insumoId === insumoId ? { ...s, qtdDia: parseFloat(qtd) || 1 } : s));
  const handleToggleSupTurno = (insumoId, turno) =>
    setSupList(suplementosRef.current.map(s => s.insumoId === insumoId ? { ...s, [turno]: !s[turno] } : s));
  const handleUpdateSuplementoDatas = (insumoId, field, value) =>
    setSupList(suplementosRef.current.map(s => s.insumoId === insumoId ? { ...s, [field]: value || undefined } : s));

  const handleAddPeriodico = () => {
    const qtdNum = parseFloat(String(novoPerQtd).replace(',', '.'));
    if (!novoPerInsumoId || !Number.isFinite(qtdNum) || qtdNum <= 0) return;
    if (novoPerDataInicio && novoPerDataFim && novoPerDataFim < novoPerDataInicio) return;
    const entry = {
      insumoId: novoPerInsumoId,
      qtd: qtdNum,
      frequencia: novoPerFreq,
      diaSemana: novoPerDia,
      turno: novoPerTurno,
    };
    if (novoPerDataInicio) entry.dataInicio = novoPerDataInicio;
    if (novoPerDataFim) entry.dataFim = novoPerDataFim;
    setPerList([...periodicosRef.current, entry]);
    setNovoPerInsumoId('');
    setNovoPerQtd('');
    setNovoPerDataInicio('');
    setNovoPerDataFim('');
    setShowPerForm(false);
  };
  const handleRemovePeriodico = (idx) => setPerList(periodicosRef.current.filter((_, i) => i !== idx));

  const handleSave = () => {
    const manha = parseFloat(racaoKgManha) || 0;
    const tarde = parseFloat(racaoKgTarde) || 0;
    const almoco = comeAlmoco ? (parseFloat(racaoKgAlmoco) || 0) : 0;
    const newNutricao = {
      racaoId,
      racaoKgManha: manha, racaoKgTarde: tarde,
      racaoKgDia: manha + tarde + almoco,
      comeAlmoco, racaoKgAlmoco: almoco,
      oleoMlManha: parseFloat(oleoMlManha) || 0,
      oleoMlTarde: parseFloat(oleoMlTarde) || 0,
      oleoMlDia: (parseFloat(oleoMlManha) || 0) + (parseFloat(oleoMlTarde) || 0),
      salKromiumGManha: parseFloat(salKromiumGManha) || 0,
      salKromiumGTarde: parseFloat(salKromiumGTarde) || 0,
      fenoKgDia: parseFloat(fenoKgDia) || 0,
      // Lê dos refs — garante o valor mais recente mesmo se o usuário clicar
      // Adicionar/Remover periódico e depois Salvar antes do React re-renderizar.
      suplementos: suplementosRef.current,
      periodicos: periodicosRef.current,
      ...(c.nutricao?.racaoBlock ? { racaoBlock: c.nutricao.racaoBlock } : {}),
    };
    const nutricaoChanged = JSON.stringify(c.nutricao || {}) !== JSON.stringify(newNutricao);

    // gestação: sempre presente no payload — null quando o cavalo não é gestante,
    // para que o DB limpe a gestação anterior em vez de mantê-la fantasma.
    const gestacaoUpdate = isGestante
      ? { gestacao: { ...(c.gestacao || {}), dataCobricao, pai, ...(isReceptora ? { mae } : {}) } }
      : { gestacao: null };
    let categoriasArr = Array.from(categorias);
    // Desmame já ocorrido: deixa de ser "Potro ao pé" e passa a "Potro".
    // (A cobrança usa a data do desmame, não a categoria.)
    if (dataDesmame && dataDesmame <= new Date().toLocaleDateString('sv-SE') && categoriasArr.includes('Potro ao pé')) {
      categoriasArr = categoriasArr.filter(x => x !== 'Potro ao pé');
      if (!categoriasArr.includes('Potro')) categoriasArr.unshift('Potro');
    }
    // Mensalidade: aceita decimais. String vazia trata como 0 explicitamente
    // (não cai no fallback do valor antigo) — isso permite zerar mensalidade.
    let safeMens;
    const mensStr = String(mensalidade ?? '').trim().replace(',', '.');
    if (mensStr === '') safeMens = 0;
    else {
      const parsed = parseFloat(mensStr);
      safeMens = Number.isFinite(parsed) && parsed >= 0 ? parsed : (Number.isFinite(Number(c.mensalidade)) ? Number(c.mensalidade) : 0);
    }
    // Com histórico de titularidade, a fatura segue o histórico (não o
    // seletor). Trocar os proprietários direto aqui era ignorado na cobrança;
    // agora é tratado como correção do período vigente (a transferência com
    // data continua sendo feita pelo botão de transferência).
    let historicoFinal = historicoProps;
    if (historicoProps.length > 0 && selectedProprietarios.length > 0) {
      const ult = historicoProps[historicoProps.length - 1];
      const mesmo = [...(ult.proprietarioIds || [])].sort().join('|') === [...selectedProprietarios].sort().join('|');
      if (!mesmo) historicoFinal = [...historicoProps.slice(0, -1), { ...ult, proprietarioIds: [...selectedProprietarios] }];
    }
    updateCavalo(id, { nome, baia, piquete: baia, mensalidade: pagarOCusto ? 0 : safeMens, obs, sexo, pelagem, dataEntrada, nascimento: nascimento || null, proprietarioId: selectedProprietarios[0] || c.proprietarioId, proprietarioIds: selectedProprietarios, historicoProprietarios: historicoFinal, categoria: categoriasArr[0] || '', categorias: categoriasArr, maeId: (isPotroAoPe || dataDesmame) ? (maeId || null) : null, ...(dataDesmame !== (c.dataDesmame || '') ? { dataDesmame: dataDesmame || null } : {}), pagarOCusto, ...gestacaoUpdate, nutricao: newNutricao });

    if (nutricaoChanged && addAtividade) {
      const racaoNome = insumosProp.find(i => i.id === racaoId)?.nome || racaoId;
      const autor = currentUser?.nome || 'Sistema';
      const supNomes = suplementos.map(s => insumosProp.find(i => i.id === s.insumoId)?.nome || s.insumoId).join(', ');
      const hoje = new Date(); const mes = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');
      const data = hoje.toLocaleDateString('sv-SE');
      const text = `🍽️ Plano nutricional de ${c.nome} atualizado:
${racaoNome} — Manhã ${manha}kg + Tarde ${tarde}kg${comeAlmoco ? ` + Almoço ${almoco}kg` : ''}${parseFloat(oleoMlManha) > 0 || parseFloat(oleoMlTarde) > 0 ? `
Óleo ${(parseFloat(oleoMlManha) || 0) + (parseFloat(oleoMlTarde) || 0)}ml/dia` : ''}${supNomes ? `
Suplementos: ${supNomes}` : ''}`;
      const hora = new Date().toTimeString().slice(0, 5);
      addAtividade({
        id: 'at_' + Date.now(), tipo: 'nutricao',
        cavaloId: c.id, usuario: autor,
        texto: text,
        data, hora, mes,
      });
      if (addAviso) {
        addAviso({
          id: 'nut_' + Date.now(),
          autor,
          avatar: '🍽️',
          tempo: hora,
          texto: `${c.nome} · ${racaoNome} — Manhã ${manha}kg + Tarde ${tarde}kg${comeAlmoco ? ` + Almoço ${almoco}kg` : ''}${parseFloat(oleoMlManha) > 0 || parseFloat(oleoMlTarde) > 0 ? `, óleo ${(parseFloat(oleoMlManha) || 0) + (parseFloat(oleoMlTarde) || 0)}ml/dia` : ''}${supNomes ? `, suplementos: ${supNomes}` : ''}`,
          urgente: false,
          tipo: 'nutricao',
          cavaloId: c.id,
          data_entrada: data,
        });
      }
    }

    setSavedMessage(true);
    setTimeout(() => { setSavedMessage(false); setScreen('cavaloDetalhe'); }, 1200);
  };

  const handleDelete = () => {
    if (window.confirm(`Deseja excluir ${c.nome}? Esta ação não pode ser desfeita.`)) {
      deleteCavalo(id);
      setScreen('cadastros');
    }
  };

  return (
    <div style={{ paddingBottom: 110 }}>
      <TopBar title="Editar cavalo" onBack={() => setScreen('cavaloDetalhe')} />

      <div style={{ padding: '14px 20px 0' }}>
        <div style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16,
          padding: '16px', display: 'flex', alignItems: 'center', gap: 14,
        }}>
          <HorseAvatar cavalo={c} size={64} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{c.categoria}</div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 18, marginTop: 2, color: 'var(--ink)' }}>{c.pelagem}</div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 2 }}>{c.idade || idade(c.nascimento)}</div>
          </div>
        </div>
      </div>

      <div style={{ padding: '12px 20px 0' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
          <FormField label="Nome do cavalo">
            <input
              value={nome}
              onChange={e => setNome(e.target.value)}
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            />
          </FormField>
          <div style={{ borderTop: '1px solid var(--line)' }}>
            <FormField label="Baia / Piquete">
              <input
                value={baia}
                onChange={e => { setBaia(e.target.value); setPiquete(e.target.value); }}
                list="locais-list"
                placeholder="Ex: A-04, Piquete 3…"
                style={{
                  width: '100%', border: 'none', outline: 'none', background: 'transparent',
                  fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                }}
              />
              <datalist id="locais-list">
                {existingLocais.map(v => <option key={v} value={v} />)}
              </datalist>
          </FormField>
        </div>
        </div>

        {/* Insumos Periódicos */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Insumos periódicos">
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 8, lineHeight: 1.4 }}>
              Suplementos/rações administrados semanal ou quinzenalmente. O valor é rateado no faturamento.
            </div>
            {periodicos.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                {periodicos.map((p, idx) => {
                  const ins = insumosProp.find(i => i.id === p.insumoId);
                  const fmtData = (d) => d ? d.split('-').reverse().join('/') : null;
                  return (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
                      <div style={{ flex: 1 }}>
                        <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{ins?.nome || p.insumoId}</span>
                        <span style={{ color: 'var(--ink-2)', marginLeft: 6 }}>{p.qtd}{ins?.unidade ? ` ${ins.unidade}` : ''} · {FREQ_OPTIONS.find(f => f.value === p.frequencia)?.label}{p.frequencia === 'diario' || p.frequencia?.startsWith('cada') ? '' : ` · ${DIAS_SEMANA[p.diaSemana]}`} · {TURNO_OPTIONS.find(t => t.value === p.turno)?.label}</span>
                        {(p.dataInicio || p.dataFim) && (
                          <span style={{ display: 'block', fontSize: 11, color: 'var(--accent)', marginTop: 1 }}>
                            📅 {fmtData(p.dataInicio) || 'início'} → {fmtData(p.dataFim) || 'sem fim'}
                          </span>
                        )}
                      </div>
                      <button onClick={() => handleRemovePeriodico(idx)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', fontSize: 16, padding: 0 }}>×</button>
                    </div>
                  );
                })}
              </div>
            )}
            {!showPerForm ? (
              <button onClick={() => setShowPerForm(true)} style={{
                width: '100%', background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px dashed var(--accent)',
                borderRadius: 8, padding: '8px', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
              }}>
                + Adicionar insumo periódico
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <select value={novoPerInsumoId} onChange={e => setNovoPerInsumoId(e.target.value)} style={{
                  width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px',
                  fontSize: 13, color: 'var(--ink)', background: 'var(--bg)', fontFamily: 'var(--sans)', outline: 'none',
                }}>
                  <option value="">Selecionar insumo…</option>
                  {insumosProp.filter(i => i.categoria === 'suplemento' || i.categoria === 'medicamento' || i.categoria === 'racao').map(i => (
                    <option key={i.id} value={i.id}>{i.nome}</option>
                  ))}
                </select>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input type="number" step="0.1" value={novoPerQtd} onChange={e => setNovoPerQtd(e.target.value)}
                    placeholder="Dose"
                    style={{ flex: 1, border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 13, color: 'var(--ink)', background: 'var(--bg)', fontFamily: 'var(--sans)', outline: 'none' }} />
                  {novoPerInsumoId && (() => { const i = insumosProp.find(x => x.id === novoPerInsumoId); return <span style={{ fontSize: 11, color: 'var(--ink-3)', alignSelf: 'center' }}>{i?.unidade || 'un'}</span>; })()}
                  <select value={novoPerFreq} onChange={e => setNovoPerFreq(e.target.value)} style={{
                    border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px',
                    fontSize: 13, color: 'var(--ink)', background: 'var(--bg)', fontFamily: 'var(--sans)', outline: 'none',
                  }}>
                    {FREQ_OPTIONS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select value={novoPerDia} onChange={e => setNovoPerDia(Number(e.target.value))} style={{
                    flex: 1, border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px',
                    fontSize: 13, color: 'var(--ink)', background: 'var(--bg)', fontFamily: 'var(--sans)', outline: 'none',
                  }}>
                    {DIAS_SEMANA.map((d, i) => <option key={i} value={i}>{d}</option>)}
                  </select>
                  <select value={novoPerTurno} onChange={e => setNovoPerTurno(e.target.value)} style={{
                    flex: 1, border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px',
                    fontSize: 13, color: 'var(--ink)', background: 'var(--bg)', fontFamily: 'var(--sans)', outline: 'none',
                  }}>
                    {TURNO_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 3 }}>Data início (opc.)</div>
                    <input type="date" value={novoPerDataInicio} onChange={e => setNovoPerDataInicio(e.target.value)}
                      style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 13, color: 'var(--ink)', background: 'var(--bg)', fontFamily: 'var(--sans)', outline: 'none' }} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 3 }}>Data fim (opc.)</div>
                    <input type="date" value={novoPerDataFim} onChange={e => setNovoPerDataFim(e.target.value)}
                      style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 13, color: 'var(--ink)', background: 'var(--bg)', fontFamily: 'var(--sans)', outline: 'none' }} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={handleAddPeriodico} disabled={!novoPerInsumoId || !novoPerQtd || parseFloat(novoPerQtd) <= 0} style={{
                    flex: 1, background: !novoPerInsumoId || !novoPerQtd || parseFloat(novoPerQtd) <= 0 ? 'var(--ink-1)' : 'var(--accent)', color: '#fff', border: 'none', borderRadius: 8,
                    padding: '8px', fontSize: 13, fontWeight: 600, cursor: !novoPerInsumoId || !novoPerQtd || parseFloat(novoPerQtd) <= 0 ? 'not-allowed' : 'pointer', fontFamily: 'var(--sans)',
                  }}>Adicionar</button>
                  <button onClick={() => { setShowPerForm(false); setNovoPerDataInicio(''); setNovoPerDataFim(''); }} style={{
                    background: 'none', border: '1px solid var(--line)', borderRadius: 8,
                    padding: '8px 16px', fontSize: 13, color: 'var(--ink-3)', cursor: 'pointer', fontFamily: 'var(--sans)',
                  }}>Cancelar</button>
                </div>
              </div>
            )}
          </FormField>
        </div>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <div style={{ borderTop: '1px solid var(--line)' }}>
            <FormField label={pagarOCusto ? 'Mensalidade (R$) — desativada (paga o custo)' : 'Mensalidade (R$)'}>
              <input
                type="number"
                value={pagarOCusto ? 0 : mensalidade}
                disabled={pagarOCusto}
                onChange={e => setMensalidade(e.target.value)}
                style={{
                  width: '100%', border: 'none', outline: 'none', background: 'transparent',
                  fontSize: 15, color: pagarOCusto ? 'var(--ink-3)' : 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                  textDecoration: pagarOCusto ? 'line-through' : 'none',
                }}
              />
            </FormField>
          </div>
          <div style={{ borderTop: '1px solid var(--line)', padding: '12px 14px' }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
              <input type="checkbox" checked={pagarOCusto} onChange={e => setPagarOCusto(e.target.checked)} style={{ width: 18, height: 18, cursor: 'pointer', marginTop: 2, flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>💼 Pagar o custo (sem mensalidade fixa)</div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 3, lineHeight: 1.4 }}>
                  Em vez de cobrar mensalidade, a fatura inclui o consumo integral de insumos (ração, feno, sal mineral, óleo, suplementos) pelo valor de venda + a parte do custo fixo rateado. Para parceiros que arcam com o custo real.
                </div>
              </div>
            </label>
          </div>
          <div style={{ borderTop: '1px solid var(--line)' }}>
            <FormField label="Observações">
              <textarea
                value={obs}
                onChange={e => setObs(e.target.value)}
                style={{
                  width: '100%', border: 'none', outline: 'none', background: 'transparent',
                  fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                  minHeight: 60, resize: 'none',
                }}
              />
            </FormField>
          </div>
        </div>
      </div>

      {/* Proprietários */}
      <div style={{ padding: '0 20px', marginTop: 12 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, marginBottom: 10 }}>
          Proprietário(s)
        </div>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Proprietário(s)">
            {!showPropSelector ? (
              <button onClick={() => setShowPropSelector(true)} style={{
                width: '100%', background: 'transparent', border: 'none', cursor: 'pointer',
                textAlign: 'left', color: selectedProprietarios.length === 0 ? 'var(--ink-3)' : 'var(--ink)',
                fontSize: 15, padding: 0,
              }}>
                {selectedProprietarios.length === 0 
                  ? 'Toque para selecionar...' 
                  : sortedProprietarios.filter(p => selectedProprietarios.includes(p.id)).map(p => p.nome).join(', ')}
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                <input
                  type="text"
                  placeholder="Buscar proprietário..."
                  value={propSearch}
                  onChange={e => setPropSearch(e.target.value)}
                  style={{
                    width: '100%', border: 'none', outline: 'none', background: 'transparent',
                    fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)',
                    padding: '8px 0', borderBottom: '1px solid var(--line)', marginBottom: 8,
                  }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
                {filteredProprietarios.map(p => (
                  <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, color: 'var(--ink)' }}>
                    <input
                      type="checkbox"
                      checked={selectedProprietarios.includes(p.id)}
                      onChange={() => {
                        const next = selectedProprietarios.includes(p.id)
                          ? selectedProprietarios.filter(x => x !== p.id)
                          : [...selectedProprietarios, p.id];
                        setSelectedProprietarios(next);
                      }}
                      style={{ cursor: 'pointer' }}
                    />
                    {p.nome}
                  </label>
                ))}
                </div>
                <button onClick={() => { setShowPropSelector(false); setPropSearch(''); }} style={{
                  background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 10,
                  padding: '8px', fontSize: 13, fontWeight: 600, marginTop: 4, cursor: 'pointer',
                }}>
                  Pronto
                </button>
              </div>
            )}
          </FormField>

          {/* Botão transferir + histórico */}
          <div style={{ borderTop: '1px solid var(--line)', padding: '12px 14px' }}>
            {!showTransferirForm ? (
              <button onClick={() => {
                setShowTransferirForm(true);
                setTransferData(new Date().toLocaleDateString('sv-SE'));
                setTransferProps([]);
              }} style={{
                width: '100%', background: 'transparent', border: '1px dashed var(--accent)',
                color: 'var(--accent)', borderRadius: 10, padding: '10px 12px',
                fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
              }}>
                ↪ Transferir para novo proprietário
              </button>
            ) : (
              <div style={{ background: 'var(--soft)', border: '1px solid var(--line)', borderRadius: 10, padding: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700, marginBottom: 8 }}>
                  Transferir para novo proprietário
                </div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 10, lineHeight: 1.4 }}>
                  A partir da data escolhida, o novo dono passa a ser cobrado. A mensalidade do mês é rateada pelos dias.
                </div>
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4, fontWeight: 600 }}>Data efetiva</div>
                  <input type="date" value={transferData} onChange={e => setTransferData(e.target.value)} style={{
                    width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)',
                    background: 'var(--bg)', fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
                  }} />
                </div>
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4, fontWeight: 600 }}>Novo(s) proprietário(s)</div>
                  <input type="text" placeholder="Buscar…" value={transferPropSearch}
                    onChange={e => setTransferPropSearch(e.target.value)} style={{
                    width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)',
                    background: 'var(--bg)', fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
                    marginBottom: 6,
                  }} />
                  <div style={{ maxHeight: 140, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--bg)', padding: 6 }}>
                    {sortedProprietarios
                      .filter(p => !transferPropSearch.trim() || norm(p.nome).includes(norm(transferPropSearch)))
                      .map(p => (
                        <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13, color: 'var(--ink)', padding: '4px 4px' }}>
                          <input type="checkbox" checked={transferProps.includes(p.id)}
                            onChange={() => setTransferProps(prev => prev.includes(p.id) ? prev.filter(x => x !== p.id) : [...prev, p.id])} />
                          {p.nome}
                        </label>
                      ))}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => setShowTransferirForm(false)} style={{
                    flex: 1, padding: '9px', borderRadius: 8, border: '1px solid var(--line)',
                    background: 'var(--card)', color: 'var(--ink-2)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
                  }}>Cancelar</button>
                  <button onClick={() => {
                    if (!transferData || transferProps.length === 0) return;
                    let novoHist = [...historicoProps];
                    if (novoHist.length === 0) {
                      const dataInicioAtual = c.dataEntrada || '1900-01-01';
                      novoHist.push({ proprietarioIds: selectedProprietarios, dataInicio: dataInicioAtual });
                    }
                    // Rejeita transferência com data anterior ou igual à última entrada
                    // do histórico — o rateio de fatura depende da ordem cronológica.
                    const ultimaData = novoHist.reduce((m, h) => (h.dataInicio > m ? h.dataInicio : m), '');
                    if (transferData <= ultimaData) {
                      window.alert(`A data da transferência (${transferData}) precisa ser posterior à última transferência registrada (${ultimaData}).`);
                      return;
                    }
                    novoHist.push({ proprietarioIds: transferProps, dataInicio: transferData });
                    novoHist.sort((a, b) => (a.dataInicio || '').localeCompare(b.dataInicio || ''));
                    setHistoricoProps(novoHist);
                    setSelectedProprietarios(transferProps);
                    setShowTransferirForm(false);
                  }} disabled={!transferData || transferProps.length === 0} style={{
                    flex: 2, padding: '9px', borderRadius: 8, border: 'none',
                    background: 'var(--accent)', color: '#fff', fontSize: 12, fontWeight: 700,
                    cursor: (transferData && transferProps.length > 0) ? 'pointer' : 'default',
                    opacity: (transferData && transferProps.length > 0) ? 1 : 0.5, fontFamily: 'var(--sans)',
                  }}>Registrar transferência</button>
                </div>
              </div>
            )}
            {historicoProps.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, marginBottom: 6 }}>Histórico</div>
                {historicoProps.map((h, i) => {
                  const nomes = (h.proprietarioIds || []).map(id => proprietarios.find(p => p.id === id)?.nome || '?').join(', ');
                  const dataFmt = h.dataInicio ? new Date(h.dataInicio + 'T12:00:00').toLocaleDateString('pt-BR') : '—';
                  return (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--ink-2)',
                      padding: '4px 6px', borderLeft: '2px solid var(--accent)', marginBottom: 3,
                    }}>
                      <span style={{ fontWeight: 600, minWidth: 70 }}>{dataFmt}</span>
                      <span style={{ flex: 1 }}>{nomes}</span>
                      <button onClick={() => {
                        if (window.confirm('Remover este item do histórico?')) {
                          setHistoricoProps(prev => prev.filter((_, idx) => idx !== i));
                        }
                      }} style={{
                        background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer',
                        fontSize: 14, lineHeight: 1, padding: 0,
                      }}>×</button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sexo */}
      <div style={{ padding: '0 20px' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Sexo">
            <div style={{ display: 'flex', gap: 12 }}>
              {['M', 'F'].map(s => (
                <label key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 14, color: 'var(--ink)' }}>
                  <input type="radio" name="sexoEdit" checked={sexo === s} onChange={() => setSexo(s)} style={{ cursor: 'pointer' }} />
                  {s === 'M' ? 'Macho' : 'Fêmea'}
                </label>
              ))}
            </div>
          </FormField>
        </div>
      </div>

      {/* Pelagem */}
      <div style={{ padding: '0 20px' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Pelagem">
            <select value={pelagem} onChange={e => setPelagem(e.target.value)} style={{
              width: '100%', border: 'none', outline: 'none', background: 'transparent',
              fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
            }}>
              {pelagenOptions.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </FormField>
        </div>
      </div>

      {/* Datas */}
      <div style={{ padding: '0 20px' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Data de nascimento">
            <input type="date" value={nascimento} onChange={e => setNascimento(e.target.value)} style={{
              width: '100%', border: 'none', outline: 'none', background: 'transparent',
              fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
            }} />
          </FormField>
          <div style={{ borderTop: '1px solid var(--line)' }}>
            <FormField label="Data de entrada no haras">
              <input type="date" value={dataEntrada} onChange={e => setDataEntrada(e.target.value)} style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }} />
            </FormField>
          </div>
        </div>
      </div>

      {/* Categoria */}
      <div style={{ padding: '0 20px' }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, marginBottom: 10, marginTop: 8 }}>
          Categoria
        </div>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px', marginBottom: 10 }}>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 8 }}>Selecione uma ou mais categorias</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {CATEGORIAS_CAVALO.map(cat => (
              <button key={cat} onClick={() => handleToggleCategoria(cat)} style={{
                padding: '7px 13px', borderRadius: 20, fontSize: 12, fontWeight: 500,
                border: `1px solid ${categorias.has(cat) ? 'var(--accent)' : 'var(--line)'}`,
                background: categorias.has(cat) ? 'var(--accent)' : 'var(--bg)',
                color: categorias.has(cat) ? '#fff' : 'var(--ink-2)',
                cursor: 'pointer', fontFamily: 'var(--sans)',
              }}>{cat}</button>
            ))}
          </div>
        </div>

        {(isPotroAoPe || categorias.has('Potro') || dataDesmame) && (
          <div style={{ background: 'var(--card)', border: '1px solid #b45309', borderRadius: 14, padding: '14px', marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#b45309', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>
              🍼 Desmame
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 5 }}>Data do desmame</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="date" value={dataDesmame} onChange={e => setDataDesmame(e.target.value)} style={{
                flex: 1, boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
                border: '1px solid var(--line)', background: 'var(--bg)',
                fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
              }} />
              {dataDesmame && (
                <button onClick={() => setDataDesmame('')} style={{
                  background: 'none', border: '1px solid var(--line)', borderRadius: 10, padding: '0 12px',
                  fontSize: 12, color: 'var(--ink-2)', cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>Limpar</button>
              )}
            </div>
            <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 6, fontStyle: 'italic', lineHeight: 1.4 }}>
              Até a véspera do desmame o potro é cobrado como ao pé (só consumo de ração/feno). A partir da data do desmame passa a pagar a mensalidade proporcional, com ração e feno inclusos.
            </div>
            {dataDesmame && !(Number(mensalidade) > 0) && !pagarOCusto && (
              <div style={{ fontSize: 11, color: '#b91c1c', marginTop: 8, fontWeight: 600 }}>
                ⚠ Informe a mensalidade do potro abaixo — sem ela, depois do desmame nada será cobrado.
              </div>
            )}
          </div>
        )}

        {isPotroAoPe && (
          <div style={{ background: 'var(--card)', border: '1px solid #1e40af', borderRadius: 14, padding: '14px', marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#1e40af', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>
              👶 Vínculo com a mãe
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 5 }}>Mãe (égua presente no haras)</div>
            <select value={maeId} onChange={e => setMaeId(e.target.value)} style={{
              width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
              border: '1px solid var(--line)', background: 'var(--bg)',
              fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
            }}>
              <option value="">— selecionar mãe —</option>
              {possiveisMaes.map(m => (
                <option key={m.id} value={m.id}>{m.nome}{m.baia ? ` · ${m.baia}` : ''}</option>
              ))}
            </select>
            <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 6, fontStyle: 'italic' }}>
              O potro ao pé é vinculado financeiramente à mensalidade da mãe (1 unidade cobrável).
            </div>
          </div>
        )}

        {isGestante && (
          <div style={{ background: 'var(--card)', border: '1px solid #dc2626', borderRadius: 14, padding: '14px', marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 12 }}>
              {isReceptora ? 'Transferência de embrião' : 'Dados da gestação'}
            </div>
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 5 }}>Data de cobrição</div>
              <input type="date" value={dataCobricao} onChange={e => setDataCobricao(e.target.value)} style={{
                width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
                border: '1px solid var(--line)', background: 'var(--bg)',
                fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
              }} />
            </div>
            <div style={{ marginBottom: isReceptora ? 10 : 0 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 5 }}>Garanhão utilizado no cruzamento</div>
              <input value={pai} onChange={e => setPai(e.target.value)} placeholder="Nome do garanhão…" style={{
                width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
                border: '1px solid var(--line)', background: 'var(--bg)',
                fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
              }} />
            </div>
            {isReceptora && (
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 5 }}>Mãe biológica do produto (doadora)</div>
                <input value={mae} onChange={e => setMae(e.target.value)} placeholder="Nome da égua doadora…" style={{
                  width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
                  border: '1px solid var(--line)', background: 'var(--bg)',
                  fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
                }} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Plano nutricional */}
      <div style={{ padding: '0 20px' }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, marginBottom: 10, marginTop: 8 }}>
          Plano nutricional
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 10 }}>
          <FormField label="Tipo da ração">
            <select value={racaoId} onChange={e => setRacaoId(e.target.value)} style={{
              width: '100%', border: 'none', outline: 'none', background: 'transparent',
              fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
            }}>
              {racoes.map(i => (
                <option key={i.id} value={i.id}>{i.nome}</option>
              ))}
            </select>
          </FormField>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🌅 Ração Manhã (kg)">
              <input type="number" step="0.1" value={racaoKgManha} onChange={e => setRacaoKgManha(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🌇 Ração Tarde (kg)">
              <input type="number" step="0.1" value={racaoKgTarde} onChange={e => setRacaoKgTarde(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🫒 Óleo Manhã (ml)">
              <input type="number" step="1" value={oleoMlManha} onChange={e => setOleoMlManha(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🫒 Óleo Tarde (ml)">
              <input type="number" step="1" value={oleoMlTarde} onChange={e => setOleoMlTarde(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🧂 Sal Kromium Manhã (g)">
              <input type="number" step="1" value={salKromiumGManha} onChange={e => setSalKromiumGManha(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🧂 Sal Kromium Tarde (g)">
              <input type="number" step="1" value={salKromiumGTarde} onChange={e => setSalKromiumGTarde(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 10 }}>
          <FormField label="🌾 Feno (kg/dia)">
            <input type="number" step="0.5" value={fenoKgDia} onChange={e => setFenoKgDia(e.target.value)}
              style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
          </FormField>
        </div>

        <div style={{ marginBottom: 10 }}>
          <button
            onClick={() => setComeAlmoco(v => !v)}
            style={{
              width: '100%', border: `1px solid ${comeAlmoco ? '#dc2626' : 'var(--line)'}`,
              borderRadius: 14, padding: '12px 16px', cursor: 'pointer', textAlign: 'left',
              background: comeAlmoco ? '#fef2f2' : 'var(--card)',
              display: 'flex', alignItems: 'center', gap: 10,
              fontFamily: 'var(--sans)',
            }}
          >
            <div style={{
              width: 20, height: 20, borderRadius: 4, border: `2px solid ${comeAlmoco ? '#dc2626' : 'var(--line)'}`,
              background: comeAlmoco ? '#dc2626' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>
              {comeAlmoco && <span style={{ color: '#fff', fontSize: 12, fontWeight: 700 }}>✓</span>}
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: comeAlmoco ? '#dc2626' : 'var(--ink)' }}>Come no almoço</div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>Trato extra no meio do dia</div>
            </div>
          </button>
          {comeAlmoco && (
            <div style={{ background: 'var(--card)', border: '1px solid #dc2626', borderRadius: 14, overflow: 'hidden', marginTop: 8 }}>
              <FormField label="🍽️ Ração Almoço (kg)">
                <input type="number" step="0.1" value={racaoKgAlmoco} onChange={e => setRacaoKgAlmoco(e.target.value)}
                  style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
              </FormField>
            </div>
          )}
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 10 }}>
          <FormField label="Suplementos">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {insumosProp.filter(i => i.categoria === 'suplemento').map(i => {
                const sup = suplementos.find(s => s.insumoId === i.id);
                return (
                  <div key={i.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: sup ? 4 : 0 }}>
                      <input type="checkbox" checked={!!sup}
                        onChange={e => e.target.checked ? handleAddSuplemento(i.id) : handleRemoveSuplemento(i.id)}
                        style={{ cursor: 'pointer' }} />
                      <span style={{ flex: 1, fontSize: 14, color: 'var(--ink)', fontWeight: 600 }}>{i.nome}</span>
                      {sup && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input type="number" step={i.unidade === 'kg' || i.unidade === 'l' ? '0.1' : '1'} value={sup.qtdDia}
                            onChange={e => handleUpdateSuplementoQtd(i.id, e.target.value)}
                            placeholder="dose/dia"
                            style={{ width: 65, border: '1px solid var(--line)', borderRadius: 6, padding: '4px 6px', fontSize: 12, color: 'var(--ink)', outline: 'none', textAlign: 'center' }} />
                          <span style={{ fontSize: 11, color: 'var(--ink-3)', minWidth: 16 }}>{i.unidade || 'un'}</span>
                        </span>
                      )}
                    </div>
                    {sup && (
                      <div style={{ display: 'flex', gap: 8, paddingLeft: 32, marginTop: 2 }}>
                        <label style={{ fontSize: 12, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                          <input type="checkbox" checked={!!sup.manha} onChange={() => handleToggleSupTurno(i.id, 'manha')} style={{ cursor: 'pointer' }} />
                          🌅 Manhã
                        </label>
                        <label style={{ fontSize: 12, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                          <input type="checkbox" checked={!!sup.tarde} onChange={() => handleToggleSupTurno(i.id, 'tarde')} style={{ cursor: 'pointer' }} />
                          🌇 Tarde
                        </label>
                        {sup.manha && sup.tarde && (
                          <span style={{ fontSize: 11, color: 'var(--ink-3)', alignSelf: 'center' }}>
                            ({(sup.qtdDia / 2).toFixed(1)} {i.unidade || 'un'}/trato)
                          </span>
                        )}
                      </div>
                    )}
                    {sup && (
                      <div style={{ display: 'flex', gap: 8, paddingLeft: 32, marginTop: 4 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 2 }}>Início</div>
                          <input type="date" value={sup.dataInicio || ''} onChange={e => handleUpdateSuplementoDatas(i.id, 'dataInicio', e.target.value)}
                            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 6, padding: '4px 6px', fontSize: 12, color: 'var(--ink)', outline: 'none', background: 'transparent' }} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 2 }}>Fim (opc.)</div>
                          <input type="date" value={sup.dataFim || ''} onChange={e => handleUpdateSuplementoDatas(i.id, 'dataFim', e.target.value)}
                            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 6, padding: '4px 6px', fontSize: 12, color: 'var(--ink)', outline: 'none', background: 'transparent' }} />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </FormField>
        </div>
      </div>

      <div style={{ padding: '14px 20px 0' }}>
        {savedMessage && (
          <div style={{
            background: '#dcfce7', border: '1px solid #86efac', borderRadius: 10,
            padding: '12px', color: '#166534', fontSize: 13, marginBottom: 12,
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <Icon name="check" size={16} />
            Cavalo atualizado com sucesso!
          </div>
        )}

        <button onClick={handleSave} style={{
          width: '100%', background: 'var(--accent)', color: '#fff',
          border: 'none', borderRadius: 14, padding: '14px',
          fontFamily: 'var(--sans)', fontSize: 15, fontWeight: 600,
          marginBottom: 8,
        }}>
          Salvar alterações
        </button>

        <button onClick={handleDelete} style={{
          width: '100%', background: '#fee2e2', color: '#dc2626',
          border: '1px solid #fca5a5', borderRadius: 14, padding: '14px',
          fontFamily: 'var(--sans)', fontSize: 15, fontWeight: 600,
        }}>
          Excluir cavalo
        </button>
      </div>
    </div>
  );
};

const FormField = ({ label, children }) => (
  <div style={{ padding: '14px' }}>
    <label style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: 6 }}>
      {label}
    </label>
    {children}
  </div>
);

// ─────────────────────────────────────────────────────────────
// ADICIONAR CAVALO
// ─────────────────────────────────────────────────────────────
const AddCavaloScreen = ({ setScreen, addCavalo, cavalos = CAVALOS, setNovoCavaloPendente, pendingEntradaCavalo, setPendingEntradaCavalo, proprietarios: allProprietarios = PROPRIETARIOS, addProprietario, insumos = INSUMOS }) => {
  const pelagenOptions = ['Tordilho', 'Alazã', 'Castanho', 'Preto', 'Baia', 'Rosilha'];

  const [nome, setNome] = useState('');
  const [selectedProprietarios, setSelectedProprietarios] = useState([]);
  const [showPropSelector, setShowPropSelector] = useState(false);
  const [propSearch, setPropSearch] = useState('');
  const sortedProprietarios = [...allProprietarios].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'));
  const filteredProprietarios = propSearch.trim()
    ? sortedProprietarios.filter(p => norm(p.nome).includes(norm(propSearch)))
    : sortedProprietarios;
  // Rações e suplementos do cadastro de insumos, em ordem alfabética.
  const porNome = (a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt');
  const racoes = insumos.filter(i => i.categoria === 'racao').sort(porNome);
  const suplementosCadastrados = insumos.filter(i => i.categoria === 'suplemento').sort(porNome);
  const [novoProprietarioNome, setNovoProprietarioNome] = useState('');
  const [idade, setIdade] = useState('');
  const [sexo, setSexo] = useState('');
  const [categorias, setCategorias] = useState(new Set());
  const [dataCobertura, setDataCobertura] = useState('');
  const [pelagem, setPelagem] = useState('Tordilho');
  const [baia, setBaia] = useState('');
  const existingLocaisAdd = useMemo(() => {
    const vals = new Set();
    cavalos.forEach(cv => { if (cv.baia) vals.add(cv.baia); if (cv.piquete) vals.add(cv.piquete); });
    return [...vals].sort((a, b) => a.localeCompare(b, 'pt'));
  }, [cavalos]);
  const [mensalidade, setMensalidade] = useState('1950');
  const hoje = new Date().toLocaleDateString('sv-SE');
  const primeiroDiaMes = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-01';
  const [dataEntrada, setDataEntrada] = useState(pendingEntradaCavalo ? hoje : '');
  const [nascimento, setNascimento] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [saving, setSaving] = useState(false);

  // Plano nutricional
  const [racaoId, setRacaoId] = useState('i2');
  const [racaoKgManha, setRacaoKgManha] = useState('2');
  const [racaoKgTarde, setRacaoKgTarde] = useState('2');
  const [comeAlmoco, setComeAlmoco] = useState(false);
  const [racaoKgAlmoco, setRacaoKgAlmoco] = useState('0');
  const [oleoMlManha, setOleoMlManha] = useState('25');
  const [oleoMlTarde, setOleoMlTarde] = useState('25');
  const [salKromiumGManha, setSalKromiumGManha] = useState('25');
  const [salKromiumGTarde, setSalKromiumGTarde] = useState('25');
  const [fenoKgDia, setFenoKgDia] = useState('0');
  const [suplementos, setSuplementos] = useState([]);
  const [periodicos, setPeriodicos] = useState([]);
  const [novoPerInsumoId, setNovoPerInsumoId] = useState('');
  const [novoPerQtd, setNovoPerQtd] = useState('');
  const [novoPerFreq, setNovoPerFreq] = useState('semanal');
  const [novoPerDia, setNovoPerDia] = useState(1);
  const [novoPerTurno, setNovoPerTurno] = useState('manha');
  const [showPerForm, setShowPerForm] = useState(false);
  const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const FREQ_OPTIONS = [
    { value: 'semanal', label: 'Semanal' },
    { value: 'quinzenal', label: 'Quinzenal' },
  ];
  const TURNO_OPTIONS = [
    { value: 'manha', label: '🌅 Manhã' },
    { value: 'tarde', label: '🌇 Tarde' },
    { value: 'ambos', label: 'Ambos' },
  ];
  const [mae, setMae] = useState('');
  const [pai, setPai] = useState('');
  const [maeId, setMaeId] = useState('');
  const [pagarOCusto, setPagarOCusto] = useState(false);

  const isGestante = categorias.has('Gestante');
  const isReceptora = categorias.has('Receptora');
  const isPotroAoPe = categorias.has('Potro ao pé');
  const possiveisMaes = (cavalos || [])
    .filter(cav => cav.sexo === 'F')
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

  const handleToggleCategoria = (cat) => {
    const next = new Set(categorias);
    if (next.has(cat)) next.delete(cat);
    else next.add(cat);
    setCategorias(next);
  };

  const handleToggleProp = (propId) => {
    const next = selectedProprietarios.includes(propId)
      ? selectedProprietarios.filter(p => p !== propId)
      : [...selectedProprietarios, propId];
    setSelectedProprietarios(next);
  };

  const handleAddNovoProprietario = () => {
    if (!novoProprietarioNome.trim()) return;
    const newId = addProprietario(novoProprietarioNome.trim());
    setSelectedProprietarios(prev => [...prev, newId]);
    setNovoProprietarioNome('');
    setShowPropSelector(true); // talvez manter aberto
  };

  const handleAddSuplemento = (insumoId) => {
    if (!suplementos.find(s => s.insumoId === insumoId)) {
      setSuplementos([...suplementos, { insumoId, qtdDia: 1, manha: true, tarde: false }]);
    }
  };

  const handleRemoveSuplemento = (insumoId) => {
    setSuplementos(suplementos.filter(s => s.insumoId !== insumoId));
  };

  const handleUpdateSuplementoQtd = (insumoId, qtdDia) => {
    setSuplementos(suplementos.map(s => s.insumoId === insumoId ? { ...s, qtdDia: parseFloat(qtdDia) || 0 } : s));
  };

  const handleToggleSupTurno = (insumoId, turno) =>
    setSuplementos(suplementos.map(s => s.insumoId === insumoId ? { ...s, [turno]: !s[turno] } : s));

  const handleAddPeriodico = () => {
    const qtdNum = parseFloat(String(novoPerQtd).replace(',', '.'));
    if (!novoPerInsumoId || !Number.isFinite(qtdNum) || qtdNum <= 0) return;
    setPeriodicos(prev => [...prev, {
      insumoId: novoPerInsumoId, qtd: qtdNum,
      frequencia: novoPerFreq, diaSemana: novoPerDia, turno: novoPerTurno,
    }]);
    setNovoPerInsumoId(''); setNovoPerQtd(''); setShowPerForm(false);
  };
  const handleRemovePeriodico = (idx) => setPeriodicos(prev => prev.filter((_, i) => i !== idx));

  const handleSave = async () => {
    if (saving) return;
    if (!nome.trim()) { setErro('Nome do cavalo é obrigatório'); return; }
    if (selectedProprietarios.length === 0) { setErro('Selecione pelo menos um proprietário'); return; }
    if (!sexo) { setErro('Sexo é obrigatório'); return; }
    if (categorias.size === 0) { setErro('Selecione pelo menos uma categoria'); return; }
    if (isGestante && !dataCobertura) { setErro('Data de cobrição é obrigatória para gestantes'); return; }
    setSaving(true);

    const categoriasArr = Array.from(categorias);
    const categoria = categoriasArr[0];

    const dataEntradaFinal = dataEntrada || primeiroDiaMes;
    const novoCavaloData = {
      nome: nome.trim(),
      pelagem,
      sexo,
      categoria,
      categorias: categoriasArr,
      proprietarioId: selectedProprietarios[0],
      proprietarioIds: selectedProprietarios,
      baia: baia.trim() || 'A-00',
      piquete: baia.trim() || 'A-00',
      mensalidade: pagarOCusto ? 0 : (() => {
        const s = String(mensalidade ?? '').trim().replace(',', '.');
        if (s === '') return 1950; // default só se em branco
        const n = parseFloat(s);
        return Number.isFinite(n) && n >= 0 ? n : 1950;
      })(),
      obs: obs.trim(),
      dataEntrada: dataEntradaFinal,
      nascimento: nascimento || undefined,
      maeId: isPotroAoPe ? (maeId || null) : null,
      pagarOCusto,
      ...(isGestante ? { gestacao: { dataCobricao: dataCobertura, pai, ...(isReceptora ? { mae } : {}) } } : {}),
      nutricao: {
        racaoId,
        racaoKgManha: parseFloat(racaoKgManha) || 0,
        racaoKgTarde: parseFloat(racaoKgTarde) || 0,
        racaoKgDia: (parseFloat(racaoKgManha) || 0) + (parseFloat(racaoKgTarde) || 0) + (comeAlmoco ? (parseFloat(racaoKgAlmoco) || 0) : 0),
        comeAlmoco,
        racaoKgAlmoco: comeAlmoco ? (parseFloat(racaoKgAlmoco) || 0) : 0,
        oleoMlManha: parseFloat(oleoMlManha) || 0,
        oleoMlTarde: parseFloat(oleoMlTarde) || 0,
        oleoMlDia: (parseFloat(oleoMlManha) || 0) + (parseFloat(oleoMlTarde) || 0),
        salKromiumGManha: parseFloat(salKromiumGManha) || 0,
        salKromiumGTarde: parseFloat(salKromiumGTarde) || 0,
        fenoKgDia: parseFloat(fenoKgDia) || 0,
        suplementos: suplementos.filter(s => s.qtdDia > 0),
        periodicos,
      }
    };

    try {
      const newId = await addCavalo(novoCavaloData);
      if (pendingEntradaCavalo && setNovoCavaloPendente) {
        // Movimentação de entrada com a data informada no cadastro (antes
        // usava "hoje" e o cavalo perdia os dias entre a entrada real e hoje).
        setNovoCavaloPendente({ id: newId, dataEntrada: dataEntradaFinal });
        setPendingEntradaCavalo(false);
        setScreen('movimentacao');
        return;
      }
      setScreen('cavalos');
    } catch (e) {
      setSaving(false);
      setErro('Falha ao salvar. Tente novamente.');
    }
  };

  const handleBack = () => {
    if (pendingEntradaCavalo && setPendingEntradaCavalo) {
      setPendingEntradaCavalo(false);
      setScreen('movimentacao');
      return;
    }
    setScreen('cavalos');
  };

  return (
    <div style={{ paddingBottom: 110 }}>
      <TopBar title="Adicionar cavalo" onBack={handleBack} />

      {erro && (
        <div style={{
          background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 10,
          padding: '12px 20px', color: '#dc2626', fontSize: 13, margin: '12px 20px 0',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <Icon name="alert-circle" size={16} />
          {erro}
        </div>
      )}

      <div style={{ padding: '14px 20px 0' }}>
        {/* Nome do cavalo */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Nome do cavalo *">
            <input
              value={nome}
              onChange={e => { setNome(e.target.value); setErro(''); }}
              placeholder="Ex: Indiano"
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            />
          </FormField>
        </div>

        {/* Proprietários */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Proprietário(s) *">
            {!showPropSelector ? (
              <button onClick={() => setShowPropSelector(true)} style={{
                width: '100%', background: 'transparent', border: 'none', cursor: 'pointer',
                textAlign: 'left', color: selectedProprietarios.length === 0 ? 'var(--ink-3)' : 'var(--ink)',
                fontSize: 15, padding: 0,
              }}>
                {selectedProprietarios.length === 0
                  ? 'Toque para selecionar...'
                  : sortedProprietarios.filter(p => selectedProprietarios.includes(p.id)).map(p => p.nome).join(', ')}
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input
                  type="text"
                  placeholder="Buscar proprietário..."
                  value={propSearch}
                  onChange={e => setPropSearch(e.target.value)}
                  style={{
                    width: '100%', border: 'none', outline: 'none', background: 'transparent',
                    fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)',
                    padding: '8px 0', borderBottom: '1px solid var(--line)',
                  }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
                {filteredProprietarios.map(p => (
                  <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, color: 'var(--ink)' }}>
                    <input
                      type="checkbox"
                      checked={selectedProprietarios.includes(p.id)}
                      onChange={() => handleToggleProp(p.id)}
                      style={{ cursor: 'pointer' }}
                    />
                    {p.nome}
                  </label>
                ))}
                </div>
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 6 }}>Adicionar novo proprietário</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      value={novoProprietarioNome}
                      onChange={e => setNovoProprietarioNome(e.target.value)}
                      placeholder="Nome do proprietário"
                      style={{
                        flex: 1, border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px',
                        fontSize: 14, color: 'var(--ink)', outline: 'none',
                      }}
                    />
                    <button onClick={handleAddNovoProprietario} disabled={!novoProprietarioNome.trim()} style={{
                      background: novoProprietarioNome.trim() ? 'var(--accent)' : 'var(--soft)',
                      color: novoProprietarioNome.trim() ? '#fff' : 'var(--ink-3)',
                      border: 'none', borderRadius: 8, padding: '8px 12px',
                      fontSize: 13, fontWeight: 600, cursor: 'pointer',
                    }}>
                      Adicionar
                    </button>
                  </div>
                </div>
                <button onClick={() => { setShowPropSelector(false); setPropSearch(''); }} style={{
                  background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 10,
                  padding: '8px', fontSize: 13, fontWeight: 600, marginTop: 4, cursor: 'pointer',
                }}>
                  Pronto
                </button>
              </div>
            )}
          </FormField>
        </div>

        {/* Datas */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Data de nascimento">
            <input
              type="date"
              value={nascimento}
              onChange={e => setNascimento(e.target.value)}
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            />
          </FormField>
          <div style={{ borderTop: '1px solid var(--line)' }}>
            <FormField label={pendingEntradaCavalo ? 'Data de entrada *' : 'Data de entrada (opcional)'}>
              <input
                type="date"
                value={dataEntrada}
                onChange={e => setDataEntrada(e.target.value)}
                style={{
                  width: '100%', border: 'none', outline: 'none', background: 'transparent',
                  fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                }}
              />
              {!pendingEntradaCavalo && (
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6 }}>
                  Se não preenchida, considera entrada no 1º dia do mês vigente
                </div>
              )}
            </FormField>
          </div>
        </div>

        {/* Sexo */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Sexo *">
            <div style={{ display: 'flex', gap: 12 }}>
              {['M', 'F'].map(s => (
                <label key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 14, color: 'var(--ink)' }}>
                  <input
                    type="radio"
                    name="sexo"
                    value={s}
                    checked={sexo === s}
                    onChange={() => { setSexo(s); setErro(''); }}
                    style={{ cursor: 'pointer' }}
                  />
                  {s === 'M' ? 'Macho' : 'Fêmea'}
                </label>
              ))}
            </div>
          </FormField>
        </div>

        {/* Categoria */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Categoria * (marque uma ou mais)">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {CATEGORIAS_CAVALO.map(cat => (
                <label key={cat} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, color: 'var(--ink)' }}>
                  <input
                    type="checkbox"
                    checked={categorias.has(cat)}
                    onChange={() => { handleToggleCategoria(cat); setErro(''); }}
                    style={{ cursor: 'pointer' }}
                  />
                  {cat}
                </label>
              ))}
            </div>
          </FormField>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Idade">
            <input
              value={idade}
              onChange={e => { setIdade(e.target.value); setErro(''); }}
              placeholder="Ex: 2 anos, 10 meses"
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            />
          </FormField>
        </div>

        {/* Vínculo com a mãe — obrigatório para potro ao pé */}
        {isPotroAoPe && (
          <div style={{ background: 'var(--card)', border: '1px solid #1e40af', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
            <FormField label="👶 Mãe do potro ao pé">
              <select value={maeId} onChange={e => setMaeId(e.target.value)} style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}>
                <option value="">— selecionar mãe —</option>
                {possiveisMaes.map(m => (
                  <option key={m.id} value={m.id}>{m.nome}{m.baia ? ` · ${m.baia}` : ''}</option>
                ))}
              </select>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6, fontStyle: 'italic' }}>
                O potro ao pé é vinculado à mensalidade da mãe (1 unidade cobrável).
              </div>
            </FormField>
          </div>
        )}

        {/* Dados de gestação - obrigatório para gestantes */}
        {isGestante && (
          <div style={{ background: 'var(--card)', border: '1px solid #dc2626', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
            <FormField label={isReceptora ? 'Transferência de embrião — data de cobrição *' : 'Data de cobrição *'}>
              <input
                type="date"
                value={dataCobertura}
                onChange={e => { setDataCobertura(e.target.value); setErro(''); }}
                style={{
                  width: '100%', border: 'none', outline: 'none', background: 'transparent',
                  fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                }}
              />
              <div style={{ fontSize: 11, color: '#dc2626', marginTop: 6 }}>
                ⚠️ Obrigatório para gestantes
              </div>
            </FormField>
            <div style={{ borderTop: '1px solid var(--line)' }}>
              <FormField label="Garanhão utilizado no cruzamento">
                <input
                  value={pai}
                  onChange={e => setPai(e.target.value)}
                  placeholder="Nome do garanhão…"
                  style={{
                    width: '100%', border: 'none', outline: 'none', background: 'transparent',
                    fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                  }}
                />
              </FormField>
            </div>
            {isReceptora && (
              <div style={{ borderTop: '1px solid var(--line)' }}>
                <FormField label="Mãe biológica do produto (doadora)">
                  <input
                    value={mae}
                    onChange={e => setMae(e.target.value)}
                    placeholder="Nome da égua doadora…"
                    style={{
                      width: '100%', border: 'none', outline: 'none', background: 'transparent',
                      fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                    }}
                  />
                </FormField>
              </div>
            )}
          </div>
        )}

        {/* Pelagem */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Pelagem">
            <select
              value={pelagem}
              onChange={e => setPelagem(e.target.value)}
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            >
              {pelagenOptions.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </FormField>
        </div>

        {/* Baia / Piquete (opcional) */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Baia / Piquete (opcional)">
            <input
              value={baia}
              onChange={e => setBaia(e.target.value)}
              list="locais-list-add"
              placeholder="Ex: A-04, Piquete 3…"
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            />
            <datalist id="locais-list-add">
              {existingLocaisAdd.map(v => <option key={v} value={v} />)}
            </datalist>
          </FormField>
        </div>

        {/* Mensalidade (opcional) */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label={pagarOCusto ? 'Mensalidade (R$) — desativada (paga o custo)' : 'Mensalidade (R$) (opcional)'}>
            <input
              type="number"
              value={pagarOCusto ? 0 : mensalidade}
              disabled={pagarOCusto}
              onChange={e => setMensalidade(e.target.value)}
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: pagarOCusto ? 'var(--ink-3)' : 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                textDecoration: pagarOCusto ? 'line-through' : 'none',
              }}
            />
          </FormField>
          <div style={{ borderTop: '1px solid var(--line)', padding: '12px 14px' }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
              <input type="checkbox" checked={pagarOCusto} onChange={e => setPagarOCusto(e.target.checked)} style={{ width: 18, height: 18, cursor: 'pointer', marginTop: 2, flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>💼 Pagar o custo (sem mensalidade fixa)</div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 3, lineHeight: 1.4 }}>
                  Fatura inclui consumo integral (ração, feno, sal, óleo, suplementos) por valor de venda + custo fixo rateado.
                </div>
              </div>
            </label>
          </div>
        </div>

        {/* Observações (opcional) */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Observações (opcional)">
            <textarea
              value={obs}
              onChange={e => setObs(e.target.value)}
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
                minHeight: 60, resize: 'none',
              }}
            />
          </FormField>
        </div>

        {/* Plano nutricional */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Tipo da ração">
            <select
              value={racaoId}
              onChange={e => setRacaoId(e.target.value)}
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            >
              {racoes.map(i => (
                <option key={i.id} value={i.id}>{i.nome}</option>
              ))}
            </select>
          </FormField>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🌅 Ração Manhã (kg)">
              <input type="number" step="0.1" value={racaoKgManha} onChange={e => setRacaoKgManha(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🌇 Ração Tarde (kg)">
              <input type="number" step="0.1" value={racaoKgTarde} onChange={e => setRacaoKgTarde(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🫒 Óleo Manhã (ml)">
              <input type="number" step="1" value={oleoMlManha} onChange={e => setOleoMlManha(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🫒 Óleo Tarde (ml)">
              <input type="number" step="1" value={oleoMlTarde} onChange={e => setOleoMlTarde(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🧂 Sal Kromium Manhã (g)">
              <input type="number" step="1" value={salKromiumGManha} onChange={e => setSalKromiumGManha(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            <FormField label="🧂 Sal Kromium Tarde (g)">
              <input type="number" step="1" value={salKromiumGTarde} onChange={e => setSalKromiumGTarde(e.target.value)}
                style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
            </FormField>
          </div>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="🌾 Feno (kg/dia)">
            <input type="number" step="0.5" min="0" value={fenoKgDia} onChange={e => setFenoKgDia(e.target.value)}
              style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
          </FormField>
        </div>

        <div style={{ marginBottom: 12 }}>
          <button
            onClick={() => setComeAlmoco(v => !v)}
            style={{
              width: '100%', border: `1px solid ${comeAlmoco ? '#dc2626' : 'var(--line)'}`,
              borderRadius: 14, padding: '12px 16px', cursor: 'pointer', textAlign: 'left',
              background: comeAlmoco ? '#fef2f2' : 'var(--card)',
              display: 'flex', alignItems: 'center', gap: 10,
              fontFamily: 'var(--sans)',
            }}
          >
            <div style={{
              width: 20, height: 20, borderRadius: 4, border: `2px solid ${comeAlmoco ? '#dc2626' : 'var(--line)'}`,
              background: comeAlmoco ? '#dc2626' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>
              {comeAlmoco && <span style={{ color: '#fff', fontSize: 12, fontWeight: 700 }}>✓</span>}
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: comeAlmoco ? '#dc2626' : 'var(--ink)' }}>Come no almoço</div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>Trato extra no meio do dia</div>
            </div>
          </button>
          {comeAlmoco && (
            <div style={{ background: 'var(--card)', border: '1px solid #dc2626', borderRadius: 14, overflow: 'hidden', marginTop: 8 }}>
              <FormField label="🍽️ Ração Almoço (kg)">
                <input type="number" step="0.1" value={racaoKgAlmoco} onChange={e => setRacaoKgAlmoco(e.target.value)}
                  style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0 }} />
              </FormField>
            </div>
          )}
        </div>

        {/* Suplementos */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
          <FormField label="Suplementos">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {suplementosCadastrados.map(i => {
                const sup = suplementos.find(s => s.insumoId === i.id);
                return (
                  <div key={i.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: sup ? 4 : 0 }}>
                      <input
                        type="checkbox"
                        checked={!!sup}
                        onChange={e => e.target.checked ? handleAddSuplemento(i.id) : handleRemoveSuplemento(i.id)}
                        style={{ cursor: 'pointer' }}
                      />
                      <span style={{ flex: 1, fontSize: 14, color: 'var(--ink)', fontWeight: 600 }}>{i.nome}</span>
                      {sup && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input
                            type="number"
                            step={i.unidade === 'kg' || i.unidade === 'l' ? '0.1' : '1'}
                            value={sup.qtdDia}
                            onChange={e => handleUpdateSuplementoQtd(i.id, e.target.value)}
                            placeholder="dose/dia"
                            style={{
                              width: 65, border: '1px solid var(--line)', borderRadius: 6, padding: '4px 6px',
                              fontSize: 12, color: 'var(--ink)', outline: 'none', textAlign: 'center',
                            }}
                          />
                          <span style={{ fontSize: 11, color: 'var(--ink-3)', minWidth: 16 }}>{i.unidade || 'un'}</span>
                        </span>
                      )}
                    </div>
                    {sup && (
                      <div style={{ display: 'flex', gap: 8, paddingLeft: 32, marginTop: 2 }}>
                        <label style={{ fontSize: 12, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                          <input type="checkbox" checked={!!sup.manha} onChange={() => handleToggleSupTurno(i.id, 'manha')} style={{ cursor: 'pointer' }} />
                          🌅 Manhã
                        </label>
                        <label style={{ fontSize: 12, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                          <input type="checkbox" checked={!!sup.tarde} onChange={() => handleToggleSupTurno(i.id, 'tarde')} style={{ cursor: 'pointer' }} />
                          🌇 Tarde
                        </label>
                        {sup.manha && sup.tarde && (
                          <span style={{ fontSize: 11, color: 'var(--ink-3)', alignSelf: 'center' }}>
                            ({(sup.qtdDia / 2).toFixed(1)} {i.unidade || 'un'}/trato)
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </FormField>
        </div>
      </div>

      <div style={{ padding: '14px 20px 0' }}>
        <button onClick={handleSave} disabled={saving} style={{
          width: '100%', background: 'var(--accent)', color: '#fff',
          border: 'none', borderRadius: 14, padding: '14px',
          fontFamily: 'var(--sans)', fontSize: 15, fontWeight: 600,
          opacity: saving ? 0.6 : 1, cursor: saving ? 'default' : 'pointer',
        }}>
          {saving ? 'Salvando…' : 'Adicionar cavalo'}
        </button>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// PROPRIETÁRIO DETALHE
// ─────────────────────────────────────────────────────────────
const ProprietarioScreen = ({ id, setScreen, proprietarios, cavalos = CAVALOS, updateProprietario, refetchProprietario }) => {
  const p = proprietarios.find(prop => prop.id === id);
  const ownedCavalos = p ? cavalos.filter(c => (c.proprietarioIds || []).includes(id) || c.proprietarioId === id) : [];

  const [nome, setNome] = useState(p?.nome || '');
  const [telefone, setTelefone] = useState(p?.telefone || '');
  const [email, setEmail] = useState(p?.email || '');
  const [savedMessage, setSavedMessage] = useState(false);

  // Estado do form "Criar/Resetar credencial"
  const [showCredForm, setShowCredForm] = useState(false);
  const [credLogin, setCredLogin] = useState('');
  const [credSenha, setCredSenha] = useState('');
  const [credErro, setCredErro] = useState('');
  const [credOk, setCredOk] = useState(false);
  const [credLoading, setCredLoading] = useState(false);

  // Grava o que foi digitado e ainda não salvo. Roda também ao sair da tela
  // (voltar ou menu): antes o nome se perdia se só criassem a credencial e o
  // cadastro ficava como "Novo proprietário".
  const salvarPendente = () => {
    if (!p) return null;
    const patch = {};
    if (nome.trim() && nome.trim() !== p.nome) patch.nome = nome.trim();
    if (telefone !== (p.telefone || '')) patch.telefone = telefone;
    if (email !== (p.email || '')) patch.email = email;
    return Object.keys(patch).length ? updateProprietario(id, patch) : null;
  };
  const salvarPendenteRef = useRef(salvarPendente);
  salvarPendenteRef.current = salvarPendente;
  useEffect(() => () => { salvarPendenteRef.current(); }, []);

  if (!p) return null;

  const handleSave = () => {
    updateProprietario(id, { nome, telefone, email });
    setSavedMessage(true);
    setTimeout(() => setSavedMessage(false), 2000);
  };

  const abrirFormCred = () => {
    setCredLogin(p.login || (nome || '').toLowerCase().trim().split(/\s+/)[0] || '');
    setCredSenha('');
    setCredErro('');
    setCredOk(false);
    setShowCredForm(true);
  };

  const salvarCredencial = async () => {
    setCredErro('');
    if (!credLogin.trim()) { setCredErro('Login não pode ser vazio'); return; }
    if (credSenha.length < 6) { setCredErro('Senha precisa ter ao menos 6 caracteres'); return; }
    setCredLoading(true);
    try {
      // Nome/telefone/e-mail digitados vão pro banco antes da credencial.
      if (await salvarPendente() === false) throw new Error('Não foi possível salvar o nome. Tente de novo.');
      await criarCredencialProprietario(id, credLogin.trim(), credSenha);
      setCredOk(true);
      setShowCredForm(false);
      // Recarrega os dados do proprietário do banco pra refletir login/senhaProvisoria.
      if (refetchProprietario) await refetchProprietario(id);
      setTimeout(() => setCredOk(false), 2500);
    } catch (e) {
      setCredErro(e.message || 'Erro ao salvar credencial');
    } finally {
      setCredLoading(false);
    }
  };

  return (
    <div style={{ paddingBottom: 110 }}>
      <TopBar title={p.nome} onBack={() => setScreen('cadProprietarios')} />

      {savedMessage && (
        <div style={{
          background: 'var(--accent-soft)', border: '1px solid var(--accent)', borderRadius: 10,
          padding: '12px 20px', color: 'var(--accent)', fontSize: 13, margin: '12px 20px 0',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <Icon name="check" size={16} />
          Informações salvas
        </div>
      )}

      <div style={{ padding: '14px 20px 0' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
          <FormField label="Nome">
            <input
              value={nome}
              onChange={e => setNome(e.target.value)}
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            />
          </FormField>
          <FormField label="Telefone">
            <input
              value={telefone}
              onChange={e => setTelefone(e.target.value)}
              placeholder="Ex: (11) 99999-9999"
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            />
          </FormField>
          <FormField label="Email">
            <input
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Ex: exemplo@email.com"
              style={{
                width: '100%', border: 'none', outline: 'none', background: 'transparent',
                fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', padding: 0,
              }}
            />
          </FormField>
        </div>

        <div style={{ marginTop: 18, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 10 }}>Cavalos deste proprietário</div>
          {ownedCavalos.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--ink-3)', padding: '10px 0' }}>Nenhum cavalo cadastrado.</div>
          ) : ownedCavalos.map((cav, index) => (
            <div key={cav.id} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              gap: 12, padding: index === 0 ? '0 0 10px' : '10px 0 10px',
              borderTop: index === 0 ? 'none' : '1px solid var(--line)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <HorseAvatar cavalo={cav} size={24} />
                <div>
                  <div style={{ fontSize: 13, color: 'var(--ink)' }}>{cav.nome}</div>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{cav.baia}</div>
                </div>
              </div>
              <div style={{ textAlign: 'right', minWidth: 92 }}>
                <div style={{ fontSize: 13, color: 'var(--ink)' }}>{formatBRL(cav.mensalidade)}</div>
                <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>mensalidade</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Dados cadastrais fornecidos pelo próprio proprietário no 1º acesso */}
      {p.cadastroCompleto && (
        <div style={{ padding: '18px 20px 0' }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>Dados cadastrais</div>
              <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: '#dcfce7', color: '#166534', border: '1px solid #86efac', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Preenchido</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px' }}>
              {[
                ['Nome completo', p.nomeCompleto],
                ['CPF', p.cpf],
                ['RG', p.rg],
                ['Nacionalidade', p.nacionalidade],
                ['Estado civil', p.estadoCivil],
                ['Profissão', p.profissao],
              ].filter(([, v]) => v).map(([label, valor]) => (
                <div key={label}>
                  <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, marginBottom: 2 }}>{label}</div>
                  <div style={{ fontSize: 13, color: 'var(--ink)' }}>{valor}</div>
                </div>
              ))}
            </div>
            {(p.cep || p.rua || p.cidade) && (
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, marginBottom: 4 }}>Endereço</div>
                <div style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.5 }}>
                  {[p.rua, p.numero].filter(Boolean).join(', ')}
                  {p.complemento ? ` — ${p.complemento}` : ''}
                  {p.bairro ? <><br />{p.bairro}</> : null}
                  {(p.cidade || p.estado) ? <><br />{[p.cidade, p.estado].filter(Boolean).join(' / ')}</> : null}
                  {p.cep ? <><br />CEP {p.cep}</> : null}
                </div>
              </div>
            )}
            {p.contratoStatus === 'assinado' && p.contratoAssinadoEm && (
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, marginBottom: 2 }}>Contrato</div>
                  <div style={{ fontSize: 13, color: 'var(--ink)' }}>Assinado em {new Date(p.contratoAssinadoEm).toLocaleDateString('pt-BR')}</div>
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 6, background: '#dcfce7', color: '#166534', border: '1px solid #86efac', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Assinado ✓</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Acesso do proprietário (login no app) */}
      <div style={{ padding: '18px 20px 0' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>Acesso ao app</div>
            {p.temAcesso && !p.senhaProvisoria && (
              <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: '#dcfce7', color: '#166534', border: '1px solid #86efac', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Ativo</span>
            )}
            {p.temAcesso && p.senhaProvisoria && (
              <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Aguardando 1º login</span>
            )}
            {!p.temAcesso && (
              <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: 'var(--soft)', color: 'var(--ink-3)', border: '1px solid var(--line)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Sem acesso</span>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 12, lineHeight: 1.4 }}>
            {p.temAcesso
              ? <>Login <strong style={{ color: 'var(--ink-2)' }}>{p.login}</strong>. Ao trocar a senha aqui, o proprietário será obrigado a definir uma nova senha no próximo acesso.</>
              : 'Crie um login e senha padrão. O proprietário será obrigado a trocar a senha no primeiro acesso.'}
          </div>
          {credOk && (
            <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent)', borderRadius: 10, padding: '10px 12px', marginBottom: 10, fontSize: 12, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="check" size={14} /> Credencial salva. Passe login e senha ao proprietário.
            </div>
          )}
          {!showCredForm ? (
            <button onClick={abrirFormCred} style={{
              width: '100%', background: p.temAcesso ? 'var(--card)' : 'var(--accent)',
              color: p.temAcesso ? 'var(--ink)' : '#fff',
              border: `1px solid ${p.temAcesso ? 'var(--line)' : 'var(--accent)'}`,
              borderRadius: 10, padding: '10px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>
              {p.temAcesso ? 'Resetar senha' : 'Criar credencial'}
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>
                <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4, fontWeight: 700 }}>Login</div>
                <input value={credLogin} onChange={e => setCredLogin(e.target.value)} placeholder="ex: joao.silva"
                  disabled={p.temAcesso}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', background: p.temAcesso ? 'var(--soft)' : 'var(--bg)', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none' }} />
                {p.temAcesso && <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 3 }}>Login não pode ser alterado — só a senha.</div>}
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4, fontWeight: 700 }}>Senha padrão</div>
                <input type="text" value={credSenha} onChange={e => setCredSenha(e.target.value)} placeholder="mín. 6 caracteres"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none' }} />
              </div>
              {credErro && <div style={{ fontSize: 12, color: '#dc2626' }}>{credErro}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setShowCredForm(false)} disabled={credLoading} style={{
                  flex: 1, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10,
                  padding: '10px', fontSize: 13, color: 'var(--ink-2)', cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>Cancelar</button>
                <button onClick={salvarCredencial} disabled={credLoading} style={{
                  flex: 2, background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 10,
                  padding: '10px', fontSize: 13, fontWeight: 600, cursor: credLoading ? 'default' : 'pointer', fontFamily: 'var(--sans)',
                  opacity: credLoading ? 0.6 : 1,
                }}>{credLoading ? 'Salvando…' : (p.temAcesso ? 'Resetar senha' : 'Criar credencial')}</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={{ padding: '14px 20px 0' }}>
        <button onClick={handleSave} style={{
          width: '100%', background: 'var(--accent)', color: '#fff',
          border: 'none', borderRadius: 14, padding: '14px',
          fontFamily: 'var(--sans)', fontSize: 15, fontWeight: 600,
        }}>
          Salvar alterações
        </button>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// FATURAS · Lista (sub-tela interna do FinanceiroScreen)
// ─────────────────────────────────────────────────────────────
// Banner pra antecipar fechamento de fatura — permite calcular como se
// hoje fosse outro dia (ex: fechar outubro no dia 30 calculando 31 dias).
// Afeta window.__eponaFakeHoje que o _hojeDia/_hojeDate consultam.
const AnteciparFechamentoBanner = ({ ref_, fakeHoje, onAtivar, onDesativar }) => {
  const [aberto, setAberto] = useState(false);
  const diasNoMes = new Date(ref_.ano, ref_.mes, 0).getDate();
  const defaultData = `${ref_.ano}-${String(ref_.mes).padStart(2, '0')}-${String(diasNoMes).padStart(2, '0')}`;
  const [data, setData] = useState(fakeHoje || defaultData);
  if (fakeHoje) {
    return (
      <div style={{ padding: '10px 20px 0' }}>
        <div style={{
          padding: '10px 14px', background: '#fef3c7', border: '1px solid #f59e0b',
          borderRadius: 10, display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: '#78350f', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Antecipação ativa</div>
            <div style={{ fontSize: 12, color: '#78350f', marginTop: 2 }}>
              Faturas calculadas como se hoje fosse <strong>{new Date(fakeHoje + 'T12:00:00').toLocaleDateString('pt-BR')}</strong>. Feche as faturas agora; depois desative pra voltar ao normal.
            </div>
          </div>
          <button onClick={onDesativar} style={{
            padding: '8px 12px', borderRadius: 8, border: '1px solid #f59e0b',
            background: '#fff', color: '#78350f',
            fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>Desativar</button>
        </div>
      </div>
    );
  }
  return (
    <div style={{ padding: '10px 20px 0' }}>
      {!aberto ? (
        <button onClick={() => setAberto(true)} style={{
          width: '100%', padding: '8px 12px', borderRadius: 10,
          border: '1px dashed var(--line)', background: 'transparent',
          color: 'var(--ink-3)', fontSize: 11, fontWeight: 600, cursor: 'pointer',
          fontFamily: 'var(--sans)', letterSpacing: '0.02em',
        }}>⚡ Antecipar fechamento (calcular como se já fosse fim do mês)</button>
      ) : (
        <div style={{
          padding: 12, background: 'var(--card)', border: '1px solid var(--line)',
          borderRadius: 10,
        }}>
          <div style={{ fontSize: 12, color: 'var(--ink-2)', marginBottom: 8, lineHeight: 1.4 }}>
            Útil pra fechar antes de feriados. O sistema vai calcular mensalidade, consumo, insumos periódicos e custo fixo como se hoje já fosse a data abaixo. Insumos cadastrados DEPOIS vão pra fatura do próximo mês.
          </div>
          <input type="date" value={data} onChange={e => setData(e.target.value)}
            style={{
              width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8,
              border: '1px solid var(--line)', background: 'var(--bg)',
              fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
              marginBottom: 8,
            }} />
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => setAberto(false)} style={{
              flex: 1, padding: '8px', borderRadius: 8, border: '1px solid var(--line)',
              background: 'transparent', color: 'var(--ink-3)',
              fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>Cancelar</button>
            <button onClick={() => { onAtivar(data); setAberto(false); }} style={{
              flex: 2, padding: '8px', borderRadius: 8, border: 'none',
              background: '#f59e0b', color: '#fff',
              fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>Ativar antecipação</button>
          </div>
        </div>
      )}
    </div>
  );
};

// Aviso sobre o valor fixo do rateio nas telas de fatura.
// erro: não deu para ler o valor fixo → o custo fixo desta tela pode sair errado.
// salarios: o cadastro de funcionários mudou desde o valor fixo.
// pendente: o último valor salvo não chegou ao app dos proprietários.
const AvisoValorFixo = ({ aviso, setScreen, onTentar }) => {
  if (!aviso) return null;
  const erro = aviso.tipo === 'erro';
  const cor = erro ? { bg: '#fef2f2', bd: '#fca5a5', tx: '#991b1b' } : { bg: '#fffbeb', bd: '#fcd34d', tx: '#92400e' };
  const texto = erro
    ? 'Não consegui ler o valor fixo do rateio do custo operacional: o custo fixo desta fatura pode estar errado. Não feche nem envie antes de tentar de novo.'
    : aviso.tipo === 'salarios'
      ? `${aviso.salarios === false ? 'O % de encargos' : 'Os salários'} do cadastro de funcionários ${aviso.salarios === false ? 'mudou' : 'mudaram'} desde que o valor fixo do rateio foi salvo. O rateio continua com o valor salvo até você revisar.`
      : 'O último valor fixo do rateio salvo ainda não chegou ao app dos proprietários (a estimativa deles fica com o valor anterior).';
  return (
    <div style={{ margin: '10px 20px 0', padding: '10px 12px', borderRadius: 10, background: cor.bg, border: `1px solid ${cor.bd}`, fontFamily: 'var(--sans)', fontSize: 12, color: cor.tx, lineHeight: 1.45 }}>
      {texto}
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        {erro && onTentar && <button onClick={onTentar} style={{ background: cor.tx, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Tentar de novo</button>}
        {!erro && setScreen && <button onClick={() => setScreen('custosFixos')} style={{ background: cor.tx, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Abrir Custos Fixos</button>}
      </div>
    </div>
  );
};

const FaturaListaScreen = ({ setScreen, setSelected, registros, insumos = [], proprietarios = [], cavalos = [], movimentacoes = [], faturaRef, setFaturaRef, faturasFechadas = [], procedimentos = [], servicos = [], custosFixos = [], proprietariosTodos = null, cavalosTodos = null, empresaInfo = null, updateEmpresaInfo = null , custoOperacional = null, avisoValorFixo = null, onTentarValorFixo = null }) => {
  const hoje = new Date();
  const [ref, setRef] = useState(faturaRef || { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 });
  const [busca, setBusca] = useState('');
  const [showDiagnostico, setShowDiagnostico] = useState(false);
  // Antecipação de fechamento: fonte da verdade é empresaInfo.fakeHoje
  // (persistido no banco em configuracoes). Vale pra TODOS os usuários
  // automaticamente via realtime. Fallback pro window local se não
  // houver updater (modo compat).
  const fakeHoje = empresaInfo?.fakeHoje || (typeof window !== 'undefined' ? window.__eponaFakeHoje : null) || null;
  // Sincroniza window SINCRONAMENTE (não em useEffect) pra garantir que
  // calcFaturaProprietario mais abaixo use o override correto no mesmo
  // render. Sem isso, cálculo roda com valor desatualizado.
  if (typeof window !== 'undefined') {
    if (empresaInfo?.fakeHoje) window.__eponaFakeHoje = empresaInfo.fakeHoje;
    else if (empresaInfo && !empresaInfo.fakeHoje && window.__eponaFakeHoje) delete window.__eponaFakeHoje;
  }
  const findInsumo = (id) => insumos.find(i => i.id === id);
  const isCurrentMonth = hoje.getFullYear() === ref.ano && hoje.getMonth() + 1 === ref.mes;

  const getFaturaFechada = (propId) => faturasFechadas.find(f => f.proprietarioId === propId && f.ano === ref.ano && f.mes === ref.mes);

  const shareCount = (c) => Math.max(1, (c.proprietarioIds || []).length || 1);
  // Epona Stud (= proprietário próprio) não tem fatura — somos nós mesmos.
  // Memoizado — o cálculo de fatura por proprietário é caro (O(cavalos × registros × meses))
  // e antes rodava em toda re-render do app, causando travamentos no clique.
  const faturas = useMemo(() => {
    const empresaInfoLocal = getEmpresa();
    const proprietariosCobraveis = proprietarios.filter(p => !isProprietarioProprio(p, empresaInfoLocal));
    const deps = { cavalos, registros, procedimentos, servicos, insumos, movimentacoes, custosFixos, custoOperacional };
    return [...proprietariosCobraveis].sort((a, b) => a.nome.localeCompare(b.nome, 'pt')).map(p => {
      const ff = faturasFechadas.find(f => f.proprietarioId === p.id && f.ano === ref.ano && f.mes === ref.mes);
      if (ff) {
        const cavalosObj = cavalos
          .filter(c => (c.proprietarioIds || []).includes(p.id) || c.proprietarioId === p.id);
        return { ...p, total: ff.total, mensalidades: ff.mensalidades, perfil: ff.perfilNutricional, insumos: ff.insumosAvulsos, procedimentos: ff.procedimentosAvulsos || 0, custoFixo: ff.custoFixoRateado || 0, cavalosObj, fechada: true };
      }
      const r = calcFaturaProprietario(p.id, ref, deps);
      return {
        ...p,
        total: r.total,
        mensalidades: r.mensalidades,
        perfil: r.perfilNutricional,
        insumos: r.insumosAvulsos,
        procedimentos: r.procedimentosAvulsos,
        custoFixo: r.custoFixoRateado,
        cavalosObj: r.cavalosObj,
        fechada: false,
      };
    // Mostra fatura se: fechada, OU total > 0, OU proprietário tem cavalos ativos no mês.
    // Antes escondia proprietários com total=0 mesmo tendo cavalos, o que fazia
    // faturas "desaparecerem" quando havia bug de cálculo. Melhor mostrar zerada
    // (visível pra investigar) do que ocultar.
    }).filter(f => f.fechada || f.total > 0 || (f.cavalosObj || []).length > 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proprietarios, cavalos, registros, procedimentos, servicos, insumos, movimentacoes, custosFixos, custoOperacional, faturasFechadas, ref.ano, ref.mes, fakeHoje]);

  // Diagnóstico: por que proprietários não aparecem na lista.
  // Cobre todos os cenários (workspace errado, sem cavalos, cavalos saíram, total zerado).
  const diagnostico = useMemo(() => {
    const empresaInfoLocal = getEmpresa();
    const propsFonte = proprietariosTodos || proprietarios;
    const cavsFonte = cavalosTodos || cavalos;
    const idsVisiveis = new Set(faturas.map(f => f.id));
    return propsFonte
      .filter(p => !idsVisiveis.has(p.id))
      .map(p => {
        if (isProprietarioProprio(p, empresaInfoLocal)) {
          return { p, motivo: 'É o próprio haras (Epona Stud) — não gera fatura', tag: 'proprio' };
        }
        // Clientes do Epona Repro Team são um serviço à parte: não entram
        // no diagnóstico das faturas do haras.
        const ws = p.workspaceId || 'haras';
        if (ws !== 'haras') return null;
        const cavsDele = cavsFonte.filter(c => (c.proprietarioIds || []).includes(p.id) || c.proprietarioId === p.id);
        if (cavsDele.length === 0) {
          return { p, motivo: 'Sem cavalos cadastrados', tag: 'semCavalos' };
        }
        const cavsHarasDele = cavsDele.filter(c => (c.workspaceId || 'haras') === 'haras');
        if (cavsHarasDele.length === 0) {
          return { p, motivo: `${cavsDele.length} cavalo(s) mas todos em workspace do Repro Team`, tag: 'cavalosRepro' };
        }
        const cavsPresentes = cavsHarasDele.filter(c => c.presente !== false);
        if (cavsPresentes.length === 0) {
          return { p, motivo: `${cavsHarasDele.length} cavalo(s) marcado(s) como saído(s)`, tag: 'saidos', cavs: cavsHarasDele };
        }
        return { p, motivo: `${cavsPresentes.length} cavalo(s) no plantel — fatura ${'​'}zerada neste mês (verificar transferências/movimentações)`, tag: 'zerada', cavs: cavsPresentes };
      })
      .filter(Boolean);
  }, [proprietariosTodos, cavalosTodos, proprietarios, cavalos, faturas]);

  const navMes = (delta) => {
    setRef(prev => {
      let m = prev.mes + delta, a = prev.ano;
      if (m < 1) { m = 12; a--; }
      if (m > 12) { m = 1; a++; }
      const r = { ano: a, mes: m };
      setFaturaRef(r);
      return r;
    });
  };

  return (
    <div>
      <div style={{ padding: '12px 20px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => navMes(-1)} style={{ background: 'none', border: 'none', padding: '6px 12px', fontSize: 22, color: 'var(--ink-2)', cursor: 'pointer' }}>‹</button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)' }}>{MESES[ref.mes - 1]} · {ref.ano}</div>
          {isCurrentMonth && !fakeHoje && <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>proporcional até hoje</div>}
          {fakeHoje && <div style={{ fontSize: 10, color: '#b45309', marginTop: 1, fontWeight: 700 }}>⚡ Calculando como se fosse {new Date(fakeHoje + 'T12:00:00').toLocaleDateString('pt-BR')}</div>}
        </div>
        <button onClick={() => navMes(1)} style={{ background: 'none', border: 'none', padding: '6px 12px', fontSize: 22, color: 'var(--ink-2)', cursor: 'pointer', opacity: isCurrentMonth ? 0.25 : 1 }} disabled={isCurrentMonth}>›</button>
      </div>

      <AvisoValorFixo aviso={avisoValorFixo} setScreen={setScreen} onTentar={onTentarValorFixo} />

      {/* Antecipar fechamento: calcula as faturas como se já fosse o dia
          escolhido (ex: fechar outubro no dia 30 com valores de 31 dias).
          Útil pra fechar antes de feriados prolongados. Persiste no
          banco (empresaInfo.fakeHoje), então todo mundo vê ao mesmo tempo.
          Depois de fechar as faturas, usuária desativa pra o app voltar ao normal. */}
      {(isCurrentMonth || fakeHoje) && updateEmpresaInfo && (
        <AnteciparFechamentoBanner
          ref_={ref}
          fakeHoje={fakeHoje}
          onAtivar={(dataStr) => {
            updateEmpresaInfo({ ...(empresaInfo || {}), fakeHoje: dataStr });
          }}
          onDesativar={() => {
            const next = { ...(empresaInfo || {}) };
            delete next.fakeHoje;
            updateEmpresaInfo(next);
          }}
        />
      )}

      <div style={{ padding: '12px 20px 0' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, padding: '16px' }}>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {isCurrentMonth ? 'Faturado até hoje' : 'Total do mês'}
          </div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 32, color: 'var(--ink)', letterSpacing: '-0.02em', marginTop: 4 }}>
            {formatBRL(faturas.reduce((s, f) => s + f.total, 0))}
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4 }}>
            {faturas.length} proprietários · {cavalos.length} cavalos
          </div>
        </div>
      </div>

      <div style={{ padding: '14px 20px 0' }}>
        <h2 style={{ fontFamily: 'var(--serif)', fontSize: 16, fontWeight: 400, margin: '0 0 8px', color: 'var(--ink-2)' }}>Por proprietário</h2>
        <div style={{ marginBottom: 10 }}>
          <SearchBar value={busca} onChange={setBusca} placeholder="Buscar proprietário…" />
        </div>
        {faturas.filter(f => !busca.trim() || norm(f.nome || '').includes(norm(busca.trim()))).length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nenhum proprietário encontrado.' : 'Nenhuma fatura neste mês.'}
          </div>
        )}
        {faturas.filter(f => !busca.trim() || norm(f.nome || '').includes(norm(busca.trim()))).map(f => (
          <button key={f.id} onClick={() => { setFaturaRef(ref); setSelected(f.id); setScreen('faturaDetalhe'); }} style={{
            width: '100%', background: 'var(--card)', border: `1px solid ${f.fechada ? 'var(--accent)' : 'var(--line)'}`,
            borderRadius: 14, padding: '14px', marginBottom: 8,
            display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: 'var(--ink)',
          }}>
            <div style={{
              width: 38, height: 38, borderRadius: 38,
              background: f.fechada ? 'var(--accent)' : 'var(--accent-soft)',
              color: f.fechada ? '#fff' : 'var(--accent)', display: 'grid', placeItems: 'center',
              fontFamily: 'var(--serif)', fontSize: 14,
            }}>
              {f.nome.split(' ').map(n => n[0]).slice(0, 2).join('')}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>{f.nome}</div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                {f.cavalosObj.length} cavalo{f.cavalosObj.length !== 1 ? 's' : ''} · {f.fechada ? 'Fatura fechada ✓' : [
                  `mens. ${formatBRL(f.mensalidades)}`,
                  f.perfil > 0 ? `perfil ${formatBRL(f.perfil)}` : null,
                  f.insumos > 0 ? `ins. ${formatBRL(f.insumos)}` : null,
                  f.procedimentos > 0 ? `proc. ${formatBRL(f.procedimentos)}` : null,
                  f.custoFixo > 0 ? `c.fixo ${formatBRL(f.custoFixo)}` : null,
                ].filter(Boolean).join(' + ')}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{formatBRL(f.total)}</div>
              <Icon name="chevron-right" size={14} color="var(--ink-3)" />
            </div>
          </button>
        ))}

        {diagnostico.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <button onClick={() => setShowDiagnostico(v => !v)} style={{
              width: '100%', background: 'transparent', border: '1px dashed var(--line)',
              borderRadius: 12, padding: '10px 14px', fontSize: 12, color: 'var(--ink-3)',
              fontFamily: 'var(--sans)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <span>🔍 {diagnostico.length} proprietário(s) sem fatura — ver motivo</span>
              <span style={{ fontSize: 14 }}>{showDiagnostico ? '▴' : '▾'}</span>
            </button>
            {showDiagnostico && (
              <div style={{ marginTop: 8, background: 'var(--soft)', border: '1px solid var(--line)', borderRadius: 12, padding: 10 }}>
                {diagnostico.map(({ p, motivo, tag }) => (
                  <div key={p.id} style={{
                    padding: '8px 10px', marginBottom: 6, borderRadius: 8, background: 'var(--card)',
                    display: 'flex', alignItems: 'center', gap: 10, borderLeft: `3px solid ${tag === 'workspace' || tag === 'cavalosRepro' ? '#dc2626' : tag === 'zerada' ? '#f59e0b' : 'var(--line)'}`,
                  }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--serif)' }}>{p.nome}</div>
                      <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>{motivo}</div>
                    </div>
                    {tag === 'zerada' && (
                      <button onClick={() => { setFaturaRef(ref); setSelected(p.id); setScreen('faturaDetalhe'); }} style={{
                        fontSize: 10, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--line)',
                        background: 'var(--card)', color: 'var(--ink-2)', cursor: 'pointer', fontFamily: 'var(--sans)',
                      }}>Abrir</button>
                    )}
                  </div>
                ))}
                <div style={{ fontSize: 10, color: 'var(--ink-3)', padding: '4px 4px 0', marginTop: 4 }}>
                  Legenda: 🔴 problema de workspace · 🟡 fatura zerada · ⚪ saíram / sem cavalos
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// FINANCEIRO · Tela principal com sub-abas
// ─────────────────────────────────────────────────────────────
const LancamentoForm = ({ tipo, onSave, onCancel, initial }) => {
  const [valor, setValor] = useState(String(initial?.valor || ''));
  const [data, setData] = useState(initial?.data || new Date().toLocaleDateString('sv-SE'));
  const [quem, setQuem] = useState(initial?.quem || '');
  const [motivo, setMotivo] = useState(initial?.motivo || '');
  const [categoria, setCategoria] = useState(initial?.categoria || '');
  const [pago, setPago] = useState(initial?.pago || false);
  const [pagoEm, setPagoEm] = useState(initial?.pagoEm || '');

  const label = tipo === 'entrada' ? 'Entrada (Recebimento)' : 'Saída (Pagamento)';
  const pagoLabel = tipo === 'entrada' ? 'Recebido' : 'Pago';
  const cor = tipo === 'entrada' ? '#16a34a' : '#dc2626';

  const handleSave = () => {
    if (!valor || !data) return;
    onSave({ tipo, valor: parseFloat(valor) || 0, data, quem, motivo, categoria, pago, pagoEm: pago ? pagoEm : null });
  };

  return (
    <div style={{ background: 'var(--card)', border: `1px solid ${cor}40`, borderRadius: 14, padding: 16, marginBottom: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: cor, marginBottom: 12 }}>{label}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Valor (R$) *</div>
          <input type="number" step="0.01" value={valor} onChange={e => setValor(e.target.value)} placeholder="0,00"
            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Data *</div>
          <input type="date" value={data} onChange={e => setData(e.target.value)}
            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }} />
        </div>
      </div>
      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Quem</div>
        <input type="text" value={quem} onChange={e => setQuem(e.target.value)} placeholder={tipo === 'entrada' ? 'Quem pagou' : 'Pagar para quem'}
          style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }} />
      </div>
      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Motivo / Descrição</div>
        <input type="text" value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex: Mensalidade Epona, Ração, Vacina…"
          style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Categoria</div>
        <input type="text" value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Ex: Alimentação, Veterinário, Impostos…"
          style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: pago ? 8 : 12 }}>
        <input type="checkbox" checked={pago} onChange={e => setPago(e.target.checked)} id="chk-pago" style={{ cursor: 'pointer', width: 16, height: 16 }} />
        <label htmlFor="chk-pago" style={{ fontSize: 14, color: 'var(--ink)', cursor: 'pointer' }}>{pagoLabel}</label>
      </div>
      {pago && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Data do {pagoLabel.toLowerCase()}</div>
          <input type="date" value={pagoEm} onChange={e => setPagoEm(e.target.value)}
            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }} />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={handleSave} style={{ flex: 1, background: cor, color: '#fff', border: 'none', borderRadius: 10, padding: '10px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>
          Salvar
        </button>
        <button onClick={onCancel} style={{ flex: 1, background: 'var(--soft)', color: 'var(--ink-2)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px', fontSize: 14, cursor: 'pointer', fontFamily: 'var(--sans)' }}>
          Cancelar
        </button>
      </div>
    </div>
  );
};

const RecorrenciaForm = ({ tipo, onSave, onCancel, initial }) => {
  const [valor, setValor] = useState(String(initial?.valor || ''));
  const [descricao, setDescricao] = useState(initial?.descricao || '');
  const [categoria, setCategoria] = useState(initial?.categoria || '');
  const [quem, setQuem] = useState(initial?.quem || '');
  const [frequencia, setFrequencia] = useState(initial?.frequencia || 'mensal');
  const [diaMes, setDiaMes] = useState(String(initial?.diaMes || '5'));
  const [dataInicio, setDataInicio] = useState(initial?.dataInicio || new Date().toLocaleDateString('sv-SE'));
  const [dataFim, setDataFim] = useState(initial?.dataFim || '');

  const cor = tipo === 'entrada' ? '#16a34a' : '#dc2626';
  const inp = { width: '100%', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box', fontFamily: 'var(--sans)', background: 'var(--bg)' };

  const handleSave = () => {
    if (!valor || !dataInicio) return;
    onSave({ tipo, valor: parseFloat(valor) || 0, descricao, categoria, quem, frequencia, diaMes: parseInt(diaMes) || 1, dataInicio, dataFim: dataFim || null, ativo: true });
  };

  return (
    <div style={{ background: 'var(--card)', border: `1px solid ${cor}40`, borderRadius: 14, padding: 16, marginBottom: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: cor, marginBottom: 12 }}>↻ {initial ? 'Editar' : (tipo === 'entrada' ? 'Recebimento' : 'Pagamento')} Recorrente</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Valor (R$) *</div>
          <input type="number" step="0.01" value={valor} onChange={e => setValor(e.target.value)} placeholder="0,00" style={inp} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Frequência</div>
          <select value={frequencia} onChange={e => setFrequencia(e.target.value)} style={{ ...inp, cursor: 'pointer' }}>
            <option value="mensal">Mensal</option>
            <option value="quinzenal">Quinzenal</option>
            <option value="semanal">Semanal</option>
          </select>
        </div>
      </div>
      {frequencia === 'mensal' && (
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Dia do mês (1–28)</div>
          <input type="number" min="1" max="28" value={diaMes} onChange={e => setDiaMes(e.target.value)} style={inp} />
        </div>
      )}
      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Descrição</div>
        <input type="text" value={descricao} onChange={e => setDescricao(e.target.value)} placeholder={tipo === 'entrada' ? 'Ex: Parcela embrião, Mensalidade barraca…' : 'Ex: Salário Pedro, Conta de luz…'} style={inp} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>{tipo === 'entrada' ? 'Quem paga' : 'Pagar para'}</div>
          <input type="text" value={quem} onChange={e => setQuem(e.target.value)} style={inp} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Categoria</div>
          <input type="text" value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Ex: Pessoal, Utilidades…" style={inp} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Início *</div>
          <input type="date" value={dataInicio} onChange={e => setDataInicio(e.target.value)} style={inp} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 3 }}>Fim (vazio = sem fim)</div>
          <input type="date" value={dataFim} onChange={e => setDataFim(e.target.value)} style={inp} />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={handleSave} style={{ flex: 1, background: cor, color: '#fff', border: 'none', borderRadius: 10, padding: '10px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Salvar</button>
        <button onClick={onCancel} style={{ flex: 1, background: 'var(--soft)', color: 'var(--ink-2)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px', fontSize: 14, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
      </div>
    </div>
  );
};

const LancamentosSubScreen = ({ tipo, lancamentos, addLancamento, updateLancamento, deleteLancamento, recorrencias = [], addRecorrencia, deleteRecorrencia, updateRecorrencia, custosFixos = [], updateCustoFixo, deleteCustoFixo, setScreen }) => {
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const [showRecForm, setShowRecForm] = useState(false);
  const [editRecId, setEditRecId] = useState(null);
  const [showPagos, setShowPagos] = useState(false);
  const hojeD = new Date();
  const mesAtualKey = `${hojeD.getFullYear()}-${String(hojeD.getMonth() + 1).padStart(2, '0')}`;
  const [mesRef, setMesRef] = useState(mesAtualKey);

  const lancsBase = [...(lancamentos || [])].filter(l => l.tipo === tipo);

  // Saídas virtuais: itens de custos_fixos aparecem como saídas
  const custosFixosVirt = tipo === 'saida' ? (custosFixos || []).map(c => {
    const CAT_LABEL = { salario: 'Salários', encargos: 'Encargos', contabilidade: 'Contabilidade', energia: 'Energia', internet: 'Internet', nutricao: 'Nutrição', suplementacao: 'Suplementação', farmacia: 'Farmácia', extras: 'Custos Extras' };
    return {
      id: 'cf:' + c.id,
      _isCustoFixo: true,
      _cfId: c.id,
      tipo: 'saida',
      valor: c.valor,
      data: c.dataVencimento || (c.mes + '-01'),
      quem: c.descricao || CAT_LABEL[c.categoria] || c.categoria,
      motivo: `${CAT_LABEL[c.categoria] || c.categoria} · ${c.descricao || '—'}`,
      categoria: CAT_LABEL[c.categoria] || c.categoria,
      pago: !!c.pago,
      pagoEm: c.pagoEm || null,
    };
  }) : [];

  const lista = [...lancsBase, ...custosFixosVirt];
  const listaRec = (recorrencias || []).filter(r => r.tipo === tipo && r.ativo);
  const cor = tipo === 'entrada' ? '#16a34a' : '#dc2626';
  const pagoLabel = tipo === 'entrada' ? 'Recebido' : 'Pago';
  const verboLabel = tipo === 'entrada' ? 'Receber' : 'Pagar';
  const fmtFreq = r => r.frequencia === 'mensal' ? `todo dia ${r.diaMes}` : r.frequencia === 'quinzenal' ? 'quinzenal' : 'semanal';
  const hojeStr = hojeD.toLocaleDateString('sv-SE');
  const d7 = new Date(); d7.setDate(d7.getDate() + 7);
  const d7Str = d7.toLocaleDateString('sv-SE');

  // Mês selecionado
  const [refAno, refMes] = mesRef.split('-').map(Number);
  const inicioMes = `${refAno}-${String(refMes).padStart(2, '0')}-01`;
  const fimMes = `${refAno}-${String(refMes).padStart(2, '0')}-${String(new Date(refAno, refMes, 0).getDate()).padStart(2, '0')}`;
  const MESES_NOMES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const mesLabel = `${MESES_NOMES[refMes - 1]} ${refAno}`;
  const isMesAtual = mesRef === mesAtualKey;

  const navegarMes = (delta) => {
    const d = new Date(refAno, refMes - 1 + delta, 1);
    setMesRef(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  // ── Filtragem por mês selecionado ──
  // Atrasados de meses ANTERIORES (sempre visíveis no mês atual ou mês selecionado se for futuro)
  const atrasadosAnteriores = lista.filter(l => !l.pago && l.data < inicioMes);

  // Itens do mês selecionado:
  //   - Não pagos com vencimento dentro do mês
  //   - Pagos COM pagoEm dentro do mês (caixa real)
  const naoPagosDoMes = lista.filter(l => !l.pago && l.data >= inicioMes && l.data <= fimMes);
  const pagosDoMes = lista.filter(l => l.pago && l.pagoEm && l.pagoEm >= inicioMes && l.pagoEm <= fimMes);

  // Sub-grupos para naoPagosDoMes
  const vencidosMes = naoPagosDoMes.filter(l => l.data < hojeStr).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const venceHoje = naoPagosDoMes.filter(l => l.data === hojeStr).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const proximos7 = naoPagosDoMes.filter(l => l.data > hojeStr && l.data <= d7Str).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const aVencer = naoPagosDoMes.filter(l => l.data > d7Str).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  // No mês atual, vencidos do mês entram com atrasados visualmente (mas semanticamente é "do mês")
  // No mês futuro/passado: vencidos relevantes mudam de comportamento — se for passado, mostramos "não pagos do mês"
  const pagosOrdenado = pagosDoMes.sort((a, b) => (b.pagoEm || b.data || '').localeCompare(a.pagoEm || a.data || ''));

  const totalPagosDoMes = pagosDoMes.reduce((s, l) => s + l.valor, 0);
  const totalPendentesDoMes = naoPagosDoMes.reduce((s, l) => s + l.valor, 0);
  const totalAtrasados = atrasadosAnteriores.reduce((s, l) => s + l.valor, 0);
  const totalPrevistoMes = totalPagosDoMes + totalPendentesDoMes;

  // Breakdown por categoria — pagos + pendentes do mês
  const itensParaCategoria = [...naoPagosDoMes, ...pagosDoMes];
  const porCategoria = {};
  itensParaCategoria.forEach(l => {
    const cat = l.categoria || (l._isCustoFixo ? 'Custos Fixos' : 'Outras');
    porCategoria[cat] = (porCategoria[cat] || 0) + l.valor;
  });
  const totalCategorias = Object.values(porCategoria).reduce((s, v) => s + v, 0);
  const categoriasOrdenadas = Object.entries(porCategoria).sort((a, b) => b[1] - a[1]);
  const COR_CAT = {
    'Salários': '#dc2626', 'Encargos': '#f97316', 'Contabilidade': '#7c3aed',
    'Energia': '#eab308', 'Internet': '#3b82f6', 'Nutrição': '#a16207',
    'Suplementação': '#15803d', 'Farmácia': '#0f766e', 'Custos Extras': '#6b7280',
    'Custos Fixos': '#7c3aed', 'Outras': '#94a3b8',
  };

  const togglePago = (l) => {
    if (l._isCustoFixo) {
      if (updateCustoFixo) updateCustoFixo(l._cfId, { pago: !l.pago, pagoEm: !l.pago ? hojeStr : null });
    } else {
      updateLancamento(l.id, { ...l, pago: !l.pago, pagoEm: !l.pago ? hojeStr : null });
    }
  };

  const fmtData = (d) => {
    if (!d) return '—';
    const [a, m, dia] = d.split('-');
    return `${dia}/${m}/${String(a).slice(-2)}`;
  };
  const diasAteVenc = (d) => {
    if (!d) return null;
    const diff = Math.floor((new Date(d + 'T12:00:00') - new Date(hojeStr + 'T12:00:00')) / 86400000);
    return diff;
  };

  const renderItem = (l) => {
    if (editId === l.id) {
      return <LancamentoForm key={l.id} tipo={tipo} initial={l} onCancel={() => setEditId(null)} onSave={data => { updateLancamento(l.id, data); setEditId(null); }} />;
    }
    const dias = diasAteVenc(l.data);
    const labelDias = l.pago ? '' : (dias < 0 ? `${Math.abs(dias)} dia${Math.abs(dias) > 1 ? 's' : ''} atrás` : dias === 0 ? 'Hoje' : `em ${dias} dia${dias > 1 ? 's' : ''}`);
    const corDias = l.pago ? 'var(--ink-3)' : (dias < 0 ? '#dc2626' : dias <= 3 ? '#b45309' : 'var(--ink-3)');
    return (
      <div key={l.id} style={{ background: l._isCustoFixo ? '#f9f5ff' : 'var(--card)', border: `1px solid ${l.pago ? 'var(--line)' : (dias < 0 ? '#fca5a5' : cor + '40')}`, borderRadius: 12, padding: '12px 14px', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 36, flexShrink: 0 }}>
          <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{l.data?.split('-')[1] ? new Date(l.data + 'T12:00:00').toLocaleString('pt-BR', { month: 'short' }).replace('.', '') : '—'}</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: l.pago ? 'var(--ink-3)' : (dias < 0 ? '#dc2626' : 'var(--ink)'), lineHeight: 1 }}>{l.data?.split('-')[2] || '—'}</div>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {l.motivo || '—'}
            {l.recorrenciaId && <span style={{ fontSize: 10, color: 'var(--ink-3)', background: 'var(--soft)', borderRadius: 6, padding: '1px 5px', fontWeight: 400 }}>↻</span>}
            {l._isCustoFixo && <span style={{ fontSize: 10, color: '#7c3aed', background: '#ede9fe', borderRadius: 6, padding: '1px 5px', fontWeight: 700 }}>CUSTO FIXO</span>}
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {labelDias && <span style={{ color: corDias, fontWeight: 600 }}>{labelDias}</span>}
            {l.quem && <span>· {l.quem}</span>}
            {l.categoria && !l._isCustoFixo && <span>· {l.categoria}</span>}
          </div>
          {l.pago && <div style={{ fontSize: 11, color: '#16a34a', marginTop: 2 }}>✓ {pagoLabel}{l.pagoEm ? ` em ${fmtData(l.pagoEm)}` : ''}</div>}
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: l.pago ? 'var(--ink-2)' : cor, marginBottom: 4 }}>{formatBRL(l.valor)}</div>
          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button onClick={() => togglePago(l)} style={{ background: l.pago ? '#fef3c7' : '#dcfce7', border: `1px solid ${l.pago ? '#fde68a' : '#86efac'}`, borderRadius: 6, padding: '3px 10px', fontSize: 11, color: l.pago ? '#92400e' : '#166534', cursor: 'pointer', fontFamily: 'var(--sans)', fontWeight: 600 }}>
              {l.pago ? 'Desfazer' : '✓ ' + pagoLabel}
            </button>
            {l._isCustoFixo
              // Saída antiga de Custos Fixos (lá agora só há médias mensais):
              // dá para excluir aqui.
              ? (deleteCustoFixo && <button onClick={() => { if (window.confirm('Excluir esta saída antiga de Custos Fixos?')) deleteCustoFixo(l._cfId); }} style={{ background: 'none', border: '1px solid #fca5a5', borderRadius: 6, padding: '3px 6px', fontSize: 11, color: '#dc2626', cursor: 'pointer', fontFamily: 'var(--sans)' }}>×</button>)
              : <>
                  {!l.recorrenciaId && <button onClick={() => setEditId(l.id)} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 6, padding: '3px 8px', fontSize: 11, color: 'var(--accent)', cursor: 'pointer', fontFamily: 'var(--sans)' }}>Editar</button>}
                  <button onClick={() => { if (window.confirm('Excluir este lançamento?')) deleteLancamento(l.id); }} style={{ background: 'none', border: '1px solid #fca5a5', borderRadius: 6, padding: '3px 6px', fontSize: 11, color: '#dc2626', cursor: 'pointer', fontFamily: 'var(--sans)' }}>×</button>
                </>}
          </div>
        </div>
      </div>
    );
  };

  const renderGrupo = (titulo, items, corHeader, hint) => {
    if (items.length === 0) return null;
    const totalGrupo = items.reduce((s, l) => s + l.valor, 0);
    return (
      <div style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: corHeader, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{titulo} ({items.length})</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)' }}>{formatBRL(totalGrupo)}</div>
        </div>
        {hint && <div style={{ fontSize: 11, color: 'var(--ink-3)', fontStyle: 'italic', marginBottom: 6 }}>{hint}</div>}
        {items.map(renderItem)}
      </div>
    );
  };

  return (
    <div style={{ padding: '12px 20px 0' }}>
      {/* Navegador de mês */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '10px 14px', marginBottom: 12 }}>
        <button onClick={() => navegarMes(-1)} style={{ background: 'none', border: 'none', fontSize: 20, color: 'var(--accent)', cursor: 'pointer', padding: '0 8px' }}>‹</button>
        <div style={{ textAlign: 'center', flex: 1 }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink)' }}>{mesLabel}</div>
          {!isMesAtual && <button onClick={() => setMesRef(mesAtualKey)} style={{ background: 'none', border: 'none', fontSize: 10, color: 'var(--accent)', cursor: 'pointer', padding: 0, marginTop: 2, textDecoration: 'underline' }}>voltar para hoje</button>}
        </div>
        <button onClick={() => navegarMes(1)} style={{ background: 'none', border: 'none', fontSize: 20, color: 'var(--accent)', cursor: 'pointer', padding: '0 8px' }}>›</button>
      </div>

      {/* KPIs do mês selecionado */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 14 }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px' }}>
          <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Previsto</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)', marginTop: 2, fontWeight: 600 }}>{formatBRL(totalPrevistoMes)}</div>
        </div>
        <div style={{ background: '#dcfce7', border: '1px solid #86efac', borderRadius: 10, padding: '8px 10px' }}>
          <div style={{ fontSize: 9, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{pagoLabel}</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: '#166534', marginTop: 2, fontWeight: 600 }}>{formatBRL(totalPagosDoMes)}</div>
        </div>
        <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 10, padding: '8px 10px' }}>
          <div style={{ fontSize: 9, color: '#92400e', textTransform: 'uppercase', letterSpacing: '0.05em' }}>A {verboLabel.toLowerCase()}</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: '#92400e', marginTop: 2, fontWeight: 600 }}>{formatBRL(totalPendentesDoMes)}</div>
        </div>
        <div style={{ background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 10, padding: '8px 10px' }}>
          <div style={{ fontSize: 9, color: '#991b1b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Atrasados</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: '#991b1b', marginTop: 2, fontWeight: 600 }}>{formatBRL(totalAtrasados)}</div>
        </div>
      </div>

      {(showForm && !editId) && (
        <LancamentoForm tipo={tipo} onCancel={() => setShowForm(false)} onSave={data => { addLancamento(data); setShowForm(false); }} />
      )}
      {!showForm && (
        <button onClick={() => setShowForm(true)} style={{ width: '100%', background: cor + '12', border: `1px dashed ${cor}60`, borderRadius: 12, padding: '10px', fontSize: 13, fontWeight: 600, color: cor, cursor: 'pointer', fontFamily: 'var(--sans)', marginBottom: 14 }}>
          + Novo lançamento avulso
        </button>
      )}

      {/* Atrasados de meses anteriores — sempre persistente no topo */}
      {atrasadosAnteriores.length > 0 && (
        <div style={{ background: '#fef2f2', border: '2px solid #fca5a5', borderRadius: 12, padding: 12, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#991b1b', textTransform: 'uppercase', letterSpacing: '0.07em' }}>🚨 Atrasados de meses anteriores ({atrasadosAnteriores.length})</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#991b1b' }}>{formatBRL(totalAtrasados)}</div>
          </div>
          <div style={{ fontSize: 11, color: '#991b1b', marginBottom: 8, fontStyle: 'italic' }}>
            Persistem até serem pagos. Quando marcado como pago, conta na saída do mês de pagamento.
          </div>
          {atrasadosAnteriores.sort((a, b) => (a.data || '').localeCompare(b.data || '')).map(renderItem)}
        </div>
      )}

      {/* Grupos do mês selecionado */}
      {isMesAtual && renderGrupo('Vencidos do mês', vencidosMes, '#dc2626')}
      {!isMesAtual && renderGrupo('Não pagos do mês', vencidosMes, '#dc2626')}
      {renderGrupo(`${verboLabel === 'Pagar' ? 'Vence' : 'Recebe'} hoje`, venceHoje, '#b45309')}
      {renderGrupo('Próximos 7 dias', proximos7, '#b45309')}
      {renderGrupo('A vencer no mês', aVencer, 'var(--ink-3)')}

      {/* Pagos do mês colapsável */}
      {pagosOrdenado.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <button onClick={() => setShowPagos(s => !s)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#dcfce7', border: '1px solid #86efac', borderRadius: 10, cursor: 'pointer', fontFamily: 'var(--sans)' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{showPagos ? '▼' : '▶'} {pagoLabel}s em {MESES_NOMES[refMes - 1].toLowerCase()} ({pagosOrdenado.length}) · {formatBRL(totalPagosDoMes)}</span>
          </button>
          {showPagos && <div style={{ marginTop: 8 }}>{pagosOrdenado.map(renderItem)}</div>}
        </div>
      )}

      {/* Breakdown por categoria do mês */}
      {categoriasOrdenadas.length > 0 && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 14, marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginBottom: 12 }}>Por categoria em {MESES_NOMES[refMes - 1].toLowerCase()}</div>
          {categoriasOrdenadas.map(([cat, v]) => {
            const pct = totalCategorias > 0 ? (v / totalCategorias) * 100 : 0;
            const corCat = COR_CAT[cat] || '#94a3b8';
            return (
              <div key={cat} style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ width: 10, height: 10, borderRadius: 3, background: corCat }} />
                    <span style={{ fontSize: 12, color: 'var(--ink)' }}>{cat}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                    {formatBRL(v)} <span style={{ color: 'var(--ink-3)', fontSize: 10 }}>({pct.toFixed(0)}%)</span>
                  </div>
                </div>
                <div style={{ height: 5, background: 'var(--soft)', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: corCat }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lista.length === 0 && !showForm && (
        <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--ink-3)', fontSize: 14 }}>Nenhum lançamento</div>
      )}
      {lista.length > 0 && atrasadosAnteriores.length === 0 && naoPagosDoMes.length === 0 && pagosDoMes.length === 0 && (
        <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--ink-3)', fontSize: 14 }}>Nenhum lançamento em {mesLabel}</div>
      )}

      {/* ── Recorrências ── */}
      <div style={{ borderTop: '1px solid var(--line)', marginTop: 16, paddingTop: 14, paddingBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>↻ Recorrências</div>
          {!showRecForm && (
            <button onClick={() => setShowRecForm(true)} style={{ background: cor + '12', border: `1px solid ${cor}40`, borderRadius: 8, padding: '4px 10px', fontSize: 12, color: cor, cursor: 'pointer', fontFamily: 'var(--sans)', fontWeight: 600 }}>+ Nova</button>
          )}
        </div>
        {showRecForm && !editRecId && <RecorrenciaForm tipo={tipo} onCancel={() => setShowRecForm(false)} onSave={data => { addRecorrencia(data); setShowRecForm(false); }} />}
        {listaRec.length === 0 && !showRecForm && (
          <div style={{ fontSize: 13, color: 'var(--ink-3)', padding: '4px 0' }}>Nenhuma recorrência cadastrada</div>
        )}
        {listaRec.map(r => (
          <div key={r.id}>
            {editRecId === r.id ? (
              <RecorrenciaForm tipo={tipo} initial={r} onCancel={() => setEditRecId(null)} onSave={data => { if (updateRecorrencia) updateRecorrencia(r.id, data); setEditRecId(null); }} />
            ) : (
              <div style={{ background: cor + '08', border: `1px solid ${cor}30`, borderRadius: 10, padding: '10px 14px', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ fontSize: 16, color: cor }}>↻</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)' }}>{r.descricao || '—'}</div>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                    {formatBRL(r.valor)} · {fmtFreq(r)} · desde {r.dataInicio}{r.dataFim ? ` até ${r.dataFim}` : ' · sem fim'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {updateRecorrencia && <button onClick={() => { setEditRecId(r.id); setShowRecForm(false); }} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 6, padding: '2px 8px', fontSize: 11, color: 'var(--accent)', cursor: 'pointer', fontFamily: 'var(--sans)' }}>Editar</button>}
                  <button onClick={() => { if (window.confirm('Excluir recorrência? Os lançamentos gerados são mantidos.')) deleteRecorrencia(r.id); }} style={{ background: 'none', border: '1px solid #fca5a5', borderRadius: 6, padding: '2px 8px', fontSize: 11, color: '#dc2626', cursor: 'pointer', fontFamily: 'var(--sans)' }}>×</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── GraficoFinanceiroSubScreen ──────────────────────────────
const COR_CATEGORIA = {
  'Salários': '#dc2626',
  'Encargos': '#f97316',
  'Contabilidade': '#7c3aed',
  'Energia': '#eab308',
  'Internet': '#3b82f6',
  'Nutrição': '#a16207',
  'Suplementação': '#15803d',
  'Farmácia': '#0f766e',
  'Custos Extras': '#6b7280',
  'Outras': '#94a3b8',
};
const MESES_ABREV = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

const GraficoFinanceiroSubScreen = ({ lancamentos = [], custosFixos = [], faturasFechadas = [], cavalos = [] }) => {
  const [periodo, setPeriodo] = useState(6); // 6 ou 12 meses
  const hoje = new Date();
  const nPresentes = cavalos.filter(c => c.presente !== false).length;

  // Constrói série de meses
  const meses = [];
  for (let i = periodo - 1; i >= 0; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    meses.push({ key, label: `${MESES_ABREV[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, ano: d.getFullYear(), mes: d.getMonth() + 1 });
  }

  // Para cada mês: saídas totais por categoria + entradas
  const dadosPorMes = meses.map(m => {
    const saidasLanc = lancamentos.filter(l => l.tipo === 'saida' && l.data?.slice(0, 7) === m.key);
    const entradasLanc = lancamentos.filter(l => l.tipo === 'entrada' && l.data?.slice(0, 7) === m.key);
    const cfMes = custosFixos.filter(c => c.mes === m.key);

    const porCategoria = {};
    cfMes.forEach(c => {
      const CAT_LABEL = { salario: 'Salários', encargos: 'Encargos', contabilidade: 'Contabilidade', energia: 'Energia', internet: 'Internet', nutricao: 'Nutrição', suplementacao: 'Suplementação', farmacia: 'Farmácia', extras: 'Custos Extras' };
      const label = CAT_LABEL[c.categoria] || c.categoria;
      porCategoria[label] = (porCategoria[label] || 0) + c.valor;
    });
    const totalCfMes = Object.values(porCategoria).reduce((s, v) => s + v, 0);
    const totalLancAvulso = saidasLanc.reduce((s, l) => s + l.valor, 0);
    if (totalLancAvulso > 0) porCategoria['Outras'] = (porCategoria['Outras'] || 0) + totalLancAvulso;

    const totalSaida = totalCfMes + totalLancAvulso;
    const totalEntrada = entradasLanc.reduce((s, l) => s + l.valor, 0);
    const ff = faturasFechadas.filter(f => `${f.ano}-${String(f.mes).padStart(2, '0')}` === m.key);
    const totalFaturas = ff.reduce((s, f) => s + (f.total || 0), 0);

    return { ...m, porCategoria, totalSaida, totalEntrada, totalFaturas, saldo: (totalEntrada + totalFaturas) - totalSaida };
  });

  // Escala do gráfico — maior valor entre todos os meses
  const maxValor = Math.max(...dadosPorMes.flatMap(d => [d.totalSaida, d.totalEntrada + d.totalFaturas]), 1);
  const totalGeralPeriodo = dadosPorMes.reduce((s, d) => s + d.totalSaida, 0);
  const mediaMes = totalGeralPeriodo / dadosPorMes.length;
  const ultimoMes = dadosPorMes[dadosPorMes.length - 1];
  const penultimoMes = dadosPorMes[dadosPorMes.length - 2];
  const variacao = penultimoMes && penultimoMes.totalSaida > 0
    ? ((ultimoMes.totalSaida - penultimoMes.totalSaida) / penultimoMes.totalSaida) * 100
    : 0;

  // Categorias agregadas no período (para o gráfico de pizza/proporção)
  const categoriasAgregadas = {};
  dadosPorMes.forEach(d => {
    Object.entries(d.porCategoria).forEach(([cat, v]) => {
      categoriasAgregadas[cat] = (categoriasAgregadas[cat] || 0) + v;
    });
  });
  const categoriasOrdenadas = Object.entries(categoriasAgregadas).sort((a, b) => b[1] - a[1]);
  const totalCategorias = categoriasOrdenadas.reduce((s, [, v]) => s + v, 0);

  return (
    <div style={{ padding: '12px 20px 30px' }}>
      {/* Header com seletor */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        {[6, 12].map(n => (
          <button key={n} onClick={() => setPeriodo(n)} style={{
            flex: 1, padding: '8px 0', borderRadius: 10,
            border: `1px solid ${periodo === n ? 'var(--accent)' : 'var(--line)'}`,
            background: periodo === n ? 'var(--accent)' : 'var(--card)',
            color: periodo === n ? '#fff' : 'var(--ink-2)',
            fontSize: 13, fontWeight: 600, fontFamily: 'var(--sans)', cursor: 'pointer',
          }}>Últimos {n} meses</button>
        ))}
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 10 }}>
          <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total saídas</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: '#dc2626', marginTop: 2 }}>{formatBRL(totalGeralPeriodo)}</div>
        </div>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 10 }}>
          <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Média / mês</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)', marginTop: 2 }}>{formatBRL(mediaMes)}</div>
        </div>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 10 }}>
          <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>vs mês ant.</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: variacao > 0 ? '#dc2626' : variacao < 0 ? '#16a34a' : 'var(--ink)', marginTop: 2 }}>
            {variacao > 0 ? '↑' : variacao < 0 ? '↓' : '='} {Math.abs(variacao).toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Gráfico de barras empilhadas */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16, marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginBottom: 12 }}>Saídas mensais por categoria</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 180, paddingBottom: 22 }}>
          {dadosPorMes.map(d => {
            const altura = (d.totalSaida / maxValor) * 158;
            const cats = Object.entries(d.porCategoria).sort((a, b) => b[1] - a[1]);
            return (
              <div key={d.key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', position: 'relative', minWidth: 0 }}>
                <div style={{ fontSize: 9, color: 'var(--ink-3)', marginBottom: 4, whiteSpace: 'nowrap' }}>{formatBRL(d.totalSaida).replace('R$ ', '').replace(',00', '')}</div>
                <div style={{ width: '85%', height: altura || 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', borderRadius: 4, overflow: 'hidden', background: 'var(--soft)' }}>
                  {cats.map(([cat, v]) => (
                    <div key={cat} style={{ height: `${(v / d.totalSaida) * 100}%`, background: COR_CATEGORIA[cat] || '#94a3b8', minHeight: 1 }} title={`${cat}: ${formatBRL(v)}`} />
                  ))}
                </div>
                <div style={{ position: 'absolute', bottom: -18, fontSize: 9, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{d.label}</div>
              </div>
            );
          })}
        </div>
        {/* Legenda */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
          {Object.entries(COR_CATEGORIA).filter(([cat]) => categoriasAgregadas[cat]).map(([cat, cor]) => (
            <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 10, height: 10, borderRadius: 3, background: cor }} />
              <span style={{ fontSize: 10, color: 'var(--ink-2)' }}>{cat}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Categoria ranking */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16, marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginBottom: 12 }}>Distribuição por categoria no período</div>
        {categoriasOrdenadas.map(([cat, v]) => {
          const pct = totalCategorias > 0 ? (v / totalCategorias) * 100 : 0;
          return (
            <div key={cat} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 10, height: 10, borderRadius: 3, background: COR_CATEGORIA[cat] || '#94a3b8' }} />
                  <span style={{ fontSize: 12, color: 'var(--ink)' }}>{cat}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                  {formatBRL(v)} <span style={{ color: 'var(--ink-3)', fontSize: 10 }}>({pct.toFixed(1)}%)</span>
                </div>
              </div>
              <div style={{ height: 6, background: 'var(--soft)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: COR_CATEGORIA[cat] || '#94a3b8', transition: 'width 0.3s' }} />
              </div>
            </div>
          );
        })}
        {categoriasOrdenadas.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--ink-3)', textAlign: 'center', padding: 16 }}>Nenhum custo registrado no período</div>
        )}
      </div>

      {/* Custo por cavalo mês a mês */}
      {nPresentes > 0 && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16, marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginBottom: 12 }}>
            Custo / cavalo (mensal) <span style={{ fontSize: 10, color: 'var(--ink-3)', fontWeight: 400 }}>· dividindo pelo nº atual de cavalos ({nPresentes})</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 100, paddingBottom: 22 }}>
            {dadosPorMes.map(d => {
              const porCavalo = d.totalSaida / nPresentes;
              const maxPorCavalo = maxValor / nPresentes;
              const altura = (porCavalo / maxPorCavalo) * 78;
              return (
                <div key={d.key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', position: 'relative', minWidth: 0 }}>
                  <div style={{ fontSize: 8, color: 'var(--ink-3)', marginBottom: 2, whiteSpace: 'nowrap' }}>{formatBRL(porCavalo).replace('R$ ', '').replace(',00', '')}</div>
                  <div style={{ width: '85%', height: altura || 1, background: 'var(--accent)', borderRadius: 4 }} />
                  <div style={{ position: 'absolute', bottom: -18, fontSize: 9, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{d.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tabela detalhada */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginBottom: 12 }}>Detalhamento mensal</div>
        <div style={{ display: 'grid', gridTemplateColumns: '60px 1fr 1fr 1fr', gap: 4, fontSize: 11, color: 'var(--ink-3)', fontWeight: 600, paddingBottom: 6, borderBottom: '1px solid var(--line)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          <div>Mês</div>
          <div style={{ textAlign: 'right' }}>Saídas</div>
          <div style={{ textAlign: 'right' }}>Receitas</div>
          <div style={{ textAlign: 'right' }}>Saldo</div>
        </div>
        {dadosPorMes.map(d => (
          <div key={d.key} style={{ display: 'grid', gridTemplateColumns: '60px 1fr 1fr 1fr', gap: 4, padding: '6px 0', borderBottom: '1px solid var(--line)', fontSize: 12 }}>
            <div style={{ color: 'var(--ink-2)' }}>{d.label}</div>
            <div style={{ textAlign: 'right', color: '#dc2626' }}>{formatBRL(d.totalSaida)}</div>
            <div style={{ textAlign: 'right', color: '#16a34a' }}>{formatBRL(d.totalEntrada + d.totalFaturas)}</div>
            <div style={{ textAlign: 'right', color: d.saldo >= 0 ? '#16a34a' : '#dc2626', fontWeight: 700 }}>{formatBRL(d.saldo)}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

const ResumoSubScreen = ({ lancamentos, proprietarios = [], cavalos = [], registros = [], insumos = [], movimentacoes = [], faturasFechadas = [], faturaRef, procedimentos = [], servicos = [], custosFixos = [], custoOperacional = null }) => {
  const hoje = new Date();
  const ref = faturaRef || { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 };
  const shareCount = (c) => Math.max(1, (c.proprietarioIds || []).length || 1);
  // Epona Stud (próprio) não conta como receita.
  const empresaResumo = getEmpresa();
  proprietarios = proprietarios.filter(p => !isProprietarioProprio(p, empresaResumo));

  const meses6 = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - (5 - i), 1);
    return { ano: d.getFullYear(), mes: d.getMonth() + 1, label: ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][d.getMonth()] };
  });

  const faturamentoMes = useMemo(() => {
    const deps = { cavalos, registros, procedimentos, servicos, insumos, movimentacoes, custosFixos, custoOperacional };
    return proprietarios.map(prop => {
      const faturaFechada = faturasFechadas.find(f => f.proprietarioId === prop.id && f.ano === ref.ano && f.mes === ref.mes);
      if (faturaFechada) return { propId: prop.id, total: faturaFechada.total || 0 };
      const r = calcFaturaProprietario(prop.id, ref, deps);
      return { propId: prop.id, total: r.total };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proprietarios, cavalos, registros, insumos, movimentacoes, faturasFechadas, procedimentos, servicos, custosFixos, custoOperacional, ref]);

  const totalFaturamento = faturamentoMes.reduce((s, f) => s + f.total, 0);

  const porMes = meses6.map(m => {
    const entradas = (lancamentos || []).filter(l => l.tipo === 'entrada' && l.data?.startsWith(`${m.ano}-${String(m.mes).padStart(2, '0')}`)).reduce((s, l) => s + l.valor, 0);
    const saidas = (lancamentos || []).filter(l => l.tipo === 'saida' && l.data?.startsWith(`${m.ano}-${String(m.mes).padStart(2, '0')}`)).reduce((s, l) => s + l.valor, 0);
    return { ...m, entradas, saidas };
  });

  const totalAReceber = (lancamentos || []).filter(l => l.tipo === 'entrada' && !l.pago).reduce((s, l) => s + l.valor, 0);
  const totalAPagar = (lancamentos || []).filter(l => l.tipo === 'saida' && !l.pago).reduce((s, l) => s + l.valor, 0);
  const saldo = totalAReceber - totalAPagar;
  const maxVal = Math.max(1, ...porMes.map(m => Math.max(m.entradas, m.saidas)));

  return (
    <div style={{ padding: '12px 20px 0' }}>
      <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent)', borderRadius: 14, padding: 14, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Faturamento clientes</div>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 24, color: 'var(--accent)', marginTop: 4 }}>{formatBRL(totalFaturamento)}</div>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
          {['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][ref.mes - 1]}/{ref.ano} · {proprietarios.length} proprietários
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 11, color: '#15803d', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em' }}>A Receber</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: '#16a34a', marginTop: 4 }}>{formatBRL(totalAReceber)}</div>
          <div style={{ fontSize: 11, color: '#15803d', marginTop: 2 }}>entradas pendentes</div>
        </div>
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 11, color: '#dc2626', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em' }}>A Pagar</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: '#dc2626', marginTop: 4 }}>{formatBRL(totalAPagar)}</div>
          <div style={{ fontSize: 11, color: '#dc2626', marginTop: 2 }}>saídas pendentes</div>
        </div>
      </div>
      <div style={{ background: saldo >= 0 ? '#f0fdf4' : '#fef2f2', border: `1px solid ${saldo >= 0 ? '#bbf7d0' : '#fecaca'}`, borderRadius: 14, padding: 14, marginBottom: 20 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Saldo projetado (lançamentos)</div>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 28, color: saldo >= 0 ? '#16a34a' : '#dc2626', marginTop: 4 }}>{formatBRL(saldo)}</div>
      </div>

      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 10 }}>Últimos 6 meses (lançamentos)</div>
      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 12px', marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', height: 100 }}>
          {porMes.map(m => (
            <div key={`${m.ano}-${m.mes}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
              <div style={{ width: '100%', display: 'flex', gap: 2, alignItems: 'flex-end', height: 80 }}>
                <div style={{ flex: 1, background: '#bbf7d0', borderRadius: '3px 3px 0 0', height: `${(m.entradas / maxVal) * 80}px` }} />
                <div style={{ flex: 1, background: '#fecaca', borderRadius: '3px 3px 0 0', height: `${(m.saidas / maxVal) * 80}px` }} />
              </div>
              <div style={{ fontSize: 10, color: 'var(--ink-3)', textAlign: 'center', lineHeight: 1.2 }}>{m.label}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center', marginTop: 10 }}>
          <span style={{ fontSize: 11, color: '#15803d', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 10, height: 10, background: '#bbf7d0', display: 'inline-block', borderRadius: 2 }} />Entradas</span>
          <span style={{ fontSize: 11, color: '#dc2626', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 10, height: 10, background: '#fecaca', display: 'inline-block', borderRadius: 2 }} />Saídas</span>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// ESTOQUE · Compras de insumos e nível de estoque
// ─────────────────────────────────────────────────────────────
const CompraForm = ({ onSave, onCancel, insumos = [] }) => {
  const hoje = new Date().toLocaleDateString('sv-SE');
  const [tipo, setTipo] = useState('compra');
  const [insumoId, setInsumoId] = useState('');
  const [data, setData] = useState(hoje);
  const [qtd, setQtd] = useState('');
  const [valorUnit, setValorUnit] = useState('');
  const [fornecedor, setFornecedor] = useState('');
  const [obs, setObs] = useState('');
  const [pago, setPago] = useState(false);
  const [dataVencimento, setDataVencimento] = useState('');
  const [criarLancamento, setCriarLancamento] = useState(true);

  const insumoSel = insumos.find(i => i.id === insumoId);
  const unidade = insumoSel?.unidade || 'un';
  const valorTotal = (parseFloat(qtd) || 0) * (parseFloat(valorUnit) || 0);

  const handleInsumoChange = (id) => {
    setInsumoId(id);
    const ins = insumos.find(i => i.id === id);
    if (ins?.valorCompra) setValorUnit(String(ins.valorCompra));
  };

  const handleSave = () => {
    if (!insumoId || !data || !(parseFloat(qtd) > 0)) return;
    onSave({
      tipo,
      insumoId, data,
      qtd: parseFloat(qtd),
      unidade,
      valorUnit: tipo === 'ajuste' ? 0 : (parseFloat(valorUnit) || 0),
      valorTotal: tipo === 'ajuste' ? 0 : valorTotal,
      fornecedor: fornecedor.trim(),
      obs: obs.trim(),
      pago: tipo === 'compra' ? pago : false,
      dataVencimento: (tipo === 'compra' && !pago && dataVencimento) ? dataVencimento : null,
      criarLancamento: tipo === 'compra' ? criarLancamento : false,
    });
  };

  const inp = { border: '1px solid var(--line)', borderRadius: 10, padding: '9px 12px', fontSize: 14, fontFamily: 'var(--sans)', background: 'var(--bg)', color: 'var(--ink)', width: '100%', boxSizing: 'border-box', outline: 'none' };

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16, marginBottom: 14 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', marginBottom: 12 }}>Registrar entrada no estoque</div>

      {/* Toggle tipo */}
      <div style={{ display: 'flex', background: 'var(--soft)', borderRadius: 10, padding: 3, marginBottom: 14 }}>
        {[{ id: 'compra', label: 'Nova compra' }, { id: 'ajuste', label: 'Saldo existente' }].map(t => (
          <button key={t.id} onClick={() => setTipo(t.id)} style={{
            flex: 1, border: 'none', borderRadius: 8, padding: '7px 0',
            fontFamily: 'var(--sans)', fontSize: 13, fontWeight: tipo === t.id ? 700 : 400,
            background: tipo === t.id ? 'var(--card)' : 'transparent',
            color: tipo === t.id ? 'var(--ink)' : 'var(--ink-3)',
            cursor: 'pointer', transition: 'all 0.15s',
            boxShadow: tipo === t.id ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
          }}>{t.label}</button>
        ))}
      </div>
      {tipo === 'ajuste' && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: '#92400e' }}>
          Use para registrar o que você já tem hoje. Não gera lançamento financeiro.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>Insumo *</div>
          <select value={insumoId} onChange={e => handleInsumoChange(e.target.value)} style={{ ...inp }}>
            <option value="">Selecionar insumo…</option>
            {insumos.slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || '')).map(i => (
              <option key={i.id} value={i.id}>{i.nome}</option>
            ))}
          </select>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>
              {tipo === 'ajuste' ? 'Data do inventário *' : 'Data de entrada *'}
            </div>
            <input type="date" value={data} onChange={e => setData(e.target.value)} style={inp} />
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>Qtd ({unidade}) *</div>
            <input type="number" min="0" step="any" value={qtd} onChange={e => setQtd(e.target.value)} placeholder="0" style={inp} />
          </div>
        </div>

        {tipo === 'compra' && (<>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>Valor unit. (R$)</div>
              <input type="number" min="0" step="0.01" value={valorUnit} onChange={e => setValorUnit(e.target.value)} placeholder="0,00" style={inp} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>Total</div>
              <div style={{ ...inp, color: 'var(--ink-2)', background: 'var(--soft)' }}>{formatBRL(valorTotal)}</div>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>Fornecedor</div>
            <input value={fornecedor} onChange={e => setFornecedor(e.target.value)} placeholder="Nome do fornecedor" style={inp} />
          </div>
          {/* Toggle: registrar em Saídas ou só estoque */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 12px', background: criarLancamento ? '#f0f9ff' : 'var(--soft)', border: '1px solid ' + (criarLancamento ? '#bae6fd' : 'var(--line)'), borderRadius: 10, cursor: 'pointer' }} onClick={() => setCriarLancamento(v => !v)}>
            <div style={{ width: 20, height: 20, borderRadius: 6, border: `2px solid ${criarLancamento ? '#0284c7' : 'var(--line)'}`, background: criarLancamento ? '#0284c7' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
              {criarLancamento && <span style={{ color: '#fff', fontSize: 13, lineHeight: 1 }}>✓</span>}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 600, userSelect: 'none' }}>Registrar em Saídas (Financeiro)</div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2, lineHeight: 1.35 }}>
                {criarLancamento
                  ? 'Cria uma saída em Financeiro com esse valor.'
                  : 'Só estoque — sem lançamento financeiro. Use quando lançar boletos parcelados separadamente.'}
              </div>
            </div>
          </div>
          {criarLancamento && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--soft)', borderRadius: 10, cursor: 'pointer' }} onClick={() => setPago(v => !v)}>
              <div style={{ width: 20, height: 20, borderRadius: 6, border: `2px solid ${pago ? '#16a34a' : 'var(--line)'}`, background: pago ? '#16a34a' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.15s' }}>
                {pago && <span style={{ color: '#fff', fontSize: 13, lineHeight: 1 }}>✓</span>}
              </div>
              <span style={{ fontSize: 14, color: 'var(--ink)', userSelect: 'none' }}>Já pago</span>
            </div>
          )}
          {criarLancamento && !pago && (
            <div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>Vencimento do pagamento</div>
              <input type="date" value={dataVencimento} onChange={e => setDataVencimento(e.target.value)} style={inp} />
            </div>
          )}
        </>)}

        <div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>Observações</div>
          <input value={obs} onChange={e => setObs(e.target.value)} placeholder="Opcional" style={inp} />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button onClick={onCancel} style={{ flex: 1, border: '1px solid var(--line)', borderRadius: 10, padding: '10px 0', fontFamily: 'var(--sans)', fontSize: 14, background: 'none', color: 'var(--ink-2)', cursor: 'pointer' }}>Cancelar</button>
          <button onClick={handleSave} disabled={!insumoId || !data || !(parseFloat(qtd) > 0)} style={{ flex: 2, border: 'none', borderRadius: 10, padding: '10px 0', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700, background: 'var(--accent)', color: '#fff', cursor: 'pointer', opacity: (!insumoId || !data || !(parseFloat(qtd) > 0)) ? 0.5 : 1 }}>
            {tipo === 'ajuste' ? 'Registrar saldo' : 'Salvar compra'}
          </button>
        </div>
      </div>
    </div>
  );
};

const EstoqueSubScreen = ({ cavalos = [], insumos = [], estoqueCompras = [], addEstoqueCompra, deleteEstoqueCompra }) => {
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState(null);

  const presentes = cavalos.filter(c => c.presente !== false);
  const hoje = new Date();

  const estoquePorInsumo = useMemo(() => {
    return insumos.map(ins => {
      const compras = estoqueCompras.filter(c => c.insumoId === ins.id);
      const totalComprado = compras.reduce((s, c) => s + (c.qtd || 0), 0);
      if (totalComprado === 0 && compras.length === 0) return null;

      const consumoDias = presentes.reduce((linhas, cav) => {
        const l = consumoDiarioCavaloLive(cav, insumos);
        return linhas.concat(l.filter(x => x.insumoId === ins.id));
      }, []);
      const qtdDiaTotal = consumoDias.reduce((s, l) => s + l.qtdDia, 0);

      const primeiraCompra = compras.reduce((min, c) => (!min || c.data < min) ? c.data : min, null);
      const diasDecorridos = primeiraCompra ? Math.max(0, Math.floor((hoje - new Date(primeiraCompra + 'T00:00:00')) / 86400000)) : 0;
      const consumoAcumulado = qtdDiaTotal * diasDecorridos;
      const estoqueAtual = Math.max(0, totalComprado - consumoAcumulado);
      const diasRestantes = qtdDiaTotal > 0 ? Math.floor(estoqueAtual / qtdDiaTotal) : null;

      return { ins, compras, totalComprado, qtdDiaTotal, estoqueAtual, diasRestantes };
    }).filter(Boolean);
  }, [insumos, estoqueCompras, presentes]);

  // Ordenação: rações/insumos-chave primeiro (ordem fixa), depois com
  // consumo por qtdDiaTotal desc, depois sem consumo por nome.
  const PRIORIDADE = [
    { match: n => /prohorse\s*15/i.test(n),        rank: 1 },
    { match: n => /potros?\s*prime/i.test(n),      rank: 2 },
    { match: n => /^feno\b|\bfeno\b/i.test(n),      rank: 3 },
    { match: n => /sal.*kromium|kromium.*sal/i.test(n), rank: 4 },
    { match: n => /(óleo|oleo).*(soja)/i.test(n),   rank: 5 },
  ];
  const rankPrioritario = (nome) => {
    for (const p of PRIORIDADE) if (p.match(nome || '')) return p.rank;
    return 999;
  };
  const estoquePorInsumoOrdenado = useMemo(() => {
    return estoquePorInsumo.slice().sort((a, b) => {
      const rankA = rankPrioritario(a.ins.nome);
      const rankB = rankPrioritario(b.ins.nome);
      if (rankA !== rankB) return rankA - rankB;
      // Itens com consumo antes de itens sem consumo
      const temA = a.qtdDiaTotal > 0 ? 0 : 1;
      const temB = b.qtdDiaTotal > 0 ? 0 : 1;
      if (temA !== temB) return temA - temB;
      // Dentro do mesmo grupo: maior consumo diário no topo
      if (a.qtdDiaTotal !== b.qtdDiaTotal) return b.qtdDiaTotal - a.qtdDiaTotal;
      return (a.ins.nome || '').localeCompare(b.ins.nome || '', 'pt');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estoquePorInsumo]);

  const corEstoque = (dias) => {
    if (dias === null) return '#2563eb';
    if (dias < 7) return '#dc2626';
    if (dias < 14) return '#d97706';
    return '#16a34a';
  };
  const bgEstoque = (dias) => {
    if (dias === null) return '#eff6ff';
    if (dias < 7) return '#fef2f2';
    if (dias < 14) return '#fffbeb';
    return '#f0fdf4';
  };

  return (
    <div style={{ padding: '12px 16px 0' }}>
      {!showForm && (
        <button onClick={() => setShowForm(true)} style={{ width: '100%', border: '1px dashed var(--accent)', borderRadius: 12, padding: '11px 0', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 600, color: 'var(--accent)', background: 'var(--accent-soft)', cursor: 'pointer', marginBottom: 14 }}>
          + Registrar compra
        </button>
      )}
      {showForm && (
        <CompraForm insumos={insumos} onCancel={() => setShowForm(false)} onSave={data => { addEstoqueCompra(data); setShowForm(false); }} />
      )}

      {estoquePorInsumo.length === 0 && !showForm && (
        <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--ink-3)', fontSize: 14 }}>Nenhuma compra registrada</div>
      )}

      {estoquePorInsumoOrdenado.map(({ ins, compras, totalComprado, qtdDiaTotal, estoqueAtual, diasRestantes }) => (
        <div key={ins.id} style={{ background: bgEstoque(diasRestantes), border: `1px solid ${corEstoque(diasRestantes)}30`, borderRadius: 14, marginBottom: 10, overflow: 'hidden' }}>
          <div onClick={() => setExpandedId(expandedId === ins.id ? null : ins.id)} style={{ padding: '12px 14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 10, height: 10, borderRadius: 5, background: corEstoque(diasRestantes), flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)' }}>{ins.nome}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
                {estoqueAtual % 1 === 0 ? estoqueAtual : estoqueAtual.toFixed(1)} {ins.unidade || 'un'} em estoque
                {qtdDiaTotal > 0 && ` · ${qtdDiaTotal % 1 === 0 ? qtdDiaTotal : qtdDiaTotal.toFixed(2)} ${ins.unidade || 'un'}/dia`}
              </div>
              {(ins.unidade || 'un') === 'kg' && kgPorSacoDe(ins) && (
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1, fontStyle: 'italic' }}>
                  {fmtSacos(estoqueAtual, kgPorSacoDe(ins))} ({kgPorSacoDe(ins)} kg) em estoque{qtdDiaTotal > 0 ? ` · ${((qtdDiaTotal * 30) / kgPorSacoDe(ins)).toFixed(2).replace('.', ',')} sacos consumidos/mês` : ''}
                </div>
              )}
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              {diasRestantes !== null ? (
                <div style={{ fontSize: 13, fontWeight: 700, color: corEstoque(diasRestantes) }}>
                  {diasRestantes}d
                </div>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>sem consumo</div>
              )}
              <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 2 }}>{expandedId === ins.id ? '▲' : '▼'}</div>
            </div>
          </div>
          {expandedId === ins.id && (
            <div style={{ borderTop: '1px solid var(--line)', padding: '10px 14px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Histórico de compras</div>
              {compras.slice().sort((a, b) => b.data.localeCompare(a.data)).map(c => (
                <div key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, paddingBottom: 8, marginBottom: 8, borderBottom: '1px solid var(--line)' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {c.qtd % 1 === 0 ? c.qtd : c.qtd.toFixed(2)} {c.unidade}
                      {c.unidade === 'kg' && kgPorSacoDe(ins) && <span style={{ fontSize: 10, color: 'var(--ink-3)' }}>({fmtSacos(c.qtd, kgPorSacoDe(ins))})</span>}
                      {c.fornecedor ? ` · ${c.fornecedor}` : ''}
                      {c.tipo === 'ajuste' && <span style={{ fontSize: 10, background: '#fef9c3', color: '#854d0e', border: '1px solid #fde68a', borderRadius: 5, padding: '1px 5px' }}>saldo inicial</span>}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                      {c.data}{c.valorTotal > 0 ? ` · ${formatBRL(c.valorTotal)}` : ''}
                    </div>
                    {c.tipo !== 'ajuste' && c.valorTotal > 0 && (
                      c.pago
                        ? <div style={{ fontSize: 11, color: '#16a34a', marginTop: 1 }}>✓ Pago em {c.data}</div>
                        : <div style={{ fontSize: 11, color: c.dataVencimento && c.dataVencimento < new Date().toLocaleDateString('sv-SE') ? '#dc2626' : '#d97706', marginTop: 1 }}>
                            {c.dataVencimento ? `Vence ${c.dataVencimento}` : 'Pagamento pendente'}
                          </div>
                    )}
                  </div>
                  <button onClick={() => { const msg = c.lancamentoId ? 'Excluir esta entrada? O lançamento financeiro vinculado também será removido.' : 'Excluir esta entrada do estoque?'; if (window.confirm(msg)) deleteEstoqueCompra(c.id); }} style={{ background: 'none', border: '1px solid #fca5a5', borderRadius: 6, padding: '2px 8px', fontSize: 11, color: '#dc2626', cursor: 'pointer', fontFamily: 'var(--sans)', flexShrink: 0 }}>×</button>
                </div>
              ))}
              {compras.length === 0 && <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>Nenhuma compra</div>}
            </div>
          )}
        </div>
      ))}
      <div style={{ fontSize: 11, color: 'var(--ink-3)', textAlign: 'center', padding: '8px 0 12px' }}>
        Estoque visual · não bloqueia registros ou faturas
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// NOSSOS CUSTOS · cavalos do Epona Stud (próprios e cota em compartilhados)
// ─────────────────────────────────────────────────────────────
const NossosCustosSubScreen = ({ proprietarios = [], cavalos = [], registros = [], insumos = [], movimentacoes = [], procedimentos = [], custosFixos = [], custoOperacional = null, faturaRef, partos = [] }) => {
  const hoje = new Date();
  const [ref, setRef] = useState(faturaRef || { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 });
  const empresa = getEmpresa();
  const proprioId = getProprietarioProprioId(proprietarios, empresa);
  const ehPotroAoPe = (c) => ehPotroAoPeHoje(c);

  if (!proprioId) {
    return (
      <div style={{ padding: 24, color: 'var(--ink-2)', fontSize: 13, lineHeight: 1.5 }}>
        Nenhum proprietário está casando com o nome da empresa <b>{empresa?.nome || 'Epona Stud'}</b>.
        <br /><br />
        Para usar este painel, cadastre um proprietário com o <b>mesmo nome</b> da empresa em <i>Cadastros · Proprietários</i>.
      </div>
    );
  }

  const navMes = (delta) => {
    setRef(prev => {
      let m = prev.mes + delta, a = prev.ano;
      if (m < 1) { m = 12; a--; }
      if (m > 12) { m = 1; a++; }
      return { ano: a, mes: m };
    });
  };

  // Nossos cavalos = onde aparecemos como proprietário. Filtra animais já saídos sem atividade no mês.
  const nossosCavalos = cavalos
    .filter(c => (c.proprietarioIds || []).includes(proprioId) || c.proprietarioId === proprioId)
    .filter(c => cavaloAtivoNoMes(c, ref, movimentacoes, registros, procedimentos));

  // Custo fixo do mês — mesma base da fatura (valor fixo do custo
  // operacional, ou as saídas lançadas quando não há valor fixo).
  const cfTotalMes = baseRateioMes(custosFixos, chaveMes(ref.ano, ref.mes), custoOperacional).total;
  const nPagantesHaras = cavalos.filter(c => c.presente !== false && !ehPotroAoPe(c)).length;
  const cfPorCavaloMes = nPagantesHaras > 0 ? cfTotalMes / nPagantesHaras : 0;

  // Por cavalo nosso: nossa cota dos consumos + custo fixo cota.
  const linhasCavalo = nossosCavalos.map(cav => {
    const totalProp = Math.max(1, (cav.proprietarioIds || []).length || 1);
    const minhaCota = 1 / totalProp;
    const integral = totalProp === 1;

    // Consumo nutricional (perfil) a valor de compra
    const perfil = calcCustoCompraPerfilMes(cav, ref, movimentacoes, insumos);
    const perfilCota = perfil.total * minhaCota;

    // Insumos avulsos do mês a valor de compra
    const regsCav = registros.filter(r => {
      if (r.cavaloId !== cav.id) return false;
      if (!r.data) return true;
      const d = new Date(r.data + 'T12:00:00');
      return d.getFullYear() === ref.ano && d.getMonth() + 1 === ref.mes;
    });
    const avulsosBruto = regsCav.reduce((s, r) => {
      const ins = insumos.find(i => i.id === r.insumoId);
      const val = Number(ins?.valorCompra ?? ins?.valorVenda ?? 0) || 0;
      return s + val * r.qtd;
    }, 0);
    const avulsosCota = avulsosBruto * minhaCota;

    // Procedimentos avulsos do mês (cobrado é o que se paga ao prestador)
    const procsCav = procedimentos.filter(p => {
      if (p.cavaloId !== cav.id) return false;
      if (!p.data) return false;
      const d = new Date(p.data + 'T12:00:00');
      return d.getFullYear() === ref.ano && d.getMonth() + 1 === ref.mes;
    });
    // Assistência ao parto entra pelo custo do insumo (como quando era
    // lançada como insumo), não pelo preço cobrado do proprietário.
    const procsBruto = procsCav.reduce((s, p) => s + (p.servicoId === SERVICO_ASSISTENCIA_PARTO ? custoAssistenciaParto(p, insumos, qtdAssistenciaDoProcedimento(p, partos)) : (p.total || 0)), 0);
    const procsCota = procsBruto * minhaCota;

    // Custo fixo cota (cavalos potro ao pé não pagam custo fixo)
    const { dias, total: totalDias } = calcDias(cav, ref, movimentacoes);
    const cfBruto = ehPotroAoPe(cav) ? 0 : cfPorCavaloMes * (totalDias > 0 ? dias / totalDias : 0);
    const cfCota = cfBruto * minhaCota;

    const total = perfilCota + avulsosCota + procsCota + cfCota;
    return { cav, integral, totalProp, minhaCota, dias, totalDias, perfilCota, avulsosCota, procsCota, cfCota, total };
  }).sort((a, b) => b.total - a.total);

  const totalGeral = linhasCavalo.reduce((s, l) => s + l.total, 0);
  const totalPerfil = linhasCavalo.reduce((s, l) => s + l.perfilCota, 0);
  const totalAvulsos = linhasCavalo.reduce((s, l) => s + l.avulsosCota, 0);
  const totalProcs = linhasCavalo.reduce((s, l) => s + l.procsCota, 0);
  const totalCf = linhasCavalo.reduce((s, l) => s + l.cfCota, 0);

  return (
    <div>
      <div style={{ padding: '12px 20px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => navMes(-1)} style={{ background: 'none', border: 'none', padding: '6px 12px', fontSize: 22, color: 'var(--ink-2)', cursor: 'pointer' }}>‹</button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)' }}>{MESES[ref.mes - 1]} · {ref.ano}</div>
        </div>
        <button onClick={() => navMes(1)} style={{ background: 'none', border: 'none', padding: '6px 12px', fontSize: 22, color: 'var(--ink-2)', cursor: 'pointer' }}>›</button>
      </div>

      <div style={{ padding: '12px 20px 0' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, padding: '16px' }}>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Nosso custo no mês
          </div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 32, color: 'var(--ink)', letterSpacing: '-0.02em', marginTop: 4 }}>
            {formatBRL(totalGeral)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4 }}>
            {nossosCavalos.length} cavalo{nossosCavalos.length !== 1 ? 's' : ''} · valor de compra dos insumos
          </div>
          <div style={{ borderTop: '1px dashed var(--line)', marginTop: 10, paddingTop: 10, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12, color: 'var(--ink-2)' }}>
            <div>Ração / feno / suplem.: <b>{formatBRL(totalPerfil)}</b></div>
            <div>Insumos avulsos: <b>{formatBRL(totalAvulsos)}</b></div>
            <div>Procedimentos: <b>{formatBRL(totalProcs)}</b></div>
            <div>Cota custo fixo: <b>{formatBRL(totalCf)}</b></div>
          </div>
        </div>
      </div>

      <div style={{ padding: '14px 20px 0' }}>
        <h2 style={{ fontFamily: 'var(--serif)', fontSize: 16, fontWeight: 400, margin: '0 0 8px', color: 'var(--ink-2)' }}>Por cavalo</h2>
        {linhasCavalo.length === 0 && (
          <div style={{ padding: 16, fontSize: 13, color: 'var(--ink-3)' }}>Nenhum cavalo nosso neste mês.</div>
        )}
        {linhasCavalo.map(l => (
          <div key={l.cav.id} style={{
            background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
            padding: '12px 14px', marginBottom: 8,
          }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>
                {l.cav.nome}
                {!l.integral && (
                  <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--ink-3)' }}>· nossa cota {(l.minhaCota * 100).toFixed(0)}% ({l.totalProp} prop.)</span>
                )}
                {l.integral && (
                  <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--accent)' }}>· 100% nosso</span>
                )}
              </div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{formatBRL(l.total)}</div>
            </div>
            <div style={{ marginTop: 6, fontSize: 11, color: 'var(--ink-3)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
              {l.perfilCota > 0 && <div>Ração/feno/suplem.: {formatBRL(l.perfilCota)}</div>}
              {l.avulsosCota > 0 && <div>Avulsos: {formatBRL(l.avulsosCota)}</div>}
              {l.procsCota > 0 && <div>Procedimentos: {formatBRL(l.procsCota)}</div>}
              {l.cfCota > 0 && <div>Cota custo fixo: {formatBRL(l.cfCota)}</div>}
            </div>
            <div style={{ marginTop: 4, fontSize: 10, color: 'var(--ink-3)' }}>
              {l.dias}/{l.totalDias} dias{ehPotroAoPe(l.cav) ? ' · potro ao pé (sem custo fixo)' : ''}
            </div>
          </div>
        ))}
      </div>

      <div style={{ padding: '16px 20px 20px', fontSize: 11, color: 'var(--ink-3)', lineHeight: 1.5 }}>
        Inclui apenas a parte que cabe ao Epona Stud. Insumos contabilizados a <b>valor de compra</b>. Procedimentos a valor cobrado pelo prestador. Custo fixo distribuído entre todos os cavalos presentes (exceto potros ao pé).
      </div>
    </div>
  );
};

const FinanceiroScreen = ({ partos = [], setScreen, setSelected, registros, insumos, proprietarios, cavalos, movimentacoes, faturaRef, setFaturaRef, faturasFechadas, procedimentos, servicos, lancamentos = [], addLancamento, updateLancamento, deleteLancamento, recorrencias = [], addRecorrencia, deleteRecorrencia, updateRecorrencia, estoqueCompras = [], addEstoqueCompra, deleteEstoqueCompra, currentUser, custosFixos = [], custoOperacional = null, avisoValorFixo = null, onTentarValorFixo = null, updateCustoFixo, deleteCustoFixo, proprietariosTodos, cavalosTodos, empresaInfo = null, updateEmpresaInfo = null }) => {
  const isAdmin = currentUser?.role === 'admin';
  const [subTab, setSubTab] = useState('faturas');
  const subTabs = isAdmin
    ? [{ id: 'faturas', label: 'Faturas' }, { id: 'entradas', label: 'Entradas' }, { id: 'saidas', label: 'Saídas' }, { id: 'nossos', label: 'Nossos' }, { id: 'grafico', label: 'Gráfico' }, { id: 'estoque', label: 'Estoque' }, { id: 'resumo', label: 'Resumo' }]
    : [{ id: 'faturas', label: 'Faturas' }];

  return (
    <div style={{ paddingBottom: 90 }}>
      <TopBar title="Financeiro" />
      <div style={{ display: 'flex', borderBottom: '1px solid var(--line)', background: 'var(--bg)', padding: '0 16px', overflowX: 'auto', flexShrink: 0, WebkitOverflowScrolling: 'touch' }}>
        {subTabs.map(t => (
          <button key={t.id} onClick={() => setSubTab(t.id)} style={{
            flexShrink: 0, border: 'none', background: 'none', padding: '10px 10px',
            fontFamily: 'var(--sans)', fontSize: 13, fontWeight: subTab === t.id ? 700 : 400,
            color: subTab === t.id ? 'var(--accent)' : 'var(--ink-3)',
            borderBottom: subTab === t.id ? '2px solid var(--accent)' : '2px solid transparent',
            cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap',
          }}>{t.label}</button>
        ))}
        {(isAdmin || currentUser?.role === 'vet') && (
          <button onClick={() => setScreen('consumo')} style={{
            flexShrink: 0, border: 'none', background: 'none', padding: '10px 8px',
            fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 400,
            color: 'var(--ink-3)', cursor: 'pointer', whiteSpace: 'nowrap',
          }}>Consumo ›</button>
        )}
        {isAdmin && (
          <button onClick={() => setScreen('custosFixos')} style={{
            flexShrink: 0, border: 'none', background: 'none', padding: '10px 8px',
            fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 400,
            color: 'var(--ink-3)', cursor: 'pointer', whiteSpace: 'nowrap',
          }}>Custos Fixos ›</button>
        )}
      </div>
      {subTab === 'faturas' && (
        <FaturaListaScreen setScreen={setScreen} setSelected={setSelected} registros={registros} insumos={insumos} proprietarios={proprietarios} cavalos={cavalos} movimentacoes={movimentacoes} faturaRef={faturaRef} setFaturaRef={setFaturaRef} faturasFechadas={faturasFechadas} procedimentos={procedimentos} servicos={servicos} custosFixos={custosFixos} custoOperacional={custoOperacional} avisoValorFixo={isAdmin ? avisoValorFixo : null} onTentarValorFixo={onTentarValorFixo} proprietariosTodos={proprietariosTodos} cavalosTodos={cavalosTodos} empresaInfo={empresaInfo} updateEmpresaInfo={updateEmpresaInfo} />
      )}
      {subTab === 'entradas' && isAdmin && (
        <LancamentosSubScreen tipo="entrada" lancamentos={lancamentos} addLancamento={addLancamento} updateLancamento={updateLancamento} deleteLancamento={deleteLancamento} recorrencias={recorrencias} addRecorrencia={addRecorrencia} deleteRecorrencia={deleteRecorrencia} updateRecorrencia={updateRecorrencia} />
      )}
      {subTab === 'saidas' && isAdmin && (
        <LancamentosSubScreen tipo="saida" lancamentos={lancamentos} addLancamento={addLancamento} updateLancamento={updateLancamento} deleteLancamento={deleteLancamento} recorrencias={recorrencias} addRecorrencia={addRecorrencia} deleteRecorrencia={deleteRecorrencia} updateRecorrencia={updateRecorrencia} custosFixos={custosFixos} updateCustoFixo={updateCustoFixo} deleteCustoFixo={deleteCustoFixo} setScreen={setScreen} />
      )}
      {subTab === 'nossos' && isAdmin && (
        <NossosCustosSubScreen proprietarios={proprietarios} cavalos={cavalos} registros={registros} insumos={insumos} movimentacoes={movimentacoes} procedimentos={procedimentos} custosFixos={custosFixos} custoOperacional={custoOperacional} faturaRef={faturaRef} partos={partos} />
      )}
      {subTab === 'grafico' && isAdmin && (
        <GraficoFinanceiroSubScreen lancamentos={lancamentos} custosFixos={custosFixos} faturasFechadas={faturasFechadas} cavalos={cavalos} />
      )}
      {subTab === 'estoque' && isAdmin && (
        <EstoqueSubScreen cavalos={cavalos} insumos={insumos} estoqueCompras={estoqueCompras} addEstoqueCompra={addEstoqueCompra} deleteEstoqueCompra={deleteEstoqueCompra} />
      )}
      {subTab === 'resumo' && isAdmin && (
        <ResumoSubScreen lancamentos={lancamentos} proprietarios={proprietarios} cavalos={cavalos} registros={registros} insumos={insumos} movimentacoes={movimentacoes} faturasFechadas={faturasFechadas} faturaRef={faturaRef} procedimentos={procedimentos} servicos={servicos} custosFixos={custosFixos} custoOperacional={custoOperacional} />
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// CONSUMO · Projeção nutricional por período
// ─────────────────────────────────────────────────────────────
// Quantidade em sacos. O peso do saco vem do cadastro da ração
// (kgPorSacoDe em utils/pedidoRacao.js); 30 kg é só o padrão antigo.
const fmtSacos = (kg, kgSaco = 30) => {
  if (kg <= 0 || !(kgSaco > 0)) return '';
  const sacos = kg / kgSaco;
  if (Math.abs(sacos - Math.round(sacos)) < 0.05) return `≈ ${Math.round(sacos)} saco${Math.round(sacos) !== 1 ? 's' : ''}`;
  return `≈ ${sacos.toFixed(2).replace('.', ',')} sacos`;
};

const PERIODOS = [
  { id: 'dia', label: 'Dia', dias: 1 },
  { id: 'semana', label: 'Semana', dias: 7 },
  { id: 'quinzena', label: 'Quinzena', dias: 15 },
  { id: 'mes', label: 'Mês', dias: 30 },
];

const consumoDiarioCavaloLive = (cav, insumos) => {
  if (!cav.nutricao) return [];
  const n = cav.nutricao;
  const findIns = id => (insumos || []).find(i => i.id === id);
  const linhas = [];

  // Ração
  if (n.racaoId) {
    const racao = findIns(n.racaoId);
    if (racao) {
      const kgDia = (n.racaoKgManha || 0) + (n.racaoKgTarde || 0) + (n.comeAlmoco ? (n.racaoKgAlmoco || 0) : 0);
      if (kgDia > 0) linhas.push({ insumoId: racao.id, nome: racao.nome, qtdDia: kgDia, unidade: racao.unidade || 'kg', valorUnit: racao.valorCompra || 0 });
    }
  }

  // Feno
  if ((n.fenoKgDia || 0) > 0) {
    const feno = (insumos || []).find(i => norm(i.nome).includes('feno'));
    if (feno) linhas.push({ insumoId: feno.id, nome: feno.nome, qtdDia: n.fenoKgDia, unidade: feno.unidade || 'kg', valorUnit: feno.valorCompra || 0 });
  }

  // Óleo
  if ((n.oleoMlDia || 0) > 0) {
    const oleo = findIns('i_oleo') || (insumos || []).find(i => norm(i.nome).includes('leo'));
    if (oleo) linhas.push({ insumoId: oleo.id, nome: oleo.nome, qtdDia: n.oleoMlDia, unidade: oleo.unidade || 'ml', valorUnit: oleo.valorCompra || 0 });
  }

  // Sal Kromium (nutrição base)
  const _salDiaCL = (Number(n.salKromiumGManha) || 0) + (Number(n.salKromiumGTarde) || 0);
  if (_salDiaCL > 0) {
    const sal = (insumos || []).find(i => /sal/i.test(i.nome || '') && /kromium/i.test(i.nome || ''));
    if (sal) linhas.push({ insumoId: sal.id, nome: sal.nome, qtdDia: _salDiaCL, unidade: sal.unidade || 'g', valorUnit: sal.valorCompra || 0 });
  }

  // Suplementos
  for (const s of (n.suplementos || [])) {
    const ins = findIns(s.insumoId);
    if (!ins) continue;
    linhas.push({ insumoId: ins.id, nome: ins.nome, qtdDia: s.qtdDia, unidade: ins.unidade || 'un', valorUnit: ins.valorCompra || 0 });
  }

  // Periódicos
  for (const p of (n.periodicos || [])) {
    const ins = findIns(p.insumoId);
    if (!ins) continue;
    const freqDias = p.frequencia === 'quinzenal' ? 14 : p.frequencia === 'semanal' ? 7 : p.frequencia === 'diario' ? 1 : p.frequencia?.startsWith('cada') ? parseInt(p.frequencia.replace('cada', '')) || 7 : 7;
    linhas.push({ insumoId: ins.id, nome: ins.nome + ' (periódico)', qtdDia: p.qtd / freqDias, unidade: ins.unidade || 'un', valorUnit: ins.valorCompra || 0 });
  }

  return linhas;
};

const ConsumoScreen = ({ setScreen, cavalos = [], insumos = [], custosFixos = [], custoOperacional = null, proprietarios = [] }) => {
  const [periodo, setPeriodo] = useState('semana');
  const [busca, setBusca] = useState('');
  const [abertos, setAbertos] = useState({});
  const p = PERIODOS.find(x => x.id === periodo) || PERIODOS[1];

  const presentes = cavalos.filter(c => c.presente !== false);
  const buscaTrim = busca.trim();
  const filtrados = buscaTrim
    ? presentes.filter(c => {
        const matchCav = norm(c.nome).includes(norm(buscaTrim)) || norm(c.baia || '').includes(norm(buscaTrim));
        if (matchCav) return true;
        const ownerIds = c.proprietarioIds && c.proprietarioIds.length > 0 ? c.proprietarioIds : (c.proprietarioId ? [c.proprietarioId] : []);
        return ownerIds.some(pid => {
          const prop = proprietarios.find(x => x.id === pid);
          return prop && norm(prop.nome).includes(norm(buscaTrim));
        });
      })
    : presentes;

  // ── Custo Fixo rateado por cavalo (mês corrente) ──
  // Potros ao pé não entram no rateio: estão associados financeiramente à mãe (1 mensalidade cobre ambos)
  const ehPotroAoPe = (c) => ehPotroAoPeHoje(c);
  const hoje = new Date();
  const mesAtual = chaveMes(hoje.getFullYear(), hoje.getMonth() + 1);
  const baseCf = baseRateioMes(custosFixos, mesAtual, custoOperacional);
  const cfTotalMes = baseCf.total;
  const nPresentes = presentes.length;
  const nPagantes = presentes.filter(c => !ehPotroAoPe(c)).length; // unidades cobradoras (mãe inclui potro ao pé)
  const custoFixoPorCavaloMes = nPagantes > 0 ? cfTotalMes / nPagantes : 0;
  const custoFixoPorCavaloDia = custoFixoPorCavaloMes / 30; // base 30 dias
  const custoFixoPorCavaloPeriodo = custoFixoPorCavaloDia * p.dias;

  const isIncluso = (ins) => !!ins?.incluidoMensalidade || ins?.categoria === 'nutricao_base' || ins?.categoria === 'racao';

  // Calcula o consumo de TODOS os presentes (não depende do filtro de busca) —
  // necessário para a média correta por cavalo do haras inteiro
  const allConsumo = presentes.map(cav => ({
    cav,
    linhas: consumoDiarioCavaloLive(cav, insumos),
  }));
  const allInclusoDiaHaras = allConsumo.reduce((s, r) =>
    s + r.linhas.reduce((sl, l) => {
      const ins = insumos.find(i => i.id === l.insumoId);
      return isIncluso(ins) ? sl + l.valorUnit * l.qtdDia : sl;
    }, 0)
  , 0);
  // Média por "unidade cobrável" (mãe + potro ao pé = 1 unidade) — divide por pagantes
  const inclusoPorCavaloDia = nPagantes > 0 ? allInclusoDiaHaras / nPagantes : 0;
  const inclusoPorCavaloPeriodo = inclusoPorCavaloDia * p.dias;
  const absorvidoPorCavaloPeriodo = inclusoPorCavaloPeriodo + custoFixoPorCavaloPeriodo;

  // Lista filtrada para visualização (busca afeta isso)
  const rows = filtrados.map(cav => {
    const consumoCav = allConsumo.find(r => r.cav.id === cav.id);
    const linhas = consumoCav?.linhas || [];
    const nutricaoDia = linhas.reduce((s, l) => s + l.valorUnit * l.qtdDia, 0);
    const inclusoDia = linhas.reduce((s, l) => {
      const ins = insumos.find(i => i.id === l.insumoId);
      return isIncluso(ins) ? s + l.valorUnit * l.qtdDia : s;
    }, 0);
    const nutricaoPeriodo = nutricaoDia * p.dias;
    const inclusoPeriodo = inclusoDia * p.dias;
    // Potro ao pé NÃO recebe rateio de custo fixo (financeiramente vinculado à mãe)
    const custoFixoCav = ehPotroAoPe(cav) ? 0 : custoFixoPorCavaloPeriodo;
    const totalPeriodo = nutricaoPeriodo + custoFixoCav;
    return { cav, linhas, nutricaoDia, nutricaoPeriodo, inclusoPeriodo, custoFixoPeriodo: custoFixoCav, totalPeriodo, ehPotroAoPe: ehPotroAoPe(cav) };
  }).filter(r => r.linhas.length > 0 || busca.trim());

  const totalNutricaoGeral = rows.reduce((s, r) => s + r.nutricaoPeriodo, 0);
  const totalCustoFixoGeral = rows.reduce((s, r) => s + r.custoFixoPeriodo, 0);
  const totalGeral = totalNutricaoGeral + totalCustoFixoGeral;

  // Agrupa por proprietário, em ordem alfabética.
  // Cavalo com múltiplos donos aparece em CADA acordeão, com cobrança rateada.
  const gruposPorProprietario = (() => {
    const map = {};
    rows.forEach(r => {
      const ownerIds = r.cav.proprietarioIds && r.cav.proprietarioIds.length > 0
        ? r.cav.proprietarioIds
        : (r.cav.proprietarioId ? [r.cav.proprietarioId] : []);
      const ids = ownerIds.length > 0 ? ownerIds : ['_sem'];
      const share = Math.max(1, ids.length);
      ids.forEach(pid => {
        const prop = pid === '_sem'
          ? { id: '_sem', nome: 'Sem proprietário' }
          : (proprietarios.find(x => x.id === pid) || { id: pid, nome: 'Proprietário não encontrado' });
        if (!map[pid]) map[pid] = { proprietario: prop, rows: [] };
        const inclusoPeriodoCav = r.inclusoPeriodo / share;
        const custoFixoPeriodoCav = r.custoFixoPeriodo / share;
        const absorvidoPeriodo = inclusoPeriodoCav + custoFixoPeriodoCav;
        const mensalidadeBase = Number(r.cav.mensalidade) || 0;
        const mensalidadeCobrada = (mensalidadeBase / share) * (p.dias / 30);
        const margem = mensalidadeCobrada - absorvidoPeriodo;
        map[pid].rows.push({
          ...r,
          share,
          nutricaoPeriodo: r.nutricaoPeriodo / share,
          inclusoPeriodo: inclusoPeriodoCav,
          custoFixoPeriodo: custoFixoPeriodoCav,
          totalPeriodo: r.totalPeriodo / share,
          absorvidoPeriodo,
          mensalidadeCobrada,
          margem,
        });
      });
    });
    return Object.values(map)
      .map(g => ({
        ...g,
        rows: [...g.rows].sort((a, b) => a.cav.nome.localeCompare(b.cav.nome, 'pt')),
        totalGrupo: g.rows.reduce((s, r) => s + r.totalPeriodo, 0),
        totalNutricao: g.rows.reduce((s, r) => s + r.nutricaoPeriodo, 0),
        totalCustoFixo: g.rows.reduce((s, r) => s + r.custoFixoPeriodo, 0),
      }))
      .sort((a, b) => a.proprietario.nome.localeCompare(b.proprietario.nome, 'pt'));
  })();

  // Auto-expandir todos quando há busca
  const isBuscando = !!buscaTrim;

  const porInsumo = {};
  rows.forEach(r => r.linhas.forEach(l => {
    if (!porInsumo[l.nome]) porInsumo[l.nome] = { qtd: 0, unidade: l.unidade, valor: 0, insumoId: l.insumoId };
    porInsumo[l.nome].qtd += l.qtdDia * p.dias;
    porInsumo[l.nome].valor += l.valorUnit * l.qtdDia * p.dias;
  }));

  return (
    <div style={{ paddingBottom: 100 }}>
      <TopBar title="Consumo" onBack={() => setScreen('faturas')} />

      <div style={{ padding: '10px 16px', display: 'flex', gap: 8 }}>
        {PERIODOS.map(pp => (
          <button key={pp.id} onClick={() => setPeriodo(pp.id)} style={{
            flex: 1, border: `1px solid ${periodo === pp.id ? 'var(--accent)' : 'var(--line)'}`,
            borderRadius: 10, padding: '8px 4px', fontSize: 12, fontWeight: periodo === pp.id ? 700 : 400,
            color: periodo === pp.id ? 'var(--accent)' : 'var(--ink-3)',
            background: periodo === pp.id ? 'var(--accent-soft)' : 'var(--card)',
            cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>{pp.label}</button>
        ))}
      </div>

      <div style={{ padding: '0 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: '9px 14px' }}>
          <Icon name="search" size={16} color="var(--ink-3)" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cavalo ou baia…"
            style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)' }} />
          {busca && <button onClick={() => setBusca('')} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ink-3)', fontSize: 16 }}>×</button>}
        </div>
      </div>

      {/* Total geral com breakdown */}
      <div style={{ padding: '0 16px', marginBottom: 12 }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Custo total / {p.label.toLowerCase()}</div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 26, color: 'var(--ink)', marginTop: 2 }}>{formatBRL(totalGeral)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Base de cálculo</div>
              <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 2 }}>valor de compra</div>
              <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 2 }}>{rows.length} cavalos · {p.dias} dia{p.dias !== 1 ? 's' : ''}</div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 10, padding: '8px 10px' }}>
              <div style={{ fontSize: 9, color: '#92400e', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>🌾 Itens de Consumo</div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: '#92400e', marginTop: 2, fontWeight: 600 }}>{formatBRL(totalNutricaoGeral)}</div>
            </div>
            <div style={{ background: '#dcfce7', border: '1px solid #86efac', borderRadius: 10, padding: '8px 10px' }}>
              <div style={{ fontSize: 9, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>🏛️ Custo Fixo</div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: '#166534', marginTop: 2, fontWeight: 600 }}>{formatBRL(totalCustoFixoGeral)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Pedido de ração */}
      <div style={{ padding: '0 16px', marginBottom: 8 }}>
        <div onClick={() => setScreen('pedidoRacao')} style={{ cursor: 'pointer', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Pedido de ração</div>
            <div style={{ fontSize: 13, color: 'var(--ink)', marginTop: 2 }}>Quanto pedir de cada ração até a próxima entrega</div>
          </div>
          <div style={{ fontSize: 20, color: 'var(--ink-3)' }}>›</div>
        </div>
      </div>

      {/* Custo fixo rateado / cavalo no período */}
      <div style={{ padding: '0 16px', marginBottom: 8 }}>
        <div onClick={() => setScreen('custosFixos')} style={{ cursor: 'pointer', background: 'linear-gradient(135deg, #3d6043, #2d4a32)', borderRadius: 14, padding: '12px 16px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Custo fixo rateado / unidade / {p.label.toLowerCase()}</div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 22, marginTop: 2 }}>{formatBRL(custoFixoPorCavaloPeriodo)}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', marginTop: 4 }}>
              Base mês: {formatBRL(custoFixoPorCavaloMes)} · {baseCf.fixo ? <>valor fixo do custo operacional {formatBRL(baseCf.total)}</> : <>{formatBRL(baseCf.actuals)} reais + {formatBRL(baseCf.provisao)} provisão</>} ÷ {nPagantes} unidades cobráveis
              {nPresentes - nPagantes > 0 && ` (${nPresentes - nPagantes} potros ao pé vinculados às mães)`}
            </div>
          </div>
          <div style={{ fontSize: 20, color: 'rgba(255,255,255,0.6)' }}>›</div>
        </div>
      </div>

      {/* Custo absorvido pelo haras / cavalo (mensalidade ideal) */}
      <div style={{ padding: '0 16px', marginBottom: 14 }}>
        <div style={{ background: 'linear-gradient(135deg, #b45309, #92400e)', borderRadius: 14, padding: '12px 16px', color: '#fff' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>💰 Custo absorvido / unidade cobrável / {p.label.toLowerCase()}</div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 24, marginTop: 2 }}>{formatBRL(absorvidoPorCavaloPeriodo)}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', marginTop: 4, lineHeight: 1.5 }}>
              {formatBRL(inclusoPorCavaloPeriodo)} ração/feno/sal (incluso) + {formatBRL(custoFixoPorCavaloPeriodo)} custo fixo · média de {nPagantes} unidades cobráveis
              {nPresentes - nPagantes > 0 && ` (${nPresentes - nPagantes} potros ao pé fazem parte da mensalidade da mãe)`}
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', marginTop: 6, fontStyle: 'italic', lineHeight: 1.5 }}>
              Mínimo da mensalidade para cobrir custos. Margem sobre este valor é seu lucro.
              <br />⚠ Só conta itens marcados como "incluso na mensalidade" (Cadastros → Insumos → Editar). Feno e Sal Mineral precisam estar marcados.
            </div>
          </div>
        </div>
      </div>

      {Object.keys(porInsumo).length > 0 && (
        <div style={{ padding: '0 16px', marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 8 }}>Totais por insumo</div>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
            {Object.entries(porInsumo).map(([nome, info], idx, arr) => {
              const kgSaco = info.unidade === 'kg' ? kgPorSacoDe(insumos.find(i => i.id === info.insumoId)) : null;
              const mostrarSacos = !!kgSaco;
              return (
                <div key={nome} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', borderBottom: idx < arr.length - 1 ? '1px solid var(--line)' : 'none' }}>
                  <span style={{ fontSize: 13, color: 'var(--ink)' }}>{nome}</span>
                  <span style={{ fontSize: 13, color: 'var(--ink-2)', fontWeight: 600, textAlign: 'right' }}>
                    {info.qtd % 1 === 0 ? info.qtd : info.qtd.toFixed(1)} {info.unidade} · {formatBRL(info.valor)}
                    {mostrarSacos && <div style={{ fontSize: 10, color: 'var(--ink-3)', fontWeight: 400, marginTop: 2 }}>{fmtSacos(info.qtd, kgSaco)} ({kgSaco} kg)</div>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ padding: '0 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)' }}>Por proprietário · {p.label.toLowerCase()}</div>
          {gruposPorProprietario.length > 1 && !isBuscando && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => { const all = {}; gruposPorProprietario.forEach(g => all[g.proprietario.id] = true); setAbertos(all); }} style={{ background: 'none', border: 'none', fontSize: 10, color: 'var(--accent)', cursor: 'pointer', fontFamily: 'var(--sans)', textDecoration: 'underline' }}>Expandir tudo</button>
              <button onClick={() => setAbertos({})} style={{ background: 'none', border: 'none', fontSize: 10, color: 'var(--ink-3)', cursor: 'pointer', fontFamily: 'var(--sans)', textDecoration: 'underline' }}>Recolher tudo</button>
            </div>
          )}
        </div>
        {gruposPorProprietario.length === 0 && (
          <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--ink-3)', fontSize: 14 }}>
            {buscaTrim ? 'Nenhum cavalo ou proprietário encontrado' : 'Nenhum cavalo com plano nutricional'}
          </div>
        )}
        {gruposPorProprietario.map(grupo => {
          const aberto = isBuscando || !!abertos[grupo.proprietario.id];
          return (
            <div key={grupo.proprietario.id} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, marginBottom: 8, overflow: 'hidden' }}>
              <button onClick={() => !isBuscando && setAbertos(prev => ({ ...prev, [grupo.proprietario.id]: !prev[grupo.proprietario.id] }))} style={{ width: '100%', background: 'none', border: 'none', padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, cursor: isBuscando ? 'default' : 'pointer', textAlign: 'left' }}>
                <span style={{ fontSize: 12, color: 'var(--ink-3)', transform: aberto ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s', display: 'inline-block', width: 12 }}>›</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>{grupo.proprietario.nome}</div>
                  <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>{grupo.rows.length} cavalo{grupo.rows.length !== 1 ? 's' : ''}</div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--accent)', fontWeight: 700 }}>{formatBRL(grupo.totalGrupo)}</div>
                  <div style={{ fontSize: 9, color: 'var(--ink-3)', marginTop: 1 }}>{formatBRL(grupo.totalNutricao)} + {formatBRL(grupo.totalCustoFixo)} fixo</div>
                </div>
              </button>
              {aberto && (
                <div style={{ background: 'var(--soft)', padding: '4px 10px 10px' }}>
                  {grupo.rows.map(({ cav, linhas, nutricaoPeriodo, inclusoPeriodo, custoFixoPeriodo, totalPeriodo, share, absorvidoPeriodo, mensalidadeCobrada, margem, ehPotroAoPe }) => {
                    const cobradoNaFatura = nutricaoPeriodo - inclusoPeriodo;
                    const lucrativo = margem >= 0;
                    return (
                    <div key={cav.id + '_' + grupo.proprietario.id} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', marginTop: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                        <div>
                          <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {cav.nome}
                            {share > 1 && <span style={{ fontSize: 9, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', borderRadius: 5, padding: '1px 6px', fontWeight: 700, letterSpacing: '0.04em' }}>1/{share}</span>}
                            {ehPotroAoPe && <span style={{ fontSize: 9, background: '#dbeafe', color: '#1e40af', border: '1px solid #93c5fd', borderRadius: 5, padding: '1px 6px', fontWeight: 700, letterSpacing: '0.04em' }}>POTRO AO PÉ · MÃE</span>}
                          </div>
                          {cav.baia && <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>{cav.baia}</div>}
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--accent)', fontWeight: 700 }}>{formatBRL(totalPeriodo)}</div>
                          <div style={{ fontSize: 9, color: 'var(--ink-3)', marginTop: 1 }}>
                            {formatBRL(nutricaoPeriodo)}{!ehPotroAoPe && ` + ${formatBRL(custoFixoPeriodo)} fixo`}
                            {share > 1 && <span> · sua parte de {share}</span>}
                          </div>
                        </div>
                      </div>
                      {/* Análise de margem — potro ao pé mostra absorvido vs cobrado */}
                      {ehPotroAoPe ? (
                        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '8px 10px', marginBottom: 6 }}>
                          <div style={{ fontSize: 10, color: '#1e40af', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>Potro ao pé · vinculado à mãe</div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                            <div>
                              <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>🌾 Absorvido pelo haras</div>
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#92400e' }}>{formatBRL(inclusoPeriodo)}</div>
                              <div style={{ fontSize: 9, color: 'var(--ink-3)', marginTop: 1 }}>ração / feno / sal</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>💊 Cobrado na fatura</div>
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#15803d' }}>{formatBRL(cobradoNaFatura)}</div>
                              <div style={{ fontSize: 9, color: 'var(--ink-3)', marginTop: 1 }}>óleo / suplementos</div>
                            </div>
                          </div>
                          <div style={{ fontSize: 10, color: '#1e40af', marginTop: 6, fontStyle: 'italic' }}>
                            Sem custo fixo próprio · sem mensalidade extra · custo nutricional incluso na mensalidade da mãe é o que o haras absorve por este potro.
                          </div>
                        </div>
                      ) : (
                        <div style={{ background: lucrativo ? '#f0fdf4' : '#fef2f2', border: `1px solid ${lucrativo ? '#bbf7d0' : '#fecaca'}`, borderRadius: 8, padding: '6px 10px', marginBottom: 6, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                          <div>
                            <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Absorvido</div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#92400e' }}>{formatBRL(absorvidoPeriodo)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Mensalidade</div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>{formatBRL(mensalidadeCobrada)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: 9, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Margem</div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: lucrativo ? '#16a34a' : '#dc2626' }}>
                              {lucrativo ? '+' : ''}{formatBRL(margem)}
                            </div>
                          </div>
                        </div>
                      )}
                      {linhas.map(l => {
                        const qtdTotal = l.qtdDia * p.dias;
                        const valorTotal = l.valorUnit * qtdTotal;
                        const valorRateado = share > 1 ? valorTotal / share : valorTotal;
                        const kgSaco = l.unidade === 'kg' ? kgPorSacoDe(insumos.find(i => i.id === l.insumoId)) : null;
                        const mostrarSacos = !!kgSaco;
                        return (
                          <div key={l.insumoId} style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', borderTop: '1px solid var(--line)' }}>
                            <span style={{ fontSize: 11, color: 'var(--ink-2)' }}>{l.nome}</span>
                            <span style={{ fontSize: 11, color: 'var(--ink-3)', textAlign: 'right' }}>
                              {qtdTotal % 1 === 0 ? qtdTotal : qtdTotal.toFixed(1)} {l.unidade}
                              {' · '}{formatBRL(valorRateado)}
                              {mostrarSacos && <div style={{ fontSize: 9, color: 'var(--ink-3)', marginTop: 1 }}>{fmtSacos(qtdTotal, kgSaco)}</div>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// SHARE MODAL
// ─────────────────────────────────────────────────────────────
const ShareModal = ({ onClose, getPdf, fileName, summary, recipientEmail }) => {
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (summary) {
      navigator.clipboard?.writeText(summary).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      }).catch(() => {});
    }
  }, []);

  const build = () => {
    try { return getPdf(); } catch (e) { console.error(e); return null; }
  };

  const handleDownload = () => {
    const doc = build(); if (!doc) return;
    doc.save(fileName);
    onClose();
  };

  const handleEmail = () => {
    const subject = encodeURIComponent(`Fatura — ${fileName.replace('.pdf', '')}`);
    const body = encodeURIComponent(summary);
    window.open(`mailto:${recipientEmail || ''}?subject=${subject}&body=${body}`, '_blank');
  };

  const handleWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank');
  };

  const handleNativeShare = async () => {
    setLoading(true);
    const doc = build(); if (!doc) { setLoading(false); return; }
    try {
      const blob = doc.output('blob');
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: fileName });
      } else if (navigator.share) {
        await navigator.share({ title: fileName, text: summary });
      } else {
        doc.save(fileName);
      }
    } catch (e) {
      if (e.name !== 'AbortError') doc.save(fileName);
    }
    setLoading(false);
    onClose();
  };

  const btn = (icon, label, color, onClick) => (
    <button onClick={onClick} disabled={loading} style={{
      flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
      background: 'var(--soft)', border: '1px solid var(--line)', borderRadius: 14,
      padding: '16px 8px', cursor: 'pointer', color: 'var(--ink)',
    }}>
      <div style={{
        width: 44, height: 44, borderRadius: 22, background: color + '18',
        display: 'grid', placeItems: 'center',
      }}>
        <Icon name={icon} size={22} color={color} />
      </div>
      <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-2)', fontFamily: 'var(--sans)' }}>{label}</span>
    </button>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
      <div onClick={onClose} style={{ flex: 1, background: 'rgba(0,0,0,0.4)' }} />
      <div style={{ background: 'var(--card)', borderRadius: '20px 20px 0 0', padding: '16px 20px 36px', boxShadow: '0 -4px 32px rgba(0,0,0,0.14)' }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--line-2)', margin: '0 auto 16px' }} />
        <div style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink)', marginBottom: copied ? 8 : 16 }}>Compartilhar fatura</div>
        {copied && (
          <div style={{ background: '#d1fae5', border: '1px solid #6ee7b7', borderRadius: 10, padding: '8px 14px', marginBottom: 12, fontSize: 13, color: '#065f46', fontWeight: 600 }}>
            ✓ Resumo copiado para a área de transferência
          </div>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          {btn('share',    'Compartilhar', 'var(--accent)',  handleNativeShare)}
          {btn('mail',     'E-mail',       '#3b5fc0',        handleEmail)}
          {btn('download', 'Salvar PDF',   'var(--ink-2)',   handleDownload)}
        </div>
        <button onClick={handleWhatsApp} style={{
          marginTop: 12, width: '100%', background: '#25D36618', border: '1px solid #25D36640',
          borderRadius: 14, padding: '14px', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 600,
          color: '#128C47', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer',
        }}>
          <span style={{ fontSize: 20 }}>📱</span> Enviar resumo via WhatsApp
        </button>
        <button onClick={onClose} style={{
          marginTop: 10, width: '100%', background: 'none', border: 'none',
          fontFamily: 'var(--sans)', fontSize: 13, color: 'var(--ink-3)', cursor: 'pointer', padding: '10px',
        }}>Cancelar</button>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// FATURA DETALHE · pré-visualização do PDF
// ─────────────────────────────────────────────────────────────
// Aviso de fim de ano da fatura de dezembro/2026 (texto da usuária, sem o
// cumprimento genérico dela: a mensagem abre com o cumprimento
// personalizado do app). Só vale enquanto ainda é dezembro de 2026, porque
// fala em "adiantar" o envio: some sozinho em janeiro, sem novo deploy.
const AVISO_FIM_DE_ANO_2026 = [
  'Passando para avisar que, excepcionalmente neste mês, estamos adiantando o envio da fatura de dezembro por conta das festas de fim de ano.',
  '',
  'Sabemos que muita gente viaja nesse período, e esse adiantamento nos ajuda a organizar os pagamentos aos nossos fornecedores de feno, ração e insumos, garantindo que não falte nada para os animais durante o recesso.',
  '',
  'Se puderem realizar o pagamento ainda esta semana, agradecemos muito. Caso prefiram, também podemos combinar uma data antes das festas — é só nos chamar por aqui.',
  '',
  'Agradecemos a compreensão e a parceria de sempre. Desejamos boas festas a você e à sua família! 🎄🎅🏻🤶🏻',
].join('\n');
const usaAvisoFimDeAno2026 = (ref, hojeIso = new Date().toLocaleDateString('sv-SE')) =>
  ref?.ano === 2026 && ref?.mes === 12 && String(hojeIso).startsWith('2026-12');

const FaturaDetalheScreen = ({ id, setScreen, setSelected, registros, proprietarios = [], cavalos = [], insumos = [], movimentacoes = [], faturaRef, setFaturaRef, faturasFechadas = [], addFaturaFechada, removeFaturaFechada, currentUser, procedimentos = [], servicos = [], deleteRegistro, updateRegistro, deleteProcedimento, custosFixos = [], custoOperacional = null, valorFixoIndisponivel = false, onTentarValorFixo = null, setMesRegistroDestino, empresaInfo = null }) => {
  const isProprietarioView = currentUser?.role === 'proprietario';
  const [shareOpen, setShareOpen] = useState(false);
  const [editRegId, setEditRegId] = useState(null);
  const [editQtd, setEditQtd] = useState('');
  const empresa = getEmpresa();

  const findInsumo = (iid) => insumos.find(i => i.id === iid);
  const p = proprietarios.find(pr => pr.id === id);
  if (!p) return null;

  const hoje = new Date();
  const ref = faturaRef || { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 };
  const faturaExistente = faturasFechadas.find(f => f.proprietarioId === id && f.ano === ref.ano && f.mes === ref.mes);

  // Cálculo ÚNICO (o mesmo da lista de faturas, do resumo e do auto-fechar).
  // Antes esta tela tinha uma cópia própria do cálculo, que divergia em
  // detalhes (ex.: custo fixo somado como texto) e exigia corrigir 2 vezes.
  const calc = calcFaturaProprietario(id, ref, { cavalos, registros, procedimentos, servicos, insumos, movimentacoes, custosFixos, custoOperacional });
  const cavalosObj = calc.cavalosObj;

  // Fatura FECHADA: tudo (itens, subtotais, total, PDF, WhatsApp) vem do
  // snapshot gravado no fechamento — o que foi de fato cobrado. Antes a tela
  // listava itens recalculados ao lado do total congelado, e o PDF mostrava
  // subtotais atuais com o total antigo (itens lançados após o fechamento
  // apareciam para o cliente sem serem cobrados).
  const isClosed = !!faturaExistente;
  const fech = isClosed ? exibicaoFaturaFechada(faturaExistente, cavalos, insumos) : null;
  const propMens = isClosed ? fech.propMens : calc.propMens;
  const propPerfil = isClosed ? fech.propPerfil : calc.propPerfil;
  const insumosLinhas = isClosed ? fech.insumosLinhas : calc.insumosLinhas;
  const procLinhas = isClosed ? fech.procLinhas : calc.procLinhas;
  const cfLinhas = isClosed ? fech.cfLinhas : calc.cfLinhas;
  const mensTotal = isClosed ? fech.mensTotal : calc.mensalidades;
  const perfilTotal = isClosed ? fech.perfilTotal : calc.perfilNutricional;
  const insumosTotal = isClosed ? fech.insumosTotal : calc.insumosAvulsos;
  const procedimentosTotal = isClosed ? fech.procedimentosTotal : calc.procedimentosAvulsos;
  const custoFixoTotal = isClosed ? fech.custoFixoTotal : calc.custoFixoRateado;
  const custoFixoPorCavaloMes = isClosed ? (fech.cotaMensalCf ?? calc.cfPorCavaloMes) : calc.cfPorCavaloMes;
  // Compat com o restante da tela
  const mensTotalDisp = mensTotal, perfilTotalDisp = perfilTotal, insumosTotalDisp = insumosTotal, procedimentosTotalDisp = procedimentosTotal;
  const total = isClosed ? fech.total : calc.total;
  // Diferença entre o que foi cobrado (fechado) e os lançamentos atuais do mês:
  // itens lançados/alterados/removidos depois do fechamento.
  const diferencaPosFechamento = isClosed ? calc.total - fech.total : 0;

  const mesNome = MESES[ref.mes - 1];
  const mesAno = `${String(ref.mes).padStart(2, '0')} / ${ref.ano}`;
  const proxMes = ref.mes === 12 ? 1 : ref.mes + 1;
  const proxAno = ref.mes === 12 ? ref.ano + 1 : ref.ano;

  const handleFecharFatura = async () => {
    if (faturaExistente || !addFaturaFechada) return;
    // Sem o valor fixo do rateio o custo fixo sairia pela regra antiga e
    // ficaria congelado errado na fatura.
    if (valorFixoIndisponivel) {
      window.alert('Não consegui ler o valor fixo do rateio do custo operacional. Toque em "Tentar de novo" no aviso e feche a fatura depois.');
      return;
    }
    // Mês corrente não pode ser fechado SE a antecipação não cobre o
    // mês inteiro. Com fakeHoje ativo em 31/10, o cálculo já é dos 31
    // dias — pode fechar.
    const fakeAtivo = empresaInfo?.fakeHoje || (typeof window !== 'undefined' ? window.__eponaFakeHoje : null);
    const ultimoDiaMes = new Date(ref.ano, ref.mes, 0).getDate();
    const hojeEfetivo = fakeAtivo ? new Date(fakeAtivo + 'T12:00:00') : new Date();
    const mesmoMesEfetivo = hojeEfetivo.getFullYear() === ref.ano && hojeEfetivo.getMonth() + 1 === ref.mes;
    if (mesmoMesEfetivo && hojeEfetivo.getDate() < ultimoDiaMes) {
      window.alert('O mês atual ainda não terminou — a fatura só pode ser fechada a partir do mês seguinte. Dica: use "Antecipar fechamento" na lista de faturas se quer fechar antes.');
      return;
    }
    const linhas = montarLinhasFechamento(calc);
    const ok = await addFaturaFechada({
      id: `ff_${id}_${ref.ano}_${ref.mes}`,
      proprietarioId: id, proprietarioNome: p.nome,
      ano: ref.ano, mes: ref.mes,
      total, mensalidades: mensTotal, perfilNutricional: perfilTotal, insumosAvulsos: insumosTotal,
      procedimentosAvulsos: procedimentosTotal,
      custoFixoRateado: custoFixoTotal,
      linhas, fechadaPor: currentUser?.nome || '',
      fechadaEm: new Date().toISOString(),
    });
    if (ok === false) {
      window.dispatchEvent(new CustomEvent('db-error', { detail: { op: 'fechar', table: 'faturas_fechadas', msg: 'Fatura NÃO foi salva no servidor. Rode a migração SQL no Supabase (migration_2026_06_30.sql) para garantir que todas as colunas existam.' } }));
    }
  };

  // Sem o valor fixo lido, a fatura aberta pode sair sem o custo fixo:
  // pergunta antes de gerar PDF ou compartilhar.
  const abrirCompartilhar = () => {
    if (valorFixoIndisponivel && !isClosed && !window.confirm('Não consegui ler o valor fixo do rateio: o custo fixo desta fatura pode estar errado. Gerar o PDF/compartilhar mesmo assim?')) return;
    setShareOpen(true);
  };
  const getPdf = () => gerarPdfFatura({ proprietario: p, ref, mesNome, propMens, propPerfil, insumosLinhas, procLinhas, cfLinhas, custoFixoTotal, mensTotal, perfilTotal, insumosTotal, procedimentosTotal, total, empresa });
  const fileName = nomePdfFatura(p, ref, mesNome);
  const BRL = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const saudacao = new Date().getHours() < 12 ? 'Bom dia' : 'Boa tarde';
  const primeiroNome = (p.nome || '').trim().split(/\s+/)[0] || p.nome || '';
  const nomeEmpresa = empresa.nome || 'Epona Stud';
  const summary = [
    // Em dezembro/2026: cumprimento personalizado, aviso de fim de ano e só
    // então a frase do anexo, antes do resumo.
    ...(usaAvisoFimDeAno2026(ref)
      ? [`${saudacao}, ${primeiroNome}! 😊 Tudo bem por aí?`, ``, AVISO_FIM_DE_ANO_2026, ``, `Segue em anexo a fatura do mês de ${mesNome} do ${nomeEmpresa}.`]
      : [`${saudacao}, ${primeiroNome}! 😊 Tudo bem por aí? Segue em anexo a fatura do mês de ${mesNome} do ${nomeEmpresa}.`]),
    ``,
    `*Fatura ${mesNome} ${ref.ano} — ${p.nome}*`,
    ``,
    ...propMens.map(m => {
      // Dias só quando o mês não foi cheio (calcDias sempre marca parcial);
      // em transferência, os dias como proprietário (os mesmos do valor).
      const diasMostrar = m.transferido ? m.diasComoProp : m.dias;
      const mostrarDias = m.transferido || (m.dias != null && m.dias < m.total);
      return `• ${m.cav.nome}: ${BRL(m.valor / m.share)}${mostrarDias ? ` (${diasMostrar}/${m.total} dias)` : ''}${m.share > 1 ? ` (${m.share} proprietários)` : ''}`;
    }),
    ``,
    `Mensalidades: ${BRL(mensTotal)}`,
    perfilTotal > 0 ? `Óleo & suplementos: ${BRL(perfilTotal)}` : null,
    `Insumos avulsos: ${BRL(insumosTotal)}`,
    procedimentosTotal > 0 ? `Procedimentos: ${BRL(procedimentosTotal)}` : null,
    custoFixoTotal > 0 ? `Custo fixo: ${BRL(custoFixoTotal)}` : null,
    `*Total: ${BRL(total)}*`,
  ].filter(l => l !== null).join('\n');

  // ── Próxima fatura (mesma ordem da lista de Faturas) ──
  // Ordena por nome e descarta faturas com total = 0 (a menos que estejam fechadas).
  const totalDoProprietario = (pr) => {
    const ff = faturasFechadas.find(f => f.proprietarioId === pr.id && f.ano === ref.ano && f.mes === ref.mes);
    if (ff) return { total: ff.total, fechada: true, temCavalos: true };
    const r = calcFaturaProprietario(pr.id, ref, { cavalos, registros, procedimentos, servicos, insumos, movimentacoes, custosFixos, custoOperacional });
    return { total: r.total, fechada: false, temCavalos: (r.cavalosObj || []).length > 0 };
  };
  const empresaInfoAtual = getEmpresa();
  const faturasOrdenadas = [...proprietarios]
    .filter(pr => !isProprietarioProprio(pr, empresaInfoAtual))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
    .filter(pr => {
      const { total: t, fechada, temCavalos } = totalDoProprietario(pr);
      return fechada || t > 0 || temCavalos;
    });
  const idxAtual = faturasOrdenadas.findIndex(pr => pr.id === id);
  const proxProp = idxAtual >= 0 && idxAtual < faturasOrdenadas.length - 1 ? faturasOrdenadas[idxAtual + 1] : null;

  // Navegação entre meses da fatura. Nunca deixa passar do mês atual
  // pra frente — não faz sentido faturar futuro.
  // Com antecipação ativa (empresaInfo.fakeHoje), considera o mês
  // "corrente" só se fakeHoje < último dia do mês. Se já é fim do mês
  // (ou passou), o mês conta como fechável — o override simula pular
  // o resto dos dias.
  // Prioridade empresaInfo.fakeHoje (vem do banco, muda causam re-render)
  // > window.__eponaFakeHoje (fallback local). Sincroniza window
  // sincronamente pra calcFaturaProprietario usar o override correto.
  const _fakeHoje = empresaInfo?.fakeHoje || (typeof window !== 'undefined' ? window.__eponaFakeHoje : null) || null;
  if (typeof window !== 'undefined') {
    if (empresaInfo?.fakeHoje) window.__eponaFakeHoje = empresaInfo.fakeHoje;
    else if (empresaInfo && !empresaInfo.fakeHoje && window.__eponaFakeHoje) delete window.__eponaFakeHoje;
  }
  const _hojeEfetivo = _fakeHoje ? new Date(_fakeHoje + 'T12:00:00') : hoje;
  const _ultimoDiaMes = new Date(ref.ano, ref.mes, 0).getDate();
  const _mesmoMes = _hojeEfetivo.getFullYear() === ref.ano && _hojeEfetivo.getMonth() + 1 === ref.mes;
  const _diaEfetivo = _hojeEfetivo.getDate();
  // Mês corrente "bloqueado" só quando ainda não chegou ao último dia
  const isCurrentMonth = _mesmoMes && _diaEfetivo < _ultimoDiaMes;
  const navMes = (delta) => {
    if (!setFaturaRef) return;
    let m = ref.mes + delta, a = ref.ano;
    if (m < 1) { m = 12; a--; }
    if (m > 12) { m = 1; a++; }
    setFaturaRef({ ano: a, mes: m });
  };

  return (
    <div style={{ paddingBottom: 110, background: 'var(--soft)', minHeight: '100%' }}>
      <TopBar title="Fatura" subtitle={`${p.nome} · ${mesNome} ${ref.ano}`} onBack={() => setScreen('faturas')} action={
        <button onClick={abrirCompartilhar} style={{
          padding: '8px 12px', borderRadius: 10, background: 'var(--accent)', color: '#fff',
          border: 'none', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4,
          fontFamily: 'var(--sans)',
        }}>
          <Icon name="share" size={14} color="#fff" /> PDF
        </button>
      } />

      {valorFixoIndisponivel && !isClosed && !isProprietarioView && (
        <div style={{ padding: '0 0 4px' }}><AvisoValorFixo aviso={{ tipo: 'erro' }} onTentar={onTentarValorFixo} /></div>
      )}

      {/* Navegação horizontal entre meses — precisa de setFaturaRef */}
      {setFaturaRef && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '10px 16px 0', background: 'var(--soft)',
        }}>
          <button onClick={() => navMes(-1)} style={{
            background: 'var(--card)', border: '1px solid var(--line)',
            borderRadius: 10, padding: '6px 14px', fontSize: 18, color: 'var(--ink-2)',
            cursor: 'pointer', lineHeight: 1,
          }}>‹</button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>
              {mesNome} · {ref.ano}
            </div>
            {isCurrentMonth && (
              <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>mês atual · em tempo real</div>
            )}
          </div>
          <button onClick={() => navMes(1)} disabled={isCurrentMonth} style={{
            background: 'var(--card)', border: '1px solid var(--line)',
            borderRadius: 10, padding: '6px 14px', fontSize: 18, color: 'var(--ink-2)',
            cursor: isCurrentMonth ? 'default' : 'pointer', lineHeight: 1,
            opacity: isCurrentMonth ? 0.3 : 1,
          }}>›</button>
        </div>
      )}

      {/* "Folha" da fatura */}
      <div style={{ padding: '16px 16px 0' }}>
        <div style={{
          background: '#fffdfa', border: '1px solid var(--line)', borderRadius: 8,
          padding: '24px 22px',
          boxShadow: '0 1px 0 rgba(0,0,0,0.04), 0 8px 24px rgba(0,0,0,0.06)',
          fontFamily: 'var(--serif)',
        }}>
          {/* header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 14, borderBottom: '1.5px solid var(--ink)' }}>
            <img src="assets/logo-epona.png" style={{ width: 32, height: 32, objectFit: 'contain' }} alt="" />
            <div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink)', letterSpacing: '0.06em' }}>{empresa.nome || 'HARAS EPONA'}</div>
              <div style={{ fontFamily: 'var(--sans)', fontSize: 9, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Demonstrativo mensal</div>
            </div>
            <div style={{ flex: 1 }} />
            <div style={{ textAlign: 'right', fontFamily: 'var(--sans)' }}>
              <div style={{ fontSize: 9, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Competência</div>
              <div style={{ fontSize: 11, color: 'var(--ink)', fontWeight: 600 }}>{mesAno}</div>
              {faturaExistente && <div style={{ fontSize: 9, color: 'var(--accent)', marginTop: 2, fontFamily: 'var(--sans)' }}>FECHADA</div>}
            </div>
          </div>

          {/* cliente */}
          <div style={{ padding: '14px 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontFamily: 'var(--sans)' }}>
            <div>
              <div style={{ fontSize: 9, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Proprietário</div>
              <div style={{ fontSize: 13, color: 'var(--ink)', marginTop: 3 }}>{p.nome}</div>
              <div style={{ fontSize: 11, color: 'var(--ink-2)', marginTop: 1 }}>{p.email}</div>
            </div>
            <div>
              <div style={{ fontSize: 9, color: 'var(--ink-3)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Vencimento</div>
              <div style={{ fontSize: 13, color: 'var(--ink)', marginTop: 3 }}>10 / {MESES[proxMes - 1].slice(0, 3).toLowerCase()} / {proxAno}</div>
            </div>
          </div>

          {/* tabela mensalidades */}
          <SectionTitle>Mensalidades · ração inclusa</SectionTitle>
          {propMens.map(m => {
            // Se cavalo teve transferência de proprietário no mês, mostra
            // diasComoProp/total (dias em que este proprietário foi dono).
            // Senão, mostra dias/total (dias estabulado).
            const diasExibicao = m.transferido ? m.diasComoProp : m.dias;
            const totalExibicao = m.total;
            const showDias = m.parcial || m.transferido;
            return (
              <TableRow
                key={m.cav.id}
                left={m.cav.nome}
                sub={`${m.cav.categoria} · ${m.cav.baia}${showDias ? ` · ${diasExibicao}/${totalExibicao} dias` : ''}${m.transferido ? ' · transferência' : ''}${m.share > 1 ? ` · ${m.share} proprietários` : ''}`}
                right={formatBRL(m.valor / m.share)}
              />
            );
          })}

          {propPerfil.length > 0 && <SectionTitle>Óleo & suplementos · perfil × dias</SectionTitle>}
          {propPerfil.flatMap(pp => pp.linhas.map((l, li) => {
            let sub;
            // Fração de dias como dono (transferência) — descrição
            // precisa refletir o mesmo período do valor (que já vem
            // multiplicado pela mesma proporção).
            const fracTransf = pp.transferido && pp.diasComoProp != null && pp.dias > 0
              ? pp.diasComoProp / pp.dias
              : 1;
            if (l.periodico) {
              const qtdMesFmt = Number((l.qtdMes || 0) * fracTransf).toFixed(2).replace(/\.?0+$/, '');
              const dosePorVez = Number(l.qtdDia || 0).toFixed(2).replace(/\.?0+$/, '');
              const dosesBase = l.dosesMes ?? l.dias ?? 0;
              const doses = Math.round(dosesBase * fracTransf);
              sub = `${qtdMesFmt} ${l.unidade} no mês · ${doses}× ${dosePorVez} ${l.unidade}${l.freqLabel ? ` (${l.freqLabel})` : ''}${pp.transferido ? ' · transferência' : ''}${pp.share > 1 ? ` · ${pp.share} proprietários` : ''}`;
            } else {
              const qtd = l.qtdDia >= 1 ? Number(l.qtdDia).toFixed(2).replace(/\.?0+$/, '') : Number(l.qtdDia).toFixed(3).replace(/\.?0+$/, '');
              const diasBase = l.dias ?? pp.dias;
              const diasUsados = Math.round(diasBase * fracTransf);
              sub = `${qtd} ${l.unidade}/dia × ${diasUsados} dias${pp.transferido ? ' · transferência' : ''}${pp.share > 1 ? ` · ${pp.share} proprietários` : ''}`;
            }
            return (
              <TableRow
                key={pp.cav.id + '_' + l.insumoId + '_' + li}
                left={`${l.nome} · ${pp.cav.nome}`}
                sub={sub}
                right={formatBRL((l.valorMes || 0) / pp.share)}
              />
            );
          }))}

          <SectionTitle>Insumos avulsos</SectionTitle>
          {insumosLinhas.length === 0 && <div style={{ fontFamily: 'var(--sans)', fontSize: 11, color: 'var(--ink-3)', padding: '6px 0' }}>Sem insumos avulsos este mês.</div>}
          {insumosLinhas.map(l => {
            const editing = editRegId === l.reg.id;
            return (
              <div key={l.reg.id} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '5px 0', fontFamily: 'var(--sans)' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: 'var(--ink)' }}>
                    {l.ins?.nome || '—'}
                    {l.ins?.injetavel && <span style={{ marginLeft: 6, fontSize: 8, padding: '1px 4px', borderRadius: 3, background: '#fef2e8', color: '#c0392b', fontWeight: 700, letterSpacing: '0.06em', verticalAlign: 'middle' }}>INJ</span>}
                    {l.ins?.descartaveis?.length > 0 && !l.ins?.injetavel && <span style={{ marginLeft: 6, fontSize: 8, padding: '1px 4px', borderRadius: 3, background: '#f0f4ff', color: '#3b4fc3', fontWeight: 700, letterSpacing: '0.06em', verticalAlign: 'middle' }}>DESC</span>}
                  </div>
                  {editing ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <input
                        type="number" min="0.01" step="0.01"
                        value={editQtd}
                        onChange={e => setEditQtd(e.target.value)}
                        style={{ width: 64, border: '1px solid var(--accent)', borderRadius: 6, padding: '2px 6px', fontSize: 12, fontFamily: 'var(--sans)' }}
                        autoFocus
                      />
                      <span style={{ fontSize: 10, color: 'var(--ink-3)' }}>{l.ins?.unidade || ''}</span>
                      <button onClick={() => { const q = parseFloat(editQtd); if (q > 0 && updateRegistro) updateRegistro(l.reg.id, { qtd: q }); setEditRegId(null); }} style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, background: 'var(--accent)', color: '#fff', border: 'none', fontFamily: 'var(--sans)', fontWeight: 600 }}>OK</button>
                      <button onClick={() => setEditRegId(null)} style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, background: 'var(--soft)', color: 'var(--ink-2)', border: '1px solid var(--line)', fontFamily: 'var(--sans)' }}>×</button>
                    </div>
                  ) : (
                    <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>
                      {l.cav?.nome || '—'} ·{' '}
                      {l.reg.data ? `${new Date(l.reg.data + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · ` : ''}
                      {!faturaExistente && updateRegistro
                        ? <span onClick={() => { setEditRegId(l.reg.id); setEditQtd(String(l.reg.qtd)); }} style={{ cursor: 'pointer', textDecoration: 'underline dotted', color: 'var(--accent)' }}>{l.reg.qtd} {l.ins?.unidade || ''}</span>
                        : `${l.reg.qtd} ${l.ins?.unidade || ''}`
                      }
                      {l.qtdCoberta > 0 && (
                        <span style={{ color: '#166534' }}>
                          {' '}· {l.qtdCoberta} {l.ins?.unidade || ''} do proprietário
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{formatBRL(l.total)}</span>
                  {!faturaExistente && deleteRegistro && (
                    <button onClick={() => { if (window.confirm(`Remover ${l.ins?.nome || 'item'}?`)) deleteRegistro(l.reg.id); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', fontSize: 16, lineHeight: 1, padding: '0 2px' }}>×</button>
                  )}
                </div>
              </div>
            );
          })}
          {!faturaExistente && !isProprietarioView && (
            <button onClick={() => { setMesRegistroDestino?.(`${ref.ano}-${String(ref.mes).padStart(2, '0')}`); setScreen('registrar'); }} style={{ marginTop: 6, fontSize: 11, color: 'var(--accent)', background: 'none', border: '1px dashed var(--accent)', borderRadius: 6, padding: '4px 10px', fontFamily: 'var(--sans)', cursor: 'pointer' }}>
              + Registrar insumo
            </button>
          )}

          {procLinhas.length > 0 && <SectionTitle>Procedimentos veterinários</SectionTitle>}
          {procLinhas.map(l => {
            // Composição do procedimento (serviço, descartáveis, insumos,
            // exames, motoboy) — antes só aparecia o nome e o total.
            const detalhe = l.detalhe || [];
            return (
              <div key={l.proc.id} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '5px 0', fontFamily: 'var(--sans)' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: 'var(--ink)' }}>{l.nomeSv}</div>
                  <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>
                    {l.cav?.nome || '—'} · {l.proc.data ? new Date(l.proc.data + 'T12:00:00').toLocaleDateString('pt-BR') : ''}{l.proc.laboratorio ? ` · Lab: ${l.proc.laboratorio}` : ''}{l.share > 1 ? ` · ${l.share} prop.` : ''}
                  </div>
                  {detalhe.length > 0 && (
                    <div style={{ marginTop: 4, paddingLeft: 8, borderLeft: '2px solid var(--line)' }}>
                      {detalhe.map((d, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 10.5, color: d.ajuste ? 'var(--ink-3)' : 'var(--ink-2)', padding: '1px 0' }}>
                          <span>{d.motoboy ? '🛵 ' : '• '}{d.nome}{d.qtd ? ` × ${String(d.qtd).replace('.', ',')}${d.unidade ? ' ' + d.unidade : ''}` : ''}</span>
                          <span style={{ color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{formatBRL(d.valor)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{formatBRL(l.total)}</span>
                  {!faturaExistente && deleteProcedimento && (
                    <button onClick={() => { if (window.confirm(`Remover ${l.nomeSv}?`)) deleteProcedimento(l.proc.id); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', fontSize: 16, lineHeight: 1, padding: '0 2px' }}>×</button>
                  )}
                </div>
              </div>
            );
          })}
          {!faturaExistente && !isProprietarioView && (
            <button onClick={() => { setMesRegistroDestino?.(`${ref.ano}-${String(ref.mes).padStart(2, '0')}`); setScreen('registrarProcedimento'); }} style={{ marginTop: 6, fontSize: 11, color: 'var(--accent)', background: 'none', border: '1px dashed var(--accent)', borderRadius: 6, padding: '4px 10px', fontFamily: 'var(--sans)', cursor: 'pointer' }}>
              + Registrar procedimento
            </button>
          )}

          {/* Custo Fixo Rateado — só para cavalos "pagar o custo" */}
          {cfLinhas.length > 0 && <SectionTitle>Custo fixo rateado · paga o custo</SectionTitle>}
          {cfLinhas.map(l => {
            const diasExibicao = l.transferido ? l.diasComoProp : l.dias;
            return (
              <div key={`cf_${l.cav.id}`} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '5px 0', fontFamily: 'var(--sans)' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: 'var(--ink)' }}>{l.cav.nome}</div>
                  <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>
                    Cota mensal {formatBRL(custoFixoPorCavaloMes)} · {diasExibicao}/{l.totalDias} dias{l.transferido ? ' · transferência' : ''}{l.share > 1 ? ` · ${l.share} proprietários` : ''}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums', marginLeft: 12 }}>{formatBRL(l.valor)}</div>
              </div>
            );
          })}

          {/* totais */}
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)', fontFamily: 'var(--sans)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-2)', padding: '3px 0' }}>
              <span>Mensalidades</span><span>{formatBRL(mensTotalDisp)}</span>
            </div>
            {perfilTotalDisp > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-2)', padding: '3px 0' }}>
                <span>Nutrição (ração/feno/óleo/suplementos)</span><span>{formatBRL(perfilTotalDisp)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-2)', padding: '3px 0' }}>
              <span>Insumos avulsos</span><span>{formatBRL(insumosTotalDisp)}</span>
            </div>
            {procedimentosTotalDisp > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-2)', padding: '3px 0' }}>
                <span>Procedimentos</span><span>{formatBRL(procedimentosTotalDisp)}</span>
              </div>
            )}
            {custoFixoTotal > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-2)', padding: '3px 0' }}>
                <span>Custo fixo rateado</span><span>{formatBRL(custoFixoTotal)}</span>
              </div>
            )}
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
              padding: '10px 0 0', borderTop: '1px solid var(--ink)', marginTop: 6,
            }}>
              <span style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)' }}>Total</span>
              <span style={{ fontFamily: 'var(--serif)', fontSize: 22, color: 'var(--ink)', letterSpacing: '-0.02em' }}>{formatBRL(total)}</span>
            </div>
          </div>

          {/* Dados para pagamento */}
          {(empresa.pix || empresa.banco) && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px dashed var(--line)' }}>
              <div style={{ fontFamily: 'var(--sans)', fontSize: 9, color: 'var(--accent)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>Dados para pagamento</div>
              {empresa.pix && <div style={{ fontFamily: 'var(--sans)', fontSize: 11, color: 'var(--ink)' }}>PIX: {empresa.pix}</div>}
              {empresa.banco && <div style={{ fontFamily: 'var(--sans)', fontSize: 11, color: 'var(--ink)', marginTop: 2, whiteSpace: 'pre-line' }}>{empresa.banco}</div>}
            </div>
          )}

          <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px dashed var(--line)', fontFamily: 'var(--sans)', fontSize: 9, color: 'var(--ink-3)', textAlign: 'center', letterSpacing: '0.04em' }}>
            {[empresa.nome || 'Haras Epona', empresa.endereco, empresa.cidade, empresa.email].filter(Boolean).join(' · ')}
          </div>
        </div>
      </div>

      {/* Ações */}
      <div style={{ padding: '14px 16px 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button onClick={abrirCompartilhar} style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12,
          padding: '12px', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 500, color: 'var(--ink)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        }}>
          <Icon name="share" size={16} /> Compartilhar
        </button>
        {faturaExistente ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={{
              flex: 1, background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 12,
              padding: '12px', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600,
            }}>Fatura fechada ✓</button>
            {removeFaturaFechada && (
              <button onClick={() => { if (window.confirm('Desfazer fechamento da fatura? A cobrança voltará a ser calculada normalmente.')) removeFaturaFechada(faturaExistente.id); }} style={{
                background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 12,
                padding: '12px', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600,
                whiteSpace: 'nowrap',
              }}>
                <Icon name="x" size={16} /> Desfazer
              </button>
            )}
          </div>
        ) : addFaturaFechada && !isCurrentMonth ? (
          <button onClick={handleFecharFatura} style={{
            background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 12,
            padding: '12px', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600,
          }}>Fechar fatura</button>
        ) : <div />}
      </div>

      {/* Aviso: lançamentos do mês mudaram depois do fechamento (só admin) */}
      {isClosed && !isProprietarioView && Math.abs(diferencaPosFechamento) >= 0.01 && (
        <div style={{ margin: '10px 16px 0', padding: '10px 12px', borderRadius: 10, background: '#fff7ed', border: '1px solid #fdba74', fontFamily: 'var(--sans)', fontSize: 12, color: '#9a3412', lineHeight: 1.45 }}>
          <b>Atenção:</b> os lançamentos deste mês (ou o valor fixo do rateio) mudaram depois do fechamento
          ({diferencaPosFechamento > 0 ? 'faltam' : 'sobram'} <b>{formatBRL(Math.abs(diferencaPosFechamento))}</b> em relação ao que foi cobrado).
          A fatura abaixo mostra o que foi fechado. Para cobrar os novos lançamentos, use <b>Desfazer</b> e feche novamente.
        </div>
      )}
      <div>
      </div>

      {/* Próxima fatura só faz sentido pro admin (navegação entre proprietários). */}
      {proxProp && setSelected && !isProprietarioView && (
        <div style={{ padding: '10px 16px 0' }}>
          <button
            onClick={() => { setSelected(proxProp.id); setScreen('faturaDetalhe'); window.scrollTo({ top: 0, behavior: 'instant' }); }}
            style={{
              width: '100%', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12,
              padding: '12px 14px', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 500, color: 'var(--ink)',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, textAlign: 'left', cursor: 'pointer',
            }}
          >
            <span style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Próxima fatura</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{proxProp.nome}</span>
              <span style={{ fontSize: 18, color: 'var(--ink-2)' }}>›</span>
            </span>
          </button>
        </div>
      )}

      {shareOpen && (
        <ShareModal
          onClose={() => setShareOpen(false)}
          getPdf={getPdf}
          fileName={fileName}
          summary={summary}
          recipientEmail={p.email}
        />
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// DADOS DA EMPRESA
// ─────────────────────────────────────────────────────────────
const empresaInputStyle = {
  width: '100%', border: 'none', outline: 'none',
  fontSize: 14, color: 'var(--ink)', background: 'transparent',
  padding: '0 14px', fontFamily: 'var(--sans)',
};
const empresaTextareaStyle = {
  width: '100%', border: 'none', outline: 'none', resize: 'none',
  fontSize: 14, color: 'var(--ink)', background: 'transparent',
  padding: '8px 14px', fontFamily: 'var(--sans)',
};
const EmpresaRow = ({ label, children }) => (
  <div style={{ display: 'flex', alignItems: 'center', minHeight: 46, borderBottom: '1px solid var(--line)' }}>
    <div style={{ width: 120, paddingLeft: 14, fontSize: 12, color: 'var(--ink-3)', flexShrink: 0 }}>{label}</div>
    <div style={{ flex: 1 }}>{children}</div>
  </div>
);

const CadEmpresaScreen = ({ setScreen, empresaInfo = {}, onSave }) => {
  const DEFAULT = { nome: 'Haras Epona', cnpj: '', endereco: '', cidade: '', email: '', telefone: '', pix: '', banco: '' };
  const [data, setData] = useState({ ...DEFAULT, ...empresaInfo });
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    if (onSave) onSave(data);
    saveEmpresa(data); // keep localStorage as fallback for offline
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const set = (key) => (e) => setData(prev => ({ ...prev, [key]: e.target.value }));

  return (
    <div style={{ paddingBottom: 110 }}>
      <TopBar title="Dados da empresa" subtitle="Aparecem nas faturas" onBack={() => setScreen('cadastros')} />
      <div style={{ padding: '14px 20px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>

        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
          <div style={{ padding: '10px 14px 6px', fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Identificação</div>
          <EmpresaRow label="Nome"><input value={data.nome} onChange={set('nome')} placeholder="Haras Epona" style={empresaInputStyle} /></EmpresaRow>
          <EmpresaRow label="CNPJ"><input value={data.cnpj} onChange={set('cnpj')} placeholder="00.000.000/0001-00" style={empresaInputStyle} /></EmpresaRow>
          <EmpresaRow label="Endereço"><input value={data.endereco} onChange={set('endereco')} placeholder="Rua das Flores, 123" style={empresaInputStyle} /></EmpresaRow>
          <EmpresaRow label="Cidade / UF"><input value={data.cidade} onChange={set('cidade')} placeholder="Itu / SP" style={empresaInputStyle} /></EmpresaRow>
          <EmpresaRow label="E-mail"><input value={data.email} onChange={set('email')} type="email" placeholder="contato@harasepona.com.br" style={empresaInputStyle} /></EmpresaRow>
          <div style={{ display: 'flex', alignItems: 'center', minHeight: 46 }}>
            <div style={{ width: 120, paddingLeft: 14, fontSize: 12, color: 'var(--ink-3)', flexShrink: 0 }}>Telefone</div>
            <input value={data.telefone} onChange={set('telefone')} placeholder="(11) 98765-4321" style={empresaInputStyle} />
          </div>
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden' }}>
          <div style={{ padding: '10px 14px 6px', fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Dados para pagamento</div>
          <EmpresaRow label="Chave PIX"><input value={data.pix} onChange={set('pix')} placeholder="CPF, CNPJ, e-mail ou chave aleatória" style={empresaInputStyle} /></EmpresaRow>
          <div style={{ borderBottom: '1px solid var(--line)' }}>
            <div style={{ padding: '8px 14px 4px', fontSize: 12, color: 'var(--ink-3)' }}>Dados bancários</div>
            <textarea value={data.banco} onChange={set('banco')} placeholder={'Banco: Itaú\nAgência: 1234\nConta: 56789-0'} rows={3} style={empresaTextareaStyle} />
          </div>
        </div>

        <button onClick={handleSave} style={{
          width: '100%', borderRadius: 14, padding: '14px',
          fontFamily: 'var(--sans)', fontSize: 15, fontWeight: 600,
          background: saved ? 'var(--accent-soft)' : 'var(--accent)',
          color: saved ? 'var(--accent)' : '#fff',
          border: saved ? '1px solid var(--accent)' : 'none',
        }}>
          {saved ? 'Dados salvos ✓' : 'Salvar dados'}
        </button>
      </div>
    </div>
  );
};

const SectionTitle = ({ children }) => (
  <div style={{
    fontFamily: 'var(--sans)', fontSize: 9, color: 'var(--ink-3)',
    letterSpacing: '0.1em', textTransform: 'uppercase',
    marginTop: 14, marginBottom: 4, paddingBottom: 4, borderBottom: '1px solid var(--line)',
  }}>{children}</div>
);
const TableRow = ({ left, sub, right }) => (
  <div style={{
    display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
    padding: '5px 0', fontFamily: 'var(--sans)',
  }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 12, color: 'var(--ink)' }}>{left}</div>
      {sub && <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>{sub}</div>}
    </div>
    <div style={{ fontSize: 12, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums', marginLeft: 12 }}>{right}</div>
  </div>
);

export {
  fmtDataHora,
  // Usados pelo Pedido de ração (pedido-racao.jsx), para o consumo bater com o Consumo
  consumoDiarioCavaloLive,
  TopBar, TabBar, OperacionalTabBar, HorseAvatar, DetailRow, NutritionRow, ActivityRow,
  HomeScreen, HistoricoScreen, CavalosScreen, CavaloDetalheScreen, EditarCavaloScreen, AddCavaloScreen,
  ProprietarioScreen,
  CadastrosScreen, CadProprietariosScreen, CadInsumosScreen, CadMensalidadesScreen, CadCavalosScreen, CadEmpresaScreen,
  FinanceiroScreen, FaturaDetalheScreen, ConsumoScreen,
  calcDias, calcDiasItem, calcMensalidadeProporcional, calcPerfilMes, cavaloAtivoNoMes, calcFaturaProprietario,
  montarLinhasFechamento, exibicaoFaturaFechada, divisorRateioMes,
};
