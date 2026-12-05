// botijao-repro.jsx — Botijão de sêmen do Epona Repro Team (pedido da
// usuária, 05/12/2026).
//
// Estoque de palhetas organizado em botijão → canister → andar (cima/baixo).
// Botijões e lotes de palhetas ficam em reproducao_registros com tipos
// próprios e sem égua, como as visitas agendadas: não precisou de tabela
// nova no banco.
//
// O saldo de cada lote não é um número que se decrementa: é a quantidade
// cadastrada menos o que as inseminações registraram em
// dados.palhetasEstoque. Apagar ou editar a IA devolve as palhetas sozinho,
// e dois aparelhos registrando ao mesmo tempo não sobrescrevem um ao outro.
import React, { useState, useMemo, useEffect, useContext, createContext } from 'react';
import { Icon } from './icons';

export const TIPO_BOTIJAO = 'botijao';
export const TIPO_PALHETA_BOTIJAO = 'botijao_palheta';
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

// ── Modelo ───────────────────────────────────────────────────
export function botijaoDe(row) {
  const d = row?.dados || {};
  const n = Math.floor(Number(d.canisters));
  return {
    id: row?.id,
    nome: String(d.nome || '').trim() || 'Botijão',
    canisters: n >= 1 ? Math.min(n, MAX_CANISTERS) : CANISTERS_PADRAO,
    ordem: Number(d.ordem) || 0,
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
    quantidade: Math.max(0, Math.floor(Number(d.quantidade) || 0)),
    observacao: String(d.observacao || '').trim(),
    data: row?.data || null,
  };
}

export function botijoesAtivos(rows = []) {
  return (rows || []).map(botijaoDe).filter(b => b.id && !b.removido)
    .sort((a, b) => (a.ordem - b.ordem) || a.nome.localeCompare(b.nome, 'pt-BR'));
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

export function lotesComSaldo(lotesRows = [], registros = [], excluirRegistroId = null) {
  const usado = consumoPorLote(registros, excluirRegistroId);
  return (lotesRows || []).map(loteDe).filter(l => l.id).map(l => {
    const usadas = usado[l.id] || 0;
    return { ...l, usadas, disponivel: Math.max(0, l.quantidade - usadas) };
  });
}

export function usosDoLote(registros = [], loteId) {
  const out = [];
  for (const r of (registros || [])) {
    if (!r || r.tipo !== 'inseminacao_artificial' || !Array.isArray(r.dados?.palhetasEstoque)) continue;
    const q = r.dados.palhetasEstoque
      .filter(u => u?.loteId === loteId)
      .reduce((s, u) => s + Math.max(0, Math.floor(Number(u.qtd) || 0)), 0);
    if (q > 0) out.push({ registroId: r.id, data: r.data, eguaId: r.eguaId, qtd: q });
  }
  return out.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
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
// está registrando (botijão com o primeiro nome do vet), depois a ordem
// dos botijões, o canister e o andar.
export function lotePreferido(lotes = [], botijoes = [], currentUser = null) {
  const primeiro = normTxt(String(currentUser?.nome || '').split(/\s+/)[0]);
  const meu = primeiro ? botijoes.find(b => normTxt(b.nome).split(' ')[0] === primeiro) : null;
  const ordem = Object.fromEntries(botijoes.map((b, i) => [b.id, i]));
  const cmp = comparaLocal(ordem);
  const ehMeu = (l) => (meu && l.botijaoId === meu.id ? 0 : 1);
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
      <button type="button" onClick={() => onChange(limitar(v - 1))} disabled={v <= min} style={btn(v <= min)}>
        <Icon name="minus" size={14} />
      </button>
      <input type="number" inputMode="numeric" min={min} max={Number.isFinite(max) ? max : undefined}
        value={v} onChange={e => onChange(limitar(Math.floor(Number(e.target.value) || 0)))}
        style={{
          width: 56, textAlign: 'center', padding: '7px 4px', borderRadius: 8, boxSizing: 'border-box',
          border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)',
          fontSize: 15, fontWeight: 700, fontFamily: 'var(--sans)', outline: 'none',
        }} />
      <button type="button" onClick={() => onChange(limitar(v + 1))} disabled={v >= max} style={btn(v >= max)}>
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

function LinhaLote({ lote, destacado = false, onClick }) {
  const esgotada = lote.disponivel <= 0;
  return (
    <button type="button" onClick={onClick} style={{
      width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 6px',
      background: destacado ? BG_BOTIJAO : 'none', border: 'none', borderRadius: 8,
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
export function ReproBotijao({
  botijoesRepro = [], palhetasRepro = [], registrosRepro = [], eguasLookup = [], propRepro = [],
  currentUser = null, addBotijao, updateBotijao, addPalheta, updatePalheta, deletePalheta, onBack,
}) {
  // Primeira abertura: já vem com os botijões do Alexandre, do Kalvin e da Ana.
  useEffect(() => {
    if ((botijoesRepro || []).length === 0 && addBotijao) {
      BOTIJOES_PADRAO.forEach(b => addBotijao({
        id: b.id, autor: currentUser?.nome || '', vetId: currentUser?.id || null,
        dados: { nome: b.nome, canisters: CANISTERS_PADRAO, ordem: b.ordem },
      }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const botijoes = useMemo(() => botijoesAtivos(botijoesRepro), [botijoesRepro]);
  const ordemBotijao = useMemo(() => Object.fromEntries(botijoes.map((b, i) => [b.id, i])), [botijoes]);
  const botijaoPorId = useMemo(() => Object.fromEntries(botijoes.map(b => [b.id, b])), [botijoes]);
  const lotes = useMemo(() => lotesComSaldo(palhetasRepro, registrosRepro), [palhetasRepro, registrosRepro]);
  const lotesAtivos = useMemo(() => lotes.filter(l => l.botijaoId in botijaoPorId), [lotes, botijaoPorId]);
  // Palhetas com saldo cujo botijão não existe mais: aparecem à parte para
  // não sumirem do estoque.
  const lotesSemBotijao = useMemo(() => lotes.filter(l => l.disponivel > 0 && !(l.botijaoId in botijaoPorId)), [lotes, botijaoPorId]);
  const totalPorBotijao = useMemo(() => {
    const t = {};
    for (const l of lotesAtivos) t[l.botijaoId] = (t[l.botijaoId] || 0) + l.disponivel;
    return t;
  }, [lotesAtivos]);
  const totalGeral = lotesAtivos.reduce((s, l) => s + l.disponivel, 0)
    + lotesSemBotijao.reduce((s, l) => s + l.disponivel, 0);
  const nGaranhoes = agruparPorGaranhao([...lotesAtivos, ...lotesSemBotijao].filter(l => l.disponivel > 0)).length;
  const nEsgotadas = lotesAtivos.filter(l => l.disponivel <= 0).length;

  const nomeEgua = useMemo(() => {
    const m = Object.fromEntries((eguasLookup || []).map(e => [e.id, e.nome]));
    return (id) => m[id] || 'égua';
  }, [eguasLookup]);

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

  const [selId, setSelId] = useState(() => {
    try { return localStorage.getItem('epona_botijao_sel') || null; } catch { return null; }
  });
  const botijaoSel = botijaoPorId[selId] || botijoes[0] || null;
  const escolherBotijao = (id) => {
    setSelId(id);
    try {
      if (id) localStorage.setItem('epona_botijao_sel', id);
      else localStorage.removeItem('epona_botijao_sel');
    } catch {}
  };

  const [busca, setBusca] = useState('');
  const [mostrarEsgotadas, setMostrarEsgotadas] = useState(false);
  const [modalLote, setModalLote] = useState(null); // { loteId } | { base: { botijaoId, canister, andar } }
  const [modalBotijao, setModalBotijao] = useState(null); // { id } | { novo: true }
  const [destaque, setDestaque] = useState(null); // { loteId, canister }

  // Vindo da busca: rola até o canister e pisca a linha do lote.
  useEffect(() => {
    if (!destaque) return undefined;
    const el = document.getElementById(`btj-canister-${destaque.canister}`);
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
    escolherBotijao(l.botijaoId);
    setBusca('');
    setDestaque({ loteId: l.id, canister: l.canister });
  };

  const salvarLote = (loteAtual, form) => {
    const { quantidadeDisponivel, ...resto } = form;
    if (loteAtual) {
      // O campo mostra o saldo; o lote guarda o total (saldo + já usado).
      const row = (palhetasRepro || []).find(r => r.id === loteAtual.id);
      updatePalheta(loteAtual.id, {
        dados: { ...(row?.dados || {}), ...resto, quantidade: loteAtual.usadas + quantidadeDisponivel },
      });
      return;
    }
    // Mesmo garanhão, cor e proprietário no mesmo lugar: soma no lote que já existe.
    const igual = lotes.find(l => l.botijaoId === resto.botijaoId && l.canister === resto.canister
      && l.andar === resto.andar && normTxt(l.garanhao) === normTxt(resto.garanhao)
      && normTxt(l.cor) === normTxt(resto.cor) && normTxt(l.proprietario) === normTxt(resto.proprietario));
    if (igual) {
      const row = (palhetasRepro || []).find(r => r.id === igual.id);
      updatePalheta(igual.id, {
        dados: {
          ...(row?.dados || {}),
          quantidade: igual.usadas + igual.disponivel + quantidadeDisponivel,
          observacao: resto.observacao || row?.dados?.observacao || '',
        },
      });
      return;
    }
    addPalheta({
      autor: currentUser?.nome || '', vetId: currentUser?.id || null,
      dados: { ...resto, quantidade: quantidadeDisponivel },
    });
  };

  const salvarBotijao = (atualId, { nome, canisters }) => {
    if (atualId) {
      const row = (botijoesRepro || []).find(r => r.id === atualId);
      updateBotijao(atualId, { dados: { ...(row?.dados || {}), nome, canisters } });
      return;
    }
    const ordem = botijoes.reduce((m, b) => Math.max(m, b.ordem), 0) + 1;
    const novo = addBotijao({
      autor: currentUser?.nome || '', vetId: currentUser?.id || null,
      dados: { nome, canisters, ordem },
    });
    if (novo?.id) escolherBotijao(novo.id);
  };
  const removerBotijao = (id) => {
    const row = (botijoesRepro || []).find(r => r.id === id);
    updateBotijao(id, { dados: { ...(row?.dados || {}), removido: true } });
    if (selId === id) escolherBotijao(null);
  };

  const loteEmEdicao = modalLote?.loteId ? lotes.find(l => l.id === modalLote.loteId) : null;
  const botijaoEmEdicao = modalBotijao?.id ? botijaoPorId[modalBotijao.id] : null;
  const lotesDoSel = botijaoSel ? lotesAtivos.filter(l => l.botijaoId === botijaoSel.id) : [];
  const canisters = botijaoSel ? Array.from({ length: botijaoSel.canisters }, (_, i) => i + 1) : [];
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

  return (
    <div style={{ paddingBottom: 100 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 20px 4px' }}>
        <button onClick={onBack} style={btnVoltar}><Icon name="arrow-left" size={14} /> Voltar</button>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)' }}>Botijão</div>
      </div>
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
                  <div style={{ fontSize: 12, fontWeight: 700, color: COR_BOTIJAO, flexShrink: 0 }}>{plural(g.total, 'palheta', 'palhetas')}</div>
                </div>
                {g.lotes.map(l => {
                  const b = botijaoPorId[l.botijaoId];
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
                        width: '100%', borderRadius: 8, border: 'none', background: BG_BOTIJAO,
                        color: COR_BOTIJAO, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                        textAlign: 'left', fontFamily: 'var(--sans)',
                      }}>
                        <Icon name="botijao" size={14} color={COR_BOTIJAO} />
                        <span style={{ flex: 1 }}>
                          {b ? `Botijão ${b.nome}` : 'Sem botijão'} › Canister {l.canister} › {nomeAndar(l.andar)}
                        </span>
                        <Icon name="chevron-right" size={13} color={COR_BOTIJAO} />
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
                return (
                  <button key={b.id} onClick={() => escolherBotijao(b.id)} style={{
                    flexShrink: 0, padding: '10px 14px', borderRadius: 12, textAlign: 'left',
                    border: `1.5px solid ${ativo ? COR_BOTIJAO : 'var(--line)'}`,
                    background: ativo ? BG_BOTIJAO : 'var(--card)', cursor: 'pointer', fontFamily: 'var(--sans)',
                  }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: ativo ? COR_BOTIJAO : 'var(--ink)' }}>{b.nome}</div>
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                      {plural(totalPorBotijao[b.id] || 0, 'palheta', 'palhetas')}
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
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '10px 0 10px' }}>
                  <div>
                    <div style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink)' }}>Botijão {botijaoSel.nome}</div>
                    <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                      {plural(botijaoSel.canisters, 'canister', 'canisters')} · {plural(totalPorBotijao[botijaoSel.id] || 0, 'palheta', 'palhetas')}
                    </div>
                  </div>
                  <button onClick={() => setModalBotijao({ id: botijaoSel.id })} style={btnPequeno}>
                    <Icon name="edit" size={12} /> Editar
                  </button>
                </div>

                {canisters.map(n => {
                  const doCanister = lotesDoSel.filter(l => l.canister === n && (mostrarEsgotadas || l.disponivel > 0 || destaque?.loteId === l.id));
                  const totalCan = doCanister.reduce((s, l) => s + l.disponivel, 0);
                  const destacado = destaque?.canister === n;
                  return (
                    <div key={n} id={`btj-canister-${n}`} style={{
                      ...card,
                      border: `1px solid ${destacado ? COR_BOTIJAO : 'var(--line)'}`,
                      boxShadow: destacado ? `0 0 0 3px ${BG_BOTIJAO}` : 'none',
                      transition: 'box-shadow 0.3s, border-color 0.3s',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>Canister {n}</div>
                        <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{plural(totalCan, 'palheta', 'palhetas')}</div>
                      </div>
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
                              <LinhaLote key={l.id} lote={l} destacado={destaque?.loteId === l.id}
                                onClick={() => setModalLote({ loteId: l.id })} />
                            ))}
                          </div>
                        );
                      })}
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
      </div>

      {modalLote && (
        <ModalLote
          lote={loteEmEdicao}
          base={modalLote.base || null}
          botijoes={botijoes}
          sugestoesGaranhao={sugestoesGaranhao}
          sugestoesProprietario={sugestoesProprietario}
          usos={loteEmEdicao ? usosDoLote(registrosRepro, loteEmEdicao.id) : []}
          nomeEgua={nomeEgua}
          onSalvar={(form) => { salvarLote(loteEmEdicao, form); setModalLote(null); }}
          onExcluir={loteEmEdicao ? () => { deletePalheta(loteEmEdicao.id); setModalLote(null); } : null}
          onClose={() => setModalLote(null)}
        />
      )}
      {modalBotijao && (
        <ModalBotijao
          botijao={botijaoEmEdicao}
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

// ── Modal: cadastrar / editar palhetas ───────────────────────
function ModalLote({ lote, base, botijoes, sugestoesGaranhao, sugestoesProprietario, usos = [], nomeEgua, onSalvar, onExcluir, onClose }) {
  const ini = lote || base || {};
  const [garanhao, setGaranhao] = useState(lote?.garanhao || '');
  const [cor, setCor] = useState(lote?.cor || '');
  const [corOutra, setCorOutra] = useState(() => !!lote?.cor && corPalhetaHex(lote.cor) === undefined);
  const [proprietario, setProprietario] = useState(lote?.proprietario || '');
  const [quantidade, setQuantidade] = useState(lote ? lote.disponivel : 1);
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
    onSalvar({
      botijaoId, canister: Number(canister) || 1, andar,
      garanhao: garanhao.trim(), cor: cor.trim(), proprietario: proprietario.trim(),
      observacao: observacao.trim(), quantidadeDisponivel: q,
    });
  };
  const excluir = () => {
    if (window.confirm('Excluir estas palhetas do botijão?\n\nAs inseminações já registradas com elas continuam com o nome do garanhão.')) onExcluir();
  };

  return (
    <Janela onClose={onClose}>
      <div style={sx.titulo}>{lote ? 'Editar palhetas' : 'Cadastrar palhetas'}</div>
      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 14 }}>
        {botijao ? `Botijão ${botijao.nome}` : 'Escolha o botijão'} › Canister {canister} › {nomeAndar(andar)}
      </div>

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

      <Campo label={lote ? 'Quantidade no botijão' : 'Quantidade *'}>
        <Contador valor={quantidade} onChange={(v) => { setQuantidade(v); setErro(''); }} min={0} max={9999} />
        {lote && lote.usadas > 0 && (
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6 }}>
            {plural(lote.usadas, 'palheta já saiu', 'palhetas já saíram')} em inseminações.
          </div>
        )}
      </Campo>

      <Campo label="Local">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {botijoes.map(b => (
            <button key={b.id} type="button" onClick={() => setBotijaoId(b.id)} style={chip(botijaoId === b.id)}>{b.nome}</button>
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
          <div style={sx.label}>Saídas em inseminações</div>
          {usos.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Nenhuma ainda.</div>
          ) : usos.slice(0, 15).map(u => (
            <div key={u.registroId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
              <span style={{ color: 'var(--ink-2)' }}>{fmtData(u.data)} · {nomeEgua(u.eguaId)}</span>
              <span style={{ fontWeight: 700, color: 'var(--ink)' }}>−{u.qtd}</span>
            </div>
          ))}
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
function ModalBotijao({ botijao, minCanisters = 1, temPalhetas = false, onSalvar, onRemover, onClose }) {
  const [nome, setNome] = useState(botijao?.nome || '');
  const [canisters, setCanisters] = useState(botijao?.canisters || CANISTERS_PADRAO);
  const [erro, setErro] = useState('');

  const salvar = () => {
    const n = Math.floor(Number(canisters) || 0);
    if (!nome.trim()) { setErro('Dê um nome ao botijão.'); return; }
    if (n < 1) { setErro('O botijão precisa de pelo menos 1 canister.'); return; }
    if (n < minCanisters) { setErro(`O canister ${minCanisters} ainda tem palhetas. Tire-as antes de diminuir.`); return; }
    onSalvar({ nome: nome.trim(), canisters: n });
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
    () => (estoque ? lotesComSaldo(estoque.lotesRows, estoque.registros, registroId) : []),
    [estoque, registroId],
  );
  const lotesAtivos = useMemo(() => lotes.filter(l => l.botijaoId in botijaoPorId), [lotes, botijaoPorId]);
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
                {b?.nome || 'Botijão'} · C{l.canister} · {l.andar === 'baixo' ? 'baixo' : 'cima'}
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
                  {botijaoPorId[l.botijaoId]?.nome || 'Botijão'} · C{l.canister} {l.andar === 'baixo' ? 'baixo' : 'cima'} ({l.disponivel})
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
