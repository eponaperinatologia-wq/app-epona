// botijao-repro.jsx — Botijão de sêmen do Epona Repro Team (pedido de
// 05/12/2026).
//
// Estoque de palhetas organizado em botijão → canister → andar (cima/baixo).
// Botijões, lotes de palhetas e movimentações ficam na tabela botijao_repro
// (migration_botijao_repro.sql), com tipo 'botijao', 'botijao_palheta' ou
// 'botijao_movimento'. Cada botijão é de um vet e usa a cor dele no app.
//
// O saldo de cada lote não é um número que se decrementa: é o que entrou
// (cadastro + entradas + correções) menos as saídas por outro motivo e o que
// as inseminações registraram em dados.palhetasEstoque. Cada movimentação é
// uma linha nova, então dois aparelhos ao mesmo tempo não sobrescrevem um
// ao outro, e o histórico guarda tudo: saída cancelada fica marcada, lote
// excluído continua lá. Apagar ou editar a IA devolve as palhetas sozinho;
// a IA apagada continua no histórico, riscada.
import React, { useState, useMemo, useEffect, useRef, useContext, createContext } from 'react';
import { Icon } from './icons';

export const TIPO_BOTIJAO = 'botijao';
export const TIPO_PALHETA_BOTIJAO = 'botijao_palheta';
export const TIPO_MOVIMENTO_BOTIJAO = 'botijao_movimento';
export const CANISTERS_PADRAO = 6;
const MAX_CANISTERS = 30;
// Ids fixos: dois aparelhos abrindo a tela ao mesmo tempo não duplicam.
export const BOTIJOES_PADRAO = [
  { id: 'btj_alexandre', nome: 'Alexandre', ordem: 1 },
  { id: 'btj_kalvin', nome: 'Kalvin', ordem: 2 },
  { id: 'btj_ana', nome: 'Ana', ordem: 3 },
];
export const ANDARES = [
  { id: 'cima', label: 'Andar de cima' },
  { id: 'baixo', label: 'Andar de baixo' },
];
export const nomeAndar = (a) => (a === 'baixo' ? 'Andar de baixo' : 'Andar de cima');

const COR_PRIMARIA = '#7c2d8c';
export const COR_BOTIJAO = '#0369a1';
export const BG_BOTIJAO = '#e0f2fe';
// Botijão sem vet (ex.: o da central).
const COR_SEM_VET = '#64748b';

export const CORES_PALHETA = [
  { nome: 'Amarela', hex: '#facc15' },
  { nome: 'Laranja', hex: '#f97316' },
  { nome: 'Vermelha', hex: '#dc2626' },
  { nome: 'Rosa', hex: '#f472b6' },
  { nome: 'Lilás', hex: '#c084fc' },
  { nome: 'Roxa', hex: '#7e22ce' },
  { nome: 'Azul', hex: '#2563eb' },
  { nome: 'Azul-clara', hex: '#7dd3fc' },
  { nome: 'Verde', hex: '#16a34a' },
  { nome: 'Verde-clara', hex: '#86efac' },
  { nome: 'Marrom', hex: '#92400e' },
  { nome: 'Cinza', hex: '#9ca3af' },
  { nome: 'Preta', hex: '#111827' },
  { nome: 'Branca', hex: '#ffffff' },
  { nome: 'Transparente', hex: null },
];

// Busca sem acento, caixa ou espaço duplo ("Komme casall" = "KOMME CASALL").
export const normTxt = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();
// "Amarelo", "azul claro" e "Azul-clara" caem na mesma cor.
const chaveCor = (s) => normTxt(s).replace(/-/g, ' ').split(' ').filter(Boolean)
  .map(w => w.replace(/o$/, 'a')).join(' ');
const MAPA_CORES = new Map(CORES_PALHETA.map(c => [chaveCor(c.nome), c.hex]));
// hex da cor; null = transparente; undefined = cor fora da lista.
export const corPalhetaHex = (nome) => {
  const k = chaveCor(nome);
  return MAPA_CORES.has(k) ? MAPA_CORES.get(k) : undefined;
};

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const fmtData = (iso) => {
  if (!iso) return '';
  const [y, m, d] = String(iso).split('-');
  return d && m ? `${d}/${m}/${(y || '').slice(2)}` : String(iso);
};

// ── Banco (tabela botijao_repro) ─────────────────────────────
export function fromDbBotijaoRepro(r) {
  let dados = r?.dados || {};
  if (typeof dados === 'string') {
    try { dados = JSON.parse(dados || '{}'); } catch { dados = {}; }
  }
  let data = null;
  if (r?.created_at) {
    const d = new Date(r.created_at);
    data = Number.isNaN(d.getTime()) ? String(r.created_at).slice(0, 10) : d.toLocaleDateString('sv-SE');
  }
  return {
    id: r?.id, tipo: r?.tipo, dados, autor: r?.autor || '', vetId: r?.vet_id || null,
    data, criadoEm: r?.created_at || null, workspaceId: r?.workspace_id || 'repro',
  };
}
export const toDbBotijaoRepro = (n) => ({
  id: n.id, tipo: n.tipo, dados: n.dados || {}, autor: n.autor || '',
  vet_id: n.vetId || null, workspace_id: 'repro',
});

// ── Modelo ───────────────────────────────────────────────────
export function botijaoDe(row) {
  const d = row?.dados || {};
  const n = Math.floor(Number(d.canisters));
  return {
    id: row?.id,
    nome: String(d.nome || '').trim() || 'Botijão',
    canisters: n >= 1 ? Math.min(n, MAX_CANISTERS) : CANISTERS_PADRAO,
    ordem: Number(d.ordem) || 0,
    // id do vet dono; '' = escolhido "nenhum"; null = pelo nome do botijão.
    vetId: typeof d.vetId === 'string' ? d.vetId : null,
    removido: !!d.removido,
  };
}

export function loteDe(row) {
  const d = row?.dados || {};
  const c = Math.floor(Number(d.canister));
  return {
    id: row?.id,
    botijaoId: d.botijaoId || null,
    canister: c >= 1 ? c : 1,
    andar: d.andar === 'baixo' ? 'baixo' : 'cima',
    garanhao: String(d.garanhao || '').trim(),
    cor: String(d.cor || '').trim(),
    proprietario: String(d.proprietario || '').trim(),
    // Palhetas do cadastro (a primeira entrada). As outras entradas, as
    // saídas e as correções são movimentações.
    quantidade: Math.max(0, Math.floor(Number(d.quantidade) || 0)),
    observacao: String(d.observacao || '').trim(),
    data: row?.data || null,
    dataEntrada: d.dataEntrada || row?.data || null,
    criadoEm: row?.criadoEm || null,
    autor: row?.autor || '',
    // Excluído: sai do botijão, mas fica no histórico.
    removido: !!d.removido,
    removidoEm: d.removidoEm || null,
    removidoPor: d.removidoPor || '',
    saldoAoExcluir: Math.max(0, Math.floor(Number(d.saldoAoExcluir) || 0)),
  };
}

// Movimentação de um lote que não é IA: 'entrada' (mais palhetas), 'saida'
// (por outro motivo: outro botijão, outro veterinário…), 'ajuste' (correção
// da quantidade, com sinal) ou 'transferencia' (troca de lugar).
// 'ia_apagada' só registra que uma IA com palhetas do botijão foi apagada
// (as palhetas já voltam sozinhas, porque a IA deixa de contar).
const TIPOS_MOVIMENTO = ['entrada', 'saida', 'ajuste', 'transferencia', 'ia_apagada'];
export function movimentoDe(row) {
  const d = row?.dados || {};
  const tipo = TIPOS_MOVIMENTO.includes(d.tipo) ? d.tipo : 'ajuste';
  const q = tipo === 'ia_apagada' ? 0 : Math.trunc(Number(d.qtd) || 0);
  return {
    id: row?.id,
    loteId: d.loteId || null,
    tipo,
    qtd: tipo === 'ajuste' ? q : Math.abs(q),
    motivo: String(d.motivo || '').trim(),
    data: d.data || row?.data || null,
    criadoEm: row?.criadoEm || null,
    autor: row?.autor || '',
    vetId: row?.vetId || null,
    local: d.local || null,
    de: d.de || null,
    para: d.para || null,
    cancelado: !!d.cancelado,
    canceladoEm: d.canceladoEm || null,
    canceladoPor: d.canceladoPor || '',
    ia: tipo === 'ia_apagada' ? (d.ia || {}) : null,
  };
}

// Dados da movimentação que guarda uma IA apagada (null se ela não tirou
// palhetas do botijão). Vai com a cópia de cada lote, a égua, o local e o vet.
export function dadosIaApagada(reg, data = hojeIso()) {
  if (!reg || reg.tipo !== 'inseminacao_artificial') return null;
  const palhetas = (Array.isArray(reg.dados?.palhetasEstoque) ? reg.dados.palhetasEstoque : [])
    .filter(u => u?.loteId && Math.floor(Number(u.qtd) || 0) > 0);
  if (!palhetas.length) return null;
  return {
    loteId: palhetas[0].loteId, tipo: 'ia_apagada', qtd: 0, data,
    ia: {
      registroId: reg.id, data: reg.data || null, eguaId: reg.eguaId || null, localId: reg.localId || null,
      vetId: reg.vetId || null, autor: reg.autor || '', palhetas,
    },
  };
}

// Soma das movimentações de cada lote (canceladas não contam).
export function movimentosPorLote(movimentosRows = []) {
  const out = {};
  for (const m of (movimentosRows || []).map(movimentoDe)) {
    if (!m.loteId || m.cancelado) continue;
    const t = out[m.loteId] || (out[m.loteId] = { entradas: 0, saidas: 0, ajustes: 0 });
    if (m.tipo === 'entrada') t.entradas += m.qtd;
    else if (m.tipo === 'saida') t.saidas += m.qtd;
    else if (m.tipo === 'ajuste') t.ajustes += m.qtd;
  }
  return out;
}

// ── Dono e cor do botijão ────────────────────────────────────
// Vale o vet gravado no botijão (dados.vetId); sem isso, o vet cujo primeiro
// nome é o nome do botijão (Alexandre, Kalvin, Ana).
const primeiroNome = (s) => normTxt(s)
  .replace(/^dra?\.?\s+/, '')
  .replace(/^botijao\s+((do|da|de|dos|das)\s+)?/, '')
  .split(' ')[0] || '';

export function vetDoBotijao(botijao, vets = []) {
  if (!botijao || botijao.vetId === '') return null;
  const lista = (vets || []).filter(v => v && v.id);
  if (botijao.vetId) {
    const v = lista.find(x => x.id === botijao.vetId);
    if (v) return v;
  }
  const p = primeiroNome(botijao.nome);
  if (!p) return null;
  const mesmos = lista.filter(v => primeiroNome(v.nome) === p);
  return mesmos.find(v => v.ativo !== false) || mesmos[0] || null;
}

// "#abc" → "#aabbcc"; o que não for hex vira null.
export const hex6 = (cor) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(cor || '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
};
const canais = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const misturar = (hex, alvo, f) => {
  const a = canais(hex);
  const b = canais(alvo);
  return `#${a.map((v, i) => Math.round(v * (1 - f) + b[i] * f).toString(16).padStart(2, '0')).join('')}`;
};
// Luminância relativa (WCAG), 0 = preto, 1 = branco.
const luminancia = (hex) => {
  const [r, g, b] = canais(hex).map(v => v / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Tons da cor do vet: `cor` (botão ativo), `sobre` (texto em cima dela),
// `fundo` (claro), `borda` e `texto` (legível sobre o fundo claro). Cor
// clara demais (amarelo, rosa-bebê) ganha texto mais escuro.
export function tonsBotijao(cor) {
  const base = hex6(cor) || COR_SEM_VET;
  const lum = luminancia(base);
  return {
    cor: base,
    sobre: lum > 0.4 ? '#2a2820' : '#ffffff',
    fundo: misturar(base, '#ffffff', 0.86),
    borda: misturar(base, '#ffffff', 0.55),
    texto: lum > 0.3 ? misturar(base, '#000000', 0.4) : base,
  };
}

// Botijões em uso, na ordem cadastrada, já com o vet dono e os tons da cor.
export function botijoesAtivos(rows = [], vets = []) {
  return (rows || []).map(botijaoDe).filter(b => b.id && !b.removido)
    .sort((a, b) => (a.ordem - b.ordem) || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map(b => {
      const vet = vetDoBotijao(b, vets);
      return { ...b, vet, tons: tonsBotijao(vet ? vet.cor : COR_SEM_VET) };
    });
}

// Botijões de quem está usando o app: os ligados ao vet logado; sem nenhum,
// o botijão com o primeiro nome dele.
export function botijoesDoUsuario(botijoes = [], currentUser = null) {
  if (!currentUser) return [];
  const porVet = currentUser.id ? botijoes.filter(b => b.vet && b.vet.id === currentUser.id) : [];
  if (porVet.length) return porVet;
  const p = primeiroNome(currentUser.nome);
  return p ? botijoes.filter(b => !b.vet && b.vetId !== '' && primeiroNome(b.nome) === p) : [];
}
export const botijaoDoUsuario = (botijoes = [], currentUser = null) => botijoesDoUsuario(botijoes, currentUser)[0] || null;

// O botijão do usuário vem primeiro; os outros seguem a ordem cadastrada.
export function botijoesDoUsuarioPrimeiro(botijoes = [], currentUser = null) {
  const meus = botijoesDoUsuario(botijoes, currentUser);
  if (!meus.length) return botijoes;
  const ids = new Set(meus.map(b => b.id));
  return [...meus, ...botijoes.filter(b => !ids.has(b.id))];
}

// Palhetas que cada lote já perdeu para inseminações. `excluirRegistroId`:
// a IA em edição não conta contra ela mesma.
export function consumoPorLote(registros = [], excluirRegistroId = null) {
  const out = {};
  for (const r of (registros || [])) {
    if (!r || r.tipo !== 'inseminacao_artificial') continue;
    if (excluirRegistroId && r.id === excluirRegistroId) continue;
    const usadas = r.dados?.palhetasEstoque;
    if (!Array.isArray(usadas)) continue;
    for (const u of usadas) {
      const q = Math.floor(Number(u?.qtd) || 0);
      if (!u?.loteId || q <= 0) continue;
      out[u.loteId] = (out[u.loteId] || 0) + q;
    }
  }
  return out;
}

// Lotes com o saldo calculado. `saldoBruto` pode ficar negativo (IA usou
// mais do que foi cadastrado); `disponivel` nunca fica, e é 0 no lote
// excluído.
export function lotesComSaldo(lotesRows = [], registros = [], excluirRegistroId = null, movimentosRows = []) {
  const usado = consumoPorLote(registros, excluirRegistroId);
  const mov = movimentosPorLote(movimentosRows);
  return (lotesRows || []).map(loteDe).filter(l => l.id).map(l => {
    const usadas = usado[l.id] || 0;
    const m = mov[l.id] || { entradas: 0, saidas: 0, ajustes: 0 };
    const saldoBruto = l.quantidade + m.entradas + m.ajustes - m.saidas - usadas;
    return {
      ...l, usadas, entradas: m.entradas, saidas: m.saidas, ajustes: m.ajustes, saldoBruto,
      disponivel: l.removido ? 0 : Math.max(0, saldoBruto),
    };
  });
}

const ordemAndar = (a) => (a === 'baixo' ? 1 : 0);
export function comparaLocal(ordemBotijao = {}) {
  const pos = (id) => (id in ordemBotijao ? ordemBotijao[id] : 999);
  return (a, b) => (pos(a.botijaoId) - pos(b.botijaoId))
    || (a.canister - b.canister)
    || (ordemAndar(a.andar) - ordemAndar(b.andar))
    || a.garanhao.localeCompare(b.garanhao, 'pt-BR');
}

export function agruparPorGaranhao(lotes = []) {
  const mapa = new Map();
  for (const l of lotes) {
    const k = normTxt(l.garanhao) || '—';
    if (!mapa.has(k)) mapa.set(k, { chave: k, nome: l.garanhao || 'Sem nome', total: 0, lotes: [] });
    const g = mapa.get(k);
    g.total += l.disponivel;
    g.lotes.push(l);
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Lote sugerido ao escolher o garanhão na IA: primeiro o botijão de quem
// está registrando, depois a ordem dos botijões, o canister e o andar.
export function lotePreferido(lotes = [], botijoes = [], currentUser = null) {
  const meus = new Set(botijoesDoUsuario(botijoes, currentUser).map(b => b.id));
  const ordem = Object.fromEntries(botijoes.map((b, i) => [b.id, i]));
  const cmp = comparaLocal(ordem);
  const ehMeu = (l) => (meus.has(l.botijaoId) ? 0 : 1);
  return [...lotes].filter(l => l.disponivel > 0)
    .sort((a, b) => (ehMeu(a) - ehMeu(b)) || cmp(a, b))[0] || null;
}

// O que a IA grava de cada lote: o id (para baixar o estoque) e uma cópia
// do lote, que segue legível mesmo se o lote for excluído depois.
export function snapshotLote(l, botijao, qtd) {
  return {
    loteId: l.id, qtd,
    garanhao: l.garanhao, cor: l.cor, proprietario: l.proprietario,
    botijaoId: l.botijaoId, botijaoNome: botijao?.nome || '',
    canister: l.canister, andar: l.andar,
  };
}

// Texto do detalhe da IA: "Kalvin · C3 baixo · Azul (2)".
export function resumoPalhetasEstoque(palhetasEstoque = []) {
  return (Array.isArray(palhetasEstoque) ? palhetasEstoque : [])
    .filter(u => Math.floor(Number(u?.qtd) || 0) > 0)
    .map(u => `${u.botijaoNome || 'Botijão'} · C${u.canister} ${u.andar === 'baixo' ? 'baixo' : 'cima'}${u.cor ? ` · ${u.cor}` : ''} (${u.qtd})`)
    .join(', ');
}

// ── Histórico de movimentações ───────────────────────────────
export const hojeIso = () => new Date().toLocaleDateString('sv-SE');
// Onde o lote está, guardado em cada movimentação (o nome do botijão segue
// legível mesmo se ele for removido depois).
export const localDoLote = (l, botijao) => ({
  botijaoId: l.botijaoId, botijaoNome: botijao?.nome || '', canister: l.canister, andar: l.andar,
});
// No mesmo dia, o que aconteceu antes fica embaixo.
const ORDEM_NO_DIA = { cadastro: 0, entrada: 1, transferencia: 2, ajuste: 3, ia: 4, saida: 5, exclusao: 6 };
const cronologico = (a, b) => String(a.data || '').localeCompare(String(b.data || ''))
  || String(a.criadoEm || '').localeCompare(String(b.criadoEm || ''));

// Tudo o que aconteceu com as palhetas, do mais recente para o mais antigo:
// cadastro e novas entradas, saídas por IA (lidas das próprias IAs) e por
// outro motivo, correções de quantidade, trocas de lugar e exclusões.
export function historicoBotijao({ lotesRows = [], movimentosRows = [], registros = [] } = {}) {
  const lotes = {};
  for (const l of (lotesRows || []).map(loteDe)) if (l.id) lotes[l.id] = l;
  const movs = (movimentosRows || []).map(movimentoDe).filter(m => m.id && m.loteId);
  const trocas = {};
  for (const m of movs) if (m.tipo === 'transferencia') (trocas[m.loteId] = trocas[m.loteId] || []).push(m);
  const itens = [];
  for (const l of Object.values(lotes)) {
    // Onde o lote entrou: o lugar antes da primeira troca.
    const primeira = (trocas[l.id] || []).slice().sort(cronologico)[0];
    const local = primeira?.de || { botijaoId: l.botijaoId, canister: l.canister, andar: l.andar };
    if (l.quantidade > 0) {
      itens.push({
        id: `cad:${l.id}`, tipo: 'cadastro', loteId: l.id, data: l.dataEntrada, criadoEm: l.criadoEm,
        qtd: l.quantidade, autor: l.autor, local, motivo: l.observacao,
      });
    }
    if (l.removido) {
      itens.push({ id: `exc:${l.id}`, tipo: 'exclusao', loteId: l.id, data: l.removidoEm, qtd: l.saldoAoExcluir, autor: l.removidoPor });
    }
  }
  // Palhetas de uma IA somadas por lote, com a cópia do lote gravada nela.
  const usosPorLote = (palhetasEstoque) => {
    const porLote = new Map();
    for (const u of (Array.isArray(palhetasEstoque) ? palhetasEstoque : [])) {
      const q = Math.max(0, Math.floor(Number(u?.qtd) || 0));
      if (!u?.loteId || q <= 0) continue;
      const atual = porLote.get(u.loteId);
      porLote.set(u.loteId, { qtd: (atual?.qtd || 0) + q, snapshot: atual?.snapshot || u });
    }
    return porLote;
  };
  const ias = (registros || []).filter(r => r && r.tipo === 'inseminacao_artificial');
  const iasVivas = new Set(ias.map(r => r.id));
  for (const m of movs) {
    if (m.tipo !== 'ia_apagada') {
      itens.push({ ...m, id: `mov:${m.id}`, movimentoId: m.id, local: m.tipo === 'transferencia' ? m.de : m.local });
      continue;
    }
    // IA apagada: a linha dela fica, riscada (se a IA ainda existe, nada).
    const ia = m.ia || {};
    if (ia.registroId && iasVivas.has(ia.registroId)) continue;
    for (const [loteId, { qtd, snapshot }] of usosPorLote(ia.palhetas)) {
      itens.push({
        id: `iax:${m.id}:${loteId}`, tipo: 'ia', loteId, data: ia.data || m.data, qtd, registroId: ia.registroId || null,
        eguaId: ia.eguaId || null, localId: ia.localId || null, vetId: ia.vetId || null, autor: ia.autor || '',
        snapshot, local: snapshot?.botijaoId ? snapshot : null,
        cancelado: true, apagada: true, canceladoEm: m.data, canceladoPor: m.autor, criadoEm: m.criadoEm,
      });
    }
  }
  for (const r of ias) {
    for (const [loteId, { qtd, snapshot }] of usosPorLote(r.dados?.palhetasEstoque)) {
      itens.push({
        id: `ia:${r.id}:${loteId}`, tipo: 'ia', loteId, data: r.data, qtd, registroId: r.id,
        eguaId: r.eguaId || null, localId: r.localId || null, vetId: r.vetId || null, autor: r.autor || '',
        snapshot, local: snapshot?.botijaoId ? snapshot : null,
      });
    }
  }
  return itens
    .map(it => ({ ...it, lote: lotes[it.loteId] || null }))
    .sort((a, b) => String(b.data || '').localeCompare(String(a.data || ''))
      || (ORDEM_NO_DIA[b.tipo] - ORDEM_NO_DIA[a.tipo])
      || String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
}

// Quanto o item mexe no estoque: + entrada, − saída, 0 troca de lugar.
// Saída cancelada não mexe.
export function efeitoHistorico(it) {
  if (it.cancelado) return 0;
  if (it.tipo === 'cadastro' || it.tipo === 'entrada' || it.tipo === 'ajuste') return it.qtd;
  if (it.tipo === 'ia' || it.tipo === 'saida' || it.tipo === 'exclusao') return -it.qtd;
  return 0;
}

// Dados do estoque para o formulário de IA (Provider no ReproApp). Fora do
// Repro Team (espelho do haras) não há Provider e o campo do garanhão fica
// só como texto, como sempre foi.
export const EstoqueSemenContext = createContext(null);

// ── Peças de UI ──────────────────────────────────────────────
const sx = {
  input: {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  },
  label: {
    fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em',
    marginBottom: 6, fontWeight: 700,
  },
  titulo: { fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)', marginBottom: 4 },
  btnPrim: {
    background: COR_PRIMARIA, color: '#fff', border: 'none', borderRadius: 10, padding: '11px 16px',
    fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
  },
  btnSec: {
    background: 'var(--card)', color: 'var(--ink-2)', border: '1px solid var(--line)', borderRadius: 10,
    padding: '11px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
  },
  btnPerigo: {
    background: 'none', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 10,
    padding: '11px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
  },
  erro: { fontSize: 12, color: '#dc2626', marginBottom: 10 },
};
const chip = (ativo) => ({
  padding: '7px 11px', borderRadius: 8, fontSize: 12, fontWeight: 600,
  border: `1px solid ${ativo ? COR_PRIMARIA : 'var(--line)'}`,
  background: ativo ? '#f5e8ff' : 'var(--card)',
  color: ativo ? COR_PRIMARIA : 'var(--ink-2)',
  cursor: 'pointer', fontFamily: 'var(--sans)',
});

// Chip na cor de um vet/botijão (tons de tonsBotijao).
const chipTons = (ativo, t) => ({
  ...chip(false),
  display: 'flex', alignItems: 'center', gap: 6,
  ...(ativo ? { border: `1px solid ${t.cor}`, background: t.fundo, color: t.texto } : {}),
});
const Bolinha = ({ cor, size = 10 }) => (
  <span style={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', background: cor, flexShrink: 0 }} />
);

function Campo({ label, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={sx.label}>{label}</div>
      {children}
    </div>
  );
}

// Mesmo visual do Modal do Repro. `z` acima de 100 quando abre por cima de
// outro modal (seletor do botijão dentro do formulário da IA).
function Janela({ onClose, children, z = 100 }) {
  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: z,
      padding: '20px 20px 100px',
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: 'var(--bg)', borderRadius: 16, padding: 22, maxWidth: 440, width: '100%',
        maxHeight: '85vh', overflowY: 'auto', boxSizing: 'border-box',
      }}>{children}</div>
    </div>
  );
}

export function PontoCor({ cor, size = 12 }) {
  const hex = corPalhetaHex(cor);
  const transparente = hex === null;
  const fora = hex === undefined;
  return (
    <span title={cor || 'sem cor'} style={{
      display: 'inline-block', width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: (transparente || fora) ? 'transparent' : hex,
      border: transparente ? '1.5px dashed #9ca3af'
        : fora ? '1.5px solid #9ca3af' : '1px solid rgba(0,0,0,0.25)',
      boxSizing: 'border-box',
    }} />
  );
}

function Contador({ valor, onChange, min = 0, max = Infinity }) {
  const v = Math.floor(Number(valor) || 0);
  const btn = (desab) => ({
    width: 34, height: 34, borderRadius: 8, border: '1px solid var(--line)', padding: 0,
    background: desab ? 'var(--soft)' : 'var(--card)', color: desab ? 'var(--ink-3)' : 'var(--ink)',
    cursor: desab ? 'default' : 'pointer', display: 'grid', placeItems: 'center',
  });
  const limitar = (n) => Math.max(min, Math.min(max, n));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <button type="button" aria-label="Diminuir" onClick={() => onChange(limitar(v - 1))} disabled={v <= min} style={btn(v <= min)}>
        <Icon name="minus" size={14} />
      </button>
      <input type="number" inputMode="numeric" min={min} max={Number.isFinite(max) ? max : undefined}
        value={v} onChange={e => onChange(limitar(Math.floor(Number(e.target.value) || 0)))}
        style={{
          width: 56, textAlign: 'center', padding: '7px 4px', borderRadius: 8, boxSizing: 'border-box',
          border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)',
          fontSize: 15, fontWeight: 700, fontFamily: 'var(--sans)', outline: 'none',
        }} />
      <button type="button" aria-label="Aumentar" onClick={() => onChange(limitar(v + 1))} disabled={v >= max} style={btn(v >= max)}>
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}

function CaixaBusca({ value, onChange, placeholder, autoFocus = false }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8, background: 'var(--card)',
      border: '1px solid var(--line)', borderRadius: 12, padding: '9px 12px',
    }}>
      <Icon name="search" size={16} color="var(--ink-3)" />
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        autoFocus={autoFocus}
        style={{
          flex: 1, minWidth: 0, border: 'none', background: 'transparent', outline: 'none',
          fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)',
        }} />
      {value && (
        <button type="button" onClick={() => onChange('')} aria-label="Limpar busca" style={{
          background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--ink-3)',
          display: 'grid', placeItems: 'center',
        }}><Icon name="x" size={14} /></button>
      )}
    </div>
  );
}

function LinhaLote({ lote, destacado = false, corDestaque = BG_BOTIJAO, onClick }) {
  const esgotada = lote.disponivel <= 0;
  return (
    <button type="button" onClick={onClick} style={{
      width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 6px',
      background: destacado ? corDestaque : 'none', border: 'none', borderRadius: 8,
      cursor: 'pointer', textAlign: 'left', fontFamily: 'var(--sans)', opacity: esgotada ? 0.5 : 1,
      transition: 'background 0.3s',
    }}>
      <PontoCor cor={lote.cor} size={14} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {lote.garanhao || 'Sem nome'}
        </div>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {[lote.cor || 'sem cor', lote.proprietario].filter(Boolean).join(' · ')}
        </div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: esgotada ? 'var(--ink-3)' : 'var(--ink)' }}>{lote.disponivel}</div>
        <div style={{ fontSize: 10, color: 'var(--ink-3)' }}>{esgotada ? 'esgotada' : (lote.disponivel === 1 ? 'palheta' : 'palhetas')}</div>
      </div>
    </button>
  );
}

// ── Tela: Veterinária → Botijão ──────────────────────────────
const AVISOS_BOTIJAO = {
  carregando: { titulo: 'Carregando o botijão…', texto: '' },
  sem_tabela: {
    titulo: 'Falta ativar o botijão no banco de dados',
    texto: 'Para usar o botijão, rode uma vez o arquivo migration_botijao_repro.sql no Supabase (SQL Editor). Depois, feche e abra o app.',
  },
};

export function ReproBotijao({
  botijoesRepro = [], palhetasRepro = [], registrosRepro = [], eguasLookup = [], propRepro = [],
  vetsExternos = [], locaisRepro = [], movimentosRepro = [], aviso = null,
  currentUser = null, addBotijao, updateBotijao, addPalheta, updatePalheta, addMovimento, updateMovimento, onBack,
}) {
  // Primeira abertura com a tabela vazia: cria os botijões do Alexandre, do
  // Kalvin e da Ana (a migração já cria; isto cobre banco sem eles).
  const semeado = useRef(false);
  useEffect(() => {
    if (aviso || semeado.current || !addBotijao) return;
    semeado.current = true;
    if ((botijoesRepro || []).length > 0) return;
    BOTIJOES_PADRAO.forEach(b => addBotijao({
      id: b.id, autor: currentUser?.nome || '', vetId: currentUser?.id || null,
      dados: { nome: b.nome, canisters: CANISTERS_PADRAO, ordem: b.ordem },
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aviso]);

  // O botijão de quem abriu a tela vem primeiro e já selecionado.
  const botijoes = useMemo(
    () => botijoesDoUsuarioPrimeiro(botijoesAtivos(botijoesRepro, vetsExternos), currentUser),
    [botijoesRepro, vetsExternos, currentUser],
  );
  const meusIds = useMemo(() => new Set(botijoesDoUsuario(botijoes, currentUser).map(b => b.id)), [botijoes, currentUser]);
  const ordemBotijao = useMemo(() => Object.fromEntries(botijoes.map((b, i) => [b.id, i])), [botijoes]);
  const botijaoPorId = useMemo(() => Object.fromEntries(botijoes.map(b => [b.id, b])), [botijoes]);
  const lotes = useMemo(
    () => lotesComSaldo(palhetasRepro, registrosRepro, null, movimentosRepro),
    [palhetasRepro, registrosRepro, movimentosRepro],
  );
  const lotesAtivos = useMemo(() => lotes.filter(l => !l.removido && l.botijaoId in botijaoPorId), [lotes, botijaoPorId]);
  // Palhetas com saldo cujo botijão não existe mais: aparecem à parte para
  // não sumirem do estoque.
  const lotesSemBotijao = useMemo(() => lotes.filter(l => !l.removido && l.disponivel > 0 && !(l.botijaoId in botijaoPorId)), [lotes, botijaoPorId]);
  const totalPorBotijao = useMemo(() => {
    const t = {};
    for (const l of lotesAtivos) t[l.botijaoId] = (t[l.botijaoId] || 0) + l.disponivel;
    return t;
  }, [lotesAtivos]);
  const totalGeral = lotesAtivos.reduce((s, l) => s + l.disponivel, 0)
    + lotesSemBotijao.reduce((s, l) => s + l.disponivel, 0);
  const nGaranhoes = agruparPorGaranhao([...lotesAtivos, ...lotesSemBotijao].filter(l => l.disponivel > 0)).length;
  const nEsgotadas = lotesAtivos.filter(l => l.disponivel <= 0).length;

  // Nomes para o histórico: égua, local, vet e botijão (até removido).
  const ctxHistorico = useMemo(() => {
    const eguas = Object.fromEntries((eguasLookup || []).map(e => [e.id, e]));
    const locais = Object.fromEntries((locaisRepro || []).map(l => [l.id, l.nome]));
    const vets = Object.fromEntries((vetsExternos || []).map(v => [v.id, v.nome]));
    const nomesBotijao = Object.fromEntries((botijoesRepro || []).map(botijaoDe).map(b => [b.id, b.nome]));
    return {
      botijaoPorId,
      nomeBotijao: (id, reserva) => botijaoPorId[id]?.nome || nomesBotijao[id] || reserva || 'Botijão',
      nomeEgua: (id) => eguas[id]?.nome || 'égua',
      nomeLocal: (id, eguaId) => locais[id] || locais[eguas[eguaId]?.localId] || '',
      nomeVet: (id) => vets[id] || '',
    };
  }, [eguasLookup, locaisRepro, vetsExternos, botijoesRepro, botijaoPorId]);
  const historico = useMemo(
    () => historicoBotijao({ lotesRows: palhetasRepro, movimentosRows: movimentosRepro, registros: registrosRepro }),
    [palhetasRepro, movimentosRepro, registrosRepro],
  );
  const sugestoesMotivo = useMemo(() => {
    const s = new Map();
    for (const it of historico) if (it.tipo === 'saida' && it.motivo) s.set(normTxt(it.motivo), it.motivo);
    return [...s.values()];
  }, [historico]);

  const sugestoesGaranhao = useMemo(() => {
    const s = new Map();
    for (const l of lotes) if (l.garanhao) s.set(normTxt(l.garanhao), l.garanhao);
    for (const r of (registrosRepro || [])) {
      const g = r?.tipo === 'inseminacao_artificial' ? String(r.dados?.garanhao || '').trim() : '';
      if (g && !s.has(normTxt(g))) s.set(normTxt(g), g);
    }
    return [...s.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [lotes, registrosRepro]);
  const sugestoesProprietario = useMemo(() => {
    const s = new Map();
    for (const l of lotes) if (l.proprietario) s.set(normTxt(l.proprietario), l.proprietario);
    for (const p of (propRepro || [])) if (p?.nome && !s.has(normTxt(p.nome))) s.set(normTxt(p.nome), p.nome);
    return [...s.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [lotes, propRepro]);
  // Vets que podem ser donos de botijão (os inativos só se já forem donos).
  const vetsDonos = useMemo(() => {
    const donos = new Set(botijoes.map(b => b.vet?.id).filter(Boolean));
    return (vetsExternos || []).filter(v => v && v.id && (v.ativo !== false || donos.has(v.id)))
      .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
  }, [vetsExternos, botijoes]);

  // Sem escolha ainda: o botijão do usuário (ou o primeiro).
  const [selId, setSelId] = useState(null);
  const botijaoSel = botijaoPorId[selId] || botijoes[0] || null;
  const tonsSel = botijaoSel?.tons || tonsBotijao(COR_SEM_VET);

  const [busca, setBusca] = useState('');
  const [mostrarEsgotadas, setMostrarEsgotadas] = useState(false);
  const [modalLote, setModalLote] = useState(null); // { loteId } | { base: { botijaoId, canister, andar } }
  const [modalBotijao, setModalBotijao] = useState(null); // { id } | { novo: true }
  const [modalSaida, setModalSaida] = useState(null); // { loteId }
  // Histórico de movimentações em tela própria; `loteId` filtra um lote.
  const [telaHistorico, setTelaHistorico] = useState(null); // { loteId } | null
  const [destaque, setDestaque] = useState(null); // { loteId, botijaoId, canister, rolar }
  // Canisters abertos, por botijão ("btj_x:3"). Começam todos fechados.
  const [abertos, setAbertos] = useState(() => new Set());
  const chaveCan = (botijaoId, n) => `${botijaoId}:${n}`;
  const abrirCanister = (botijaoId, n) => setAbertos(prev => new Set(prev).add(chaveCan(botijaoId, n)));
  const alternarCanister = (n) => setAbertos(prev => {
    const s = new Set(prev);
    const k = chaveCan(botijaoSel.id, n);
    if (s.has(k)) s.delete(k); else s.add(k);
    return s;
  });

  // Mostra um lote: seleciona o botijão, abre o canister e pisca a linha.
  const mostrarLote = (loteId, botijaoId, canister, rolar = true) => {
    if (!(botijaoId in botijaoPorId)) return;
    setSelId(botijaoId);
    abrirCanister(botijaoId, canister);
    setDestaque({ loteId, botijaoId, canister, rolar });
  };
  useEffect(() => {
    if (!destaque) return undefined;
    if (destaque.rolar) {
      const el = document.getElementById(`btj-canister-${destaque.canister}`);
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const t = setTimeout(() => setDestaque(null), 2600);
    return () => clearTimeout(t);
  }, [destaque]);

  const termo = normTxt(busca);
  const resultados = useMemo(() => {
    if (!termo) return [];
    const cmp = comparaLocal(ordemBotijao);
    const achados = [...lotesAtivos, ...lotesSemBotijao].filter(l => (mostrarEsgotadas || l.disponivel > 0)
      && (normTxt(l.garanhao).includes(termo) || normTxt(l.proprietario).includes(termo)));
    return agruparPorGaranhao(achados).map(g => ({ ...g, lotes: [...g.lotes].sort(cmp) }));
  }, [termo, lotesAtivos, lotesSemBotijao, mostrarEsgotadas, ordemBotijao]);

  const irParaLote = (l) => {
    if (!(l.botijaoId in botijaoPorId)) { setModalLote({ loteId: l.id }); return; }
    setBusca('');
    mostrarLote(l.id, l.botijaoId, l.canister);
  };

  const autoria = { autor: currentUser?.nome || '', vetId: currentUser?.id || null };
  const novoMovimento = (loteId, dados) => addMovimento && addMovimento({ ...autoria, dados: { loteId, data: hojeIso(), ...dados } });

  // Devolve o lote gravado ({ id, botijaoId, canister }) para a tela ir até ele.
  // Quantidade e lugar não se reescrevem: viram movimentações no histórico.
  const salvarLote = (loteAtual, form) => {
    const { quantidadeDisponivel, quantidadeMudou, dataEntrada, ...resto } = form;
    const onde = { botijaoId: resto.botijaoId, canister: resto.canister };
    if (loteAtual) {
      const row = (palhetasRepro || []).find(r => r.id === loteAtual.id);
      const mudouLugar = loteAtual.botijaoId !== resto.botijaoId || loteAtual.canister !== resto.canister
        || loteAtual.andar !== resto.andar;
      updatePalheta(loteAtual.id, { dados: { ...(row?.dados || {}), ...resto } });
      if (mudouLugar) {
        novoMovimento(loteAtual.id, {
          tipo: 'transferencia',
          de: localDoLote(loteAtual, botijaoPorId[loteAtual.botijaoId]),
          para: localDoLote(resto, botijaoPorId[resto.botijaoId]),
        });
      }
      // Correção da contagem: a diferença para o saldo de agora.
      const delta = quantidadeMudou ? quantidadeDisponivel - loteAtual.saldoBruto : 0;
      if (delta !== 0) {
        novoMovimento(loteAtual.id, {
          tipo: 'ajuste', qtd: delta, motivo: 'Quantidade corrigida',
          local: localDoLote(resto, botijaoPorId[resto.botijaoId]),
        });
      }
      return { id: loteAtual.id, ...onde };
    }
    // Mesmo garanhão, cor e proprietário no mesmo lugar: entrada no lote que já existe.
    const igual = lotes.find(l => !l.removido && l.botijaoId === resto.botijaoId && l.canister === resto.canister
      && l.andar === resto.andar && normTxt(l.garanhao) === normTxt(resto.garanhao)
      && normTxt(l.cor) === normTxt(resto.cor) && normTxt(l.proprietario) === normTxt(resto.proprietario));
    if (igual) {
      novoMovimento(igual.id, {
        tipo: 'entrada', qtd: quantidadeDisponivel, data: dataEntrada || hojeIso(), motivo: resto.observacao || '',
        local: localDoLote(igual, botijaoPorId[igual.botijaoId]),
      });
      return { id: igual.id, ...onde };
    }
    const novo = addPalheta({
      ...autoria,
      dados: { ...resto, quantidade: quantidadeDisponivel, dataEntrada: dataEntrada || hojeIso() },
    });
    return novo?.id ? { id: novo.id, ...onde } : null;
  };

  // Excluir não apaga: o lote sai do botijão e continua no histórico.
  const excluirLote = (lote) => {
    const row = (palhetasRepro || []).find(r => r.id === lote.id);
    updatePalheta(lote.id, {
      dados: {
        ...(row?.dados || {}), removido: true, removidoEm: hojeIso(),
        removidoPor: currentUser?.nome || '', saldoAoExcluir: lote.disponivel,
      },
    });
  };
  const registrarSaida = (lote, { qtd, motivo, data }) => {
    novoMovimento(lote.id, { tipo: 'saida', qtd, motivo, data, local: localDoLote(lote, botijaoPorId[lote.botijaoId]) });
  };
  // Saída lançada por engano: volta para o estoque, mas fica no histórico.
  const cancelarSaida = (movimentoId) => {
    const row = (movimentosRepro || []).find(r => r.id === movimentoId);
    if (!row || !updateMovimento) return;
    updateMovimento(movimentoId, {
      dados: { ...(row.dados || {}), cancelado: true, canceladoEm: hojeIso(), canceladoPor: currentUser?.nome || '' },
    });
  };

  // vetId: id do vet, '' = nenhum; ausente = não mexe no vínculo.
  const salvarBotijao = (atualId, { nome, canisters, vetId }) => {
    const vinculo = typeof vetId === 'string' ? { vetId } : {};
    if (atualId) {
      const row = (botijoesRepro || []).find(r => r.id === atualId);
      updateBotijao(atualId, { dados: { ...(row?.dados || {}), nome, canisters, ...vinculo } });
      return;
    }
    const ordem = (botijoesRepro || []).reduce((m, r) => Math.max(m, botijaoDe(r).ordem), 0) + 1;
    const novo = addBotijao({
      autor: currentUser?.nome || '', vetId: currentUser?.id || null,
      dados: { nome, canisters, ordem, ...vinculo },
    });
    if (novo?.id) setSelId(novo.id);
  };
  const removerBotijao = (id) => {
    const row = (botijoesRepro || []).find(r => r.id === id);
    updateBotijao(id, { dados: { ...(row?.dados || {}), removido: true } });
    if (selId === id) setSelId(null);
  };

  const loteEmEdicao = modalLote?.loteId ? lotes.find(l => l.id === modalLote.loteId) : null;
  const loteSaida = modalSaida?.loteId ? lotes.find(l => l.id === modalSaida.loteId && !l.removido) : null;
  const botijaoEmEdicao = modalBotijao?.id ? botijaoPorId[modalBotijao.id] : null;
  const lotesDoSel = botijaoSel ? lotesAtivos.filter(l => l.botijaoId === botijaoSel.id) : [];
  const canisters = botijaoSel ? Array.from({ length: botijaoSel.canisters }, (_, i) => i + 1) : [];
  const todosAbertos = !!botijaoSel && canisters.length > 0 && canisters.every(n => abertos.has(chaveCan(botijaoSel.id, n)));
  const alternarTodos = () => setAbertos(prev => {
    const s = new Set(prev);
    canisters.forEach(n => { const k = chaveCan(botijaoSel.id, n); if (todosAbertos) s.delete(k); else s.add(k); });
    return s;
  });
  const nLotesResultado = resultados.reduce((s, g) => s + g.lotes.length, 0);
  const totalResultado = resultados.reduce((s, g) => s + g.total, 0);

  const btnVoltar = {
    background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer',
    padding: '4px 6px 4px 0', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--sans)',
  };
  const btnPequeno = {
    display: 'flex', alignItems: 'center', gap: 4, padding: '5px 9px', borderRadius: 8,
    border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)',
    fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
  };
  const card = {
    background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
    padding: '12px 14px', marginBottom: 10,
  };
  const cabecalho = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 20px 4px' }}>
      <button onClick={onBack} style={btnVoltar}><Icon name="arrow-left" size={14} /> Voltar</button>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)' }}>Botijão</div>
    </div>
  );

  // Tabela ainda não criada (ou erro ao carregar): avisa e não grava nada.
  if (aviso) {
    const a = AVISOS_BOTIJAO[aviso] || {
      titulo: 'Não foi possível abrir o botijão',
      texto: `O banco respondeu: “${aviso}”. Feche e abra o app para tentar de novo.`,
    };
    return (
      <div style={{ paddingBottom: 100 }}>
        {cabecalho}
        <div style={{ padding: '8px 20px 0' }}>
          <div style={{ ...card, border: '1px solid #fcd34d', background: '#fffbeb' }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#92400e' }}>{a.titulo}</div>
            {a.texto && <div style={{ fontSize: 13, color: '#92400e', marginTop: 6, lineHeight: 1.45 }}>{a.texto}</div>}
          </div>
        </div>
      </div>
    );
  }

  const abrirHistorico = (loteId = null) => {
    setModalLote(null);
    setTelaHistorico({ loteId });
    try { window.scrollTo(0, 0); } catch {}
  };
  if (telaHistorico) {
    return (
      <TelaHistorico
        itens={historico}
        ctx={ctxHistorico}
        botijoes={botijoes}
        loteId={telaHistorico.loteId || null}
        onLimparLote={() => setTelaHistorico({ loteId: null })}
        onCancelarSaida={updateMovimento ? cancelarSaida : null}
        onVoltar={() => setTelaHistorico(null)}
      />
    );
  }

  return (
    <div style={{ paddingBottom: 100 }}>
      {cabecalho}
      <div style={{ padding: '0 20px' }}>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 12 }}>
          {plural(totalGeral, 'palheta', 'palhetas')} em estoque · {plural(nGaranhoes, 'garanhão', 'garanhões')}
        </div>

        <CaixaBusca value={busca} onChange={setBusca} placeholder="Buscar garanhão ou proprietário" />

        {termo ? (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 8 }}>
              {nLotesResultado === 0
                ? `Nenhuma palheta encontrada para “${busca.trim()}”.`
                : `${plural(totalResultado, 'palheta', 'palhetas')} em ${plural(nLotesResultado, 'local', 'locais')}`}
            </div>
            {resultados.map(g => (
              <div key={g.chave} style={card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>{g.nome}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', flexShrink: 0 }}>{plural(g.total, 'palheta', 'palhetas')}</div>
                </div>
                {g.lotes.map(l => {
                  const b = botijaoPorId[l.botijaoId];
                  const t = b ? b.tons : tonsBotijao(COR_SEM_VET);
                  return (
                    <div key={l.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0 4px', opacity: l.disponivel > 0 ? 1 : 0.55 }}>
                      <button type="button" onClick={() => setModalLote({ loteId: l.id })} style={{
                        width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: 0,
                        background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'var(--sans)',
                      }}>
                        <PontoCor cor={l.cor} />
                        <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--ink)' }}>
                          {[l.cor || 'sem cor', l.proprietario].filter(Boolean).join(' · ')}
                        </span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', flexShrink: 0 }}>
                          {l.disponivel > 0 ? plural(l.disponivel, 'palheta', 'palhetas') : 'esgotada'}
                        </span>
                      </button>
                      <button type="button" onClick={() => irParaLote(l)} style={{
                        display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, padding: '6px 8px',
                        width: '100%', borderRadius: 8, border: `1px solid ${t.borda}`, background: t.fundo,
                        color: t.texto, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                        textAlign: 'left', fontFamily: 'var(--sans)',
                      }}>
                        <Icon name="botijao" size={14} color={t.cor} />
                        <span style={{ flex: 1 }}>
                          {b ? `Botijão ${b.nome}` : 'Sem botijão'} › Canister {l.canister} › {nomeAndar(l.andar)}
                        </span>
                        <Icon name="chevron-right" size={13} color={t.texto} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '14px 0 6px', WebkitOverflowScrolling: 'touch' }}>
              {botijoes.map(b => {
                const ativo = botijaoSel?.id === b.id;
                const t = b.tons;
                return (
                  <button key={b.id} onClick={() => setSelId(b.id)} aria-pressed={ativo} style={{
                    flexShrink: 0, padding: '10px 14px', borderRadius: 12, textAlign: 'left', minWidth: 92,
                    border: `1.5px solid ${ativo ? t.cor : t.borda}`,
                    background: ativo ? t.cor : t.fundo, cursor: 'pointer', fontFamily: 'var(--sans)',
                    boxShadow: ativo ? `0 2px 8px ${t.cor}55` : 'none',
                  }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: ativo ? t.sobre : t.texto }}>{b.nome}</div>
                    <div style={{ fontSize: 11, color: ativo ? t.sobre : 'var(--ink-3)', opacity: ativo ? 0.85 : 1, marginTop: 2 }}>
                      {meusIds.has(b.id) ? 'Seu · ' : ''}{plural(totalPorBotijao[b.id] || 0, 'palheta', 'palhetas')}
                    </div>
                  </button>
                );
              })}
              <button onClick={() => setModalBotijao({ novo: true })} style={{
                flexShrink: 0, padding: '10px 14px', borderRadius: 12, border: '1.5px dashed var(--line)',
                background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer', fontFamily: 'var(--sans)',
                fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4,
              }}>
                <Icon name="plus" size={14} /> Novo botijão
              </button>
            </div>

            {botijaoSel && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '10px 0 8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <div style={{
                      width: 38, height: 38, borderRadius: 11, background: tonsSel.fundo, border: `1px solid ${tonsSel.borda}`,
                      display: 'grid', placeItems: 'center', flexShrink: 0,
                    }}>
                      <Icon name="botijao" size={20} color={tonsSel.cor} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink)' }}>Botijão {botijaoSel.nome}</div>
                      <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                        {[
                          botijaoSel.vet && normTxt(botijaoSel.vet.nome) !== normTxt(botijaoSel.nome) ? botijaoSel.vet.nome : null,
                          plural(botijaoSel.canisters, 'canister', 'canisters'),
                          plural(totalPorBotijao[botijaoSel.id] || 0, 'palheta', 'palhetas'),
                        ].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  </div>
                  <button onClick={() => setModalBotijao({ id: botijaoSel.id })} style={btnPequeno}>
                    <Icon name="edit" size={12} /> Editar
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6 }}>
                  <button type="button" onClick={alternarTodos} style={{
                    background: 'none', border: 'none', padding: '2px 0', cursor: 'pointer',
                    color: tonsSel.texto, fontSize: 12, fontWeight: 600, fontFamily: 'var(--sans)',
                  }}>
                    {todosAbertos ? 'Fechar todos' : 'Abrir todos'}
                  </button>
                </div>

                {canisters.map(n => {
                  const aberto = abertos.has(chaveCan(botijaoSel.id, n));
                  const doCanister = lotesDoSel.filter(l => l.canister === n && (mostrarEsgotadas || l.disponivel > 0 || destaque?.loteId === l.id));
                  const comSaldo = doCanister.filter(l => l.disponivel > 0);
                  const totalCan = comSaldo.reduce((s, l) => s + l.disponivel, 0);
                  const nomes = [...new Map(comSaldo.map(l => [normTxt(l.garanhao), l.garanhao || 'Sem nome'])).values()]
                    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
                  const cores = [...new Map(comSaldo.map(l => [chaveCor(l.cor), l.cor])).values()].slice(0, 6);
                  const destacado = destaque?.botijaoId === botijaoSel.id && destaque?.canister === n;
                  return (
                    <div key={n} id={`btj-canister-${n}`} style={{
                      ...card, padding: 0, overflow: 'hidden',
                      border: `1px solid ${destacado ? tonsSel.cor : 'var(--line)'}`,
                      borderLeft: `4px solid ${aberto || destacado ? tonsSel.cor : tonsSel.borda}`,
                      boxShadow: destacado ? `0 0 0 3px ${tonsSel.fundo}` : 'none',
                      transition: 'box-shadow 0.3s, border-color 0.3s',
                    }}>
                      <button type="button" onClick={() => alternarCanister(n)} aria-expanded={aberto} style={{
                        width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 12px 12px 12px',
                        background: aberto ? tonsSel.fundo : 'none', border: 'none', cursor: 'pointer',
                        textAlign: 'left', fontFamily: 'var(--sans)',
                      }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>Canister {n}</span>
                            <span style={{ fontSize: 12, fontWeight: 700, color: totalCan ? tonsSel.texto : 'var(--ink-3)', flexShrink: 0 }}>
                              {totalCan ? plural(totalCan, 'palheta', 'palhetas') : 'vazio'}
                            </span>
                          </div>
                          {!aberto && nomes.length > 0 && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, minWidth: 0 }}>
                              <span style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
                                {cores.map(c => <PontoCor key={chaveCor(c) || 'sem'} cor={c} size={10} />)}
                              </span>
                              <span style={{ fontSize: 12, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {nomes.join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                        <Icon name="chevron-down" size={16} color="var(--ink-3)"
                          style={{ flexShrink: 0, transform: aberto ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                      </button>
                      {aberto && (
                        <div style={{ padding: '0 12px 10px' }}>
                          {ANDARES.map(a => {
                            const doAndar = doCanister.filter(l => l.andar === a.id)
                              .sort((x, y) => x.garanhao.localeCompare(y.garanhao, 'pt-BR'));
                            return (
                              <div key={a.id} style={{ borderTop: '1px dashed var(--line)', paddingTop: 8, marginTop: 8 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                  <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>
                                    {a.label}
                                  </div>
                                  <button onClick={() => setModalLote({ base: { botijaoId: botijaoSel.id, canister: n, andar: a.id } })} style={btnPequeno}>
                                    <Icon name="plus" size={12} /> Palheta
                                  </button>
                                </div>
                                {doAndar.length === 0 ? (
                                  <div style={{ fontSize: 12, color: 'var(--ink-3)', fontStyle: 'italic', padding: '4px 0 2px' }}>vazio</div>
                                ) : doAndar.map(l => (
                                  <LinhaLote key={l.id} lote={l} destacado={destaque?.loteId === l.id} corDestaque={tonsSel.fundo}
                                    onClick={() => setModalLote({ loteId: l.id })} />
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}

            {lotesSemBotijao.length > 0 && (
              <div style={{ ...card, border: '1px solid #fcd34d', background: '#fffbeb' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#92400e', marginBottom: 4 }}>Palhetas sem botijão</div>
                <div style={{ fontSize: 11, color: '#92400e', marginBottom: 6 }}>Toque para escolher um botijão para elas.</div>
                {lotesSemBotijao.map(l => (
                  <LinhaLote key={l.id} lote={l} onClick={() => setModalLote({ loteId: l.id })} />
                ))}
              </div>
            )}
          </>
        )}

        {nEsgotadas > 0 && (
          <button onClick={() => setMostrarEsgotadas(v => !v)} style={{
            display: 'block', margin: '8px auto 0', background: 'none', border: 'none',
            color: 'var(--ink-3)', fontSize: 12, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>
            {mostrarEsgotadas ? 'Esconder palhetas esgotadas' : `Mostrar palhetas esgotadas (${nEsgotadas})`}
          </button>
        )}

        {/* Usado de vez em quando: fica discreto, no fim da tela. */}
        {historico.length > 0 && (
          <button onClick={() => abrirHistorico()} style={{
            display: 'flex', alignItems: 'center', gap: 6, margin: '22px auto 0', background: 'none', border: 'none',
            color: 'var(--ink-3)', fontSize: 12, cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>
            <Icon name="clock" size={13} color="var(--ink-3)" /> Histórico de movimentações
          </button>
        )}
      </div>

      {modalLote && (
        <ModalLote
          lote={loteEmEdicao}
          base={modalLote.base || null}
          botijoes={botijoes}
          sugestoesGaranhao={sugestoesGaranhao}
          sugestoesProprietario={sugestoesProprietario}
          historico={loteEmEdicao ? historico.filter(it => it.loteId === loteEmEdicao.id) : []}
          ctx={ctxHistorico}
          onRegistrarSaida={loteEmEdicao && addMovimento ? () => { setModalLote(null); setModalSaida({ loteId: loteEmEdicao.id }); } : null}
          onVerHistorico={loteEmEdicao ? () => abrirHistorico(loteEmEdicao.id) : null}
          onSalvar={(form) => {
            const origem = loteEmEdicao || modalLote.base || {};
            const salvo = salvarLote(loteEmEdicao, form);
            setModalLote(null);
            // Vai até onde as palhetas ficaram; rola só se mudou de lugar.
            if (salvo) {
              const mudou = salvo.botijaoId !== origem.botijaoId || salvo.canister !== origem.canister;
              mostrarLote(salvo.id, salvo.botijaoId, salvo.canister, mudou);
            }
          }}
          onExcluir={loteEmEdicao ? () => { excluirLote(loteEmEdicao); setModalLote(null); } : null}
          onClose={() => setModalLote(null)}
        />
      )}
      {modalSaida && loteSaida && (
        <ModalSaida
          lote={loteSaida}
          botijao={botijaoPorId[loteSaida.botijaoId] || null}
          sugestoes={sugestoesMotivo}
          onSalvar={(form) => {
            registrarSaida(loteSaida, form);
            setModalSaida(null);
            mostrarLote(loteSaida.id, loteSaida.botijaoId, loteSaida.canister, false);
          }}
          onClose={() => setModalSaida(null)}
        />
      )}
      {modalBotijao && (
        <ModalBotijao
          botijao={botijaoEmEdicao}
          vets={vetsDonos}
          minCanisters={botijaoEmEdicao
            ? lotesAtivos.filter(l => l.botijaoId === botijaoEmEdicao.id && l.disponivel > 0).reduce((m, l) => Math.max(m, l.canister), 1)
            : 1}
          temPalhetas={botijaoEmEdicao ? (totalPorBotijao[botijaoEmEdicao.id] || 0) > 0 : false}
          onSalvar={(form) => { salvarBotijao(botijaoEmEdicao?.id || null, form); setModalBotijao(null); }}
          onRemover={botijaoEmEdicao ? () => { removerBotijao(botijaoEmEdicao.id); setModalBotijao(null); } : null}
          onClose={() => setModalBotijao(null)}
        />
      )}
    </div>
  );
}

// ── Histórico: textos e linhas ───────────────────────────────
const META_HISTORICO = {
  cadastro: { icone: 'plus', cor: '#15803d', fundo: '#dcfce7' },
  entrada: { icone: 'plus', cor: '#15803d', fundo: '#dcfce7' },
  ia: { icone: 'syringe', cor: '#7c2d8c', fundo: '#f5e8ff' },
  saida: { icone: 'truck', cor: '#b45309', fundo: '#fef3c7' },
  ajuste: { icone: 'edit', cor: '#475569', fundo: '#e2e8f0' },
  transferencia: { icone: 'botijao', cor: '#0369a1', fundo: '#e0f2fe' },
  exclusao: { icone: 'trash', cor: '#b91c1c', fundo: '#fee2e2' },
};

const textoLocal = (loc, ctx) => (loc && loc.botijaoId !== undefined
  ? `${ctx.nomeBotijao(loc.botijaoId, loc.botijaoNome)} · C${loc.canister} ${loc.andar === 'baixo' ? 'baixo' : 'cima'}`
  : '');

// Título e detalhe de uma linha do histórico.
// IA: "IA · égua Prima Cru" / "Haras Santa Fé · Kalvin Souza · do botijão Kalvin · C3 baixo".
export function descreverHistorico(it, ctx) {
  const onde = textoLocal(it.local, ctx);
  switch (it.tipo) {
    case 'cadastro':
      return { titulo: 'Entrada', detalhe: [onde && `Cadastro no botijão ${onde}`, it.motivo].filter(Boolean).join(' · ') };
    case 'entrada':
      return { titulo: 'Entrada de mais palhetas', detalhe: [onde && `Botijão ${onde}`, it.motivo].filter(Boolean).join(' · ') };
    case 'ia': {
      const vet = ctx.nomeVet(it.vetId) || it.autor;
      return {
        titulo: `IA · égua ${ctx.nomeEgua(it.eguaId)}`,
        detalhe: [ctx.nomeLocal(it.localId, it.eguaId), vet, onde && `do botijão ${onde}`].filter(Boolean).join(' · '),
      };
    }
    case 'saida':
      return { titulo: `Saída: ${it.motivo || 'sem motivo'}`, detalhe: onde ? `Do botijão ${onde}` : '' };
    case 'ajuste':
      return { titulo: it.motivo || 'Quantidade corrigida', detalhe: onde ? `Botijão ${onde}` : '' };
    case 'transferencia':
      return { titulo: 'Mudou de lugar', detalhe: `${textoLocal(it.de, ctx) || '?'} → ${textoLocal(it.para, ctx) || '?'}` };
    case 'exclusao':
      return {
        titulo: 'Excluída do botijão',
        detalhe: it.qtd > 0 ? `${plural(it.qtd, 'palheta saiu', 'palhetas saíram')} do estoque` : 'Sem palhetas no estoque',
      };
    default:
      return { titulo: 'Movimentação', detalhe: '' };
  }
}

function ItemHistorico({ it, ctx, mostrarLote = false, onCancelarSaida = null }) {
  const meta = META_HISTORICO[it.tipo] || META_HISTORICO.ajuste;
  const { titulo, detalhe } = descreverHistorico(it, ctx);
  const efeito = it.tipo === 'transferencia' ? 0 : (it.tipo === 'ajuste' ? it.qtd : efeitoHistorico({ ...it, cancelado: false }));
  const qtdTxt = efeito > 0 ? `+${efeito}` : efeito < 0 ? `−${-efeito}` : '';
  const garanhao = it.lote?.garanhao || it.snapshot?.garanhao || 'Sem nome';
  const cor = it.lote ? it.lote.cor : (it.snapshot?.cor || '');
  const proprietario = it.lote?.proprietario || it.snapshot?.proprietario || '';
  const quem = it.tipo === 'ia' ? (it.autor && it.autor !== ctx.nomeVet(it.vetId) ? it.autor : '') : it.autor;
  const cancelar = () => {
    const msg = `Cancelar esta saída de ${plural(it.qtd, 'palheta', 'palhetas')}?\n\nElas voltam para o estoque. A saída continua no histórico, marcada como cancelada.`;
    if (window.confirm(msg)) onCancelarSaida(it.movimentoId);
  };
  return (
    <div style={{ display: 'flex', gap: 10, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
      <div style={{
        width: 30, height: 30, borderRadius: 9, background: meta.fundo, flexShrink: 0,
        display: 'grid', placeItems: 'center', opacity: it.cancelado ? 0.5 : 1,
      }}>
        <Icon name={meta.icone} size={15} color={meta.cor} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <div style={{
            fontSize: 13, fontWeight: 700, color: it.cancelado ? 'var(--ink-3)' : 'var(--ink)',
            textDecoration: it.cancelado ? 'line-through' : 'none', minWidth: 0,
          }}>{titulo}</div>
          {qtdTxt && (
            <div style={{
              fontSize: 13, fontWeight: 700, flexShrink: 0,
              color: it.cancelado ? 'var(--ink-3)' : (efeito > 0 ? '#15803d' : '#b45309'),
              textDecoration: it.cancelado ? 'line-through' : 'none',
            }}>{qtdTxt}</div>
          )}
        </div>
        {mostrarLote && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2, minWidth: 0 }}>
            <PontoCor cor={cor} size={9} />
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {garanhao}{proprietario ? ` · ${proprietario}` : ''}
            </span>
          </div>
        )}
        {detalhe && <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 2, lineHeight: 1.35 }}>{detalhe}</div>}
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 3 }}>
          {fmtData(it.data) || 'sem data'}{quem ? ` · por ${quem}` : ''}
          {it.cancelado && ` · ${it.apagada ? 'IA apagada' : 'cancelada'}${it.canceladoPor ? ` por ${it.canceladoPor}` : ''}${it.canceladoEm ? ` em ${fmtData(it.canceladoEm)}` : ''}`}
        </div>
        {it.tipo === 'saida' && !it.cancelado && onCancelarSaida && (
          <button type="button" onClick={cancelar} style={{
            marginTop: 4, padding: 0, background: 'none', border: 'none', cursor: 'pointer',
            color: 'var(--ink-3)', fontSize: 11, textDecoration: 'underline', fontFamily: 'var(--sans)',
          }}>Cancelar saída</button>
        )}
      </div>
    </div>
  );
}

// ── Tela: histórico de movimentações ─────────────────────────
const FILTROS_HISTORICO = [
  { id: 'tudo', label: 'Tudo' },
  { id: 'entradas', label: 'Entradas' },
  { id: 'saidas', label: 'Saídas' },
];
const mesExtenso = (iso) => {
  const [y, m] = String(iso || '').split('-').map(Number);
  if (!y || !m) return 'Sem data';
  const t = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function TelaHistorico({ itens = [], ctx, botijoes = [], loteId = null, onLimparLote, onCancelarSaida, onVoltar }) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('tudo');
  const [botijaoId, setBotijaoId] = useState('');
  const [limite, setLimite] = useState(60);
  useEffect(() => { setLimite(60); }, [busca, filtro, botijaoId, loteId]);

  const loteFiltro = loteId ? (itens.find(it => it.loteId === loteId)?.lote || null) : null;
  const termo = normTxt(busca);
  const filtrados = useMemo(() => itens.filter(it => {
    if (loteId && it.loteId !== loteId) return false;
    const efeito = efeitoHistorico({ ...it, cancelado: false });
    if (filtro === 'entradas' && !(efeito > 0)) return false;
    if (filtro === 'saidas' && !(efeito < 0)) return false;
    if (botijaoId) {
      const ids = [it.local?.botijaoId, it.de?.botijaoId, it.para?.botijaoId, it.lote?.botijaoId];
      if (!ids.includes(botijaoId)) return false;
    }
    if (!termo) return true;
    const { titulo, detalhe } = descreverHistorico(it, ctx);
    const texto = [
      titulo, detalhe, it.autor, it.lote?.garanhao, it.lote?.proprietario, it.lote?.cor,
      it.snapshot?.garanhao, it.snapshot?.proprietario,
    ].filter(Boolean).join(' ');
    return normTxt(texto).includes(termo);
  }), [itens, loteId, filtro, botijaoId, termo, ctx]);
  const visiveis = filtrados.slice(0, limite);

  const btnVoltar = {
    background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer',
    padding: '4px 6px 4px 0', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--sans)',
  };
  let mesAnterior = null;
  return (
    <div style={{ paddingBottom: 100 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 20px 4px' }}>
        <button onClick={onVoltar} style={btnVoltar}><Icon name="arrow-left" size={14} /> Botijão</button>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)' }}>Histórico</div>
      </div>
      <div style={{ padding: '0 20px' }}>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 12 }}>
          Entradas e saídas de palhetas, das mais recentes para as mais antigas.
        </div>
        {loteFiltro && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', marginBottom: 10,
            borderRadius: 10, background: 'var(--soft)', border: '1px solid var(--line)',
          }}>
            <PontoCor cor={loteFiltro.cor} size={10} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>
              Só {loteFiltro.garanhao || 'este lote'}{loteFiltro.cor ? ` · ${loteFiltro.cor}` : ''}
              {' '}({textoLocal({ botijaoId: loteFiltro.botijaoId, canister: loteFiltro.canister, andar: loteFiltro.andar }, ctx)})
            </span>
            <button type="button" onClick={onLimparLote} aria-label="Ver todos os lotes" style={{
              background: 'none', border: 'none', padding: 2, cursor: 'pointer', display: 'grid', placeItems: 'center',
            }}><Icon name="x" size={14} color="var(--ink-3)" /></button>
          </div>
        )}
        <CaixaBusca value={busca} onChange={setBusca} placeholder="Buscar garanhão, égua, motivo, veterinário…" />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0 4px' }}>
          {FILTROS_HISTORICO.map(f => (
            <button key={f.id} type="button" onClick={() => setFiltro(f.id)} style={chip(filtro === f.id)}>{f.label}</button>
          ))}
        </div>
        {!loteId && botijoes.length > 1 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
            <button type="button" onClick={() => setBotijaoId('')} style={chip(!botijaoId)}>Todos os botijões</button>
            {botijoes.map(b => (
              <button key={b.id} type="button" onClick={() => setBotijaoId(botijaoId === b.id ? '' : b.id)}
                style={chipTons(botijaoId === b.id, b.tons || tonsBotijao(COR_SEM_VET))}>
                <Bolinha cor={(b.tons || tonsBotijao(COR_SEM_VET)).cor} /> {b.nome}
              </button>
            ))}
          </div>
        )}
        <div style={{ fontSize: 11, color: 'var(--ink-3)', margin: '8px 0 2px' }}>
          {filtrados.length === 0 ? 'Nenhuma movimentação encontrada.' : plural(filtrados.length, 'movimentação', 'movimentações')}
        </div>
        {visiveis.map(it => {
          const mes = String(it.data || '').slice(0, 7);
          const cabecalhoMes = mes !== mesAnterior;
          mesAnterior = mes;
          return (
            <React.Fragment key={it.id}>
              {cabecalhoMes && (
                <div style={{
                  fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase',
                  color: 'var(--ink-3)', padding: '14px 0 4px',
                }}>{mesExtenso(mes)}</div>
              )}
              <ItemHistorico it={it} ctx={ctx} mostrarLote={!loteId} onCancelarSaida={onCancelarSaida} />
            </React.Fragment>
          );
        })}
        {filtrados.length > visiveis.length && (
          <button type="button" onClick={() => setLimite(n => n + 60)} style={{ ...sx.btnSec, width: '100%', marginTop: 12 }}>
            Mostrar mais ({filtrados.length - visiveis.length})
          </button>
        )}
      </div>
    </div>
  );
}

// ── Modal: registrar saída (sem ser IA) ──────────────────────
// Sugestões que completam com um toque; as terminadas em espaço pedem o resto
// ("Enviado para o veterinário " + Fernando).
const MOTIVOS_SAIDA = [
  'Enviado para o botijão da fazenda',
  'Enviado para o veterinário ',
  'Devolvido ao proprietário',
  'Descarte',
];

function ModalSaida({ lote, botijao, sugestoes = [], onSalvar, onClose }) {
  const [qtd, setQtd] = useState(1);
  const [motivo, setMotivo] = useState('');
  const [data, setData] = useState(hojeIso());
  const [erro, setErro] = useState('');
  const refMotivo = useRef(null);

  const escolherMotivo = (m) => {
    setMotivo(m);
    setErro('');
    if (m.endsWith(' ') && refMotivo.current) refMotivo.current.focus();
  };
  const salvar = () => {
    const q = Math.floor(Number(qtd) || 0);
    if (q < 1) { setErro('Informe quantas palhetas saíram.'); return; }
    if (q > lote.disponivel) { setErro(`Só há ${plural(lote.disponivel, 'palheta', 'palhetas')} neste lote.`); return; }
    if (!motivo.trim()) { setErro('Escreva o motivo da saída.'); return; }
    if (!data) { setErro('Informe a data da saída.'); return; }
    onSalvar({ qtd: q, motivo: motivo.trim(), data });
  };

  return (
    <Janela onClose={onClose}>
      <div style={sx.titulo}>Registrar saída</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ink-3)', marginBottom: 14 }}>
        <PontoCor cor={lote.cor} size={10} />
        <span>
          <b style={{ color: 'var(--ink-2)' }}>{lote.garanhao || 'Sem nome'}</b>
          {' · '}{botijao ? `Botijão ${botijao.nome}` : 'Sem botijão'} › C{lote.canister} › {lote.andar === 'baixo' ? 'baixo' : 'cima'}
        </span>
      </div>
      <Campo label="Quantidade">
        <Contador valor={qtd} onChange={(v) => { setQtd(v); setErro(''); }} min={1} max={lote.disponivel} />
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6 }}>
          {plural(lote.disponivel, 'palheta disponível', 'palhetas disponíveis')} neste lote.
        </div>
      </Campo>
      <Campo label="Motivo *">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {MOTIVOS_SAIDA.map(m => (
            <button key={m} type="button" onClick={() => escolherMotivo(m)}
              style={chip(normTxt(motivo) === normTxt(m) || (m.endsWith(' ') && normTxt(motivo).startsWith(normTxt(m))))}>
              {m.trim()}{m.endsWith(' ') ? '…' : ''}
            </button>
          ))}
        </div>
        <input ref={refMotivo} value={motivo} onChange={e => { setMotivo(e.target.value); setErro(''); }}
          list="btj-sug-motivo" placeholder="Ex.: enviado para o veterinário Fernando"
          style={{ ...sx.input, marginTop: 8 }} />
        <datalist id="btj-sug-motivo">
          {sugestoes.map(m => <option key={m} value={m} />)}
        </datalist>
      </Campo>
      <Campo label="Data da saída">
        <input type="date" value={data} max={hojeIso()} onChange={e => { setData(e.target.value); setErro(''); }} style={sx.input} />
      </Campo>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 12 }}>
        Fica guardado no histórico de movimentações. Inseminação não precisa: a IA já tira as palhetas do botijão.
      </div>
      {erro && <div style={sx.erro}>{erro}</div>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" onClick={onClose} style={sx.btnSec}>Cancelar</button>
        <button type="button" onClick={salvar} style={sx.btnPrim}>Registrar saída</button>
      </div>
    </Janela>
  );
}

// ── Modal: cadastrar / editar palhetas ───────────────────────
function ModalLote({
  lote, base, botijoes, sugestoesGaranhao, sugestoesProprietario, historico = [], ctx,
  onRegistrarSaida, onVerHistorico, onSalvar, onExcluir, onClose,
}) {
  const ini = lote || base || {};
  const [garanhao, setGaranhao] = useState(lote?.garanhao || '');
  const [cor, setCor] = useState(lote?.cor || '');
  const [corOutra, setCorOutra] = useState(() => !!lote?.cor && corPalhetaHex(lote.cor) === undefined);
  const [proprietario, setProprietario] = useState(lote?.proprietario || '');
  // Editando, o campo mostra o saldo de quando abriu; só vira correção se mudar.
  const [qtdInicial] = useState(lote ? lote.disponivel : 1);
  const [quantidade, setQuantidade] = useState(qtdInicial);
  const [dataEntrada, setDataEntrada] = useState(hojeIso());
  const [botijaoId, setBotijaoId] = useState(ini.botijaoId || botijoes[0]?.id || '');
  const [canister, setCanister] = useState(ini.canister || 1);
  const [andar, setAndar] = useState(ini.andar === 'baixo' ? 'baixo' : 'cima');
  const [observacao, setObservacao] = useState(lote?.observacao || '');
  const [erro, setErro] = useState('');

  const botijao = botijoes.find(b => b.id === botijaoId) || null;
  const nCan = botijao?.canisters || CANISTERS_PADRAO;
  useEffect(() => { if (canister > nCan) setCanister(nCan); }, [nCan, canister]);

  const salvar = () => {
    if (!garanhao.trim()) { setErro('Informe o garanhão.'); return; }
    if (!botijao) { setErro('Escolha o botijão.'); return; }
    const q = Math.max(0, Math.floor(Number(quantidade) || 0));
    if (!lote && q <= 0) { setErro('Informe quantas palhetas.'); return; }
    if (!lote && !dataEntrada) { setErro('Informe a data de entrada.'); return; }
    onSalvar({
      botijaoId, canister: Number(canister) || 1, andar,
      garanhao: garanhao.trim(), cor: cor.trim(), proprietario: proprietario.trim(),
      observacao: observacao.trim(), quantidadeDisponivel: q, quantidadeMudou: q !== qtdInicial,
      ...(lote ? {} : { dataEntrada }),
    });
  };
  const excluir = () => {
    const msg = 'Excluir estas palhetas do botijão?\n\n'
      + 'Use para cadastro feito por engano. Se as palhetas foram para outro lugar (fazenda, outro veterinário…), use “Registrar saída”.\n\n'
      + 'O cadastro continua no histórico de movimentações.';
    if (window.confirm(msg)) onExcluir();
  };

  return (
    <Janela onClose={onClose}>
      <div style={sx.titulo}>{lote ? 'Palhetas' : 'Cadastrar palhetas'}</div>
      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 14 }}>
        {botijao ? `Botijão ${botijao.nome}` : 'Escolha o botijão'} › Canister {canister} › {nomeAndar(andar)}
      </div>

      {lote && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', marginBottom: 14,
          borderRadius: 12, background: 'var(--card)', border: '1px solid var(--line)',
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ink)', lineHeight: 1.1 }}>{lote.disponivel}</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>
              {lote.disponivel === 1 ? 'palheta disponível' : 'palhetas disponíveis'}
            </div>
          </div>
          {onRegistrarSaida && (
            <button type="button" onClick={onRegistrarSaida} disabled={lote.disponivel <= 0} style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '9px 12px', borderRadius: 10,
              border: `1.5px solid ${lote.disponivel > 0 ? '#f59e0b' : 'var(--line)'}`,
              background: lote.disponivel > 0 ? '#fffbeb' : 'var(--soft)',
              color: lote.disponivel > 0 ? '#92400e' : 'var(--ink-3)',
              fontSize: 13, fontWeight: 700, cursor: lote.disponivel > 0 ? 'pointer' : 'default', fontFamily: 'var(--sans)',
            }}>
              <Icon name="truck" size={15} color={lote.disponivel > 0 ? '#b45309' : 'var(--ink-3)'} /> Registrar saída
            </button>
          )}
        </div>
      )}

      <Campo label="Garanhão *">
        <input value={garanhao} onChange={e => { setGaranhao(e.target.value); setErro(''); }}
          list="btj-sug-garanhao" placeholder="Nome do garanhão" style={sx.input} autoFocus={!lote} />
        <datalist id="btj-sug-garanhao">
          {sugestoesGaranhao.map(s => <option key={s} value={s} />)}
        </datalist>
      </Campo>
      <Campo label="Cor da palheta">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {CORES_PALHETA.map(c => {
            const ativo = !corOutra && !!cor && chaveCor(cor) === chaveCor(c.nome);
            return (
              <button key={c.nome} type="button" onClick={() => { setCorOutra(false); setCor(ativo ? '' : c.nome); }}
                style={{ ...chip(ativo), display: 'flex', alignItems: 'center', gap: 6, padding: '6px 9px' }}>
                <PontoCor cor={c.nome} size={12} /> {c.nome}
              </button>
            );
          })}
          <button type="button" onClick={() => { setCorOutra(true); if (corPalhetaHex(cor) !== undefined) setCor(''); }}
            style={{ ...chip(corOutra), padding: '6px 9px' }}>Outra…</button>
        </div>
        {corOutra && (
          <input value={cor} onChange={e => setCor(e.target.value)} placeholder="Ex.: dourada, azul com listra"
            style={{ ...sx.input, marginTop: 8 }} />
        )}
      </Campo>

      <Campo label="Proprietário">
        <input value={proprietario} onChange={e => setProprietario(e.target.value)}
          list="btj-sug-proprietario" placeholder="Dono do sêmen" style={sx.input} />
        <datalist id="btj-sug-proprietario">
          {sugestoesProprietario.map(s => <option key={s} value={s} />)}
        </datalist>
      </Campo>

      <Campo label={lote ? 'Corrigir quantidade' : 'Quantidade *'}>
        <Contador valor={quantidade} onChange={(v) => { setQuantidade(v); setErro(''); }} min={0} max={9999} />
        {lote && (
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6 }}>
            Só para acertar a contagem (fica no histórico como correção). Palheta que saiu do botijão: use “Registrar saída”.
          </div>
        )}
      </Campo>
      {!lote && (
        <Campo label="Data de entrada">
          <input type="date" value={dataEntrada} max={hojeIso()} onChange={e => { setDataEntrada(e.target.value); setErro(''); }} style={sx.input} />
        </Campo>
      )}

      <Campo label="Local">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {botijoes.map(b => (
            <button key={b.id} type="button" onClick={() => setBotijaoId(b.id)} style={chipTons(botijaoId === b.id, b.tons || tonsBotijao(COR_SEM_VET))}>
              <Bolinha cor={(b.tons || tonsBotijao(COR_SEM_VET)).cor} /> {b.nome}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {Array.from({ length: nCan }, (_, i) => i + 1).map(n => (
            <button key={n} type="button" onClick={() => setCanister(n)} style={{ ...chip(canister === n), minWidth: 44 }}>C{n}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {ANDARES.map(a => (
            <button key={a.id} type="button" onClick={() => setAndar(a.id)} style={{ ...chip(andar === a.id), flex: 1 }}>{a.label}</button>
          ))}
        </div>
      </Campo>

      <Campo label="Observação">
        <input value={observacao} onChange={e => setObservacao(e.target.value)}
          placeholder="Opcional (partida, central, dose…)" style={sx.input} />
      </Campo>

      {lote && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <div style={sx.label}>Histórico</div>
            {onVerHistorico && historico.length > 0 && (
              <button type="button" onClick={onVerHistorico} style={{
                background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ink-3)',
                fontSize: 11, textDecoration: 'underline', fontFamily: 'var(--sans)',
              }}>Ver completo</button>
            )}
          </div>
          {historico.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Nenhuma movimentação ainda.</div>
          ) : historico.slice(0, 4).map(it => <ItemHistorico key={it.id} it={it} ctx={ctx} />)}
          {historico.length > 4 && onVerHistorico && (
            <button type="button" onClick={onVerHistorico} style={{ ...sx.btnSec, width: '100%', padding: '8px 12px', fontSize: 12, marginTop: 6 }}>
              Ver as {historico.length} movimentações
            </button>
          )}
        </div>
      )}

      {erro && <div style={sx.erro}>{erro}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {onExcluir && <button type="button" onClick={excluir} style={sx.btnPerigo}>Excluir</button>}
        <div style={{ flex: 1 }} />
        <button type="button" onClick={onClose} style={sx.btnSec}>Cancelar</button>
        <button type="button" onClick={salvar} style={sx.btnPrim}>Salvar</button>
      </div>
    </Janela>
  );
}

// ── Modal: novo / editar botijão ─────────────────────────────
function ModalBotijao({ botijao, vets = [], minCanisters = 1, temPalhetas = false, onSalvar, onRemover, onClose }) {
  const [nome, setNome] = useState(botijao?.nome || '');
  const [canisters, setCanisters] = useState(botijao?.canisters || CANISTERS_PADRAO);
  // Botijão novo: o vet acompanha o nome digitado até alguém escolher.
  const [vetEscolhido, setVetEscolhido] = useState(botijao ? (botijao.vet?.id || '') : null);
  const [erro, setErro] = useState('');
  const vetPeloNome = vetDoBotijao({ nome, vetId: null }, vets);
  const vetId = vetEscolhido !== null ? vetEscolhido : (vetPeloNome?.id || '');

  const salvar = () => {
    const n = Math.floor(Number(canisters) || 0);
    if (!nome.trim()) { setErro('Dê um nome ao botijão.'); return; }
    if (n < 1) { setErro('O botijão precisa de pelo menos 1 canister.'); return; }
    if (n < minCanisters) { setErro(`O canister ${minCanisters} ainda tem palhetas. Tire-as antes de diminuir.`); return; }
    // Sem a lista de vets não há escolha: o vínculo fica como está.
    onSalvar({ nome: nome.trim(), canisters: n, ...(vets.length ? { vetId } : {}) });
  };
  const remover = () => {
    if (temPalhetas) {
      window.alert('Este botijão ainda tem palhetas. Mova ou exclua as palhetas antes de removê-lo.');
      return;
    }
    if (window.confirm(`Remover o botijão ${botijao?.nome || ''}?`)) onRemover();
  };

  return (
    <Janela onClose={onClose}>
      <div style={{ ...sx.titulo, marginBottom: 14 }}>{botijao ? 'Editar botijão' : 'Novo botijão'}</div>
      <Campo label="Nome *">
        <input value={nome} onChange={e => { setNome(e.target.value); setErro(''); }}
          placeholder="Ex.: Botijão da central" style={sx.input} autoFocus={!botijao} />
      </Campo>
      {vets.length > 0 && (
        <Campo label="Veterinário(a)">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {vets.map(v => {
              const t = tonsBotijao(v.cor);
              return (
                <button key={v.id} type="button" onClick={() => setVetEscolhido(v.id)} style={chipTons(vetId === v.id, t)}>
                  <Bolinha cor={t.cor} /> {String(v.nome || '').split(' ')[0] || 'Vet'}
                </button>
              );
            })}
            <button type="button" onClick={() => setVetEscolhido('')} style={chip(vetId === '')}>Nenhum</button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6 }}>
            O botijão usa a cor do veterinário e já abre selecionado para ele.
          </div>
        </Campo>
      )}
      <Campo label="Canisters">
        <Contador valor={canisters} onChange={(v) => { setCanisters(v); setErro(''); }} min={1} max={MAX_CANISTERS} />
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6 }}>Cada canister tem andar de cima e andar de baixo.</div>
      </Campo>
      {erro && <div style={sx.erro}>{erro}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {onRemover && <button type="button" onClick={remover} style={sx.btnPerigo}>Remover</button>}
        <div style={{ flex: 1 }} />
        <button type="button" onClick={onClose} style={sx.btnSec}>Cancelar</button>
        <button type="button" onClick={salvar} style={sx.btnPrim}>Salvar</button>
      </div>
    </Janela>
  );
}

// ── Formulário de IA: garanhão do estoque ou digitado ─────────
// Escolhendo do botijão, a IA grava em dados.palhetasEstoque quais lotes e
// quantas palhetas saíram. Digitando o nome (sêmen de fora do estoque), não
// baixa nada. O proprietário do sêmen não entra na escolha: serve só para
// organizar o botijão.
export function CampoGaranhaoIA({ registroId = null, garanhao = '', palhetasEstoque, onChange, inputStyle = sx.input }) {
  const estoque = useContext(EstoqueSemenContext);
  const [seletorAberto, setSeletorAberto] = useState(false);

  const botijoes = useMemo(() => estoque?.botijoes || [], [estoque]);
  const botijaoPorId = useMemo(() => Object.fromEntries(botijoes.map(b => [b.id, b])), [botijoes]);
  const ordem = useMemo(() => Object.fromEntries(botijoes.map((b, i) => [b.id, i])), [botijoes]);
  const lotes = useMemo(
    () => (estoque ? lotesComSaldo(estoque.lotesRows, estoque.registros, registroId, estoque.movimentosRows) : []),
    [estoque, registroId],
  );
  const lotesAtivos = useMemo(() => lotes.filter(l => !l.removido && l.botijaoId in botijaoPorId), [lotes, botijaoPorId]);
  const lotePorId = useMemo(() => Object.fromEntries(lotesAtivos.map(l => [l.id, l])), [lotesAtivos]);
  const garanhoes = useMemo(() => agruparPorGaranhao(lotesAtivos.filter(l => l.disponivel > 0)), [lotesAtivos]);

  const selecao = Array.isArray(palhetasEstoque) ? palhetasEstoque : null;
  const qtdSel = (loteId) => (selecao || []).filter(u => u.loteId === loteId)
    .reduce((s, u) => s + Math.max(0, Math.floor(Number(u.qtd) || 0)), 0);

  const emitir = (novaSelecao, nomeGaranhao) => {
    const patch = { palhetasEstoque: novaSelecao };
    if (nomeGaranhao !== undefined) patch.garanhao = nomeGaranhao;
    if (novaSelecao) {
      const total = novaSelecao.reduce((s, u) => s + Math.max(0, Math.floor(Number(u.qtd) || 0)), 0);
      patch.qtdPalhetas = total > 0 ? String(total) : '';
    }
    onChange(patch);
  };
  const escolherGaranhao = (g) => {
    const pref = lotePreferido(g.lotes, botijoes, estoque?.currentUser);
    emitir(pref ? [snapshotLote(pref, botijaoPorId[pref.botijaoId], 1)] : [], g.nome);
    setSeletorAberto(false);
  };
  const setQtdLote = (lote, qtd) => {
    const resto = (selecao || []).filter(u => u.loteId !== lote.id);
    emitir(qtd > 0 ? [...resto, snapshotLote(lote, botijaoPorId[lote.botijaoId], qtd)] : resto);
  };
  const largarEstoque = () => onChange({ palhetasEstoque: null });

  if (!estoque) {
    return (
      <input value={garanhao || ''} onChange={e => onChange({ garanhao: e.target.value })}
        style={inputStyle} placeholder="Nome do garanhão" />
    );
  }

  const seletor = seletorAberto && (
    <SeletorGaranhaoBotijao garanhoes={garanhoes} botijaoPorId={botijaoPorId}
      onEscolher={escolherGaranhao} onClose={() => setSeletorAberto(false)} />
  );

  if (!selecao) {
    const sugerido = garanhao ? garanhoes.find(g => g.chave === normTxt(garanhao)) : null;
    return (
      <>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={garanhao || ''} onChange={e => onChange({ garanhao: e.target.value })}
            style={{ ...inputStyle, flex: 1, minWidth: 0 }} placeholder="Nome do garanhão" />
          {garanhoes.length > 0 && (
            <button type="button" onClick={() => setSeletorAberto(true)} style={{
              flexShrink: 0, display: 'flex', alignItems: 'center', gap: 5, padding: '0 12px',
              borderRadius: 10, border: `1.5px solid ${COR_BOTIJAO}`, background: BG_BOTIJAO,
              color: COR_BOTIJAO, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>
              <Icon name="botijao" size={15} color={COR_BOTIJAO} /> Do botijão
            </button>
          )}
        </div>
        {sugerido && (
          <button type="button" onClick={() => escolherGaranhao(sugerido)} style={{
            marginTop: 6, width: '100%', textAlign: 'left', padding: '7px 10px', borderRadius: 8,
            border: 'none', background: BG_BOTIJAO, color: COR_BOTIJAO, fontSize: 12, fontWeight: 600,
            cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>
            Há {plural(sugerido.total, 'palheta', 'palhetas')} de {sugerido.nome} no botijão — toque para tirar de lá
          </button>
        )}
        {seletor}
      </>
    );
  }

  const cmp = comparaLocal(ordem);
  const chave = normTxt(garanhao);
  const linhas = lotesAtivos
    .filter(l => normTxt(l.garanhao) === chave && (l.disponivel > 0 || qtdSel(l.id) > 0))
    .sort(cmp);
  // Lotes já gravados nesta IA que saíram do botijão (excluídos depois).
  const orfas = selecao.filter(u => !lotePorId[u.loteId] && Math.floor(Number(u.qtd) || 0) > 0);
  const total = selecao.reduce((s, u) => s + Math.max(0, Math.floor(Number(u.qtd) || 0)), 0);

  return (
    <div style={{ border: `1.5px solid ${COR_BOTIJAO}`, borderRadius: 12, padding: '10px 12px', background: 'var(--card)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="botijao" size={18} color={COR_BOTIJAO} />
        <div style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>{garanhao || '—'}</div>
        <button type="button" onClick={() => setSeletorAberto(true)} style={{
          padding: '5px 9px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--card)',
          color: 'var(--ink-2)', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
        }}>Trocar</button>
        <button type="button" onClick={largarEstoque} aria-label="Não tirar do botijão" title="Não tirar do botijão" style={{
          padding: 5, borderRadius: 8, border: '1px solid var(--line)', background: 'var(--card)',
          color: 'var(--ink-3)', cursor: 'pointer', display: 'grid', placeItems: 'center',
        }}><Icon name="x" size={13} /></button>
      </div>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', margin: '8px 0 4px' }}>
        Palhetas que saem do botijão ao salvar{total > 0 ? ` · ${total} no total` : ''}:
      </div>
      {linhas.map(l => {
        const q = qtdSel(l.id);
        const b = botijaoPorId[l.botijaoId];
        return (
          <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid var(--line)' }}>
            <PontoCor cor={l.cor} size={13} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink)' }}>
                <span style={{ color: b?.tons?.texto || 'var(--ink)', fontWeight: 700 }}>{b?.nome || 'Botijão'}</span>
                {' '}· C{l.canister} · {l.andar === 'baixo' ? 'baixo' : 'cima'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                {l.cor || 'sem cor'} · {plural(l.disponivel, 'disponível', 'disponíveis')}
              </div>
            </div>
            <Contador valor={q} min={0} max={l.disponivel} onChange={(v) => setQtdLote(l, v)} />
          </div>
        );
      })}
      {orfas.map(u => (
        <div key={u.loteId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid var(--line)' }}>
          <PontoCor cor={u.cor} size={13} />
          <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--ink-3)' }}>
            {u.botijaoNome || 'Botijão'} · C{u.canister} · {u.andar === 'baixo' ? 'baixo' : 'cima'} — lote excluído do botijão ({u.qtd})
          </div>
          <button type="button" onClick={() => emitir(selecao.filter(x => x.loteId !== u.loteId))} aria-label="Tirar da IA" style={{
            padding: 4, borderRadius: 6, border: '1px solid var(--line)', background: 'var(--card)',
            color: 'var(--ink-3)', cursor: 'pointer', display: 'grid', placeItems: 'center',
          }}><Icon name="x" size={12} /></button>
        </div>
      ))}
      {linhas.length === 0 && orfas.length === 0 && (
        <div style={{ fontSize: 12, color: '#b45309', paddingTop: 4 }}>
          Não há mais palhetas de {garanhao || 'este garanhão'} no botijão.
        </div>
      )}
      {linhas.length > 0 && total === 0 && (
        <div style={{ fontSize: 11, color: '#b45309', paddingTop: 4 }}>
          Nenhuma palheta marcada: a IA fica registrada sem baixar o estoque.
        </div>
      )}
      {seletor}
    </div>
  );
}

function SeletorGaranhaoBotijao({ garanhoes, botijaoPorId, onEscolher, onClose }) {
  const [busca, setBusca] = useState('');
  const t = normTxt(busca);
  const lista = t ? garanhoes.filter(g => g.chave.includes(t)) : garanhoes;
  return (
    <Janela onClose={onClose} z={150}>
      <div style={sx.titulo}>Sêmen do botijão</div>
      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 12 }}>
        As palhetas saem do estoque quando a inseminação for salva.
      </div>
      <CaixaBusca value={busca} onChange={setBusca} placeholder="Buscar garanhão" />
      <div style={{ marginTop: 10 }}>
        {lista.map(g => (
          <button key={g.chave} type="button" onClick={() => onEscolher(g)} style={{
            width: '100%', textAlign: 'left', background: 'var(--card)', border: '1px solid var(--line)',
            borderRadius: 12, padding: '10px 12px', marginBottom: 8, cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>{g.nome}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: COR_BOTIJAO, flexShrink: 0 }}>{plural(g.total, 'palheta', 'palhetas')}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', marginTop: 5 }}>
              {g.lotes.map(l => (
                <span key={l.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--ink-3)' }}>
                  <PontoCor cor={l.cor} size={9} />
                  <span style={{ color: botijaoPorId[l.botijaoId]?.tons?.texto || 'var(--ink-2)', fontWeight: 700 }}>
                    {botijaoPorId[l.botijaoId]?.nome || 'Botijão'}
                  </span>
                  {' '}· C{l.canister} {l.andar === 'baixo' ? 'baixo' : 'cima'} ({l.disponivel})
                </span>
              ))}
            </div>
          </button>
        ))}
        {lista.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--ink-3)', textAlign: 'center', padding: '16px 0' }}>
            {garanhoes.length === 0 ? 'Nenhuma palheta no botijão.' : 'Nenhum garanhão encontrado.'}
          </div>
        )}
      </div>
      <button type="button" onClick={onClose} style={{ ...sx.btnSec, width: '100%' }}>Fechar</button>
    </Janela>
  );
}
