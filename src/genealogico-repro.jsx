// Processos de Registro Genealógico (ABCCH) — Epona Repro Team.
//
// Lista de potros em formação, do DG45+ até o registro final, agrupada em
// acordeão pela próxima pendência do checklist (ver ETAPAS_GENEALOGICO); os
// concluídos ficam numa área à parte, no fim.
// Cada processo = 1 potro. Pode ser:
//  - Criado automaticamente quando DG45+ marcado em CE/Inovulação/IA prenhez
//  - Criado manualmente (ex: inspetor registrando potro de terceiros)
//
// Checklist por processo:
//  1. Comunicado de cobrição (checkbox + data)
//  2. Data e sexo do potro ao nascer
//  3. Comunicado de nascimento
//  4. Pré-registro (upload de PDF no Supabase Storage)
//  5. Inspeção (checkbox + data)
//  6. Pendências (texto livre)

import React, { useState, useMemo, useRef } from 'react';
import { Icon } from './icons';
import { supabase } from './utils/supabase';

const CORES_TAB_ATIVA = '#7c2d8c';
const fmtDataBr = (iso) => {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
// Busca sem diferença de acento e maiúscula ("faisca" acha "Faísca").
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const inputStyle = {
  width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
  border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
  fontFamily: 'var(--sans)', outline: 'none',
};
const inputStyleSmall = { ...inputStyle, padding: '7px 10px', fontSize: 13 };

function Modal({ children, onClose }) {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 10000,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        // paddingBottom reserva espaço pra TabBar (~76px) — modal nunca
        // encosta nela, botões sempre clicáveis.
        padding: '0 0 90px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--bg)', width: '100%', maxWidth: 480,
          maxHeight: 'calc(100vh - 110px)', overflowY: 'auto',
          borderRadius: '16px 16px 0 0', padding: 20,
          boxShadow: '0 -8px 30px rgba(0,0,0,0.2)',
        }}
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
function FormField({ label, children }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4, fontWeight: 700 }}>
        {label}
      </div>
      {children}
    </div>
  );
}

// Ordem da lista: data de nascimento do potro; quem ainda não nasceu entra
// pela previsão de nascimento (cobertura + 330 dias, a mesma conta do
// previsaoParto da tela de Gestação). Processo sem data nenhuma vai para o
// fim.
const DIAS_GESTACAO = 330;
// Embrião vai para a receptora com uns 8 dias: sem a data da IA, a da TE
// menos 8 dias faz as vezes da cobertura.
const IDADE_EMBRIAO_NA_TE = 8;
const somarDias = (iso, dias) => {
  const d = new Date(`${String(iso || '').slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('sv-SE');
};
export function nascimentoOuPrevisao(g) {
  const nasc = String(g?.nascimentoData || '').slice(0, 10);
  if (nasc) return { data: nasc, prevista: false };
  const cobertura = g?.dataIa ? String(g.dataIa).slice(0, 10)
    : (g?.dataTe ? somarDias(g.dataTe, -IDADE_EMBRIAO_NA_TE) : null);
  const data = cobertura ? somarDias(cobertura, DIAS_GESTACAO) : null;
  return { data, prevista: !!data };
}
// ordem 'asc': mais antigo em cima (fila de pendências: o mais urgente
// primeiro). 'desc': mais recente em cima. Empate: ordem de criação.
export function ordenarGenealogicos(lista = [], ordem = 'desc') {
  const sinal = ordem === 'asc' ? 1 : -1;
  return lista
    .map(g => ({ g, chave: nascimentoOuPrevisao(g).data || '' }))
    .sort((a, b) => {
      if (!a.chave !== !b.chave) return a.chave ? -1 : 1;
      return sinal * (a.chave.localeCompare(b.chave)
        || String(a.g.criadoEm || '').localeCompare(String(b.g.criadoEm || '')));
    })
    .map(x => x.g);
}

// Organização por pendência: cada processo fica na etapa do primeiro item
// do checklist que ainda falta, na ordem do processo da ABCCH. Lançou o
// item, o processo passa para a etapa seguinte. Sem nada faltando (ou com
// status Concluído), vai para os concluídos.
export const ETAPAS_GENEALOGICO = [
  { id: 'cobricao', titulo: 'Comunicado de cobrição', descricao: 'Prenhez confirmada, falta o comunicado',
    falta: g => !g.comunicadoCobricaoFeito },
  { id: 'nascimento', titulo: 'Nascimento do potro', descricao: 'Aguardando o nascimento (data e sexo)',
    falta: g => !(g.nascimentoData && g.nascimentoSexo) },
  { id: 'comunicadoNascimento', titulo: 'Comunicado de nascimento', descricao: 'Potro nascido, falta o comunicado',
    falta: g => !g.comunicadoNascimentoFeito },
  { id: 'preRegistro', titulo: 'Pré-registro', descricao: 'Falta anexar o PDF do pré-registro',
    falta: g => !g.preRegistroUrl },
  { id: 'inspecao', titulo: 'Inspeção genealógica', descricao: 'Pronto para a inspeção',
    falta: g => !g.inspecaoFeita },
];
export function etapaDoGenealogico(g) {
  if (g?.status === 'concluido') return 'concluido';
  const etapa = ETAPAS_GENEALOGICO.find(e => e.falta(g || {}));
  return etapa ? etapa.id : 'concluido';
}
// { cobricao: [...], nascimento: [...], …, concluido: [...] }. Nas
// pendências o mais urgente fica em cima (cobertura mais antiga, próximo a
// nascer, nascido há mais tempo); nos concluídos, o mais recente.
export function agruparGenealogicos(lista = []) {
  const grupos = Object.fromEntries([...ETAPAS_GENEALOGICO.map(e => e.id), 'concluido'].map(id => [id, []]));
  lista.forEach(g => grupos[etapaDoGenealogico(g)].push(g));
  Object.keys(grupos).forEach(id => {
    grupos[id] = ordenarGenealogicos(grupos[id], id === 'concluido' ? 'desc' : 'asc');
  });
  return grupos;
}

// Progresso: quantos itens do checklist estão feitos (0 a 6).
// 1. cobrição, 2. nascimento data+sexo, 3. comunicado nascimento,
// 4. pré-registro, 5. inspeção. Nascimento conta como 1 só quando
// tem data E sexo.
function calcularProgresso(g) {
  let feitos = 0;
  const total = 5;
  if (g.comunicadoCobricaoFeito) feitos += 1;
  if (g.nascimentoData && g.nascimentoSexo) feitos += 1;
  if (g.comunicadoNascimentoFeito) feitos += 1;
  if (g.preRegistroUrl) feitos += 1;
  if (g.inspecaoFeita) feitos += 1;
  return { feitos, total, pct: Math.round((feitos / total) * 100) };
}

export function ReproGenealogico({
  genealogicosRepro = [], propRepro = [], currentUser,
  addGenealogicoRepro, updateGenealogicoRepro, deleteGenealogicoRepro,
}) {
  const [busca, setBusca] = useState('');
  // Acordeão: etapas abertas (começam todas fechadas). Durante a busca as
  // etapas com resultado abrem sozinhas; `fechadosNaBusca` guarda as que a
  // pessoa fechou nessa busca.
  const [abertos, setAbertos] = useState(() => new Set());
  const [fechadosNaBusca, setFechadosNaBusca] = useState(() => new Set());
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);

  const buscando = !!busca.trim();
  const grupos = useMemo(() => {
    const t = semAcento(busca.trim());
    const lista = !t ? genealogicosRepro : genealogicosRepro.filter(g =>
      [g.nomePotro, g.garanhaoNome, g.eguaDoadoraNome, g.proprietarioNome, g.receptoraNome]
        .some(v => semAcento(v).includes(t)));
    return agruparGenealogicos(lista);
  }, [genealogicosRepro, busca]);
  const encontrados = Object.values(grupos).reduce((s, l) => s + l.length, 0);

  const estaAberto = (id) => (buscando ? !fechadosNaBusca.has(id) : abertos.has(id));
  const alternar = (id) => {
    const trocar = (prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id); else s.add(id);
      return s;
    };
    if (buscando) setFechadosNaBusca(trocar); else setAbertos(trocar);
  };

  const abrirNovo = () => { setEditId(null); setShowForm(true); };
  const abrirEditar = (id) => { setEditId(id); setShowForm(true); };
  const editReg = editId ? genealogicosRepro.find(g => g.id === editId) : null;

  const vazio = (texto) => (
    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--ink-3)', fontSize: 13 }}>{texto}</div>
  );

  return (
    <div style={{ paddingBottom: 60 }}>
      <div style={{ padding: '2px 20px 0', display: 'flex', gap: 8, alignItems: 'center' }}>
        <input value={busca} onChange={e => { setBusca(e.target.value); setFechadosNaBusca(new Set()); }}
          placeholder="Buscar por potro, garanhão, égua, proprietário…" style={{ ...inputStyle, flex: 1 }} />
        <button onClick={abrirNovo} aria-label="Novo processo" style={{
          width: 44, height: 44, borderRadius: 12, background: CORES_TAB_ATIVA,
          border: 'none', cursor: 'pointer', color: '#fff',
          display: 'grid', placeItems: 'center',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      </div>

      <div style={{ padding: '14px 20px 0' }}>
        {genealogicosRepro.length === 0
          ? vazio('Nenhum processo ainda. Processos são criados automaticamente quando um embrião é confirmado no DG45+.')
          : buscando && encontrados === 0
            ? vazio('Nenhum processo encontrado.')
            : (
              <>
                {ETAPAS_GENEALOGICO.filter(e => !buscando || grupos[e.id].length > 0).map(e => (
                  <GrupoGenealogico key={e.id} titulo={e.titulo} descricao={e.descricao} itens={grupos[e.id]}
                    aberto={estaAberto(e.id)} onAlternar={() => alternar(e.id)} onAbrir={abrirEditar} />
                ))}
                {(!buscando || grupos.concluido.length > 0) && (
                  // Concluídos: área à parte, depois das pendências.
                  <div style={{ marginTop: 8, paddingTop: 16, borderTop: '1px dashed var(--line)' }}>
                    <GrupoGenealogico concluidos titulo="Concluídos" descricao="Processos encerrados, mais recentes em cima"
                      itens={grupos.concluido} aberto={estaAberto('concluido')}
                      onAlternar={() => alternar('concluido')} onAbrir={abrirEditar} />
                  </div>
                )}
              </>
            )}
      </div>

      {showForm && (
        <GenealogicoForm
          registro={editReg}
          propRepro={propRepro}
          currentUser={currentUser}
          onSave={(payload) => {
            if (editId) updateGenealogicoRepro(editId, payload);
            else addGenealogicoRepro(payload);
            setShowForm(false);
          }}
          onCancel={() => setShowForm(false)}
          onDelete={editId && deleteGenealogicoRepro ? () => {
            if (window.confirm(`Excluir processo "${editReg?.garanhaoNome || ''} × ${editReg?.eguaDoadoraNome || ''}"?`)) {
              deleteGenealogicoRepro(editId);
              setShowForm(false);
            }
          } : null}
        />
      )}
    </div>
  );
}

// Uma etapa do acordeão: cabeçalho com nome, o que falta e quantos
// processos estão nela; aberto, mostra os cartões.
function GrupoGenealogico({ titulo, descricao, itens, aberto, onAlternar, onAbrir, concluidos = false }) {
  const vazio = itens.length === 0;
  const expandido = aberto && !vazio;
  const cor = concluidos ? '#15803d' : CORES_TAB_ATIVA;
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
      borderLeft: `4px solid ${vazio ? 'var(--line)' : cor}`,
      marginBottom: 10, overflow: 'hidden',
    }}>
      <button type="button" onClick={onAlternar} disabled={vazio} aria-expanded={expandido} style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px',
        background: expandido ? (concluidos ? '#f0fdf4' : '#faf5ff') : 'none', border: 'none',
        cursor: vazio ? 'default' : 'pointer', textAlign: 'left', fontFamily: 'var(--sans)',
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: vazio ? 'var(--ink-3)' : 'var(--ink)' }}>{titulo}</div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>{descricao}</div>
        </div>
        <span style={{
          minWidth: 28, padding: '2px 8px', borderRadius: 999, textAlign: 'center', boxSizing: 'border-box',
          fontSize: 12, fontWeight: 700, flexShrink: 0,
          background: vazio ? 'var(--soft)' : (concluidos ? '#dcfce7' : '#f5e8ff'),
          color: vazio ? 'var(--ink-3)' : cor,
        }}>{itens.length}</span>
        {vazio ? <span style={{ width: 16, flexShrink: 0 }} /> : (
          <Icon name="chevron-down" size={16} color="var(--ink-3)"
            style={{ flexShrink: 0, transform: expandido ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
        )}
      </button>
      {expandido && (
        <div style={{ padding: '10px 10px 0' }}>
          {itens.map(g => <CardGenealogico key={g.id} g={g} onAbrir={() => onAbrir(g.id)} />)}
        </div>
      )}
    </div>
  );
}

function CardGenealogico({ g, onAbrir }) {
  const prog = calcularProgresso(g);
  const concluido = g.status === 'concluido' || prog.pct === 100;
  // Potro nasceu + tem nome? Destaque muda: nome do potro vira título
  // principal e o cruzamento fica como subtítulo discreto.
  const temPotro = !!(g.nomePotro && g.nascimentoData);
  const sexoIcon = g.nascimentoSexo === 'macho' ? '♂' : g.nascimentoSexo === 'femea' ? '♀' : '';
  // Data que ordena a lista: nascimento ou previsão.
  const ref = nascimentoOuPrevisao(g);
  return (
    <button onClick={onAbrir} style={{
      width: '100%', textAlign: 'left',
      // Fica dentro do cartão da etapa: fundo da página para destacar.
      background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 12,
      padding: '12px 14px', marginBottom: 10, cursor: 'pointer', color: 'var(--ink)',
      fontFamily: 'var(--sans)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {temPotro ? (
            <>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 17, color: 'var(--ink)', display: 'flex', alignItems: 'baseline', gap: 6 }}>
                {sexoIcon && <span style={{ color: CORES_TAB_ATIVA, fontSize: 15 }}>{sexoIcon}</span>}
                <span>{g.nomePotro}</span>
                <span style={{ fontSize: 12, color: 'var(--ink-3)', fontFamily: 'var(--sans)' }}>· nasc. {fmtDataBr(g.nascimentoData)}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 3 }}>
                {g.garanhaoNome || '—'} × {g.eguaDoadoraNome || '—'} · {g.proprietarioNome || '—'}
                {g.receptoraNome ? ` · Rec.: ${g.receptoraNome}` : ''}
              </div>
            </>
          ) : (
            <>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>
                {g.garanhaoNome || '—'} × {g.eguaDoadoraNome || '—'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                {g.proprietarioNome || '—'}
                {g.receptoraNome ? ` · Rec.: ${g.receptoraNome}` : ''}
                {g.dataIa ? ` · IA ${fmtDataBr(g.dataIa)}` : ''}
              </div>
              {ref.data && (
                <div style={{ fontSize: 11, color: ref.prevista ? 'var(--ink-3)' : 'var(--ink-2)', marginTop: 2, fontWeight: 600 }}>
                  {ref.prevista ? `Previsão de nascimento: ${fmtDataBr(ref.data)}` : `Nasceu em ${fmtDataBr(ref.data)}`}
                </div>
              )}
            </>
          )}
        </div>
        {g.origemTipo === 'manual' && (
          <span style={{
            fontSize: 9, padding: '2px 6px', borderRadius: 4, fontWeight: 700,
            background: '#fef3c7', color: '#78350f', textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>Manual</span>
        )}
        {concluido && (
          <span style={{
            fontSize: 9, padding: '2px 6px', borderRadius: 4, fontWeight: 700,
            background: '#dcfce7', color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>Concluído</span>
        )}
      </div>
      {g.inspecaoAgendadaData && !g.inspecaoFeita && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, color: CORES_TAB_ATIVA, marginTop: 4 }}>
          <Icon name="calendar" size={11} color={CORES_TAB_ATIVA} />
          Inspeção agendada: {fmtDataBr(g.inspecaoAgendadaData)}
        </div>
      )}
      <div style={{ display: 'flex', gap: 4, marginTop: 10, flexWrap: 'wrap' }}>
        <ChipItem label="Cobrição" done={g.comunicadoCobricaoFeito} />
        <ChipItem label="Nascimento" done={g.nascimentoData && g.nascimentoSexo} />
        <ChipItem label="Com. nasc." done={g.comunicadoNascimentoFeito} />
        <ChipItem label="Pré-reg." done={!!g.preRegistroUrl} />
        <ChipItem label="Inspeção" done={g.inspecaoFeita} />
      </div>
      {g.pendencias && (
        <div style={{
          marginTop: 8, padding: '6px 8px', borderRadius: 6,
          background: '#fef3c7', fontSize: 11, color: '#78350f',
          display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <Icon name="bell" size={11} />
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {g.pendencias}
          </span>
        </div>
      )}
    </button>
  );
}
function ChipItem({ label, done }) {
  return (
    <span style={{
      fontSize: 10, padding: '3px 7px', borderRadius: 4, fontWeight: 700,
      background: done ? '#dcfce7' : 'var(--soft)',
      color: done ? '#15803d' : 'var(--ink-3)',
      letterSpacing: '0.03em',
    }}>{done ? '✓ ' : '· '}{label}</span>
  );
}

function GenealogicoForm({ registro, propRepro = [], currentUser, onSave, onCancel, onDelete }) {
  const [form, setForm] = useState(() => ({
    origemTipo: registro?.origemTipo || 'manual',
    origemId: registro?.origemId || null,
    garanhaoNome: registro?.garanhaoNome || '',
    eguaDoadoraNome: registro?.eguaDoadoraNome || '',
    proprietarioId: registro?.proprietarioId || '',
    proprietarioNome: registro?.proprietarioNome || '',
    receptoraNome: registro?.receptoraNome || '',
    dataIa: registro?.dataIa || '',
    dataTe: registro?.dataTe || '',
    comunicadoCobricaoFeito: !!registro?.comunicadoCobricaoFeito,
    comunicadoCobricaoData: registro?.comunicadoCobricaoData || '',
    nascimentoData: registro?.nascimentoData || '',
    nascimentoSexo: registro?.nascimentoSexo || '',
    nomePotro: registro?.nomePotro || '',
    comunicadoNascimentoFeito: !!registro?.comunicadoNascimentoFeito,
    comunicadoNascimentoData: registro?.comunicadoNascimentoData || '',
    preRegistroUrl: registro?.preRegistroUrl || '',
    preRegistroNomeArquivo: registro?.preRegistroNomeArquivo || '',
    inspecaoFeita: !!registro?.inspecaoFeita,
    inspecaoData: registro?.inspecaoData || '',
    inspecaoAgendadaData: registro?.inspecaoAgendadaData || '',
    pendencias: registro?.pendencias || '',
    observacoes: registro?.observacoes || '',
    status: registro?.status || 'em_andamento',
  }));
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const [uploading, setUploading] = useState(false);
  const [erro, setErro] = useState('');
  const fileInputRef = useRef(null);

  const hoje = new Date().toLocaleDateString('sv-SE');

  const toggleChecklist = (campo, dataCampo) => {
    const novo = !form[campo];
    set(campo, novo);
    if (novo && !form[dataCampo]) set(dataCampo, hoje);
    if (!novo) set(dataCampo, '');
  };

  const uploadArquivo = async (file) => {
    if (!file) return;
    setErro(''); setUploading(true);
    try {
      const ext = file.name.split('.').pop() || 'pdf';
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${registro?.id || 'novo_' + Date.now()}/${Date.now()}_${safeName}`;
      const { error: upErr } = await supabase.storage.from('genealogicos').upload(path, file, {
        cacheControl: '3600', upsert: true, contentType: file.type || 'application/pdf',
      });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('genealogicos').getPublicUrl(path);
      set('preRegistroUrl', data.publicUrl);
      set('preRegistroNomeArquivo', safeName);
    } catch (e) {
      setErro(`Erro no upload: ${e.message || 'desconhecido'}`);
    } finally {
      setUploading(false);
    }
  };
  const removerArquivo = () => {
    set('preRegistroUrl', ''); set('preRegistroNomeArquivo', '');
  };

  const salvar = () => {
    if (!form.garanhaoNome.trim() && !form.eguaDoadoraNome.trim()) {
      window.alert('Preencha ao menos o nome do garanhão OU da égua doadora.');
      return;
    }
    const prop = propRepro.find(p => p.id === form.proprietarioId);
    onSave({
      ...form,
      proprietarioNome: prop?.nome || form.proprietarioNome || '',
      criadoPor: currentUser?.nome || '',
    });
  };

  return (
    <Modal onClose={onCancel}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 14 }}>
        {registro ? 'Editar processo' : 'Novo processo'}
      </div>

      {/* Cruzamento */}
      <div style={{
        padding: 10, borderRadius: 10, background: 'var(--card)',
        border: '1px solid var(--line)', marginBottom: 12,
      }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
          Cruzamento
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <FormField label="Garanhão">
            <input value={form.garanhaoNome} onChange={e => set('garanhaoNome', e.target.value)} style={inputStyleSmall} />
          </FormField>
          <FormField label="Égua / Doadora">
            <input value={form.eguaDoadoraNome} onChange={e => set('eguaDoadoraNome', e.target.value)} style={inputStyleSmall} />
          </FormField>
        </div>
        <FormField label="Proprietário">
          <select value={form.proprietarioId} onChange={e => set('proprietarioId', e.target.value)} style={inputStyleSmall}>
            <option value="">— Não cadastrado / terceiros —</option>
            {[...propRepro].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt')).map(p => (
              <option key={p.id} value={p.id}>{p.nome}</option>
            ))}
          </select>
        </FormField>
        {!form.proprietarioId && (
          <FormField label="Nome do proprietário (livre)">
            <input value={form.proprietarioNome} onChange={e => set('proprietarioNome', e.target.value)} style={inputStyleSmall} />
          </FormField>
        )}
        <FormField label="Nome da receptora (quando houver TE)">
          <input value={form.receptoraNome} onChange={e => set('receptoraNome', e.target.value)} style={inputStyleSmall} placeholder="Opcional" />
        </FormField>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <FormField label="Data da IA">
            <input type="date" value={form.dataIa || ''} onChange={e => set('dataIa', e.target.value)} style={inputStyleSmall} />
          </FormField>
          <FormField label="Data da TE (se houve)">
            <input type="date" value={form.dataTe || ''} onChange={e => set('dataTe', e.target.value)} style={inputStyleSmall} />
          </FormField>
        </div>
      </div>

      {/* Checklist */}
      <div style={{
        padding: 10, borderRadius: 10, background: 'var(--card)',
        border: '1px solid var(--line)', marginBottom: 12,
      }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
          Checklist
        </div>

        <ChecklistItem
          label="Comunicado de cobrição"
          feito={form.comunicadoCobricaoFeito}
          data={form.comunicadoCobricaoData}
          onToggle={() => toggleChecklist('comunicadoCobricaoFeito', 'comunicadoCobricaoData')}
          onDataChange={(v) => set('comunicadoCobricaoData', v)}
        />

        {/* Nascimento: data + sexo + nome do potro */}
        <div style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <div style={{ fontSize: 12, color: 'var(--ink)', fontWeight: 600, marginBottom: 6 }}>Nascimento do potro</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
            <input type="date" value={form.nascimentoData} onChange={e => set('nascimentoData', e.target.value)} style={inputStyleSmall} />
            <select value={form.nascimentoSexo} onChange={e => set('nascimentoSexo', e.target.value)} style={inputStyleSmall}>
              <option value="">— Sexo —</option>
              <option value="macho">♂ Macho</option>
              <option value="femea">♀ Fêmea</option>
            </select>
          </div>
          {form.nascimentoData && (
            <input value={form.nomePotro} onChange={e => set('nomePotro', e.target.value)}
              style={inputStyleSmall} placeholder="Nome do potro" />
          )}
        </div>

        <ChecklistItem
          label="Comunicado de nascimento"
          feito={form.comunicadoNascimentoFeito}
          data={form.comunicadoNascimentoData}
          onToggle={() => toggleChecklist('comunicadoNascimentoFeito', 'comunicadoNascimentoData')}
          onDataChange={(v) => set('comunicadoNascimentoData', v)}
        />

        {/* Agendamento de inspeção — abre quando comunicado de nascimento
            foi feito. Data agendada alimenta o kanban + aviso 'maleta'. */}
        {form.comunicadoNascimentoFeito && !form.inspecaoFeita && (
          <div style={{
            padding: '10px 0', borderBottom: '1px solid var(--line)',
          }}>
            <div style={{ fontSize: 12, color: 'var(--ink)', fontWeight: 600, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="calendar" size={12} />
              Agendar inspeção
            </div>
            <input type="date" value={form.inspecaoAgendadaData || ''}
              onChange={e => set('inspecaoAgendadaData', e.target.value)}
              style={inputStyleSmall} />
            {form.inspecaoAgendadaData && (
              <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 4 }}>
                Aparece no kanban e dispara aviso pro inspetor levar a maleta.
              </div>
            )}
          </div>
        )}

        {/* Pré-registro: upload */}
        <div style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{ flex: 1, fontSize: 12, color: 'var(--ink)', fontWeight: 600 }}>Pré-registro (PDF)</span>
            {form.preRegistroUrl && (
              <span style={{
                fontSize: 9, padding: '2px 6px', borderRadius: 4, fontWeight: 700,
                background: '#dcfce7', color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.05em',
              }}>✓ Anexado</span>
            )}
          </div>
          {form.preRegistroUrl ? (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <a href={form.preRegistroUrl} target="_blank" rel="noopener noreferrer" style={{
                flex: 1, padding: '7px 10px', borderRadius: 6,
                background: 'var(--bg)', color: CORES_TAB_ATIVA, fontSize: 12,
                textDecoration: 'none', border: '1px solid var(--line)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                📄 {form.preRegistroNomeArquivo || 'Abrir PDF'}
              </a>
              <button onClick={removerArquivo} style={{
                padding: '7px 10px', borderRadius: 6, border: '1px solid #dc262640',
                background: '#fee2e2', color: '#dc2626', fontSize: 11, cursor: 'pointer',
              }}>Remover</button>
            </div>
          ) : (
            <>
              <input ref={fileInputRef} type="file" accept="application/pdf,image/*"
                onChange={e => { if (e.target.files?.[0]) uploadArquivo(e.target.files[0]); }}
                style={{ display: 'none' }} />
              <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading} style={{
                width: '100%', padding: '10px', borderRadius: 8,
                border: '1px dashed var(--line)', background: 'transparent',
                color: 'var(--ink-2)', fontSize: 12, fontWeight: 600,
                cursor: uploading ? 'default' : 'pointer', fontFamily: 'var(--sans)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              }}>
                {uploading ? 'Enviando…' : '📎 Anexar PDF do pré-registro'}
              </button>
            </>
          )}
          {erro && (
            <div style={{ fontSize: 11, color: '#dc2626', marginTop: 6 }}>{erro}</div>
          )}
        </div>

        <ChecklistItem
          label="Inspeção"
          feito={form.inspecaoFeita}
          data={form.inspecaoData}
          onToggle={() => toggleChecklist('inspecaoFeita', 'inspecaoData')}
          onDataChange={(v) => set('inspecaoData', v)}
          semBorder
        />
      </div>

      {/* Pendências */}
      <FormField label="⚠ Pendências (o que está empacando?)">
        <textarea value={form.pendencias} onChange={e => set('pendencias', e.target.value)}
          style={{ ...inputStyle, minHeight: 70, resize: 'vertical' }}
          placeholder="Ex: falta certidão da égua; aguardando pedido do proprietário…" />
      </FormField>

      <FormField label="Observações gerais">
        <textarea value={form.observacoes} onChange={e => set('observacoes', e.target.value)}
          style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} />
      </FormField>

      {/* Status */}
      <FormField label="Status do processo">
        <div style={{ display: 'flex', gap: 6 }}>
          {[['em_andamento', 'Em andamento'], ['concluido', '✓ Concluído']].map(([v, lbl]) => (
            <button key={v} type="button" onClick={() => set('status', v)} style={{
              flex: 1, padding: '9px 8px', borderRadius: 8, fontSize: 12, fontWeight: 700,
              border: `1.5px solid ${form.status === v ? (v === 'concluido' ? '#15803d' : CORES_TAB_ATIVA) : 'var(--line)'}`,
              background: form.status === v ? (v === 'concluido' ? '#dcfce7' : '#f5e8ff') : 'var(--card)',
              color: form.status === v ? (v === 'concluido' ? '#15803d' : CORES_TAB_ATIVA) : 'var(--ink-2)',
              cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>{lbl}</button>
          ))}
        </div>
      </FormField>

      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        {onDelete && (
          <button onClick={onDelete} style={{
            padding: '11px 14px', borderRadius: 10, border: '1px solid #dc262640',
            background: '#fee2e2', color: '#dc2626', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}>Excluir</button>
        )}
        <button onClick={onCancel} style={{
          flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)',
          background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer',
        }}>Cancelar</button>
        <button onClick={salvar} style={{
          flex: 2, padding: '11px', borderRadius: 10, border: 'none',
          background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer',
        }}>Salvar</button>
      </div>
    </Modal>
  );
}

// Modal que abre do kanban (clique no card de inspeção) pra registrar
// os dados da inspeção ABCCH. Já sabe nome do potro, sexo e proprietário.
export function RegistroInspecaoModal({
  genealogico, locaisRepro = [], vetKmLocais = [], currentUser,
  onSalvar, onCancel,
}) {
  const g = genealogico;
  const [localId, setLocalId] = useState(g?.inspecaoLocalId || '');
  const [kmValor, setKmValor] = useState(g?.inspecaoKmValor ? String(g.inspecaoKmValor) : '');
  const [pelagem, setPelagem] = useState(g?.inspecaoPelagem || '');
  const [microchip, setMicrochip] = useState(g?.inspecaoMicrochip || '');
  const [observacoes, setObservacoes] = useState(g?.inspecaoObservacoes || '');

  // Valor de km sugerido: média dos vets cadastrados pro local
  const kmSugerido = useMemo(() => {
    if (!localId) return 0;
    const kms = vetKmLocais.filter(k => k.localId === localId);
    if (kms.length === 0) return 0;
    return kms.reduce((s, k) => s + Number(k.valor || 0), 0) / kms.length;
  }, [localId, vetKmLocais]);

  const sexoLabel = g?.nascimentoSexo === 'macho' ? '♂ Macho'
    : g?.nascimentoSexo === 'femea' ? '♀ Fêmea' : '—';

  const salvar = () => {
    const kmNum = parseFloat(String(kmValor).replace(',', '.')) || 0;
    const hoje = new Date().toLocaleDateString('sv-SE');
    onSalvar({
      inspecaoFeita: true,
      inspecaoData: hoje,
      inspecaoLocalId: localId || null,
      inspecaoKmValor: kmNum,
      inspecaoPelagem: pelagem.trim(),
      inspecaoMicrochip: microchip.trim(),
      inspecaoObservacoes: observacoes.trim(),
    });
  };

  return (
    <Modal onClose={onCancel}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 6 }}>
        Registrar inspeção
      </div>
      <div style={{
        padding: 10, borderRadius: 10, background: '#f5e8ff',
        border: '1px solid #c084fc', marginBottom: 12,
      }}>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: '#581c87' }}>
          {g?.nomePotro || `${g?.garanhaoNome || '—'} × ${g?.eguaDoadoraNome || '—'}`}
        </div>
        <div style={{ fontSize: 11, color: '#6b21a8', marginTop: 2 }}>
          {sexoLabel}
          {g?.proprietarioNome ? ` · ${g.proprietarioNome}` : ''}
          {g?.nascimentoData ? ` · nasc. ${fmtDataBr(g.nascimentoData)}` : ''}
        </div>
      </div>

      <FormField label="Local da inspeção">
        <select value={localId} onChange={e => setLocalId(e.target.value)} style={inputStyle}>
          <option value="">— Selecionar local —</option>
          {[...locaisRepro].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt')).map(l => (
            <option key={l.id} value={l.id}>{l.nome}{l.cidade ? ` · ${l.cidade}` : ''}</option>
          ))}
        </select>
      </FormField>
      <FormField label="Valor da visita / km (R$)">
        <input type="number" min="0" step="0.01" value={kmValor}
          onChange={e => setKmValor(e.target.value)}
          placeholder={kmSugerido > 0 ? `Sugerido: R$ ${kmSugerido.toFixed(2)}` : '0,00'}
          style={inputStyle} />
        {localId && kmSugerido > 0 && !kmValor && (
          <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 4 }}>
            Km médio cadastrado neste local: R$ {kmSugerido.toFixed(2)}
          </div>
        )}
      </FormField>
      <FormField label="Pelagem">
        <input value={pelagem} onChange={e => setPelagem(e.target.value)}
          style={inputStyle} placeholder="Ex: Castanha, Tordilha…" />
      </FormField>
      <FormField label="Número do microchip">
        <input value={microchip} onChange={e => setMicrochip(e.target.value)}
          style={inputStyle} placeholder="15 dígitos" />
      </FormField>
      <FormField label="Observações">
        <textarea value={observacoes} onChange={e => setObservacoes(e.target.value)}
          style={{ ...inputStyle, minHeight: 70, resize: 'vertical' }}
          placeholder="Resenha, características, observações da inspeção…" />
      </FormField>

      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button onClick={onCancel} style={{
          flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)',
          background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer',
        }}>Cancelar</button>
        <button onClick={salvar} style={{
          flex: 2, padding: '11px', borderRadius: 10, border: 'none',
          background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer',
        }}>Registrar inspeção</button>
      </div>
    </Modal>
  );
}

function ChecklistItem({ label, feito, data, onToggle, onDataChange, semBorder = false }) {
  return (
    <div style={{
      padding: '8px 0',
      borderBottom: semBorder ? 'none' : '1px solid var(--line)',
      display: 'flex', alignItems: 'center', gap: 8,
    }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: 1 }}>
        <input type="checkbox" checked={!!feito} onChange={onToggle} style={{ width: 16, height: 16, cursor: 'pointer' }} />
        <span style={{ fontSize: 12, color: 'var(--ink)', fontWeight: 600 }}>{label}</span>
      </label>
      {feito && (
        <input type="date" value={data || ''} onChange={e => onDataChange(e.target.value)}
          style={{ ...inputStyleSmall, width: 140, padding: '5px 8px' }} />
      )}
    </div>
  );
}
