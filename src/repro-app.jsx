// repro-app.jsx — Shell do Epona Repro Team.
// Fase 1: Home + Locais + Proprietários (workspace='repro') + Éguas + Caderno + Conta.
// Fase 2 (depois): DG, dashboard, cores no calendário, faturamento km.
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Icon } from './icons';
import { norm, formatBRL, CATEGORIAS_INSUMOS, CATEGORIAS_SERVICOS } from './data';
import { TopBar } from './screens';
import { trocarSenhaVetExterno } from './auth-vet-externo';
import { calcFaturaRepro, calcFaturasExternas, dividirFatura, servicosPadrao, servicoTeParaResultado, servicoColetaSemen, INICIO_INSUMOS_DO_VET, INICIO_PROCEDIMENTOS_70_30, comEguasNaFatura, comSecoesQueFaltam, comDivisaoCompleta, textoComEgua } from './utils/faturaRepro';
import { gerarPdfFaturaRepro, nomePdfFaturaRepro } from './utils/pdfFaturaRepro';
import { inovulacoesPorEmbriaoDaCe, destinosDaCe } from './utils/embrioesCe';
import { sendPush } from './utils/push';
import { SwitcherContas } from './multiSessionUi';
import { SaudacaoNatal } from './natal';
import { VeterinariaScreen } from './veterinaria';
import { ReproOrcamentos } from './orcamentos-repro';
import { ReproGenealogico, RegistroInspecaoModal } from './genealogico-repro';
import { EguaGestanteDetalheScreen } from './gestacao';
import { PartoDetalheScreen } from './partos';
import { EstoqueSemenContext, ReproBotijao, CampoGaranhaoIA, lotesComSaldo, botijoesAtivos, botijoesDoUsuarioPrimeiro, resumoPalhetasEstoque } from './botijao-repro';

const CORES_TAB_ATIVA = '#7c2d8c';

// ─────────────────────────────────────────────────────────────
// Gate: troca de senha obrigatória no 1º acesso
// ─────────────────────────────────────────────────────────────
export function TrocarSenhaVetScreen({ currentUser, onComplete, onLogout }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [conf, setConf] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setErro('');
    if (nova.length < 6) { setErro('Nova senha deve ter no mínimo 6 caracteres'); return; }
    if (nova !== conf) { setErro('Nova senha e confirmação não conferem'); return; }
    if (nova === atual) { setErro('A nova senha precisa ser diferente da atual'); return; }
    setLoading(true);
    try {
      const ok = await trocarSenhaVetExterno(currentUser.login, atual, nova);
      if (!ok) { setErro('Senha atual incorreta'); return; }
      onComplete({ senhaProvisoria: false });
    } catch (e) {
      setErro(e.message || 'Erro ao trocar senha');
    } finally { setLoading(false); }
  };

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '13px 14px', borderRadius: 12,
    border: '1px solid var(--line)', background: 'var(--card)',
    fontSize: 15, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
  };

  return (
    <div style={{ minHeight: '100%', background: 'var(--bg)', padding: '20px 20px 40px', display: 'flex', flexDirection: 'column' }}>
      {onLogout && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <button onClick={onLogout} style={{
            background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink-2)',
            fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
            padding: '6px 12px', borderRadius: 8,
          }}>← Voltar ao login</button>
        </div>
      )}
      <div style={{ marginBottom: 22 }}>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 26, color: 'var(--ink)' }}>Criar sua senha</div>
        <div style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 4 }}>
          Bem-vindo(a), {currentUser.nome}. Por segurança, defina uma senha nova antes de continuar.
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6, fontWeight: 700 }}>Senha atual (a que você recebeu)</div>
        <input type="password" value={atual} onChange={e => { setAtual(e.target.value); setErro(''); }} style={inputStyle} autoFocus />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6, fontWeight: 700 }}>Nova senha (mín. 6 caracteres)</div>
        <input type="password" value={nova} onChange={e => { setNova(e.target.value); setErro(''); }} style={inputStyle} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6, fontWeight: 700 }}>Confirmar nova senha</div>
        <input type="password" value={conf} onChange={e => { setConf(e.target.value); setErro(''); }} style={inputStyle}
          onKeyDown={e => e.key === 'Enter' && !loading && handleSubmit()} />
      </div>
      {erro && <div style={{ fontSize: 13, color: '#ef4444', marginBottom: 12 }}>{erro}</div>}
      <button onClick={handleSubmit} disabled={loading} style={{
        width: '100%', background: CORES_TAB_ATIVA, color: '#fff',
        border: 'none', borderRadius: 14, padding: '15px',
        fontSize: 15, fontWeight: 700, cursor: loading ? 'default' : 'pointer',
        fontFamily: 'var(--sans)', opacity: loading ? 0.6 : 1,
      }}>{loading ? 'Salvando…' : 'Definir nova senha'}</button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// TabBar
// ─────────────────────────────────────────────────────────────
function TabBar({ tab, setTab, setScreen }) {
  const abas = [
    { id: 'home', label: 'Início', icon: 'home', screen: 'repro-home' },
    { id: 'vet', label: 'Veterinária', icon: 'stethoscope', screen: 'repro-vet' },
    { id: 'cadastros', label: 'Cadastros', icon: 'menu', screen: 'repro-cadastros' },
    { id: 'painel', label: 'Painel', icon: 'sparkle', screen: 'repro-painel' },
    { id: 'cobrancas', label: 'Cobranças', icon: 'doc', screen: 'repro-cobrancas' },
  ];
  return (
    <div style={{
      background: 'var(--bg)', borderTop: '1px solid var(--line)',
      paddingTop: 8, paddingBottom: 28,
      display: 'grid', gridTemplateColumns: `repeat(${abas.length}, 1fr)`, gap: 0,
      // z-index acima dos modais (100) e abaixo do ghost do drag (9999)
      // pra TabBar sempre receber o clique mesmo com modal aberto.
      position: 'relative', zIndex: 200,
    }}>
      {abas.map(t => (
        <button key={t.id} onClick={() => { setTab(t.id); setScreen(t.screen); }} style={{
          background: 'none', border: 'none', display: 'flex', flexDirection: 'column',
          alignItems: 'center', gap: 2, padding: '6px 0',
          color: tab === t.id ? CORES_TAB_ATIVA : 'var(--ink-3)',
          fontFamily: 'var(--sans)', fontSize: 10, fontWeight: 500, cursor: 'pointer',
        }}>
          <Icon name={t.icon} size={20} />
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Home
// ─────────────────────────────────────────────────────────────
function ReproHome({
  currentUser, locaisRepro, propRepro, eguasRepro, eguasReproLookup = null, vetsExternos = [],
  centraisRepro = [],
  registrosRepro, avisosRepro = [], resolverAvisoRepro,
  setScreen, setTab, goCadastros, onSelectEvento, vetBundle = null,
  updateRegistroReproducao = null, onEditarRegistro = null, deleteRegistroReproducao = null,
  visitasClinicas = [], contratosAssessoria = [], proprietarios = [],
  updateVisitaClinica = null, onSelectVisitaClinica = null,
  insumos = [], genealogicosRepro = [],
  agendamentos = [], updateAgendamentoRepro = null,
}) {
  const goPainelCalendario = () => { setTab('painel'); setScreen('repro-painel'); };
  const nome = (currentUser.nome || '').split(/\s+/)[0];
  const h = new Date().getHours();
  const saudacao = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';

  const qtdGaranhoes = eguasRepro.filter(ehGaranhao).length;
  const stats = [
    { label: 'Locais', value: locaisRepro.length, cadSub: 'locais' },
    { label: 'Proprietários', value: propRepro.length, cadSub: 'proprietarios' },
    { label: 'Éguas', value: eguasRepro.length - qtdGaranhoes, cadSub: 'eguas' },
    { label: 'Garanhões', value: qtdGaranhoes, cadSub: 'garanhoes' },
    { label: 'Insumos', value: 0, cadSub: 'insumos', ocultarValor: true },
  ];
  const abrirStat = (s) => {
    if (s.cadSub) { if (typeof goCadastros === 'function') goCadastros(s.cadSub); return; }
    else { setTab(s.tab); setScreen(s.screen); }
  };

  const avisosPend = filtrarAvisosParaMural(avisosRepro, { currentUser, genealogicosRepro });

  return (
    <div style={{ padding: '20px 20px 24px' }}>
      {/* Header — click no avatar/nome vai pra Conta (multilogin) */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 10, marginBottom: 18,
      }}>
        <div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 24, color: 'var(--ink)' }}>{saudacao}, {nome}.</div>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>Epona Repro Team</div>
          <SaudacaoNatal style={{ marginTop: 6 }} />
        </div>
        <button
          onClick={() => { setTab('conta'); setScreen('repro-conta'); }}
          title="Minha conta · trocar de conta"
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '6px 10px 6px 6px', borderRadius: 999,
            background: 'var(--card)', border: '1px solid var(--line)',
            cursor: 'pointer', color: 'var(--ink-2)', fontFamily: 'var(--sans)',
          }}
        >
          <div style={{
            width: 28, height: 28, borderRadius: 28,
            background: currentUser.cor || CORES_TAB_ATIVA, color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 11, fontWeight: 700, flexShrink: 0,
          }}>
            {(currentUser.nome || '').split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
          </div>
          <div style={{ fontSize: 12, fontWeight: 600, maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {nome}
          </div>
        </button>
      </div>

      {avisosPend.length > 0 && (
        <MuralAvisos
          avisos={avisosPend}
          onResolver={(id) => resolverAvisoRepro(id, currentUser.id)}
          montarMensagemReserva={(aviso) => montarMensagemReservaReceptora(aviso, {
            registros: registrosRepro, cavalos: eguasRepro, proprietarios: propRepro,
          })}
        />
      )}

      <button onClick={() => { setTab('caderno'); setScreen('repro-caderno'); }} style={{
        width: '100%', background: `linear-gradient(135deg, ${CORES_TAB_ATIVA}, #591e6a)`, color: '#fff',
        border: 'none', borderRadius: 16, padding: '20px 18px', cursor: 'pointer',
        display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left',
        marginBottom: 12,
        boxShadow: '0 8px 20px rgba(124,45,140,0.22)',
      }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12, background: 'rgba(255,255,255,0.18)',
          display: 'grid', placeItems: 'center', flexShrink: 0,
        }}>
          <Icon name="edit" size={22} color="#fff" />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 18 }}>Caderno de reprodução</div>
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>Nova IA / CE / CF / DG</div>
        </div>
        <span style={{ fontSize: 20, opacity: 0.85 }}>›</span>
      </button>

      <Planner
        registros={registrosRepro} eguasRepro={eguasRepro}
        eguasReproLookup={eguasReproLookup || eguasRepro}
        vetsExternos={vetsExternos}
        onSelectEvento={onSelectEvento} vetBundle={vetBundle}
        updateRegistroReproducao={updateRegistroReproducao}
        visitasClinicas={visitasClinicas} contratosAssessoria={contratosAssessoria}
        proprietarios={proprietarios} locaisRepro={locaisRepro}
        updateVisitaClinica={updateVisitaClinica}
        onSelectVisitaClinica={onSelectVisitaClinica}
        insumos={insumos}
        genealogicosRepro={genealogicosRepro}
        agendamentos={agendamentos}
        updateAgendamentoRepro={updateAgendamentoRepro}
      />

      {/* Calendário mensal — mesmo componente do Painel, com legenda dos vets.
          Click no card do topo abre a versão completa dentro do Painel. */}
      <div style={{ marginBottom: 12 }}>
        <button
          onClick={goPainelCalendario}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', gap: 6,
            padding: '4px 4px 6px', border: 'none', background: 'none',
            color: 'var(--ink-3)', cursor: 'pointer', fontFamily: 'var(--sans)',
          }}
        >
          <Icon name="calendar" size={14} color="var(--ink-3)" />
          <div style={{ flex: 1, textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
            Planner mensal
          </div>
          <span style={{ fontSize: 11, opacity: 0.6 }}>abrir ›</span>
        </button>
        <div style={{ marginTop: -8 }}>
          <ReproCalendario
            registrosRepro={registrosRepro}
            eguasRepro={eguasRepro}
            locaisRepro={locaisRepro}
            vetsExternos={vetsExternos}
            onSelectEvento={onSelectEvento}
            vetBundle={vetBundle}
          />
        </div>
      </div>

      {typeof goCadastros === 'function' && stats.some(s => s.cadSub) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginBottom: 10 }}>
          {stats.slice(0, 4).map(s => (
            <button key={s.label} onClick={() => abrirStat(s)} style={{
              background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
              padding: '12px 10px', textAlign: 'left', color: 'var(--ink)', cursor: 'pointer',
            }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 22, letterSpacing: '-0.02em' }}>{s.value}</div>
              <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 2 }}>{s.label}</div>
            </button>
          ))}
        </div>
      )}

      {typeof goCadastros === 'function' && (
        <button onClick={() => goCadastros('locais')} style={{
          width: '100%', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
          padding: '14px 16px', cursor: 'pointer', color: 'var(--ink)',
          display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
          marginBottom: 12,
        }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--soft)', color: 'var(--ink-2)', display: 'grid', placeItems: 'center' }}>
            <Icon name="menu" size={18} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 15 }}>Cadastros</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>Locais · Proprietários · Éguas · Garanhões · Insumos · Serviços</div>
          </div>
          <span style={{ fontSize: 18, opacity: 0.6 }}>›</span>
        </button>
      )}

      <PainelEmbrioesAcompanhamento
        registrosRepro={registrosRepro}
        eguasLookup={eguasReproLookup || eguasRepro}
        centraisRepro={centraisRepro}
        updateRegistroReproducao={updateRegistroReproducao}
        deleteRegistroReproducao={deleteRegistroReproducao}
        onEditarRegistro={onEditarRegistro}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Sub-home Reprodução — layout tipo home (planner + agenda + CTA
// caderno + calendário mensal) mas com apenasReproducao=true.
// Acessada via Veterinária → Reprodução dentro do Repro Team.
// ─────────────────────────────────────────────────────────────
function ReproSubHomeReproducao({
  currentUser, locaisRepro, propRepro, eguasRepro, vetsExternos = [],
  registrosRepro, avisosRepro = [], resolverAvisoRepro,
  setScreen, setTab, onSelectEvento, onBack,
  updateRegistroReproducao = null,
  genealogicosRepro = [],
}) {
  const avisosPend = filtrarAvisosParaMural(avisosRepro, { currentUser, genealogicosRepro });
  return (
    <div style={{ padding: '14px 20px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <button onClick={onBack} style={{
          background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer',
          padding: '4px 6px 4px 0', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--sans)',
        }}>
          <Icon name="arrow-left" size={14} /> Voltar
        </button>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)' }}>Reprodução</div>
      </div>

      {avisosPend.length > 0 && (
        <MuralAvisos
          avisos={avisosPend}
          onResolver={(id) => resolverAvisoRepro(id, currentUser.id)}
          montarMensagemReserva={(aviso) => montarMensagemReservaReceptora(aviso, {
            registros: registrosRepro, cavalos: eguasRepro, proprietarios: propRepro,
          })}
        />
      )}

      {/* Planner horizontal — só eventos reprodutivos (vetBundle=null) */}
      <Planner registros={registrosRepro} eguasRepro={eguasRepro} vetsExternos={vetsExternos} onSelectEvento={onSelectEvento} updateRegistroReproducao={updateRegistroReproducao} />

      <button onClick={() => { setTab('vet'); setScreen('repro-caderno'); }} style={{
        width: '100%', background: `linear-gradient(135deg, ${CORES_TAB_ATIVA}, #591e6a)`, color: '#fff',
        border: 'none', borderRadius: 16, padding: '20px 18px', cursor: 'pointer',
        display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left',
        marginBottom: 12,
        boxShadow: '0 8px 20px rgba(124,45,140,0.22)',
      }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12, background: 'rgba(255,255,255,0.18)',
          display: 'grid', placeItems: 'center', flexShrink: 0,
        }}>
          <Icon name="edit" size={22} color="#fff" />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 18 }}>Caderno de reprodução</div>
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>Nova IA / CE / CF / DG</div>
        </div>
        <span style={{ fontSize: 20, opacity: 0.85 }}>›</span>
      </button>


      {/* Calendário mensal — apenas reprodução */}
      <div style={{ marginBottom: 12 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '4px 4px 6px',
          color: 'var(--ink-3)', fontFamily: 'var(--sans)',
        }}>
          <Icon name="calendar" size={14} color="var(--ink-3)" />
          <div style={{ flex: 1, textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
            Planner mensal — reprodução
          </div>
        </div>
        <ReproCalendario
          registrosRepro={registrosRepro}
          eguasRepro={eguasRepro}
          locaisRepro={locaisRepro}
          vetsExternos={vetsExternos}
          onSelectEvento={onSelectEvento}
          apenasReproducao={true}
        />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Mural de avisos persistentes (RESERVAR RECEPTORA etc.)
// ─────────────────────────────────────────────────────────────
// Paleta por tipo de aviso. Padrão amber (reservar receptora, geral);
// indução de ovulação em roxo pra o vet reconhecer rápido como "hora
// de aplicar hormônio".
const CORES_AVISO = {
  reservar_receptora:   { bg: '#fef3c7', border: '#f59e0b', chip: '#f59e0b', ink: '#78350f' },
  inducao_ovulacao:     { bg: '#f5e8ff', border: '#9333ea', chip: '#9333ea', ink: '#581c87' },
  pegar_maleta:         { bg: '#dbeafe', border: '#1d4ed8', chip: '#1d4ed8', ink: '#1e3a8a' },
  enviar_doc_abcch:     { bg: '#dcfce7', border: '#15803d', chip: '#15803d', ink: '#14532d' },
  _default:             { bg: '#fef3c7', border: '#f59e0b', chip: '#f59e0b', ink: '#78350f' },
};

// Avisos de inspetor (pegar_maleta, enviar_doc_abcch) só são vistos
// pelo próprio inspetor. Hoje é só Alexandre — identifica pelo nome.
// Quando houver mais inspetores, viramos flag no cadastro do vet.
const ehUsuarioInspetor = (currentUser) =>
  /alexandre/i.test(currentUser?.nome || '');

// Filtra avisos pro mural seguindo as regras:
//  - Esconde já resolvidos
//  - Avisos de inspetor (pegar_maleta/enviar_doc_abcch) só pro Alexandre
//  - 'pegar_maleta' só aparece a partir do dia da inspeção agendada
//    (via genealogicosRepro.find(g => g.id === referenciaId))
function filtrarAvisosParaMural(avisos, { currentUser, genealogicosRepro = [], hoje }) {
  const inspetor = new Set(['pegar_maleta', 'enviar_doc_abcch']);
  const diaHoje = hoje || new Date().toLocaleDateString('sv-SE');
  return (avisos || []).filter(a => {
    if (a.resolvidoEm) return false;
    if (inspetor.has(a.tipo) && !ehUsuarioInspetor(currentUser)) return false;
    if (a.tipo === 'pegar_maleta') {
      const gen = genealogicosRepro.find(g => g.id === a.referenciaId);
      const dataAgenda = gen?.inspecaoAgendadaData;
      // Sem data agendada = aviso órfão (mantém visível); com data,
      // só aparece a partir do dia.
      if (dataAgenda && dataAgenda > diaHoje) return false;
    }
    return true;
  });
}
// ─────────────────────────────────────────────────────────────
// Painel de embriões em acompanhamento (home da Repro)
// ─────────────────────────────────────────────────────────────
// Lista linear de embriões em acompanhamento. Duas fontes:
//  - CE (coleta positiva de doadora nossa) — DGs D15/D45/D60
//  - Inovulação (embrião em receptora nossa) — DGs D12/D15/D25/D45/D60
// Deduplica POR EMBRIÃO: o embrião da CE que foi inovulado numa receptora
// nossa (inovulação com ceOrigemId) aparece pela inovulação; os outros
// embriões da mesma coleta (ex.: o que foi para a central) continuam pela
// CE. Antes a coleta inteira saía da lista e o embrião da central sumia.
//
// shape por item:
//   { regId, embIdx, fonte: 'ce'|'inovulacao', dataColeta, dataInovulacao,
//     dataIa, garanhao, eguaDoadora, destino, dgs, receptora,
//     status, concluido, qtdTotalEmbrioes, pontosDg: [12,15,...] }
// Soma N dias numa data ISO (YYYY-MM-DD), sem problemas de fuso.
function somarDiasIso(iso, n) {
  if (!iso) return null;
  const d = new Date(iso + 'T12:00:00');
  if (isNaN(d)) return null;
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('sv-SE');
}

// dd/mm curto pra exibir datas previstas de DG
function fmtDiaMes(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

// IA de origem de uma CE: link explícito (iaOrigemId) ou, na falta, a
// última IA "pra transferência" da mesma égua até a data da CE.
// Escopo de módulo porque a lista de embriões (home) e o Planner/kanban
// precisam da MESMA regra pra data-base dos DGs.
function iaOrigemDaCeEm(registros, ce) {
  if (!ce) return null;
  const regs = registros || [];
  if (ce.dados?.iaOrigemId) return regs.find(x => x.id === ce.dados.iaOrigemId) || null;
  return regs
    .filter(x => x.tipo === 'inseminacao_artificial'
      && x.eguaId === ce.eguaId
      && x.dados?.destino === 'transferencia'
      && (x.data || '') <= (ce.data || ''))
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0] || null;
}

// Datas de marcação (dgXX_data) e remarcações do kanban (dgXX_agendado)
// guardadas junto do resultado de cada DG.
function metaDg(obj = {}, pontos = []) {
  const datas = {};
  const agenda = {};
  for (const p of pontos) {
    const k = `dg${p}`;
    if (obj?.[`${k}_data`]) datas[k] = obj[`${k}_data`];
    if (obj?.[`${k}_agendado`]) agenda[k] = obj[`${k}_agendado`];
  }
  return { dgDatas: datas, dgAgenda: agenda };
}

function embrioesEmAcompanhamento(registrosRepro = [], cavalosLookup = []) {
  const out = [];
  // Mesma regra do Planner/kanban (ver iaOrigemDaCeEm).
  const iaOrigemDaCe = (ce) => iaOrigemDaCeEm(registrosRepro, ce);
  // Última ovulação da receptora até a data da inovulação (fallback
  // da data-base dos DGs quando não sabemos a cobrição).
  const ovulacaoReceptora = (eguaId, ate) => registrosRepro
    .filter(x => x.tipo === 'controle_folicular' && x.eguaId === eguaId
      && x.dados?.ovulou && x.dados?.dataOvulacao
      && (!ate || x.dados.dataOvulacao <= ate))
    .map(x => x.dados.dataOvulacao)
    .sort((a, b) => b.localeCompare(a))[0] || null;
  // Qual embrião de cada CE cada inovulação vinculada (ceOrigemId)
  // representa: esse embrião sai da CE e aparece pela inovulação.
  const inovsPorCe = new Map();
  for (const r of registrosRepro) {
    if (r.tipo !== 'inovulacao_embriao' || !r.dados?.ceOrigemId) continue;
    const id = r.dados.ceOrigemId;
    if (!inovsPorCe.has(id)) inovsPorCe.set(id, []);
    inovsPorCe.get(id).push(r);
  }
  const encaixes = new Map();
  const encaixeDaCe = (ce) => {
    if (!encaixes.has(ce.id)) encaixes.set(ce.id, inovulacoesPorEmbriaoDaCe(ce, inovsPorCe.get(ce.id) || []));
    return encaixes.get(ce.id);
  };

  for (const r of registrosRepro) {
    if (r.tipo !== 'transferencia_embriao') continue;
    if (r.dados?.resultado !== 'positivo') continue;
    const d = r.dados || {};
    const qtd = Math.max(1, Number(d.qtdEmbrioes) || 1);
    // Embriões desta coleta já acompanhados por uma inovulação vinculada
    const inovuladosDaCe = encaixeDaCe(r).porPosicao;
    const egua = cavalosLookup.find(c => c.id === r.eguaId);
    const iaOrigem = iaOrigemDaCe(r);
    const garanhao = iaOrigem?.dados?.garanhao || '';
    const dataIa = iaOrigem?.data || null;
    const destinosArr = destinosDaCe(d);
    const dgsArr = Array.isArray(d.dgsEmbrioes) ? d.dgsEmbrioes : [];
    for (let i = 0; i < qtd; i++) {
      if (inovuladosDaCe.has(i)) continue; // aparece pela inovulação
      const usaRaiz = qtd === 1 && dgsArr.length === 0;
      const dgs = usaRaiz
        ? { dg15: d.dg15 || null, dg30: d.dg30 || null, dg45: d.dg45 || null, dg60: d.dg60 || null, receptora: d.receptora || null }
        : (dgsArr[i] || {});
      const meta = metaDg(usaRaiz ? d : (dgsArr[i] || {}), [15, 45, 60]);
      const destino = destinosArr[i] || { tipo: 'egua', eguaNome: '' };
      const receptora = destino.tipo === 'egua'
        ? (destino.eguaNome || '')
        : (dgs.receptora || destino.receptoraCentral || '');
      let status = 'coletado';
      let concluido = false;
      if (dgs.dg60 === 'positivo') { status = 'd60_pos'; concluido = true; }
      else if (dgs.dg60 === 'negativo') { status = 'd60_neg'; concluido = true; }
      else if (dgs.dg45 === 'negativo') { status = 'd45_neg'; concluido = true; }
      else if (dgs.dg45 === 'positivo') { status = 'd45_pos'; }
      else if (dgs.dg15 === 'negativo') { status = 'd15_neg'; concluido = true; }
      else if (dgs.dg15 === 'positivo') { status = 'd15_pos'; }
      out.push({
        regId: r.id, embIdx: i, fonte: 'ce',
        dataColeta: r.data, dataInovulacao: null, dataIa, garanhao,
        dataBaseDg: dataIa,
        eguaDoadora: egua?.nome || '—',
        destino, dgs, receptora, status, concluido, qtdTotalEmbrioes: qtd,
        pontosDg: [15, 45, 60], ...meta,
        // patchDgEmbriao grava na raiz quando qtd=1, senão em dgsEmbrioes[i]
        oculto: !!(qtd === 1 ? d.ocultoListaEmbrioes : dgsArr[i]?.ocultoListaEmbrioes),
      });
    }
  }

  // Inovulações: embrião em receptora nossa. 1 item por inovulação
  // (sempre qtd=1). DGs em D12/D15/D25/D45/D60 contados da ovulação da
  // receptora.
  for (const r of registrosRepro) {
    if (r.tipo !== 'inovulacao_embriao') continue;
    const d = r.dados || {};
    const receptoraEgua = cavalosLookup.find(c => c.id === r.eguaId);
    // Se tem ceOrigemId, puxa dados da CE pra enriquecer (doadora, garanhão)
    const ceOrigem = d.ceOrigemId ? registrosRepro.find(x => x.id === d.ceOrigemId) : null;
    let garanhao = d.garanhao || '';
    let eguaDoadora = d.eguaDoadoraNome || '';
    let dataColeta = null;
    let dataIa = null;
    // Posição deste embrião na coleta de origem ("embrião 1/2") e se ele
    // sobra (mais inovulações que embriões → provável lançamento em dobro).
    let posicaoCe = null;
    let qtdCe = null;
    let semPosicaoNaCe = false;
    if (ceOrigem) {
      const enc = encaixeDaCe(ceOrigem);
      for (const [pos, iv] of enc.porPosicao) if (iv.id === r.id) posicaoCe = pos;
      semPosicaoNaCe = enc.semPosicao.some(iv => iv.id === r.id);
      qtdCe = Math.max(1, Number(ceOrigem.dados?.qtdEmbrioes) || 1);
      dataColeta = ceOrigem.data;
      const eguaDoadoraReg = cavalosLookup.find(c => c.id === ceOrigem.eguaId);
      if (eguaDoadoraReg?.nome) eguaDoadora = eguaDoadoraReg.nome;
      const iaOrigemCe = iaOrigemDaCe(ceOrigem);
      if (iaOrigemCe?.dados?.garanhao) garanhao = iaOrigemCe.dados.garanhao;
      dataIa = iaOrigemCe?.data || null;
    }
    const dgs = {
      dg12: d.dg12 || null,
      dg15: d.dg15 || null,
      dg25: d.dg25 || null,
      dg45: d.dg45 || null,
      dg60: d.dg60 || null,
    };
    let status = 'coletado';
    let concluido = false;
    if (dgs.dg60 === 'positivo') { status = 'd60_pos'; concluido = true; }
    else if (dgs.dg60 === 'negativo') { status = 'd60_neg'; concluido = true; }
    else if (dgs.dg45 === 'negativo') { status = 'd45_neg'; concluido = true; }
    else if (dgs.dg45 === 'positivo') { status = 'd45_pos'; }
    else if (dgs.dg25 === 'negativo') { status = 'd25_neg'; concluido = true; }
    else if (dgs.dg25 === 'positivo') { status = 'd25_pos'; }
    else if (dgs.dg15 === 'negativo') { status = 'd15_neg'; concluido = true; }
    else if (dgs.dg15 === 'positivo') { status = 'd15_pos'; }
    else if (dgs.dg12 === 'negativo') { status = 'd12_neg'; concluido = true; }
    else if (dgs.dg12 === 'positivo') { status = 'd12_pos'; }
    out.push({
      regId: r.id, embIdx: 0, fonte: 'inovulacao',
      dataColeta, dataInovulacao: r.data, dataIa, garanhao,
      // Base dos DGs: cobrição; sem ela, ovulação da receptora (mesma
      // referência que o Planner usa pros DGs de receptora).
      dataBaseDg: dataIa || ovulacaoReceptora(r.eguaId, r.data),
      eguaDoadora: eguaDoadora || '—',
      destino: { tipo: 'egua', eguaNome: receptoraEgua?.nome || '', receptoraCadastradaId: r.eguaId },
      dgs, receptora: receptoraEgua?.nome || '',
      status, concluido, qtdTotalEmbrioes: 1,
      pontosDg: [12, 15, 25, 45, 60], ...metaDg(d, [12, 15, 25, 45, 60]),
      ceOrigemId: d.ceOrigemId || null,
      posicaoCe, qtdCe, semPosicaoNaCe,
      oculto: !!d.ocultoListaEmbrioes,
    });
  }

  // IA pra prenhez na própria égua (matriz). Entra na lista assim que
  // existe QUALQUER DG+ pós-IA — independentemente do dia em que foi
  // feito (D12 é só a agenda do kanban, não classificação). Depois na
  // lista, os botões D15/D45/D60 marcam os próximos pontos.
  //
  // Fontes de DG:
  //  1. dados.dgXX / dados.inicialResultado da própria IA
  //  2. Registros separados tipo diagnostico_gestacao da mesma égua
  //     após a IA. O PRIMEIRO DG+ pós-IA (qualquer dia) marca o início
  //     do acompanhamento ("DG inicial"). DGs subsequentes são
  //     classificados pela diferença de dias:
  //       até 30 dias após IA → DG15 (primeiro ponto confirmatório)
  //       31-50 dias          → DG45
  //       51+ dias            → DG60
  const classificarDgSubsequente = (diasApos) => {
    if (diasApos < 10) return null;
    if (diasApos <= 30) return 'dg15';
    if (diasApos <= 50) return 'dg45';
    return 'dg60';
  };
  for (const r of registrosRepro) {
    if (r.tipo !== 'inseminacao_artificial') continue;
    if (r.dados?.destino !== 'prenhez') continue;
    const d = r.dados || {};
    const matriz = cavalosLookup.find(c => c.id === r.eguaId);
    // DGs do próprio registro (via detalhe da IA)
    const dgs = {
      dgInicial: d.dgInicial || null,
      dg15: d.dg15 || null,
      dg45: d.dg45 || null,
      dg60: d.dg60 || null,
    };
    const dgDataByKey = {
      dgInicial: d.dgInicial_data || null,
      dg15: d.dg15_data || null,
      dg45: d.dg45_data || null,
      dg60: d.dg60_data || null,
    };
    // DGs separados: o primeiro define 'dgInicial'; subsequentes vão
    // em dg15/dg45/dg60 conforme janela de dias.
    if (r.data) {
      const iaDate = new Date(r.data + 'T12:00:00');
      const dgsSeparados = registrosRepro
        .filter(x => x.tipo === 'diagnostico_gestacao'
          && x.eguaId === r.eguaId
          && x.data && x.data >= r.data
          // DG aberto pelo card do kanban já gravou o resultado no ponto
          // certo (dgAlvo); classificar por dias de novo duplicaria.
          && !x.dados?.dgAlvo
          && (x.dados?.resultado === 'positivo' || x.dados?.resultado === 'negativo'))
        .sort((a, b) => (a.data || '').localeCompare(b.data || ''));
      for (let i = 0; i < dgsSeparados.length; i++) {
        const dg = dgsSeparados[i];
        if (i === 0) {
          // Primeiro DG = inicial (sempre entra)
          if (!dgs.dgInicial || !dgDataByKey.dgInicial || dg.data >= dgDataByKey.dgInicial) {
            dgs.dgInicial = dg.dados.resultado;
            dgDataByKey.dgInicial = dg.data;
          }
          continue;
        }
        // Subsequentes: classifica por janela
        const dias = Math.round((new Date(dg.data + 'T12:00:00') - iaDate) / 86400000);
        const classe = classificarDgSubsequente(dias);
        if (!classe) continue;
        if (!dgs[classe] || !dgDataByKey[classe] || dg.data >= dgDataByKey[classe]) {
          dgs[classe] = dg.dados.resultado;
          dgDataByKey[classe] = dg.data;
        }
      }
    }
    const temAlgumDg = ['dgInicial', 'dg15', 'dg45', 'dg60'].some(k => dgs[k]);
    if (!temAlgumDg) continue; // só entra quando começa o acompanhamento
    // Status prioriza DG mais tardio. dgInicial é só pra entrar na lista;
    // os botões de acompanhamento são DG15/DG45/DG60.
    let status = 'inicial_pos';
    let concluido = false;
    if (dgs.dg60 === 'positivo') { status = 'd60_pos'; concluido = true; }
    else if (dgs.dg60 === 'negativo') { status = 'd60_neg'; concluido = true; }
    else if (dgs.dg45 === 'negativo') { status = 'd45_neg'; concluido = true; }
    else if (dgs.dg45 === 'positivo') { status = 'd45_pos'; }
    else if (dgs.dg15 === 'negativo') { status = 'd15_neg'; concluido = true; }
    else if (dgs.dg15 === 'positivo') { status = 'd15_pos'; }
    else if (dgs.dgInicial === 'negativo') { status = 'inicial_neg'; concluido = true; }
    else if (dgs.dgInicial === 'positivo') { status = 'inicial_pos'; }
    out.push({
      regId: r.id, embIdx: 0, fonte: 'prenhez',
      dataColeta: null, dataInovulacao: null,
      dataIa: r.data,
      dataBaseDg: r.data,
      garanhao: d.garanhao || '',
      eguaDoadora: matriz?.nome || '—', // na prenhez a "doadora" é a própria matriz
      destino: { tipo: 'propria', eguaNome: matriz?.nome || '' },
      dgs, receptora: matriz?.nome || '',
      status, concluido, qtdTotalEmbrioes: 1,
      // Botões de acompanhamento no painel: DG15/DG45/DG60. DG inicial
      // já aconteceu (deu positivo pra entrar); não precisa de botão.
      pontosDg: [15, 45, 60],
      dgDatas: Object.fromEntries(['dg15', 'dg45', 'dg60'].filter(k => dgDataByKey[k]).map(k => [k, dgDataByKey[k]])),
      dgAgenda: metaDg(d, [15, 45, 60]).dgAgenda,
      oculto: !!d.ocultoListaEmbrioes,
    });
  }

  // Ordena por data de cobrição (IA): mais recentes em cima, mais
  // antigas embaixo. Sem cobrição conhecida, usa a data-base dos DGs,
  // depois coleta/inovulação. Empate: ordem do embrião no registro.
  const dataOrdem = (x) => x.dataIa || x.dataBaseDg || x.dataColeta || x.dataInovulacao || '';
  return out.sort((a, b) =>
    dataOrdem(b).localeCompare(dataOrdem(a)) || (a.embIdx - b.embIdx));
}

// Eventos de kanban dos DGs dos embriões da lista "Embriões" da home,
// com as mesmas datas mostradas nela (data-base + N dias). Cobre coleta
// (CE) e prenhez na própria matriz — antes só as inovulações em receptora
// tinham DG no kanban, e um DG45 de CE/prenhez nunca era agendado.
// Inovulações já agendadas pelo fluxo da receptora (idsJaAgendados) ficam
// de fora pra não duplicar. Regra igual à da receptora: entra o primeiro
// ponto pendente mesmo atrasado (até 15 dias, pra lista antiga não lotar
// o "Atrasado") e os pontos futuros ainda não marcados.
function eventosDgEmbrioes(registros = [], cavalos = [], hoje) {
  const out = [];
  const limiteAtraso = somarDiasIso(hoje, -15);
  for (const item of embrioesEmAcompanhamento(registros, cavalos)) {
    if (!item.dataBaseDg || item.oculto) continue;
    const reg = registros.find(r => r.id === item.regId);
    if (!reg) continue;
    let primeiroPendente = true;
    for (const p of item.pontosDg) {
      const campo = `dg${p}`;
      const val = item.dgs?.[campo];
      // Data do evento: a remarcada no kanban (arrastar) ou a calculada.
      // O rótulo continua "DG45" mesmo feito no D46 — é o evento do DG45.
      const dataDg = item.dgAgenda?.[campo] || somarDiasIso(item.dataBaseDg, p);
      if (!dataDg) continue;
      const base = {
        id: `${item.regId}:${item.embIdx}:${campo}`,
        tipoEv: 'embriao_dg', dgPonto: p, campoDg: campo,
        eguaId: reg.eguaId, vetId: reg.vetId || null,
        tipo: reg.tipo, fonte: 'repro', registro: reg,
        embriao: item,
      };
      if (val === 'positivo' || val === 'negativo') {
        // Marcado na lista (ou pelo DG do card): fica riscado no kanban no
        // dia em que foi marcado, ou no dia agendado se ainda não chegou.
        const marcadoEm = item.dgDatas?.[campo] || null;
        const diaRiscado = marcadoEm === hoje ? hoje : (dataDg >= hoje ? dataDg : null);
        if (!diaRiscado) continue;
        // Se o DG foi registrado hoje pelo card, o próprio registro já
        // aparece riscado em Hoje — não duplica.
        const dgRegistradoHoje = diaRiscado === hoje && registros.some(r => r.tipo === 'diagnostico_gestacao'
          && r.data === hoje && r.dados?.dgAlvo?.regId === item.regId && r.dados?.dgAlvo?.campo === campo);
        if (dgRegistradoHoje) continue;
        out.push({ ...base, dataEv: diaRiscado, cumprido: true, resultadoDg: val });
        continue;
      }
      if (item.concluido) continue;
      const atrasado = dataDg < hoje;
      if (atrasado && (!primeiroPendente || dataDg < limiteAtraso)) { primeiroPendente = false; continue; }
      primeiroPendente = false;
      out.push({ ...base, dataEv: dataDg, cumprido: false });
    }
  }
  return out;
}

const STATUS_META = {
  coletado:    { label: 'Coletado · aguarda D15', bg: '#dbeafe', ink: '#1e40af' },
  inicial_pos: { label: 'DG inicial+ · aguarda D15', bg: '#dbeafe', ink: '#1e40af' },
  inicial_neg: { label: 'DG inicial negativo',    bg: '#fee2e2', ink: '#dc2626' },
  d12_pos:     { label: 'D12+ · aguarda D15',   bg: '#dbeafe', ink: '#1e40af' },
  d12_neg:     { label: 'D12 negativo',          bg: '#fee2e2', ink: '#dc2626' },
  d15_pos:     { label: 'D15+ · aguarda D45',    bg: '#fef3c7', ink: '#78350f' },
  d25_pos:     { label: 'D25+ · aguarda D45',   bg: '#fef3c7', ink: '#78350f' },
  d25_neg:     { label: 'D25 negativo',          bg: '#fee2e2', ink: '#dc2626' },
  d45_pos:     { label: 'D45+ · aguarda D60',   bg: '#fde68a', ink: '#78350f' },
  d60_pos:     { label: 'D60+ · confirmado',    bg: '#dcfce7', ink: '#15803d' },
  d15_neg:     { label: 'D15 negativo',          bg: '#fee2e2', ink: '#dc2626' },
  d45_neg:     { label: 'D45 negativo',          bg: '#fee2e2', ink: '#dc2626' },
  d60_neg:     { label: 'D60 negativo',          bg: '#fee2e2', ink: '#dc2626' },
};

// Aplica patch nos dgs de um embrião dentro de um registro CE (ou inovulação).
// Pra inovulação, sempre grava no root (1 embrião por inovulação).
// Pra CE: formato dgsEmbrioes[] se múltiplos; d.dgXX pra N=1 (legado).
function patchDgEmbriao(registro, embIdx, patch) {
  const d = { ...(registro.dados || {}) };
  if (registro.tipo === 'inovulacao_embriao') {
    Object.assign(d, patch);
    return { ...registro, dados: d };
  }
  const qtd = Math.max(1, Number(d.qtdEmbrioes) || 1);
  if (qtd === 1) {
    Object.assign(d, patch);
  } else {
    const arr = Array.isArray(d.dgsEmbrioes) ? [...d.dgsEmbrioes] : [];
    while (arr.length < qtd) arr.push({});
    arr[embIdx] = { ...(arr[embIdx] || {}), ...patch };
    d.dgsEmbrioes = arr;
  }
  return { ...registro, dados: d };
}

// "embrião 2/3" quando a coleta tem mais de um embrião. Na inovulação
// vinculada, vale a posição do embrião na coleta de origem; a que sobra
// (não corresponde a nenhum embrião livre da coleta) fica sem número.
function rotuloEmbriao(item) {
  const qtd = item.qtdCe || item.qtdTotalEmbrioes || 1;
  if (qtd <= 1) return '';
  if (item.semPosicaoNaCe) return `coleta de ${qtd} embriões`;
  const pos = item.posicaoCe ?? item.embIdx ?? 0;
  return `embrião ${pos + 1}/${qtd}`;
}

function PainelEmbrioesAcompanhamento({
  registrosRepro = [], eguasLookup = [], centraisRepro = [],
  updateRegistroReproducao, onEditarRegistro = null, deleteRegistroReproducao = null,
}) {
  // Acordeão fechado por padrão: fica no final da página pra consulta,
  // não atrapalha o dia a dia.
  const [aberto, setAberto] = useState(false);
  const [editReceptoraId, setEditReceptoraId] = useState(null); // `${regId}:${embIdx}`
  const [receptoraDraft, setReceptoraDraft] = useState('');
  const [mostrarOcultos, setMostrarOcultos] = useState(false);
  const [removendo, setRemovendo] = useState(null); // item em remoção (modal)
  const todosComOcultos = useMemo(
    () => embrioesEmAcompanhamento(registrosRepro, eguasLookup),
    [registrosRepro, eguasLookup],
  );
  // Removidos da lista (ocultoListaEmbrioes) saem da contagem e do kanban;
  // o registro continua no caderno e na fatura.
  const todos = todosComOcultos.filter(e => !e.oculto);
  const ocultos = todosComOcultos.filter(e => e.oculto);
  // Possível duplicado: mesmo embrião aparecendo 2× (ex.: inovulação lançada
  // em dobro, ou mesmo garanhão × égua × data × receptora). Inovulações de
  // embriões DIFERENTES da mesma coleta não são duplicadas: na coleta, só
  // a inovulação que sobra (sem embrião livre) com mais itens visíveis do
  // que embriões coletados. Remover um dos dois da lista tira o aviso.
  const chaveDup = (e) => e.ceOrigemId
    ? `ce:${e.ceOrigemId}`
    : `${e.fonte}|${e.garanhao}|${e.eguaDoadora}|${e.dataColeta || e.dataInovulacao || e.dataIa || ''}|${e.receptora}|${e.embIdx}`;
  const contDup = new Map();
  for (const e of todos) contDup.set(chaveDup(e), (contDup.get(chaveDup(e)) || 0) + 1);
  // Itens visíveis de cada coleta: embriões da própria CE + inovulações ligadas
  const visiveisDaCe = new Map();
  for (const e of todos) {
    const ceId = e.fonte === 'ce' ? e.regId : e.ceOrigemId;
    if (ceId) visiveisDaCe.set(ceId, (visiveisDaCe.get(ceId) || 0) + 1);
  }
  const ehDuplicado = (e) => {
    // Inovulação de coleta que não existe mais: 2 ligadas a ela = suspeita
    if (!e.ceOrigemId || !e.qtdCe) return (contDup.get(chaveDup(e)) || 0) > 1;
    return !!e.semPosicaoNaCe && (visiveisDaCe.get(e.ceOrigemId) || 0) > e.qtdCe;
  };
  // Embriões ficam na lista até o fim da estação (regra do negócio;
  // "arquivar" ao fim da estação virá em fluxo futuro). Mostra todos,
  // ordenados por data de cobrição (mais recente em cima). Ativos e concluídos convivem — o badge
  // de status diferencia visualmente.
  // Contagens do resumo do acordeão:
  //  - confirmados: algum DG positivo e nenhum negativo (gestação em curso)
  //  - negativados: algum DG deu negativo
  //  - prenhezes 45+: D45 ou D60 positivo (subconjunto dos confirmados)
  const ehNegativo = (e) => e.status.endsWith('_neg');
  const ehPositivo = (e) => e.status.endsWith('_pos');
  const confirmados = todos.filter(e => ehPositivo(e)).length;
  const negativados = todos.filter(e => ehNegativo(e)).length;
  const prenhezes45 = todos.filter(e => e.status === 'd45_pos' || e.status === 'd60_pos').length;
  const lista = mostrarOcultos ? todosComOcultos : todos;

  if (todosComOcultos.length === 0) return null;

  const setOculto = (item, oculto) => {
    if (!updateRegistroReproducao) return;
    const reg = registrosRepro.find(r => r.id === item.regId);
    if (!reg) return;
    const regAtualizado = patchDgEmbriao(reg, item.embIdx, { ocultoListaEmbrioes: oculto || null });
    updateRegistroReproducao(reg.id, { dados: regAtualizado.dados });
  };

  const centralNome = (id) => centraisRepro.find(c => c.id === id)?.nome || '—';

  const marcarDg = (item, campo, valor) => {
    if (!updateRegistroReproducao) return;
    const reg = registrosRepro.find(r => r.id === item.regId);
    if (!reg) return;
    const atual = item.dgs?.[campo] || null;
    const novo = atual === valor ? null : valor;
    const patch = { [campo]: novo, [`${campo}_data`]: novo ? new Date().toLocaleDateString('sv-SE') : null };
    const regAtualizado = patchDgEmbriao(reg, item.embIdx, patch);
    updateRegistroReproducao(reg.id, regAtualizado);
  };

  const salvarReceptora = (item) => {
    if (!updateRegistroReproducao) return;
    const reg = registrosRepro.find(r => r.id === item.regId);
    if (!reg) return;
    const regAtualizado = patchDgEmbriao(reg, item.embIdx, { receptora: receptoraDraft.trim() });
    updateRegistroReproducao(reg.id, regAtualizado);
    setEditReceptoraId(null);
    setReceptoraDraft('');
  };

  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
      padding: 14, marginBottom: 12,
    }}>
      <button
        type="button"
        onClick={() => setAberto(a => !a)}
        style={{
          display: 'flex', alignItems: 'center', gap: 10, width: '100%',
          padding: 0, background: 'none', border: 'none', cursor: 'pointer',
          color: 'var(--ink)', fontFamily: 'var(--sans)', textAlign: 'left',
        }}>
        <div style={{
          width: 32, height: 32, borderRadius: 10, background: '#cffafe', color: '#0e7490',
          display: 'grid', placeItems: 'center', flexShrink: 0,
        }}>
          <Icon name="file" size={16} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>
            Embriões
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>
            {todos.length} {todos.length === 1 ? 'embrião' : 'embriões'} na estação
            {` · ${confirmados} confirmado${confirmados === 1 ? '' : 's'}`}
            {` · ${negativados} negativado${negativados === 1 ? '' : 's'}`}
            {` · ${prenhezes45} ${prenhezes45 === 1 ? 'prenhez' : 'prenhezes'} 45+`}
            {ocultos.length > 0 && ` · ${ocultos.length} removido${ocultos.length === 1 ? '' : 's'}`}
          </div>
        </div>
        <span style={{
          fontSize: 18, color: 'var(--ink-3)', transition: 'transform 0.15s',
          transform: aberto ? 'rotate(90deg)' : 'rotate(0deg)',
        }}>›</span>
      </button>

      {aberto && lista.map((item) => {
        const key = `${item.regId}:${item.embIdx}`;
        const meta = STATUS_META[item.status] || STATUS_META.coletado;
        const destinoLabel = item.destino?.tipo === 'propria'
          ? `Prenhez na própria matriz: ${item.destino.eguaNome || '—'}`
          : item.destino?.tipo === 'central'
            ? `Central: ${centralNome(item.destino.centralId)}`
            : `Égua: ${item.destino?.eguaNome || '—'}`;
        const precisaReceptora = item.destino?.tipo === 'central'
          && item.dgs?.dg15 === 'positivo'
          && !item.dgs?.receptora;
        const temReceptora = !!item.dgs?.receptora;
        const isEditandoReceptora = editReceptoraId === key;
        return (
          <div key={key} style={{
            borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10,
            opacity: item.oculto ? 0.45 : item.concluido ? 0.75 : 1,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)' }}>
                {item.garanhao || '—'} × {item.eguaDoadora}
                {rotuloEmbriao(item) && (
                  <span style={{ fontSize: 10, color: 'var(--ink-3)', marginLeft: 6 }}>
                    ({rotuloEmbriao(item)})
                  </span>
                )}
                {!item.oculto && ehDuplicado(item) && (
                  <span style={{
                    fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 4, marginLeft: 6,
                    background: '#ffedd5', color: '#c2410c', fontFamily: 'var(--sans)', verticalAlign: 'middle',
                  }}>POSSÍVEL DUPLICADO</span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{
                  fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
                  background: meta.bg, color: meta.ink, textTransform: 'uppercase', letterSpacing: '0.04em',
                }}>{meta.label}</span>
                {updateRegistroReproducao && (
                  item.oculto ? (
                    <button onClick={() => setOculto(item, false)} title="Voltar pra lista" style={{
                      height: 26, padding: '0 8px', borderRadius: 6, border: '1px solid var(--line)',
                      background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer', fontSize: 10, fontWeight: 700,
                      fontFamily: 'var(--sans)',
                    }}>Reexibir</button>
                  ) : (
                    <button onClick={() => setRemovendo(item)} title="Remover da lista" style={{
                      width: 26, height: 26, borderRadius: 6, border: '1px solid var(--line)',
                      background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer',
                      display: 'grid', placeItems: 'center', fontSize: 15, lineHeight: 1,
                    }}>×</button>
                  )
                )}
                {onEditarRegistro && (
                  <button
                    onClick={() => onEditarRegistro(item.regId)}
                    title="Editar registro de coleta"
                    style={{
                      width: 26, height: 26, borderRadius: 6, border: '1px solid var(--line)',
                      background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer',
                      display: 'grid', placeItems: 'center',
                    }}
                  >
                    <Icon name="edit" size={11} />
                  </button>
                )}
              </div>
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 6, lineHeight: 1.5 }}>
              {item.fonte === 'prenhez'
                ? <>IA: {fmtDataBr(item.dataIa) || '—'}</>
                : <>IA: {fmtDataBr(item.dataIa) || '—'} · Coleta: {fmtDataBr(item.dataColeta)}</>
              }
              <br />
              {destinoLabel}
              {temReceptora && item.destino?.tipo === 'central' && (
                <> · Receptora: <strong style={{ color: 'var(--ink-2)' }}>{item.dgs.receptora}</strong></>
              )}
            </div>

            {precisaReceptora && !isEditandoReceptora && (
              <div style={{
                background: '#fef3c7', border: '1px solid #f59e0b',
                padding: '8px 10px', borderRadius: 8, marginBottom: 8,
                display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#78350f',
              }}>
                <Icon name="bell" size={12} />
                <span style={{ flex: 1 }}>D15+: informe a receptora da central</span>
                <button onClick={() => { setEditReceptoraId(key); setReceptoraDraft(''); }} style={{
                  padding: '5px 10px', borderRadius: 6, border: 'none', background: '#f59e0b',
                  color: '#fff', fontSize: 10, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>Informar</button>
              </div>
            )}
            {isEditandoReceptora && (
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <input autoFocus value={receptoraDraft} onChange={e => setReceptoraDraft(e.target.value)}
                  placeholder="Nome da receptora"
                  style={{
                    flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--line)',
                    background: 'var(--bg)', fontSize: 12, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
                  }} />
                <button onClick={() => { setEditReceptoraId(null); setReceptoraDraft(''); }} style={{
                  padding: '7px 10px', borderRadius: 8, border: '1px solid var(--line)',
                  background: 'transparent', color: 'var(--ink-3)', fontSize: 11, cursor: 'pointer',
                }}>Cancelar</button>
                <button onClick={() => salvarReceptora(item)} disabled={!receptoraDraft.trim()} style={{
                  padding: '7px 12px', borderRadius: 8, border: 'none',
                  background: receptoraDraft.trim() ? '#0e7490' : 'var(--line)', color: '#fff',
                  fontSize: 11, fontWeight: 700, cursor: receptoraDraft.trim() ? 'pointer' : 'default',
                }}>Salvar</button>
              </div>
            )}
            {temReceptora && item.destino?.tipo === 'central' && !isEditandoReceptora && (
              <button onClick={() => { setEditReceptoraId(key); setReceptoraDraft(item.dgs.receptora || ''); }} style={{
                padding: '4px 8px', borderRadius: 6, border: '1px dashed var(--line)',
                background: 'transparent', color: 'var(--ink-3)', fontSize: 10, cursor: 'pointer',
                fontFamily: 'var(--sans)', marginBottom: 8,
              }}>Editar receptora</button>
            )}

            {/* Botões de DG — pontos variam por fonte: inovulação tem D12/D15/D25/D45/D60,
                CE tem D15/D45/D60. Grid se ajusta à quantidade. */}
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${item.pontosDg.length}, 1fr)`, gap: 6 }}>
                {item.pontosDg.map(p => {
                  const campo = `dg${p}`;
                  const lbl = `D${p}`;
                  const val = item.dgs?.[campo] || null;
                  const dataPrevista = item.dgAgenda?.[campo] || somarDiasIso(item.dataBaseDg, p);
                  return (
                    <div key={campo} style={{
                      padding: 6, borderRadius: 8, border: '1px solid var(--line)',
                      background: 'var(--bg)',
                    }}>
                      <div style={{ fontSize: 10, color: 'var(--ink-3)', fontWeight: 700, textAlign: 'center', marginBottom: dataPrevista ? 0 : 4 }}>{lbl}</div>
                      {dataPrevista && (
                        <div title={`Previsto para ${fmtDataBr(dataPrevista)}`} style={{
                          fontSize: 9, color: 'var(--ink-3)', opacity: 0.75,
                          textAlign: 'center', marginBottom: 4, fontVariantNumeric: 'tabular-nums',
                        }}>{fmtDiaMes(dataPrevista)}</div>
                      )}
                      <div style={{ display: 'flex', gap: 3 }}>
                        {['positivo', 'negativo'].map(v => (
                          <button key={v} onClick={() => marcarDg(item, campo, v)} style={{
                            flex: 1, padding: '4px 2px', borderRadius: 5, fontSize: 9, fontWeight: 700,
                            border: `1px solid ${val === v ? (v === 'positivo' ? '#15803d' : '#dc2626') : 'var(--line)'}`,
                            background: val === v ? (v === 'positivo' ? '#dcfce7' : '#fee2e2') : 'var(--card)',
                            color: val === v ? (v === 'positivo' ? '#15803d' : '#dc2626') : 'var(--ink-3)',
                            cursor: 'pointer', fontFamily: 'var(--sans)',
                          }}>{v === 'positivo' ? '✓' : '✗'}</button>
                        ))}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        );
      })}

      {aberto && ocultos.length > 0 && (
        <button onClick={() => setMostrarOcultos(v => !v)} style={{
          marginTop: 10, width: '100%', padding: '8px', borderRadius: 8, border: '1px dashed var(--line)',
          background: 'transparent', color: 'var(--ink-3)', fontSize: 11, cursor: 'pointer', fontFamily: 'var(--sans)',
        }}>
          {mostrarOcultos ? 'Esconder removidos' : `Mostrar ${ocultos.length} removido${ocultos.length === 1 ? '' : 's'}`}
        </button>
      )}

      {removendo && (() => {
        const item = removendo;
        const reg = registrosRepro.find(r => r.id === item.regId);
        // Excluir o registro só vale pra inovulação (1 embrião = 1 registro).
        // Coleta/IA guardam o procedimento (e a cobrança) — nesses só oculta.
        const podeExcluir = !!deleteRegistroReproducao && item.fonte === 'inovulacao' && !!reg;
        const fechar = () => setRemovendo(null);
        const btn = (bg, cor, borda) => ({
          width: '100%', padding: '11px', borderRadius: 10, border: borda || 'none', background: bg, color: cor,
          fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)', marginTop: 8, textAlign: 'center',
        });
        return (
          <Modal onClose={fechar}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 19, marginBottom: 4 }}>Remover da lista</div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)', marginBottom: 6 }}>
              {item.garanhao || '—'} × {item.eguaDoadora}
              {rotuloEmbriao(item) ? ` (${rotuloEmbriao(item)})` : ''}
              {item.receptora ? ` · rec. ${item.receptora}` : ''}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 6, lineHeight: 1.5 }}>
              <strong>Ocultar</strong> tira o embrião da lista e dos DGs do kanban. O registro continua no caderno e na fatura; dá pra reexibir depois.
              {podeExcluir && <> <strong>Excluir a inovulação</strong> apaga o registro do caderno — use quando ela foi lançada em dobro (a inovulação também entra na fatura).</>}
            </div>
            <button onClick={() => { setOculto(item, true); fechar(); }} style={btn(CORES_TAB_ATIVA, '#fff')}>
              Ocultar da lista
            </button>
            {podeExcluir && (
              <button onClick={() => {
                if (!window.confirm('Excluir esta inovulação do caderno? Não dá pra desfazer.')) return;
                deleteRegistroReproducao(reg.id);
                fechar();
              }} style={btn('#fef2f2', '#991b1b', '1px solid #fecaca')}>
                Excluir a inovulação do caderno
              </button>
            )}
            <button onClick={fechar} style={btn('var(--card)', 'var(--ink-2)', '1px solid var(--line)')}>Cancelar</button>
          </Modal>
        );
      })()}
    </div>
  );
}


// Monta a mensagem de WhatsApp pra reservar receptora na central.
// Lê quantidade de receptoras do campo ovulacoes do registro IA
// (0 ou vazio = default 1), nome do proprietário via cavalos+props,
// garanhão + data da IA do registro, e data da coleta (dataColetaAgendada
// se setada, senão IA + 9 dias).
function montarMensagemReservaReceptora(aviso, { registros = [], cavalos = [], proprietarios = [] } = {}) {
  const reg = registros.find(r => r.id === aviso.referenciaId);
  if (!reg) return null;
  const dados = reg.dados || {};
  const egua = cavalos.find(c => c.id === reg.eguaId);
  const prop = egua && proprietarios.find(p =>
    p.id === egua.proprietarioId || (egua.proprietarioIds || []).includes(p.id),
  );
  const h = new Date().getHours();
  const saudacao = h < 12 ? 'Bom dia' : (h < 18 ? 'Boa tarde' : 'Boa noite');
  const nOv = Math.max(1, Math.min(3, Number(dados.ovulacoes) || 1));
  const qtd = nOv === 1 ? 'uma receptora' : nOv === 2 ? 'duas receptoras' : 'três receptoras';
  const fmtData = (iso) => {
    if (!iso) return '—';
    const [y, m, d] = String(iso).slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  };
  const dataIA = reg.data;
  const addDiasISO = (iso, n) => {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const dataColeta = dados.dataColetaAgendada || (dataIA ? addDiasISO(dataIA, 9) : '');
  const linhas = [
    `${saudacao}, gostaria de reservar ${qtd}.`,
    `Proprietário: ${prop?.nome || '—'}`,
    `Cruzamento: ${dados.garanhao || '—'} x ${egua?.nome || '—'}`,
    `Data da OV: ${fmtData(dataIA)}`,
    `Data da Coleta: ${fmtData(dataColeta)}`,
  ];
  return linhas.join('\n');
}

function MuralAvisos({ avisos, onResolver, montarMensagemReserva }) {
  const [copiadoId, setCopiadoId] = useState(null);
  const copiar = async (aviso) => {
    if (!montarMensagemReserva) return;
    const msg = montarMensagemReserva(aviso);
    if (!msg) return;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiadoId(aviso.id);
      setTimeout(() => setCopiadoId(null), 1800);
    } catch {
      // Fallback: alert com a mensagem pro usuário copiar manual
      window.prompt('Copie a mensagem:', msg);
    }
  };
  return (
    <div style={{ marginBottom: 16 }}>
      {avisos.map(a => {
        const c = CORES_AVISO[a.tipo] || CORES_AVISO._default;
        const temCopiar = a.tipo === 'reservar_receptora' && montarMensagemReserva;
        const isCopiado = copiadoId === a.id;
        return (
          <div key={a.id} style={{
            background: c.bg, border: `1px solid ${c.border}`,
            borderRadius: 12, padding: '12px 14px', marginBottom: 8,
            display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
          }}>
            <div style={{
              width: 30, height: 30, borderRadius: 30, background: c.chip, color: '#fff',
              display: 'grid', placeItems: 'center', flexShrink: 0,
            }}>
              <Icon name="bell" size={14} />
            </div>
            <div style={{ flex: 1, minWidth: 180, fontSize: 13, color: c.ink, fontWeight: 700, letterSpacing: '0.02em' }}>
              {a.texto}
            </div>
            {temCopiar && (
              <button onClick={() => copiar(a)} style={{
                padding: '8px 12px', borderRadius: 8,
                border: `1px solid ${c.chip}`,
                background: isCopiado ? c.chip : 'transparent',
                color: isCopiado ? '#fff' : c.chip,
                fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
                transition: 'background 0.15s, color 0.15s',
              }}>
                {isCopiado ? '✓ Copiado' : 'Copiar mensagem'}
              </button>
            )}
            <button onClick={() => onResolver(a.id)} style={{
              padding: '8px 12px', borderRadius: 8, border: 'none', background: c.chip, color: '#fff',
              fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>OK</button>
          </div>
        );
      })}
    </div>
  );
}

// Diz se um evento da agenda pode ser remarcado via drag-and-drop.
// Nem todo evento tem data editável simples — ex: vacina/vermifugação
// derivadas de protocolo, exame histórico, procedimento já realizado.
function ehRemarcavelEv(ev) {
  if (!ev) return false;
  if (ev.fonte === 'repro') {
    // 'inducao' saiu do kanban (virou aviso no mural). Resta retorno/coleta.
    return ev.tipoEv === 'retorno' || ev.tipoEv === 'coleta' || ev.tipoEv === 'visita_agendada'
      || (ev.tipoEv === 'embriao_dg' && !ev.cumprido);
  }
  if (ev.fonte === 'vet') {
    return ['anotacao_clinica', 'opg', 'medicao', 'vacinacao'].includes(ev.tipoEv);
  }
  if (ev.fonte === 'assessoria') {
    return ev.tipoEv === 'visita_clinica';
  }
  return false;
}

// Remarca um evento para uma nova data (YYYY-MM-DD). Roteia pro updater
// certo dependendo do tipo. deps = { updateRegistroReproducao, vetBundle,
// updateVisitaClinica }.
async function remarcarEvento(ev, novaData, deps) {
  if (!ev || !novaData || !ehRemarcavelEv(ev)) return false;
  const { updateRegistroReproducao, vetBundle, updateVisitaClinica, updateAgendamentoRepro } = deps;
  if (ev.tipoEv === 'embriao_dg') {
    // Guarda a nova data junto do DG do embrião (dgXX_agendado). O ponto
    // continua o mesmo: DG45 feito no dia 46 é o evento do DG45.
    if (!updateRegistroReproducao || !ev.registro?.id || !ev.campoDg) return false;
    const atualizado = patchDgEmbriao(ev.registro, ev.embriao?.embIdx || 0, { [`${ev.campoDg}_agendado`]: novaData });
    updateRegistroReproducao(ev.registro.id, { dados: atualizado.dados });
    return true;
  }
  if (ev.tipoEv === 'visita_agendada') {
    if (!updateAgendamentoRepro || !ev.registro?.id) return false;
    updateAgendamentoRepro(ev.registro.id, { data: novaData });
    return true;
  }
  if (ev.fonte === 'assessoria' && ev.tipoEv === 'visita_clinica' && updateVisitaClinica) {
    updateVisitaClinica(ev.visita.id, { data: novaData });
    return true;
  }
  if (ev.fonte === 'repro') {
    const r = ev.registro;
    if (!r || !updateRegistroReproducao) return false;
    if (ev.tipoEv === 'retorno') {
      updateRegistroReproducao(r.id, { dataRetorno: novaData });
      return true;
    }
    if (ev.tipoEv === 'coleta') {
      updateRegistroReproducao(r.id, { dados: { ...(r.dados || {}), dataColetaAgendada: novaData } });
      return true;
    }
    if (ev.tipoEv === 'inducao') {
      updateRegistroReproducao(r.id, { dados: { ...(r.dados || {}), dataInducaoOvulacao: novaData } });
      return true;
    }
  }
  if (ev.fonte === 'vet' && vetBundle) {
    const item = ev.extra;
    if (!item?.id) return false;
    if (ev.tipoEv === 'anotacao_clinica' && vetBundle.updateAnotacaoClinica) {
      vetBundle.updateAnotacaoClinica(item.id, { data: novaData });
      return true;
    }
    if (ev.tipoEv === 'opg' && vetBundle.updateOpg) {
      vetBundle.updateOpg(item.id, { data: novaData });
      return true;
    }
    if (ev.tipoEv === 'medicao' && vetBundle.updateMedicao) {
      vetBundle.updateMedicao(item.id, { dataRegistro: novaData });
      return true;
    }
    if (ev.tipoEv === 'vacinacao' && vetBundle.upsertVacinacaoAnimal) {
      vetBundle.upsertVacinacaoAnimal({ ...item, data: novaData });
      return true;
    }
  }
  return false;
}

// Componente de uma box de evento na agenda. Usa addEventListener
// nativo (via useEffect + ref) porque React sintetiza pointer events
// com { passive: true } em certos navegadores, o que impede preventDefault
// de bloquear a UI nativa de iOS (menu de callout / seleção).
function DraggableEvento({
  ev, vet, egua, rotulo, cor,
  canOpen, canDrag, sendoArrastado,
  recentlyDragged, pointerStartedDrag,
  onOpen, onDragStart, pointerStartRef, longPressTimer, dbg,
}) {
  const ref = useRef(null);
  // Guarda os handlers numa ref que atualiza a cada render — isso permite
  // que o useEffect do listener nativo rode UMA VEZ (quando o ref monta),
  // sem precisar re-registrar a cada render do pai. Economiza bastante
  // trabalho porque o Planner re-renderiza muito.
  const handlersRef = useRef({});
  handlersRef.current = { ev, egua, onDragStart, dbg, pointerStartRef, pointerStartedDrag, longPressTimer };

  useEffect(() => {
    const el = ref.current;
    if (!el || !canDrag) return;
    const handleDown = (e) => {
      const h = handlersRef.current;
      h.dbg?.(`DOWN ${h.ev.tipoEv} ${h.egua?.nome || '?'}`);
      h.pointerStartRef.current = { x: e.clientX, y: e.clientY };
      h.pointerStartedDrag.current = false;
      const target = el;
      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      h.longPressTimer.current = setTimeout(() => {
        const hh = handlersRef.current;
        hh.dbg?.('LONGPRESS fired');
        hh.pointerStartedDrag.current = true;
        hh.onDragStart(startX, startY, target, pointerId);
      }, 400);
    };
    el.addEventListener('pointerdown', handleDown, { passive: false });
    return () => el.removeEventListener('pointerdown', handleDown);
  }, [canDrag]);

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      onClick={() => {
        if (recentlyDragged.current || pointerStartedDrag.current) return;
        if (canOpen) onOpen(ev);
      }}
      style={{
        width: '100%', textAlign: 'left', boxSizing: 'border-box',
        cursor: canDrag ? 'grab' : (canOpen ? 'pointer' : 'default'),
        // Boxes de receptora (D0-D9, Inovulação, DG pós-inov) usam tom
        // pastel amarelado pra diferenciar visualmente das visitas e
        // procedimentos normais. Cumprido mantém o cinza padrão.
        background: ev.cumprido
          ? 'var(--soft)'
          : (ev.tipoEv && ev.tipoEv.startsWith('receptora_') ? '#fef9c3' : 'var(--card)'),
        border: '1px solid var(--line)',
        borderLeft: `3px solid ${cor}`,
        borderRadius: 8, padding: '6px 8px', marginTop: 4, color: 'var(--ink)',
        opacity: sendoArrastado ? 0.4 : (ev.cumprido ? 0.7 : 1),
        // 'none' nos boxes dragáveis: o browser não vai interpretar nem
        // cancelar o touch como scroll. Antes tinha 'pan-y' que deixava
        // scroll vertical passar MAS cancelava os pointermove em alguns
        // devices depois do long-press → impossível arrastar.
        // Scroll vertical da home acontece FORA dos boxes (entre eles,
        // nos espaços e áreas sem box). A agenda tem altura ~250px,
        // menos de 1/3 da tela, então sobra bastante área scrollável.
        touchAction: canDrag ? 'none' : 'auto',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        WebkitTapHighlightColor: 'transparent',
        position: 'relative',
      }}
    >
      {/* Check verde no canto quando o evento já foi cumprido (feito hoje) */}
      {ev.cumprido && (
        <div style={{
          position: 'absolute', top: 4, right: 6,
          width: 16, height: 16, borderRadius: 8,
          background: '#16a34a', color: '#fff',
          display: 'grid', placeItems: 'center',
          fontSize: 10, fontWeight: 700, lineHeight: 1,
        }} title="Já registrado hoje">✓</div>
      )}
      <div style={{ fontSize: 10, color: cor, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', paddingRight: ev.cumprido ? 20 : 0 }}>
        {rotulo}
      </div>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 13, color: 'var(--ink)', lineHeight: 1.25, textDecoration: ev.cumprido ? 'line-through' : 'none' }}>
        {ev.fonte === 'assessoria' || ev.fonte === 'genealogico' ? (ev.rotuloHaras || '—') : (
          <>{egua?.nome || 'égua'}<span style={{ color: 'var(--ink-3)', fontFamily: 'var(--sans)', fontSize: 11, fontWeight: 500 }}>{sufixoEvento(ev)}</span></>
        )}
      </div>
      {vet && ev.fonte !== 'vet' && ev.fonte !== 'assessoria' && (
        <div style={{ fontSize: 10, color: vet.cor, fontWeight: 600, marginTop: 1 }}>
          {vet.nome.split(' ')[0]}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Planner — agenda horizontal (atrasados, hoje, amanhã, próximos)
// Cada evento pintado com a cor do vet responsável.
//
// Regra: procedimento passado JÁ REGISTRADO não é evento — foi
// concluído. Só é evento (pendente/atrasado) o que foi programado
// via dataRetorno ou dados.dataColetaAgendada, e ainda não foi
// "cumprido" por um registro subsequente da mesma égua.
//
// Drag-and-drop: long-press 400ms em um evento remarcável "pega"
// a box; arrastar sobre outro bucket destaca; soltar remarca.
// Perto da borda direita durante drag, auto-scroll + aparecem
// mais dias (até ~60 dias à frente).
// ─────────────────────────────────────────────────────────────
function Planner({
  registros, eguasRepro, eguasReproLookup = null, vetsExternos, onSelectEvento,
  vetBundle = null, updateRegistroReproducao = null,
  // Visitas de assessoria clínica (opcional — se não vier, não mostra)
  visitasClinicas = [], contratosAssessoria = [], proprietarios = [], locaisRepro = [],
  updateVisitaClinica = null, onSelectVisitaClinica = null,
  insumos = [],
  genealogicosRepro = [],
  agendamentos = [], updateAgendamentoRepro = null,
}) {
  // Pra achar nome da égua, usa lookup completo (não filtrado por local)
  // senão quando filtra haras os eventos de outras éguas ficam sem nome.
  const eguasLookup = eguasReproLookup || eguasRepro;
  const hoje = new Date().toLocaleDateString('sv-SE');

  const eventosBase = eventosPendentes(registros, hoje);
  // Eventos virtuais de receptora: D0-D9 pós-ovulação + DGs pós-inovulação
  const eventosReceptora = eventosReceptorasAtivas(registros, hoje, eguasLookup, insumos);
  // Inspeções agendadas (ABCCH): 1 evento por processo genealógico
  // com inspecaoAgendadaData preenchida e inspeção ainda não feita.
  const eventosInspecao = (genealogicosRepro || [])
    .filter(g => g.inspecaoAgendadaData && !g.inspecaoFeita)
    .map(g => ({
      id: `insp_${g.id}`,
      tipoEv: 'inspecao',
      dataEv: g.inspecaoAgendadaData,
      eguaId: null, // potro não é égua cadastrada
      vetId: null,
      tipo: 'inspecao',
      fonte: 'genealogico',
      cumprido: false,
      genealogico: g,
      rotuloHaras: g.nomePotro || `${g.garanhaoNome || '—'} × ${g.eguaDoadoraNome || '—'}`,
    }));
  // Se vetBundle fornecido, adiciona eventos vet SEM filtrar por
  // "cumprido" (não faz sentido). Filtra os que caem em [hoje-30d, +30d]
  // pra não poluir a agenda horizontal.
  const eventosAgenda = eventosVisitasAgendadas(agendamentos, registros, hoje);
  // DGs dos embriões (CE / prenhez na matriz / inovulação fora do fluxo
  // da receptora), com as datas da lista "Embriões" da home.
  const eventosDg = eventosDgEmbrioes(registros, eguasLookup, hoje);
  let eventos = [...eventosBase, ...eventosReceptora, ...eventosInspecao, ...eventosAgenda, ...eventosDg];
  if (vetBundle) {
    const eguasIds = new Set((eguasRepro || []).map(c => c.id));
    const janelaIni = addDias(hoje, -30);
    const janelaFim = addDias(hoje, 30);
    const evsVet = eventosVetTodos({
      procedimentos: (vetBundle.procedimentos || []).filter(p => eguasIds.has(p.cavaloId)),
      anotacoesClinicas: (vetBundle.anotacoesClinicas || []).filter(a => eguasIds.has(a.cavaloId)),
      vacinacoesAnimais: (vetBundle.vacinacoesAnimais || []).filter(v => eguasIds.has(v.cavaloId)),
      vermifugacoesAnimais: (vetBundle.vermifugacoesAnimais || []).filter(v => eguasIds.has(v.cavaloId)),
      exames: (vetBundle.exames || []).filter(e => eguasIds.has(e.cavaloId)),
      medicoes: (vetBundle.medicoes || []).filter(m => eguasIds.has(m.cavaloId)),
      emergencias: (vetBundle.emergencias || []).filter(em => eguasIds.has(em.cavaloId)),
      opgs: (vetBundle.opgs || []).filter(o => eguasIds.has(o.cavaloId)),
    }).filter(ev => ev.dataEv >= janelaIni && ev.dataEv <= janelaFim);
    eventos = eventos.concat(evsVet);
  }

  // Visitas clínicas agendadas/em andamento (rascunho) + as finalizadas
  // de hoje (viram cumprido=true no bucket Hoje).
  for (const v of visitasClinicas) {
    const ehHoje = v.data === hoje;
    const estaRascunho = v.status === 'rascunho';
    const incluir = estaRascunho || (v.status === 'finalizada' && ehHoje);
    if (!incluir) continue;
    const contrato = contratosAssessoria.find(c => c.id === v.contratoId);
    eventos.push({
      id: 'vc_' + v.id,
      dataEv: v.data,
      eguaId: null,
      vetId: (v.vetsParticipantes || [])[0] || null,
      tipoEv: 'visita_clinica',
      tipo: 'visita_clinica',
      fonte: 'assessoria',
      visita: v,
      contrato,
      cumprido: v.status === 'finalizada',
      rotuloHaras: nomeContratoCurto(contrato, proprietarios, locaisRepro),
    });
  }

  // Agrupa por chave (atrasado | hoje | dataISO)
  const buckets = new Map();
  const key = (dataEv) => {
    if (dataEv < hoje) return 'atrasado';
    if (dataEv === hoje) return 'hoje';
    return dataEv;
  };
  for (const ev of eventos) {
    const k = key(ev.dataEv);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(ev);
  }

  // Constrói lista ordenada: atrasado (só se houver eventos),
  // hoje, próximos N dias. Quando não há atrasado, "Hoje" fica em
  // primeiro pra dominar o centro visual. extraDays cresce quando o
  // usuário arrasta pra borda direita e scroll chega perto do fim.
  const [extraDays, setExtraDays] = useState(0);
  const diasAFrente = Math.min(60, 7 + extraDays);
  const proximos = [];
  for (let i = 1; i <= diasAFrente; i++) proximos.push(addDias(hoje, i));
  const temAtrasado = (buckets.get('atrasado') || []).length > 0;
  // Datas com evento além do horizonte visível também ganham coluna. Sem
  // isso, um evento marcado pra 25/45/60 dias existe no bucket e nunca é
  // renderizado — era o caso dos DGs longos das receptoras, que pareciam
  // "não agendados" quando na verdade só não tinham coluna.
  const dentroDoHorizonte = new Set(proximos);
  const alemDoHorizonte = [...buckets.keys()]
    .filter(k => k !== 'atrasado' && k !== 'hoje' && !dentroDoHorizonte.has(k))
    .sort();
  const ordem = temAtrasado
    ? ['atrasado', 'hoje', ...proximos, ...alemDoHorizonte]
    : ['hoje', ...proximos, ...alemDoHorizonte];

  const labelBucket = (k) => {
    if (k === 'atrasado') return 'Atrasado';
    if (k === 'hoje') return 'Hoje';
    if (k === addDias(hoje, 1)) return 'Amanhã';
    return fmtDataBrCurto(k);
  };

  const semNada = eventos.length === 0;

  // ── Drag state ─────────────────────────────────────────────
  // draggingEv: evento sendo arrastado (apenas remarcáveis)
  // dropTarget: key do bucket destino (atrasado | hoje | ISO)
  // ghostPos: { x, y } pra posicionar o ghost que segue o cursor
  const [draggingEv, setDraggingEv] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [ghostPos, setGhostPos] = useState({ x: 0, y: 0 });
  const scrollRef = useRef(null);
  const autoScrollRef = useRef(0);
  const longPressTimer = useRef(null);
  const pointerStartRef = useRef({ x: 0, y: 0 });
  const pointerStartedDrag = useRef(false);
  // Flag que fica true por 350ms após drag terminar — pra bloquear o
  // click sintético que iOS/mobile dispara depois do pointerup e evitar
  // abrir o modal do detalhe quando o usuário quis só remarcar.
  const recentlyDragged = useRef(false);
  // DEBUG: painel visual pra diagnosticar long-press em mobile.
  // Habilitar adicionando ?debug=1 na URL (ou ?debug=1 em qualquer lugar
  // da query). Funciona em desktop e PWA.
  const dbgEnabled = typeof window !== 'undefined'
    && (window.location?.search?.includes('debug=1') || window.localStorage?.getItem('plannerDbg') === '1');
  const [dbgLog, setDbgLog] = useState([]);
  const dbg = (msg) => {
    if (!dbgEnabled) return;
    setDbgLog(prev => [`${new Date().toISOString().slice(11, 19)} ${msg}`, ...prev].slice(0, 10));
  };

  // Loop de auto-scroll: enquanto autoScrollRef != 0, aplica ao scroll.
  // Também estende o range de dias quando chega perto do fim.
  useEffect(() => {
    if (!draggingEv) return;
    let raf;
    const tick = () => {
      const dir = autoScrollRef.current;
      if (dir !== 0 && scrollRef.current) {
        const el = scrollRef.current;
        el.scrollLeft += dir * 10;
        // Perto do fim scrollável? Pede mais dias (até o máx 60).
        const perto = el.scrollWidth - (el.scrollLeft + el.clientWidth) < 100;
        if (dir > 0 && perto && diasAFrente < 60) {
          setExtraDays(d => Math.min(53, d + 1));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [draggingEv, diasAFrente]);

  const bucketKeyAt = (x, y) => {
    // Descobre em qual bucket o pointer está. Procura pelo data-bucket-key
    // mais próximo via elementFromPoint.
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const bucket = el.closest('[data-bucket-key]');
    return bucket ? bucket.getAttribute('data-bucket-key') : null;
  };

  // Listeners nativos no container pra pointermove/up (preventDefault no
  // move funciona bem). Guardamos TUDO que o handler precisa num ref —
  // isso permite o useEffect rodar UMA VEZ ao montar, sem re-registrar
  // listener a cada render. Antes, deps incluíam vetBundle (objeto novo
  // sempre) e re-registrava milhares de vezes.
  const planerHandlersRef = useRef({});
  planerHandlersRef.current = {
    draggingEv, dropTarget, hoje,
    updateRegistroReproducao, vetBundle, updateVisitaClinica, updateAgendamentoRepro,
    setGhostPos, setDropTarget, setDraggingEv,
    dbg,
  };
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onMove = (e) => {
      const h = planerHandlersRef.current;
      if (!pointerStartedDrag.current && !h.draggingEv) {
        const dx = e.clientX - pointerStartRef.current.x;
        const dy = e.clientY - pointerStartRef.current.y;
        if (Math.hypot(dx, dy) > 10 && longPressTimer.current) {
          h.dbg?.(`CANCEL (move ${Math.hypot(dx, dy).toFixed(0)}px antes do longpress)`);
          clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
        return;
      }
      e.preventDefault();
      h.setGhostPos({ x: e.clientX, y: e.clientY });
      const alvo = bucketKeyAt(e.clientX, e.clientY);
      h.setDropTarget(alvo);
      if (scrollRef.current) {
        const rect = scrollRef.current.getBoundingClientRect();
        const EDGE = 60;
        if (e.clientX > rect.right - EDGE) autoScrollRef.current = 1;
        else if (e.clientX < rect.left + EDGE) autoScrollRef.current = -1;
        else autoScrollRef.current = 0;
      }
    };
    const onUp = (e) => {
      const h = planerHandlersRef.current;
      if (longPressTimer.current) {
        clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
      }
      autoScrollRef.current = 0;
      if (!pointerStartedDrag.current) return;
      pointerStartedDrag.current = false;
      recentlyDragged.current = true;
      setTimeout(() => { recentlyDragged.current = false; }, 350);
      e?.preventDefault?.();
      const evCap = h.draggingEv;
      const alvo = h.dropTarget;
      h.setDraggingEv(null);
      h.setDropTarget(null);
      if (evCap && alvo && alvo !== 'atrasado') {
        const novaData = alvo === 'hoje' ? h.hoje : alvo;
        if (novaData !== evCap.dataEv) {
          remarcarEvento(evCap, novaData, {
            updateRegistroReproducao: h.updateRegistroReproducao,
            vetBundle: h.vetBundle,
            updateVisitaClinica: h.updateVisitaClinica,
            updateAgendamentoRepro: h.updateAgendamentoRepro,
          });
        }
      }
    };
    el.addEventListener('pointermove', onMove, { passive: false });
    el.addEventListener('pointerup', onUp, { passive: false });
    el.addEventListener('pointercancel', onUp, { passive: false });
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    // Deps vazias — handler sempre lê planerHandlersRef.current atualizado.
  }, []);

  // Garante que o drag é liberado se o componente desmontar no meio.
  // Antes, trocar de tela com drag ativo deixava pointer capture preso
  // e o bottom nav parava de responder até reload.
  useEffect(() => () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    autoScrollRef.current = 0;
    pointerStartedDrag.current = false;
  }, []);

  // Ghost: réplica visual pequena do evento que segue o cursor.
  const ghostVet = draggingEv ? vetsExternos.find(v => v.id === draggingEv.vetId) : null;
  const ghostEgua = draggingEv ? eguasLookup.find(e => e.id === draggingEv.eguaId) : null;
  const ghostCor = draggingEv ? corEventoAmpliado(draggingEv, ghostVet) : null;

  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
      padding: '12px 4px 14px', marginBottom: 12,
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px 8px',
        borderBottom: '1px solid var(--line-soft, var(--line))', marginBottom: 8,
      }}>
        <Icon name="calendar" size={14} color="var(--ink-3)" />
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>Agenda</div>
        {draggingEv && (
          <div style={{ fontSize: 10, color: '#6b21a8', marginLeft: 'auto', fontWeight: 600 }}>
            Arraste até o dia · solte pra remarcar
          </div>
        )}
      </div>

      {semNada ? (
        <div style={{ padding: '12px 14px', color: 'var(--ink-3)', fontSize: 12 }}>
          Sem eventos agendados.
        </div>
      ) : (
        <div
          ref={scrollRef}
          style={{
            display: 'flex', overflowX: 'auto', gap: 8, padding: '2px 12px 4px',
            // Scroll snap atrapalha quando a lista cresce dinamicamente no drag.
            scrollSnapType: draggingEv ? 'none' : 'x mandatory',
            // 'auto' permite scroll vertical passar (quando user puxa a
            // página pra cima/baixo com dedo sobre a agenda). Durante o
            // drag ativo, bloqueia tudo pra não brigar com o auto-scroll.
            touchAction: draggingEv ? 'none' : 'auto',
          }}
        >
          {ordem.map(k => {
            const evs = buckets.get(k) || [];
            const destaque = (k === 'atrasado' && evs.length > 0) || k === 'hoje';
            const isDropTarget = draggingEv && dropTarget === k && k !== 'atrasado';
            return (
              <div
                key={k}
                data-bucket-key={k}
                style={{
                  flex: '0 0 200px', minWidth: 200, scrollSnapAlign: 'start',
                  background: isDropTarget
                    ? '#dcfce7'
                    : (destaque ? (k === 'atrasado' ? '#fee2e2' : '#f5e8ff') : 'var(--bg)'),
                  border: `${isDropTarget ? 2 : 1}px solid ${
                    isDropTarget
                      ? '#16a34a'
                      : (destaque ? (k === 'atrasado' ? '#fecaca' : '#e9d5ff') : 'var(--line)')
                  }`,
                  borderRadius: 12, padding: '10px 10px',
                  transition: 'background 0.15s, border-color 0.15s',
                }}
              >
                <div style={{
                  fontSize: 10, color: destaque ? (k === 'atrasado' ? '#991b1b' : '#6b21a8') : 'var(--ink-3)',
                  textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, marginBottom: 6,
                }}>
                  {labelBucket(k)} {evs.length > 0 && <span style={{ opacity: 0.7 }}>· {evs.length}</span>}
                </div>
                {evs.length === 0 && (
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', padding: '4px 0' }}>—</div>
                )}
                {/* Ordena: pendentes (!cumprido) primeiro, cumpridos
                    (com check) no final. Dentro de cada grupo mantém a
                    ordem natural que já vinha. */}
                {[...evs].sort((a, b) => Number(!!a.cumprido) - Number(!!b.cumprido)).map((ev, i) => {
                  const vet = vetsExternos.find(v => v.id === ev.vetId);
                  const egua = eguasLookup.find(e => e.id === ev.eguaId);
                  const rotulo = rotuloEventoAmpliado(ev);
                  const cor = corEventoAmpliado(ev, vet);
                  // Clique: assessoria abre via callback próprio; outros usam onSelectEvento
                  const abrir = ev.fonte === 'assessoria' ? onSelectVisitaClinica : onSelectEvento;
                  const canOpen = ev.fonte !== 'vet' && !!abrir;
                  // Cumprido não precisa remarcar (já foi feito)
                  const canDrag = ehRemarcavelEv(ev) && !ev.cumprido;
                  const sendoArrastado = draggingEv && draggingEv.id === ev.id;
                  return (
                    <DraggableEvento
                      key={ev.id || i}
                      ev={ev} vet={vet} egua={egua} rotulo={rotulo} cor={cor}
                      canOpen={canOpen} canDrag={canDrag}
                      sendoArrastado={sendoArrastado}
                      recentlyDragged={recentlyDragged}
                      pointerStartedDrag={pointerStartedDrag}
                      onOpen={abrir}
                      onDragStart={(startX, startY, target, pointerId) => {
                        dbg(`DRAG start ${ev.tipoEv}`);
                        setDraggingEv(ev);
                        setGhostPos({ x: startX, y: startY });
                        try { navigator.vibrate?.(10); } catch {}
                        try { target.setPointerCapture?.(pointerId); dbg('capture OK'); } catch (err) { dbg('capture FAIL'); }
                      }}
                      pointerStartRef={pointerStartRef}
                      longPressTimer={longPressTimer}
                      dbg={dbg}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* Ghost visual que segue o cursor durante drag */}
      {draggingEv && (
        <div style={{
          position: 'fixed', left: ghostPos.x + 12, top: ghostPos.y - 10,
          pointerEvents: 'none', zIndex: 9999,
          background: 'var(--card)', border: '1px solid var(--line)',
          borderLeft: `3px solid ${ghostCor}`,
          borderRadius: 8, padding: '6px 10px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          fontFamily: 'var(--sans)', fontSize: 12, color: 'var(--ink)',
          maxWidth: 220, transform: 'rotate(-2deg)',
        }}>
          <div style={{ fontSize: 10, color: ghostCor, fontWeight: 700, textTransform: 'uppercase' }}>
            {rotuloEventoAmpliado(draggingEv)}
          </div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 13 }}>{ghostEgua?.nome || 'égua'}</div>
        </div>
      )}

      {/* Painel debug — habilitar com localStorage.setItem('plannerDbg','1') + reload */}
      {dbgEnabled && (
        <div style={{
          position: 'fixed', bottom: 10, right: 10, zIndex: 10000,
          background: 'rgba(0,0,0,0.85)', color: '#0f0', padding: '8px 10px',
          borderRadius: 8, fontFamily: 'monospace', fontSize: 10,
          maxWidth: 280, maxHeight: 220, overflowY: 'auto',
          pointerEvents: 'auto',
        }}>
          <div style={{ color: '#ff0', fontWeight: 700, marginBottom: 4 }}>
            DBG · drag:{draggingEv ? 'ON' : 'off'} · drop:{dropTarget || '—'}
          </div>
          {dbgLog.length === 0 && <div style={{ opacity: 0.5 }}>(toque uma box…)</div>}
          {dbgLog.map((l, i) => <div key={i}>{l}</div>)}
          <button onClick={() => { setDbgLog([]); }} style={{
            marginTop: 4, background: '#333', color: '#fff', border: 'none',
            padding: '2px 6px', borderRadius: 4, fontSize: 10, cursor: 'pointer',
          }}>limpar</button>
        </div>
      )}
    </div>
  );
}

function eventoBase(r) {
  return { id: r.id, eguaId: r.eguaId, vetId: r.vetId, tipo: r.tipo, registro: r };
}

// Um retorno agendado (registro.dataRetorno) é considerado "cumprido"
// quando existe QUALQUER outro registro da mesma égua com data >= a
// data de retorno. A ideia: se o vet voltou pra atender e registrou
// algo, o retorno virou realidade. Se ele passou da data e não
// registrou nada, o evento está atrasado.
function retornoCumprido(reg, todosRegistros) {
  if (!reg.dataRetorno) return true;
  return (todosRegistros || []).some(other =>
    other.id !== reg.id
    && other.eguaId === reg.eguaId
    && (other.workspaceId || 'haras') === (reg.workspaceId || 'haras')
    && other.data && other.data >= reg.dataRetorno,
  );
}

// Coleta agendada (dados.dataColetaAgendada em IA→transferencia) é
// cumprida quando existe um TE (transferencia_embriao) da mesma égua
// com data >= a data agendada.
function coletaCumprida(reg, todosRegistros) {
  const dataAg = reg.dados?.dataColetaAgendada;
  if (!dataAg) return true;
  return (todosRegistros || []).some(other =>
    other.tipo === 'transferencia_embriao'
    && other.eguaId === reg.eguaId
    && (other.workspaceId || 'haras') === (reg.workspaceId || 'haras')
    && other.data && other.data >= dataAg,
  );
}
// Indução de ovulação agendada (CF): cumprida quando existe outro
// registro da mesma égua com data >= à data da indução.
function inducaoCumprida(reg, todosRegistros) {
  const dataAg = reg.dados?.dataInducaoOvulacao;
  if (!dataAg) return true;
  return (todosRegistros || []).some(other =>
    other.id !== reg.id
    && other.eguaId === reg.eguaId
    && (other.workspaceId || 'haras') === (reg.workspaceId || 'haras')
    && other.data && other.data >= dataAg,
  );
}

// Cores por tipo de fonte vet (usadas no calendário/planner)
const VET_TIPO_META = {
  procedimento_vet: { label: 'Procedimento', short: 'Proc', cor: '#0e7490', bg: '#cffafe' },
  anotacao_clinica: { label: 'Anotação clínica', short: 'Anot', cor: '#0284c7', bg: '#e0f2fe' },
  vacinacao:        { label: 'Vacinação', short: 'Vac', cor: '#0f766e', bg: '#ccfbf1' },
  vermifugacao:     { label: 'Vermifugação', short: 'Verm', cor: '#15803d', bg: '#dcfce7' },
  exame:            { label: 'Exame', short: 'Exm', cor: '#7c3aed', bg: '#ede9fe' },
  medicao:          { label: 'Medição', short: 'Med', cor: '#4b5563', bg: '#f3f4f6' },
  emergencia:       { label: 'Emergência', short: 'Emg', cor: '#dc2626', bg: '#fee2e2' },
  opg:              { label: 'OPG', short: 'OPG', cor: '#166534', bg: '#dcfce7' },
};

// Agrega eventos veterinários (passados + programados) em uma lista
// unificada. Cada evento tem { id, dataEv, eguaId, vetId, tipoEv,
// fonte, extra } — mesmo formato usado pelo Planner/Calendário.
// Aplica-se a QUALQUER conjunto de dados (repro ou haras).
function eventosVetTodos({
  registros = [], // reproducao_registros
  procedimentos = [],
  anotacoesClinicas = [],
  vacinacoesAnimais = [],
  vermifugacoesAnimais = [],
  exames = [],
  medicoes = [],
  emergencias = [],
  opgs = [],
  filtroWorkspace = null, // null|'repro'|'haras' — filtra registros repro por workspace
} = {}) {
  const out = [];
  const push = (o) => { if (o.dataEv) out.push(o); };

  // 1) Registros de reprodução — 4 variantes de evento
  for (const r of (registros || [])) {
    if (filtroWorkspace && (r.workspaceId || 'haras') !== filtroWorkspace) continue;
    const dados = r.dados || {};
    if (r.data) push({ id: r.id + ':p', dataEv: r.data, eguaId: r.eguaId, vetId: r.vetId, tipoEv: 'procedimento', tipo: r.tipo, registro: r, fonte: 'repro' });
    if (r.dataRetorno) push({ id: r.id + ':r', dataEv: r.dataRetorno, eguaId: r.eguaId, vetId: r.vetId, tipoEv: 'retorno', tipo: r.tipo, registro: r, fonte: 'repro' });
    if (dados.dataColetaAgendada) push({ id: r.id + ':c', dataEv: dados.dataColetaAgendada, eguaId: r.eguaId, vetId: r.vetId, tipoEv: 'coleta', tipo: r.tipo, registro: r, fonte: 'repro' });
    if (dados.dataInducaoOvulacao) push({ id: r.id + ':i', dataEv: dados.dataInducaoOvulacao, hora: dados.horaInducaoOvulacao, eguaId: r.eguaId, vetId: r.vetId, tipoEv: 'inducao', tipo: r.tipo, registro: r, fonte: 'repro' });
  }
  // 2) Procedimentos vet
  for (const p of (procedimentos || [])) {
    push({ id: 'proc_' + p.id, dataEv: p.data, eguaId: p.cavaloId, tipoEv: 'procedimento_vet', extra: p, fonte: 'vet' });
  }
  // 3) Anotações clínicas
  for (const a of (anotacoesClinicas || [])) {
    push({ id: 'anot_' + a.id, dataEv: a.data, eguaId: a.cavaloId, tipoEv: 'anotacao_clinica', extra: a, fonte: 'vet' });
  }
  // 4) Vacinações aplicadas
  for (const v of (vacinacoesAnimais || [])) {
    push({ id: 'vac_' + (v.id || `${v.cavaloId}_${v.data}`), dataEv: v.data, eguaId: v.cavaloId, tipoEv: 'vacinacao', extra: v, fonte: 'vet' });
  }
  // 5) Vermifugações aplicadas
  for (const v of (vermifugacoesAnimais || [])) {
    push({ id: 'verm_' + (v.id || `${v.cavaloId}_${v.data}`), dataEv: v.data, eguaId: v.cavaloId, tipoEv: 'vermifugacao', extra: v, fonte: 'vet' });
  }
  // 6) Exames complementares
  for (const e of (exames || [])) {
    push({ id: 'ex_' + e.id, dataEv: e.data, eguaId: e.cavaloId, tipoEv: 'exame', extra: e, fonte: 'vet' });
  }
  // 7) Medições (desenvolvimento)
  for (const m of (medicoes || [])) {
    push({ id: 'med_' + m.id, dataEv: m.dataRegistro, eguaId: m.cavaloId, tipoEv: 'medicao', extra: m, fonte: 'vet' });
  }
  // 8) OPGs
  for (const o of (opgs || [])) {
    push({ id: 'opg_' + o.id, dataEv: o.data, eguaId: o.cavaloId, tipoEv: 'opg', extra: o, fonte: 'vet' });
  }
  // 9) Emergências (usa data de abertura)
  for (const em of (emergencias || [])) {
    const d = em.dataAbertura || em.data;
    if (d) push({ id: 'emg_' + em.id, dataEv: d, eguaId: em.cavaloId, tipoEv: 'emergencia', extra: em, fonte: 'vet' });
  }
  return out;
}

function rotuloEventoAmpliado(ev) {
  if (ev.fonte === 'vet') return (VET_TIPO_META[ev.tipoEv]?.short) || '—';
  if (ev.fonte === 'assessoria') return 'Visita';
  return rotuloEvento(ev);
}
function corEventoAmpliado(ev, vet) {
  if (ev.fonte === 'vet') return VET_TIPO_META[ev.tipoEv]?.cor || 'var(--ink-3)';
  if (ev.fonte === 'assessoria') return '#7c2d8c';
  return vet?.cor || CORES_TAB_ATIVA;
}

// Nome curto do contrato pra mostrar no card da agenda.
function nomeContratoCurto(c, proprietarios = [], locais = []) {
  if (!c) return 'Visita';
  if (c.nomeApelido) return c.nomeApelido;
  const local = locais.find(l => l.id === c.localId);
  if (local) return local.nome;
  const prop = proprietarios.find(p => p.id === c.proprietarioId);
  return prop?.nome || 'Visita';
}

// Retorna a lista de eventos que ainda estão pendentes (agendados
// futuros ou atrasados). NÃO inclui procedimentos passados já
// registrados — esses são história, não agenda.
// Eventos virtuais D0-D9 das receptoras pós-ovulação, pra alimentar o
// kanban/planner. Regras de visibilidade (acordadas com a usuária):
//  - Mostra do D0 ao D9 após ovulação registrada (CF.ovulou + dataOvulacao)
//  - Some do dia seguinte à inovulação (aparece como 'inovulação' no dia)
//  - Some do dia que foi registrado Ciosin num CF (aborta o ciclo)
// Insumos é opcional (vazio = não detecta Ciosin, mantém kanban rolando).
// Também gera eventos de DG pós-inovulação (D12/D15/D25/D45/D60 contados
// da ovulação) — primeiro DG não cumprido vira card do kanban.
function eventosReceptorasAtivas(registros, hoje, cavalos = [], insumos = []) {
  const out = [];
  // IDs dos insumos Ciosin no catálogo (abortam ciclo)
  const ciosinIds = new Set(
    (insumos || []).filter(i => CIOSIN_REGEX.test(i.nome || '')).map(i => i.id),
  );
  // Agrupa por égua
  const porEgua = new Map();
  for (const r of (registros || [])) {
    if (!r.eguaId) continue;
    if (!porEgua.has(r.eguaId)) porEgua.set(r.eguaId, []);
    porEgua.get(r.eguaId).push(r);
  }
  const addDiasLocal = (iso, n) => {
    const d = new Date(iso + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return d.toLocaleDateString('sv-SE');
  };
  const diffDias = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
  for (const [eguaId, regs] of porEgua.entries()) {
    const egua = cavalos.find(c => c.id === eguaId);
    if (!ehReceptora(egua)) continue;
    // Última ovulação da receptora
    const ovs = regs
      .filter(r => r.tipo === 'controle_folicular' && r.dados?.ovulou && r.dados?.dataOvulacao)
      .sort((a, b) => (b.dados.dataOvulacao || '').localeCompare(a.dados.dataOvulacao || ''));
    if (ovs.length === 0) continue;
    const ov = ovs[0];
    const dataOv = ov.dados.dataOvulacao;
    // Inovulação depois da ovulação?
    const inov = regs
      .filter(r => r.tipo === 'inovulacao_embriao' && r.data && r.data >= dataOv)
      .sort((a, b) => (a.data || '').localeCompare(b.data || ''))[0];
    // CF com Ciosin depois da ovulação (reset do ciclo)
    const cfCiosin = regs
      .filter(r => r.tipo === 'controle_folicular' && r.data && r.data > dataOv
        && (r.insumosUsados || []).some(u => ciosinIds.has(u.insumoId)))
      .sort((a, b) => (a.data || '').localeCompare(b.data || ''))[0];
    // Determina o limite de visibilidade: cedo entre inov+1 e ciosin
    let limiteFim = null;
    if (inov) limiteFim = inov.data; // último dia visível = dia da inovulação (depois some)
    if (cfCiosin && (!limiteFim || cfCiosin.data < limiteFim)) limiteFim = addDiasLocal(cfCiosin.data, -1); // ciosin encerra imediatamente
    // DGs pós-inovulação (D12/D15/D25/D45/D60) saem de eventosDgEmbrioes,
    // a partir da lista "Embriões" da home — mesma data, mesmo estado.
    // D0 a D9 (contados da ovulação) — enquanto não houver inov/ciosin
    for (let d = 0; d <= 9; d++) {
      const dataD = addDiasLocal(dataOv, d);
      // Só mostra do dia de hoje em diante (passado = não é pendente)
      if (dataD < hoje) continue;
      if (limiteFim && dataD > limiteFim) continue;
      // Se existe inovulação exatamente nesse dia, mostra como 'inovulação'
      // (não como receptora D{N})
      if (inov && inov.data === dataD) {
        out.push({
          id: `${inov.id}:inov`,
          tipoEv: 'receptora_inovulacao',
          dataEv: dataD, eguaId, vetId: inov.vetId,
          tipo: 'inovulacao_embriao', fonte: 'repro',
          registro: inov, cumprido: true,
          dLabel: `D${diffDias(dataOv, dataD)}`,
        });
        continue;
      }
      // Card virtual "receptora D{N}" — não há registro associado
      out.push({
        id: `rc_d_${eguaId}_${dataD}`,
        tipoEv: 'receptora_d',
        dataEv: dataD, eguaId, vetId: ov.vetId,
        tipo: 'controle_folicular', fonte: 'repro',
        registro: ov,
        cumprido: false,
        dLabel: `D${d}`,
      });
    }
  }
  return out;
}

function eventosPendentes(registros, hoje) {
  const out = [];
  // Os chamadores já passam a lista do workspace certo (Repro Team ou
  // haras). Antes só aceitava 'repro' e a agenda do haras ficava vazia.
  // Eventos cumpridos continuam ocultos no passado/futuro, mas os
  // cumpridos de HOJE entram com flag cumprido:true pra UI mostrar
  // separados (com check, embaixo da coluna) — ajuda o vet a ver num
  // relance "o que já fiz hoje × o que ainda falta".
  // Pra deduplicar retorno/coleta vs procedimento HOJE: se o vet clicou
  // num retorno/coleta hoje e já registrou algo pra essa égua hoje, não
  // mostra os eventos duplicados — fica só o procedimento novo (que tem
  // o tipo correto, ex: CF/IA/TE).
  const eguasComProcHoje = new Set();
  for (const r of (registros || [])) {
    if (r.data === hoje) eguasComProcHoje.add(r.eguaId);
  }

  for (const r of (registros || [])) {
    const dados = r.dados || {};
    // Procedimento agendado no futuro (ou hoje). Se é hoje, considera
    // cumprido (foi registrado hoje = feito).
    if (r.data && r.data >= hoje) {
      out.push({ ...eventoBase(r), tipoEv: 'procedimento', dataEv: r.data, fonte: 'repro', cumprido: r.data === hoje });
    }
    if (r.dataRetorno) {
      const cumprido = retornoCumprido(r, registros);
      // Oculta retorno de hoje se já tem procedimento novo pra mesma
      // égua hoje — evita box duplicado riscado + novo.
      const dupHoje = r.dataRetorno === hoje && eguasComProcHoje.has(r.eguaId);
      if (!cumprido && !dupHoje) {
        out.push({ ...eventoBase(r), tipoEv: 'retorno', dataEv: r.dataRetorno, fonte: 'repro', cumprido });
      } else if (r.dataRetorno === hoje && !dupHoje) {
        out.push({ ...eventoBase(r), tipoEv: 'retorno', dataEv: r.dataRetorno, fonte: 'repro', cumprido });
      }
    }
    if (dados.dataColetaAgendada) {
      const cumprido = coletaCumprida(r, registros);
      const dupHoje = dados.dataColetaAgendada === hoje && eguasComProcHoje.has(r.eguaId);
      if (!cumprido && !dupHoje) {
        out.push({ ...eventoBase(r), tipoEv: 'coleta', dataEv: dados.dataColetaAgendada, fonte: 'repro', cumprido });
      } else if (dados.dataColetaAgendada === hoje && !dupHoje) {
        out.push({ ...eventoBase(r), tipoEv: 'coleta', dataEv: dados.dataColetaAgendada, fonte: 'repro', cumprido });
      }
    }
    // Indução de ovulação não é mais evento no kanban — vira aviso
    // próprio no mural (gerado em gerarAvisosInducao em app.jsx).
  }
  return out;
}

function rotuloEvento(ev) {
  if (ev.tipoEv === 'retorno') return 'Retorno';
  if (ev.tipoEv === 'coleta') return 'Coleta';
  if (ev.tipoEv === 'inducao') return ev.hora ? `Induzir ${ev.hora}` : 'Induzir';
  if (ev.tipoEv === 'receptora_d') return ev.dLabel || 'D';
  if (ev.tipoEv === 'receptora_inovulacao') return 'Inovulação';
  if (ev.tipoEv && ev.tipoEv.startsWith('receptora_dg')) return `DG${ev.dgPonto}`;
  if (ev.tipoEv === 'embriao_dg') return `DG${ev.dgPonto}`;
  if (ev.tipoEv === 'inspecao') return 'Inspeção';
  if (ev.tipoEv === 'visita_agendada') return 'Visita';
  return (TIPO_META[ev.tipo]?.short) || '—';
}

// Sufixo descritivo mostrado depois do nome da égua no box:
// - IA: nome do garanhão
// - TE / coleta: + ou - do resultado (quando já marcado)
// Retorna '' se não há info útil pro tipo.
function sufixoEvento(ev) {
  const dados = ev?.registro?.dados || {};
  if (ev.tipoEv === 'embriao_dg' && ev.embriao) {
    const e = ev.embriao;
    const emb = e.qtdTotalEmbrioes > 1 ? ` (emb. ${e.embIdx + 1}/${e.qtdTotalEmbrioes})` : '';
    if (e.fonte === 'ce') return `${emb}${e.receptora ? ' · rec. ' + e.receptora : ''}`;
    if (e.fonte === 'inovulacao') return ` · emb. ${e.eguaDoadora}`;
    return e.garanhao ? ' · ' + e.garanhao : '';
  }
  if (ev.tipoEv === 'visita_agendada' && dados.observacao) {
    const obs = dados.observacao.trim();
    return ' · ' + (obs.length > 28 ? obs.slice(0, 27) + '…' : obs);
  }
  if (ev.tipo === 'inseminacao_artificial' && dados.garanhao) {
    return ' · ' + dados.garanhao;
  }
  if (ev.tipo === 'transferencia_embriao') {
    if (dados.resultado === 'positivo') return ' (+)';
    if (dados.resultado === 'negativo') return ' (−)';
  }
  return '';
}

function fmtDataBrCurto(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  const dias = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const dt = new Date(iso + 'T12:00:00');
  return `${dias[dt.getDay()]} ${d}/${m}`;
}

// ─────────────────────────────────────────────────────────────
// Conta (dados + trocar senha + sair)
// ─────────────────────────────────────────────────────────────
function ReproConta({ currentUser, onLogout, sessions = [], activeKey, onSwitchSession, onAddAccount, onRemoveSession }) {
  const confirmarSair = () => {
    if (window.confirm('Deseja realmente sair da sua conta?')) onLogout();
  };
  return (
    <div>
      <TopBar title="Minha conta" />
      <div style={{ padding: '14px 20px 24px' }}>
        {sessions.length > 0 && (
          <SwitcherContas
            sessions={sessions}
            activeKey={activeKey}
            currentUser={currentUser}
            onSwitch={onSwitchSession}
            onAddAccount={onAddAccount}
            onRemoveSession={onRemoveSession}
          />
        )}
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16, marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div style={{
              width: 44, height: 44, borderRadius: 44, background: currentUser.cor || CORES_TAB_ATIVA, color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700,
            }}>{(currentUser.nome || '').split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}</div>
            <div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 17, color: 'var(--ink)' }}>{currentUser.nome}</div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>Epona Repro Team</div>
            </div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, marginBottom: 4 }}>Login</div>
          <div style={{ fontSize: 15, color: 'var(--ink)' }}>{currentUser.login}</div>
        </div>
        <button onClick={confirmarSair} style={{
          width: '100%', background: '#fee2e2', border: '1px solid #dc2626', color: '#dc2626',
          borderRadius: 14, padding: '14px', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700, cursor: 'pointer',
        }}>Sair da conta</button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Locais (CRUD)
// ─────────────────────────────────────────────────────────────
function ReproLocais({ locaisRepro, vetsExternos = [], vetKmLocais = [], addLocalRepro, updateLocalRepro, deleteLocalRepro, onOpen }) {
  const [busca, setBusca] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState({ nome: '', endereco: '', cidade: '', estado: '', observacoes: '' });

  const lista = [...locaisRepro]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(l => !busca.trim() || norm(`${l.nome || ''} ${l.cidade || ''} ${l.endereco || ''}`).includes(norm(busca.trim())));

  const abrirNovo = () => {
    setEditId(null);
    setForm({ nome: '', endereco: '', cidade: '', estado: '', observacoes: '' });
    setShowForm(true);
  };
  const abrirEditar = (l) => {
    setEditId(l.id);
    setForm({ nome: l.nome, endereco: l.endereco || '', cidade: l.cidade || '', estado: l.estado || '', observacoes: l.observacoes || '' });
    setShowForm(true);
  };
  const salvar = () => {
    if (!form.nome.trim()) return;
    if (editId) updateLocalRepro(editId, form);
    else addLocalRepro(form);
    setShowForm(false);
  };

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  };

  return (
    <div>
      <TopBar title="Locais atendidos" action={
        <button onClick={abrirNovo} style={{
          width: 36, height: 36, borderRadius: 12, background: CORES_TAB_ATIVA,
          display: 'grid', placeItems: 'center', border: 'none', cursor: 'pointer',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      } />
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar local…" />
      </div>
      <div style={{ padding: '12px 20px 0' }}>
        {lista.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nenhum local encontrado.' : 'Nenhum local cadastrado. Toque em + para criar.'}
          </div>
        )}
        {lista.map(l => {
          // Cores dos vets que já cadastraram km neste local
          const vetsCadastrados = vetKmLocais
            .filter(k => k.localId === l.id)
            .map(k => vetsExternos.find(v => v.id === k.vetId))
            .filter(Boolean);
          const clickable = !!onOpen;
          return (
            <div
              key={l.id}
              onClick={clickable ? () => onOpen(l) : undefined}
              style={{
                background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
                padding: '14px 16px', marginBottom: 8,
                display: 'flex', alignItems: 'center', gap: 12,
                cursor: clickable ? 'pointer' : 'default',
              }}
            >
              <div style={{
                width: 38, height: 38, borderRadius: 10, background: 'var(--accent-soft)', color: 'var(--accent)',
                display: 'grid', placeItems: 'center', flexShrink: 0,
              }}>
                <Icon name="building" size={18} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{l.nome}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  {[l.cidade, l.estado].filter(Boolean).join(' / ') || l.endereco || '—'}
                </div>
                {vetsCadastrados.length > 0 && (
                  <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                    {vetsCadastrados.map(v => (
                      <div key={v.id} title={v.nome} style={{
                        width: 8, height: 8, borderRadius: 8, background: v.cor || '#7c2d8c',
                      }} />
                    ))}
                  </div>
                )}
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); abrirEditar(l); }}
                style={{
                  width: 32, height: 32, borderRadius: 10, border: '1px solid var(--line)',
                  background: 'transparent', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', cursor: 'pointer',
                }}
              >
                <Icon name="edit" size={14} />
              </button>
            </div>
          );
        })}
      </div>

      {showForm && (
        <Modal onClose={() => setShowForm(false)}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 14 }}>
            {editId ? 'Editar local' : 'Novo local'}
          </div>
          <FormField label="Nome do haras/local"><input value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} style={inputStyle} /></FormField>
          <FormField label="Endereço"><input value={form.endereco} onChange={e => setForm(f => ({ ...f, endereco: e.target.value }))} style={inputStyle} /></FormField>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
            <FormField label="Cidade"><input value={form.cidade} onChange={e => setForm(f => ({ ...f, cidade: e.target.value }))} style={inputStyle} /></FormField>
            <FormField label="Estado"><input value={form.estado} onChange={e => setForm(f => ({ ...f, estado: e.target.value.toUpperCase().slice(0, 2) }))} style={inputStyle} /></FormField>
          </div>
          <FormField label="Observações"><textarea value={form.observacoes} onChange={e => setForm(f => ({ ...f, observacoes: e.target.value }))} style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} /></FormField>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {editId && deleteLocalRepro && (
              <button onClick={() => { if (window.confirm(`Excluir ${form.nome}?`)) { deleteLocalRepro(editId); setShowForm(false); } }} style={{ padding: '11px 14px', borderRadius: 10, border: '1px solid #dc262640', background: '#fee2e2', color: '#dc2626', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Excluir</button>
            )}
            <button onClick={() => setShowForm(false)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
            <button onClick={salvar} disabled={!form.nome.trim()} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: form.nome.trim() ? 'pointer' : 'default', fontFamily: 'var(--sans)', opacity: form.nome.trim() ? 1 : 0.5 }}>{editId ? 'Salvar' : 'Criar'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Centrais de reprodução — destinos de embriões coletados
// (distintos de locais_repro: aqui são lugares pra onde o
// embrião é ENVIADO, não lugares que o vet visita).
// ─────────────────────────────────────────────────────────────
function ReproCentrais({ centraisRepro = [], addCentralRepro, updateCentralRepro, deleteCentralRepro }) {
  const [busca, setBusca] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState({ nome: '', cidade: '', estado: '', contato: '', telefone: '', observacoes: '' });

  const lista = [...centraisRepro]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(c => !busca.trim() || norm(`${c.nome || ''} ${c.cidade || ''} ${c.contato || ''}`).includes(norm(busca.trim())));

  const abrirNovo = () => {
    setEditId(null);
    setForm({ nome: '', cidade: '', estado: '', contato: '', telefone: '', observacoes: '' });
    setShowForm(true);
  };
  const abrirEditar = (c) => {
    setEditId(c.id);
    setForm({ nome: c.nome, cidade: c.cidade || '', estado: c.estado || '', contato: c.contato || '', telefone: c.telefone || '', observacoes: c.observacoes || '' });
    setShowForm(true);
  };
  const salvar = () => {
    if (!form.nome.trim()) return;
    if (editId) updateCentralRepro(editId, form);
    else addCentralRepro(form);
    setShowForm(false);
  };

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  };

  return (
    <div>
      <TopBar title="Centrais de reprodução" subtitle="Destinos de embriões coletados" action={
        <button onClick={abrirNovo} style={{
          width: 36, height: 36, borderRadius: 12, background: CORES_TAB_ATIVA,
          display: 'grid', placeItems: 'center', border: 'none', cursor: 'pointer',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      } />
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar central…" />
      </div>
      <div style={{ padding: '12px 20px 0' }}>
        {lista.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nenhuma central encontrada.' : 'Nenhuma central cadastrada. Toque em + para criar.'}
          </div>
        )}
        {lista.map(c => (
          <div key={c.id} style={{
            background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
            padding: '14px 16px', marginBottom: 8,
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <div style={{
              width: 38, height: 38, borderRadius: 10, background: '#cffafe', color: '#0e7490',
              display: 'grid', placeItems: 'center', flexShrink: 0,
            }}>
              <Icon name="building" size={18} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{c.nome}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                {[c.cidade, c.estado].filter(Boolean).join(' / ') || c.contato || c.telefone || '—'}
              </div>
            </div>
            <button onClick={() => abrirEditar(c)} style={{
              width: 32, height: 32, borderRadius: 10, border: '1px solid var(--line)',
              background: 'transparent', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', cursor: 'pointer',
            }}>
              <Icon name="edit" size={14} />
            </button>
          </div>
        ))}
      </div>

      {showForm && (
        <Modal onClose={() => setShowForm(false)}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 14 }}>
            {editId ? 'Editar central' : 'Nova central'}
          </div>
          <FormField label="Nome da central"><input value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} style={inputStyle} /></FormField>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
            <FormField label="Cidade"><input value={form.cidade} onChange={e => setForm(f => ({ ...f, cidade: e.target.value }))} style={inputStyle} /></FormField>
            <FormField label="Estado"><input value={form.estado} onChange={e => setForm(f => ({ ...f, estado: e.target.value.toUpperCase().slice(0, 2) }))} style={inputStyle} /></FormField>
          </div>
          <FormField label="Contato (responsável)"><input value={form.contato} onChange={e => setForm(f => ({ ...f, contato: e.target.value }))} style={inputStyle} placeholder="Ex: Dr. João" /></FormField>
          <FormField label="Telefone / WhatsApp"><input value={form.telefone} onChange={e => setForm(f => ({ ...f, telefone: e.target.value }))} style={inputStyle} placeholder="(xx) xxxx-xxxx" /></FormField>
          <FormField label="Observações"><textarea value={form.observacoes} onChange={e => setForm(f => ({ ...f, observacoes: e.target.value }))} style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} /></FormField>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {editId && deleteCentralRepro && (
              <button onClick={() => { if (window.confirm(`Excluir ${form.nome}?`)) { deleteCentralRepro(editId); setShowForm(false); } }} style={{ padding: '11px 14px', borderRadius: 10, border: '1px solid #dc262640', background: '#fee2e2', color: '#dc2626', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Excluir</button>
            )}
            <button onClick={() => setShowForm(false)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
            <button onClick={salvar} disabled={!form.nome.trim()} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: form.nome.trim() ? 'pointer' : 'default', fontFamily: 'var(--sans)', opacity: form.nome.trim() ? 1 : 0.5 }}>{editId ? 'Salvar' : 'Criar'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Proprietários do Repro (workspace='repro')
// ─────────────────────────────────────────────────────────────
function ReproProprietarios({ propRepro, locaisRepro, addProprietario, updateProprietario, deleteProprietario }) {
  const [busca, setBusca] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState({ nome: '', telefone: '', email: '', valorResultadoRepro: '', valorAluguelReceptora: '' });

  const lista = [...propRepro]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(p => !busca.trim() || norm(`${p.nome || ''} ${p.email || ''} ${p.telefone || ''}`).includes(norm(busca.trim())));

  const abrirNovo = () => {
    setEditId(null);
    setForm({ nome: '', telefone: '', email: '', valorResultadoRepro: '', valorAluguelReceptora: '' });
    setShowForm(true);
  };
  const abrirEditar = (p) => {
    setEditId(p.id);
    setForm({
      nome: p.nome, telefone: p.telefone || '', email: p.email || '',
      valorResultadoRepro: p.valorResultadoRepro ? String(p.valorResultadoRepro) : '',
      valorAluguelReceptora: p.valorAluguelReceptora ? String(p.valorAluguelReceptora) : '',
    });
    setShowForm(true);
  };
  const salvar = () => {
    if (!form.nome.trim()) return;
    const valorRR = parseFloat(String(form.valorResultadoRepro).replace(',', '.')) || 0;
    const valorAR = parseFloat(String(form.valorAluguelReceptora).replace(',', '.')) || 0;
    const patch = {
      nome: form.nome.trim(), telefone: form.telefone, email: form.email,
      valorResultadoRepro: valorRR, valorAluguelReceptora: valorAR, workspaceId: 'repro',
    };
    if (editId) {
      updateProprietario(editId, patch);
    } else {
      const id = addProprietario(form.nome.trim(), 'repro');
      if (id) updateProprietario(id, patch);
    }
    setShowForm(false);
  };

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  };

  return (
    <div>
      <TopBar title="Proprietários" subtitle="Epona Repro Team" action={
        <button onClick={abrirNovo} style={{
          width: 36, height: 36, borderRadius: 12, background: CORES_TAB_ATIVA,
          display: 'grid', placeItems: 'center', border: 'none', cursor: 'pointer',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      } />
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar proprietário…" />
      </div>
      <div style={{ padding: '12px 20px 0' }}>
        {lista.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nenhum proprietário encontrado.' : 'Nenhum proprietário cadastrado.'}
          </div>
        )}
        {lista.map(p => (
          <div key={p.id} style={{
            background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
            padding: '14px 16px', marginBottom: 8,
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <div style={{
              width: 38, height: 38, borderRadius: 38, background: 'var(--accent-soft)', color: 'var(--accent)',
              display: 'grid', placeItems: 'center', fontFamily: 'var(--serif)', fontSize: 14,
            }}>{p.nome.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>{p.nome}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                {p.telefone || p.email || '—'}
              </div>
            </div>
            <button onClick={() => abrirEditar(p)} style={{
              width: 32, height: 32, borderRadius: 10, border: '1px solid var(--line)',
              background: 'transparent', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', cursor: 'pointer',
            }}>
              <Icon name="edit" size={14} />
            </button>
          </div>
        ))}
      </div>

      {showForm && (
        <Modal onClose={() => setShowForm(false)}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 14 }}>
            {editId ? 'Editar proprietário' : 'Novo proprietário'}
          </div>
          <FormField label="Nome"><input value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} style={inputStyle} autoFocus /></FormField>
          <FormField label="Telefone"><input value={form.telefone} onChange={e => setForm(f => ({ ...f, telefone: e.target.value }))} style={inputStyle} placeholder="(11) 99999-9999" /></FormField>
          <FormField label="Email"><input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} style={inputStyle} /></FormField>
          <FormField label="Valor do resultado reprodutivo (R$) — cobrado quando DG45+">
            <input type="number" min="0" step="0.01" value={form.valorResultadoRepro} onChange={e => setForm(f => ({ ...f, valorResultadoRepro: e.target.value }))} style={inputStyle} placeholder="0,00" />
          </FormField>
          <FormField label="Valor aluguel de receptora (R$) — cobrado da doadora quando inovulamos embrião nesta receptora e dá DG45+">
            <input type="number" min="0" step="0.01" value={form.valorAluguelReceptora} onChange={e => setForm(f => ({ ...f, valorAluguelReceptora: e.target.value }))} style={inputStyle} placeholder="0,00" />
          </FormField>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {editId && deleteProprietario && (
              <button onClick={() => { if (window.confirm(`Excluir ${form.nome}?`)) { deleteProprietario(editId); setShowForm(false); } }} style={{ padding: '11px 14px', borderRadius: 10, border: '1px solid #dc262640', background: '#fee2e2', color: '#dc2626', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Excluir</button>
            )}
            <button onClick={() => setShowForm(false)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
            <button onClick={salvar} disabled={!form.nome.trim()} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: form.nome.trim() ? 'pointer' : 'default', fontFamily: 'var(--sans)', opacity: form.nome.trim() ? 1 : 0.5 }}>{editId ? 'Salvar' : 'Criar'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Éguas do Repro (workspace='repro')
// ─────────────────────────────────────────────────────────────
// Categorias que fazem sentido no repro team (sem "Escola", "Potro
// ao pé", etc — foco em reprodução).
const CATEGORIAS_REPRO = ['Égua', 'Gestante', 'Doadora', 'Receptora', 'Potro', 'Garanhão', 'Reprodutor', 'Fora do plantel'];
const PELAGENS_REPRO = ['Tordilho', 'Alazã', 'Castanho', 'Preto', 'Baia', 'Rosilha', 'Palomino', 'Pampa', 'Cremello'];
// Garanhões têm cadastro próprio (Cadastros → Garanhões). Quem já estava nas
// Éguas com a categoria Garanhão ou Reprodutor passa a aparecer lá.
const CATEGORIAS_GARANHAO = ['Garanhão', 'Reprodutor'];
const CATEGORIAS_EGUA = CATEGORIAS_REPRO.filter(c => !CATEGORIAS_GARANHAO.includes(c));
const PELAGENS_GARANHAO = ['Tordilho', 'Alazão', 'Castanho', 'Preto', 'Baio', 'Rosilho', 'Palomino', 'Pampa', 'Cremello'];
const categoriasDoCavalo = (c) => (c?.categorias?.length ? c.categorias : (c?.categoria ? [c.categoria] : []));
const ehGaranhao = (c) => !!c && categoriasDoCavalo(c).some(x => CATEGORIAS_GARANHAO.includes(x));
// Tipos de registro que valem para garanhão (o resto é de égua).
const TIPOS_GARANHAO = ['coleta_semen', 'servico_avulso'];

function ReproEguas({
  eguasRepro, propRepro, locaisRepro,
  addCavalo, updateCavalo, deleteCavalo,
  onOpenHistorico,
  // Modo controlado externamente (usado pelo botão + em Gestação e Parto)
  formAbertoExterno = false, onFecharFormExterno,
  preFillCategoria = null,
}) {
  const [busca, setBusca] = useState('');
  const [filtroCat, setFiltroCat] = useState('all');
  const [showFormInterno, setShowFormInterno] = useState(false);
  const showForm = showFormInterno || formAbertoExterno;
  const [editId, setEditId] = useState(null);

  const formInicial = {
    nome: '',
    pelagem: 'Tordilho',
    sexo: 'F',
    proprietarioId: '',
    localId: '',
    nascimento: '',
    categorias: preFillCategoria ? new Set(['Égua', preFillCategoria]) : new Set(['Égua']),
    // Gestação
    dataCobricao: '',
    pai: '',
    // Genealogia
    mae: '',
    obs: '',
  };
  const [form, setForm] = useState(formInicial);

  const fecharForm = () => {
    setShowFormInterno(false);
    setEditId(null);
    if (onFecharFormExterno) onFecharFormExterno();
  };

  const lista = eguasRepro.filter(e => !ehGaranhao(e))
    .filter(e => filtroCat === 'all' || (e.categorias || [e.categoria]).includes(filtroCat))
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(e => {
      if (!busca.trim()) return true;
      const prop = propRepro.find(p => p.id === e.proprietarioId || (e.proprietarioIds || []).includes(p.id));
      return norm(`${e.nome || ''} ${prop?.nome || ''}`).includes(norm(busca.trim()));
    });

  const abrirNovo = (categoriaExtra = null) => {
    setEditId(null);
    setForm({
      ...formInicial,
      proprietarioId: propRepro[0]?.id || '',
      localId: locaisRepro[0]?.id || '',
      categorias: categoriaExtra
        ? new Set(['Égua', categoriaExtra])
        : (preFillCategoria ? new Set(['Égua', preFillCategoria]) : new Set(['Égua'])),
    });
    setShowFormInterno(true);
  };
  const abrirEditar = (e) => {
    setEditId(e.id);
    const cats = e.categorias && e.categorias.length ? e.categorias : (e.categoria ? [e.categoria] : ['Égua']);
    setForm({
      nome: e.nome || '',
      pelagem: e.pelagem || 'Tordilho',
      sexo: e.sexo || 'F',
      proprietarioId: e.proprietarioId || (e.proprietarioIds || [])[0] || '',
      localId: e.localId || '',
      nascimento: e.nascimento || '',
      categorias: new Set(cats),
      dataCobricao: e.gestacao?.dataCobricao || '',
      pai: e.gestacao?.pai || e.pai || '',
      mae: e.mae || '',
      obs: e.obs || '',
    });
    setShowFormInterno(true);
  };

  // Ao abrir por callback externo (botão + em Gestação e Parto):
  useEffect(() => {
    if (formAbertoExterno && !editId) {
      setForm({
        ...formInicial,
        proprietarioId: propRepro[0]?.id || '',
        localId: locaisRepro[0]?.id || '',
        categorias: new Set(['Égua', preFillCategoria || 'Gestante']),
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formAbertoExterno]);

  const toggleCategoria = (cat) => {
    setForm(f => {
      const nova = new Set(f.categorias);
      if (nova.has(cat)) nova.delete(cat);
      else nova.add(cat);
      // Se marcou Égua fêmea, sexo=F automático
      return { ...f, categorias: nova };
    });
  };

  const salvar = () => {
    if (!form.nome.trim() || !form.proprietarioId) return;
    const cats = [...form.categorias];
    const ehGestante = cats.includes('Gestante');
    const payload = {
      nome: form.nome.trim(),
      pelagem: form.pelagem,
      sexo: form.sexo,
      categoria: cats[0] || 'Égua',
      categorias: cats,
      proprietarioId: form.proprietarioId,
      proprietarioIds: [form.proprietarioId],
      localId: form.localId || null,
      nascimento: form.nascimento || null,
      mae: form.mae || null,
      pai: form.pai || null,
      obs: form.obs || null,
      workspaceId: 'repro',
      presente: true,
    };
    if (ehGestante) {
      payload.gestacao = { dataCobricao: form.dataCobricao || null, pai: form.pai || null };
    }
    if (editId) {
      updateCavalo(editId, payload);
    } else {
      addCavalo(payload);
    }
    fecharForm();
  };

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  };

  const catsFiltroChips = [{ id: 'all', nome: 'Todos', cor: 'var(--ink-2)' }, ...CATEGORIAS_EGUA.map(c => ({ id: c, nome: c, cor: c === 'Gestante' ? '#7c2d8c' : 'var(--ink-2)' }))];

  const ehGestanteForm = form.categorias.has('Gestante');

  return (
    <div>
      <TopBar title="Éguas" subtitle="Epona Repro Team" action={
        <button onClick={() => abrirNovo()} disabled={propRepro.length === 0} style={{
          width: 36, height: 36, borderRadius: 12, background: propRepro.length === 0 ? 'var(--soft)' : CORES_TAB_ATIVA,
          display: 'grid', placeItems: 'center', border: 'none', cursor: propRepro.length === 0 ? 'default' : 'pointer',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      } />
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar égua ou proprietário…" />
      </div>
      <div style={{ padding: '10px 20px 0', display: 'flex', gap: 6, overflowX: 'auto' }}>
        {catsFiltroChips.map(c => (
          <button key={c.id} onClick={() => setFiltroCat(c.id)} style={{
            padding: '6px 12px', borderRadius: 999, fontSize: 11, fontWeight: 500,
            border: '1px solid ' + (filtroCat === c.id ? c.cor : 'var(--line)'),
            background: filtroCat === c.id ? c.cor : 'var(--card)',
            color: filtroCat === c.id ? '#fff' : 'var(--ink-2)',
            whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'var(--sans)', cursor: 'pointer',
          }}>{c.nome}</button>
        ))}
      </div>
      <div style={{ padding: '12px 20px 0' }}>
        {propRepro.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            Cadastre um proprietário antes de adicionar éguas.
          </div>
        )}
        {lista.length === 0 && propRepro.length > 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nenhuma égua encontrada.' : 'Nenhuma égua cadastrada.'}
          </div>
        )}
        {lista.map(e => {
          const prop = propRepro.find(p => p.id === e.proprietarioId || (e.proprietarioIds || []).includes(p.id));
          const local = locaisRepro.find(l => l.id === e.localId);
          const cats = e.categorias || (e.categoria ? [e.categoria] : []);
          const ehGestante = cats.includes('Gestante');
          return (
            <div key={e.id} style={{
              background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
              padding: '14px 16px', marginBottom: 8,
              display: 'flex', alignItems: 'center', gap: 12,
            }}>
              <div style={{
                width: 42, height: 42, borderRadius: 12, background: 'var(--soft)',
                display: 'grid', placeItems: 'center', fontSize: 20,
              }}>{ehGestante ? '🤰' : '🐴'}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{e.nome}</div>
                  {cats.filter(c => c !== 'Égua').map(c => (
                    <span key={c} style={{
                      fontSize: 9, padding: '2px 6px', borderRadius: 3, fontWeight: 700,
                      background: c === 'Gestante' ? '#f5e8ff' : 'var(--soft)',
                      color: c === 'Gestante' ? '#7c2d8c' : 'var(--ink-3)',
                    }}>{c.toUpperCase()}</span>
                  ))}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  {prop?.nome || 'sem proprietário'}
                  {local ? ` · ${local.nome}` : ''}
                </div>
              </div>
              {onOpenHistorico && (
                <button onClick={() => onOpenHistorico(e)} title="Histórico reprodutivo" style={{
                  width: 32, height: 32, borderRadius: 10, border: '1px solid var(--line)',
                  background: 'transparent', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', cursor: 'pointer',
                }}>
                  <Icon name="clock" size={14} />
                </button>
              )}
              <button onClick={() => abrirEditar(e)} style={{
                width: 32, height: 32, borderRadius: 10, border: '1px solid var(--line)',
                background: 'transparent', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', cursor: 'pointer',
              }}>
                <Icon name="edit" size={14} />
              </button>
            </div>
          );
        })}
      </div>

      {showForm && (
        <Modal onClose={fecharForm}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 14 }}>
            {editId ? 'Editar égua' : (preFillCategoria === 'Gestante' ? 'Nova égua gestante' : 'Nova égua')}
          </div>

          <FormField label="Nome *">
            <input value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} style={inputStyle} autoFocus />
          </FormField>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Sexo">
              <select value={form.sexo} onChange={e => setForm(f => ({ ...f, sexo: e.target.value }))} style={inputStyle}>
                <option value="F">Fêmea</option>
                <option value="M">Macho</option>
              </select>
            </FormField>
            <FormField label="Pelagem">
              <select value={form.pelagem} onChange={e => setForm(f => ({ ...f, pelagem: e.target.value }))} style={inputStyle}>
                {PELAGENS_REPRO.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </FormField>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Nascimento">
              <input type="date" value={form.nascimento} onChange={e => setForm(f => ({ ...f, nascimento: e.target.value }))} style={inputStyle} />
            </FormField>
            <FormField label="Local">
              <select value={form.localId} onChange={e => setForm(f => ({ ...f, localId: e.target.value }))} style={inputStyle}>
                <option value="">— Selecionar —</option>
                {locaisRepro.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </FormField>
          </div>

          <FormField label="Proprietário *">
            <select value={form.proprietarioId} onChange={e => setForm(f => ({ ...f, proprietarioId: e.target.value }))} style={inputStyle}>
              <option value="">— Selecionar —</option>
              {propRepro.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </FormField>

          <FormField label="Categorias">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {CATEGORIAS_EGUA.map(cat => {
                const ativo = form.categorias.has(cat);
                const isGest = cat === 'Gestante';
                return (
                  <button key={cat} type="button" onClick={() => toggleCategoria(cat)} style={{
                    padding: '7px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                    border: `1px solid ${ativo ? (isGest ? '#7c2d8c' : 'var(--ink)') : 'var(--line)'}`,
                    background: ativo ? (isGest ? '#f5e8ff' : 'var(--card)') : 'transparent',
                    color: ativo ? (isGest ? '#7c2d8c' : 'var(--ink)') : 'var(--ink-3)',
                    cursor: 'pointer', fontFamily: 'var(--sans)',
                  }}>{ativo ? '✓ ' : ''}{cat}</button>
                );
              })}
            </div>
          </FormField>

          {ehGestanteForm && (
            <div style={{
              background: '#f5e8ff', border: '1px solid #d8b4fe',
              borderRadius: 10, padding: 12, marginBottom: 12,
            }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6b21a8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
                🤰 Dados da gestação
              </div>
              <FormField label="Data da cobrição">
                <input type="date" value={form.dataCobricao} onChange={e => setForm(f => ({ ...f, dataCobricao: e.target.value }))} style={inputStyle} />
              </FormField>
              <FormField label="Garanhão (pai do embrião)">
                <input value={form.pai} onChange={e => setForm(f => ({ ...f, pai: e.target.value }))} style={inputStyle} placeholder="Nome do garanhão" />
              </FormField>
              {form.dataCobricao && (
                <div style={{ fontSize: 11, color: '#6b21a8', marginTop: 4 }}>
                  Previsão de parto: aprox. 340 dias a partir da cobrição.
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label={form.categorias.has('Receptora') ? 'Mãe biológica (doadora do embrião)' : 'Mãe'}>
              <input value={form.mae} onChange={e => setForm(f => ({ ...f, mae: e.target.value }))} style={inputStyle} placeholder={form.categorias.has('Receptora') ? 'Nome da doadora' : 'Nome da mãe'} />
            </FormField>
            <FormField label={form.categorias.has('Receptora') ? 'Pai biológico (garanhão)' : 'Pai'}>
              <input value={form.pai} onChange={e => setForm(f => ({ ...f, pai: e.target.value }))} style={inputStyle} placeholder="Nome do garanhão" />
            </FormField>
          </div>

          <FormField label="Observações">
            <textarea value={form.obs} onChange={e => setForm(f => ({ ...f, obs: e.target.value }))} style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} />
          </FormField>

          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {editId && deleteCavalo && (
              <button onClick={() => { if (window.confirm(`Excluir ${form.nome}?`)) { deleteCavalo(editId); fecharForm(); } }} style={{ padding: '11px 14px', borderRadius: 10, border: '1px solid #dc262640', background: '#fee2e2', color: '#dc2626', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Excluir</button>
            )}
            <button onClick={fecharForm} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
            <button onClick={salvar} disabled={!form.nome.trim() || !form.proprietarioId} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: (form.nome.trim() && form.proprietarioId) ? 'pointer' : 'default', fontFamily: 'var(--sans)', opacity: (form.nome.trim() && form.proprietarioId) ? 1 : 0.5 }}>{editId ? 'Salvar' : 'Criar'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Garanhões — animais que a equipe atende e dos quais coleta sêmen
// (não confundir com as palhetas do botijão). Ficam em `cavalos`
// (workspace repro) com a categoria Garanhão. As coletas são registros
// do caderno do tipo coleta_semen, cobrados do dono do garanhão.
// ─────────────────────────────────────────────────────────────
function ReproGaranhoes({
  garanhoes = [], propRepro = [], registrosRepro = [],
  addCavalo, updateCavalo, deleteCavalo,
  onOpenHistorico, onNovaColeta,
}) {
  const [busca, setBusca] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const formVazio = { nome: '', pelagem: 'Castanho', proprietarioId: '', nascimento: '', pai: '', mae: '', obs: '' };
  const [form, setForm] = useState(formVazio);
  const corColeta = TIPO_META.coleta_semen.cor;

  // Coletas de cada garanhão, a mais recente primeiro.
  const coletasPorGaranhao = useMemo(() => {
    const m = new Map();
    for (const r of (registrosRepro || [])) {
      if (r.tipo !== 'coleta_semen') continue;
      if (!m.has(r.eguaId)) m.set(r.eguaId, []);
      m.get(r.eguaId).push(r);
    }
    for (const arr of m.values()) arr.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    return m;
  }, [registrosRepro]);

  const donoDe = (g) => propRepro.find(p => p.id === g.proprietarioId || (g.proprietarioIds || []).includes(p.id));
  const lista = [...garanhoes]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(g => !busca.trim() || norm(`${g.nome || ''} ${donoDe(g)?.nome || ''}`).includes(norm(busca.trim())));
  const proprietariosOrdenados = [...propRepro].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'));

  // Dono não vem pré-escolhido (a coleta é cobrada dele), salvo se só há um.
  const abrirNovo = () => {
    setEditId(null);
    setForm({ ...formVazio, proprietarioId: propRepro.length === 1 ? propRepro[0].id : '' });
    setShowForm(true);
  };
  const abrirEditar = (g) => {
    setEditId(g.id);
    setForm({
      nome: g.nome || '',
      pelagem: g.pelagem || 'Castanho',
      proprietarioId: g.proprietarioId || (g.proprietarioIds || [])[0] || '',
      nascimento: g.nascimento || '',
      pai: g.pai || '',
      mae: g.mae || '',
      obs: g.obs || '',
    });
    setShowForm(true);
  };
  const fechar = () => { setShowForm(false); setEditId(null); };

  const podeSalvar = !!form.nome.trim() && !!form.proprietarioId;
  const salvar = () => {
    if (!podeSalvar) return;
    const atual = editId ? garanhoes.find(g => g.id === editId) : null;
    // Mesmo dono de antes: mantém os coproprietários que já estavam.
    const donosAtuais = atual?.proprietarioIds?.length ? atual.proprietarioIds : (atual?.proprietarioId ? [atual.proprietarioId] : []);
    const proprietarioIds = donosAtuais.includes(form.proprietarioId) ? donosAtuais : [form.proprietarioId];
    const payload = {
      nome: form.nome.trim(),
      pelagem: form.pelagem,
      sexo: 'M',
      categoria: 'Garanhão',
      // Quem veio das Éguas com "Égua"/"Reprodutor" vira só Garanhão;
      // "Fora do plantel" continua se estava marcado.
      categorias: ['Garanhão', ...categoriasDoCavalo(atual).filter(c => c === 'Fora do plantel')],
      proprietarioId: proprietarioIds[0],
      proprietarioIds,
      nascimento: form.nascimento || null,
      pai: form.pai.trim() || null,
      mae: form.mae.trim() || null,
      obs: form.obs.trim() || null,
      presente: true,
    };
    if (editId) updateCavalo(editId, payload);
    else addCavalo({ ...payload, workspaceId: 'repro' });
    fechar();
  };
  const excluir = () => {
    const n = (coletasPorGaranhao.get(editId) || []).length;
    const aviso = n > 0
      ? `\n\nEle tem ${n} coleta${n > 1 ? 's' : ''} no caderno, que deixa${n > 1 ? 'm' : ''} de aparecer na fatura.`
      : '';
    if (window.confirm(`Excluir ${form.nome}?${aviso}`)) {
      deleteCavalo(editId);
      fechar();
    }
  };

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  };
  const botaoIcone = {
    width: 32, height: 32, borderRadius: 10, border: '1px solid var(--line)', flexShrink: 0,
    background: 'transparent', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', cursor: 'pointer',
  };
  const pelagens = form.pelagem && !PELAGENS_GARANHAO.includes(form.pelagem)
    ? [form.pelagem, ...PELAGENS_GARANHAO] : PELAGENS_GARANHAO;

  return (
    <div>
      <TopBar title="Garanhões" subtitle="Animais atendidos · coleta de sêmen" action={
        <button onClick={abrirNovo} disabled={propRepro.length === 0} aria-label="Novo garanhão" style={{
          width: 36, height: 36, borderRadius: 12, background: propRepro.length === 0 ? 'var(--soft)' : CORES_TAB_ATIVA,
          display: 'grid', placeItems: 'center', border: 'none', cursor: propRepro.length === 0 ? 'default' : 'pointer',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      } />
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar garanhão ou proprietário…" />
      </div>
      <div style={{ padding: '12px 20px 0' }}>
        {propRepro.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            Cadastre um proprietário antes de adicionar garanhões.
          </div>
        )}
        {lista.length === 0 && propRepro.length > 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nenhum garanhão encontrado.' : 'Nenhum garanhão cadastrado. Toque em + para cadastrar.'}
          </div>
        )}
        {lista.map(g => {
          const dono = donoDe(g);
          const coletas = coletasPorGaranhao.get(g.id) || [];
          const ultima = coletas[0];
          const resumo = ultima ? resumoColetaSemen(ultima.dados) : '';
          const fora = categoriasDoCavalo(g).includes('Fora do plantel');
          return (
            <div key={g.id} style={{
              background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
              padding: '14px 16px', marginBottom: 8,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 42, height: 42, borderRadius: 12, background: TIPO_META.coleta_semen.bg,
                  display: 'grid', placeItems: 'center', fontSize: 20, flexShrink: 0,
                }}>🐎</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{g.nome}</div>
                    {fora && (
                      <span style={{ fontSize: 9, padding: '2px 6px', borderRadius: 3, fontWeight: 700, background: 'var(--soft)', color: 'var(--ink-3)' }}>FORA DO PLANTEL</span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                    {dono?.nome || 'sem proprietário'}{g.pelagem ? ` · ${g.pelagem}` : ''}
                  </div>
                </div>
                {onOpenHistorico && (
                  <button onClick={() => onOpenHistorico(g)} title="Coletas registradas" aria-label={`Coletas de ${g.nome}`} style={botaoIcone}>
                    <Icon name="clock" size={14} />
                  </button>
                )}
                <button onClick={() => abrirEditar(g)} title="Editar" aria-label={`Editar ${g.nome}`} style={botaoIcone}>
                  <Icon name="edit" size={14} />
                </button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 10, lineHeight: 1.45 }}>
                {ultima ? (
                  <>
                    Última coleta {fmtDataBr(ultima.data)}{resumo ? ` · ${resumo}` : ''}
                    <span style={{ color: 'var(--ink-3)' }}> · {coletas.length} coleta{coletas.length > 1 ? 's' : ''} no total</span>
                  </>
                ) : (
                  <span style={{ color: 'var(--ink-3)' }}>Nenhuma coleta registrada.</span>
                )}
              </div>
              {onNovaColeta && (
                <button onClick={() => onNovaColeta(g)} style={{
                  marginTop: 10, width: '100%', padding: '9px 12px', borderRadius: 10,
                  border: `1px solid ${corColeta}`, background: 'transparent', color: corColeta,
                  fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}>
                  <Icon name="plus" size={13} color={corColeta} />
                  Registrar coleta de sêmen
                </button>
              )}
            </div>
          );
        })}
      </div>

      {showForm && (
        <Modal onClose={fechar}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 14 }}>
            {editId ? 'Editar garanhão' : 'Novo garanhão'}
          </div>
          <FormField label="Nome *">
            <input value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} style={inputStyle} autoFocus />
          </FormField>
          <FormField label="Proprietário *">
            <select value={form.proprietarioId} onChange={e => setForm(f => ({ ...f, proprietarioId: e.target.value }))} style={inputStyle}>
              <option value="">— Selecionar —</option>
              {proprietariosOrdenados.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </FormField>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Pelagem">
              <select value={form.pelagem} onChange={e => setForm(f => ({ ...f, pelagem: e.target.value }))} style={inputStyle}>
                {pelagens.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </FormField>
            <FormField label="Nascimento">
              <input type="date" value={form.nascimento} onChange={e => setForm(f => ({ ...f, nascimento: e.target.value }))} style={inputStyle} />
            </FormField>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Pai">
              <input value={form.pai} onChange={e => setForm(f => ({ ...f, pai: e.target.value }))} style={inputStyle} />
            </FormField>
            <FormField label="Mãe">
              <input value={form.mae} onChange={e => setForm(f => ({ ...f, mae: e.target.value }))} style={inputStyle} />
            </FormField>
          </div>
          <FormField label="Observações">
            <textarea value={form.obs} onChange={e => setForm(f => ({ ...f, obs: e.target.value }))} style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} />
          </FormField>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: -4, marginBottom: 12 }}>
            As coletas de sêmen deste garanhão entram na fatura do proprietário.
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {editId && deleteCavalo && (
              <button onClick={excluir} style={{ padding: '11px 14px', borderRadius: 10, border: '1px solid #dc262640', background: '#fee2e2', color: '#dc2626', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Excluir</button>
            )}
            <button onClick={fechar} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
            <button onClick={salvar} disabled={!podeSalvar} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: podeSalvar ? 'pointer' : 'default', fontFamily: 'var(--sans)', opacity: podeSalvar ? 1 : 0.5 }}>{editId ? 'Salvar' : 'Criar'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Caderno de reprodução — lista + form completo IA/TE + DG
// ─────────────────────────────────────────────────────────────
// tipo `transferencia_embriao` guarda o dado; label mostra "Coleta de
// Embrião" pra bater com o vocabulário do time (é a etapa em que o
// embrião é coletado da doadora).
// Visita agendada pelo caderno pra uma égua (mesmo sem histórico).
// Só agenda: fica fora da lista de registros, cobranças e painel.
export const TIPO_VISITA_AGENDADA = 'visita_agendada';

// Eventos de kanban das visitas agendadas. Some quando a égua ganha
// qualquer registro no caderno a partir do dia agendado (visita feita);
// se não foi feita e a data passou, vai pra "Atrasado".
function eventosVisitasAgendadas(agendamentos = [], registros = [], hoje) {
  const out = [];
  for (const a of (agendamentos || [])) {
    if (!a?.data || !a.eguaId) continue;
    const feita = (registros || []).some(r => r.eguaId === a.eguaId
      && r.data && r.data >= a.data && r.data <= hoje);
    if (feita) continue;
    out.push({
      id: `${a.id}:ag`, tipoEv: 'visita_agendada', tipo: TIPO_VISITA_AGENDADA,
      dataEv: a.data, eguaId: a.eguaId, vetId: a.vetId || null,
      fonte: 'repro', registro: a, cumprido: false,
    });
  }
  return out;
}

const TIPO_META = {
  inseminacao_artificial: { label: 'Inseminação Artificial', short: 'IA', cor: '#7c2d8c', bg: '#f5e8ff' },
  transferencia_embriao:  { label: 'Coleta de Embrião', short: 'CE', cor: '#0e7490', bg: '#cffafe' },
  inovulacao_embriao:     { label: 'Inovulação de Embrião', short: 'IE', cor: '#9333ea', bg: '#f5e8ff' },
  controle_folicular:     { label: 'Controle Folicular', short: 'CF', cor: '#0e7490', bg: '#cffafe' },
  diagnostico_gestacao:   { label: 'Diagnóstico de Gestação', short: 'DG', cor: '#15803d', bg: '#dcfce7' },
  tratamento_uterino:     { label: 'Tratamento Uterino', short: 'TU', cor: '#b91c1c', bg: '#fee2e2' },
  diagnostico_avulso:     { label: 'Diagnóstico', short: 'DX', cor: '#0284c7', bg: '#e0f2fe' },
  // Garanhão (Cadastros → Garanhões). Cobrada como procedimento.
  coleta_semen:           { label: 'Coleta e Avaliação de Sêmen', short: 'CS', cor: '#4338ca', bg: '#e0e7ff' },
  servico_avulso:         { label: 'Outro serviço avulso', short: 'SV', cor: '#c2410c', bg: '#fed7aa' },
};

// ── Coleta e avaliação de sêmen ──────────────────────────────
// Campos guardados em `dados`: volumeMl, concentracao (milhões/mL),
// motilidadeTotal e motilidadeProgressiva (%), vigor (1 a 5),
// morfologiaNormal (%), destinoSemen, doses, destinatario.
const DESTINOS_SEMEN = [
  ['fresco', 'Fresco'],
  ['refrigerado', 'Refrigerado'],
  ['congelado', 'Congelado'],
  ['avaliacao', 'Só avaliação'],
];
// Números digitados no form (aceita vírgula). Vazio ou inválido → null.
const numColeta = (v) => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const fmtNumBr = (n, casas = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas });
// Total de espermatozoides em bilhões = volume (mL) × concentração
// (milhões/mL) ÷ 1000; progressivos = total × motilidade progressiva.
function totaisColetaSemen(d = {}) {
  const vol = numColeta(d.volumeMl);
  const conc = numColeta(d.concentracao);
  if (vol === null || conc === null) return null;
  const total = (vol * conc) / 1000;
  const mp = numColeta(d.motilidadeProgressiva);
  return { total, progressivos: mp === null ? null : (total * mp) / 100 };
}
// Resumo de uma linha: "50 mL · 200 mi/mL · MT 70% · MP 60% · vigor 3 · 8 doses · refrigerado"
function resumoColetaSemen(d = {}) {
  const partes = [];
  const vol = numColeta(d.volumeMl);
  if (vol !== null) partes.push(`${fmtNumBr(vol)} mL`);
  const conc = numColeta(d.concentracao);
  if (conc !== null) partes.push(`${fmtNumBr(conc, 0)} mi/mL`);
  const mt = numColeta(d.motilidadeTotal);
  if (mt !== null) partes.push(`MT ${fmtNumBr(mt, 0)}%`);
  const mp = numColeta(d.motilidadeProgressiva);
  if (mp !== null) partes.push(`MP ${fmtNumBr(mp, 0)}%`);
  if (d.vigor) partes.push(`vigor ${d.vigor}`);
  const doses = numColeta(d.doses);
  if (doses !== null) partes.push(`${fmtNumBr(doses, 0)} dose${doses === 1 ? '' : 's'}`);
  const destino = DESTINOS_SEMEN.find(([k]) => k === d.destinoSemen);
  if (destino) partes.push(destino[1].toLowerCase());
  return partes.join(' · ');
}
// Linhas de detalhe [rótulo, valor] — tela do registro e última anotação.
function linhasColetaSemen(d = {}) {
  const linhas = [];
  const pct = (v) => (numColeta(v) === null ? null : `${fmtNumBr(numColeta(v), 0)}%`);
  const vol = numColeta(d.volumeMl);
  if (vol !== null) linhas.push(['Volume', `${fmtNumBr(vol)} mL`]);
  const conc = numColeta(d.concentracao);
  if (conc !== null) linhas.push(['Concentração', `${fmtNumBr(conc, 0)} milhões/mL`]);
  const tot = totaisColetaSemen(d);
  if (tot) {
    linhas.push(['Total', `${fmtNumBr(tot.total)} bilhões${tot.progressivos !== null ? ` (${fmtNumBr(tot.progressivos)} bi progressivos)` : ''}`]);
  }
  if (pct(d.motilidadeTotal)) linhas.push(['Motilidade total', pct(d.motilidadeTotal)]);
  if (pct(d.motilidadeProgressiva)) linhas.push(['Motilidade progressiva', pct(d.motilidadeProgressiva)]);
  if (d.vigor) linhas.push(['Vigor', `${d.vigor} (1 a 5)`]);
  if (pct(d.morfologiaNormal)) linhas.push(['Morfologia normal', pct(d.morfologiaNormal)]);
  const destino = DESTINOS_SEMEN.find(([k]) => k === d.destinoSemen);
  if (destino) linhas.push(['Destino', destino[1]]);
  const doses = numColeta(d.doses);
  if (doses !== null) linhas.push(['Doses', fmtNumBr(doses, 0)]);
  if (d.destinatario) linhas.push(['Para', d.destinatario]);
  return linhas;
}

// Campos da coleta no formulário do caderno.
function BlocoColetaSemen({ dados, setDado, servicos = [], dataRetorno, setDataRetorno, inputStyle }) {
  const cor = TIPO_META.coleta_semen.cor;
  const bg = TIPO_META.coleta_semen.bg;
  const servico = servicoColetaSemen(servicos);
  const totais = totaisColetaSemen(dados);
  const numero = (campo, props = {}) => (
    <input type="number" inputMode="decimal" min="0" step="any" value={dados[campo] ?? ''}
      onChange={e => setDado(campo, e.target.value)} style={inputStyle} {...props} />
  );
  const chip = (ativo) => ({
    padding: '8px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
    border: `1px solid ${ativo ? cor : 'var(--line)'}`,
    background: ativo ? bg : 'var(--card)', color: ativo ? cor : 'var(--ink-2)',
    cursor: 'pointer', fontFamily: 'var(--sans)',
  });
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <FormField label="Volume (mL)">{numero('volumeMl', { placeholder: 'Ex.: 50' })}</FormField>
        <FormField label="Concentração (milhões/mL)">{numero('concentracao', { placeholder: 'Ex.: 200' })}</FormField>
      </div>
      {totais && (
        <div style={{ margin: '-4px 0 12px', padding: '8px 12px', borderRadius: 8, background: bg, color: cor, fontSize: 12, fontWeight: 600 }}>
          Total: {fmtNumBr(totais.total)} bilhões de espermatozoides
          {totais.progressivos !== null ? ` · ${fmtNumBr(totais.progressivos)} bi progressivos` : ''}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <FormField label="Motilidade total (%)">{numero('motilidadeTotal', { max: 100 })}</FormField>
        <FormField label="Motilidade progressiva (%)">{numero('motilidadeProgressiva', { max: 100 })}</FormField>
      </div>
      <FormField label="Vigor (1 a 5)">
        <div style={{ display: 'flex', gap: 6 }}>
          {['1', '2', '3', '4', '5'].map(v => (
            <button key={v} type="button" onClick={() => setDado('vigor', dados.vigor === v ? '' : v)}
              style={{ ...chip(dados.vigor === v), flex: 1, padding: '8px 0' }}>{v}</button>
          ))}
        </div>
      </FormField>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <FormField label="Morfologia normal (%)">{numero('morfologiaNormal', { max: 100 })}</FormField>
        <FormField label="Doses produzidas">{numero('doses', { inputMode: 'numeric', step: '1' })}</FormField>
      </div>
      <FormField label="Destino do sêmen">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {DESTINOS_SEMEN.map(([v, lbl]) => (
            <button key={v} type="button" onClick={() => setDado('destinoSemen', dados.destinoSemen === v ? '' : v)}
              style={chip(dados.destinoSemen === v)}>{lbl}</button>
          ))}
        </div>
      </FormField>
      <FormField label="Para (égua ou haras)">
        <input value={dados.destinatario || ''} onChange={e => setDado('destinatario', e.target.value)} style={inputStyle} placeholder="Opcional" />
      </FormField>
      <FormField label="Próxima coleta (se houver)">
        <input type="date" value={dataRetorno || ''} onChange={e => setDataRetorno(e.target.value)} style={inputStyle} />
      </FormField>
      {servico ? (
        <div style={{ margin: '-2px 0 12px', fontSize: 11, color: 'var(--ink-3)' }}>
          Na fatura do proprietário: {servico.nome} · {formatBRL(Number(servico.valor) || 0)}
        </div>
      ) : (
        <div style={{
          margin: '-2px 0 12px', padding: '8px 12px', borderRadius: 8,
          background: '#fef3c7', border: '1px solid #f59e0b', fontSize: 11, color: '#78350f',
        }}>
          Para entrar na fatura com valor, cadastre o serviço "Coleta e avaliação de sêmen" em Cadastros → Serviços.
        </div>
      )}
    </>
  );
}

// Helper: égua é receptora?
const ehReceptora = (egua) => {
  if (!egua) return false;
  const cats = egua.categorias || (egua.categoria ? [egua.categoria] : []);
  return cats.includes('Receptora');
};

// Matcher pro insumo Ciosin (usado no CF — Ciosin aborta/reinicia o
// ciclo da receptora, então ela some do kanban após essa aplicação)
const CIOSIN_REGEX = /ciosin|cloprost|prostagland/i;
// Matcher pro insumo Progesterona (injetável e implante são distintos
// por nome na área de serviços de reprodução)
const PROG_INJETAVEL_REGEX = /progester[oô]na.*(injet|hbe|50)|p4.*(injet|hbe)/i;
const PROG_IMPLANTE_REGEX = /progester[oô]na.*(implan|cueter|cuet|crestar)|crestar|cueter|implan.*progester/i;

// Matchers para serviços dos botões de Diagnóstico
const DIAG_MATCHERS = {
  biopsia:  /bi[oó]psia.*endometr|endometr.*bi[oó]psia/i,
  cultura:  /cultura.*antibiograma|antibiograma.*cultura/i,
};

// Matchers usados pra localizar serviços/insumos padrão do Tratamento
// Uterino no catálogo. Buscam por nome case/accent insensitive.
const TU_MATCHERS = {
  // Serviços cobrados adicionalmente à linha base "Tratamento Uterino":
  servTratamentoUterino: /tratamento.*uter/i,
  servOzonio:            /ozonio/i,
  servPrp:               /\bprp\b/i, // serviço cadastrado como "PRP"
  // Insumos:
  ringer:                /ringer.*lact/i,
  aguaOxig:              /(agua|água).*oxigen/i,
  dmso:                  /dmso/i,
  riodeine:              /riodeine|riodine|iodo.*degerm/i,
  botukiller:            /botukiller/i,
  luvaPalpacao:          /luva.*palpa|palpa.*luva/i,
  pipetaRigida:          /pipeta.*r[ií]gida|r[ií]gida.*pipeta/i,
  misoprostol:           /misoprostol/i,
};

function resolverPorMatcher(insumos, regex) {
  return insumos.find(i => regex.test(i.nome || '')) || null;
}
function resolverServicoPorMatcher(servicos, regex) {
  return servicos.find(s => regex.test(s.nome || '')) || null;
}

const fmtDataBr = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y.slice(2)}`;
};

// Soma dias a uma data ISO (yyyy-mm-dd) preservando o formato ISO
const addDias = (iso, n) => {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

// Modal "Agendar visita": égua (inclusive recém-cadastrada, sem
// nenhum registro), data, vet e observação. Vira um card "Visita" no
// kanban da home até a visita ser registrada.
function AgendarVisitaModal({ eguasRepro = [], propRepro = [], vetsExternos = [], currentUser, onClose, onSave }) {
  const amanha = addDias(new Date().toLocaleDateString('sv-SE'), 1);
  const vetPadrao = vetsExternos.some(v => v.id === currentUser?.id) ? currentUser.id : '';
  const [eguaId, setEguaId] = useState('');
  const [data, setData] = useState(amanha);
  const [vetId, setVetId] = useState(vetPadrao);
  const [observacao, setObservacao] = useState('');
  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--card)',
    fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
  };
  const podeSalvar = !!eguaId && !!data;
  const salvar = () => {
    if (!podeSalvar) return;
    const egua = eguasRepro.find(e => e.id === eguaId);
    onSave({
      eguaId, data, vetId: vetId || null, localId: egua?.localId || null,
      observacao: observacao.trim(), autor: currentUser?.nome || '',
    });
  };
  return (
    <Modal onClose={onClose}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 4 }}>Agendar visita</div>
      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 14 }}>
        Aparece no kanban da home no dia marcado. Some quando a visita for registrada no caderno.
      </div>
      <FormField label="Égua *">
        <select value={eguaId} onChange={e => setEguaId(e.target.value)} style={inputStyle}>
          <option value="">— Selecionar —</option>
          {[...eguasRepro].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt')).map(e => {
            const prop = propRepro.find(p => (e.proprietarioIds || [e.proprietarioId]).includes(p.id));
            return <option key={e.id} value={e.id}>{e.nome}{prop ? ` · ${prop.nome}` : ''}</option>;
          })}
        </select>
      </FormField>
      <FormField label="Data *">
        <input type="date" value={data} onChange={e => setData(e.target.value)} style={inputStyle} />
      </FormField>
      {vetsExternos.length > 0 && (
        <FormField label="Veterinário">
          <select value={vetId} onChange={e => setVetId(e.target.value)} style={inputStyle}>
            <option value="">— Sem vet definido —</option>
            {vetsExternos.map(v => <option key={v.id} value={v.id}>{v.nome}</option>)}
          </select>
        </FormField>
      )}
      <FormField label="Observação">
        <input value={observacao} onChange={e => setObservacao(e.target.value)}
          placeholder="Ex.: primeira avaliação, CF" style={inputStyle} />
      </FormField>
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button onClick={onClose} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Fechar</button>
        <button onClick={salvar} disabled={!podeSalvar} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: podeSalvar ? 'pointer' : 'default', fontFamily: 'var(--sans)', opacity: podeSalvar ? 1 : 0.5 }}>Agendar</button>
      </div>
    </Modal>
  );
}

function ReproCaderno({
  registrosRepro, eguasRepro, eguasParaLookup, propRepro, propParaLookup, locaisRepro, vetsExternos, currentUser,
  centraisRepro = [],
  servicos = [], insumos = [],
  preFill = null, onConsumirPreFill,
  addRegistroReproducao, updateRegistroReproducao, deleteRegistroReproducao,
  agendamentos = [], addAgendamentoRepro = null, deleteAgendamentoRepro = null,
}) {
  // Lookup usa dataset completo (todas as éguas/props do workspace,
  // sem filtro por local). Isso evita nome '—' quando o registro é
  // de uma égua cujo localId padrão difere do local visitado.
  const eguasLookup = eguasParaLookup || eguasRepro;
  const propLookup = propParaLookup || propRepro;
  const [busca, setBusca] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editReg, setEditReg] = useState(null);
  const [detalheId, setDetalheId] = useState(null);
  const [novoBase, setNovoBase] = useState(null);
  const [showAgendar, setShowAgendar] = useState(false);
  const hojeIsoCad = new Date().toLocaleDateString('sv-SE');
  // Visitas agendadas ainda não feitas (mesma regra do kanban)
  const visitasPendentes = eventosVisitasAgendadas(agendamentos, registrosRepro, hojeIsoCad)
    .map(ev => ev.registro)
    .sort((a, b) => (a.data || '').localeCompare(b.data || ''));

  // Se veio um preFill (via click em evento), abre o form auto.
  // preFill.editarRegistroId tem prioridade: abre o form em modo edição
  // do registro apontado (usado pelo painel 'Embriões Coletados').
  useEffect(() => {
    if (preFill) {
      if (preFill.editarRegistroId) {
        const reg = (registrosRepro || []).find(r => r.id === preFill.editarRegistroId);
        if (reg) {
          setNovoBase(null);
          setEditReg(reg);
          setShowForm(true);
        }
      } else {
        setEditReg(null);
        setNovoBase(preFill);
        setShowForm(true);
      }
      onConsumirPreFill && onConsumirPreFill();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preFill]);

  const lista = [...(registrosRepro || [])]
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
    .filter(r => {
      if (!busca.trim()) return true;
      const egua = eguasLookup.find(e => e.id === r.eguaId);
      return norm(`${egua?.nome || ''} ${r.tipo || ''}`).includes(norm(busca.trim()));
    });

  const abrirNovo = () => { setEditReg(null); setNovoBase(null); setShowForm(true); };
  const abrirEditar = (r) => { setEditReg(r); setShowForm(true); };
  const abrirDetalhe = (r) => setDetalheId(r.id);

  return (
    <div>
      <TopBar title="Caderno de reprodução" subtitle={`${lista.length} registro${lista.length !== 1 ? 's' : ''}`} action={
        <button onClick={abrirNovo} disabled={eguasRepro.length === 0} style={{
          width: 36, height: 36, borderRadius: 12, background: eguasRepro.length === 0 ? 'var(--soft)' : CORES_TAB_ATIVA,
          display: 'grid', placeItems: 'center', border: 'none', cursor: eguasRepro.length === 0 ? 'default' : 'pointer',
        }}>
          <Icon name="plus" size={18} color="#fff" />
        </button>
      } />
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar por égua ou tipo…" />
      </div>
      {addAgendamentoRepro && eguasRepro.length > 0 && (
        <div style={{ padding: '10px 20px 0' }}>
          <button onClick={() => setShowAgendar(true)} style={{
            width: '100%', padding: '11px 14px', borderRadius: 12,
            border: `1px dashed ${CORES_TAB_ATIVA}`, background: 'transparent', color: CORES_TAB_ATIVA,
            fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}>
            <Icon name="calendar" size={15} color={CORES_TAB_ATIVA} />
            Agendar visita
          </button>
          {visitasPendentes.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, marginBottom: 6 }}>
                Visitas agendadas
              </div>
              {visitasPendentes.map(a => {
                const egua = eguasLookup.find(e => e.id === a.eguaId);
                const vet = vetsExternos.find(v => v.id === a.vetId);
                const atrasada = a.data < hojeIsoCad;
                return (
                  <div key={a.id} style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', marginBottom: 6,
                    background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10,
                    borderLeft: `3px solid ${vet?.cor || CORES_TAB_ATIVA}`,
                  }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)' }}>{egua?.nome || '—'}</div>
                      <div style={{ fontSize: 11, color: atrasada ? '#dc2626' : 'var(--ink-3)' }}>
                        {a.data === hojeIsoCad ? 'Hoje' : fmtDataBrCurto(a.data)}{atrasada ? ' · atrasada' : ''}
                        {vet ? ` · ${vet.nome.split(' ')[0]}` : ''}
                        {a.dados?.observacao ? ` · ${a.dados.observacao}` : ''}
                      </div>
                    </div>
                    {deleteAgendamentoRepro && (
                      <button title="Cancelar visita" onClick={() => {
                        if (window.confirm(`Cancelar a visita de ${egua?.nome || 'égua'}?`)) deleteAgendamentoRepro(a.id);
                      }} style={{
                        width: 28, height: 28, borderRadius: 8, border: '1px solid var(--line)',
                        background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer', fontSize: 14, lineHeight: 1,
                      }}>×</button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {showAgendar && (
        <AgendarVisitaModal
          eguasRepro={eguasRepro} propRepro={propLookup} vetsExternos={vetsExternos} currentUser={currentUser}
          onClose={() => setShowAgendar(false)}
          onSave={(a) => { addAgendamentoRepro(a); setShowAgendar(false); }}
        />
      )}
      <div style={{ padding: '12px 20px 0' }}>
        {eguasRepro.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            Cadastre uma égua antes de registrar atividades.
          </div>
        )}
        {lista.length === 0 && eguasRepro.length > 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            Sem registros{busca ? ' com esse filtro' : ''} ainda. Toque em + pra criar.
          </div>
        )}
        {lista.map(r => {
          const egua = eguasLookup.find(e => e.id === r.eguaId);
          const prop = egua && propLookup.find(p => (egua.proprietarioIds || [egua.proprietarioId]).includes(p.id));
          const vet = vetsExternos.find(v => v.id === r.vetId);
          const local = locaisRepro.find(l => l.id === r.localId);
          const meta = TIPO_META[r.tipo] || {};
          return (
            <button key={r.id} onClick={() => abrirDetalhe(r)} style={{
              width: '100%', textAlign: 'left', cursor: 'pointer',
              background: 'var(--card)', border: '1px solid var(--line)',
              borderLeft: `3px solid ${vet?.cor || meta.cor || CORES_TAB_ATIVA}`,
              borderRadius: 12, padding: '12px 14px', marginBottom: 8,
              color: 'var(--ink)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 10, background: meta.bg || 'var(--soft)', color: meta.cor || 'var(--ink)', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>{meta.label || r.tipo}</span>
                <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>{fmtDataBr(r.data)}</span>
                {vet && (
                  <span style={{ fontSize: 10, color: '#fff', background: vet.cor, padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                    {vet.nome.split(' ')[0]}
                  </span>
                )}
              </div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>{egua?.nome || '—'}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
                {prop?.nome || '—'}{local ? ` · ${local.nome}` : ''}
              </div>
              {r.dataRetorno && (
                <div style={{ fontSize: 11, color: '#b45309', marginTop: 4 }}>
                  ↩ {r.tipo === 'coleta_semen' ? 'Próxima coleta' : 'Retorno'} {fmtDataBr(r.dataRetorno)}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {showForm && (
        <FormRegistroRepro
          registro={editReg}
          novoBase={novoBase}
          eguasRepro={eguasRepro}
          propRepro={propRepro}
          locaisRepro={locaisRepro}
          centraisRepro={centraisRepro}
          vetsExternos={vetsExternos}
          currentUser={currentUser}
          servicos={servicos}
          insumos={insumos}
          registrosRepro={registrosRepro}
          onSave={(payload, extras = []) => {
            if (editReg) {
              updateRegistroReproducao(editReg.id, payload);
            } else {
              addRegistroReproducao(payload);
            }
            extras.forEach(ex => addRegistroReproducao(ex));
            setShowForm(false);
          }}
          onCancel={() => setShowForm(false)}
          updateRegistroReproducao={updateRegistroReproducao}
        />
      )}

      {detalheId && (
        <DetalheRegistroRepro
          registro={registrosRepro.find(r => r.id === detalheId)}
          eguasRepro={eguasLookup}
          propRepro={propLookup}
          locaisRepro={locaisRepro}
          vetsExternos={vetsExternos}
          onClose={() => setDetalheId(null)}
          onEdit={(r) => { setDetalheId(null); abrirEditar(r); }}
          onDelete={(r) => {
            if (window.confirm('Excluir este registro?')) {
              deleteRegistroReproducao(r.id);
              setDetalheId(null);
            }
          }}
          onUpdateDg={(r, campo, valor) => {
            const novosDados = { ...(r.dados || {}) };
            // Se veio no formato "emb:idx:campo" (CE com múltiplos
            // embriões), atualiza dgsEmbrioes[idx][campo]. Também
            // guarda dgsEmbrioes[idx][campo_data] com a data atual
            // pra fatura conseguir localizar o DG.
            const match = /^emb:(\d+):(dg\d+)$/.exec(campo);
            if (match) {
              const idx = Number(match[1]);
              const chave = match[2];
              const qtd = Math.max(1, Number(novosDados.qtdEmbrioes) || 1);
              const arr = Array.isArray(novosDados.dgsEmbrioes) ? [...novosDados.dgsEmbrioes] : [];
              while (arr.length < qtd) arr.push({});
              arr[idx] = { ...(arr[idx] || {}), [chave]: valor };
              if (valor) arr[idx][`${chave}_data`] = new Date().toLocaleDateString('sv-SE');
              else delete arr[idx][`${chave}_data`];
              novosDados.dgsEmbrioes = arr;
            } else {
              novosDados[campo] = valor;
              if (valor) novosDados[`${campo}_data`] = new Date().toLocaleDateString('sv-SE');
              else delete novosDados[`${campo}_data`];
            }
            updateRegistroReproducao(r.id, { dados: novosDados });
          }}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Formulário: IA / TE / Controle folicular / DG
// ─────────────────────────────────────────────────────────────
// Insumos que são obrigatoriamente cobrados em toda IA (luva palpação,
// pipeta inseminação, dose de lubrificante estéril). Buscamos por nome
// no catálogo — repro tem prioridade, haras é fallback.
const DESCARTAVEIS_IA_MATCHERS = [
  { regex: /luva.*palpa|palpa.*luva/i, label: 'luva de palpação' },
  { regex: /pipeta.*insem|insem.*pipeta|pipeta/i, label: 'pipeta de inseminação' },
  { regex: /lubrificante.*est[eé]ril|lubrificante/i, label: 'lubrificante estéril' },
];
// Regra do haras: cada aplicação de insumo injetável cobra também
// 1 agulha + 1 seringa + 1 dose de algodão com álcool. Repetido aqui.
const DESCARTAVEIS_INJECAO_MATCHERS = [
  // Agulha comum: a "Agulha Vácuo" (coleta de sangue) não entra no kit.
  { regex: /agulha(?!.*v[aá]cuo)/i, label: 'agulha' },
  { regex: /seringa/i, label: 'seringa' },
  { regex: /algod[aã]o.*[áa]lcool|[áa]lcool.*algod[aã]o/i, label: 'algodão com álcool' },
];
function _matchInsumos(insumos, matchers) {
  const repro = insumos.filter(i => i.workspaceId === 'repro');
  const haras = insumos.filter(i => (i.workspaceId || 'haras') === 'haras');
  const encontrar = (matcher) => {
    const nomeMatch = (arr) => arr.find(i => matcher.regex.test(i.nome || ''));
    return nomeMatch(repro) || nomeMatch(haras) || null;
  };
  const encontrados = [];
  const faltantes = [];
  for (const m of matchers) {
    const ins = encontrar(m);
    if (ins) encontrados.push({ insumoId: ins.id, qtd: 1, nome: ins.nome });
    else faltantes.push(m.label);
  }
  return { encontrados, faltantes };
}
function resolverDescartaveisIa(insumos) {
  return _matchInsumos(insumos, DESCARTAVEIS_IA_MATCHERS);
}
function resolverDescartaveisInjecao(insumos) {
  return _matchInsumos(insumos, DESCARTAVEIS_INJECAO_MATCHERS);
}

// Deduplica um catálogo (insumos ou serviços) por nome (case/accent
// insensitive), priorizando entradas do workspace 'repro' sobre 'haras'.
// Usado nos dropdowns do form pra evitar mostrar o mesmo item 2 vezes
// quando o vet importou o catálogo do haras.
// Dedup por nome — retorna 1 item por nome normalizado. Estratégia:
// preferir o que tem MAIS informação (score baseado em campos
// preenchidos). Assim, mesmo que existam entradas duplicadas no
// banco (uma do haras e outra do repro), o cadastro mostra apenas 1
// com o melhor dado disponível.
function scoreItem(it) {
  let s = 0;
  if (it.workspaceId === 'haras') s += 2; // Preferir workspace haras (source of truth)
  if (Array.isArray(it.descartaveisObrigatorios) && it.descartaveisObrigatorios.length > 0) s += 3;
  if (Number(it.valorVenda ?? it.valor) > 0) s += 1;
  if (it.fornecedor) s += 1;
  if (it.injetavel) s += 1;
  if (it.indutorOvulacao) s += 1;
  return s;
}
function dedupPorNome(items) {
  const norm2 = (s) => norm(String(s || '').trim());
  const byNome = new Map();
  for (const it of items) {
    const k = norm2(it.nome);
    if (!k) continue;
    const existente = byNome.get(k);
    if (!existente || scoreItem(it) > scoreItem(existente)) {
      byNome.set(k, it);
    }
  }
  return [...byNome.values()];
}

// ─────────────────────────────────────────────────────────────
// Tratamento Uterino — acordeão com 3 sub-procedimentos: Lavagem,
// Infusão, Misoprostol. Cada um empilha insumos + serviços extras
// no payload; o handleSave lê `dados.tu` pra montar tudo. O
// registro salva o tipo `tratamento_uterino` e cobra:
//   - serviço "Tratamento Uterino" (obrigatório, sempre)
//   - serviços extras (Ozonioterapia, PRP) quando marcados
//   - insumos escolhidos + luva palpação (sempre) + pipeta rígida
//     (obrigatória em Infusão)
// ─────────────────────────────────────────────────────────────
function BlocoTratamentoUterino({ dados, setDado, insumos, servicos, inputStyle }) {
  const tu = dados.tu || {};
  const setTu = (patch) => setDado('tu', { ...tu, ...patch });
  const [aberto, setAberto] = useState({
    lavagem: !!tu.lavagem,
    infusao: !!tu.infusao,
    misoprostol: !!tu.misoprostol,
  });

  // Verifica se serviço base "Tratamento Uterino" está cadastrado
  const svcTratamento = resolverServicoPorMatcher(servicos, TU_MATCHERS.servTratamentoUterino);

  const toggleAcordeao = (k) => {
    const novoAberto = !aberto[k];
    setAberto({ ...aberto, [k]: novoAberto });
    if (novoAberto && !tu[k]) {
      setTu({ [k]: { ativo: true } });
    }
  };
  const removerSub = (k) => {
    setAberto({ ...aberto, [k]: false });
    const cp = { ...tu }; delete cp[k];
    setDado('tu', cp);
  };

  return (
    <>
      {!svcTratamento && (
        <div style={{
          background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 10,
          padding: '10px 12px', fontSize: 12, color: '#991b1b', lineHeight: 1.4, marginBottom: 12,
        }}>
          ⚠ Nenhum serviço com nome "Tratamento Uterino" cadastrado. Cadastre em Cadastros → Serviços pra que a fatura cobre o procedimento base.
        </div>
      )}

      <FormField label="Motivo do tratamento">
        <textarea value={tu.motivo || ''} onChange={e => setTu({ motivo: e.target.value })} style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} placeholder="Ex: endometrite pós-cobertura, secreção anormal…" />
      </FormField>

      <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
        Procedimentos aplicados
      </div>

      {/* Acordeão: Lavagem */}
      <AcordeaoTU
        titulo="1. Lavagem Uterina"
        cor="#0e7490"
        aberto={aberto.lavagem}
        onToggle={() => toggleAcordeao('lavagem')}
        onRemover={() => removerSub('lavagem')}
      >
        {aberto.lavagem && (
          <SubLavagem tu={tu} setTu={setTu} insumos={insumos} servicos={servicos} inputStyle={inputStyle} />
        )}
      </AcordeaoTU>

      {/* Acordeão: Infusão */}
      <AcordeaoTU
        titulo="2. Infusão Uterina"
        cor="#7c2d8c"
        aberto={aberto.infusao}
        onToggle={() => toggleAcordeao('infusao')}
        onRemover={() => removerSub('infusao')}
      >
        {aberto.infusao && (
          <SubInfusao tu={tu} setTu={setTu} insumos={insumos} servicos={servicos} inputStyle={inputStyle} />
        )}
      </AcordeaoTU>

      {/* Acordeão: Misoprostol */}
      <AcordeaoTU
        titulo="3. Misoprostol"
        cor="#c2410c"
        aberto={aberto.misoprostol}
        onToggle={() => toggleAcordeao('misoprostol')}
        onRemover={() => removerSub('misoprostol')}
      >
        {aberto.misoprostol && (
          <SubMisoprostol tu={tu} setTu={setTu} insumos={insumos} />
        )}
      </AcordeaoTU>

    </>
  );
}

function AcordeaoTU({ titulo, cor, aberto, onToggle, onRemover, children }) {
  return (
    <div style={{
      background: aberto ? cor + '10' : 'var(--card)',
      border: `1px solid ${aberto ? cor : 'var(--line)'}`,
      borderRadius: 10, padding: aberto ? 12 : 0, marginBottom: 8,
    }}>
      <button type="button" onClick={onToggle} style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 8,
        padding: aberto ? '0 0 10px' : '12px 14px',
        borderBottom: aberto ? `1px solid ${cor}44` : 'none',
        background: 'none', border: 'none', cursor: 'pointer', color: cor, fontFamily: 'var(--sans)',
      }}>
        <Icon name={aberto ? 'chevron-down' : 'chevron-right'} size={14} color={cor} />
        <div style={{ flex: 1, textAlign: 'left', fontSize: 13, fontWeight: 700 }}>{titulo}</div>
        {aberto && (
          <span onClick={(e) => { e.stopPropagation(); onRemover(); }} style={{
            fontSize: 10, color: cor, opacity: 0.7, cursor: 'pointer', padding: '2px 6px', borderRadius: 4,
          }}>remover</span>
        )}
      </button>
      {aberto && <div style={{ paddingTop: 10 }}>{children}</div>}
    </div>
  );
}

// Subcomponente reutilizável: botão-toggle pra insumo com input de qtd
// ─────────────────────────────────────────────────────────────
// Diagnóstico — botões pré-configurados (Biópsia Endometrial,
// Cultura+Antibiograma) + upload de PDF/imagem do resultado. Ao
// salvar, cada botão marcado cobra o serviço correspondente + seus
// descartáveis obrigatórios (configurados em Cadastros → Serviços).
// ─────────────────────────────────────────────────────────────
function BlocoDiagnostico({ dados, setDado, servicos, eguaId, inputStyle }) {
  const dx = dados.dx || {};
  const setDx = (patch) => setDado('dx', { ...dx, ...patch });

  const svcBiopsia = resolverServicoPorMatcher(servicos, DIAG_MATCHERS.biopsia);
  const svcCultura = resolverServicoPorMatcher(servicos, DIAG_MATCHERS.cultura);

  const anexos = dados.anexos || [];
  const [uploading, setUploading] = useState(false);

  const fazerUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!eguaId) { alert('Selecione a égua antes de fazer upload.'); return; }
    setUploading(true);
    try {
      // eslint-disable-next-line global-require
      const { supabase } = require('./utils/supabase');
      const ts = Date.now();
      const clean = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `repro/${eguaId}/${ts}_${clean}`;
      const { error: upErr } = await supabase.storage.from('exames').upload(path, file, {
        upsert: false, contentType: file.type,
      });
      if (upErr) {
        alert('Erro no upload: ' + upErr.message);
        return;
      }
      const { data: pub } = supabase.storage.from('exames').getPublicUrl(path);
      const novo = {
        id: 'anx_' + ts.toString(36),
        nome: file.name,
        url: pub.publicUrl,
        tipo: file.type,
        criadoEm: new Date().toISOString(),
      };
      setDado('anexos', [...anexos, novo]);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const removerAnexo = (id) => {
    if (!window.confirm('Remover este anexo do registro? (o arquivo continua no Storage)')) return;
    setDado('anexos', anexos.filter(a => a.id !== id));
  };

  const btn = (chave, label, svc, cor) => {
    const ativo = !!dx[chave];
    return (
      <button type="button" onClick={() => svc && setDx({ [chave]: !ativo })} disabled={!svc}
        title={!svc ? `Cadastre serviço "${label}" primeiro em Cadastros → Serviços` : ''}
        style={{
          flex: 1, padding: '12px 8px', borderRadius: 10, fontSize: 12, fontWeight: 700,
          border: `1.5px solid ${ativo ? cor : 'var(--line)'}`,
          background: ativo ? cor + '22' : (!svc ? 'var(--soft)' : 'var(--card)'),
          color: !svc ? 'var(--ink-3)' : (ativo ? cor : 'var(--ink-2)'),
          cursor: svc ? 'pointer' : 'not-allowed', fontFamily: 'var(--sans)',
          opacity: !svc ? 0.6 : 1,
        }}>{ativo ? '✓ ' : ''}{label}</button>
    );
  };

  return (
    <>
      <FormField label="Motivo / observação inicial">
        <textarea value={dx.motivo || ''} onChange={e => setDx({ motivo: e.target.value })} style={{ ...inputStyle, minHeight: 50, resize: 'vertical' }} placeholder="Ex: repetição de cio, secreção anormal…" />
      </FormField>

      <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
        Exames solicitados
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {btn('biopsia', 'Biópsia Endometrial', svcBiopsia, '#0284c7')}
        {btn('cultura', 'Cultura e Antibiograma', svcCultura, '#0284c7')}
      </div>

      {/* Anexos */}
      <div style={{
        background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10,
        padding: 12, marginBottom: 12,
      }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
          Resultado do exame (anexos)
        </div>
        {anexos.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--ink-3)', padding: '4px 0 8px' }}>
            Nenhum arquivo anexado. Faça upload do PDF ou imagem do resultado.
          </div>
        )}
        {anexos.map(a => (
          <div key={a.id} style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0',
            borderTop: '1px solid var(--line-soft, var(--line))',
          }}>
            <div style={{ width: 26, height: 26, borderRadius: 6, background: 'var(--soft)', display: 'grid', placeItems: 'center', color: 'var(--ink-3)' }}>
              <Icon name="doc" size={13} />
            </div>
            <a href={a.url} target="_blank" rel="noopener noreferrer" style={{
              flex: 1, minWidth: 0, fontSize: 12, color: 'var(--ink)', textDecoration: 'none',
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}>{a.nome}</a>
            <button type="button" onClick={() => removerAnexo(a.id)} style={{
              width: 26, height: 26, borderRadius: 6, border: '1px solid var(--line)',
              background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer',
              display: 'grid', placeItems: 'center',
            }}>
              <Icon name="x" size={11} />
            </button>
          </div>
        ))}
        <label style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          padding: '10px', marginTop: 6, borderRadius: 8, border: '1px dashed var(--line)',
          cursor: uploading ? 'default' : 'pointer', color: 'var(--ink-2)', fontSize: 12, fontWeight: 600,
          fontFamily: 'var(--sans)',
        }}>
          <Icon name="plus" size={12} />
          {uploading ? 'Enviando…' : 'Anexar PDF ou imagem'}
          <input type="file" accept="application/pdf,image/*" onChange={fazerUpload} disabled={uploading} style={{ display: 'none' }} />
        </label>
      </div>
    </>
  );
}

// Bloco "Insumos adicionais" pros sub-formulários da Lavagem/Infusão.
// Reusa o BlocoInsumosRepro mas com título contextual.
function BlocoInsumosAdicionaisTU({ rotulo = 'Insumos adicionais', insumos, lista, setLista }) {
  const [aberto, setAberto] = useState((lista || []).length > 0);
  if (!aberto) {
    return (
      <button type="button" onClick={() => { setAberto(true); if (!lista?.length) setLista([{ insumoId: '', qtd: 1 }]); }} style={{
        width: '100%', marginTop: 10, padding: '9px 12px', borderRadius: 8,
        border: '1px dashed var(--line)', background: 'transparent',
        color: 'var(--ink-2)', fontSize: 12, fontWeight: 600,
        cursor: 'pointer', fontFamily: 'var(--sans)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
      }}>
        <Icon name="plus" size={12} /> {rotulo}
      </button>
    );
  }
  return (
    <div style={{ marginTop: 10, padding: 10, background: 'var(--soft)', borderRadius: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
          {rotulo}
        </div>
        <button type="button" onClick={() => { setAberto(false); setLista([]); }} style={{
          width: 22, height: 22, borderRadius: 6, border: 'none', background: 'transparent',
          color: 'var(--ink-3)', cursor: 'pointer', display: 'grid', placeItems: 'center',
        }}>
          <Icon name="x" size={10} />
        </button>
      </div>
      <BlocoInsumosRepro insumos={insumos} insumosUsados={lista || []} setInsumosUsados={setLista} />
    </div>
  );
}

// Botão toggle da Antibioticoterapia — expande pra picker de insumos.
function BotaoToggleAntibiotico({ insumos, antibioticos, setAntibioticos }) {
  const [aberto, setAberto] = useState((antibioticos || []).length > 0);
  if (!aberto) {
    return (
      <button type="button" onClick={() => { setAberto(true); if (!antibioticos?.length) setAntibioticos([{ insumoId: '', qtd: 1 }]); }} style={{
        width: '100%', marginTop: 8, padding: '10px 12px', borderRadius: 8,
        border: '1px solid var(--line)', background: 'var(--card)',
        color: 'var(--ink-2)', fontSize: 12, fontWeight: 600,
        cursor: 'pointer', fontFamily: 'var(--sans)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
      }}>
        <Icon name="plus" size={12} /> + Antibioticoterapia
      </button>
    );
  }
  return (
    <div style={{
      marginTop: 8, padding: 10, background: '#f5e8ff',
      border: '1px solid #d8b4fe', borderRadius: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <div style={{ fontSize: 11, color: '#6b21a8', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
          Antibioticoterapia
        </div>
        <button type="button" onClick={() => { setAberto(false); setAntibioticos([]); }} style={{
          width: 22, height: 22, borderRadius: 6, border: 'none', background: 'transparent',
          color: '#6b21a8', cursor: 'pointer', display: 'grid', placeItems: 'center',
        }}>
          <Icon name="x" size={10} />
        </button>
      </div>
      <BlocoInsumosRepro insumos={insumos} insumosUsados={antibioticos || []} setInsumosUsados={setAntibioticos} />
    </div>
  );
}

function BotaoInsumoQtd({ label, ativo, onToggle, valor, onChange, cor, unidade = 'un' }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
      <button type="button" onClick={onToggle} style={{
        flex: 1, textAlign: 'left', padding: '9px 12px', borderRadius: 8,
        border: `1.5px solid ${ativo ? cor : 'var(--line)'}`,
        background: ativo ? cor + '22' : 'var(--card)',
        color: ativo ? cor : 'var(--ink-2)',
        fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
      }}>{ativo ? '✓ ' : '+ '}{label}</button>
      {ativo && (
        <input type="number" min="0" step="0.5" value={valor || ''} onChange={e => onChange(e.target.value)}
          placeholder={unidade} style={{
            width: 90, padding: '8px 10px', borderRadius: 8, border: `1px solid ${cor}55`,
            background: 'var(--bg)', fontSize: 13, color: 'var(--ink)', textAlign: 'right', fontFamily: 'var(--sans)', outline: 'none',
          }} />
      )}
    </div>
  );
}

function SubLavagem({ tu, setTu, insumos, servicos }) {
  const lav = tu.lavagem || {};
  const setLav = (patch) => setTu({ lavagem: { ...lav, ...patch } });
  const items = [
    { slug: 'ringer', label: 'Ringer Lactato', regex: TU_MATCHERS.ringer, cor: '#0e7490' },
    { slug: 'aguaOxig', label: 'Água Oxigenada', regex: TU_MATCHERS.aguaOxig, cor: '#0e7490' },
    { slug: 'dmso', label: 'DMSO', regex: TU_MATCHERS.dmso, cor: '#0e7490' },
    { slug: 'riodeine', label: 'Riodeine Degermante', regex: TU_MATCHERS.riodeine, cor: '#0e7490' },
  ];
  const svcOzonio = resolverServicoPorMatcher(servicos, TU_MATCHERS.servOzonio);
  return (
    <div>
      {items.map(m => {
        const ins = resolverPorMatcher(insumos, m.regex);
        const ativo = lav[m.slug] !== undefined;
        return (
          <div key={m.slug}>
            <BotaoInsumoQtd
              label={`${m.label}${ins ? '' : ' (não cadastrado)'}`}
              ativo={ativo}
              onToggle={() => {
                if (!ins) return;
                if (ativo) { const cp = { ...lav }; delete cp[m.slug]; setLav({ ...cp, [m.slug]: undefined }); }
                else setLav({ [m.slug]: '' });
              }}
              valor={lav[m.slug]}
              onChange={(v) => setLav({ [m.slug]: v })}
              cor={m.cor}
              unidade={ins?.unidade || 'un'}
            />
          </div>
        );
      })}
      <div style={{ marginTop: 10 }}>
        <label style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px',
          background: '#f5e8ff', border: `1px solid ${lav.ozonio ? '#7c2d8c' : '#d8b4fe55'}`,
          borderRadius: 8, cursor: svcOzonio ? 'pointer' : 'not-allowed', opacity: svcOzonio ? 1 : 0.55,
        }}>
          <input type="checkbox" checked={!!lav.ozonio} disabled={!svcOzonio}
            onChange={e => setLav({ ozonio: e.target.checked })}
            style={{ width: 16, height: 16 }} />
          <div style={{ flex: 1, fontSize: 12, color: '#6b21a8' }}>
            <strong>+ Ozonioterapia</strong>
            <div style={{ fontSize: 10, marginTop: 2 }}>{svcOzonio ? 'Cobra o serviço "Ozonioterapia" adicionalmente ao Tratamento Uterino.' : 'Cadastre serviço "Ozonioterapia" pra habilitar.'}</div>
          </div>
        </label>
      </div>
      {/* Insumos adicionais viram picker (Fase 2) — abaixo */}
      <BlocoInsumosAdicionaisTU rotulo="Insumos adicionais" insumos={insumos} lista={lav.adicionais || []} setLista={(v) => setLav({ adicionais: v })} />
    </div>
  );
}

function SubInfusao({ tu, setTu, insumos, servicos }) {
  const inf = tu.infusao || {};
  const setInf = (patch) => setTu({ infusao: { ...inf, ...patch } });
  const svcPrp = resolverServicoPorMatcher(servicos, TU_MATCHERS.servPrp);
  const insPipetaRig = resolverPorMatcher(insumos, TU_MATCHERS.pipetaRigida);
  const insBotu = resolverPorMatcher(insumos, TU_MATCHERS.botukiller);

  return (
    <div>
      <BotaoInsumoQtd
        label={`Botukiller${insBotu ? '' : ' (não cadastrado)'}`}
        ativo={inf.botukiller !== undefined}
        onToggle={() => {
          if (!insBotu) return;
          if (inf.botukiller !== undefined) { const cp = { ...inf }; delete cp.botukiller; setInf({ ...cp, botukiller: undefined }); }
          else setInf({ botukiller: '' });
        }}
        valor={inf.botukiller}
        onChange={(v) => setInf({ botukiller: v })}
        cor="#7c2d8c"
        unidade={insBotu?.unidade || 'un'}
      />
      <div style={{ marginTop: 6, marginBottom: 6 }}>
        <label style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px',
          background: '#f5e8ff', border: `1px solid ${inf.prp ? '#7c2d8c' : '#d8b4fe55'}`,
          borderRadius: 8, cursor: svcPrp ? 'pointer' : 'not-allowed', opacity: svcPrp ? 1 : 0.55,
        }}>
          <input type="checkbox" checked={!!inf.prp} disabled={!svcPrp}
            onChange={e => setInf({ prp: e.target.checked })}
            style={{ width: 16, height: 16 }} />
          <div style={{ flex: 1, fontSize: 12, color: '#6b21a8' }}>
            <strong>+ PRP Intrauterino</strong>
            <div style={{ fontSize: 10, marginTop: 2 }}>{svcPrp ? `Cobra o serviço "${svcPrp.nome}" adicionalmente.` : 'Cadastre um serviço "PRP" pra habilitar.'}</div>
          </div>
        </label>
      </div>

      {/* Antibioticoterapia: botão toggle (Fase 3) */}
      <BotaoToggleAntibiotico
        insumos={insumos}
        antibioticos={inf.antibioticos}
        setAntibioticos={(v) => setInf({ antibioticos: v })}
      />

      {/* Insumos adicionais da infusão (Fase 2) */}
      <BlocoInsumosAdicionaisTU rotulo="Insumos adicionais" insumos={insumos} lista={inf.adicionais || []} setLista={(v) => setInf({ adicionais: v })} />
    </div>
  );
}

function SubMisoprostol({ tu, setTu, insumos }) {
  const mis = tu.misoprostol || {};
  const setMis = (patch) => setTu({ misoprostol: { ...mis, ...patch } });
  const insMiso = resolverPorMatcher(insumos, TU_MATCHERS.misoprostol);
  if (!insMiso) {
    return (
      <div style={{
        background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 8,
        padding: '10px 12px', fontSize: 12, color: '#991b1b', lineHeight: 1.4,
      }}>
        ⚠ Insumo "Misoprostol" não cadastrado. Cadastre em Cadastros → Insumos pra habilitar.
      </div>
    );
  }
  const btn = (chave, label) => {
    const ativo = !!mis[chave];
    return (
      <button type="button" onClick={() => setMis({ [chave]: !ativo })} style={{
        flex: 1, padding: '12px 8px', borderRadius: 10, fontSize: 13, fontWeight: 700,
        border: `1.5px solid ${ativo ? '#c2410c' : 'var(--line)'}`,
        background: ativo ? '#fed7aa' : 'var(--card)',
        color: ativo ? '#7c2d12' : 'var(--ink-2)',
        cursor: 'pointer', fontFamily: 'var(--sans)',
      }}>{ativo ? '✓ ' : ''}{label}</button>
    );
  };
  const total = (mis.cornoDireito ? 1 : 0) + (mis.cornoEsquerdo ? 1 : 0);
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        {btn('cornoDireito', 'Corno Direito')}
        {btn('cornoEsquerdo', 'Corno Esquerdo')}
      </div>
      {total > 0 && (
        <div style={{ fontSize: 11, color: '#c2410c', fontWeight: 600 }}>
          {total}× unidade(s) de Misoprostol na fatura.
        </div>
      )}
    </div>
  );
}

// Bloco "Medicamentos rápidos" — 3 botões no CF pra registrar
// Ciosin (mL, já abre com 1,5), Ocitocina (doses de 2,5 mL) e Firovet
// (doses, oral). Cada um abre um mini-form. Quando salvar, os mL/doses
// são gravados em dados.medRapidos.<slug> e os insumos + descartáveis
// de injeção entram no insumosUsados. Ocitocina cobra 1 kit descartáveis
// POR DOSE; Firovet é oral e não leva kit (regra do time). A Ocitocina
// também aparece na IA e no TU (tiposForaDoCF), sempre em doses.
const MED_RAPIDO = [
  { slug: 'ciosin', label: 'Ciosin', unidade: 'mL', regex: /ciosin/i, cor: '#7c2d8c', modo: 'ml', mlPadrao: 1.5 },
  { slug: 'ocitocina', label: 'Ocitocina', unidade: 'doses', regex: /ocitocina/i, cor: '#0e7490', modo: 'doses', mlPorDose: 2.5, descartaveisPorDose: true, tiposForaDoCF: ['inseminacao_artificial', 'tratamento_uterino'] },
  { slug: 'firovet', label: 'Firovet', unidade: 'doses', regex: /firovet/i, cor: '#c2410c', modo: 'doses', oral: true },
];

// No CF todos os botões; fora dele só onde o medicamento é usado (tiposForaDoCF).
const medNoTipo = (m, tipo) => tipo === 'controle_folicular' || (m.tiposForaDoCF || []).includes(tipo);

function BlocoMedicamentosRapidos({ dados, setDado, insumos, inputStyle, tipo = 'controle_folicular' }) {
  const meds = MED_RAPIDO.filter(m => medNoTipo(m, tipo));
  const medRapidos = dados.medRapidos || {};
  const setMed = (slug, valor) => setDado('medRapidos', { ...medRapidos, [slug]: valor });
  const remover = (slug) => {
    const cp = { ...medRapidos }; delete cp[slug];
    setDado('medRapidos', cp);
  };

  const resolverInsumo = (regex) => {
    const repro = insumos.filter(i => i.workspaceId === 'repro' && regex.test(i.nome || ''));
    const haras = insumos.filter(i => (i.workspaceId || 'haras') === 'haras' && regex.test(i.nome || ''));
    return repro[0] || haras[0] || null;
  };

  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
        Medicamentos aplicados
      </div>

      {/* Botões inline pra abrir cada medicamento */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {meds.map(m => {
          const ativo = medRapidos[m.slug] !== undefined;
          const ins = resolverInsumo(m.regex);
          return (
            <button key={m.slug} type="button" onClick={() => {
              if (ativo) return;
              setMed(m.slug, m.modo === 'ml' ? { ml: m.mlPadrao ? String(m.mlPadrao) : '' } : { doses: '' });
            }} disabled={ativo || !ins} title={!ins ? `Cadastre o insumo "${m.label}" primeiro em Cadastros → Insumos` : ''} style={{
              padding: '8px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
              border: `1px solid ${ativo ? m.cor : 'var(--line)'}`,
              background: ativo ? m.cor + '22' : (!ins ? 'var(--soft)' : 'var(--card)'),
              color: !ins ? 'var(--ink-3)' : (ativo ? m.cor : 'var(--ink-2)'),
              cursor: (ativo || !ins) ? 'default' : 'pointer', fontFamily: 'var(--sans)', opacity: !ins ? 0.6 : 1,
            }}>
              💉 {m.label}
            </button>
          );
        })}
      </div>

      {/* Formulários abertos */}
      {meds.filter(m => medRapidos[m.slug] !== undefined).map(m => {
        const v = medRapidos[m.slug];
        const ins = resolverInsumo(m.regex);
        return (
          <div key={m.slug} style={{
            background: m.cor + '15', border: `1px solid ${m.cor}55`,
            borderRadius: 10, padding: 10, marginBottom: 8,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: m.cor, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                💉 {m.label}
              </div>
              <button type="button" onClick={() => remover(m.slug)} style={{
                width: 22, height: 22, borderRadius: 6, border: 'none', background: 'transparent',
                color: m.cor, cursor: 'pointer', display: 'grid', placeItems: 'center',
              }}>
                <Icon name="x" size={10} />
              </button>
            </div>
            {m.modo === 'ml' && (
              <FormField label={`Quantidade (${m.unidade}) *`}>
                <input type="number" min="0" step="0.5" value={v.ml || ''} onChange={e => setMed(m.slug, { ml: e.target.value })} style={inputStyle} placeholder="Ex: 2" />
              </FormField>
            )}
            {m.modo === 'doses' && (
              <>
                <FormField label={`Doses (${m.unidade}) *`}>
                  <input type="number" min="1" step="1" value={v.doses || ''} onChange={e => setMed(m.slug, { doses: e.target.value })} style={inputStyle} placeholder="Ex: 1" />
                </FormField>
                {m.mlPorDose && v.doses > 0 && (
                  <div style={{ fontSize: 11, color: m.cor, marginBottom: 4 }}>
                    Total: {Number(v.doses) * m.mlPorDose} mL{m.descartaveisPorDose ? ` · ${v.doses}× kit descartáveis (agulha+seringa+álcool)` : ''}
                  </div>
                )}
              </>
            )}
            <div style={{ fontSize: 10, color: m.cor, opacity: 0.85 }}>
              {m.oral
                ? 'Oral — não leva agulha, seringa nem algodão.'
                : 'Cobrado como insumo injetável — agulha, seringa e algodão-álcool empilhados automaticamente.'}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Bloco "Induzir Ovulação" — usado no form do Controle Folicular.
// Só lista insumos marcados como indutorOvulacao=true. O indutor
// escolhido é empilhado no insumosUsados na hora de salvar (via
// dados.indutorOvulacaoId), e como é injetável, os descartáveis
// (agulha/seringa/álcool) são adicionados automaticamente.
function BlocoInduzirOvulacao({ dados, setDado, insumos, data, inputStyle }) {
  const [aberto, setAberto] = useState(!!dados.indutorOvulacaoId);
  const indutores = dedupPorNome(insumos.filter(i => i.indutorOvulacao)).sort((a, b) =>
    (a.nome || '').localeCompare(b.nome || '', 'pt'),
  );

  if (!aberto) {
    return (
      <button type="button" onClick={() => {
        setAberto(true);
        if (!dados.dataInducaoOvulacao) setDado('dataInducaoOvulacao', data || '');
      }} style={{
        width: '100%', padding: '11px 14px', borderRadius: 10,
        border: '1px dashed var(--line)', background: 'var(--soft)',
        color: 'var(--ink-2)', fontSize: 13, fontWeight: 600,
        cursor: 'pointer', fontFamily: 'var(--sans)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        marginBottom: 12,
      }}>
        <Icon name="plus" size={13} /> Induzir Ovulação
      </button>
    );
  }

  const cancelar = () => {
    setAberto(false);
    setDado('indutorOvulacaoId', '');
    setDado('dataInducaoOvulacao', '');
    setDado('horaInducaoOvulacao', '');
  };

  return (
    <div style={{
      background: '#f5e8ff', border: '1px solid #d8b4fe',
      borderRadius: 10, padding: 12, marginBottom: 12,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#6b21a8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          🥚 Indução de ovulação
        </div>
        <button onClick={cancelar} type="button" style={{
          width: 22, height: 22, borderRadius: 6, border: 'none', background: 'transparent',
          color: '#6b21a8', cursor: 'pointer', display: 'grid', placeItems: 'center',
        }}>
          <Icon name="x" size={10} />
        </button>
      </div>

      {indutores.length === 0 && (
        <div style={{ fontSize: 11, color: '#991b1b', background: '#fee2e2', border: '1px solid #fca5a5',
          borderRadius: 8, padding: '8px 10px', marginBottom: 8, lineHeight: 1.4,
        }}>
          Nenhum insumo marcado como indutor de ovulação. Cadastre em Cadastros → Insumos e marque a caixinha "Indutor de ovulação".
        </div>
      )}
      <FormField label="Indutor *">
        <select value={dados.indutorOvulacaoId || ''} onChange={e => setDado('indutorOvulacaoId', e.target.value)} style={inputStyle}>
          <option value="">— Selecionar indutor —</option>
          {indutores.map(i => (
            <option key={i.id} value={i.id}>
              {i.nome}{i.workspaceId === 'haras' ? ' (haras)' : ''}
            </option>
          ))}
        </select>
      </FormField>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
        <FormField label="Dia da indução *">
          <input type="date" value={dados.dataInducaoOvulacao || ''} onChange={e => setDado('dataInducaoOvulacao', e.target.value)} style={inputStyle} />
        </FormField>
        <FormField label="Hora">
          <input type="time" value={dados.horaInducaoOvulacao || ''} onChange={e => setDado('horaInducaoOvulacao', e.target.value)} style={inputStyle} />
        </FormField>
      </div>
      <div style={{ fontSize: 11, color: '#6b21a8', lineHeight: 1.4 }}>
        O indutor é cobrado como injetável (agulha + seringa + álcool). O evento aparece na agenda e vira notificação push no dia às 06h.
      </div>
    </div>
  );
}

// Bloco compartilhado — configura descartáveis obrigatórios do
// serviço (usado no form de Cadastros → Serviços). Mesma estrutura
// {insumoId, qtd} do insumosUsados. Ao criar registro do caderno,
// esses descartáveis são empilhados automaticamente.
function BlocoDescartaveisObrigatorios({ insumos, descartaveis, setDescartaveis }) {
  const addLinha = () => setDescartaveis([...(descartaveis || []), { insumoId: '', qtd: 1 }]);
  const alterar = (i, patch) => setDescartaveis((descartaveis || []).map((u, idx) => idx === i ? { ...u, ...patch } : u));
  const remover = (i) => setDescartaveis((descartaveis || []).filter((_, idx) => idx !== i));

  const opcoes = dedupPorNome((insumos || []).filter(i => i.workspaceId === 'repro' || (i.workspaceId || 'haras') === 'haras'))
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'));

  const inputStyle = {
    padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)',
    background: 'var(--bg)', fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
  };

  return (
    <div style={{ marginBottom: 12, padding: 10, background: 'var(--soft)', borderRadius: 10 }}>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6, fontWeight: 700 }}>
        Descartáveis obrigatórios
      </div>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 8, lineHeight: 1.4 }}>
        Todo registro do caderno com este serviço cobra automaticamente estes insumos na fatura.
      </div>
      {(descartaveis || []).map((u, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 56px 28px', gap: 4, marginBottom: 6, alignItems: 'center' }}>
          <select value={u.insumoId} onChange={e => alterar(i, { insumoId: e.target.value })} style={inputStyle}>
            <option value="">— Insumo —</option>
            {opcoes.map(o => (
              <option key={o.id} value={o.id}>
                {o.nome}{o.workspaceId === 'haras' ? ' (haras)' : ''}
              </option>
            ))}
          </select>
          <input
            type="number" min="0" step="0.5" value={u.qtd}
            onChange={e => alterar(i, { qtd: Number(e.target.value) || 0 })}
            style={{ ...inputStyle, textAlign: 'right' }}
            placeholder="qtd"
          />
          <button onClick={() => remover(i)} style={{
            width: 28, height: 28, borderRadius: 6, border: '1px solid var(--line)',
            background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer',
            display: 'grid', placeItems: 'center', padding: 0,
          }}>
            <Icon name="x" size={11} />
          </button>
        </div>
      ))}
      <button onClick={addLinha} type="button" style={{
        marginTop: 4, padding: '6px 10px', borderRadius: 8,
        border: '1px dashed var(--line)', background: 'transparent',
        color: 'var(--ink-2)', fontSize: 11, fontWeight: 600,
        cursor: 'pointer', fontFamily: 'var(--sans)',
        display: 'flex', alignItems: 'center', gap: 6,
      }}>
        <Icon name="plus" size={11} /> Adicionar descartável
      </button>
    </div>
  );
}

// Bloco compartilhado — adição/remoção de insumos usados no registro
// do caderno. Cada linha: select do insumo + qtd + remover.
function BlocoInsumosRepro({ insumos, insumosUsados, setInsumosUsados, obrigatoriosIds = new Set(), tipo }) {
  const ocitocina = MED_RAPIDO.find(m => m.slug === 'ocitocina');
  const addLinha = () => setInsumosUsados([...insumosUsados, { insumoId: '', qtd: 1 }]);
  const alterar = (i, patch) => setInsumosUsados(insumosUsados.map((u, idx) => idx === i ? { ...u, ...patch } : u));
  const remover = (i) => setInsumosUsados(insumosUsados.filter((_, idx) => idx !== i));

  const opcoes = dedupPorNome(insumos)
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'));

  const inputStyle = {
    padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)',
    background: 'var(--bg)', fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
  };
  const badgeObrig = {
    fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 4,
    background: '#dbeafe', color: '#1e40af', textTransform: 'uppercase', letterSpacing: '0.04em',
    whiteSpace: 'nowrap',
  };

  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
        Insumos utilizados
      </div>
      {insumosUsados.length === 0 && (
        <div style={{ fontSize: 12, color: 'var(--ink-3)', padding: '4px 0 8px' }}>
          Nenhum insumo adicional.
        </div>
      )}
      {insumosUsados.map((u, i) => {
        const isObrig = obrigatoriosIds.has(u.insumoId);
        return (
          <div key={i} style={{ marginBottom: 6 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 64px 28px', gap: 4, alignItems: 'center' }}>
              <select value={u.insumoId} onChange={e => alterar(i, { insumoId: e.target.value })} style={inputStyle}>
                <option value="">— Selecionar insumo —</option>
                {opcoes.map(o => (
                  <option key={o.id} value={o.id}>
                    {o.nome}{o.injetavel ? ' 💉' : ''}{o.workspaceId === 'haras' ? ' (haras)' : ''}
                  </option>
                ))}
              </select>
              <input
                type="number" min="0" step="0.5" value={u.qtd}
                onChange={e => alterar(i, { qtd: Number(e.target.value) || 0 })}
                style={{ ...inputStyle, textAlign: 'right' }}
                placeholder="qtd"
              />
              <button onClick={() => remover(i)} style={{
                width: 32, height: 32, borderRadius: 8, border: '1px solid var(--line)',
                background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer',
                display: 'grid', placeItems: 'center',
              }}>
                <Icon name="x" size={12} />
              </button>
            </div>
            {isObrig && (
              <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={badgeObrig}>Obrig.</span>
                <span>Vem do cadastro do serviço — edite ou remova se não usou nessa.</span>
              </div>
            )}
            {medNoTipo(ocitocina, tipo) && ocitocina.regex.test(insumos.find(x => x.id === u.insumoId)?.nome || '') && (
              <div style={{ fontSize: 10, color: '#0e7490', marginTop: 2 }}>
                💉 Para cobrar agulha, seringa e algodão por dose, lance a Ocitocina pelo botão de doses acima.
              </div>
            )}
          </div>
        );
      })}
      <button onClick={addLinha} type="button" style={{
        marginTop: 4, padding: '8px 12px', borderRadius: 10,
        border: '1px dashed var(--line)', background: 'transparent',
        color: 'var(--ink-2)', fontSize: 12, fontWeight: 600,
        cursor: 'pointer', fontFamily: 'var(--sans)',
        display: 'flex', alignItems: 'center', gap: 6,
      }}>
        <Icon name="plus" size={12} /> Adicionar insumo
      </button>
    </div>
  );
}

// Monta a lista final de insumos de um registro do caderno: manuais +
// automáticos (indutor, medicamentos rápidos + kits, Tratamento Uterino,
// descartáveis do serviço, kit de injetável). Função pura: chamada sempre a
// partir dos MANUAIS, então salvar/editar N vezes dá sempre o mesmo resultado.
function montarInsumosFinais({ manuais, tipo, dados, insumos = [], servicos = [] }) {
  let finalInsumos = (manuais || []).filter(u => u?.insumoId).map(u => ({ insumoId: u.insumoId, qtd: Number(u.qtd) || 0 }));
  const empilhar = (arr) => {
    for (const item of (arr || [])) {
      if (!item?.insumoId) continue;
      if (!finalInsumos.some(u => u.insumoId === item.insumoId)) {
        finalInsumos = [...finalInsumos, { insumoId: item.insumoId, qtd: Number(item.qtd) || 1 }];
      }
    }
  };
  // empilharSomando: quando o insumo já existe, soma a qtd
  // (necessário pra Ocitocina 3× kit descartáveis etc)
  const empilharSomando = (arr, qtdMult = 1) => {
    for (const item of (arr || [])) {
      if (!item?.insumoId) continue;
      const idx = finalInsumos.findIndex(u => u.insumoId === item.insumoId);
      const q = (Number(item.qtd) || 1) * qtdMult;
      if (idx >= 0) finalInsumos[idx] = { ...finalInsumos[idx], qtd: (Number(finalInsumos[idx].qtd) || 0) + q };
      else finalInsumos = [...finalInsumos, { insumoId: item.insumoId, qtd: q }];
    }
  };
  // Kits de descartáveis de injeção — resolvidos 1 vez pra reutilizar
  const { encontrados: descInj } = resolverDescartaveisInjecao(insumos);

  // 0) Indutor de ovulação (CF)
  if (tipo === 'controle_folicular' && dados.indutorOvulacaoId) {
    empilhar([{ insumoId: dados.indutorOvulacaoId, qtd: 1 }]);
  }

  // 0a) Ringer Lactato na Coleta de Embrião — qtd declarada no form
  // (dados.ringerLactatoL em litros). Não entra como obrigatório do serviço
  // porque o volume varia por coleta; é cobrado aqui no salvar.
  if (tipo === 'transferencia_embriao') {
    const litros = Number(dados.ringerLactatoL) || 0;
    if (litros > 0) {
      const insRinger = resolverPorMatcher(insumos, TU_MATCHERS.ringer);
      if (insRinger) empilharSomando([{ insumoId: insRinger.id, qtd: litros }]);
    }
  }

  // 0b) Inovulação de Embrião: progesterona declarada no form.
  // - injetável: empilha N ml do insumo matchado por PROG_INJETAVEL_REGEX
  // - implante: empilha 1 un do insumo matchado por PROG_IMPLANTE_REGEX
  // - nenhuma: não empilha nada
  if (tipo === 'inovulacao_embriao') {
    if (dados.progesteronaTipo === 'injetavel') {
      const ml = Number(dados.progesteronaMl) || 0;
      if (ml > 0) {
        const insProg = resolverPorMatcher(insumos, PROG_INJETAVEL_REGEX);
        if (insProg) empilharSomando([{ insumoId: insProg.id, qtd: ml }]);
      }
    } else if (dados.progesteronaTipo === 'implante') {
      const insImp = resolverPorMatcher(insumos, PROG_IMPLANTE_REGEX);
      if (insImp) empilharSomando([{ insumoId: insImp.id, qtd: 1 }]);
    }
  }

  // 0b) Medicamentos rápidos do CF (Ciosin, Ocitocina, Firovet); fora do
  //     CF só onde o botão aparece (Ocitocina na IA e no TU, 1 kit por dose).
  if (dados.medRapidos) {
    for (const m of MED_RAPIDO) {
      if (!medNoTipo(m, tipo)) continue;
      const v = dados.medRapidos[m.slug];
      if (!v) continue;
      const ins = (insumos.filter(i => i.workspaceId === 'repro' && m.regex.test(i.nome || ''))[0])
        || (insumos.filter(i => (i.workspaceId || 'haras') === 'haras' && m.regex.test(i.nome || ''))[0]);
      if (!ins) continue;
      if (m.modo === 'ml') {
        const qml = Number(v.ml) || 0;
        if (qml > 0) empilharSomando([{ insumoId: ins.id, qtd: qml }]);
        // 1 kit de descartáveis por aplicação
        empilharSomando(descInj, 1);
      } else if (m.modo === 'doses') {
        const nd = Number(v.doses) || 0;
        if (nd <= 0) continue;
        const qtdInsumo = m.mlPorDose ? nd * m.mlPorDose : nd;
        empilharSomando([{ insumoId: ins.id, qtd: qtdInsumo }]);
        // Se descartaveisPorDose=true → 1 kit por dose; senão 1 kit total.
        // Oral (Firovet) não leva kit de injeção.
        if (!m.oral) empilharSomando(descInj, m.descartaveisPorDose ? nd : 1);
      }
    }
  }

  // 0c) Tratamento Uterino: empilha todos os insumos configurados
  //     nos acordeões (lavagem, infusão, misoprostol). Serviços extras
  //     (Ozonio, PRP) são consumidos direto na fatura via dados.tu.*.
  if (tipo === 'tratamento_uterino' && dados.tu) {
    const t = dados.tu;
    // Lavagem: insumos declarados nos botões
    if (t.lavagem) {
      const lav = t.lavagem;
      const matchers = [
        ['ringer', TU_MATCHERS.ringer],
        ['aguaOxig', TU_MATCHERS.aguaOxig],
        ['dmso', TU_MATCHERS.dmso],
        ['riodeine', TU_MATCHERS.riodeine],
      ];
      for (const [slug, rgx] of matchers) {
        const q = Number(lav[slug]) || 0;
        if (q <= 0) continue;
        const ins = resolverPorMatcher(insumos, rgx);
        if (ins) empilharSomando([{ insumoId: ins.id, qtd: q }]);
      }
      if (Array.isArray(lav.adicionais)) empilharSomando(lav.adicionais);
    }
    // Infusão: botukiller + antibioticoterapia + adicionais
    if (t.infusao) {
      const inf = t.infusao;
      const qBotu = Number(inf.botukiller) || 0;
      if (qBotu > 0) {
        const insBotu = resolverPorMatcher(insumos, TU_MATCHERS.botukiller);
        if (insBotu) empilharSomando([{ insumoId: insBotu.id, qtd: qBotu }]);
      }
      if (Array.isArray(inf.antibioticos)) empilharSomando(inf.antibioticos);
      if (Array.isArray(inf.adicionais)) empilharSomando(inf.adicionais);
    }
    // Misoprostol: 1 unidade por corno marcado
    if (t.misoprostol) {
      const nMiso = (t.misoprostol.cornoDireito ? 1 : 0) + (t.misoprostol.cornoEsquerdo ? 1 : 0);
      if (nMiso > 0) {
        const insMiso = resolverPorMatcher(insumos, TU_MATCHERS.misoprostol);
        if (insMiso) empilharSomando([{ insumoId: insMiso.id, qtd: nMiso }]);
      }
    }
  }

  // 1) Descartáveis obrigatórios vêm SÓ do cadastro do serviço.
  // Usuário configura em Cadastros → Serviços → editar → bloco
  // "Descartáveis obrigatórios". Não há mais fallback hardcoded.
  const padrao = servicosPadrao(servicos);
  let svcsVinculados = [];
  if (tipo === 'inseminacao_artificial' && padrao.ia) svcsVinculados.push(padrao.ia);
  else if (tipo === 'transferencia_embriao') {
    const svTe = servicoTeParaResultado(servicos, dados.resultado);
    if (svTe) svcsVinculados.push(svTe);
  }
  else if (tipo === 'inovulacao_embriao') {
    // Resolve o serviço de Inovulação por nome. Usuária cadastra em
    // Serviços; descartáveis obrigatórios vêm dele.
    const svInov = servicos.find(s => /inovul/i.test(s.nome || ''));
    if (svInov) svcsVinculados.push(svInov);
  }
  else if (tipo === 'servico_avulso' && dados.servicoId) {
    const sv = servicos.find(s => s.id === dados.servicoId);
    if (sv) svcsVinculados.push(sv);
  } else if (tipo === 'coleta_semen') {
    const sv = servicoColetaSemen(servicos);
    if (sv) svcsVinculados.push(sv);
  } else if (tipo === 'tratamento_uterino') {
    const svcTU = resolverServicoPorMatcher(servicos, TU_MATCHERS.servTratamentoUterino);
    if (svcTU) svcsVinculados.push(svcTU);
    if (dados.tu?.lavagem?.ozonio) {
      const sv = resolverServicoPorMatcher(servicos, TU_MATCHERS.servOzonio);
      if (sv) svcsVinculados.push(sv);
    }
    if (dados.tu?.infusao?.prp) {
      const sv = resolverServicoPorMatcher(servicos, TU_MATCHERS.servPrp);
      if (sv) svcsVinculados.push(sv);
    }
  } else if (tipo === 'diagnostico_avulso') {
    if (dados.dx?.biopsia) {
      const sv = resolverServicoPorMatcher(servicos, DIAG_MATCHERS.biopsia);
      if (sv) svcsVinculados.push(sv);
    }
    if (dados.dx?.cultura) {
      const sv = resolverServicoPorMatcher(servicos, DIAG_MATCHERS.cultura);
      if (sv) svcsVinculados.push(sv);
    }
  }
  for (const svc of svcsVinculados) {
    if (Array.isArray(svc.descartaveisObrigatorios) && svc.descartaveisObrigatorios.length > 0) {
      empilhar(svc.descartaveisObrigatorios);
    }
  }

  // 2) Para cada insumo injetável adicionado manualmente pelo vet
  //    (que ainda não vem de medRapidos), garante 1 kit descartáveis.
  const temInjetavel = finalInsumos.some(u => {
    const ins = insumos.find(i => i.id === u.insumoId);
    return ins && ins.injetavel;
  });
  if (temInjetavel) empilhar(descInj);
  return finalInsumos;
}

// Obrigatórios dos serviços vinculados ao tipo+dados do registro.
// Fonte: cadastro de serviço (campo descartaveisObrigatorios), com a
// mesma lógica de match que montarInsumosFinais usa internamente —
// extraída pra ser consumida também pelo formulário, que pré-popula a
// lista editável de insumos para o usuário poder ajustar quantidade.
function obrigatoriosDoServico(tipo, dados = {}, servicos = []) {
  const padrao = servicosPadrao(servicos);
  const svcs = [];
  if (tipo === 'inseminacao_artificial' && padrao.ia) svcs.push(padrao.ia);
  else if (tipo === 'transferencia_embriao') {
    // CE+ e CE− têm descartáveis obrigatórios diferentes. Escolhe pelo
    // resultado marcado no form; se ainda não marcado, usa o fallback
    // (genérico/negativo) definido em servicoTeParaResultado.
    const svTe = servicoTeParaResultado(servicos, dados.resultado);
    if (svTe) svcs.push(svTe);
  }
  else if (tipo === 'inovulacao_embriao') {
    const svInov = servicos.find(s => /inovul/i.test(s.nome || ''));
    if (svInov) svcs.push(svInov);
  }
  else if (tipo === 'servico_avulso' && dados.servicoId) {
    const sv = servicos.find(s => s.id === dados.servicoId);
    if (sv) svcs.push(sv);
  } else if (tipo === 'coleta_semen') {
    const sv = servicoColetaSemen(servicos);
    if (sv) svcs.push(sv);
  } else if (tipo === 'tratamento_uterino') {
    const svcTU = resolverServicoPorMatcher(servicos, TU_MATCHERS.servTratamentoUterino);
    if (svcTU) svcs.push(svcTU);
    if (dados.tu?.lavagem?.ozonio) {
      const sv = resolverServicoPorMatcher(servicos, TU_MATCHERS.servOzonio);
      if (sv) svcs.push(sv);
    }
    if (dados.tu?.infusao?.prp) {
      const sv = resolverServicoPorMatcher(servicos, TU_MATCHERS.servPrp);
      if (sv) svcs.push(sv);
    }
  } else if (tipo === 'diagnostico_avulso') {
    if (dados.dx?.biopsia) {
      const sv = resolverServicoPorMatcher(servicos, DIAG_MATCHERS.biopsia);
      if (sv) svcs.push(sv);
    }
    if (dados.dx?.cultura) {
      const sv = resolverServicoPorMatcher(servicos, DIAG_MATCHERS.cultura);
      if (sv) svcs.push(sv);
    }
  }
  const lista = [];
  const vistos = new Set();
  for (const sv of svcs) {
    for (const d of (sv.descartaveisObrigatorios || [])) {
      if (!d?.insumoId || vistos.has(d.insumoId)) continue;
      vistos.add(d.insumoId);
      lista.push({ insumoId: d.insumoId, qtd: Number(d.qtd) || 1 });
    }
  }
  return lista;
}

// Insumos editáveis mostrados no formulário. Antes: só os manuais
// (automáticos — descartáveis obrigatórios, medRapidos, TU — eram
// adicionados só no salvar e nunca ficavam visíveis). Novo: devolve
// tudo o que já está salvo no registro, pra o usuário ver e ajustar
// quantidade dos obrigatórios por registro (ex: "nessa IA usei 2
// luvas", "nesse CE não usei o ringer"). Edits sobrevivem ao resave
// porque empilhar() em montarInsumosFinais já faz dedup por insumoId.
function derivarManuaisLegado(registro, _insumos, _servicos) {
  if (!registro) return [];
  if (Array.isArray(registro.dados?.insumosManuais)) {
    // Rascunho pós-nova lógica: manuais já incluem os obrigatórios que
    // o usuário manteve/editou. Devolve direto.
    return registro.dados.insumosManuais;
  }
  // Legacy: devolve insumosUsados completo pra o usuário ver tudo.
  return (registro.insumosUsados || []).map(u => ({ insumoId: u.insumoId, qtd: Number(u.qtd) || 0 }));
}

// Card compacto mostrando a última anotação da égua selecionada no form.
// Mostra campos relevantes por tipo (CF, IA, TE, DG, tratamento, avulso),
// pra guiar a decisão do próximo passo sem precisar sair do form.
function UltimaAnotacaoEgua({ eguaId, eguasRepro = [], propRepro = [], locaisRepro = [], vetsExternos = [], registrosRepro = [], servicos = [], insumos = [], ignorarRegistroId = null }) {
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const ultimo = useMemo(() => {
    if (!eguaId) return null;
    return [...(registrosRepro || [])]
      .filter(r => r.eguaId === eguaId && r.id !== ignorarRegistroId)
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0] || null;
  }, [eguaId, registrosRepro, ignorarRegistroId]);
  if (!ultimo) return null;
  const egua = eguasRepro.find(e => e.id === eguaId);

  const d = ultimo.dados || {};
  const meta = TIPO_META[ultimo.tipo] || { label: ultimo.tipo, cor: 'var(--ink-3)', bg: 'var(--soft)' };
  const linhas = [];

  if (ultimo.tipo === 'controle_folicular') {
    if (d.ovarEsquerdo) linhas.push(['OE', d.ovarEsquerdo]);
    if (d.ovarioDireito) linhas.push(['OD', d.ovarioDireito]);
    if (d.edemaUterino) linhas.push(['Edema', d.edemaUterino]);
    if (d.tonusUterino) linhas.push(['Tônus uterino', d.tonusUterino]);
    if (d.tonusCervical) linhas.push(['Tônus cervical', d.tonusCervical]);
    if (d.presencaLiquido) linhas.push(['Líquido', d.presencaLiquido]);
    if (d.liquidoLivre) linhas.push(['Líquido livre', d.liquidoLivre]);
    if (d.induzirOvulacao) linhas.push(['Indução', `${d.horarioOvulacao || '—'}`]);
    const med = d.medRapidos || {};
    const medResumo = [];
    for (const [slug, v] of Object.entries(med)) {
      if (!v) continue;
      if (v.ml) medResumo.push(`${slug} ${v.ml}ml`);
      else if (v.doses) medResumo.push(`${slug} ${v.doses}d`);
    }
    if (medResumo.length) linhas.push(['Medicação', medResumo.join(', ')]);
  } else if (ultimo.tipo === 'inseminacao_artificial') {
    if (d.garanhao) linhas.push(['Garanhão', d.garanhao]);
    if (d.qtdPalhetas) linhas.push(['Palhetas', String(d.qtdPalhetas)]);
    if (d.ovulacoes != null && d.ovulacoes !== '') linhas.push(['Ovulações', String(d.ovulacoes)]);
    if (d.momento) linhas.push(['Momento', d.momento === 'pre_ovulacao' ? 'Pré-ovulação' : 'Pós-ovulação']);
    if (d.destino) linhas.push(['Destino', d.destino === 'prenhez' ? 'Prenhez' : 'Transferência']);
    if (d.dataColetaAgendada) linhas.push(['Coleta agendada', fmtDataBr(d.dataColetaAgendada)]);
  } else if (ultimo.tipo === 'transferencia_embriao') {
    if (d.resultado) linhas.push(['Resultado', d.resultado]);
    if (d.qtdEmbrioes) linhas.push(['Embriões', String(d.qtdEmbrioes)]);
    if (d.receptora) linhas.push(['Receptora', d.receptora]);
  } else if (ultimo.tipo === 'diagnostico_gestacao') {
    if (d.dgTipo) linhas.push(['Fase', d.dgTipo]);
    if (d.resultado) linhas.push(['Resultado', d.resultado]);
    if (d.qtdEmbrioes) linhas.push(['Embriões', String(d.qtdEmbrioes)]);
  } else if (ultimo.tipo === 'tratamento_uterino') {
    const tu = d.tu || {};
    const tags = [];
    if (tu.lavagem?.ringer) tags.push(`Ringer ${tu.lavagem.ringer}L`);
    if (tu.lavagem?.ozonio) tags.push('Ozônio');
    if (tu.infusao?.botukiller) tags.push(`Botukiller ${tu.infusao.botukiller}`);
    if (tu.infusao?.prp) tags.push('PRP');
    if (tu.misoprostol?.cornoDireito || tu.misoprostol?.cornoEsquerdo) {
      const n = (tu.misoprostol.cornoDireito ? 1 : 0) + (tu.misoprostol.cornoEsquerdo ? 1 : 0);
      tags.push(`Misoprostol ${n} corno(s)`);
    }
    if (tags.length) linhas.push(['Tratamento', tags.join(' · ')]);
  } else if (ultimo.tipo === 'servico_avulso') {
    const sv = servicos.find(s => s.id === d.servicoId);
    if (sv) linhas.push(['Serviço', sv.nome]);
    if (d.valorCobrado) linhas.push(['Valor', `R$ ${Number(d.valorCobrado).toFixed(2).replace('.', ',')}`]);
  } else if (ultimo.tipo === 'diagnostico_avulso') {
    const dx = d.dx || {};
    if (dx.biopsia) linhas.push(['Dx', 'Biópsia endometrial']);
    if (dx.cultura) linhas.push(['Dx', 'Cultura + antibiograma']);
  } else if (ultimo.tipo === 'coleta_semen') {
    linhas.push(...linhasColetaSemen(d));
  }
  // Ocitocina em doses também na IA e no TU.
  if (ultimo.tipo !== 'controle_folicular') {
    for (const m of MED_RAPIDO) {
      const v = d.medRapidos?.[m.slug];
      if (v?.doses && medNoTipo(m, ultimo.tipo)) linhas.push(['Medicação', `${m.slug} ${v.doses}d`]);
    }
  }

  // Insumos usados: lista compacta
  const insumosLinhas = (ultimo.insumosUsados || [])
    .map(u => {
      const ins = insumos.find(i => i.id === u.insumoId);
      if (!ins) return null;
      return `${ins.nome} ×${u.qtd}${ins.unidade && ins.unidade !== 'un' ? ' ' + ins.unidade : ''}`;
    })
    .filter(Boolean);

  if (d.observacoes) linhas.push(['Obs', d.observacoes.length > 60 ? d.observacoes.slice(0, 57) + '…' : d.observacoes]);

  return (
    <div style={{
      background: meta.bg || '#f5e8ff', border: `1px solid ${meta.cor}30`,
      borderLeft: `3px solid ${meta.cor}`,
      borderRadius: 10, padding: '10px 12px', marginBottom: 12,
      fontFamily: 'var(--sans)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{
          fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em',
          color: meta.cor,
        }}>Última anotação · {meta.label}</span>
        <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>{fmtDataBr(ultimo.data)}</span>
      </div>
      {linhas.length === 0 && insumosLinhas.length === 0 && (
        <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Sem detalhes registrados.</div>
      )}
      {linhas.map(([k, v]) => (
        <div key={k} style={{ display: 'flex', gap: 8, fontSize: 12, color: 'var(--ink-2)', padding: '2px 0' }}>
          <span style={{ color: 'var(--ink-3)', minWidth: 95 }}>{k}</span>
          <span style={{ color: 'var(--ink)', flex: 1 }}>{v}</span>
        </div>
      ))}
      {insumosLinhas.length > 0 && (
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6, paddingTop: 6, borderTop: `1px solid ${meta.cor}20` }}>
          <span style={{ color: 'var(--ink-3)' }}>Insumos: </span>
          <span style={{ color: 'var(--ink-2)' }}>{insumosLinhas.join(', ')}</span>
        </div>
      )}

      {/* Botão pra ver histórico completo da égua (modal flutuante por
          cima do form, pra não perder o rascunho sendo preenchido). */}
      {egua && (
        <div style={{ marginTop: 8, paddingTop: 6, borderTop: `1px solid ${meta.cor}20`, display: 'flex' }}>
          <button
            type="button"
            onClick={() => setMostrarHistorico(true)}
            style={{
              background: 'transparent', border: 'none', color: meta.cor,
              fontSize: 11, fontWeight: 700, cursor: 'pointer',
              fontFamily: 'var(--sans)', padding: 0,
              display: 'flex', alignItems: 'center', gap: 4,
            }}
          >
            <Icon name="clock" size={11} /> Ver histórico {ehGaranhao(egua) ? 'do garanhão' : 'da égua'}
          </button>
        </div>
      )}

      {mostrarHistorico && egua && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 10001,
          background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'stretch', justifyContent: 'center',
        }} onClick={() => setMostrarHistorico(false)}>
          <div
            style={{
              background: 'var(--bg)', width: '100%', maxWidth: 480,
              overflowY: 'auto', boxShadow: '0 0 40px rgba(0,0,0,0.3)',
            }}
            onClick={e => e.stopPropagation()}
          >
            <HistoricoEgua
              egua={egua}
              registrosRepro={registrosRepro}
              vetsExternos={vetsExternos}
              locaisRepro={locaisRepro}
              propRepro={propRepro}
              onBack={() => setMostrarHistorico(false)}
              onOpenRegistro={() => setMostrarHistorico(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function FormRegistroRepro({ registro, novoBase = null, eguasRepro, propRepro, locaisRepro, centraisRepro = [], vetsExternos = [], currentUser, servicos = [], insumos = [], registrosRepro = [], onSave, onCancel, updateRegistroReproducao = null }) {
  // Data local (toISOString é UTC: depois das 21h caía no dia seguinte e
  // o registro do último dia do mês ia para a fatura do mês seguinte).
  const hoje = new Date().toLocaleDateString('sv-SE');
  // Registro de égua (o padrão) ou de garanhão. No registro novo o vet troca
  // no topo do formulário; na edição vale o do próprio registro. Vindo do
  // card do garanhão (ou de um retorno dele na agenda), já abre em garanhão.
  const ehRegistroDeGaranhao = (r) => !!r
    && (r.tipo === 'coleta_semen' || ehGaranhao(eguasRepro.find(e => e.id === r.eguaId)));
  const modoInicial = ehRegistroDeGaranhao(registro || novoBase) ? 'garanhao' : 'egua';
  const [modo, setModo] = useState(modoInicial);

  // Chave do rascunho: por id (editando) ou por sessão nova, uma para égua e
  // outra para garanhão: o rascunho de uma coleta nunca abre o form de égua.
  // Rascunho protege contra crash/queda de rede — restaurado no next open.
  const chaveRascunho = (m) => (registro?.id
    ? `epona_repro_draft_edit_${registro.id}`
    : `epona_repro_draft_new_${m === 'garanhao' ? 'garanhao_' : ''}${currentUser?.id || 'anon'}`);
  const draftKey = chaveRascunho(modo);
  const lerRascunho = (chave) => {
    try {
      const raw = localStorage.getItem(chave);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  };
  // Rascunho de registro novo só vale no modo dele.
  const rascunhoServe = (r, m) => (m === 'garanhao'
    ? TIPOS_GARANHAO.includes(r.tipo) && (!r.eguaId || ehGaranhao(eguasRepro.find(e => e.id === r.eguaId)))
    : !ehRegistroDeGaranhao(r));
  // Assinatura do registro salvo: um rascunho de edição só vale se foi feito
  // sobre ESTA versão do registro. Antes, um rascunho velho sobrescrevia
  // dados mais novos (ex.: DG45 marcado depois) e a cobrança se perdia.
  const assinaturaRegistro = registro
    ? JSON.stringify([registro.tipo, registro.data, registro.eguaId, registro.dados, registro.insumosUsados])
    : null;
  // Lido uma vez, ao abrir.
  const [rascunho] = useState(() => {
    // Registro novo vindo da agenda/fatura (novoBase): não reaproveita rascunho
    // de outro registro (podia cair em outra égua/proprietário).
    if (!registro && novoBase) return null;
    const r = lerRascunho(chaveRascunho(modoInicial));
    if (!r) return null;
    if (registro) return r.__base === assinaturaRegistro ? r : null;
    if (rascunhoServe(r, modoInicial)) return r;
    // Rascunho de garanhão que ficou na chave das éguas (antes do seletor):
    // passa para a chave do garanhão e o formulário abre limpo, em égua.
    try {
      if (!lerRascunho(chaveRascunho('garanhao')) && rascunhoServe(r, 'garanhao')) {
        localStorage.setItem(chaveRascunho('garanhao'), JSON.stringify(r));
      }
      localStorage.removeItem(chaveRascunho(modoInicial));
    } catch {}
    return null;
  });

  // Prioridade: editando um registro > rascunho > novoBase (agenda) > padrão vazio.
  const init = registro ? {
    ...registro,
    // Na edição o formulário mostra só os insumos MANUAIS; os automáticos
    // (medicamentos rápidos, kits, TU, descartáveis do serviço) são
    // recalculados no salvar. Antes eles eram somados de novo a cada edição.
    insumosUsados: derivarManuaisLegado(registro, insumos, servicos),
    // Se há rascunho da edição, usa (permite continuar de onde parou)
    ...(rascunho || {}),
  } : (rascunho || {
    data: novoBase?.data || hoje,
    // CF é o tipo mais comum na rotina, então vira o default.
    tipo: novoBase?.tipo || 'controle_folicular',
    dados: novoBase?.dados || {},
    dataRetorno: '',
    eguaId: novoBase?.eguaId || '',
    localId: novoBase?.localId || '',
  });

  // Visita ou retorno agendado de um garanhão chega aqui como CF: no modo
  // garanhão, troca pela coleta de sêmen (CF, IA etc. são de égua).
  const tipoInicial = (() => {
    const t = init.tipo || 'controle_folicular';
    if (registro) return t;
    if (modoInicial === 'garanhao') return TIPOS_GARANHAO.includes(t) ? t : 'coleta_semen';
    return t === 'coleta_semen' ? 'controle_folicular' : t;
  })();
  const [tipo, setTipo] = useState(tipoInicial);
  const [data, setData] = useState(init.data || hoje);
  const [eguaId, setEguaId] = useState(init.eguaId || '');
  const [localId, setLocalId] = useState(init.localId || '');
  const [dados, setDados] = useState(init.dados || {});
  const [dataRetorno, setDataRetorno] = useState(init.dataRetorno || '');
  const [insumosUsados, setInsumosUsados] = useState(init.insumosUsados || registro?.insumosUsados || []);
  const [rascunhoIndicador, setRascunhoIndicador] = useState(!!rascunho);

  // Auto-save: grava rascunho no localStorage a cada mudança. Só depois de
  // uma alteração real do usuário (abrir e fechar não cria rascunho).
  const primeiraRenderRef = useRef(true);
  const pularAutoSaveRef = useRef(false);
  useEffect(() => {
    if (primeiraRenderRef.current) { primeiraRenderRef.current = false; return; }
    // Trocar entre Égua e Garanhão não é preenchimento: não grava rascunho.
    if (pularAutoSaveRef.current) { pularAutoSaveRef.current = false; return; }
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        tipo, data, eguaId, localId, dados, dataRetorno, insumosUsados,
        __base: assinaturaRegistro,
      }));
      setRascunhoIndicador(true);
    } catch {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, data, eguaId, localId, dados, dataRetorno, insumosUsados, draftKey]);
  const limparRascunho = () => { try { localStorage.removeItem(draftKey); } catch {}; setRascunhoIndicador(false); };

  const eguaSel = eguasRepro.find(e => e.id === eguaId);

  // Os tipos mostrados já são os do modo (égua ou garanhão): o animal serve.
  const trocarTipo = (k) => {
    setTipo(k);
    setDados({});
  };

  // Égua ↔ Garanhão (só em registro novo). Cada modo tem o próprio
  // rascunho: ao trocar, retoma o do outro modo, se houver.
  const trocarModo = (m) => {
    if (registro || m === modo) return;
    const r = lerRascunho(chaveRascunho(m));
    const salvo = r && rascunhoServe(r, m) ? r : null;
    pularAutoSaveRef.current = true;
    setModo(m);
    if (salvo) {
      setTipo(salvo.tipo);
      setData(salvo.data || hoje);
      setEguaId(salvo.eguaId || '');
      setLocalId(salvo.localId || '');
      setDados(salvo.dados || {});
      setDataRetorno(salvo.dataRetorno || '');
      setInsumosUsados(salvo.insumosUsados || []);
    } else {
      setTipo(m === 'garanhao' ? 'coleta_semen' : 'controle_folicular');
      setDados({});
      setDataRetorno('');
      if (eguaSel && ehGaranhao(eguaSel) !== (m === 'garanhao')) setEguaId('');
    }
    setRascunhoIndicador(!!salvo);
  };

  // Se a égua tem local padrão, sugere ao selecionar
  useEffect(() => {
    if (!localId && eguaSel?.localId) setLocalId(eguaSel.localId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eguaId]);

  const setDado = (k, v) => setDados(d => ({ ...d, [k]: v }));

  // IDs dos insumos obrigatórios do serviço vinculado ao tipo/dados
  // atuais. Usado tanto pra pré-popular insumosUsados no init quanto pra
  // o badge "obrig." nas linhas. Memoizado pra não recomputar a cada tecla.
  //
  // Filtra obrigatórios cujo insumoId não existe mais no catálogo visível:
  // antes esses vinham como linhas vazias "— Selecionar insumo —" com badge
  // "Obrig." (ex.: 4 descartáveis do serviço CE apontando pra IDs deletados).
  const insumosDisponiveisIds = useMemo(() => new Set(insumos.map(i => i.id)), [insumos]);
  const obrigatoriosBruto = useMemo(
    () => obrigatoriosDoServico(tipo, dados, servicos),
    [tipo, dados, servicos],
  );
  const obrigatoriosOrfaosCount = obrigatoriosBruto.filter(o => !insumosDisponiveisIds.has(o.insumoId)).length;
  const obrigatoriosAtuais = useMemo(
    () => obrigatoriosBruto.filter(o => insumosDisponiveisIds.has(o.insumoId)),
    [obrigatoriosBruto, insumosDisponiveisIds],
  );
  const obrigatoriosIds = useMemo(
    () => new Set(obrigatoriosAtuais.map(o => o.insumoId)),
    [obrigatoriosAtuais],
  );

  // Pré-popular obrigatórios no insumosUsados.
  // Guarda os obrigatórios da iteração anterior pra saber quais vieram
  // "automático" e precisam sair ao trocar o tipo (ex: trocar IA → CF
  // antes removia só os obrigatórios de IA que não eram de CF; os
  // adicionados manualmente pelo usuário continuam intactos).
  const obrigatoriosAnterioresRef = useRef(new Set());
  useEffect(() => {
    const idsNovos = obrigatoriosIds;
    const idsAntigos = obrigatoriosAnterioresRef.current;
    setInsumosUsados(prev => {
      // Remove itens que vieram de obrigatórios anteriores e não estão
      // mais nos obrigatórios atuais (significam resíduo da troca de tipo).
      let base = prev.filter(u => !(idsAntigos.has(u.insumoId) && !idsNovos.has(u.insumoId)));
      // Adiciona obrigatórios ausentes com a qty padrão do catálogo.
      for (const ob of obrigatoriosAtuais) {
        if (!base.some(u => u.insumoId === ob.insumoId)) {
          base = [...base, { insumoId: ob.insumoId, qtd: ob.qtd }];
        }
      }
      // Nada mudou: devolve o mesmo array. Assim abrir e fechar o
      // formulário não grava rascunho.
      return base.length === prev.length && base.every((u, i) => u === prev[i]) ? prev : base;
    });
    obrigatoriosAnterioresRef.current = idsNovos;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obrigatoriosAtuais]);

  // Datas automáticas com base no tipo
  useEffect(() => {
    if (!data) return;
    // IA que vira TE agenda a coleta em +9 dias (editável)
    if (tipo === 'inseminacao_artificial' && dados.destino === 'transferencia' && !dados.dataColetaAgendada) {
      setDado('dataColetaAgendada', addDias(data, 9));
    }
    // Troca transferência → prenhez: apaga coleta agendada e seta
    // dataRetorno em +12 dias (primeiro DG). Se a data já passou, o
    // kanban mostra em 'atrasados' pra ser marcado.
    if (tipo === 'inseminacao_artificial' && dados.destino === 'prenhez') {
      if (dados.dataColetaAgendada) setDado('dataColetaAgendada', '');
      if (!dataRetorno) setDataRetorno(addDias(data, 12));
    }
    // TE agenda retorno em +5 dias (editável) — só se não houver
    if (tipo === 'transferencia_embriao' && !dataRetorno) {
      setDataRetorno(addDias(data, 5));
    }
    // Inovulação: primeiro DG é no D12 contado da OVULAÇÃO da receptora
    // (não da inovulação). Busca a última ovulação registrada antes da
    // inovulação; se não houver, cai pro fallback +12 dias da inovulação.
    if (tipo === 'inovulacao_embriao' && !dataRetorno && eguaId) {
      const ultOv = [...(registrosRepro || [])]
        .filter(r => r.eguaId === eguaId && r.tipo === 'controle_folicular'
          && r.dados?.ovulou && r.dados?.dataOvulacao
          && (r.dados.dataOvulacao || '') <= (data || ''))
        .sort((a, b) => (b.dados.dataOvulacao || '').localeCompare(a.dados.dataOvulacao || ''))[0];
      const base = ultOv?.dados?.dataOvulacao || data;
      setDataRetorno(addDias(base, 12));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, data, dados.destino]);

  const canSave = eguaId && data && tipo;

  const handleSave = () => {
    if (!canSave) return;
    const mes = data.slice(0, 7);
    const finalInsumos = montarInsumosFinais({ manuais: insumosUsados, tipo, dados, insumos, servicos });
    // Guarda os manuais à parte para que a edição não duplique os automáticos.
    const dadosSalvos = { ...dados, insumosManuais: insumosUsados.map(u => ({ insumoId: u.insumoId, qtd: Number(u.qtd) || 0 })) };
    // Palhetas do botijão: só a IA baixa estoque. Linhas zeradas saem; sem
    // nenhuma, a IA fica como sêmen "de fora" e não baixa nada.
    const palhetasDoBotijao = tipo === 'inseminacao_artificial' && Array.isArray(dados.palhetasEstoque)
      ? dados.palhetasEstoque.filter(u => u?.loteId && Math.floor(Number(u.qtd) || 0) > 0)
      : [];
    if (palhetasDoBotijao.length > 0) {
      dadosSalvos.palhetasEstoque = palhetasDoBotijao;
      dadosSalvos.qtdPalhetas = String(palhetasDoBotijao.reduce((s, u) => s + Math.floor(Number(u.qtd) || 0), 0));
    } else {
      delete dadosSalvos.palhetasEstoque;
    }
    const payload = {
      id: registro?.id || 'rr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      eguaId, data, tipo,
      dados: dadosSalvos,
      dataRetorno: dataRetorno || null,
      insumosUsados: finalInsumos,
      // Editar não troca o vet/autor do registro (mudava km e divisão da equipe).
      autor: registro?.autor || currentUser?.nome || 'Vet',
      mes,
      workspaceId: 'repro',
      vetId: registro?.vetId || currentUser?.id || null,
      localId: localId || null,
    };
    // DG aberto pelo card do kanban (dgAlvo): grava o resultado no ponto
    // do embrião — a lista "Embriões" da home e o kanban leem dali. Vale
    // também ao editar o DG depois (troca de resultado).
    const alvo = tipo === 'diagnostico_gestacao' ? dados.dgAlvo : null;
    if (alvo?.regId && alvo?.campo && updateRegistroReproducao
      && (dados.resultado === 'positivo' || dados.resultado === 'negativo')) {
      const regAlvo = (registrosRepro || []).find(r => r.id === alvo.regId);
      if (regAlvo) {
        const atualizado = patchDgEmbriao(regAlvo, alvo.embIdx || 0, {
          [alvo.campo]: dados.resultado, [`${alvo.campo}_data`]: data,
        });
        updateRegistroReproducao(regAlvo.id, { dados: atualizado.dados });
      }
    }
    // CE positiva com destino "égua nossa": cria a inovulação vinculada
    // junto. Sem esse registro o kanban não agenda DG nenhum e a receptora
    // fica presa nos cards D0–D9 — era o que obrigava a registrar a
    // inovulação à mão depois, duplicando a mesma informação.
    const extras = [];
    if (tipo === 'transferencia_embriao' && dados.resultado === 'positivo') {
      const destinosArr = Array.isArray(dados.destinos) ? dados.destinos : [];
      // Inovulações já ligadas a esta coleta. Antes, editar a coleta e
      // trocar a receptora criava uma 2ª inovulação (a antiga ficava) —
      // embrião duplicado na lista e inovulação cobrada em dobro.
      const linkadas = (registrosRepro || []).filter(r =>
        r.tipo === 'inovulacao_embriao' && r.dados?.ceOrigemId === payload.id);
      const qtdCadastradas = destinosArr.filter(dd => dd?.tipo === 'egua' && dd.receptoraCadastradaId).length;
      destinosArr.forEach((dest, i) => {
        // Receptora de terceiros (texto livre) não tem cadastro, logo não
        // tem como virar registro de inovulação — segue só como destino.
        if (!dest || dest.tipo !== 'egua' || !dest.receptoraCadastradaId) return;
        if (linkadas.some(r => r.eguaId === dest.receptoraCadastradaId)) return;
        // Mesma posição de embrião já tem inovulação automática: troca a
        // receptora nela em vez de criar outra.
        const mesmaPosicao = linkadas.find(r => r.dados?.criadaDaCe && r.dados?.destIdx === i);
        if (mesmaPosicao) {
          if (updateRegistroReproducao) updateRegistroReproducao(mesmaPosicao.id, { eguaId: dest.receptoraCadastradaId });
          return;
        }
        // Registros antigos (sem destIdx): se já há tantas inovulações
        // quanto receptoras cadastradas, não cria mais.
        if (linkadas.length >= qtdCadastradas) return;
        // Retorno no D12 contado da ovulação da receptora (mesma regra que o
        // formulário de inovulação já usava).
        const ultOv = [...(registrosRepro || [])]
          .filter(r => r.eguaId === dest.receptoraCadastradaId
            && r.tipo === 'controle_folicular'
            && r.dados?.ovulou && r.dados?.dataOvulacao
            && (r.dados.dataOvulacao || '') <= (data || ''))
          .sort((a, b) => (b.dados.dataOvulacao || '').localeCompare(a.dados.dataOvulacao || ''))[0];
        extras.push({
          id: 'rr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + i,
          eguaId: dest.receptoraCadastradaId,
          data,
          tipo: 'inovulacao_embriao',
          dados: { ceOrigemId: payload.id, criadaDaCe: true, destIdx: i },
          dataRetorno: addDias(ultOv?.dados?.dataOvulacao || data, 12),
          insumosUsados: [],
          autor: payload.autor,
          mes,
          workspaceId: 'repro',
          vetId: payload.vetId,
          localId: localId || null,
        });
      });
    }
    onSave(payload, extras);
    limparRascunho();
  };

  const handleCancel = () => {
    // Cancelar preserva o rascunho (usuário pode ter só saído sem querer).
    // Só descarta ao clicar em "Descartar" no indicador.
    onCancel();
  };

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  };

  return (
    <Modal onClose={onCancel}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>
          {registro ? 'Editar registro' : 'Novo registro'}
        </div>
        {/* Égua é o padrão da rotina; garanhão (coleta de sêmen) por aqui. */}
        {!registro && (
          <div role="group" aria-label="Registro de égua ou garanhão" style={{
            display: 'flex', gap: 2, padding: 3, borderRadius: 10,
            background: 'var(--soft)', border: '1px solid var(--line)',
          }}>
            {[['egua', 'Égua'], ['garanhao', 'Garanhão']].map(([m, rotulo]) => (
              <button key={m} type="button" aria-pressed={modo === m} onClick={() => trocarModo(m)} style={{
                padding: '6px 11px', borderRadius: 8, border: 'none',
                background: modo === m ? 'var(--card)' : 'transparent',
                boxShadow: modo === m ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
                color: modo === m ? (m === 'garanhao' ? TIPO_META.coleta_semen.cor : 'var(--ink)') : 'var(--ink-3)',
                fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
              }}>{rotulo}</button>
            ))}
          </div>
        )}
      </div>

      {/* Tipo — conforme o modo e a categoria da égua.
          Garanhão: só Coleta de Sêmen e serviço avulso.
          Égua: nunca a Coleta de Sêmen. Receptora: oculta IA/CE, mostra
          Inovulação. Outras éguas: tudo menos Inovulação. */}
      <FormField label="Tipo de atividade">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {Object.entries(TIPO_META)
            .filter(([k]) => {
              if (k === tipo) return true;
              if (modo === 'garanhao') return TIPOS_GARANHAO.includes(k);
              if (k === 'coleta_semen') return false;
              const receptora = ehReceptora(eguaSel);
              if (receptora) return k !== 'inseminacao_artificial' && k !== 'transferencia_embriao';
              return k !== 'inovulacao_embriao';
            })
            .map(([k, m]) => (
              <button key={k} onClick={() => trocarTipo(k)} style={{
                flex: '1 1 45%', minWidth: 120, padding: '10px 8px', borderRadius: 10,
                border: `1.5px solid ${tipo === k ? m.cor : 'var(--line)'}`,
                background: tipo === k ? m.bg : 'var(--card)', color: tipo === k ? m.cor : 'var(--ink-2)',
                fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
              }}>{m.label}</button>
            ))}
        </div>
      </FormField>

      {/* Animal + Data + Local. Modo garanhão → garanhões; égua → éguas. */}
      {(() => {
        const doGaranhao = modo === 'garanhao';
        const porNome = (a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt');
        const lista = eguasRepro.filter(e => ehGaranhao(e) === doGaranhao).sort(porNome);
        // Registro antigo com animal de outro grupo continua aparecendo.
        const foraDoGrupo = eguaSel && ehGaranhao(eguaSel) !== doGaranhao ? [eguaSel] : [];
        const opcao = (e) => {
          const prop = propRepro.find(p => (e.proprietarioIds || [e.proprietarioId]).includes(p.id));
          return <option key={e.id} value={e.id}>{e.nome}{prop ? ` · ${prop.nome}` : ''}</option>;
        };
        return (
          <FormField label={doGaranhao ? 'Garanhão *' : 'Égua *'}>
            <select value={eguaId} onChange={e => setEguaId(e.target.value)} style={inputStyle}>
              <option value="">— Selecionar —</option>
              {foraDoGrupo.map(opcao)}
              {lista.map(opcao)}
            </select>
            {doGaranhao && lista.length === 0 && (
              <div style={{ fontSize: 11, color: '#b45309', marginTop: 6 }}>
                Nenhum garanhão cadastrado. Cadastre em Cadastros → Garanhões.
              </div>
            )}
          </FormField>
        );
      })()}

      {/* Card com a última anotação da égua selecionada — serve de guia
          pra decidir o próximo passo (ex: viu ovário dir 35mm no último
          CF, agora pode decidir induzir ou IA). Oculto se égua não
          selecionada ou se não há registros anteriores. */}
      {eguaId && (
        <UltimaAnotacaoEgua
          eguaId={eguaId}
          eguasRepro={eguasRepro}
          propRepro={propRepro}
          locaisRepro={locaisRepro}
          vetsExternos={vetsExternos}
          registrosRepro={registrosRepro}
          servicos={servicos}
          insumos={insumos}
          // Evita mostrar o próprio registro editado como "última"
          ignorarRegistroId={registro?.id}
        />
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <FormField label="Data *">
          <input type="date" value={data} onChange={e => setData(e.target.value)} style={inputStyle} />
        </FormField>
        <FormField label="Local">
          <select value={localId} onChange={e => setLocalId(e.target.value)} style={inputStyle}>
            <option value="">—</option>
            {locaisRepro.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select>
        </FormField>
      </div>

      {/* Campos específicos por tipo */}
      {tipo === 'inseminacao_artificial' && (
        <>
          <FormField label="Garanhão">
            {/* Do botijão (baixa as palhetas do estoque) ou digitado, para
                sêmen que não está no estoque. */}
            <CampoGaranhaoIA
              registroId={registro?.id || null}
              garanhao={dados.garanhao || ''}
              palhetasEstoque={dados.palhetasEstoque}
              onChange={(patch) => setDados(d => ({ ...d, ...patch }))}
              inputStyle={inputStyle}
            />
          </FormField>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Palhetas usadas">
              {Array.isArray(dados.palhetasEstoque) ? (
                <input type="number" value={dados.qtdPalhetas || ''} readOnly
                  title="Soma das palhetas tiradas do botijão"
                  style={{ ...inputStyle, background: 'var(--soft)', color: 'var(--ink-2)' }} />
              ) : (
                <input type="number" min="0" step="1" value={dados.qtdPalhetas || ''} onChange={e => setDado('qtdPalhetas', e.target.value)} style={inputStyle} />
              )}
            </FormField>
            <FormField label="Ovulações">
              <input type="number" min="0" step="1" value={dados.ovulacoes || ''} onChange={e => setDado('ovulacoes', e.target.value)} style={inputStyle} placeholder="0, 1 ou 2" />
            </FormField>
          </div>
          <FormField label="Momento">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                ['pre_ovulacao', 'Pré-ovulação'],
                ['pos_ovulacao', 'Pós-ovulação'],
              ].map(([v, lbl]) => (
                <button key={v} onClick={() => setDado('momento', dados.momento === v ? '' : v)} style={{
                  padding: '8px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                  border: `1px solid ${dados.momento === v ? CORES_TAB_ATIVA : 'var(--line)'}`,
                  background: dados.momento === v ? '#f5e8ff' : 'var(--card)',
                  color: dados.momento === v ? CORES_TAB_ATIVA : 'var(--ink-2)',
                  cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>{lbl}</button>
              ))}
            </div>
          </FormField>
          <FormField label="Destino da IA *">
            <div style={{ display: 'flex', gap: 6 }}>
              {[
                ['prenhez', 'Prenhez na própria égua'],
                ['transferencia', 'Transferência de embrião'],
              ].map(([v, lbl]) => (
                <button key={v} onClick={() => setDado('destino', v)} style={{
                  flex: 1, padding: '10px 8px', borderRadius: 10, fontSize: 12, fontWeight: 700,
                  border: `1.5px solid ${dados.destino === v ? CORES_TAB_ATIVA : 'var(--line)'}`,
                  background: dados.destino === v ? '#f5e8ff' : 'var(--card)',
                  color: dados.destino === v ? CORES_TAB_ATIVA : 'var(--ink-2)',
                  cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>{lbl}</button>
              ))}
            </div>
          </FormField>
          {dados.destino === 'transferencia' && (
            <FormField label="Data prevista da coleta (padrão +9 dias, editável)">
              <input type="date" value={dados.dataColetaAgendada || ''} onChange={e => setDado('dataColetaAgendada', e.target.value)} style={inputStyle} />
            </FormField>
          )}
          <FormField label="Data de retorno (se houver)">
            <input type="date" value={dataRetorno} onChange={e => setDataRetorno(e.target.value)} style={inputStyle} />
          </FormField>
        </>
      )}

      {tipo === 'transferencia_embriao' && (
        <>
          <FormField label="IA de origem (embrião coletado)">
            <select value={dados.iaOrigemId || ''} onChange={e => setDado('iaOrigemId', e.target.value)} style={inputStyle}>
              <option value="">— tenta inferir automaticamente —</option>
              {(registrosRepro || [])
                .filter(r => r.tipo === 'inseminacao_artificial'
                  && r.eguaId === eguaId
                  && r.dados?.destino === 'transferencia')
                .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
                .map(ia => (
                  <option key={ia.id} value={ia.id}>
                    {fmtDataBr(ia.data)} · {ia.dados?.garanhao || 'sem garanhão'}
                  </option>
                ))}
            </select>
          </FormField>
          <FormField label="Tônus cervical">
            <select value={dados.tonusCervical || ''} onChange={e => setDado('tonusCervical', e.target.value)} style={inputStyle}>
              <option value="">—</option>
              {['-', '+', '++', '+++'].map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </FormField>
          <FormField label="Tônus uterino">
            <select value={dados.tonusUterino || ''} onChange={e => setDado('tonusUterino', e.target.value)} style={inputStyle}>
              <option value="">—</option>
              {['-', '+', '++', '+++'].map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </FormField>
          <FormField label="Aspecto da vagina">
            <input value={dados.aspectoVagina || ''} onChange={e => setDado('aspectoVagina', e.target.value)} style={inputStyle} placeholder="Ex: brilhante, fosca…" />
          </FormField>
          <FormField label="Ringer Lactato (L)">
            <input type="number" min="0" step="0.5" value={dados.ringerLactatoL || ''} onChange={e => setDado('ringerLactatoL', e.target.value)} style={inputStyle} placeholder="Ex: 2" />
          </FormField>
          <FormField label="Resultado *">
            <div style={{ display: 'flex', gap: 6 }}>
              {[
                ['positivo', '✓ Positiva'],
                ['negativo', '✗ Negativa'],
              ].map(([v, lbl]) => (
                <button key={v} onClick={() => setDado('resultado', v)} style={{
                  flex: 1, padding: '10px 8px', borderRadius: 10, fontSize: 13, fontWeight: 700,
                  border: `1.5px solid ${dados.resultado === v ? (v === 'positivo' ? '#15803d' : '#dc2626') : 'var(--line)'}`,
                  background: dados.resultado === v ? (v === 'positivo' ? '#dcfce7' : '#fee2e2') : 'var(--card)',
                  color: dados.resultado === v ? (v === 'positivo' ? '#15803d' : '#dc2626') : 'var(--ink-2)',
                  cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>{lbl}</button>
              ))}
            </div>
          </FormField>
          {dados.resultado === 'positivo' && (
            <>
              <FormField label="Quantidade de embriões recuperados">
                <input type="number" min="1" step="1"
                  value={dados.qtdEmbrioes || 1}
                  onChange={e => {
                    const n = Math.max(1, parseInt(e.target.value, 10) || 1);
                    setDado('qtdEmbrioes', n);
                    // Ajusta array de destinos
                    const atual = Array.isArray(dados.destinos) ? [...dados.destinos] : [];
                    while (atual.length < n) atual.push({ tipo: 'central', centralId: '', eguaNome: '' });
                    while (atual.length > n) atual.pop();
                    setDado('destinos', atual);
                  }} style={inputStyle} placeholder="1" />
              </FormField>
              {(() => {
                const n = Math.max(1, Number(dados.qtdEmbrioes) || 1);
                // Migração: se tem receptoras no formato antigo, converte pra destinos tipo=egua
                const destinosLegacy = Array.isArray(dados.destinos) ? dados.destinos :
                  (Array.isArray(dados.receptoras) ? dados.receptoras.map(r => ({ tipo: 'egua', centralId: '', eguaNome: r || '' })) :
                  (dados.receptora ? [{ tipo: 'egua', centralId: '', eguaNome: dados.receptora }] : []));
                const destinos = [...destinosLegacy];
                while (destinos.length < n) destinos.push({ tipo: 'central', centralId: '', eguaNome: '' });
                const setDestino = (i, patch) => {
                  const arr = [...destinos];
                  arr[i] = { ...arr[i], ...patch };
                  setDado('destinos', arr);
                };
                return (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6, fontWeight: 700 }}>
                      Destino {n > 1 ? '(por embrião)' : 'do embrião'}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 8, lineHeight: 1.4 }}>
                      Receptora é definida depois: se Central, só se sabe no D15.
                    </div>
                    {Array.from({ length: n }).map((_, i) => {
                      const d = destinos[i] || { tipo: 'central', centralId: '', eguaNome: '' };
                      return (
                        <div key={i} style={{
                          marginBottom: 10, padding: 10, borderRadius: 10,
                          border: '1px solid var(--line)', background: 'var(--card)',
                        }}>
                          {n > 1 && (
                            <div style={{ fontSize: 10, color: 'var(--ink-3)', fontWeight: 700, marginBottom: 6 }}>
                              Embrião {i + 1}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                            {[['central', 'Central'], ['egua', 'Égua nossa']].map(([v, lbl]) => (
                              <button key={v} type="button" onClick={() => setDestino(i, { tipo: v })} style={{
                                flex: 1, padding: '7px 8px', borderRadius: 8, fontSize: 11, fontWeight: 700,
                                border: `1.5px solid ${d.tipo === v ? '#0e7490' : 'var(--line)'}`,
                                background: d.tipo === v ? '#cffafe' : 'var(--bg)',
                                color: d.tipo === v ? '#0e7490' : 'var(--ink-2)',
                                cursor: 'pointer', fontFamily: 'var(--sans)',
                              }}>{lbl}</button>
                            ))}
                          </div>
                          {d.tipo === 'central' ? (
                            <select value={d.centralId || ''} onChange={e => setDestino(i, { centralId: e.target.value })} style={inputStyle}>
                              <option value="">— Selecione a central —</option>
                              {[...centraisRepro].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt')).map(c => (
                                <option key={c.id} value={c.id}>{c.nome}{c.cidade ? ` · ${c.cidade}` : ''}</option>
                              ))}
                            </select>
                          ) : (
                            <div>
                              {/* Dropdown de receptoras cadastradas no workspace.
                                  Se escolhida, grava receptoraCadastradaId + nome.
                                  Dedup com inovulação da home se marcar aqui. */}
                              <select
                                value={d.receptoraCadastradaId || ''}
                                onChange={e => {
                                  const id = e.target.value;
                                  if (!id) {
                                    setDestino(i, { receptoraCadastradaId: '', eguaNome: '' });
                                  } else {
                                    const eg = eguasRepro.find(x => x.id === id);
                                    setDestino(i, { receptoraCadastradaId: id, eguaNome: eg?.nome || '' });
                                  }
                                }}
                                style={{ ...inputStyle, marginBottom: 6 }}
                              >
                                <option value="">— Receptora de terceiros (digitar nome) —</option>
                                {eguasRepro.filter(ehReceptora)
                                  .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
                                  .map(eg => (
                                    <option key={eg.id} value={eg.id}>{eg.nome}</option>
                                  ))}
                              </select>
                              {!d.receptoraCadastradaId && (
                                <input value={d.eguaNome || ''} onChange={e => setDestino(i, { eguaNome: e.target.value })}
                                  style={inputStyle} placeholder="Nome da égua receptora (texto livre)" />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 10 }}>
                DGs (D15/D45/D60) são marcados no painel "Embriões" na home.
              </div>
            </>
          )}
          <FormField label="Data de retorno (padrão +5 dias, editável)">
            <input type="date" value={dataRetorno} onChange={e => setDataRetorno(e.target.value)} style={inputStyle} />
          </FormField>
        </>
      )}

      {tipo === 'controle_folicular' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Ovário esquerdo">
              <input value={dados.ovarEsquerdo || ''} onChange={e => setDado('ovarEsquerdo', e.target.value)} style={inputStyle} placeholder="Ex: Vf12" />
            </FormField>
            <FormField label="Ovário direito">
              <input value={dados.ovarioDireito || ''} onChange={e => setDado('ovarioDireito', e.target.value)} style={inputStyle} placeholder="Ex: F35" />
            </FormField>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Edema uterino">
              <input value={dados.edemaUterino || ''} onChange={e => setDado('edemaUterino', e.target.value)} style={inputStyle} placeholder="0, +, ++, +++" />
            </FormField>
            <FormField label="Presença de líquido">
              <select value={dados.presencaLiquido || ''} onChange={e => setDado('presencaLiquido', e.target.value)} style={inputStyle}>
                <option value="">—</option>
                <option value="ausente">Ausente</option>
                <option value="discreta">Discreta</option>
                <option value="moderada">Moderada</option>
                <option value="acentuada">Acentuada</option>
              </select>
            </FormField>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Tônus uterino">
              <select value={dados.tonusUterino || ''} onChange={e => setDado('tonusUterino', e.target.value)} style={inputStyle}>
                <option value="">—</option>
                {['-', '+', '++', '+++'].map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </FormField>
            <FormField label="Tônus cervical">
              <select value={dados.tonusCervical || ''} onChange={e => setDado('tonusCervical', e.target.value)} style={inputStyle}>
                <option value="">—</option>
                {['-', '+', '++', '+++'].map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </FormField>
          </div>

          {/* Botões de medicamentos rápidos (mesmo padrão do "Induzir Ovulação") */}
          <BlocoMedicamentosRapidos dados={dados} setDado={setDado} insumos={insumos} inputStyle={inputStyle} />

          <BlocoInduzirOvulacao dados={dados} setDado={setDado} insumos={insumos} data={data} inputStyle={inputStyle} />

          {/* Ovulação na receptora — marca D0. Alimenta kanban (D0-D9)
              e vira referência pros DGs da inovulação. */}
          {ehReceptora(eguaSel) && (
            <div style={{
              marginBottom: 10, padding: 10, borderRadius: 10,
              border: '1px solid var(--line)', background: 'var(--card)',
            }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={!!dados.ovulou}
                  onChange={e => {
                    const v = e.target.checked;
                    setDado('ovulou', v);
                    if (v && !dados.dataOvulacao) setDado('dataOvulacao', hoje);
                    if (!v) setDado('dataOvulacao', '');
                  }}
                  style={{ width: 16, height: 16, cursor: 'pointer' }}
                />
                <span style={{ fontWeight: 700, color: 'var(--ink)' }}>Ovulou</span>
                <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>(marca D0 da receptora)</span>
              </label>
              {dados.ovulou && (
                <div style={{ marginTop: 8 }}>
                  <FormField label="Data da ovulação">
                    <input type="date" value={dados.dataOvulacao || ''}
                      onChange={e => setDado('dataOvulacao', e.target.value)}
                      style={inputStyle} />
                  </FormField>
                </div>
              )}
            </div>
          )}

          <FormField label="Data de retorno">
            <input type="date" value={dataRetorno} onChange={e => setDataRetorno(e.target.value)} style={inputStyle} />
          </FormField>
        </>
      )}

      {tipo === 'inovulacao_embriao' && (
        <>
          {/* Mostra o 'D' calculado se há ovulação registrada na receptora */}
          {(() => {
            if (!eguaId || !data) return null;
            // Pega última ovulação da receptora ANTES ou NA data da inovulação
            const ultOv = [...(registrosRepro || [])]
              .filter(r => r.eguaId === eguaId && r.tipo === 'controle_folicular'
                && r.dados?.ovulou && r.dados?.dataOvulacao
                && (r.dados.dataOvulacao || '') <= (data || ''))
              .sort((a, b) => (b.dados.dataOvulacao || '').localeCompare(a.dados.dataOvulacao || ''))[0];
            if (!ultOv) return (
              <div style={{
                background: '#fef3c7', border: '1px solid #f59e0b',
                padding: '8px 10px', borderRadius: 8, marginBottom: 10,
                fontSize: 11, color: '#78350f',
              }}>
                ⚠ Nenhuma ovulação registrada antes desta data. Registre a ovulação no Controle Folicular pra calcular o 'D'.
              </div>
            );
            const dOv = new Date(ultOv.dados.dataOvulacao + 'T12:00:00');
            const dInov = new Date(data + 'T12:00:00');
            const diasD = Math.round((dInov - dOv) / 86400000);
            return (
              <div style={{
                background: '#f5e8ff', border: '1px solid #9333ea',
                padding: '8px 10px', borderRadius: 8, marginBottom: 10,
                display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#581c87',
              }}>
                <span style={{ fontWeight: 700 }}>D{diasD}</span>
                <span>· Ovulação em {fmtDataBr(ultOv.dados.dataOvulacao)}</span>
              </div>
            );
          })()}

          <FormField label="Nome do garanhão">
            <input value={dados.garanhao || ''} onChange={e => setDado('garanhao', e.target.value)} style={inputStyle} placeholder="Nome do garanhão" />
          </FormField>
          <FormField label="Nome da égua doadora">
            <input value={dados.eguaDoadoraNome || ''} onChange={e => setDado('eguaDoadoraNome', e.target.value)} style={inputStyle} placeholder="Nome da doadora (livre)" />
          </FormField>

          {/* Link opcional pra CE+ nossa (quando o embrião foi coletado por nós).
              Permite dedup na lista 'Embriões Coletados' da home. */}
          <FormField label="Embrião de origem (CE+ nossa, opcional)">
            <select value={dados.ceOrigemId || ''} onChange={e => setDado('ceOrigemId', e.target.value)} style={inputStyle}>
              <option value="">— Embrião de terceiros (sem link) —</option>
              {(registrosRepro || [])
                .filter(r => r.tipo === 'transferencia_embriao' && r.dados?.resultado === 'positivo')
                .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
                .slice(0, 50)
                .map(ce => {
                  const egua = eguasRepro.find(x => x.id === ce.eguaId);
                  return (
                    <option key={ce.id} value={ce.id}>
                      {fmtDataBr(ce.data)} · {egua?.nome || '—'}{ce.dados?.qtdEmbrioes > 1 ? ` (${ce.dados.qtdEmbrioes} embr.)` : ''}
                    </option>
                  );
                })}
            </select>
          </FormField>

          <FormField label="Grau do embrião">
            <div style={{ display: 'flex', gap: 6 }}>
              {['I', 'II', 'III'].map(g => (
                <button key={g} type="button" onClick={() => setDado('grauEmbriao', g)} style={{
                  flex: 1, padding: '10px 8px', borderRadius: 10, fontSize: 13, fontWeight: 700,
                  border: `1.5px solid ${dados.grauEmbriao === g ? '#9333ea' : 'var(--line)'}`,
                  background: dados.grauEmbriao === g ? '#f5e8ff' : 'var(--card)',
                  color: dados.grauEmbriao === g ? '#581c87' : 'var(--ink-2)',
                  cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>{g}</button>
              ))}
            </div>
          </FormField>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <FormField label="Tônus uterino">
              <select value={dados.tonusUterino || ''} onChange={e => setDado('tonusUterino', e.target.value)} style={inputStyle}>
                <option value="">—</option>
                {['-', '+', '++', '+++'].map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </FormField>
            <FormField label="Tônus cervical">
              <select value={dados.tonusCervical || ''} onChange={e => setDado('tonusCervical', e.target.value)} style={inputStyle}>
                <option value="">—</option>
                {['-', '+', '++', '+++'].map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </FormField>
          </div>
          <FormField label="Edema uterino">
            <input value={dados.edemaUterino || ''} onChange={e => setDado('edemaUterino', e.target.value)} style={inputStyle} placeholder="0, +, ++, +++" />
          </FormField>

          {/* Progesterona — 3 opções exclusivas: injetável (com qtd ml),
              implante (1 un) ou nenhuma. */}
          <div style={{
            marginBottom: 10, padding: 10, borderRadius: 10,
            border: '1px solid var(--line)', background: 'var(--card)',
          }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
              Progesterona
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              {[
                ['nenhuma', 'Nenhuma'],
                ['injetavel', 'Injetável'],
                ['implante', 'Implante'],
              ].map(([v, lbl]) => (
                <button key={v} type="button" onClick={() => {
                  setDado('progesteronaTipo', v);
                  if (v !== 'injetavel') setDado('progesteronaMl', '');
                }} style={{
                  flex: 1, padding: '8px 6px', borderRadius: 8, fontSize: 11, fontWeight: 700,
                  border: `1.5px solid ${(dados.progesteronaTipo || 'nenhuma') === v ? '#9333ea' : 'var(--line)'}`,
                  background: (dados.progesteronaTipo || 'nenhuma') === v ? '#f5e8ff' : 'var(--bg)',
                  color: (dados.progesteronaTipo || 'nenhuma') === v ? '#581c87' : 'var(--ink-2)',
                  cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>{lbl}</button>
              ))}
            </div>
            {dados.progesteronaTipo === 'injetavel' && (
              <FormField label="Quantidade (ml)">
                <input type="number" min="0" step="0.5" value={dados.progesteronaMl || ''}
                  onChange={e => setDado('progesteronaMl', e.target.value)}
                  style={inputStyle} placeholder="Ex: 2" />
              </FormField>
            )}
          </div>

          <FormField label="Data de retorno (padrão +12 dias, editável — primeiro DG)">
            <input type="date" value={dataRetorno} onChange={e => setDataRetorno(e.target.value)} style={inputStyle} />
          </FormField>
        </>
      )}

      {tipo === 'diagnostico_gestacao' && (
        <>
          {dados.dgAlvo?.campo && (
            <div style={{
              padding: '8px 12px', borderRadius: 8, marginBottom: 10,
              background: '#ecfeff', border: '1px solid #67e8f9', fontSize: 12, color: '#155e75',
            }}>
              DG{dados.dgAlvo.ponto || String(dados.dgAlvo.campo).replace('dg', '')} do embrião — o resultado
              {' '}é marcado direto na lista "Embriões" da home.
            </div>
          )}
          <FormField label="Resultado *">
            <div style={{ display: 'flex', gap: 6 }}>
              {[
                ['positivo', '✓ Gestante'],
                ['negativo', '✗ Vazio'],
              ].map(([v, lbl]) => (
                <button key={v} onClick={() => setDado('resultado', v)} style={{
                  flex: 1, padding: '10px 8px', borderRadius: 10, fontSize: 13, fontWeight: 700,
                  border: `1.5px solid ${dados.resultado === v ? (v === 'positivo' ? '#15803d' : '#dc2626') : 'var(--line)'}`,
                  background: dados.resultado === v ? (v === 'positivo' ? '#dcfce7' : '#fee2e2') : 'var(--card)',
                  color: dados.resultado === v ? (v === 'positivo' ? '#15803d' : '#dc2626') : 'var(--ink-2)',
                  cursor: 'pointer', fontFamily: 'var(--sans)',
                }}>{lbl}</button>
              ))}
            </div>
          </FormField>
          <FormField label="Tamanho da vesícula">
            <input value={dados.tamanhoVesicula || ''} onChange={e => setDado('tamanhoVesicula', e.target.value)} style={inputStyle} placeholder="Ex: 15 mm" />
          </FormField>
        </>
      )}

      {tipo === 'tratamento_uterino' && (
        <BlocoTratamentoUterino dados={dados} setDado={setDado} insumos={insumos} servicos={servicos} inputStyle={inputStyle} />
      )}

      {tipo === 'diagnostico_avulso' && (
        <BlocoDiagnostico dados={dados} setDado={setDado} servicos={servicos} eguaId={eguaId} inputStyle={inputStyle} />
      )}

      {tipo === 'coleta_semen' && (
        <BlocoColetaSemen dados={dados} setDado={setDado} servicos={servicos}
          dataRetorno={dataRetorno} setDataRetorno={setDataRetorno} inputStyle={inputStyle} />
      )}

      {tipo === 'servico_avulso' && (
        <>
          <FormField label="Serviço *">
            <select value={dados.servicoId || ''} onChange={e => {
              const sv = servicos.find(s => s.id === e.target.value);
              setDado('servicoId', e.target.value);
              if (sv && !dados.valorCobrado) setDado('valorCobrado', String(sv.valor || 0));
            }} style={inputStyle}>
              <option value="">— Selecionar —</option>
              {dedupPorNome(servicos)
                .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
                .map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </FormField>
          <FormField label="Valor cobrado (R$)">
            <input type="number" min="0" step="0.01" value={dados.valorCobrado || ''} onChange={e => setDado('valorCobrado', e.target.value)} style={inputStyle} placeholder="0,00" />
          </FormField>
        </>
      )}

      {/* Na IA e no TU a Ocitocina também é lançada em doses (1 kit por dose). */}
      {tipo !== 'controle_folicular' && MED_RAPIDO.some(m => medNoTipo(m, tipo)) && (
        <BlocoMedicamentosRapidos dados={dados} setDado={setDado} insumos={insumos} inputStyle={inputStyle} tipo={tipo} />
      )}

      {/* Insumos utilizados — bloco compartilhado por todos os tipos.
          Adicionar um insumo injetável auto-empilha agulha + seringa +
          algodão-álcool na hora de salvar (regra do haras).
          Obrigatórios do serviço são pré-populados e marcados visualmente;
          usuário pode editar qty ou remover. */}
      <BlocoInsumosRepro
        insumos={insumos}
        insumosUsados={insumosUsados}
        setInsumosUsados={setInsumosUsados}
        obrigatoriosIds={obrigatoriosIds}
        tipo={tipo}
      />
      {obrigatoriosOrfaosCount > 0 && (
        <div style={{
          padding: '8px 12px', borderRadius: 8, marginTop: -4, marginBottom: 10,
          background: '#fef3c7', border: '1px solid #f59e0b', fontSize: 11, color: '#78350f',
        }}>
          ⚠ {obrigatoriosOrfaosCount} descartável(is) obrigatório(s) do cadastro deste serviço
          referencia(m) insumos que não estão no catálogo. Revise em Cadastros → Serviços.
        </div>
      )}

      <FormField label="Observações">
        <textarea value={dados.observacoes || ''} onChange={e => setDado('observacoes', e.target.value)} style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} />
      </FormField>

      {rascunhoIndicador && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '6px 10px', background: '#dcfce7', border: '1px solid #86efac',
          borderRadius: 8, fontSize: 11, color: '#15803d', marginTop: 4, marginBottom: 4,
        }}>
          <span style={{ fontSize: 10 }}>●</span>
          <span style={{ flex: 1 }}>Rascunho salvo automaticamente</span>
          <button type="button" onClick={() => {
            if (window.confirm('Descartar rascunho e limpar o formulário?')) {
              limparRascunho();
              onCancel();
            }
          }} style={{
            background: 'none', border: 'none', color: '#166534', fontSize: 10,
            cursor: 'pointer', textDecoration: 'underline',
          }}>descartar</button>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button onClick={handleCancel} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Fechar</button>
        <button onClick={handleSave} disabled={!canSave} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: canSave ? 'pointer' : 'default', fontFamily: 'var(--sans)', opacity: canSave ? 1 : 0.5 }}>
          {registro ? 'Salvar' : 'Registrar'}
        </button>
      </div>

      {/* Cancelar retorno/coleta/indução agendado — só aparece quando o
          form foi aberto a partir de uma box da agenda (preFill da home
          repro) e há um registro-origem com data agendada. */}
      {novoBase?.cancelarEventoDe && updateRegistroReproducao && (() => {
        const { tipoEv, registroId } = novoBase.cancelarEventoDe;
        if (!registroId) return null;
        const label = tipoEv === 'coleta' ? 'Cancelar coleta agendada'
          : tipoEv === 'inducao' ? 'Cancelar indução agendada'
          : tipoEv === 'visita_agendada' ? 'Cancelar visita agendada'
          : 'Cancelar retorno agendado';
        const confirmarEhCancelar = () => {
          if (tipoEv === 'visita_agendada') {
            if (!window.confirm('Cancelar visita agendada? Ela vai sumir da agenda.')) return;
            novoBase.cancelarEventoDe.onCancelar?.();
            onCancel();
            return;
          }
          if (!window.confirm(`${label}? Esse evento vai sumir da agenda, sem apagar o registro original.`)) return;
          const reg = registrosRepro.find(r => r.id === registroId);
          if (!reg) { onCancel(); return; }
          if (tipoEv === 'retorno') {
            updateRegistroReproducao(registroId, { dataRetorno: null });
          } else if (tipoEv === 'coleta') {
            const d = { ...(reg.dados || {}) };
            delete d.dataColetaAgendada;
            updateRegistroReproducao(registroId, { dados: d });
          } else if (tipoEv === 'inducao') {
            const d = { ...(reg.dados || {}) };
            delete d.dataInducaoOvulacao;
            delete d.horaInducaoOvulacao;
            updateRegistroReproducao(registroId, { dados: d });
          }
          onCancel();
        };
        return (
          <button onClick={confirmarEhCancelar} style={{
            width: '100%', marginTop: 10, padding: '10px', borderRadius: 10,
            border: '1px solid #fecaca', background: '#fef2f2', color: '#991b1b',
            fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>
            {label}
          </button>
        );
      })()}
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────
// Detalhe do registro — leitura + marcar DG15/30/45
// ─────────────────────────────────────────────────────────────
function DetalheRegistroRepro({ registro, eguasRepro, propRepro, locaisRepro, vetsExternos, onClose, onEdit, onDelete, onUpdateDg }) {
  if (!registro) return null;
  const egua = eguasRepro.find(e => e.id === registro.eguaId);
  const prop = egua && propRepro.find(p => (egua.proprietarioIds || [egua.proprietarioId]).includes(p.id));
  const local = locaisRepro.find(l => l.id === registro.localId);
  const vet = vetsExternos.find(v => v.id === registro.vetId);
  const meta = TIPO_META[registro.tipo] || {};
  const d = registro.dados || {};

  // DG só faz sentido quando: IA c/ destino='prenhez' OU TE c/ resultado='positivo'
  const mostrarDg = (registro.tipo === 'inseminacao_artificial' && d.destino === 'prenhez')
    || (registro.tipo === 'transferencia_embriao' && d.resultado === 'positivo');

  const dgs = [
    ['dg15', 'DG 15 dias'],
    ['dg45', 'DG 45 dias'],
    ['dg60', 'DG 60 dias'],
  ];

  return (
    <Modal onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <span style={{ fontSize: 10, background: meta.bg || 'var(--soft)', color: meta.cor || 'var(--ink)', padding: '3px 8px', borderRadius: 5, fontWeight: 700 }}>{meta.label || registro.tipo}</span>
        <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>{fmtDataBr(registro.data)}</span>
        {vet && (
          <span style={{ fontSize: 10, color: '#fff', background: vet.cor, padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>
            {vet.nome.split(' ')[0]}
          </span>
        )}
      </div>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 22, color: 'var(--ink)', marginBottom: 2 }}>{egua?.nome || '—'}</div>
      <div style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 14 }}>
        {prop?.nome || '—'}{local ? ` · ${local.nome}` : ''}
      </div>

      {/* Corpo por tipo */}
      <div style={{ background: 'var(--soft)', borderRadius: 10, padding: '12px 14px', marginBottom: 12 }}>
        {registro.tipo === 'inseminacao_artificial' && (
          <>
            <DetalheLinha label="Garanhão" valor={d.garanhao} />
            <DetalheLinha label="Palhetas" valor={d.qtdPalhetas} />
            <DetalheLinha label="Do botijão" valor={resumoPalhetasEstoque(d.palhetasEstoque) || null} />
            <DetalheLinha label="Ovulações" valor={d.ovulacoes} />
            <DetalheLinha label="Momento" valor={d.momento === 'pre_ovulacao' ? 'Pré-ovulação' : d.momento === 'pos_ovulacao' ? 'Pós-ovulação' : null} />
            <DetalheLinha label="Destino" valor={d.destino === 'prenhez' ? 'Prenhez na própria égua' : d.destino === 'transferencia' ? 'Transferência de embrião' : null} />
            {d.destino === 'transferencia' && <DetalheLinha label="Coleta agendada" valor={fmtDataBr(d.dataColetaAgendada)} />}
          </>
        )}
        {registro.tipo === 'transferencia_embriao' && (
          <>
            <DetalheLinha label="Tônus cervical" valor={d.tonusCervical} />
            <DetalheLinha label="Tônus uterino" valor={d.tonusUterino} />
            <DetalheLinha label="Aspecto da vagina" valor={d.aspectoVagina} />
            <DetalheLinha label="Ringer Lactato" valor={
              d.ringerLactatoL ? `${d.ringerLactatoL} L` :
              d.ringerLactatoMl ? `${(Number(d.ringerLactatoMl) / 1000).toFixed(2)} L` : null
            } />
            <DetalheLinha label="Resultado" valor={d.resultado === 'positivo' ? '✓ Positiva' : d.resultado === 'negativo' ? '✗ Negativa' : null} />
            {d.resultado === 'positivo' && <DetalheLinha label="Receptora" valor={d.receptora} />}
          </>
        )}
        {registro.tipo === 'controle_folicular' && (
          <>
            <DetalheLinha label="OD" valor={d.ovarioDireito} />
            <DetalheLinha label="OE" valor={d.ovarEsquerdo} />
            <DetalheLinha label="Edema uterino" valor={d.edemaUterino} />
            <DetalheLinha label="Presença líquido" valor={d.presencaLiquido} />
            <DetalheLinha label="Tônus uterino" valor={d.tonusUterino} />
            <DetalheLinha label="Tônus cervical" valor={d.tonusCervical} />
            {d.dataInducaoOvulacao && (
              <DetalheLinha label="Indução ovulação" valor={
                `${fmtDataBr(d.dataInducaoOvulacao)}${d.horaInducaoOvulacao ? ` · ${d.horaInducaoOvulacao}` : ''}`
              } />
            )}
          </>
        )}
        {registro.tipo === 'diagnostico_gestacao' && (
          <>
            <DetalheLinha label="Resultado" valor={d.resultado === 'positivo' ? '✓ Gestante' : d.resultado === 'negativo' ? '✗ Vazio' : null} />
            <DetalheLinha label="Vesícula" valor={d.tamanhoVesicula} />
          </>
        )}
        {registro.tipo === 'coleta_semen' && linhasColetaSemen(d).map(([label, valor]) => (
          <DetalheLinha key={label} label={label} valor={valor} />
        ))}
        {/* Medicamentos aplicados (no CF todos; na IA e no TU, a Ocitocina) */}
        {d.medRapidos && Object.entries(d.medRapidos).map(([slug, v]) => {
          const m = MED_RAPIDO.find(x => x.slug === slug);
          if (!m || !v || !medNoTipo(m, registro.tipo)) return null;
          const desc = m.modo === 'ml'
            ? `${v.ml} mL`
            : `${v.doses} dose(s)${m.mlPorDose ? ` = ${Number(v.doses) * m.mlPorDose} mL` : ''}`;
          return <DetalheLinha key={slug} label={m.label} valor={desc} />;
        })}
        {registro.dataRetorno && <DetalheLinha label={registro.tipo === 'coleta_semen' ? 'Próxima coleta' : 'Retorno'} valor={fmtDataBr(registro.dataRetorno)} />}
        {d.observacoes && (
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
            <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, marginBottom: 3 }}>Observações</div>
            <div style={{ fontSize: 13, color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>{d.observacoes}</div>
          </div>
        )}
      </div>

      {/* Diagnósticos de gestação. Se CE com múltiplos embriões,
          mostra um bloco por embrião com receptora + DG15/30/45. */}
      {mostrarDg && (() => {
        const qtd = registro.tipo === 'transferencia_embriao'
          ? Math.max(1, Number(d.qtdEmbrioes) || 1)
          : 1;
        const receptoras = Array.isArray(d.receptoras) ? d.receptoras : (d.receptora ? [d.receptora] : []);
        const dgsEmbrioes = Array.isArray(d.dgsEmbrioes) ? d.dgsEmbrioes : [];
        // Renderiza N seções (N=1 usa formato legado d.dg15/30/45)
        return (
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, padding: '12px 14px', marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 10 }}>
              Diagnósticos gestacionais{qtd > 1 ? ` · ${qtd} embriões` : ''}
            </div>
            {Array.from({ length: qtd }).map((_, embIdx) => {
              const isMulti = qtd > 1;
              const label = isMulti ? `Embrião ${embIdx + 1}${receptoras[embIdx] ? ` — ${receptoras[embIdx]}` : ''}` : null;
              const getVal = (k) => {
                if (isMulti) return dgsEmbrioes[embIdx]?.[k] ?? null;
                return d[k] ?? null;
              };
              const setVal = (k, valor) => {
                if (isMulti) onUpdateDg(registro, `emb:${embIdx}:${k}`, valor);
                else onUpdateDg(registro, k, valor);
              };
              return (
                <div key={embIdx} style={{
                  marginBottom: 12,
                  ...(isMulti ? { paddingTop: 10, borderTop: embIdx > 0 ? '1px dashed var(--line)' : 'none' } : {}),
                }}>
                  {label && (
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700, marginBottom: 8 }}>
                      {label}
                    </div>
                  )}
                  {dgs.map(([k, lbl]) => {
                    const val = getVal(k);
                    return (
                      <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <span style={{ flex: 1, fontSize: 13, color: 'var(--ink)' }}>{lbl}</span>
                        {['positivo', 'negativo'].map(v => (
                          <button key={v} onClick={() => setVal(k, val === v ? null : v)} style={{
                            padding: '6px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700,
                            border: `1px solid ${val === v ? (v === 'positivo' ? '#15803d' : '#dc2626') : 'var(--line)'}`,
                            background: val === v ? (v === 'positivo' ? '#dcfce7' : '#fee2e2') : 'var(--card)',
                            color: val === v ? (v === 'positivo' ? '#15803d' : '#dc2626') : 'var(--ink-2)',
                            cursor: 'pointer', fontFamily: 'var(--sans)',
                          }}>{v === 'positivo' ? '✓ Positivo' : '✗ Negativo'}</button>
                        ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })()}

      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button onClick={() => onDelete(registro)} style={{
          padding: '11px 14px', borderRadius: 10, border: '1px solid #dc262640',
          background: '#fee2e2', color: '#dc2626', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
        }}>Excluir</button>
        <button onClick={onClose} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Fechar</button>
        <button onClick={() => onEdit(registro)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Editar</button>
      </div>
    </Modal>
  );
}

const DetalheLinha = ({ label, valor }) => {
  if (valor === null || valor === undefined || valor === '') return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, padding: '3px 0' }}>
      <span style={{ color: 'var(--ink-3)' }}>{label}</span>
      <span style={{ color: 'var(--ink)', fontWeight: 500, textAlign: 'right' }}>{valor}</span>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// Cadastros — wrapper com 5 sub-abas: Locais / Proprietários /
// Éguas / Insumos / Serviços. Substitui as antigas telas soltas.
// ─────────────────────────────────────────────────────────────
function ReproCadastros({
  currentUser, vetsExternos, locaisRepro, propRepro, eguasRepro,
  centraisRepro = [], addCentralRepro, updateCentralRepro, deleteCentralRepro,
  insumos, servicos,
  addLocalRepro, updateLocalRepro, deleteLocalRepro,
  addProprietario, updateProprietario, deleteProprietario,
  addCavalo, updateCavalo, deleteCavalo,
  addInsumo, updateInsumo, deleteInsumo,
  addServico, updateServico, deleteServico,
  vetKmLocais,
  subInicial = 'locais',
  onOpenLocal,
  onOpenHistoricoEgua,
  abrirGestanteForm = false, onConsumirGestanteForm,
  registrosRepro = [], onNovaColeta,
}) {
  const [sub, setSub] = useState(subInicial);
  // A barra de abas rola na horizontal: aba escolhida fora da tela (ex.:
  // Garanhões pelo atalho da home) é trazida para a vista.
  const abaAtivaRef = useRef(null);
  useEffect(() => {
    try { abaAtivaRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch {}
  }, [sub]);

  const abas = [
    ['locais', 'Locais'],
    ['centrais', 'Centrais'],
    ['proprietarios', 'Proprietários'],
    ['eguas', 'Éguas'],
    ['garanhoes', 'Garanhões'],
    ['insumos', 'Insumos'],
    ['servicos', 'Serviços'],
  ];

  return (
    <div>
      <TopBar title="Cadastros" subtitle="Locais · Propr · Éguas · Garanhões · Insumos · Serv" />
      <div style={{
        display: 'flex', overflowX: 'auto', borderBottom: '1px solid var(--line)', background: 'var(--bg)',
      }}>
        {abas.map(([id, lbl]) => (
          <button key={id} ref={sub === id ? abaAtivaRef : null} onClick={() => setSub(id)} style={{
            flex: '1 0 auto', minWidth: 90, padding: '10px 8px', border: 'none', background: 'none',
            borderBottom: `2px solid ${sub === id ? CORES_TAB_ATIVA : 'transparent'}`,
            color: sub === id ? CORES_TAB_ATIVA : 'var(--ink-3)',
            fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)', whiteSpace: 'nowrap',
          }}>{lbl}</button>
        ))}
      </div>

      {sub === 'locais' && (
        <ReproLocais
          locaisRepro={locaisRepro}
          vetsExternos={vetsExternos}
          vetKmLocais={vetKmLocais}
          addLocalRepro={addLocalRepro}
          updateLocalRepro={updateLocalRepro}
          deleteLocalRepro={deleteLocalRepro}
          onOpen={onOpenLocal}
        />
      )}
      {sub === 'centrais' && (
        <ReproCentrais
          centraisRepro={centraisRepro}
          addCentralRepro={addCentralRepro}
          updateCentralRepro={updateCentralRepro}
          deleteCentralRepro={deleteCentralRepro}
        />
      )}
      {sub === 'proprietarios' && (
        <ReproProprietarios
          propRepro={propRepro}
          locaisRepro={locaisRepro}
          addProprietario={addProprietario}
          updateProprietario={updateProprietario}
          deleteProprietario={deleteProprietario}
        />
      )}
      {sub === 'eguas' && (
        <ReproEguas
          eguasRepro={eguasRepro}
          propRepro={propRepro}
          locaisRepro={locaisRepro}
          addCavalo={addCavalo}
          updateCavalo={updateCavalo}
          deleteCavalo={deleteCavalo}
          onOpenHistorico={onOpenHistoricoEgua}
          formAbertoExterno={abrirGestanteForm}
          onFecharFormExterno={onConsumirGestanteForm}
          preFillCategoria={abrirGestanteForm ? 'Gestante' : null}
        />
      )}
      {sub === 'garanhoes' && (
        <ReproGaranhoes
          garanhoes={eguasRepro.filter(ehGaranhao)}
          propRepro={propRepro}
          registrosRepro={registrosRepro}
          addCavalo={addCavalo}
          updateCavalo={updateCavalo}
          deleteCavalo={deleteCavalo}
          onOpenHistorico={onOpenHistoricoEgua}
          onNovaColeta={onNovaColeta}
        />
      )}
      {sub === 'insumos' && (
        <ReproCobCatalogo
          tipo="insumos"
          itens={insumos}
          addItem={addInsumo}
          updateItem={updateInsumo}
          deleteItem={deleteInsumo}
        />
      )}
      {sub === 'servicos' && (
        <ReproCobCatalogo
          tipo="servicos"
          itens={servicos}
          todosInsumos={insumos}
          addItem={addServico}
          updateItem={updateServico}
          deleteItem={deleteServico}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Detalhe do local — mostra dados + km cadastrado por cada vet
// (colorido). Qualquer vet pode ver a lista, cada um só edita
// seu próprio valor via aba Cobranças.
// ─────────────────────────────────────────────────────────────
function ReproLocalDetalhe({ local, vetsExternos, vetKmLocais, onBack, onEdit }) {
  const kmDoLocal = vetKmLocais.filter(k => k.localId === local.id);
  const linhas = vetsExternos.map(v => {
    const k = kmDoLocal.find(x => x.vetId === v.id);
    return { vet: v, valor: k ? Number(k.valor) : null };
  });

  return (
    <div>
      <TopBar title={local.nome} subtitle="Local atendido" action={
        <button onClick={onEdit} style={{
          width: 36, height: 36, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--card)',
          display: 'grid', placeItems: 'center', cursor: 'pointer', color: 'var(--ink-2)',
        }}>
          <Icon name="edit" size={16} />
        </button>
      } />
      <div style={{ padding: '4px 20px 0' }}>
        <button onClick={onBack} style={{
          background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer',
          padding: '6px 0', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--sans)',
        }}>
          <Icon name="arrow-left" size={14} /> Voltar
        </button>
      </div>
      <div style={{ padding: '10px 20px' }}>
        <div style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
          padding: 14, marginBottom: 12,
        }}>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Dados do local</div>
          <DetalheLinha label="Endereço" valor={local.endereco || '—'} />
          <DetalheLinha label="Cidade" valor={[local.cidade, local.estado].filter(Boolean).join(' / ') || '—'} />
          {local.observacoes && <DetalheLinha label="Observações" valor={local.observacoes} />}
        </div>

        <div style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 14,
        }}>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Km por veterinário</div>
          {linhas.length === 0 && (
            <div style={{ color: 'var(--ink-3)', fontSize: 13, padding: '6px 0' }}>Sem vets cadastrados.</div>
          )}
          {linhas.map(({ vet, valor }) => (
            <div key={vet.id} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0',
              borderTop: '1px solid var(--line-soft, var(--line))',
            }}>
              <div style={{
                width: 10, height: 10, borderRadius: 10, background: vet.cor || '#7c2d8c', flexShrink: 0,
              }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)' }}>{vet.nome}</div>
              </div>
              <div style={{
                fontFamily: 'var(--serif)', fontSize: 14,
                color: valor === null ? 'var(--ink-3)' : 'var(--ink)',
              }}>
                {valor === null ? '—' : formatBRL(valor)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Cobranças — apenas Km por local do vet logado (insumos e
// serviços agora vivem em Cadastros).
// ─────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────
// Painel — wrapper com 4 sub-abas: Dashboard | Garanhões | Éguas | Calendário
// ─────────────────────────────────────────────────────────────
function ReproPainel({
  registrosRepro, eguasRepro, vetsExternos, locaisRepro,
  servicos = [], centraisRepro = [],
  currentUser, onSelectEvento,
  vetBundle = null, apenasReproducao = false,
}) {
  const [sub, setSub] = useState('dashboard');
  const abas = [
    ['dashboard', 'Dashboard'],
    ['garanhoes', 'Garanhões'],
    ['eguas', 'Éguas'],
    ['calendario', 'Calendário'],
  ];
  return (
    <div>
      <TopBar title="Painel" subtitle="Dashboard · Garanhões · Éguas · Calendário" />
      <div style={{ display: 'flex', borderBottom: '1px solid var(--line)', background: 'var(--bg)' }}>
        {abas.map(([id, lbl]) => (
          <button key={id} onClick={() => setSub(id)} style={{
            flex: 1, padding: '11px 4px', border: 'none', background: 'none',
            borderBottom: `2px solid ${sub === id ? CORES_TAB_ATIVA : 'transparent'}`,
            color: sub === id ? CORES_TAB_ATIVA : 'var(--ink-3)',
            fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>{lbl}</button>
        ))}
      </div>
      {sub === 'dashboard' && (
        <ReproDashboard
          registrosRepro={registrosRepro}
          eguasRepro={eguasRepro}
          vetsExternos={vetsExternos}
          servicos={servicos}
          centraisRepro={centraisRepro}
          currentUser={currentUser}
        />
      )}
      {(sub === 'garanhoes' || sub === 'eguas') && (
        <ReproResultados
          por={sub === 'garanhoes' ? 'garanhao' : 'egua'}
          registrosRepro={registrosRepro}
          eguasRepro={eguasRepro}
        />
      )}
      {sub === 'calendario' && (
        <ReproCalendario
          registrosRepro={registrosRepro}
          eguasRepro={eguasRepro}
          locaisRepro={locaisRepro}
          vetsExternos={vetsExternos}
          onSelectEvento={onSelectEvento}
          vetBundle={vetBundle}
          apenasReproducao={apenasReproducao}
        />
      )}
    </div>
  );
}

// ── Resultado por IA (regras do Painel) ──────────────────────
// Usadas pelo Dashboard e pelas abas Garanhões/Éguas, pra que a mesma
// IA conte igual em todas.

// CEs vinculadas a uma IA, com qualquer resultado (iaOrigemId OU
// heurística: mesma égua + CE em até 15 dias depois da IA). Base
// COMPLETA, não só do mês — a CE pode ter caído no mês seguinte.
function cesVinculadasDaIa(registros, ia) {
  return (registros || []).filter(r => {
    if (r.tipo !== 'transferencia_embriao') return false;
    if (r.dados?.iaOrigemId === ia.id) return true;
    if (r.eguaId !== ia.eguaId) return false;
    if (!r.data || !ia.data) return false;
    if (r.data < ia.data) return false;
    const dd = (new Date(r.data + 'T12:00:00') - new Date(ia.data + 'T12:00:00')) / 86400000;
    return dd >= 0 && dd <= 15;
  });
}

// DGs lançados como registro à parte (Diagnóstico de Gestação) da
// mesma égua, depois da IA e antes da próxima IA dela. É por aí que
// costuma entrar o DG12 da IA pra prenhez na própria égua.
function dgsSeparadosDaIa(registros, ia) {
  if (!ia.data) return [];
  const proximaIa = (registros || [])
    .filter(x => x.tipo === 'inseminacao_artificial' && x.eguaId === ia.eguaId && (x.data || '') > ia.data)
    .map(x => x.data)
    .sort()[0];
  return (registros || []).filter(r => r.tipo === 'diagnostico_gestacao'
    && r.eguaId === ia.eguaId
    && r.data && r.data >= ia.data
    && (!proximaIa || r.data < proximaIa)
    && (r.dados?.resultado === 'positivo' || r.dados?.resultado === 'negativo'));
}

// IA pra prenhez na própria égua: algum DG lançado / algum DG positivo
// (nos campos da própria IA ou em registro à parte).
const CAMPOS_DG_IA = ['dgInicial', 'dg15', 'dg45', 'dg60'];
function iaPrenhezTemDg(registros, ia) {
  const d = ia.dados || {};
  return CAMPOS_DG_IA.some(k => d[k] === 'positivo' || d[k] === 'negativo')
    || dgsSeparadosDaIa(registros, ia).length > 0;
}
function iaPrenhezPositiva(registros, ia) {
  const d = ia.dados || {};
  return CAMPOS_DG_IA.some(k => d[k] === 'positivo')
    || dgsSeparadosDaIa(registros, ia).some(dg => dg.dados.resultado === 'positivo');
}

// IA que já teve tempo de dar resultado — base justa das taxas. IA
// recente contada como "sem Embr+" derruba a taxa. Entram só:
//  - destino=transferencia: IA que já virou CE (positiva ou negativa)
//  - destino=prenhez (na própria égua): IA com DG lançado ou que já
//    chegou no D12 (dia do primeiro DG)
function iaResolvida(registros, ia, hojeIso) {
  const destino = ia.dados?.destino;
  if (destino === 'transferencia') return cesVinculadasDaIa(registros, ia).length > 0;
  if (destino === 'prenhez') {
    return iaPrenhezTemDg(registros, ia) || (!!ia.data && addDias(ia.data, 12) <= hojeIso);
  }
  return false;
}

// Embriões positivados de uma IA: TE soma os embriões das CEs+;
// prenhez na própria égua conta 1 se algum DG deu positivo.
function embrioesPosDaIa(registros, ia) {
  const destino = ia.dados?.destino;
  if (destino === 'transferencia') {
    return cesVinculadasDaIa(registros, ia)
      .filter(ce => ce.dados?.resultado === 'positivo')
      .reduce((soma, ce) => soma + Math.max(1, Number(ce.dados?.qtdEmbrioes) || 1), 0);
  }
  if (destino === 'prenhez') return iaPrenhezPositiva(registros, ia) ? 1 : 0;
  return 0;
}

// ── Dashboard ────────────────────────────────────────────────
function ReproDashboard({ registrosRepro, eguasRepro, vetsExternos, servicos = [], centraisRepro = [], currentUser }) {
  const hoje = new Date();
  // Default: mês mais recente com registros. Se não há registros, mês atual.
  const mesInicial = useMemo(() => {
    const datas = (registrosRepro || []).map(r => r.data).filter(Boolean).sort();
    if (datas.length === 0) return { mes: hoje.getMonth() + 1, ano: hoje.getFullYear() };
    const ultima = datas[datas.length - 1];
    const [y, m] = ultima.split('-');
    return { mes: Number(m), ano: Number(y) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [mesRef, setMesRef] = useState(mesInicial);
  const [filtroVetId, setFiltroVetId] = useState('');
  const [todosMeses, setTodosMeses] = useState(false);
  // Lista detalhada que abre ao clicar nos cards de topo
  const [detalheAberto, setDetalheAberto] = useState(null); // 'ia' | 'ce' | 'dg' | 'sv' | null

  const emMes = (iso) => {
    if (!iso) return false;
    const [y, m] = iso.split('-');
    return Number(y) === mesRef.ano && Number(m) === mesRef.mes;
  };

  // Resolve a IA de origem de uma CE (preferência: iaOrigemId; fallback:
  // última IA da mesma égua com destino=transferencia nos 15 dias
  // anteriores). Usado pra atribuir CE/DG ao vet INSEMINADOR (quem
  // inseminou, não quem coletou — essa é a regra do negócio pra medir
  // sucesso reprodutivo).
  const todasIas = (registrosRepro || []).filter(r => r.tipo === 'inseminacao_artificial');
  const iaDeOrigem = (ce) => {
    if (ce.dados?.iaOrigemId) {
      return todasIas.find(ia => ia.id === ce.dados.iaOrigemId) || null;
    }
    const candidatas = todasIas
      .filter(ia => ia.eguaId === ce.eguaId
        && ia.dados?.destino === 'transferencia'
        && (ia.data || '') <= (ce.data || ''))
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    for (const ia of candidatas) {
      if (!ia.data || !ce.data) continue;
      const diasDiff = (new Date(ce.data + 'T12:00:00') - new Date(ia.data + 'T12:00:00')) / 86400000;
      if (diasDiff <= 15) return ia;
    }
    return null;
  };
  const vetDaCe = (ce) => iaDeOrigem(ce)?.vetId || ce.vetId;

  // Base: tudo do mês (sem filtro de vet). Filtro de vet aplica de forma
  // diferente por métrica.
  //
  // REGRA CENTRAL: processos reprodutivos são atribuídos ao mês da IA
  // de origem. IA de setembro → CE/DGs dessa IA alimentam setembro
  // (mesmo que tenham acontecido em outubro). Assim o funil IA → Embr+
  // → Prenh. compara coisas do mesmo lote.
  // Exceções:
  //  - CF: usa o mês do próprio CF (manejo pré-IA, não tem IA vinculada)
  //  - SV: usa o mês do próprio registro
  const regsMes = (registrosRepro || []).filter(r => todosMeses || emMes(r.data));
  const regs = filtroVetId ? regsMes.filter(r => r.vetId === filtroVetId) : regsMes;

  const semDadosMes = !todosMeses && regs.length === 0;
  const totalRegistrosGlobal = (registrosRepro || []).length;

  // IAs do mês (filtro de vet executor = inseminador)
  const iasDoMes = regs.filter(r => r.tipo === 'inseminacao_artificial');
  const totalIA = iasDoMes.length;

  const cfsDoMes = regs.filter(r => r.tipo === 'controle_folicular');
  const totalCF = cfsDoMes.length;
  const svsDoMes = regs.filter(r => r.tipo === 'servico_avulso');

  // Separa IAs do mês por destino pros cálculos de Embr+ e Prenh.
  const iasPrenhez = iasDoMes.filter(r => r.dados?.destino === 'prenhez');
  const iasParaTe = iasDoMes.filter(r => r.dados?.destino === 'transferencia');

  // CEs+ vinculadas a uma IA (ver cesVinculadasDaIa)
  const encontraCesDaIa = (ia) => cesVinculadasDaIa(registrosRepro, ia).filter(r => r.dados?.resultado === 'positivo');

  // IAs já resolvidas — base do gráfico IA × Embr+ (ver iaResolvida)
  const hojeIso = hoje.toLocaleDateString('sv-SE');
  const totalIaResolvidas = iasDoMes.filter(ia => iaResolvida(registrosRepro, ia, hojeIso)).length;

  // CE do mês atribuídas (via mês da IA de origem). Usada só pelo
  // detalhe antigo; a métrica central é embrioesPosLinhas.
  const cesAtribuidas = [];
  for (const ia of iasParaTe) {
    for (const ce of encontraCesDaIa(ia)) cesAtribuidas.push(ce);
  }

  // ── Embriões positivados — ancorados ao mês da IA ─────────────
  // Pra cada IA do mês:
  //  - destino=transferencia: itera CE+ vinculadas, soma qtdEmbrioes
  //  - destino=prenhez: conta se tem algum DG positivo, na própria IA
  //    ou lançado à parte
  const embrioesPosLinhas = [];
  for (const ia of iasParaTe) {
    const ces = encontraCesDaIa(ia);
    for (const ce of ces) {
      const qtd = Math.max(1, Number(ce.dados?.qtdEmbrioes) || 1);
      for (let i = 0; i < qtd; i++) {
        embrioesPosLinhas.push({
          key: `${ce.id}:${i}`, tipo: 'ce', regId: ce.id, embIdx: i, qtd,
          cavaloId: ce.eguaId, data: ce.data,
          garanhao: ia.dados?.garanhao || ce.dados?.garanhao || '',
          iaData: ia.data,
          vetInseminador: ia.vetId,
        });
      }
    }
  }
  for (const ia of iasPrenhez) {
    const d = ia.dados || {};
    if (iaPrenhezPositiva(registrosRepro, ia)) {
      embrioesPosLinhas.push({
        key: `${ia.id}:0`, tipo: 'prenhez', regId: ia.id, embIdx: 0, qtd: 1,
        cavaloId: ia.eguaId, data: ia.data,
        garanhao: d.garanhao || '', iaData: ia.data,
        vetInseminador: ia.vetId,
      });
    }
  }
  const totalEmbrioesPos = embrioesPosLinhas.length;

  // ── Coletas de embrião feitas — ancoradas ao mês da IA ────────
  // Todas as CEs (positivas e negativas) vinculadas às IAs pra TE do
  // mês. 1 linha por coleta (não por embrião).
  const coletasLinhas = [];
  const cesVistas = new Set();
  for (const ia of iasParaTe) {
    for (const ce of cesVinculadasDaIa(registrosRepro, ia)) {
      if (cesVistas.has(ce.id)) continue;
      cesVistas.add(ce.id);
      coletasLinhas.push({
        key: ce.id, regId: ce.id, cavaloId: ce.eguaId, data: ce.data,
        garanhao: ia.dados?.garanhao || ce.dados?.garanhao || '',
        iaData: ia.data,
        resultado: ce.dados?.resultado || null,
        qtd: Math.max(1, Number(ce.dados?.qtdEmbrioes) || 1),
        vetInseminador: ia.vetId,
      });
    }
  }
  const totalColetas = coletasLinhas.length;
  const totalEmbrioesPosCe = embrioesPosLinhas.filter(l => l.tipo === 'ce').length;
  const totalEmbrioesPosPrenhez = embrioesPosLinhas.filter(l => l.tipo === 'prenhez').length;

  // ── Embriões que viraram DG15+ (sobrevivência inicial) ────────
  // Um gráfico por origem, cada um contra o Embr+ da mesma origem:
  // embriões de CE+ que positivaram na receptora e IAs pra prenhez
  // na própria égua. Conta como DG15+ qualquer DG positivo do D15 em
  // diante (não precisa ser exatamente no D15):
  //  - CE: na própria CE (dados.dgXX ou dgsEmbrioes[i].dgXX), OU na
  //    inovulação vinculada à CE via ceOrigemId
  //  - IA prenhez: dados.dg15/dg45/dg60 da própria IA (botões do painel
  //    de acompanhamento) OU DG+ lançado à parte a partir de 15 dias
  //    depois da IA
  const embrioesDg15Linhas = [];
  for (const ia of iasParaTe) {
    for (const ce of encontraCesDaIa(ia)) {
      const d = ce.dados || {};
      const qtd = Math.max(1, Number(d.qtdEmbrioes) || 1);
      const dgsArr = Array.isArray(d.dgsEmbrioes) ? d.dgsEmbrioes : [];
      // Inovulação ligada a CADA embrião (o da central não tem inovulação)
      const { porPosicao: inovPorEmbriao } = inovulacoesPorEmbriaoDaCe(ce, registrosRepro);
      for (let i = 0; i < qtd; i++) {
        const emb = (qtd === 1 && dgsArr.length === 0)
          ? { dg15: d.dg15 || null, dg30: d.dg30 || null, dg45: d.dg45 || null, dg60: d.dg60 || null }
          : (dgsArr[i] || {});
        // DG+ do D15 em diante marcado na CE OU na inovulação deste embrião.
        // Antes uma inovulação positiva contava para todos os embriões da coleta.
        const dg15DaCe = ['dg15', 'dg30', 'dg45', 'dg60'].some(k => emb[k] === 'positivo');
        const inovDoEmb = inovPorEmbriao.get(i);
        const dg15DaInov = !!inovDoEmb && ['dg15', 'dg25', 'dg45', 'dg60'].some(k => inovDoEmb.dados?.[k] === 'positivo');
        if (dg15DaCe || dg15DaInov) {
          embrioesDg15Linhas.push({
            key: `${ce.id}:${i}`, tipo: 'ce',
            regId: ce.id, cavaloId: ce.eguaId, embIdx: i, qtd,
            data: ce.data,
            garanhao: ia.dados?.garanhao || '',
            iaData: ia.data,
            vetInseminador: ia.vetId,
          });
        }
      }
    }
  }
  for (const ia of iasPrenhez) {
    const d = ia.dados || {};
    const dg15Separado = dgsSeparadosDaIa(registrosRepro, ia).some(dg => {
      if (dg.dados.resultado !== 'positivo') return false;
      const dias = Math.round((new Date(dg.data + 'T12:00:00') - new Date(ia.data + 'T12:00:00')) / 86400000);
      return dias >= 15;
    });
    if (['dg15', 'dg45', 'dg60'].some(k => d[k] === 'positivo') || dg15Separado) {
      embrioesDg15Linhas.push({
        key: `${ia.id}:0`, tipo: 'prenhez',
        regId: ia.id, cavaloId: ia.eguaId, embIdx: 0, qtd: 1,
        data: ia.data,
        garanhao: d.garanhao || '',
        iaData: ia.data,
        vetInseminador: ia.vetId,
      });
    }
  }
  const totalEmbrioesDg15Ce = embrioesDg15Linhas.filter(l => l.tipo === 'ce').length;
  const totalEmbrioesDg15Prenhez = embrioesDg15Linhas.filter(l => l.tipo === 'prenhez').length;

  // ── Prenhezes confirmadas (DG45+) — ancoradas ao mês da IA ───
  // Pra cada IA do mês:
  //  - destino=prenhez: conta se dg45=positivo na própria IA
  //  - destino=transferencia: itera CE+ vinculadas → verifica DG45+ em
  //    cada embrião (via dg45 raiz ou dgsEmbrioes[]) E tbm inovulações
  //    que linkam a essa CE (via ceOrigemId)
  const prenhezesLinhas = [];
  for (const ia of iasPrenhez) {
    const d = ia.dados || {};
    if (d.dg45 !== 'positivo') continue;
    prenhezesLinhas.push({
      key: `${ia.id}:0`, tipo: 'prenhez', regId: ia.id, embIdx: 0, qtd: 1,
      cavaloId: ia.eguaId, data: ia.data,
      garanhao: d.garanhao || '', iaData: ia.data,
      destinoObj: null, receptora: null,
      dg15: d.dg15 || null, dg45: d.dg45 || null, dg60: d.dg60 || null,
      vetInseminador: ia.vetId,
    });
  }
  for (const ia of iasParaTe) {
    const ces = encontraCesDaIa(ia);
    for (const ce of ces) {
      const d = ce.dados || {};
      const qtd = Math.max(1, Number(d.qtdEmbrioes) || 1);
      const destinosArr = destinosDaCe(d);
      const dgsArr = Array.isArray(d.dgsEmbrioes) ? d.dgsEmbrioes : [];
      const { porPosicao: inovPorEmbriao } = inovulacoesPorEmbriaoDaCe(ce, registrosRepro);
      // DG45+ marcados diretamente na CE
      for (let i = 0; i < qtd; i++) {
        const emb = (qtd === 1 && dgsArr.length === 0)
          ? { dg15: d.dg15 || null, dg45: d.dg45 || null, dg60: d.dg60 || null, receptora: d.receptora || null }
          : (dgsArr[i] || {});
        if (emb.dg45 !== 'positivo') continue;
        // Mesmo embrião com DG45+ também na inovulação: conta só por ela
        if (inovPorEmbriao.get(i)?.dados?.dg45 === 'positivo') continue;
        prenhezesLinhas.push({
          key: `${ce.id}:${i}`, tipo: 'ce',
          regId: ce.id, cavaloId: ce.eguaId, embIdx: i, qtd,
          data: ce.data,
          garanhao: ia.dados?.garanhao || d.garanhao || '',
          iaData: ia.data,
          destinoObj: destinosArr[i] || null,
          receptora: emb.receptora || null,
          dg15: emb.dg15 || null, dg45: emb.dg45 || null, dg60: emb.dg60 || null,
          vetInseminador: ia.vetId,
        });
      }
      // Inovulações vinculadas a essa CE (via ceOrigemId) com DG45+
      const inovs = (registrosRepro || []).filter(r =>
        r.tipo === 'inovulacao_embriao' && r.dados?.ceOrigemId === ce.id);
      for (const inov of inovs) {
        if (inov.dados?.dg45 !== 'positivo') continue;
        prenhezesLinhas.push({
          key: `${inov.id}:0`, tipo: 'inovulacao',
          regId: inov.id, cavaloId: inov.eguaId, embIdx: 0, qtd: 1,
          data: inov.data,
          garanhao: ia.dados?.garanhao || inov.dados?.garanhao || '',
          iaData: ia.data,
          destinoObj: null, receptora: null,
          dg15: inov.dados?.dg15 || null, dg45: inov.dados?.dg45 || null, dg60: inov.dados?.dg60 || null,
          vetInseminador: ia.vetId,
        });
      }
    }
  }
  const totalPrenhezes = prenhezesLinhas.length;

  const cards = [
    { label: 'CF', key: 'cf', valor: totalCF, cor: '#0e7490', bg: '#cffafe', clicavel: true, hint: 'Controles foliculares' },
    { label: 'IA', key: 'ia', valor: totalIA, cor: '#7c2d8c', bg: '#f5e8ff', clicavel: true, hint: 'Inseminações' },
    { label: 'CE', key: 'coletas', valor: totalColetas, cor: '#c2410c', bg: '#ffedd5', clicavel: true, hint: 'Coletas de embrião' },
    { label: 'Embr+', key: 'embrioes_pos', valor: totalEmbrioesPos, cor: '#be185d', bg: '#fce7f3', clicavel: true, hint: 'Embriões positivados' },
    { label: 'Prenh.', key: 'prenhezes', valor: totalPrenhezes, cor: '#15803d', bg: '#dcfce7', clicavel: true, hint: 'Prenhezes DG45+' },
  ];

  return (
    <div>
      {!todosMeses && <NavMes mesRef={mesRef} setMesRef={setMesRef} />}
      <div style={{ padding: '8px 20px 4px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <label style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer',
          fontSize: 12, color: todosMeses ? CORES_TAB_ATIVA : 'var(--ink-3)', fontWeight: 600,
        }}>
          <input type="checkbox" checked={todosMeses} onChange={e => setTodosMeses(e.target.checked)}
            style={{ width: 14, height: 14, cursor: 'pointer' }} />
          Ver todos os meses
        </label>
        <div style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--ink-3)' }}>
          {todosMeses ? `${regs.length} registro(s) no total` : `${regs.length} registro(s) no mês`}
        </div>
      </div>
      <div style={{ padding: '4px 20px 8px' }}>
        <FiltroVet vets={vetsExternos} valor={filtroVetId} onChange={setFiltroVetId} />
      </div>

      {semDadosMes && (
        <div style={{
          margin: '8px 20px',
          background: 'var(--card)', border: '1px dashed var(--line)', borderRadius: 12,
          padding: '20px 16px', textAlign: 'center', color: 'var(--ink-3)',
        }}>
          <div style={{ fontSize: 13, marginBottom: 4 }}>Nenhum registro neste mês.</div>
          {totalRegistrosGlobal > 0 && (
            <div style={{ fontSize: 11 }}>
              Existem <strong>{totalRegistrosGlobal}</strong> registro(s) em outros meses. Navegue com ‹ › ou marque <strong>"Ver todos os meses"</strong>.
            </div>
          )}
        </div>
      )}

      <div style={{ padding: '4px 20px 12px', display: 'grid', gridTemplateColumns: `repeat(${cards.length}, 1fr)`, gap: 6 }}>
        {cards.map(c => (
          <button
            key={c.label}
            onClick={c.clicavel ? () => setDetalheAberto(c.key) : undefined}
            disabled={!c.clicavel}
            title={c.hint || c.label}
            style={{
              background: c.bg, border: `1px solid ${c.cor}30`, borderRadius: 12,
              padding: '12px 3px', textAlign: 'center', minWidth: 0,
              cursor: c.clicavel ? 'pointer' : 'default', fontFamily: 'inherit',
            }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 26, color: c.cor, lineHeight: 1 }}>{c.valor}</div>
            <div style={{ fontSize: 10, color: c.cor, fontWeight: 700, letterSpacing: '0.06em', marginTop: 4 }}>{c.label}</div>
            {c.hint && <div style={{ fontSize: 9, color: c.cor, opacity: 0.7, marginTop: 2 }}>{c.hint}</div>}
          </button>
        ))}
      </div>

      {/* Análises comparativas — 3 gráficos de barras pareadas que
          medem taxas-chave do funil reprodutivo. */}
      <div style={{ padding: '0 20px 20px' }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontWeight: 700 }}>
          Análises
        </div>
        <GraficoComparativo
          titulo="IA × Embr+"
          hint={`Só entram IAs que já viraram CE ou que já chegaram no DG12 (prenhez na própria égua): ${totalIaResolvidas} de ${totalIA}`}
          valorA={totalIaResolvidas} labelA="IA" corA="#7c2d8c"
          valorB={totalEmbrioesPos} labelB="Embr+" corB="#be185d"
        />
        <GraficoComparativo
          titulo="Embr+ coleta × DG15+"
          hint="Embriões de coletas positivas que viraram DG15+ na receptora"
          valorA={totalEmbrioesPosCe} labelA="Embr+" corA="#be185d"
          valorB={totalEmbrioesDg15Ce} labelB="DG15+" corB="#f59e0b"
        />
        <GraficoComparativo
          titulo="Embr+ própria matriz × DG15+"
          hint="Inseminações pra prenhez na própria matriz com Embr+ que viraram DG15+"
          valorA={totalEmbrioesPosPrenhez} labelA="Embr+" corA="#be185d"
          valorB={totalEmbrioesDg15Prenhez} labelB="DG15+" corB="#f59e0b"
        />
        <GraficoComparativo
          titulo="Embr+ × Prenh."
          hint="Taxa de prenhez confirmada (DG45+) entre os embriões positivados"
          valorA={totalEmbrioesPos} labelA="Embr+" corA="#be185d"
          valorB={totalPrenhezes} labelB="Prenh." corB="#15803d"
        />
        <GraficoComparativo
          titulo="IA × Prenh."
          hint="Taxa geral de sucesso: prenhez confirmada (DG45+) por inseminação"
          valorA={totalIA} labelA="IA" corA="#7c2d8c"
          valorB={totalPrenhezes} labelB="Prenh." corB="#15803d"
        />
      </div>

      {detalheAberto && (
        <DetalhePainelLista
          tipo={detalheAberto}
          iasDoMes={iasDoMes}
          cesAtribuidas={cesAtribuidas}
          cfsDoMes={cfsDoMes}
          embrioesPosLinhas={embrioesPosLinhas}
          coletasLinhas={coletasLinhas}
          prenhezesLinhas={prenhezesLinhas}
          svsDoMes={svsDoMes}
          eguasRepro={eguasRepro}
          vetsExternos={vetsExternos}
          servicos={servicos}
          centraisRepro={centraisRepro}
          iaDeOrigem={iaDeOrigem}
          filtroVetAtivo={!!filtroVetId}
          onClose={() => setDetalheAberto(null)}
        />
      )}
    </div>
  );
}

// Lista detalhada que abre ao clicar em um card do dashboard.
// tipo: 'ia' | 'ce' | 'dg'
function DetalhePainelLista({
  tipo, iasDoMes = [], cesAtribuidas = [], cfsDoMes = [],
  embrioesPosLinhas = [], prenhezesLinhas = [], coletasLinhas = [],
  svsDoMes = [],
  eguasRepro = [], vetsExternos = [], servicos = [], centraisRepro = [],
  iaDeOrigem = null, filtroVetAtivo = false, onClose,
}) {
  const nomeEgua = (id) => eguasRepro.find(e => e.id === id)?.nome || '—';
  const nomeServico = (id) => servicos.find(s => s.id === id)?.nome || '—';
  const corDoVet = (id) => vetsExternos.find(v => v.id === id)?.cor || 'var(--line)';
  const nomeDoVet = (id) => vetsExternos.find(v => v.id === id)?.nome || null;
  const momentoLabel = (m) => m === 'pre_ovulacao' ? 'Pré' : m === 'pos_ovulacao' ? 'Pós' : '—';
  const nomeCentral = (id) => centraisRepro.find(c => c.id === id)?.nome || '—';
  const titulo = tipo === 'ia' ? 'Inseminações'
    : tipo === 'cf' ? 'Controles foliculares'
    : tipo === 'coletas' ? 'Coletas de embrião'
    : tipo === 'embrioes_pos' ? 'Embriões positivados'
    : tipo === 'prenhezes' ? 'Prenhezes confirmadas (DG45+)'
    : tipo === 'sv' ? 'Serviços avulsos'
    : '—';

  // Helpers de UI reutilizados por cada tipo
  const subsIa = (dados) => [
    dados?.qtdPalhetas ? `${dados.qtdPalhetas} palheta(s)` : null,
    dados?.ovulacoes ? `${dados.ovulacoes} ovulação(ões)` : null,
    `Momento: ${momentoLabel(dados?.momento)}`,
    dados?.destino === 'transferencia' ? '→ CE' : dados?.destino === 'prenhez' ? '→ Prenhez' : null,
  ].filter(Boolean);

  let linhas = [];
  if (tipo === 'ia') {
    linhas = [...iasDoMes]
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
      .map(r => ({
        key: r.id, vetId: r.vetId,
        titulo: `${r.dados?.garanhao || '—'} × ${nomeEgua(r.eguaId)}`,
        subs: [fmtDataBr(r.data), ...subsIa(r.dados)],
      }));
  } else if (tipo === 'cf') {
    linhas = [...cfsDoMes]
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
      .map(r => {
        const d = r.dados || {};
        const subs = [
          fmtDataBr(r.data),
          d.ovarEsquerdo || d.ovarioDireito ? `OE ${d.ovarEsquerdo || '—'} · OD ${d.ovarioDireito || '—'}` : null,
          d.edemaUterino ? `Edema ${d.edemaUterino}` : null,
          d.tonusUterino ? `TU ${d.tonusUterino}` : null,
          d.ovulou ? '✓ Ovulou' : null,
          d.dataInducaoOvulacao ? `Indução ${fmtDataBr(d.dataInducaoOvulacao)}${d.horaInducaoOvulacao ? ' ' + d.horaInducaoOvulacao : ''}` : null,
        ].filter(Boolean);
        return { key: r.id, vetId: r.vetId, titulo: nomeEgua(r.eguaId), subs };
      });
  } else if (tipo === 'embrioes_pos') {
    linhas = [...embrioesPosLinhas]
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
      .map(l => ({
        key: l.key, vetId: l.vetInseminador,
        titulo: `${l.garanhao || '—'} × ${nomeEgua(l.cavaloId)}${l.qtd > 1 ? ` · embr. ${l.embIdx + 1}/${l.qtd}` : ''}`,
        chip: l.tipo === 'prenhez'
          ? { label: 'Prenhez na matriz · DG12+', bg: '#fce7f3', ink: '#9d174d' }
          : { label: '✓ Coleta positiva', bg: '#dcfce7', ink: '#15803d' },
        subs: [
          l.iaData ? `IA: ${fmtDataBr(l.iaData)}` : null,
          l.tipo === 'ce' ? `Coleta: ${fmtDataBr(l.data)}` : `Confirmado: ${fmtDataBr(l.data)}`,
        ].filter(Boolean),
      }));
  } else if (tipo === 'coletas') {
    linhas = [...coletasLinhas]
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
      .map(l => ({
        key: l.key, vetId: l.vetInseminador,
        titulo: `${l.garanhao || '—'} × ${nomeEgua(l.cavaloId)}`,
        chip: l.resultado === 'positivo'
          ? { label: `✓ Positiva${l.qtd > 1 ? ` · ${l.qtd} embr.` : ''}`, bg: '#dcfce7', ink: '#15803d' }
          : l.resultado === 'negativo'
            ? { label: '✗ Negativa', bg: '#fee2e2', ink: '#dc2626' }
            : { label: 'Sem resultado', bg: 'var(--soft)', ink: 'var(--ink-3)' },
        subs: [
          l.iaData ? `IA: ${fmtDataBr(l.iaData)}` : null,
          `Coleta: ${fmtDataBr(l.data)}`,
        ].filter(Boolean),
      }));
  } else if (tipo === 'prenhezes') {
    linhas = [...prenhezesLinhas]
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
      .map(l => {
        const d = l.destinoObj;
        const destinoLabel = l.tipo === 'prenhez'
          ? `Prenhez na matriz: ${nomeEgua(l.cavaloId)}`
          : l.tipo === 'inovulacao'
            ? `Receptora: ${nomeEgua(l.cavaloId)}`
            : (d?.tipo === 'central'
              ? `Central: ${nomeCentral(d.centralId)}${l.receptora ? ` · Rec.: ${l.receptora}` : ''}`
              : d?.tipo === 'egua'
                ? `Égua: ${d.eguaNome || '—'}`
                : '—');
        return {
          key: l.key, vetId: l.vetInseminador,
          titulo: `${l.garanhao || '—'} × ${nomeEgua(l.cavaloId)}${l.qtd > 1 ? ` · embr. ${l.embIdx + 1}/${l.qtd}` : ''}`,
          chip: { label: '✓ DG45+', bg: '#dcfce7', ink: '#15803d' },
          subs: [
            l.iaData ? `IA: ${fmtDataBr(l.iaData)}` : null,
            destinoLabel,
          ].filter(Boolean),
        };
      });
  } else if (tipo === 'sv') {
    linhas = [...svsDoMes]
      .sort((a, b) => (b.data || '').localeCompare(a.data || ''))
      .map(r => ({
        key: r.id, vetId: r.vetId,
        titulo: nomeServico(r.dados?.servicoId),
        subs: [
          fmtDataBr(r.data),
          `Égua: ${nomeEgua(r.eguaId)}`,
        ],
      }));
  }

  return (
    <Modal onClose={onClose}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 10 }}>
        {titulo} <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>· {linhas.length}</span>
      </div>
      {linhas.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--ink-3)', padding: '24px 0', textAlign: 'center' }}>
          Nenhum registro encontrado nesse filtro.
        </div>
      )}
      <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
        {linhas.map(l => {
          // Borda esquerda com cor do vet, mesmo padrão do kanban/caderno.
          // Quando filtro de vet está ativo, a borda ainda aparece (identifica
          // o inseminador no caso de DG/CE) mas é informação redundante.
          const nomeVet = nomeDoVet(l.vetId);
          return (
            <div key={l.key} style={{
              padding: '10px 10px', borderBottom: '1px solid var(--line)',
              borderLeft: `3px solid ${corDoVet(l.vetId)}`,
              background: 'var(--card)',
              marginBottom: 4, borderRadius: 4,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                <div style={{ flex: 1, fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)' }}>{l.titulo}</div>
                {l.chip && (
                  <span style={{
                    fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
                    background: l.chip.bg, color: l.chip.ink,
                  }}>{l.chip.label}</span>
                )}
                {!filtroVetAtivo && nomeVet && (
                  <span style={{
                    fontSize: 10, color: '#fff', background: corDoVet(l.vetId),
                    padding: '2px 6px', borderRadius: 4, fontWeight: 700,
                  }}>{nomeVet.split(' ')[0]}</span>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{l.subs.join(' · ')}</div>
              {l.dgs && (
                <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                  {['dg15', 'dg45', 'dg60'].map(k => (
                    <span key={k} style={{
                      fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4,
                      background: l.dgs[k].bg, color: l.dgs[k].ink,
                    }}>{k.toUpperCase()}: {l.dgs[k].label}</span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button onClick={onClose} style={{
        marginTop: 10, width: '100%', padding: '11px', borderRadius: 10,
        border: '1px solid var(--line)', background: 'var(--card)',
        color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
      }}>Fechar</button>
    </Modal>
  );
}

const FiltroVet = ({ vets, valor, onChange }) => (
  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
    <button onClick={() => onChange('')} style={filtroBtn(!valor)}>Todos</button>
    {vets.map(v => (
      <button key={v.id} onClick={() => onChange(v.id === valor ? '' : v.id)} style={{
        ...filtroBtn(valor === v.id),
        borderColor: valor === v.id ? v.cor : 'var(--line)',
        color: valor === v.id ? v.cor : 'var(--ink-3)',
      }}>
        <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 8, background: v.cor, marginRight: 4 }} />
        {v.nome.split(' ')[0]}
      </button>
    ))}
  </div>
);
const filtroBtn = (ativo) => ({
  padding: '6px 10px', borderRadius: 20, border: `1px solid ${ativo ? 'var(--ink)' : 'var(--line)'}`,
  background: ativo ? 'var(--card)' : 'transparent', color: ativo ? 'var(--ink)' : 'var(--ink-3)',
  fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
});

// Gráfico de duas barras pareadas pra comparar métricas A × B.
// A barra maior tem 100% da largura; a menor é proporcional. Mostra
// os valores absolutos + a taxa B/A em %. Útil pra visualizar funis
// (IA → Embr+ → Prenh.).
const GraficoComparativo = ({ titulo, hint, valorA, labelA, corA, valorB, labelB, corB }) => {
  const max = Math.max(valorA, valorB, 1);
  const pctA = (valorA / max) * 100;
  const pctB = (valorB / max) * 100;
  const taxa = valorA > 0 ? Math.round((valorB / valorA) * 100) : 0;
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 12, marginBottom: 10,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 2 }}>
        <span style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 600 }}>{titulo}</span>
        <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>
          taxa <strong style={{ color: corB }}>{taxa}%</strong>
        </span>
      </div>
      {hint && (
        <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 8 }}>{hint}</div>
      )}
      {/* Barra A */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: corA, width: 42, textAlign: 'right', letterSpacing: '0.03em' }}>{labelA}</span>
        <div style={{ flex: 1, height: 14, background: 'var(--soft)', borderRadius: 4, overflow: 'hidden', position: 'relative' }}>
          <div style={{ width: `${pctA}%`, height: '100%', background: corA, transition: 'width 0.3s' }} />
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', minWidth: 24, textAlign: 'right' }}>{valorA}</span>
      </div>
      {/* Barra B */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: corB, width: 42, textAlign: 'right', letterSpacing: '0.03em' }}>{labelB}</span>
        <div style={{ flex: 1, height: 14, background: 'var(--soft)', borderRadius: 4, overflow: 'hidden', position: 'relative' }}>
          <div style={{ width: `${pctB}%`, height: '100%', background: corB, transition: 'width 0.3s' }} />
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', minWidth: 24, textAlign: 'right' }}>{valorB}</span>
      </div>
    </div>
  );
};

const BarraPercentual = ({ titulo, valor, totalLabel, cor }) => (
  <div style={{
    background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 12, marginBottom: 8,
  }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
      <span style={{ color: 'var(--ink)' }}>{titulo}</span>
      <span style={{ color: 'var(--ink-3)' }}>{totalLabel} · <strong style={{ color: cor }}>{valor}%</strong></span>
    </div>
    <div style={{ height: 8, background: 'var(--soft)', borderRadius: 4, overflow: 'hidden' }}>
      <div style={{ width: `${valor}%`, height: '100%', background: cor }} />
    </div>
  </div>
);

// ── Resultados por garanhão / por égua ──────────────────────
// Ranking de IA × Embr+ com as mesmas regras do Dashboard: a taxa só
// usa IAs que já tiveram tempo de dar resultado (iaResolvida); as
// outras aparecem como "aguardando". IA sem destino não entra.

// Sufixo de criatório/stud-book no fim do nome do garanhão: a equipe
// lança às vezes "Grandorado", às vezes "Grandorado TN" — é o mesmo.
const SUFIXOS_GARANHAO = ['tn', 'z', 'br', 'bh', 'old', 'vdl', 'kwpn', 'sf', 'holst'];
const chaveGaranhao = (nome) => {
  const partes = norm(nome).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  if (partes.length > 1 && SUFIXOS_GARANHAO.includes(partes[partes.length - 1])) partes.pop();
  return partes.join(' ');
};

function ReproResultados({ por, registrosRepro, eguasRepro = [] }) {
  const hoje = new Date();
  const hojeIso = hoje.toLocaleDateString('sv-SE');
  // Mesmo mês inicial do Dashboard, mas abre em "todos os meses": um
  // mês só tem poucas IAs por garanhão/égua pra comparar.
  const mesInicial = useMemo(() => {
    const datas = (registrosRepro || []).map(r => r.data).filter(Boolean).sort();
    if (datas.length === 0) return { mes: hoje.getMonth() + 1, ano: hoje.getFullYear() };
    const [y, m] = datas[datas.length - 1].split('-');
    return { mes: Number(m), ano: Number(y) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [mesRef, setMesRef] = useState(mesInicial);
  const [todosMeses, setTodosMeses] = useState(true);
  const emMes = (iso) => {
    if (!iso) return false;
    const [y, m] = iso.split('-');
    return Number(y) === mesRef.ano && Number(m) === mesRef.mes;
  };

  const grupos = new Map();
  for (const ia of (registrosRepro || [])) {
    if (ia.tipo !== 'inseminacao_artificial') continue;
    if (!todosMeses && !emMes(ia.data)) continue;
    const destino = ia.dados?.destino;
    if (destino !== 'transferencia' && destino !== 'prenhez') continue;
    const nome = por === 'garanhao'
      ? (ia.dados?.garanhao || '').trim()
      : (eguasRepro.find(e => e.id === ia.eguaId)?.nome || '');
    const chave = por === 'garanhao' ? chaveGaranhao(nome) : (ia.eguaId || '');
    if (!grupos.has(chave)) grupos.set(chave, { chave, grafias: new Map(), ia: 0, embr: 0, aguardando: 0 });
    const g = grupos.get(chave);
    if (nome) g.grafias.set(nome, (g.grafias.get(nome) || 0) + 1);
    if (iaResolvida(registrosRepro, ia, hojeIso)) {
      g.ia += 1;
      g.embr += embrioesPosDaIa(registrosRepro, ia);
    } else {
      g.aguardando += 1;
    }
  }

  // Nome mostrado: a grafia mais completa (com o sufixo), depois a mais usada.
  const palavras = (s) => s.split(/\s+/).length;
  const linhas = [...grupos.values()]
    .map(g => ({
      ...g,
      nome: [...g.grafias.entries()]
        .sort((a, b) => palavras(b[0]) - palavras(a[0]) || b[1] - a[1] || a[0].localeCompare(b[0], 'pt'))[0]?.[0] || '',
      taxa: g.ia > 0 ? g.embr / g.ia : null,
    }))
    // Melhor taxa primeiro; empate → mais IAs. Sem resultado ainda e sem
    // garanhão informado vão pro fim.
    .sort((a, b) => {
      if (!a.chave !== !b.chave) return a.chave ? -1 : 1;
      if ((a.taxa === null) !== (b.taxa === null)) return a.taxa === null ? 1 : -1;
      return (b.taxa || 0) - (a.taxa || 0) || b.ia - a.ia || a.nome.localeCompare(b.nome, 'pt');
    });
  let posicao = 0;
  for (const l of linhas) l.posicao = (l.taxa !== null && l.chave) ? ++posicao : null;

  const nomeVazio = por === 'garanhao' ? 'Garanhão não informado' : 'Égua sem cadastro';

  return (
    <div>
      {!todosMeses && <NavMes mesRef={mesRef} setMesRef={setMesRef} />}
      <div style={{ padding: '8px 20px 4px' }}>
        <label style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer',
          fontSize: 12, color: todosMeses ? CORES_TAB_ATIVA : 'var(--ink-3)', fontWeight: 600,
        }}>
          <input type="checkbox" checked={todosMeses} onChange={e => setTodosMeses(e.target.checked)}
            style={{ width: 14, height: 14, cursor: 'pointer' }} />
          Ver todos os meses
        </label>
      </div>
      <div style={{ padding: '4px 20px 8px', fontSize: 10, color: 'var(--ink-3)' }}>
        Embr+ por IA, do melhor para o pior resultado. Só entram IAs que já viraram CE ou que já chegaram no DG12 (prenhez na própria égua).
      </div>

      <div style={{ padding: '0 20px 20px' }}>
        {linhas.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {todosMeses ? 'Nenhuma inseminação registrada.' : 'Nenhuma inseminação neste mês.'}
          </div>
        ) : (
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden' }}>
            {linhas.map((l, i) => (
              <div key={l.chave || '_'} style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                borderTop: i > 0 ? '1px solid var(--line)' : 'none',
              }}>
                <div style={{ width: 18, fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textAlign: 'right', flexShrink: 0 }}>
                  {l.posicao || ''}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {l.nome || nomeVazio}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                    {l.ia} IA · {l.embr} Embr+{l.aguardando > 0 ? ` · ${l.aguardando} aguardando` : ''}
                  </div>
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: l.taxa === null ? 'var(--ink-3)' : '#be185d', flexShrink: 0 }}>
                  {l.taxa === null ? '—' : `${Math.round(l.taxa * 100)}%`}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
// ── Calendário mensal (grid 7×N) ─────────────────────────────
function ReproCalendario({ registrosRepro, eguasRepro, locaisRepro, vetsExternos, onSelectEvento, vetBundle = null, apenasReproducao = false }) {
  const hoje = new Date();
  const [mesRef, setMesRef] = useState({ mes: hoje.getMonth() + 1, ano: hoje.getFullYear() });
  const [diaAberto, setDiaAberto] = useState(null); // iso YYYY-MM-DD

  // Gera 42 células (6 semanas) a partir da 1ª segunda antes/no dia 1
  const primeiroDia = new Date(mesRef.ano, mesRef.mes - 1, 1);
  const primeiroSemana = new Date(primeiroDia);
  primeiroSemana.setDate(primeiroSemana.getDate() - primeiroDia.getDay());
  const celulas = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(primeiroSemana);
    d.setDate(d.getDate() + i);
    celulas.push(d);
  }

  // Coleta todos os eventos e mapeia por data ISO
  const eventosPorDia = new Map();
  const add = (iso, ev) => {
    if (!iso) return;
    if (!eventosPorDia.has(iso)) eventosPorDia.set(iso, []);
    eventosPorDia.get(iso).push(ev);
  };
  // Registros de reprodução: procedimentos passados aparecem sempre,
  // retorno/coleta/indução só quando ainda não cumpridos.
  for (const r of (registrosRepro || [])) {
    const dados = r.dados || {};
    if (r.data) add(r.data, { r, tipoEv: 'procedimento', dataEv: r.data, fonte: 'repro', ...eventoBase(r) });
    if (r.dataRetorno && !retornoCumprido(r, registrosRepro)) {
      add(r.dataRetorno, { r, tipoEv: 'retorno', dataEv: r.dataRetorno, fonte: 'repro', ...eventoBase(r) });
    }
    if (dados.dataColetaAgendada && !coletaCumprida(r, registrosRepro)) {
      add(dados.dataColetaAgendada, { r, tipoEv: 'coleta', dataEv: dados.dataColetaAgendada, fonte: 'repro', ...eventoBase(r) });
    }
    if (dados.dataInducaoOvulacao && !inducaoCumprida(r, registrosRepro)) {
      add(dados.dataInducaoOvulacao, { r, tipoEv: 'inducao', dataEv: dados.dataInducaoOvulacao, hora: dados.horaInducaoOvulacao || '', fonte: 'repro', ...eventoBase(r) });
    }
  }
  // Eventos vet extras (quando vetBundle é fornecido e apenasReproducao=false):
  // procedimentos, anotações, vacinações, vermifugações, exames, medições, emergências, OPGs
  if (vetBundle && !apenasReproducao) {
    const eguasIds = new Set((eguasRepro || []).map(c => c.id));
    const eventosVet = eventosVetTodos({
      procedimentos: (vetBundle.procedimentos || []).filter(p => eguasIds.has(p.cavaloId)),
      anotacoesClinicas: (vetBundle.anotacoesClinicas || []).filter(a => eguasIds.has(a.cavaloId)),
      vacinacoesAnimais: (vetBundle.vacinacoesAnimais || []).filter(v => eguasIds.has(v.cavaloId)),
      vermifugacoesAnimais: (vetBundle.vermifugacoesAnimais || []).filter(v => eguasIds.has(v.cavaloId)),
      exames: (vetBundle.exames || []).filter(e => eguasIds.has(e.cavaloId)),
      medicoes: (vetBundle.medicoes || []).filter(m => eguasIds.has(m.cavaloId)),
      emergencias: (vetBundle.emergencias || []).filter(em => eguasIds.has(em.cavaloId)),
      opgs: (vetBundle.opgs || []).filter(o => eguasIds.has(o.cavaloId)),
    });
    for (const ev of eventosVet) add(ev.dataEv, ev);
  }

  const isoDe = (d) => d.toISOString().slice(0, 10);
  const hojeIso = isoDe(new Date());
  const mesAtivo = (d) => (d.getMonth() + 1) === mesRef.mes && d.getFullYear() === mesRef.ano;

  const dias = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

  const eventosDia = diaAberto ? (eventosPorDia.get(diaAberto) || []) : [];

  return (
    <div>
      <NavMes mesRef={mesRef} setMesRef={setMesRef} />
      <div style={{ padding: '4px 10px 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 2 }}>
          {dias.map((d, i) => (
            <div key={i} style={{ textAlign: 'center', fontSize: 10, color: 'var(--ink-3)', fontWeight: 700, padding: '4px 0' }}>{d}</div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
          {celulas.map((d, i) => {
            const iso = isoDe(d);
            const inMes = mesAtivo(d);
            const isHoje = iso === hojeIso;
            const evs = eventosPorDia.get(iso) || [];
            // até 6 bolinhas (cores dos vets únicos, com repeats por evento)
            const bolinhas = evs.slice(0, 6);
            return (
              <button
                key={i}
                onClick={() => setDiaAberto(iso)}
                style={{
                  aspectRatio: '1 / 1', minHeight: 40,
                  background: isHoje ? '#f5e8ff' : (inMes ? 'var(--card)' : 'transparent'),
                  border: `1px solid ${isHoje ? CORES_TAB_ATIVA : 'var(--line)'}`,
                  borderRadius: 8, padding: 4, cursor: 'pointer',
                  display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'space-between',
                  opacity: inMes ? 1 : 0.35,
                  color: 'var(--ink)',
                }}
              >
                <div style={{
                  fontSize: 11, fontWeight: isHoje ? 700 : 500,
                  color: isHoje ? CORES_TAB_ATIVA : 'var(--ink-2)', textAlign: 'right',
                }}>
                  {d.getDate()}
                </div>
                {bolinhas.length > 0 && (
                  <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap', justifyContent: 'flex-start' }}>
                    {bolinhas.map((ev, j) => {
                      const vet = vetsExternos.find(v => v.id === (ev.vetId || ev.r?.vetId));
                      return (
                        <div key={j} style={{
                          width: 6, height: 6, borderRadius: 6,
                          background: corEventoAmpliado(ev, vet),
                        }} />
                      );
                    })}
                    {evs.length > 6 && (
                      <div style={{ fontSize: 8, color: 'var(--ink-3)', lineHeight: 1 }}>+{evs.length - 6}</div>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Legenda das cores dos vets */}
        {vetsExternos.length > 0 && (
          <div style={{ marginTop: 14, padding: '10px 12px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10 }}>
            <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6, fontWeight: 700 }}>Vets</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {vetsExternos.map(v => (
                <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--ink-2)' }}>
                  <div style={{ width: 8, height: 8, borderRadius: 8, background: v.cor || CORES_TAB_ATIVA }} />
                  {v.nome.split(' ')[0]}
                </div>
              ))}
            </div>
          </div>
        )}
        {vetBundle && !apenasReproducao && (
          <div style={{ marginTop: 10, padding: '10px 12px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10 }}>
            <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6, fontWeight: 700 }}>Categorias</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {Object.entries(VET_TIPO_META).map(([k, m]) => (
                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--ink-2)' }}>
                  <div style={{ width: 8, height: 8, borderRadius: 8, background: m.cor }} />
                  {m.label}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {diaAberto && (
        <Modal onClose={() => setDiaAberto(null)}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 18, marginBottom: 12 }}>
            {fmtDataBr(diaAberto)}
          </div>
          {eventosDia.length === 0 && (
            <div style={{ color: 'var(--ink-3)', fontSize: 13, padding: '10px 0' }}>Sem eventos.</div>
          )}
          {eventosDia.map((ev, i) => {
            const vetId = ev.vetId || ev.r?.vetId;
            const eguaId = ev.eguaId || ev.r?.eguaId;
            const localId = ev.r?.localId;
            const vet = vetsExternos.find(v => v.id === vetId);
            const egua = eguasRepro.find(e => e.id === eguaId);
            const local = locaisRepro.find(l => l.id === localId);
            const rot = rotuloEventoAmpliado(ev);
            const cor = corEventoAmpliado(ev, vet);
            const canOpen = ev.fonte === 'repro' && !!onSelectEvento;
            return (
              <button
                key={i}
                onClick={() => {
                  if (!canOpen) return;
                  setDiaAberto(null);
                  onSelectEvento(ev);
                }}
                style={{
                  width: '100%', textAlign: 'left', cursor: canOpen ? 'pointer' : 'default',
                  background: 'var(--card)', border: '1px solid var(--line)',
                  borderLeft: `3px solid ${cor}`,
                  borderRadius: 10, padding: '10px 12px', marginBottom: 8,
                  color: 'var(--ink)',
                }}
              >
                <div style={{ fontSize: 10, color: cor, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
                  {rot}
                </div>
                <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)', marginTop: 2 }}>{egua?.nome || '—'}</div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>
                  {local?.nome || '—'}{vet ? ` · ${vet.nome.split(' ')[0]}` : ''}
                </div>
              </button>
            );
          })}
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Histórico reprodutivo da égua — linha do tempo agrupada por mês.
// Cada evento mostra tipo, cor do vet, campos resumo (garanhão, DG
// resultado, medicamentos etc). Click no card abre o detalhe.
// ─────────────────────────────────────────────────────────────
function HistoricoEgua({ egua, registrosRepro, vetsExternos, locaisRepro, propRepro, onBack, onOpenRegistro, onNovaColeta = null }) {
  const [tipoFiltro, setTipoFiltro] = useState('');
  const garanhao = ehGaranhao(egua);
  const meus = (registrosRepro || [])
    .filter(r => r.eguaId === egua.id)
    .filter(r => !tipoFiltro || r.tipo === tipoFiltro)
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''));

  const prop = propRepro.find(p => p.id === egua.proprietarioId || (egua.proprietarioIds || []).includes(p.id));

  // Agrupa por mês
  const grupos = new Map();
  const mesesLabels = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  for (const r of meus) {
    const [y, m] = (r.data || '----').split('-');
    const k = `${y}-${m}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(r);
  }
  const gruposOrd = [...grupos.entries()].sort((a, b) => b[0].localeCompare(a[0]));

  // Contagens por tipo pra mostrar filtros com badge
  const contagens = {};
  for (const r of meus) contagens[r.tipo] = (contagens[r.tipo] || 0) + 1;

  const resumoCard = (r) => {
    const d = r.dados || {};
    switch (r.tipo) {
      case 'inseminacao_artificial':
        return [
          d.garanhao && `Garanhão: ${d.garanhao}`,
          d.qtdPalhetas && `${d.qtdPalhetas} palheta(s)`,
          d.momento && d.momento,
          d.destino === 'transferencia' ? '→ Coleta' : (d.destino === 'prenhez' ? '→ Prenhez' : null),
        ].filter(Boolean).join(' · ');
      case 'transferencia_embriao':
        return [
          d.resultado === 'positivo' ? '✓ Positiva' : d.resultado === 'negativo' ? '✗ Negativa' : null,
          d.receptora && `Rec.: ${d.receptora}`,
          d.ringerLactatoL && `${d.ringerLactatoL} L Ringer`,
        ].filter(Boolean).join(' · ');
      case 'controle_folicular':
        return [
          d.ovarioDireito && `OD: ${d.ovarioDireito}`,
          d.ovarEsquerdo && `OE: ${d.ovarEsquerdo}`,
          d.edemaUterino && `edema: ${d.edemaUterino}`,
        ].filter(Boolean).join(' · ');
      case 'diagnostico_gestacao':
        return [
          d.resultado === 'positivo' ? '✓ Gestante' : d.resultado === 'negativo' ? '✗ Vazio' : null,
          d.tamanhoVesicula && `${d.tamanhoVesicula}`,
        ].filter(Boolean).join(' · ');
      case 'tratamento_uterino': {
        const partes = [];
        if (d.tu?.lavagem) partes.push('lavagem');
        if (d.tu?.infusao) partes.push('infusão');
        if (d.tu?.misoprostol) partes.push('misoprostol');
        return partes.join(' + ') || 'tratamento uterino';
      }
      case 'servico_avulso':
        return d.servicoId ? '(serviço)' : '';
      case 'coleta_semen':
        return resumoColetaSemen(d) || 'coleta de sêmen';
      default: return '';
    }
  };

  return (
    <div>
      <TopBar title={egua.nome} subtitle={`${garanhao ? 'Coletas de sêmen' : 'Histórico reprodutivo'}${prop ? ' · ' + prop.nome : ''}`} />
      <div style={{ padding: '4px 20px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
        <button onClick={onBack} style={{
          background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer',
          padding: '6px 0', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--sans)',
        }}>
          <Icon name="arrow-left" size={14} /> Voltar
        </button>
        {onNovaColeta && (
          <button onClick={onNovaColeta} style={{
            marginLeft: 'auto', padding: '7px 12px', borderRadius: 10,
            border: `1px solid ${TIPO_META.coleta_semen.cor}`, background: 'transparent',
            color: TIPO_META.coleta_semen.cor, fontSize: 12, fontWeight: 700, cursor: 'pointer',
            fontFamily: 'var(--sans)', display: 'flex', alignItems: 'center', gap: 5,
          }}>
            <Icon name="plus" size={12} color={TIPO_META.coleta_semen.cor} /> Registrar coleta
          </button>
        )}
      </div>

      {/* Sumário */}
      <div style={{ padding: '4px 20px 8px' }}>
        <div style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12,
          padding: '10px 14px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap',
        }}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 22 }}>{meus.length}</div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
            registro(s) no total
          </div>
        </div>
      </div>

      {/* Filtro por tipo */}
      <div style={{ padding: '0 20px 8px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button onClick={() => setTipoFiltro('')} style={filtroBtn(!tipoFiltro)}>Todos</button>
        {Object.entries(contagens).map(([t, n]) => {
          const meta = TIPO_META[t] || {};
          const ativo = tipoFiltro === t;
          return (
            <button key={t} onClick={() => setTipoFiltro(ativo ? '' : t)} style={{
              ...filtroBtn(ativo),
              borderColor: ativo ? meta.cor : 'var(--line)',
              color: ativo ? meta.cor : 'var(--ink-3)',
            }}>{meta.short || t} · {n}</button>
          );
        })}
      </div>

      <div style={{ padding: '4px 20px 20px' }}>
        {meus.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            Sem registros no caderno.
          </div>
        )}
        {gruposOrd.map(([mesKey, regs]) => {
          const [y, m] = mesKey.split('-');
          const mesLbl = mesKey === '----' ? 'sem data' : `${mesesLabels[Number(m) - 1]} · ${y}`;
          return (
            <div key={mesKey} style={{ marginBottom: 14 }}>
              <div style={{
                fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase',
                letterSpacing: '0.08em', fontWeight: 700, marginBottom: 6, padding: '0 4px',
              }}>{mesLbl}</div>
              {regs.map(r => {
                const meta = TIPO_META[r.tipo] || {};
                const vet = vetsExternos.find(v => v.id === r.vetId);
                const local = locaisRepro.find(l => l.id === r.localId);
                return (
                  <button key={r.id} onClick={() => onOpenRegistro && onOpenRegistro(r)} style={{
                    width: '100%', textAlign: 'left', cursor: onOpenRegistro ? 'pointer' : 'default',
                    background: 'var(--card)', border: '1px solid var(--line)',
                    borderLeft: `3px solid ${vet?.cor || meta.cor || CORES_TAB_ATIVA}`,
                    borderRadius: 10, padding: '10px 12px', marginBottom: 6, color: 'var(--ink)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
                      <span style={{
                        fontSize: 10, background: meta.bg || 'var(--soft)', color: meta.cor || 'var(--ink)',
                        padding: '2px 6px', borderRadius: 4, fontWeight: 700,
                      }}>{meta.short || r.tipo}</span>
                      <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>{fmtDataBr(r.data)}</span>
                      {vet && (
                        <span style={{ fontSize: 10, color: '#fff', background: vet.cor, padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                          {vet.nome.split(' ')[0]}
                        </span>
                      )}
                      {local && (
                        <span style={{ fontSize: 10, color: 'var(--ink-3)' }}>· {local.nome}</span>
                      )}
                    </div>
                    <div style={{ fontFamily: 'var(--sans)', fontSize: 12, color: 'var(--ink-2)' }}>
                      {resumoCard(r)}
                    </div>
                    {/* DG marcados no detalhe — mostra legado e por embrião */}
                    {(() => {
                      const arr = Array.isArray(r.dados?.dgsEmbrioes) ? r.dados.dgsEmbrioes : null;
                      const badges = [];
                      if (arr && arr.length > 0) {
                        arr.forEach((e, i) => {
                          ['dg15', 'dg45', 'dg60'].forEach(k => {
                            if (e?.[k]) badges.push({ chave: `e${i}${k}`, label: `E${i + 1} ${k.toUpperCase()}`, valor: e[k] });
                          });
                        });
                      } else if (r.dados) {
                        ['dg15', 'dg45', 'dg60'].forEach(k => {
                          if (r.dados[k]) badges.push({ chave: k, label: k.toUpperCase(), valor: r.dados[k] });
                        });
                      }
                      if (badges.length === 0) return null;
                      return (
                        <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                          {badges.map(b => (
                            <span key={b.chave} style={{
                              fontSize: 9, padding: '1px 5px', borderRadius: 3, fontWeight: 700,
                              background: b.valor === 'positivo' ? '#dcfce7' : '#fee2e2',
                              color: b.valor === 'positivo' ? '#15803d' : '#991b1b',
                            }}>{b.label} {b.valor === 'positivo' ? '+' : '-'}</span>
                          ))}
                        </div>
                      );
                    })()}
                    {/* Anexos (Diagnóstico) */}
                    {r.dados?.anexos?.length > 0 && (
                      <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                        {r.dados.anexos.map(a => (
                          <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer"
                            onClick={e => e.stopPropagation()}
                            style={{
                              fontSize: 10, padding: '2px 8px', borderRadius: 4, fontWeight: 600,
                              background: '#e0f2fe', color: '#0284c7', textDecoration: 'none',
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                            }}>
                            📎 {a.nome.length > 20 ? a.nome.slice(0, 18) + '…' : a.nome}
                          </a>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ReproCobrancas({
  currentUser, locaisRepro, vetKmLocais, upsertVetKmLocal,
  proprietarios, propRepro, cavalos, registrosRepro, servicos, insumos,
  vetsExternos, empresaInfo,
  centraisRepro = [], genealogicosRepro = [],
  orcamentosRepro = [], addOrcamentoRepro, updateOrcamentoRepro, deleteOrcamentoRepro,
  addRegistroReproducao, updateRegistroReproducao, deleteRegistroReproducao,
  faturasRepro = [], addFaturaRepro, updateFaturaRepro, removeFaturaRepro,
  ajustesFaturasRepro = [], addAjusteFaturaRepro, removeAjusteFaturaRepro,
  contratosAssessoria = [], visitasClinicas = [],
}) {
  const [sub, setSub] = useState('faturas');
  const abas = [
    ['faturas', 'Faturas'],
    ['orcamentos', 'Orçamentos'],
    ['km', 'Km por local'],
    ['divisao', 'Divisão'],
  ];
  return (
    <div>
      <TopBar title="Cobranças" subtitle="Faturas · Orçamentos · Km · Divisão" />
      <div style={{ display: 'flex', borderBottom: '1px solid var(--line)', background: 'var(--bg)' }}>
        {abas.map(([id, lbl]) => (
          <button key={id} onClick={() => setSub(id)} style={{
            flex: 1, padding: '11px 4px', border: 'none', background: 'none',
            borderBottom: `2px solid ${sub === id ? CORES_TAB_ATIVA : 'transparent'}`,
            color: sub === id ? CORES_TAB_ATIVA : 'var(--ink-3)',
            fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)',
          }}>{lbl}</button>
        ))}
      </div>
      {sub === 'km' && (
        <ReproCobKm
          currentUser={currentUser}
          locaisRepro={locaisRepro}
          vetKmLocais={vetKmLocais}
          upsertVetKmLocal={upsertVetKmLocal}
        />
      )}
      {sub === 'faturas' && (
        <ReproFaturas
          propRepro={propRepro}
          registros={registrosRepro}
          cavalos={cavalos}
          proprietarios={proprietarios}
          servicos={servicos}
          insumos={insumos}
          vetKmLocais={vetKmLocais}
          locais={locaisRepro}
          centraisRepro={centraisRepro}
          genealogicos={genealogicosRepro}
          vetsExternos={vetsExternos}
          empresaInfo={empresaInfo}
          currentUser={currentUser}
          addRegistroReproducao={addRegistroReproducao}
          updateRegistroReproducao={updateRegistroReproducao}
          deleteRegistroReproducao={deleteRegistroReproducao}
          faturasRepro={faturasRepro}
          addFaturaRepro={addFaturaRepro}
          updateFaturaRepro={updateFaturaRepro}
          removeFaturaRepro={removeFaturaRepro}
          ajustesFaturasRepro={ajustesFaturasRepro}
          addAjusteFaturaRepro={addAjusteFaturaRepro}
          removeAjusteFaturaRepro={removeAjusteFaturaRepro}
          contratosAssessoria={contratosAssessoria}
          visitasClinicas={visitasClinicas}
        />
      )}
      {sub === 'divisao' && (
        <ReproDivisao
          propRepro={propRepro}
          genealogicos={genealogicosRepro}
          registros={registrosRepro}
          cavalos={cavalos}
          proprietarios={proprietarios}
          servicos={servicos}
          insumos={insumos}
          vetKmLocais={vetKmLocais}
          locais={locaisRepro}
          vetsExternos={vetsExternos}
          faturasRepro={faturasRepro}
          ajustesFaturasRepro={ajustesFaturasRepro}
          contratosAssessoria={contratosAssessoria}
          visitasClinicas={visitasClinicas}
        />
      )}
      {sub === 'orcamentos' && (
        <ReproOrcamentos
          orcamentosRepro={orcamentosRepro}
          propRepro={propRepro}
          locaisRepro={locaisRepro}
          vetKmLocais={vetKmLocais}
          vetsExternos={vetsExternos}
          servicos={servicos}
          insumos={insumos}
          empresaInfo={empresaInfo}
          currentUser={currentUser}
          addOrcamentoRepro={addOrcamentoRepro}
          updateOrcamentoRepro={updateOrcamentoRepro}
          deleteOrcamentoRepro={deleteOrcamentoRepro}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Navegador de mês (compartilhado por Faturas e Divisão)
// ─────────────────────────────────────────────────────────────
function NavMes({ mesRef, setMesRef }) {
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const mudar = (delta) => {
    let m = mesRef.mes + delta;
    let a = mesRef.ano;
    if (m < 1) { m = 12; a -= 1; }
    if (m > 12) { m = 1; a += 1; }
    setMesRef({ mes: m, ano: a });
  };
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px 6px',
    }}>
      <button onClick={() => mudar(-1)} style={navBtn}>‹</button>
      <div style={{ flex: 1, textAlign: 'center', fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>
        {meses[mesRef.mes - 1]} · {mesRef.ano}
      </div>
      <button onClick={() => mudar(1)} style={navBtn}>›</button>
    </div>
  );
}
const navBtn = {
  width: 34, height: 34, borderRadius: 10, border: '1px solid var(--line)',
  background: 'var(--card)', color: 'var(--ink-2)', cursor: 'pointer',
  fontSize: 16, fontWeight: 700, display: 'grid', placeItems: 'center',
};

// ─────────────────────────────────────────────────────────────
// Lista de faturas do mês por proprietário (workspace repro)
// ─────────────────────────────────────────────────────────────
function ReproFaturas({
  propRepro, registros, cavalos, proprietarios, servicos, insumos,
  vetKmLocais, locais, vetsExternos, empresaInfo, currentUser,
  centraisRepro = [], genealogicos = [],
  addRegistroReproducao, updateRegistroReproducao, deleteRegistroReproducao,
  faturasRepro = [], addFaturaRepro, updateFaturaRepro, removeFaturaRepro,
  ajustesFaturasRepro = [], addAjusteFaturaRepro, removeAjusteFaturaRepro,
  contratosAssessoria = [], visitasClinicas = [],
}) {
  const hoje = new Date();
  const [mesRef, setMesRef] = useState({ mes: hoje.getMonth() + 1, ano: hoje.getFullYear() });
  const [propAberto, setPropAberto] = useState(null);

  const deps = {
    registros, cavalos, proprietarios, servicos, insumos, vetKmLocais, locais, contratosAssessoria, visitasClinicas, genealogicos,
    ajustesFaturas: ajustesFaturasRepro,
  };
  // Lookup de fatura persistida (fechada ou paga) por proprietário.
  // Fatura persistida vence o cálculo on-the-fly: o snapshot representa
  // o que foi efetivamente fechado — não deve recalcular depois.
  const faturaPersistida = (propId) => faturasRepro.find(
    f => f.proprietarioId === propId && f.ano === mesRef.ano && f.mes === mesRef.mes,
  );
  const lista = [...propRepro]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .map(p => {
      const persist = faturaPersistida(p.id);
      // Se já tem fatura persistida, usa o snapshot — não recalcula (só
      // completa as linhas que snapshots antigos não guardavam).
      const calcular = () => calcFaturaRepro(p.id, mesRef, deps, { agruparDescartaveis: true });
      const fat = persist?.snapshot?.total !== undefined
        ? comSecoesQueFaltam(persist.snapshot, calcular)
        : calcular();
      return { prop: p, fat, persist };
    })
    .filter(x => x.fat.total > 0 || x.persist || (x.fat.resultadosSemValor || []).length > 0);

  if (propAberto) {
    const item = lista.find(x => x.prop.id === propAberto);
    if (item) {
      // Éguas do proprietário aberto (repro) — usado no picker "+ Adicionar"
      const eguasDoProp = cavalos.filter(c =>
        (c.workspaceId || 'haras') === 'repro'
        && ((c.proprietarioIds || []).includes(item.prop.id) || c.proprietarioId === item.prop.id),
      );
      return (
        <ReproFaturaDetalhe
          fatura={item.fat}
          persist={item.persist}
          empresaInfo={empresaInfo}
          vetsExternos={vetsExternos}
          onBack={() => setPropAberto(null)}
          registros={registros}
          eguasDoProp={eguasDoProp}
          eguasRepro={cavalos.filter(c => (c.workspaceId || 'haras') === 'repro')}
          propRepro={propRepro}
          locaisRepro={locais}
          centraisRepro={centraisRepro}
          servicos={servicos}
          insumos={insumos}
          currentUser={currentUser}
          addRegistroReproducao={addRegistroReproducao}
          updateRegistroReproducao={updateRegistroReproducao}
          deleteRegistroReproducao={deleteRegistroReproducao}
          mesRef={mesRef}
          addFaturaRepro={addFaturaRepro}
          updateFaturaRepro={updateFaturaRepro}
          removeFaturaRepro={removeFaturaRepro}
          vetKmLocais={vetKmLocais}
          addAjusteFaturaRepro={addAjusteFaturaRepro}
          removeAjusteFaturaRepro={removeAjusteFaturaRepro}
        />
      );
    }
  }

  const totalMes = lista.reduce((s, x) => s + x.fat.total, 0);

  return (
    <div>
      <NavMes mesRef={mesRef} setMesRef={setMesRef} />
      <div style={{
        margin: '4px 20px 12px', padding: '10px 14px', background: 'var(--card)',
        border: '1px solid var(--line)', borderRadius: 12,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>Total do mês</div>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink)' }}>{formatBRL(totalMes)}</div>
      </div>
      <div style={{ padding: '4px 20px 20px' }}>
        {lista.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            Sem faturas pra fechar neste mês.
          </div>
        )}
        {lista.map(({ prop, fat, persist }) => {
          const status = persist?.status || 'aberta';
          const chipStyle = {
            fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10,
            textTransform: 'uppercase', letterSpacing: '0.04em',
          };
          const chip = status === 'paga'
            ? { ...chipStyle, background: '#dcfce7', color: '#166534' }
            : status === 'fechada'
              ? { ...chipStyle, background: '#fef3c7', color: '#92400e' }
              : { ...chipStyle, background: 'var(--soft)', color: 'var(--ink-3)' };
          const chipLabel = status === 'paga' ? 'Paga' : status === 'fechada' ? 'A receber' : 'Aberta';
          const divisaoResumo = persist?.divisao ? comDivisaoCompleta(persist.divisao, fat) : null;
          return (
            <button key={prop.id} onClick={() => setPropAberto(prop.id)} style={{
              width: '100%', textAlign: 'left', cursor: 'pointer',
              background: 'var(--card)', border: '1px solid var(--line)',
              borderRadius: 12, padding: '12px 14px', marginBottom: 8, color: 'var(--ink)',
            }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ fontFamily: 'var(--serif)', fontSize: 15, flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>{prop.nome}</span>
                  <span style={chip}>{chipLabel}</span>
                </div>
                <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)' }}>{formatBRL(fat.total)}</div>
              </div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 4 }}>
                {[
                  (fat.visitasLinhas || []).length ? `${fat.visitasLinhas.length} visita(s)` : null,
                  (fat.insumosLinhas || []).length ? `${fat.insumosLinhas.length} insumo(s)` : null,
                  (fat.procedimentosLinhas || []).length ? `${fat.procedimentosLinhas.length} proc.` : null,
                  (fat.avulsosLinhas || []).length ? `${fat.avulsosLinhas.length} avulso(s)` : null,
                  (fat.resultadosLinhas || []).length ? `${fat.resultadosLinhas.length} DG45+` : null,
                  (fat.alugueisLinhas || []).length ? `${fat.alugueisLinhas.length} aluguel(éis) de receptora` : null,
                  (fat.assessoriasLinhas || []).length ? `${fat.assessoriasLinhas.length} assess.` : null,
                  (fat.inspecoesLinhas || []).length ? `${fat.inspecoesLinhas.length} reg. genealógico` : null,
                ].filter(Boolean).join(' · ')}
              </div>
              {(fat.resultadosSemValor || []).length > 0 && (
                <div style={{ fontSize: 11, color: '#c2410c', marginTop: 2 }}>
                  {fat.resultadosSemValor.length} DG45+ sem valor de resultado no cadastro do proprietário
                </div>
              )}
              {(() => {
                const semKm = (fat.visitasLinhas || []).filter(v => v.semKm).length;
                return semKm > 0 ? (
                  <div style={{ fontSize: 11, color: '#c2410c', marginTop: 2 }}>
                    {semKm} visita{semKm > 1 ? 's' : ''} sem valor de km
                  </div>
                ) : null;
              })()}
              {divisaoResumo && (
                <div style={{ fontSize: 10.5, color: 'var(--ink-3)', marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <span>Epona {formatBRL(divisaoResumo.epona || 0)}</span>
                  {Object.entries(divisaoResumo.porVet || {}).map(([vetId, v]) => {
                    const vet = vetsExternos.find(x => x.id === vetId);
                    return <span key={vetId}>{vet?.nome?.split(' ')[0] || 'Sem vet'} {formatBRL(v)}</span>;
                  })}
                </div>
              )}
            </button>
          );
        })}

        {/* Faturas externas (prospects sem cadastro no app) — hoje só
            vindas de inspeções ABCCH feitas pra terceiros. Entram na
            mesma lista mas destacadas com badge 'Prospect'. */}
        {(() => {
          const externas = calcFaturasExternas(mesRef, deps);
          if (externas.length === 0) return null;
          return (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6, fontWeight: 700 }}>
                Faturas externas (sem cadastro no app)
              </div>
              {externas.map(ext => (
                <div key={ext.destinatarioNome} style={{
                  background: 'var(--card)', border: '1px solid var(--line)',
                  borderLeft: '3px solid #c2410c',
                  borderRadius: 12, padding: '12px 14px', marginBottom: 8,
                }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ fontFamily: 'var(--serif)', fontSize: 15, flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span>{ext.destinatarioNome}</span>
                      <span style={{
                        fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 4,
                        background: '#fed7aa', color: '#9a3412',
                        textTransform: 'uppercase', letterSpacing: '0.04em',
                      }}>Prospect</span>
                    </div>
                    <div style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{formatBRL(ext.total)}</div>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 4 }}>
                    {ext.linhas.length} inspeç{ext.linhas.length === 1 ? 'ão' : 'ões'} ABCCH
                  </div>
                  {ext.linhas.map((l, i) => (
                    <div key={i} style={{
                      marginTop: 6, fontSize: 11, color: 'var(--ink-2)',
                      padding: '6px 8px', background: 'var(--bg)', borderRadius: 6,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{l.potroLabel}</span>
                        <span style={{ fontWeight: 700, color: 'var(--ink)' }}>{formatBRL(l.valor)}</span>
                      </div>
                      <div style={{ color: 'var(--ink-3)', fontSize: 10, marginTop: 2 }}>
                        {new Date(l.data + 'T12:00:00').toLocaleDateString('pt-BR')}
                        {l.localNome ? ` · ${l.localNome}` : ''}
                        {' · '}Serviço {formatBRL(l.valorServico)}
                        {l.valorKm > 0 ? ` + Visita ${formatBRL(l.valorKm)}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          );
        })()}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Detalhe da fatura + PDF
// ─────────────────────────────────────────────────────────────
const StatusChip = ({ status, pagoEm, fechadaEm }) => {
  const base = {
    fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 10,
    textTransform: 'uppercase', letterSpacing: '0.04em',
  };
  const fmt = (iso) => iso ? new Date(iso).toLocaleDateString('pt-BR') : '';
  if (status === 'paga') return <span style={{ ...base, background: '#dcfce7', color: '#166534' }} title={`Paga em ${fmt(pagoEm)}`}>Paga · {fmt(pagoEm)}</span>;
  if (status === 'fechada') return <span style={{ ...base, background: '#fef3c7', color: '#92400e' }} title={`Fechada em ${fmt(fechadaEm)}`}>A receber</span>;
  return <span style={{ ...base, background: 'var(--soft)', color: 'var(--ink-3)' }}>Aberta</span>;
};

function ReproFaturaDetalhe({
  fatura: faturaCalc, persist = null, empresaInfo, vetsExternos, onBack,
  registros = [], eguasDoProp = [], eguasRepro = [], propRepro = [], locaisRepro = [], centraisRepro = [], servicos = [], insumos = [], currentUser,
  addRegistroReproducao, updateRegistroReproducao, deleteRegistroReproducao,
  mesRef,
  addFaturaRepro, updateFaturaRepro, removeFaturaRepro,
  vetKmLocais = [], addAjusteFaturaRepro, removeAjusteFaturaRepro,
}) {
  // Tela, PDF e snapshot do fechamento levam o nome da égua em cada linha
  const fatura = comEguasNaFatura(faturaCalc, { registros, cavalos: eguasRepro });
  const status = persist?.status || 'aberta';
  const isFechada = status === 'fechada' || status === 'paga';
  const isPaga = status === 'paga';
  // Divisão desta fatura: usa a congelada se já fechada; senão calcula on-the-fly
  const divisaoAtual = persist?.divisao
    ? comDivisaoCompleta(persist.divisao, fatura)
    : dividirFatura(fatura, vetsExternos);
  const fecharFatura = async () => {
    if (!addFaturaRepro || !fatura?.proprietario?.id) return;
    const id = `frr_${fatura.proprietario.id}_${fatura.ref.ano}_${String(fatura.ref.mes).padStart(2, '0')}`;
    const snapshot = {
      proprietario: fatura.proprietario, ref: fatura.ref,
      visitasLinhas: fatura.visitasLinhas || [], visitasTotal: fatura.visitasTotal || 0,
      insumosLinhas: fatura.insumosLinhas || [], insumosTotal: fatura.insumosTotal || 0,
      procedimentosLinhas: fatura.procedimentosLinhas || [], procedimentosTotal: fatura.procedimentosTotal || 0,
      avulsosLinhas: fatura.avulsosLinhas || [], avulsosTotal: fatura.avulsosTotal || 0,
      resultadosLinhas: fatura.resultadosLinhas || [], resultadosTotal: fatura.resultadosTotal || 0,
      alugueisLinhas: fatura.alugueisLinhas || [], alugueisTotal: fatura.alugueisTotal || 0,
      assessoriasLinhas: fatura.assessoriasLinhas || [], assessoriasTotal: fatura.assessoriasTotal || 0,
      inspecoesLinhas: fatura.inspecoesLinhas || [], inspecoesTotal: fatura.inspecoesTotal || 0,
      total: fatura.total || 0,
    };
    const divisao = dividirFatura(fatura, vetsExternos);
    await addFaturaRepro({
      id,
      proprietarioId: fatura.proprietario.id,
      ano: fatura.ref.ano, mes: fatura.ref.mes,
      total: fatura.total || 0,
      snapshot, divisao,
      status: 'fechada',
      fechadaEm: new Date().toISOString(),
      fechadaPor: currentUser?.nome || '',
    });
  };
  const marcarPaga = async () => {
    if (!updateFaturaRepro || !persist?.id) return;
    await updateFaturaRepro(persist.id, { status: 'paga', pagoEm: new Date().toISOString() });
  };
  const desmarcarPaga = async () => {
    if (!updateFaturaRepro || !persist?.id) return;
    if (!window.confirm('Desmarcar pagamento desta fatura?')) return;
    await updateFaturaRepro(persist.id, { status: 'fechada', pagoEm: null });
  };
  const reabrirFatura = () => {
    if (!removeFaturaRepro || !persist?.id) return;
    if (!window.confirm('Reabrir esta fatura? O snapshot e a divisão congelada serão apagados; a fatura voltará a ser calculada em tempo real.')) return;
    removeFaturaRepro(persist.id);
  };
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const mesNome = meses[fatura.ref.mes - 1];
  const [editRegId, setEditRegId] = useState(null);
  const [novoRegBase, setNovoRegBase] = useState(null);

  const baixarPdf = () => {
    const doc = gerarPdfFaturaRepro({ fatura, mesNome, empresa: empresaInfo || {}, vetsExternos });
    doc.save(nomePdfFaturaRepro(fatura.proprietario, fatura.ref, mesNome));
  };
  const vetNome = (id) => (vetsExternos.find(v => v.id === id)?.nome) || '—';

  const excluirRegistro = (regId, msg) => {
    if (!regId || !deleteRegistroReproducao) return;
    if (window.confirm(msg || 'Excluir este registro do caderno?')) {
      deleteRegistroReproducao(regId);
    }
  };
  const removerInsumoDaLinha = (regId, insumoId) => {
    const r = registros.find(x => x.id === regId);
    if (!r || !updateRegistroReproducao) return;
    if (!window.confirm('Remover este insumo do registro?')) return;
    const nova = (r.insumosUsados || []).filter(u => u.insumoId !== insumoId);
    const patch = { insumosUsados: nova };
    // Mantém a lista de manuais coerente (senão o item volta ao editar).
    if (Array.isArray(r.dados?.insumosManuais)) {
      patch.dados = { ...r.dados, insumosManuais: r.dados.insumosManuais.filter(u => u.insumoId !== insumoId) };
    }
    updateRegistroReproducao(regId, patch);
  };
  const editarRegistro = (regId) => setEditRegId(regId);
  const criarRegistroNovo = () => {
    // Pré-preenche com a 1ª égua do proprietário e último dia do mês
    const egua = eguasDoProp[0];
    const ultimoDiaMes = new Date(fatura.ref.ano, fatura.ref.mes, 0).getDate();
    const dataIso = `${fatura.ref.ano}-${String(fatura.ref.mes).padStart(2, '0')}-${String(ultimoDiaMes).padStart(2, '0')}`;
    setNovoRegBase({
      eguaId: egua?.id || '',
      localId: egua?.localId || '',
      data: dataIso,
      tipo: 'servico_avulso',
      dados: {},
    });
  };
  const registroEmEdicao = editRegId ? registros.find(r => r.id === editRegId) : null;

  // ── Visitas: excluir ou acrescentar direto na fatura (só aberta) ──
  const podeAjustarVisitas = !isFechada && !!addAjusteFaturaRepro && !!removeAjusteFaturaRepro;
  const [novaVisita, setNovaVisita] = useState(null);
  const kmDe = (vetId, localId) => vetKmLocais.find(k => k.vetId === vetId && k.localId === localId);
  const mesIso = `${fatura.ref.ano}-${String(fatura.ref.mes).padStart(2, '0')}`;
  const ultimoDiaIso = `${mesIso}-${String(new Date(fatura.ref.ano, fatura.ref.mes, 0).getDate()).padStart(2, '0')}`;
  const ajusteBase = (tipo, dados) => ({
    proprietarioId: fatura.proprietario.id, ano: fatura.ref.ano, mes: fatura.ref.mes,
    tipo, dados, criadoPor: currentUser?.nome || '',
  });
  // Éguas já marcadas: a única do proprietário, ou as que têm registro no dia
  const eguasDoDia = (data) => {
    if (eguasDoProp.length === 1) return [eguasDoProp[0].id];
    const ids = new Set(eguasDoProp.map(e => e.id));
    return [...new Set(registros.filter(r => r.data === data && ids.has(r.eguaId)).map(r => r.eguaId))];
  };
  const abrirNovaVisita = () => {
    const vetId = vetsExternos.some(v => v.id === currentUser?.id) ? currentUser.id : '';
    const localId = eguasDoProp[0]?.localId || '';
    const hojeIso = new Date().toLocaleDateString('sv-SE');
    const km = kmDe(vetId, localId);
    const data = hojeIso.startsWith(mesIso) ? hojeIso : ultimoDiaIso;
    setNovaVisita({
      data, vetId, localId, valor: km ? String(km.valor) : '', eguasIds: eguasDoDia(data),
    });
  };
  const mudarNovaVisita = (campo, valor) => setNovaVisita(nv => {
    const prox = { ...nv, [campo]: valor };
    if (campo === 'vetId' || campo === 'localId') {
      const km = kmDe(prox.vetId, prox.localId);
      if (km) prox.valor = String(km.valor);
    }
    if (campo === 'data') prox.eguasIds = eguasDoDia(valor);
    return prox;
  });
  const alternarEguaNovaVisita = (id) => setNovaVisita(nv => ({
    ...nv, eguasIds: nv.eguasIds.includes(id) ? nv.eguasIds.filter(x => x !== id) : [...nv.eguasIds, id],
  }));
  const salvarNovaVisita = async () => {
    const nv = novaVisita;
    if (!nv?.data || !nv.vetId || !nv.localId) return;
    const valor = parseFloat(String(nv.valor).replace(',', '.')) || 0;
    const ok = await addAjusteFaturaRepro(ajusteBase('visita_adicionada', {
      data: nv.data, vetId: nv.vetId, localId: nv.localId, valor, eguasIds: nv.eguasIds,
    }));
    if (ok !== false) setNovaVisita(null);
  };
  const excluirVisita = (v) => {
    if (v.manual) {
      if (window.confirm(`Excluir a visita lançada na fatura (${v.localNome}, ${fmtDataBr(v.data)})?`)) removeAjusteFaturaRepro(v.ajusteId);
      return;
    }
    if (!window.confirm(`Tirar da fatura a visita de ${fmtDataBr(v.data)} em ${v.localNome}? Os registros do caderno continuam.`)) return;
    addAjusteFaturaRepro(ajusteBase('visita_excluida', {
      chave: v.chave, data: v.data, vetId: v.vetId, localId: v.localId,
    }));
  };
  const visitasExcluidas = fatura.visitasExcluidas || [];
  const qtdSemKm = fatura.visitasLinhas.filter(v => v.semKm).length;
  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  };

  return (
    <div>
      <TopBar title={fatura.proprietario?.nome || '—'} subtitle={`${mesNome} / ${fatura.ref.ano}`} action={
        <button onClick={baixarPdf} style={{
          width: 36, height: 36, borderRadius: 12, background: CORES_TAB_ATIVA,
          border: 'none', display: 'grid', placeItems: 'center', cursor: 'pointer',
        }}>
          <Icon name="download" size={16} color="#fff" />
        </button>
      } />
      <div style={{ padding: '4px 20px 0' }}>
        <button onClick={onBack} style={{
          background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer',
          padding: '6px 0', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--sans)',
        }}>
          <Icon name="arrow-left" size={14} /> Voltar
        </button>
      </div>
      <div style={{ padding: '8px 20px 20px' }}>
        <div style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 14, marginBottom: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>Total</div>
            <StatusChip status={status} pagoEm={persist?.pagoEm} fechadaEm={persist?.fechadaEm} />
          </div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 28, color: 'var(--ink)' }}>{formatBRL(fatura.total)}</div>
        </div>

        {/* Divisão desta fatura (sempre visível — mesma regra pra aberta e fechada) */}
        <div style={{
          background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 12, marginBottom: 12,
        }}>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8, fontWeight: 700 }}>
            Divisão {isFechada ? '(congelada no fechamento)' : '(cálculo atual)'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0' }}>
            <span style={{ color: 'var(--ink)' }}>Epona Stud</span>
            <span style={{ fontFamily: 'var(--serif)' }}>{formatBRL(divisaoAtual.epona)}</span>
          </div>
          {Object.entries(divisaoAtual.porVet || {}).map(([vetId, v]) => {
            const vet = vetsExternos.find(x => x.id === vetId) || { nome: 'Sem vet identificado' };
            return (
              <div key={vetId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0' }}>
                <span style={{ color: 'var(--ink)' }}>{vet.nome}</span>
                <span style={{ fontFamily: 'var(--serif)' }}>{formatBRL(v)}</span>
              </div>
            );
          })}
        </div>

        {/* Ações de ciclo de vida da fatura */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {!isFechada && addFaturaRepro && (
            <button onClick={fecharFatura} style={{
              flex: 1, padding: '11px', borderRadius: 10, border: 'none',
              background: '#92400e', color: '#fff', fontSize: 13, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>
              Fechar fatura
            </button>
          )}
          {isFechada && !isPaga && updateFaturaRepro && (
            <button onClick={marcarPaga} style={{
              flex: 1, padding: '11px', borderRadius: 10, border: 'none',
              background: '#166534', color: '#fff', fontSize: 13, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>
              Marcar como paga
            </button>
          )}
          {isPaga && updateFaturaRepro && (
            <button onClick={desmarcarPaga} style={{
              flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)',
              background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600,
              cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>
              Desmarcar pagamento
            </button>
          )}
          {isFechada && removeFaturaRepro && (
            <button onClick={reabrirFatura} style={{
              padding: '11px 14px', borderRadius: 10, border: '1px solid var(--line)',
              background: 'var(--card)', color: 'var(--ink-3)', fontSize: 12, fontWeight: 600,
              cursor: 'pointer', fontFamily: 'var(--sans)',
            }}>
              Reabrir
            </button>
          )}
        </div>

        {addRegistroReproducao && !isFechada && (
          <button onClick={criarRegistroNovo} style={{
            width: '100%', padding: '11px', borderRadius: 10, border: '1px dashed var(--line)',
            background: 'var(--soft)', color: 'var(--ink-2)', fontSize: 12, fontWeight: 600,
            cursor: 'pointer', fontFamily: 'var(--sans)', marginBottom: 10,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}>
            <Icon name="plus" size={12} /> Adicionar registro nesta fatura
          </button>
        )}

        {(fatura.visitasLinhas.length > 0 || podeAjustarVisitas) && (
          <SecaoFat titulo={`Visitas · ${formatBRL(fatura.visitasTotal)}`} linhas={fatura.visitasLinhas.map(v => ({
            principal: textoComEgua(v.localNome, v),
            sub: `${fmtDataBr(v.data)} · ${vetNome(v.vetId).split(' ')[0]}${v.nProps > 1 ? ` · rateado ${v.nProps}p` : ''}${v.manual ? ' · lançada na fatura' : ''}`,
            alerta: v.semKm ? `${vetNome(v.vetId).split(' ')[0]} não tem valor de km para este local` : null,
            valor: v.valor,
            readOnly: !podeAjustarVisitas,
            onExcluir: podeAjustarVisitas ? () => excluirVisita(v) : null,
          }))}>
            {qtdSemKm > 0 && (
              <div style={{ fontSize: 11, color: '#c2410c', marginTop: 8, lineHeight: 1.4 }}>
                Visita sem valor de km sai por R$ 0 e não aparece no PDF. Para cobrar, o veterinário cadastra o valor em
                Cobranças → Km por local (a fatura aberta atualiza sozinha) — ou exclua e lance a visita com o valor aqui.
              </div>
            )}
            {visitasExcluidas.length > 0 && (
              <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 4 }}>Tiradas desta fatura</div>
                {visitasExcluidas.map(v => (
                  <div key={v.ajusteId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 12, color: 'var(--ink-3)' }}>
                    <span style={{ flex: 1, minWidth: 0, textDecoration: 'line-through' }}>
                      {textoComEgua(v.localNome, v)} · {fmtDataBr(v.data)} · {vetNome(v.vetId).split(' ')[0]}
                    </span>
                    {podeAjustarVisitas && (
                      <button onClick={() => removeAjusteFaturaRepro(v.ajusteId)} style={{
                        padding: '3px 8px', borderRadius: 6, border: '1px solid var(--line)',
                        background: 'var(--card)', color: 'var(--ink-2)', fontSize: 11, cursor: 'pointer', fontFamily: 'var(--sans)',
                      }}>Voltar</button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {podeAjustarVisitas && !novaVisita && (
              <button onClick={abrirNovaVisita} style={{
                width: '100%', marginTop: 8, padding: '8px', borderRadius: 8, border: '1px dashed var(--line)',
                background: 'transparent', color: 'var(--ink-2)', fontSize: 12, fontWeight: 600,
                cursor: 'pointer', fontFamily: 'var(--sans)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              }}>
                <Icon name="plus" size={12} /> Adicionar visita
              </button>
            )}
            {podeAjustarVisitas && novaVisita && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line)', display: 'grid', gap: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <FormField label="Data">
                    <input type="date" value={novaVisita.data} min={`${mesIso}-01`} max={ultimoDiaIso}
                      onChange={e => mudarNovaVisita('data', e.target.value)} style={inputStyle} />
                  </FormField>
                  <FormField label="Valor (R$)">
                    <input type="number" min="0" step="0.01" value={novaVisita.valor}
                      onChange={e => mudarNovaVisita('valor', e.target.value)} style={inputStyle} placeholder="0,00" />
                  </FormField>
                </div>
                <FormField label="Veterinário">
                  <select value={novaVisita.vetId} onChange={e => mudarNovaVisita('vetId', e.target.value)} style={inputStyle}>
                    <option value="">— Selecionar —</option>
                    {vetsExternos.map(v => <option key={v.id} value={v.id}>{v.nome}</option>)}
                  </select>
                </FormField>
                <FormField label="Local">
                  <select value={novaVisita.localId} onChange={e => mudarNovaVisita('localId', e.target.value)} style={inputStyle}>
                    <option value="">— Selecionar —</option>
                    {[...locaisRepro].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
                      .map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
                  </select>
                </FormField>
                {eguasDoProp.length > 0 && (
                  <FormField label="Éguas atendidas">
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {[...eguasDoProp].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt')).map(e => {
                        const marcada = novaVisita.eguasIds.includes(e.id);
                        return (
                          <button key={e.id} type="button" onClick={() => alternarEguaNovaVisita(e.id)} style={{
                            padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 500,
                            border: '1px solid ' + (marcada ? CORES_TAB_ATIVA : 'var(--line)'),
                            background: marcada ? CORES_TAB_ATIVA : 'var(--card)',
                            color: marcada ? '#fff' : 'var(--ink-2)',
                            fontFamily: 'var(--sans)', cursor: 'pointer',
                          }}>{e.nome}</button>
                        );
                      })}
                    </div>
                  </FormField>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => setNovaVisita(null)} style={{
                    flex: 1, padding: '9px', borderRadius: 8, border: '1px solid var(--line)',
                    background: 'var(--card)', color: 'var(--ink-2)', fontSize: 12, fontWeight: 600,
                    cursor: 'pointer', fontFamily: 'var(--sans)',
                  }}>Cancelar</button>
                  <button onClick={salvarNovaVisita} disabled={!novaVisita.data || !novaVisita.vetId || !novaVisita.localId} style={{
                    flex: 1, padding: '9px', borderRadius: 8, border: 'none',
                    background: (novaVisita.data && novaVisita.vetId && novaVisita.localId) ? CORES_TAB_ATIVA : 'var(--line)',
                    color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
                  }}>Salvar visita</button>
                </div>
              </div>
            )}
          </SecaoFat>
        )}
        {fatura.insumosLinhas.length > 0 && (
          <SecaoFat titulo={`Insumos · ${formatBRL(fatura.insumosTotal)}`} linhas={fatura.insumosLinhas.map(l => ({
            principal: textoComEgua(l.nome, l), sub: `${fmtDataBr(l.data)} · ${l.qtd} ${l.unidade}`, valor: l.valor,
            onEditar: updateRegistroReproducao ? () => editarRegistro(l.registroId) : null,
            onExcluir: updateRegistroReproducao ? () => removerInsumoDaLinha(l.registroId, l.insumoId) : null,
          }))} />
        )}
        {fatura.procedimentosLinhas.length > 0 && (
          <SecaoFat titulo={`Procedimentos · ${formatBRL(fatura.procedimentosTotal)}`} linhas={fatura.procedimentosLinhas.map(l => ({
            principal: textoComEgua(l.descricao, l),
            sub: `${fmtDataBr(l.data)}${l.receptoraNome ? ` · rec. ${l.receptoraNome}` : ''} · ${vetNome(l.vetId).split(' ')[0]}`,
            valor: l.valor,
            onEditar: updateRegistroReproducao ? () => editarRegistro(l.registroId) : null,
            onExcluir: deleteRegistroReproducao ? () => excluirRegistro(l.registroId, `Excluir procedimento ${l.tipo} de ${fmtDataBr(l.data)}? O registro sai do caderno.`) : null,
          }))} />
        )}
        {fatura.avulsosLinhas.length > 0 && (
          <SecaoFat titulo={`Serviços avulsos · ${formatBRL(fatura.avulsosTotal)}`} linhas={fatura.avulsosLinhas.map(l => ({
            principal: textoComEgua(l.descricao, l), sub: `${fmtDataBr(l.data)} · ${vetNome(l.vetId).split(' ')[0]}`, valor: l.valor,
            onEditar: updateRegistroReproducao ? () => editarRegistro(l.registroId) : null,
            onExcluir: deleteRegistroReproducao ? () => excluirRegistro(l.registroId, `Excluir serviço "${l.descricao}" de ${fmtDataBr(l.data)}?`) : null,
          }))} />
        )}
        {(fatura.resultadosSemValor || []).length > 0 && (
          <div style={{
            margin: '0 0 12px', padding: '10px 12px', borderRadius: 10,
            background: '#fff7ed', border: '1px solid #fdba74', fontSize: 12, color: '#9a3412',
          }}>
            <strong>DG45+ sem cobrança:</strong> {fatura.resultadosSemValor.map(l => `${l.eguaNome} (${fmtDataBr(l.data)})`).join(', ')}.
            {' '}Cadastre o "valor do resultado reprodutivo" deste proprietário em Cadastros → Proprietários pra entrar na fatura.
          </div>
        )}
        {fatura.resultadosLinhas.length > 0 && (
          <SecaoFat titulo={`Resultado repro · ${formatBRL(fatura.resultadosTotal)}`} linhas={fatura.resultadosLinhas.map(l => ({
            principal: l.totalEmbrioes > 1
              ? `${l.eguaNome} · embrião ${l.embrioIdx + 1}/${l.totalEmbrioes}`
              : l.eguaNome,
            sub: `${fmtDataBr(l.data)} · DG45+${l.receptora ? ` · rec. ${l.receptora}` : ''}${l.vetIdInsem ? ` · insem. ${vetNome(l.vetIdInsem).split(' ')[0]}` : ''}`,
            valor: l.valor,
            readOnly: true,
          }))} />
        )}
        {(fatura.alugueisLinhas || []).length > 0 && (
          <SecaoFat titulo={`Aluguel de receptora · ${formatBRL(fatura.alugueisTotal)}`} linhas={fatura.alugueisLinhas.map(l => ({
            // A receptora é de outro proprietário: a fatura mostra só a doadora.
            principal: `Aluguel de receptora — ${l.doadoraNome || 'doadora'}`,
            sub: `${fmtDataBr(l.data)} · DG45+`,
            valor: l.valor,
            readOnly: true,
          }))} />
        )}
        {(fatura.assessoriasLinhas || []).length > 0 && (
          <SecaoFat titulo={`Assessoria clínica · ${formatBRL(fatura.assessoriasTotal)}`} linhas={fatura.assessoriasLinhas.map(l => ({
            principal: l.descricao,
            sub: `${fmtDataBr(l.data)}${(l.vetsParticipantes || []).length > 0 ? ' · ' + l.vetsParticipantes.map(id => vetNome(id).split(' ')[0]).join(', ') : ''}`,
            valor: l.valor,
            readOnly: true,
          }))} />
        )}
        {(fatura.inspecoesLinhas || []).length > 0 && (
          <SecaoFat titulo={`Registro genealógico · ${formatBRL(fatura.inspecoesTotal)}`} linhas={fatura.inspecoesLinhas.map(l => ({
            principal: `${l.servicoNome || 'Inspeção ABCCH'} — ${l.potroLabel}`,
            sub: [
              fmtDataBr(l.data), l.localNome,
              l.valorKm > 0 ? `serviço ${formatBRL(l.valorServico)} + visita ${formatBRL(l.valorKm)}` : null,
            ].filter(Boolean).join(' · '),
            valor: l.valor,
            readOnly: true,
          }))} />
        )}
      </div>

      {(registroEmEdicao || novoRegBase) && (
        <FormRegistroRepro
          registro={registroEmEdicao}
          novoBase={novoRegBase}
          eguasRepro={eguasRepro}
          propRepro={propRepro}
          locaisRepro={locaisRepro}
          centraisRepro={centraisRepro}
          vetsExternos={vetsExternos}
          currentUser={currentUser}
          servicos={servicos}
          insumos={insumos}
          registrosRepro={registros}
          onSave={(payload, extras = []) => {
            if (registroEmEdicao) updateRegistroReproducao(registroEmEdicao.id, payload);
            else addRegistroReproducao(payload);
            extras.forEach(ex => addRegistroReproducao(ex));
            setEditRegId(null);
            setNovoRegBase(null);
          }}
          onCancel={() => { setEditRegId(null); setNovoRegBase(null); }}
          updateRegistroReproducao={updateRegistroReproducao}
        />
      )}
    </div>
  );
}

const SecaoFat = ({ titulo, linhas, children }) => (
  <div style={{
    background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12,
    padding: 12, marginBottom: 10,
  }}>
    <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8, fontWeight: 700 }}>
      {titulo}
    </div>
    {linhas.map((l, i) => (
      <div key={i} style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0',
        borderTop: i === 0 ? 'none' : '1px solid var(--line-soft, var(--line))',
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)' }}>{l.principal}</div>
          {l.sub && <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>{l.sub}</div>}
          {l.alerta && <div style={{ fontSize: 11, color: '#c2410c', marginTop: 1 }}>{l.alerta}</div>}
        </div>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink)' }}>{formatBRL(l.valor)}</div>
        {!l.readOnly && (l.onEditar || l.onExcluir) && (
          <div style={{ display: 'flex', gap: 4 }}>
            {l.onEditar && (
              <button onClick={l.onEditar} title="Editar registro" style={{
                width: 26, height: 26, borderRadius: 6, border: '1px solid var(--line)',
                background: 'transparent', color: 'var(--ink-3)', cursor: 'pointer',
                display: 'grid', placeItems: 'center',
              }}>
                <Icon name="edit" size={11} />
              </button>
            )}
            {l.onExcluir && (
              <button onClick={l.onExcluir} title="Excluir" style={{
                width: 26, height: 26, borderRadius: 6, border: '1px solid #dc262640',
                background: '#fee2e2', color: '#dc2626', cursor: 'pointer',
                display: 'grid', placeItems: 'center',
              }}>
                <Icon name="x" size={11} />
              </button>
            )}
          </div>
        )}
      </div>
    ))}
    {children}
  </div>
);

// ─────────────────────────────────────────────────────────────
// Divisão da equipe — faturas do mês listadas uma a uma, cada
// uma com sua divisão própria. Totais finais separam o que já
// foi pago (a repassar agora) do que ainda está em aberto.
// ─────────────────────────────────────────────────────────────
const ResumoStatus = ({ label, color, bg, total }) => (
  <div style={{
    background: bg, borderRadius: 10, padding: '8px 10px',
  }}>
    <div style={{ fontSize: 10, color, textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>{label}</div>
    <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color, marginTop: 2 }}>{formatBRL(total)}</div>
  </div>
);
const LinhaDivisao = ({ label, sub, valor, icon, iconBg, iconColor, iniciais }) => (
  <div style={{
    background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12,
    padding: '12px 14px', marginBottom: 8,
    display: 'flex', alignItems: 'center', gap: 10,
  }}>
    <div style={{
      width: 32, height: 32, borderRadius: icon ? 8 : 32, background: iconBg, color: iconColor,
      display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700,
    }}>
      {icon ? <Icon name={icon} size={16} /> : iniciais}
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{sub}</div>}
    </div>
    <div style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{formatBRL(valor)}</div>
  </div>
);
function ReproDivisao({
  propRepro, registros, cavalos, proprietarios, servicos, insumos,
  vetKmLocais, locais, vetsExternos, faturasRepro = [], ajustesFaturasRepro = [],
  contratosAssessoria = [], visitasClinicas = [], genealogicos = [],
}) {
  const hoje = new Date();
  const [mesRef, setMesRef] = useState({ mes: hoje.getMonth() + 1, ano: hoje.getFullYear() });

  // Mesmos dados da tela de Faturas (inclusive genealógicos, para a inspeção
  // ABCCH entrar no total).
  const deps = {
    registros, cavalos, proprietarios, servicos, insumos, vetKmLocais, locais, contratosAssessoria, visitasClinicas, genealogicos,
    ajustesFaturas: ajustesFaturasRepro,
  };
  // Desde out/2026 os insumos vão pro vet que registrou (antes, Epona) e
  // todos os procedimentos ficam 70 vet · 30 Epona (antes, só IA/TE)
  const inicioMes = `${mesRef.ano}-${String(mesRef.mes).padStart(2, '0')}-01`;
  const insumosDoVet = inicioMes >= INICIO_INSUMOS_DO_VET;
  const procedimentos7030 = inicioMes >= INICIO_PROCEDIMENTOS_70_30;
  // Residentes (salário fixo) na regra: primeiro nome de cada uma.
  const residentesNomes = vetsExternos.filter(v => v.residente)
    .map(v => (v.nome || '').trim().split(/\s+/)[0]).filter(Boolean).join(', ');
  // Pra cada proprietário, pega a fatura (persistida se houver, senão on-the-fly)
  // e computa a divisão daquela fatura individual.
  const itens = [];
  for (const p of propRepro) {
    const persist = faturasRepro.find(f => f.proprietarioId === p.id && f.ano === mesRef.ano && f.mes === mesRef.mes);
    const calcular = () => calcFaturaRepro(p.id, mesRef, deps, { agruparDescartaveis: true });
    const fat = persist?.snapshot?.total !== undefined
      ? comSecoesQueFaltam(persist.snapshot, calcular)
      : calcular();
    if (!persist && (fat.total || 0) <= 0) continue;
    const divisao = persist?.divisao
      ? comDivisaoCompleta(persist.divisao, fat)
      : dividirFatura(fat, vetsExternos);
    itens.push({ prop: p, fat, persist, divisao });
  }
  itens.sort((a, b) => (a.prop.nome || '').localeCompare(b.prop.nome || '', 'pt'));

  // Totais acumulados por status (apenas faturas efetivamente pagas contam no
  // "a repassar" — alinhado com a lógica de pagamento individual).
  const totais = { aberta: { epona: 0, porVet: {} }, fechada: { epona: 0, porVet: {} }, paga: { epona: 0, porVet: {} } };
  for (const it of itens) {
    const bucket = totais[it.persist?.status || 'aberta'];
    bucket.epona += it.divisao.epona || 0;
    for (const [vetId, v] of Object.entries(it.divisao.porVet || {})) {
      bucket.porVet[vetId] = (bucket.porVet[vetId] || 0) + v;
    }
  }

  const vetsOrdenados = (porVet) => Object.entries(porVet || {})
    .map(([vetId, v]) => ({ vet: vetsExternos.find(x => x.id === vetId) || { id: vetId, nome: 'Sem vet identificado' }, valor: v }))
    .sort((a, b) => b.valor - a.valor);

  const totalPago = totais.paga.epona + Object.values(totais.paga.porVet).reduce((s, v) => s + v, 0);
  const totalAReceber = totais.fechada.epona + Object.values(totais.fechada.porVet).reduce((s, v) => s + v, 0);
  const totalAberto = totais.aberta.epona + Object.values(totais.aberta.porVet).reduce((s, v) => s + v, 0);

  return (
    <div>
      <NavMes mesRef={mesRef} setMesRef={setMesRef} />
      <div style={{ padding: '4px 20px 6px' }}>
        <div style={{
          background: '#f5e8ff', border: '1px solid #d8b4fe', borderRadius: 12,
          padding: '10px 14px', fontSize: 12, color: '#6b21a8', lineHeight: 1.4,
        }}>
          Regras: <strong>insumos 100 {insumosDoVet ? 'vet que registrou' : 'Epona'}</strong> · <strong>km {procedimentos7030 ? 'e transporte ' : ''}100 vet</strong> ·
          <strong> {procedimentos7030 ? 'procedimentos' : 'IA/TE'} 70 vet · 30 Epona</strong> · <strong>resultado 50 vet · 50 Epona</strong>
          {!procedimentos7030 && <> · <strong>avulsos 100 vet</strong></>}
          {residentesNomes && <> · <strong>{residentesNomes} (residente): só km</strong>, o resto Epona</>}
          {' · '}<strong>inspeção ABCCH e aluguel de receptora 100 Epona</strong>
        </div>
      </div>

      {/* ── Resumo do mês por status ── */}
      <div style={{ padding: '10px 20px 6px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <ResumoStatus label="Pago" color="#166534" bg="#dcfce7" total={totalPago} />
        <ResumoStatus label="A receber" color="#92400e" bg="#fef3c7" total={totalAReceber} />
        <ResumoStatus label="Em aberto" color="var(--ink-3)" bg="var(--soft)" total={totalAberto} />
      </div>

      {/* ── Total a repassar AGORA (só o pago) ── */}
      {(totais.paga.epona > 0 || Object.keys(totais.paga.porVet).length > 0) && (
        <div style={{ padding: '12px 20px 4px' }}>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700, marginBottom: 8 }}>
            A repassar agora (faturas pagas)
          </div>
          <LinhaDivisao
            label="Epona Stud" sub={`${insumosDoVet ? '' : 'Insumos + '}30 ${procedimentos7030 ? 'procedimentos' : 'IA/TE'} + 50 resultado + inspeção + aluguel`}
            valor={totais.paga.epona} icon="building" iconBg="var(--accent-soft)" iconColor="var(--accent)"
          />
          {vetsOrdenados(totais.paga.porVet).map(({ vet, valor }) => (
            <LinhaDivisao
              key={vet.id} label={vet.nome}
              sub={`${insumosDoVet ? 'Insumos + km' : 'Km'}${procedimentos7030 ? ' + transporte + 70 procedimentos + 50 resultado' : ' + 70 IA/TE + 50 resultado + avulsos'}`}
              valor={valor} iconBg={vet.cor || CORES_TAB_ATIVA} iconColor="#fff"
              iniciais={(vet.nome || '').split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
            />
          ))}
        </div>
      )}

      {/* ── Fatura por fatura ── */}
      <div style={{ padding: '14px 20px 20px' }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700, marginBottom: 8 }}>
          Fatura por fatura
        </div>
        {itens.length === 0 && (
          <div style={{ textAlign: 'center', padding: '20px', color: 'var(--ink-3)', fontSize: 12 }}>
            Nada a dividir neste mês.
          </div>
        )}
        {itens.map(({ prop, fat, persist, divisao }) => (
          <div key={prop.id} style={{
            background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12,
            padding: '10px 14px', marginBottom: 8,
          }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 14, flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>{prop.nome}</span>
                <StatusChip status={persist?.status || 'aberta'} pagoEm={persist?.pagoEm} fechadaEm={persist?.fechadaEm} />
              </div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink-2)' }}>{formatBRL(fat.total || 0)}</div>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--ink-2)' }}>
              <span>Epona {formatBRL(divisao.epona || 0)}</span>
              {Object.entries(divisao.porVet || {}).map(([vetId, v]) => {
                const vet = vetsExternos.find(x => x.id === vetId) || { nome: 'Sem vet' };
                return <span key={vetId}>{vet.nome?.split(' ')[0] || 'Sem vet'} {formatBRL(v)}</span>;
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Sub-tela: km por local (só do vet logado) ──────────────
function ReproCobKm({ currentUser, locaisRepro, vetKmLocais, upsertVetKmLocal }) {
  const [busca, setBusca] = useState('');
  // Estado local do input (edição incremental) — sincroniza com o banco no blur.
  const [rascunho, setRascunho] = useState({});

  const lista = [...locaisRepro]
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
    .filter(l => !busca.trim() || norm(`${l.nome} ${l.cidade || ''}`).includes(norm(busca.trim())));

  const valorAtual = (localId) => {
    if (rascunho[localId] !== undefined) return rascunho[localId];
    const k = vetKmLocais.find(x => x.vetId === currentUser.id && x.localId === localId);
    return k ? String(k.valor) : '';
  };

  const salvar = (localId) => {
    const v = rascunho[localId];
    if (v === undefined) return;
    const num = parseFloat(String(v).replace(',', '.')) || 0;
    upsertVetKmLocal(currentUser.id, localId, num);
    setRascunho(r => { const cp = { ...r }; delete cp[localId]; return cp; });
  };

  return (
    <div>
      <div style={{ padding: '12px 20px 0' }}>
        <div style={{
          background: '#f5e8ff', border: '1px solid #d8b4fe', borderRadius: 12,
          padding: '12px 14px', marginBottom: 12, fontSize: 12, color: '#6b21a8', lineHeight: 1.5,
        }}>
          Valor cobrado por <strong>visita</strong> em cada local (kilometragem). Se você atende
          animais de vários proprietários no mesmo dia+local, o valor é rateado entre eles.
        </div>
        <SearchBar value={busca} onChange={setBusca} placeholder="Buscar local…" />
      </div>
      <div style={{ padding: '12px 20px 20px' }}>
        {locaisRepro.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            Cadastre locais antes (aba Início → Locais).
          </div>
        )}
        {lista.map(l => {
          const v = valorAtual(l.id);
          const dirty = rascunho[l.id] !== undefined;
          return (
            <div key={l.id} style={{
              background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12,
              padding: '12px 14px', marginBottom: 8,
              display: 'flex', alignItems: 'center', gap: 10,
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>{l.nome}</div>
                {(l.cidade || l.estado) && (
                  <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{[l.cidade, l.estado].filter(Boolean).join(' / ')}</div>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>R$</span>
                <input
                  type="number" min="0" step="0.01"
                  value={v}
                  onChange={e => setRascunho(r => ({ ...r, [l.id]: e.target.value }))}
                  onBlur={() => salvar(l.id)}
                  placeholder="0,00"
                  style={{
                    width: 90, textAlign: 'right', padding: '8px 10px', borderRadius: 8,
                    border: `1px solid ${dirty ? CORES_TAB_ATIVA : 'var(--line)'}`,
                    background: 'var(--bg)', fontSize: 13, color: 'var(--ink)', outline: 'none',
                    fontFamily: 'var(--sans)',
                  }}
                />
                {dirty && (
                  <button onClick={() => salvar(l.id)} style={{
                    padding: '8px 10px', borderRadius: 8, border: 'none', background: CORES_TAB_ATIVA, color: '#fff',
                    fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
                  }}>OK</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Sub-tela: catálogo (insumos ou serviços) — unificado com o haras
// Vet e admin operam sobre o mesmo catálogo em tempo real (via
// Supabase). O form tem parity com Cadastros → Insumos/Serviços do
// admin: categoria, unidade, fornecedor, injetável, descartáveis.
const UNIDADES_INSUMO = ['un', 'mL', 'L', 'g', 'kg', 'dose', 'frasco', 'palheta', 'ampola', 'compr'];

function ReproCobCatalogo({ tipo, itens, todosInsumos = [], addItem, updateItem, deleteItem }) {
  const [busca, setBusca] = useState('');
  const [filtroCat, setFiltroCat] = useState('all');
  const [editId, setEditId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const formInicial = {
    nome: '', valor: '', valorCompra: '',
    categoria: tipo === 'insumos' ? 'medicamento' : 'veterinario',
    unidade: 'un', fornecedor: '',
    injetavel: false, indutorOvulacao: false,
    descartaveisObrigatorios: [],
  };
  const [form, setForm] = useState(formInicial);

  const cats = tipo === 'insumos' ? CATEGORIAS_INSUMOS : CATEGORIAS_SERVICOS;
  const filtroCats = [{ id: 'all', nome: 'Todos', cor: 'var(--ink-2)' }, ...cats];

  // Dedup na exibição — se houver 2 itens com mesmo nome (herança
  // do sistema antigo com workspace repro/haras), mostra apenas 1
  // com melhor score. Editar/excluir opera no visível.
  const lista = dedupPorNome([...itens])
    .filter(i => filtroCat === 'all' || i.categoria === filtroCat)
    .filter(i => !busca.trim() || norm(i.nome || '').includes(norm(busca.trim())))
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'));

  const abrirNovo = () => {
    setEditId(null);
    setForm({ ...formInicial });
    setShowForm(true);
  };
  const abrirEditar = (i) => {
    setEditId(i.id);
    setForm({
      nome: i.nome || '',
      valor: String(tipo === 'insumos' ? (i.valorVenda ?? 0) : (i.valor ?? 0)),
      valorCompra: String(i.valorCompra ?? 0),
      categoria: i.categoria || (tipo === 'insumos' ? 'medicamento' : 'veterinario'),
      unidade: i.unidade || 'un',
      fornecedor: i.fornecedor || '',
      injetavel: !!i.injetavel,
      indutorOvulacao: !!i.indutorOvulacao,
      descartaveisObrigatorios: Array.isArray(i.descartaveisObrigatorios) ? i.descartaveisObrigatorios : [],
    });
    setShowForm(true);
  };
  const salvar = () => {
    if (!form.nome.trim()) return;
    const valorNum = parseFloat(String(form.valor).replace(',', '.')) || 0;
    const valorCompraNum = parseFloat(String(form.valorCompra).replace(',', '.')) || 0;
    const injetavelFinal = !!form.injetavel || !!form.indutorOvulacao;
    if (editId) {
      const patch = tipo === 'insumos'
        ? {
            nome: form.nome.trim(), categoria: form.categoria, unidade: form.unidade,
            fornecedor: form.fornecedor, valorVenda: valorNum, valorCompra: valorCompraNum,
            injetavel: injetavelFinal, indutorOvulacao: !!form.indutorOvulacao,
          }
        : {
            nome: form.nome.trim(), categoria: form.categoria, valor: valorNum,
            descartaveisObrigatorios: form.descartaveisObrigatorios,
          };
      updateItem(editId, patch);
    } else {
      const base = tipo === 'insumos'
        ? {
            id: 'i_' + Date.now().toString(36),
            nome: form.nome.trim(), categoria: form.categoria, unidade: form.unidade,
            fornecedor: form.fornecedor, valorVenda: valorNum, valorCompra: valorCompraNum,
            injetavel: injetavelFinal, indutorOvulacao: !!form.indutorOvulacao,
            workspaceId: 'haras',
          }
        : {
            id: 's_' + Date.now().toString(36),
            nome: form.nome.trim(), categoria: form.categoria, valor: valorNum,
            descartaveisObrigatorios: form.descartaveisObrigatorios, workspaceId: 'haras',
          };
      addItem(base);
    }
    setShowForm(false);
  };
  const excluir = () => {
    if (!editId || !deleteItem) return;
    if (window.confirm(`Excluir "${form.nome}"?`)) {
      deleteItem(editId);
      setShowForm(false);
    }
  };

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
    border: '1px solid var(--line)', background: 'var(--bg)', fontSize: 14, color: 'var(--ink)',
    fontFamily: 'var(--sans)', outline: 'none',
  };

  const catObj = (id) => cats.find(c => c.id === id) || { cor: '#888', nome: id };

  return (
    <div>
      <div style={{ padding: '12px 20px 0' }}>
        <SearchBar value={busca} onChange={setBusca} placeholder={`Buscar ${tipo === 'insumos' ? 'insumo' : 'serviço'}…`} />
      </div>
      {/* Filtros de categoria (chips) */}
      <div style={{
        padding: '10px 20px 4px', display: 'flex', gap: 6, overflowX: 'auto',
      }}>
        {filtroCats.map(c => (
          <button key={c.id} onClick={() => setFiltroCat(c.id)} style={{
            padding: '6px 12px', borderRadius: 999, fontSize: 11, fontWeight: 500,
            border: '1px solid ' + (filtroCat === c.id ? c.cor : 'var(--line)'),
            background: filtroCat === c.id ? c.cor : 'var(--card)',
            color: filtroCat === c.id ? '#fff' : 'var(--ink-2)',
            whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'var(--sans)', cursor: 'pointer',
          }}>{c.nome}</button>
        ))}
      </div>
      <div style={{ padding: '10px 20px 0' }}>
        <button onClick={abrirNovo} style={{
          width: '100%', padding: '10px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff',
          fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
        }}>+ Novo {tipo === 'insumos' ? 'insumo' : 'serviço'}</button>
      </div>
      <div style={{ padding: '12px 20px 20px' }}>
        {lista.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--ink-3)', fontSize: 13 }}>
            {busca ? 'Nada encontrado.' : `Sem ${tipo === 'insumos' ? 'insumos' : 'serviços'} cadastrados.`}
          </div>
        )}
        {lista.map(i => {
          const cat = catObj(i.categoria);
          return (
            <button key={i.id} onClick={() => abrirEditar(i)} style={{
              width: '100%', textAlign: 'left', background: 'var(--card)', border: '1px solid var(--line)',
              borderRadius: 12, padding: '12px 14px', marginBottom: 6, color: 'var(--ink)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 10,
            }}>
              <div style={{
                width: 34, height: 34, borderRadius: 10, background: cat.cor + '18', color: cat.cor,
                display: 'grid', placeItems: 'center', flexShrink: 0, fontSize: 11, fontWeight: 700,
              }}>{(cat.nome || '?').slice(0, 3).toUpperCase()}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 14, color: 'var(--ink)', fontWeight: 500 }}>{i.nome}</div>
                  {tipo === 'insumos' && i.injetavel && (
                    <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 3, background: '#fee2e2', color: '#991b1b', fontWeight: 700 }}>INJET</span>
                  )}
                  {tipo === 'insumos' && i.indutorOvulacao && (
                    <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 3, background: '#dcfce7', color: '#15803d', fontWeight: 700 }}>INDUTOR</span>
                  )}
                  {tipo === 'servicos' && i.descartaveisObrigatorios?.length > 0 && (
                    <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 3, background: '#e0f2fe', color: '#0284c7', fontWeight: 700 }}>+{i.descartaveisObrigatorios.length} DESC</span>
                  )}
                </div>
                <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>
                  {cat.nome}{tipo === 'insumos' ? ` · por ${i.unidade || 'un'}` : ''}
                  {i.fornecedor && ` · ${i.fornecedor}`}
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontFamily: 'var(--serif)', fontSize: 15, color: 'var(--ink)' }}>
                  {formatBRL(tipo === 'insumos' ? (i.valorVenda || 0) : (i.valor || 0))}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {showForm && (
        <Modal onClose={() => setShowForm(false)}>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, marginBottom: 14 }}>
            {editId ? `Editar ${tipo === 'insumos' ? 'insumo' : 'serviço'}` : `Novo ${tipo === 'insumos' ? 'insumo' : 'serviço'}`}
          </div>
          <FormField label="Nome">
            <input value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} style={inputStyle} autoFocus />
          </FormField>

          <FormField label="Categoria">
            <select value={form.categoria} onChange={e => setForm(f => ({ ...f, categoria: e.target.value }))} style={inputStyle}>
              {cats.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </FormField>

          {tipo === 'insumos' ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <FormField label="Unidade">
                  <select value={form.unidade} onChange={e => setForm(f => ({ ...f, unidade: e.target.value }))} style={inputStyle}>
                    {UNIDADES_INSUMO.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </FormField>
                <FormField label="Valor de venda (R$)">
                  <input type="number" min="0" step="0.01" value={form.valor} onChange={e => setForm(f => ({ ...f, valor: e.target.value }))} style={inputStyle} placeholder="0,00" />
                </FormField>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <FormField label="Valor de compra (opcional)">
                  <input type="number" min="0" step="0.01" value={form.valorCompra} onChange={e => setForm(f => ({ ...f, valorCompra: e.target.value }))} style={inputStyle} placeholder="0,00" />
                </FormField>
                <FormField label="Fornecedor">
                  <input value={form.fornecedor} onChange={e => setForm(f => ({ ...f, fornecedor: e.target.value }))} style={inputStyle} />
                </FormField>
              </div>

              <label style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                background: 'var(--soft)', borderRadius: 10, marginBottom: 8, cursor: 'pointer',
              }}>
                <input
                  type="checkbox"
                  checked={!!form.injetavel || !!form.indutorOvulacao}
                  disabled={!!form.indutorOvulacao}
                  onChange={e => setForm(f => ({ ...f, injetavel: e.target.checked }))}
                  style={{ width: 16, height: 16, cursor: form.indutorOvulacao ? 'not-allowed' : 'pointer' }}
                />
                <div style={{ flex: 1, fontSize: 13, color: 'var(--ink)' }}>
                  Insumo injetável 💉
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>Cobra agulha + seringa + algodão-álcool automaticamente.</div>
                </div>
              </label>
              <label style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                background: 'var(--soft)', borderRadius: 10, marginBottom: 12, cursor: 'pointer',
              }}>
                <input type="checkbox" checked={!!form.indutorOvulacao}
                  onChange={e => setForm(f => ({ ...f, indutorOvulacao: e.target.checked }))}
                  style={{ width: 16, height: 16, cursor: 'pointer' }} />
                <div style={{ flex: 1, fontSize: 13, color: 'var(--ink)' }}>
                  Indutor de ovulação 🥚
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>Aparece no bloco "Induzir Ovulação" do CF.</div>
                </div>
              </label>
            </>
          ) : (
            <>
              <FormField label="Valor (R$)">
                <input type="number" min="0" step="0.01" value={form.valor} onChange={e => setForm(f => ({ ...f, valor: e.target.value }))} style={inputStyle} placeholder="0,00" />
              </FormField>
              <BlocoDescartaveisObrigatorios
                insumos={todosInsumos}
                descartaveis={form.descartaveisObrigatorios}
                setDescartaveis={(v) => setForm(f => ({ ...f, descartaveisObrigatorios: v }))}
              />
            </>
          )}

          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            {editId && deleteItem && (
              <button onClick={excluir} style={{
                padding: '11px 14px', borderRadius: 10, border: '1px solid #dc262640', background: '#fee2e2', color: '#dc2626', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
              }}>Excluir</button>
            )}
            <button onClick={() => setShowForm(false)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
            <button onClick={salvar} disabled={!form.nome.trim()} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: CORES_TAB_ATIVA, color: '#fff', fontSize: 13, fontWeight: 700, cursor: form.nome.trim() ? 'pointer' : 'default', fontFamily: 'var(--sans)', opacity: form.nome.trim() ? 1 : 0.5 }}>{editId ? 'Salvar' : 'Criar'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Shell principal — decide qual tela renderizar
// ─────────────────────────────────────────────────────────────
// Do card do kanban para o rascunho de um NOVO registro do caderno que
// continua aquele fluxo. Retorno/coleta/indução/visita agendada guardam o
// registro de origem (botão "Cancelar …" no formulário). Usado pelo Repro
// Team e pelo espelho do Epona Stud no Haras.
function preFillDoEvento(ev, { deleteAgendamentoRepro = null, localPadraoId = null } = {}) {
  let tipoSugerido = 'controle_folicular';
  let dadosSugeridos = {};
  let cancelarEventoDe = null;
  if (ev.tipoEv === 'coleta') {
    // coleta agendada → próximo passo é registrar a TE (coleta) do embrião
    tipoSugerido = 'transferencia_embriao';
    dadosSugeridos = { iaOrigemId: ev.registro?.id };
    cancelarEventoDe = { tipoEv: 'coleta', registroId: ev.registro?.id };
  } else if (ev.tipoEv === 'retorno') {
    cancelarEventoDe = { tipoEv: 'retorno', registroId: ev.registro?.id };
  } else if (ev.tipoEv === 'inducao') {
    cancelarEventoDe = { tipoEv: 'inducao', registroId: ev.registro?.id };
  } else if (ev.tipoEv === 'embriao_dg') {
    // DG do embrião → abre um Diagnóstico de Gestação já apontando pro
    // ponto (dgAlvo). Ao salvar com resultado, o form marca esse DG na
    // lista "Embriões" da home.
    tipoSugerido = 'diagnostico_gestacao';
    dadosSugeridos = {
      dgAlvo: { regId: ev.registro?.id, embIdx: ev.embriao?.embIdx || 0, campo: ev.campoDg, ponto: ev.dgPonto },
    };
  } else if (ev.tipoEv === 'visita_agendada') {
    // Visita agendada → abre um CF da égua (o vet troca o tipo se for
    // outro procedimento). Registrar qualquer coisa já tira a visita
    // do kanban; o botão no form cancela a visita sem registrar.
    const agId = ev.registro?.id;
    cancelarEventoDe = {
      tipoEv: 'visita_agendada', registroId: agId,
      onCancelar: () => { if (agId && deleteAgendamentoRepro) deleteAgendamentoRepro(agId); },
    };
  } else if (ev.tipoEv === 'procedimento') {
    tipoSugerido = ev.tipo || 'controle_folicular';
  }
  return {
    eguaId: ev.eguaId,
    localId: ev.registro?.localId || localPadraoId || null,
    data: new Date().toLocaleDateString('sv-SE'),
    tipo: tipoSugerido,
    dados: dadosSugeridos,
    cancelarEventoDe,
  };
}

export function ReproApp({
  currentUser, vetsExternos, locaisRepro, proprietarios, cavalos, registrosReproducao = [],
  agendamentosRepro = [], addAgendamentoRepro, updateAgendamentoRepro, deleteAgendamentoRepro,
  botijoesRepro = [], palhetasRepro = [], movimentosBotijaoRepro = [], botijaoReproAviso = null,
  addBotijaoRepro, updateBotijaoRepro, addPalhetaRepro, updatePalhetaRepro,
  addMovimentoBotijaoRepro, updateMovimentoBotijaoRepro,
  centraisRepro = [],
  orcamentosRepro = [], addOrcamentoRepro, updateOrcamentoRepro, deleteOrcamentoRepro,
  genealogicosRepro = [], addGenealogicoRepro, updateGenealogicoRepro, deleteGenealogicoRepro,
  insumos = [], servicos = [],
  vetKmLocais = [], upsertVetKmLocal,
  avisosRepro = [], resolverAvisoRepro,
  faturasRepro = [], addFaturaRepro, updateFaturaRepro, removeFaturaRepro,
  ajustesFaturasRepro = [], addAjusteFaturaRepro, removeAjusteFaturaRepro,
  contratosAssessoria = [], addContratoAssessoria, updateContratoAssessoria, deleteContratoAssessoria,
  visitasClinicas = [], addVisitaClinica, updateVisitaClinica, deleteVisitaClinica,
  empresaInfo = null,
  addLocalRepro, updateLocalRepro, deleteLocalRepro,
  addCentralRepro, updateCentralRepro, deleteCentralRepro,
  addProprietario, updateProprietario, deleteProprietario,
  addCavalo, updateCavalo, deleteCavalo,
  addInsumo, updateInsumo, deleteInsumo,
  addServico, updateServico, deleteServico,
  addRegistroReproducao, updateRegistroReproducao, deleteRegistroReproducao,
  sessions = [], activeKey, onSwitchSession, onAddAccount, onRemoveSession,
  onLogout,
  vetBundle = {},
}) {
  const [screen, setScreen] = useState('repro-home');
  const [tab, setTab] = useState('home');
  const [cadSub, setCadSub] = useState('locais');
  const [localSelecionado, setLocalSelecionado] = useState(null);
  const [historicoEguaId, setHistoricoEguaId] = useState(null);
  // Pré-preenchimento do form do caderno quando vindo da agenda/calendário
  const [preFillCaderno, setPreFillCaderno] = useState(null);
  // Id do processo genealógico cujo modal de registro de inspeção
  // está aberto (null = fechado). Aberto quando usuário clica no
  // evento tipo='inspecao' no planner.
  const [genealogicoInspecaoId, setGenealogicoInspecaoId] = useState(null);

  // ── Scheduler de push de indução de ovulação ────────────────
  // Pra cada aviso de indução não resolvido com horário no futuro
  // (até final do dia), agenda setTimeout. Quando dispara, envia
  // push pra todo o time + browser notification local se possível.
  // Precisa app aberto; pra background puro, precisaria web push
  // agendado via servidor (cron fino) — fica pra depois.
  const timersInducaoRef = useRef({});
  useEffect(() => {
    const timers = timersInducaoRef.current;
    const hojeStr = new Date().toLocaleDateString('sv-SE');
    const avisosInducao = (avisosRepro || []).filter(a =>
      a.tipo === 'inducao_ovulacao' && !a.resolvidoEm,
    );
    // Limpa timers de avisos que foram resolvidos / removidos
    for (const id of Object.keys(timers)) {
      if (!avisosInducao.find(a => a.id === id)) {
        clearTimeout(timers[id]);
        delete timers[id];
      }
    }
    for (const aviso of avisosInducao) {
      if (timers[aviso.id]) continue; // já agendado
      const reg = (registrosReproducao || []).find(r => r.id === aviso.referenciaId);
      const data = reg?.dados?.dataInducaoOvulacao;
      const hora = reg?.dados?.horaInducaoOvulacao;
      if (!data || !hora || data !== hojeStr) continue;
      const [hh, mm] = hora.split(':').map(Number);
      const alvo = new Date();
      alvo.setHours(hh, mm, 0, 0);
      const delay = alvo.getTime() - Date.now();
      if (delay <= 0 || delay > 24 * 3600 * 1000) continue;
      timers[aviso.id] = setTimeout(() => {
        try {
          sendPush('💉 Indução de ovulação', aviso.texto, 'all');
        } catch {}
        try {
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('💉 Indução de ovulação', { body: aviso.texto });
          }
        } catch {}
        delete timers[aviso.id];
      }, delay);
    }
    return () => {
      // Não limpa aqui (ReproApp fica montado) — cleanup via diff acima.
    };
  }, [avisosRepro, registrosReproducao]);
  // Filtro global de local — quando setado, todas as telas do repro
  // mostram apenas dados relacionados a esse local. localFiltroId=''
  // significa "todos os locais".
  const [localFiltroId, setLocalFiltroId] = useState('');
  // Sinaliza pra abrir o form de nova égua com "Gestante" pré-marcado.
  // Setado quando clicar no + em Gestação e Partos.
  const [abrirGestanteForm, setAbrirGestanteForm] = useState(false);
  // Selected pra sub-telas da Veterinária (égua gestante / parto)
  const [vetSelectedId, setVetSelectedId] = useState(null);
  const [vetSubScreen, setVetSubScreen] = useState(null); // 'eguaGestante' | 'parto' | null

  // Traduz um evento (retorno/coleta/procedimento) no rascunho de um NOVO
  // registro do caderno pra continuar aquele fluxo. Quando vem de um
  // retorno/coleta/indução agendado, guarda o id do registro-origem pra
  // habilitar o botão "Cancelar retorno/coleta/indução" no form.
  const abrirCadernoDoEvento = (ev) => {
    if (!ev) return;
    // Inspeção ABCCH: abre tela/modal específica de registro de inspeção
    if (ev.tipoEv === 'inspecao' && ev.genealogico) {
      setGenealogicoInspecaoId(ev.genealogico.id);
      return;
    }
    setPreFillCaderno(preFillDoEvento(ev, { deleteAgendamentoRepro }));
    setTab('caderno');
    setScreen('repro-caderno');
  };

  // Filtra dados por workspace='repro'
  // Datasets base do workspace repro
  const propReproTodos = useMemo(() => proprietarios.filter(p => p.workspaceId === 'repro'), [proprietarios]);
  const eguasReproTodas = useMemo(() => cavalos.filter(c => c.workspaceId === 'repro'), [cavalos]);
  const registrosReproTodos = useMemo(() => (registrosReproducao || []).filter(r => r.workspaceId === 'repro'), [registrosReproducao]);
  // Estoque do botijão para o formulário de IA (escolher o garanhão e baixar
  // palhetas). O consumo conta as IAs de TODOS os locais, não só do filtro.
  // Botijões com a cor do vet dono, o do usuário primeiro.
  const estoqueSemen = useMemo(() => ({
    botijoes: botijoesDoUsuarioPrimeiro(botijoesAtivos(botijoesRepro, vetsExternos), currentUser),
    lotesRows: palhetasRepro,
    movimentosRows: movimentosBotijaoRepro,
    registros: registrosReproTodos,
    currentUser,
  }), [botijoesRepro, vetsExternos, palhetasRepro, movimentosBotijaoRepro, registrosReproTodos, currentUser]);
  const palhetasNoBotijao = useMemo(() => {
    const ativos = new Set(estoqueSemen.botijoes.map(b => b.id));
    return lotesComSaldo(palhetasRepro, registrosReproTodos, null, movimentosBotijaoRepro)
      .filter(l => ativos.has(l.botijaoId))
      .reduce((s, l) => s + l.disponivel, 0);
  }, [estoqueSemen, palhetasRepro, movimentosBotijaoRepro, registrosReproTodos]);
  // Datasets filtrados pelo local selecionado (se houver)
  const propRepro = useMemo(() => {
    if (!localFiltroId) return propReproTodos;
    // Um proprietário é do local se possui alguma égua nesse local
    const idsProps = new Set(eguasReproTodas.filter(c => c.localId === localFiltroId).flatMap(c =>
      c.proprietarioIds && c.proprietarioIds.length ? c.proprietarioIds : (c.proprietarioId ? [c.proprietarioId] : []),
    ));
    return propReproTodos.filter(p => idsProps.has(p.id));
  }, [propReproTodos, eguasReproTodas, localFiltroId]);
  const eguasRepro = useMemo(() => (
    localFiltroId ? eguasReproTodas.filter(c => c.localId === localFiltroId) : eguasReproTodas
  ), [eguasReproTodas, localFiltroId]);
  const registrosRepro = useMemo(() => (
    localFiltroId ? registrosReproTodos.filter(r => r.localId === localFiltroId) : registrosReproTodos
  ), [registrosReproTodos, localFiltroId]);
  const agendamentos = useMemo(() => (
    localFiltroId ? (agendamentosRepro || []).filter(a => a.localId === localFiltroId) : (agendamentosRepro || [])
  ), [agendamentosRepro, localFiltroId]);
  // Catálogo unificado (Fase 4): repro passa a ler TODOS os insumos
  // e serviços do banco, sem filtro de workspace. Novos itens criados
  // via repro salvam com workspace=haras — vet e admin operam sobre
  // o mesmo catálogo em tempo real.
  const insumosRepro = insumos;
  const servicosRepro = servicos;

  const goCadastros = (sub = 'locais') => { setCadSub(sub); setLocalSelecionado(null); setTab('cadastros'); setScreen('repro-cadastros'); };
  // Abre o Caderno em modo edição do registro apontado. Usado pelo
  // painel 'Embriões Coletados' pra permitir editar os dados da CE.
  const abrirCadernoEditarRegistro = (registroId) => {
    setPreFillCaderno({ editarRegistroId: registroId });
    setTab('caderno');
    setScreen('repro-caderno');
  };
  // Nova coleta de sêmen pelo cadastro do garanhão: abre o formulário do
  // caderno já com o garanhão e o tipo.
  const abrirNovaColeta = (garanhao) => {
    setPreFillCaderno({
      eguaId: garanhao.id, tipo: 'coleta_semen', dados: {},
      data: new Date().toLocaleDateString('sv-SE'), localId: localFiltroId || null,
    });
    setTab('caderno');
    setScreen('repro-caderno');
  };
  const abrirCadastroGestante = () => {
    setCadSub('eguas');
    setLocalSelecionado(null);
    setAbrirGestanteForm(true);
    setTab('cadastros');
    setScreen('repro-cadastros');
  };

  let content;
  if (screen === 'repro-home') {
    content = <ReproHome
      currentUser={currentUser}
      locaisRepro={locaisRepro}
      centraisRepro={centraisRepro}
      propRepro={propRepro}
      eguasRepro={eguasRepro}
      insumos={insumos}
      genealogicosRepro={genealogicosRepro}
      // Lookup completo (sem filtro de local) pros planners/agenda
      // conseguirem resolver nome de égua mesmo quando filtro ativo.
      eguasReproLookup={eguasReproTodas}
      vetsExternos={vetsExternos}
      registrosRepro={registrosRepro}
      avisosRepro={avisosRepro}
      resolverAvisoRepro={resolverAvisoRepro}
      setScreen={setScreen}
      setTab={setTab}
      goCadastros={goCadastros}
      onSelectEvento={abrirCadernoDoEvento}
      vetBundle={vetBundle}
      updateRegistroReproducao={updateRegistroReproducao}
      deleteRegistroReproducao={deleteRegistroReproducao}
      agendamentos={agendamentos}
      updateAgendamentoRepro={updateAgendamentoRepro}
      onEditarRegistro={abrirCadernoEditarRegistro}
      visitasClinicas={visitasClinicas.filter(v => v.workspaceId === 'repro')}
      contratosAssessoria={contratosAssessoria.filter(c => c.workspaceId === 'repro')}
      proprietarios={proprietarios}
      updateVisitaClinica={updateVisitaClinica}
      onSelectVisitaClinica={(ev) => {
        // Clicou numa visita agendada no planner: leva pro módulo Assessoria.
        // Como a tela Assessoria é sub-seção da aba Veterinária, navego pra
        // lá e seto o estado via localStorage pra ela abrir já no detalhe
        // da visita. (Simples: vai pra Veterinária e usuário clica no card.)
        setTab('vet'); setScreen('repro-vet');
      }}
    />;
  } else if (screen === 'repro-cadastros') {
    if (historicoEguaId) {
      const eg = eguasRepro.find(x => x.id === historicoEguaId);
      if (!eg) { setHistoricoEguaId(null); content = null; }
      else {
        content = <HistoricoEgua
          egua={eg}
          registrosRepro={registrosRepro}
          vetsExternos={vetsExternos}
          locaisRepro={locaisRepro}
          propRepro={propRepro}
          onBack={() => setHistoricoEguaId(null)}
          onNovaColeta={ehGaranhao(eg) ? () => { setHistoricoEguaId(null); abrirNovaColeta(eg); } : null}
          onOpenRegistro={(r) => {
            // Abre o form pra edição rápida
            setHistoricoEguaId(null);
            // Garanhão: abre a própria coleta para editar.
            if (ehGaranhao(eg)) { abrirCadernoEditarRegistro(r.id); return; }
            setPreFillCaderno({
              eguaId: r.eguaId, localId: r.localId, data: r.data, tipo: r.tipo, dados: r.dados || {},
            });
            setTab('caderno'); setScreen('repro-caderno');
          }}
        />;
      }
    } else if (localSelecionado) {
      const l = locaisRepro.find(x => x.id === localSelecionado) || null;
      if (!l) {
        setLocalSelecionado(null);
        content = null;
      } else {
        content = <ReproLocalDetalhe
          local={l}
          vetsExternos={vetsExternos}
          vetKmLocais={vetKmLocais}
          onBack={() => setLocalSelecionado(null)}
          onEdit={() => { setLocalSelecionado(null); /* edição via ReproLocais → botão edit */ }}
        />;
      }
    } else {
      content = <ReproCadastros
        currentUser={currentUser}
        vetsExternos={vetsExternos}
        locaisRepro={locaisRepro}
        centraisRepro={centraisRepro}
        propRepro={propRepro}
        eguasRepro={eguasRepro}
        insumos={insumosRepro}
        servicos={servicosRepro}
        vetKmLocais={vetKmLocais}
        addLocalRepro={addLocalRepro}
        updateLocalRepro={updateLocalRepro}
        deleteLocalRepro={deleteLocalRepro}
        addCentralRepro={addCentralRepro}
        updateCentralRepro={updateCentralRepro}
        deleteCentralRepro={deleteCentralRepro}
        addProprietario={addProprietario}
        updateProprietario={updateProprietario}
        deleteProprietario={deleteProprietario}
        addCavalo={addCavalo}
        updateCavalo={updateCavalo}
        deleteCavalo={deleteCavalo}
        addInsumo={addInsumo}
        updateInsumo={updateInsumo}
        deleteInsumo={deleteInsumo}
        addServico={addServico}
        updateServico={updateServico}
        deleteServico={deleteServico}
        subInicial={cadSub}
        onOpenLocal={(l) => setLocalSelecionado(l.id)}
        // Guarda a aba para o "Voltar" do histórico cair nela de novo.
        onOpenHistoricoEgua={(e) => { setCadSub(ehGaranhao(e) ? 'garanhoes' : 'eguas'); setHistoricoEguaId(e.id); }}
        abrirGestanteForm={abrirGestanteForm}
        onConsumirGestanteForm={() => setAbrirGestanteForm(false)}
        // Coletas de todos os locais (o card mostra a última do garanhão)
        registrosRepro={registrosReproTodos}
        onNovaColeta={abrirNovaColeta}
      />;
    }
  } else if (screen === 'repro-caderno') {
    content = <ReproCaderno
      registrosRepro={registrosRepro}
      eguasRepro={eguasRepro}
      eguasParaLookup={eguasReproTodas}
      propRepro={propRepro}
      propParaLookup={propReproTodos}
      locaisRepro={locaisRepro}
      centraisRepro={centraisRepro}
      vetsExternos={vetsExternos}
      currentUser={currentUser}
      servicos={servicosRepro}
      insumos={insumosRepro}
      preFill={preFillCaderno}
      onConsumirPreFill={() => setPreFillCaderno(null)}
      addRegistroReproducao={addRegistroReproducao}
      updateRegistroReproducao={updateRegistroReproducao}
      deleteRegistroReproducao={deleteRegistroReproducao}
      agendamentos={agendamentos}
      addAgendamentoRepro={addAgendamentoRepro}
      deleteAgendamentoRepro={deleteAgendamentoRepro}
    />;
  } else if (screen === 'repro-vet-reproducao') {
    content = <ReproSubHomeReproducao
      currentUser={currentUser}
      locaisRepro={locaisRepro}
      propRepro={propRepro}
      eguasRepro={eguasRepro}
      vetsExternos={vetsExternos}
      registrosRepro={registrosRepro}
      avisosRepro={avisosRepro}
      resolverAvisoRepro={resolverAvisoRepro}
      setScreen={setScreen}
      setTab={setTab}
      onSelectEvento={abrirCadernoDoEvento}
      onBack={() => setScreen('repro-vet')}
      updateRegistroReproducao={updateRegistroReproducao}
      genealogicosRepro={genealogicosRepro}
    />;
  } else if (screen === 'repro-vet-botijao') {
    content = <ReproBotijao
      botijoesRepro={botijoesRepro}
      palhetasRepro={palhetasRepro}
      registrosRepro={registrosReproTodos}
      eguasLookup={eguasReproTodas}
      propRepro={propReproTodos}
      vetsExternos={vetsExternos}
      locaisRepro={locaisRepro}
      movimentosRepro={movimentosBotijaoRepro}
      aviso={botijaoReproAviso}
      currentUser={currentUser}
      addBotijao={addBotijaoRepro}
      updateBotijao={updateBotijaoRepro}
      addPalheta={addPalhetaRepro}
      updatePalheta={updatePalhetaRepro}
      addMovimento={addMovimentoBotijaoRepro}
      updateMovimento={updateMovimentoBotijaoRepro}
      onBack={() => setScreen('repro-vet')}
    />;
  } else if (screen === 'repro-vet-genealogico') {
    content = (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 20px 10px' }}>
          <button onClick={() => setScreen('repro-vet')} style={{
            background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer',
            padding: '4px 6px 4px 0', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--sans)',
          }}>
            <Icon name="arrow-left" size={14} /> Voltar
          </button>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)' }}>Registros Genealógicos</div>
        </div>
        <ReproGenealogico
          genealogicosRepro={genealogicosRepro}
          propRepro={propRepro}
          currentUser={currentUser}
          addGenealogicoRepro={addGenealogicoRepro}
          updateGenealogicoRepro={updateGenealogicoRepro}
          deleteGenealogicoRepro={deleteGenealogicoRepro}
        />
      </div>
    );
  } else if (screen === 'repro-vet' && vetSubScreen === 'eguaGestante') {
    // Sub-tela: detalhe da égua gestante (mesma tela do haras)
    const filtroEguasIds = new Set(eguasRepro.map(c => c.id));
    content = <EguaGestanteDetalheScreen
      id={vetSelectedId}
      setScreen={(s) => {
        if (s === 'partoDetalhe') setVetSubScreen('parto');
        else setVetSubScreen(null);
      }}
      setSelected={setVetSelectedId}
      cavalos={eguasRepro}
      updateCavalo={updateCavalo}
      proprietarios={propRepro}
      insumos={insumosRepro}
      addAviso={vetBundle.addAviso}
      addAtividade={vetBundle.addAtividade}
      currentUser={currentUser}
      partos={vetBundle.partos || []}
      protocolosVacinacao={vetBundle.protocolosVacinacao}
      vacinacoesAnimais={(vetBundle.vacinacoesAnimais || []).filter(v => filtroEguasIds.has(v.cavaloId))}
      upsertVacinacaoAnimal={vetBundle.upsertVacinacaoAnimal}
      protocolosVermifugacao={vetBundle.protocolosVermifugacao}
      vermifugacoesAnimais={(vetBundle.vermifugacoesAnimais || []).filter(v => filtroEguasIds.has(v.cavaloId))}
      addVermifugacaoAnimal={vetBundle.addVermifugacaoAnimal}
      addRegistro={vetBundle.addRegistro}
      servicos={servicosRepro}
      addProcedimento={vetBundle.addProcedimento}
    />;
  } else if (screen === 'repro-vet' && vetSubScreen === 'parto') {
    content = <PartoDetalheScreen
      id={vetSelectedId}
      setScreen={() => setVetSubScreen(null)}
      partos={vetBundle.partos || []}
      updateParto={vetBundle.updateParto}
      deleteParto={vetBundle.deleteParto}
      cavalos={eguasRepro}
      updateCavalo={updateCavalo}
      deleteCavalo={deleteCavalo}
      proprietarios={propRepro}
      insumos={insumosRepro}
      addProcedimento={vetBundle.addProcedimento}
      deleteProcedimento={vetBundle.deleteProcedimento}
    />;
  } else if (screen === 'repro-vet') {
    // Veterinária completa no repro — reusa a mesma VeterinariaScreen
    // do haras, com datasets filtrados pelo workspace repro e pelo
    // localFiltroId global. Registros de reprodução vão junto pro
    // sub-módulo Reprodução; o resto (anotações, vacinação, gestação,
    // exames, cronograma, emergências, desenvolvimento) segue por ali.
    const filtroEguasIds = new Set(eguasRepro.map(c => c.id));
    const filtraPorEgua = (arr = [], campoId = 'cavaloId') =>
      (arr || []).filter(r => filtroEguasIds.has(r[campoId]));
    content = <VeterinariaScreen
      setScreen={(s) => {
        // Navegação para sub-telas dispatched pelo hub da Veterinária.
        // No shell do repro, capturamos telas conhecidas e renderizamos
        // as mesmas telas do haras dentro do shell repro.
        if (s === 'eguaGestanteDetalhe') setVetSubScreen('eguaGestante');
        else if (s === 'partoDetalhe') setVetSubScreen('parto');
        else if (s === 'partos') setVetSubScreen(null); // volta pro hub
        // Outras rotas do haras não fazem sentido aqui — ignorar
      }}
      setSelected={(idSel) => setVetSelectedId(idSel)}
      onOpenReproducao={() => { setTab('vet'); setScreen('repro-vet-reproducao'); }}
      onOpenGenealogicos={() => { setTab('vet'); setScreen('repro-vet-genealogico'); }}
      onOpenBotijao={addBotijaoRepro ? () => { setTab('vet'); setScreen('repro-vet-botijao'); } : null}
      botijaoBadge={palhetasNoBotijao > 0 ? `${palhetasNoBotijao} palheta${palhetasNoBotijao > 1 ? 's' : ''}` : 'Estoque de sêmen'}
      onCadastrarGestante={abrirCadastroGestante}
      partos={filtraPorEgua(vetBundle.partos, 'eguaId').concat(filtraPorEgua(vetBundle.partos, 'potroId')).filter((v, i, a) => a.findIndex(x => x.id === v.id) === i)}
      cavalos={eguasRepro}
      proprietarios={propRepro}
      movimentacoes={filtraPorEgua(vetBundle.movimentacoes)}
      insumos={insumosRepro}
      servicos={servicosRepro}
      registros={filtraPorEgua(vetBundle.registros)}
      procedimentos={filtraPorEgua(vetBundle.procedimentos)}
      empresaInfo={empresaInfo}
      currentUser={currentUser}
      addRegistro={vetBundle.addRegistro}
      addAtividade={vetBundle.addAtividade}
      addProcedimento={vetBundle.addProcedimento}
      addAviso={vetBundle.addAviso}
      deleteRegistro={vetBundle.deleteRegistro}
      deleteProcedimento={vetBundle.deleteProcedimento}
      protocolosVacinacao={vetBundle.protocolosVacinacao}
      vacinacoesAnimais={filtraPorEgua(vetBundle.vacinacoesAnimais)}
      addProtocoloVacinacao={vetBundle.addProtocoloVacinacao}
      updateProtocoloVacinacao={vetBundle.updateProtocoloVacinacao}
      deleteProtocoloVacinacao={vetBundle.deleteProtocoloVacinacao}
      upsertVacinacaoAnimal={vetBundle.upsertVacinacaoAnimal}
      protocolosVermifugacao={vetBundle.protocolosVermifugacao}
      vermifugacoesAnimais={filtraPorEgua(vetBundle.vermifugacoesAnimais)}
      opgs={filtraPorEgua(vetBundle.opgs)}
      addProtocoloVermifugacao={vetBundle.addProtocoloVermifugacao}
      updateProtocoloVermifugacao={vetBundle.updateProtocoloVermifugacao}
      deleteProtocoloVermifugacao={vetBundle.deleteProtocoloVermifugacao}
      addVermifugacaoAnimal={vetBundle.addVermifugacaoAnimal}
      addOpg={vetBundle.addOpg}
      updateOpg={vetBundle.updateOpg}
      deleteOpg={vetBundle.deleteOpg}
      medicoes={filtraPorEgua(vetBundle.medicoes)}
      addMedicao={vetBundle.addMedicao}
      updateMedicao={vetBundle.updateMedicao}
      deleteMedicao={vetBundle.deleteMedicao}
      anotacoesClinicas={filtraPorEgua(vetBundle.anotacoesClinicas)}
      addAnotacaoClinica={vetBundle.addAnotacaoClinica}
      updateAnotacaoClinica={vetBundle.updateAnotacaoClinica}
      deleteAnotacaoClinica={vetBundle.deleteAnotacaoClinica}
      exames={filtraPorEgua(vetBundle.exames)}
      uploadExame={vetBundle.uploadExame}
      deleteExame={vetBundle.deleteExame}
      registrosReproducao={registrosRepro}
      addRegistroReproducao={addRegistroReproducao}
      updateRegistroReproducao={updateRegistroReproducao}
      deleteRegistroReproducao={deleteRegistroReproducao}
      emergencias={(vetBundle.emergencias || []).filter(e => filtroEguasIds.has(e.cavaloId))}
      emergMedicacoes={vetBundle.emergMedicacoes}
      emergAgendas={vetBundle.emergAgendas}
      emergParametros={vetBundle.emergParametros}
      emergNotas={vetBundle.emergNotas}
      emergExames={vetBundle.emergExames}
      addEmergencia={vetBundle.addEmergencia}
      updateEmergencia={vetBundle.updateEmergencia}
      encerrarEmergencia={vetBundle.encerrarEmergencia}
      deleteEmergencia={vetBundle.deleteEmergencia}
      addEmergMedicacao={vetBundle.addEmergMedicacao}
      updateEmergMedicacao={vetBundle.updateEmergMedicacao}
      deleteEmergMedicacao={vetBundle.deleteEmergMedicacao}
      addEmergAgenda={vetBundle.addEmergAgenda}
      updateEmergAgenda={vetBundle.updateEmergAgenda}
      deleteEmergAgenda={vetBundle.deleteEmergAgenda}
      addEmergParametro={vetBundle.addEmergParametro}
      updateEmergParametro={vetBundle.updateEmergParametro}
      deleteEmergParametro={vetBundle.deleteEmergParametro}
      addEmergNota={vetBundle.addEmergNota}
      updateEmergNota={vetBundle.updateEmergNota}
      deleteEmergNota={vetBundle.deleteEmergNota}
      uploadEmergExame={vetBundle.uploadEmergExame}
      deleteEmergExame={vetBundle.deleteEmergExame}
      frascosAbertos={vetBundle.frascosAbertos}
      addFrascoAberto={vetBundle.addFrascoAberto}
      updateFrascoAberto={vetBundle.updateFrascoAberto}
      progProgramas={(vetBundle.progProgramas || []).filter(p => filtroEguasIds.has(p.cavaloId))}
      progAplicacoes={vetBundle.progAplicacoes}
      addProgesteronaPrograma={vetBundle.addProgesteronaPrograma}
      encerrarProgesteronaPrograma={vetBundle.encerrarProgesteronaPrograma}
      deleteProgesteronaPrograma={vetBundle.deleteProgesteronaPrograma}
      updateProgesteronaAplicacao={vetBundle.updateProgesteronaAplicacao}
      // Área de assessoria clínica (só aparece no shell do Repro Team).
      mostrarAssessoria={true}
      contratosAssessoria={contratosAssessoria.filter(c => c.workspaceId === 'repro')}
      visitasClinicas={visitasClinicas.filter(v => v.workspaceId === 'repro')}
      addContratoAssessoria={addContratoAssessoria}
      updateContratoAssessoria={updateContratoAssessoria}
      deleteContratoAssessoria={deleteContratoAssessoria}
      addVisitaClinica={addVisitaClinica}
      updateVisitaClinica={updateVisitaClinica}
      deleteVisitaClinica={deleteVisitaClinica}
      vetsExternos={vetsExternos}
      locaisRepro={locaisRepro}
      updateVetExterno={null /* não permitido daqui; passado via Cadastros */}
      // Pros sub-detalhes égua gestante / parto embutidos na visita
      updateCavalo={updateCavalo}
      deleteCavalo={deleteCavalo}
      updateParto={vetBundle.updateParto}
      deleteParto={vetBundle.deleteParto}
    />;
  } else if (screen === 'repro-painel') {
    content = <ReproPainel
      registrosRepro={registrosRepro}
      eguasRepro={eguasRepro}
      locaisRepro={locaisRepro}
      vetsExternos={vetsExternos}
      servicos={servicosRepro}
      centraisRepro={centraisRepro}
      currentUser={currentUser}
      onSelectEvento={abrirCadernoDoEvento}
      vetBundle={vetBundle}
    />;
  } else if (screen === 'repro-cobrancas') {
    content = <ReproCobrancas
      currentUser={currentUser}
      locaisRepro={locaisRepro}
      vetKmLocais={vetKmLocais}
      upsertVetKmLocal={upsertVetKmLocal}
      proprietarios={proprietarios}
      propRepro={propRepro}
      cavalos={cavalos}
      // Faturas/divisão usam TODOS os registros do mês: com o filtro de local
      // ativo, procedimentos da égua feitos em outro local sumiam da fatura.
      registrosRepro={registrosReproTodos}
      servicos={servicosRepro}
      insumos={insumosRepro}
      vetsExternos={vetsExternos}
      empresaInfo={empresaInfo}
      centraisRepro={centraisRepro}
      genealogicosRepro={genealogicosRepro}
      orcamentosRepro={orcamentosRepro}
      addOrcamentoRepro={addOrcamentoRepro}
      updateOrcamentoRepro={updateOrcamentoRepro}
      deleteOrcamentoRepro={deleteOrcamentoRepro}
      addRegistroReproducao={addRegistroReproducao}
      updateRegistroReproducao={updateRegistroReproducao}
      deleteRegistroReproducao={deleteRegistroReproducao}
      faturasRepro={faturasRepro}
      addFaturaRepro={addFaturaRepro}
      updateFaturaRepro={updateFaturaRepro}
      removeFaturaRepro={removeFaturaRepro}
      ajustesFaturasRepro={ajustesFaturasRepro}
      addAjusteFaturaRepro={addAjusteFaturaRepro}
      removeAjusteFaturaRepro={removeAjusteFaturaRepro}
    />;
  } else if (screen === 'repro-conta') {
    content = <ReproConta
      currentUser={currentUser}
      onLogout={onLogout}
      sessions={sessions}
      activeKey={activeKey}
      onSwitchSession={onSwitchSession}
      onAddAccount={onAddAccount}
      onRemoveSession={onRemoveSession}
    />;
  }

  const localAtual = localFiltroId ? locaisRepro.find(l => l.id === localFiltroId) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Barra global de filtro por local — visível em todas as telas */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '6px 14px', background: localFiltroId ? '#f5e8ff' : 'var(--bg)',
        borderBottom: `1px solid ${localFiltroId ? '#d8b4fe' : 'var(--line)'}`,
        flexShrink: 0,
      }}>
        <Icon name="building" size={12} color={localFiltroId ? '#6b21a8' : 'var(--ink-3)'} />
        <div style={{ fontSize: 10, color: localFiltroId ? '#6b21a8' : 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
          Local:
        </div>
        <select value={localFiltroId} onChange={e => setLocalFiltroId(e.target.value)} style={{
          flex: 1, minWidth: 0, padding: '5px 8px', borderRadius: 6,
          border: '1px solid var(--line)', background: 'var(--card)',
          fontSize: 12, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none',
        }}>
          <option value="">Todos os locais</option>
          {[...locaisRepro].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt')).map(l => (
            <option key={l.id} value={l.id}>{l.nome}</option>
          ))}
        </select>
        {localFiltroId && (
          <button onClick={() => setLocalFiltroId('')} style={{
            fontSize: 10, padding: '4px 8px', borderRadius: 4, border: 'none',
            background: '#6b21a8', color: '#fff', cursor: 'pointer', fontFamily: 'var(--sans)', fontWeight: 700,
          }}>Limpar</button>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
        <EstoqueSemenContext.Provider value={estoqueSemen}>
          {content}
        </EstoqueSemenContext.Provider>
      </div>
      <div style={{ flexShrink: 0 }}>
        <TabBar tab={tab} setTab={setTab} setScreen={setScreen} />
      </div>

      {/* Modal de registro da inspeção ABCCH — abre do kanban */}
      {genealogicoInspecaoId && (() => {
        const g = genealogicosRepro.find(x => x.id === genealogicoInspecaoId);
        if (!g) { setGenealogicoInspecaoId(null); return null; }
        return (
          <RegistroInspecaoModal
            genealogico={g}
            locaisRepro={locaisRepro}
            vetKmLocais={vetKmLocais}
            currentUser={currentUser}
            onCancel={() => setGenealogicoInspecaoId(null)}
            onSalvar={(patch) => {
              updateGenealogicoRepro(g.id, patch);
              setGenealogicoInspecaoId(null);
            }}
          />
        );
      })()}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// UI helpers locais
// ─────────────────────────────────────────────────────────────
const FormField = ({ label, children }) => (
  <div style={{ marginBottom: 12 }}>
    <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6, fontWeight: 700 }}>{label}</div>
    {children}
  </div>
);

const SearchBar = ({ value, onChange, placeholder = 'Buscar…' }) => (
  <div style={{
    display: 'flex', alignItems: 'center', gap: 10,
    background: 'var(--card)', border: '1px solid var(--line)',
    borderRadius: 12, padding: '9px 14px',
  }}>
    <Icon name="search" size={16} color="var(--ink-3)" />
    <input
      value={value} onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)' }}
    />
    {value && (
      <button onClick={() => onChange('')} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ink-3)', fontSize: 16, lineHeight: 1 }}>×</button>
    )}
  </div>
);

function Modal({ onClose, children }) {
  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
      // paddingBottom extra pra garantir que o modal não encosta na TabBar
      // (zIndex 200, altura ~76px) — botões ficam clicáveis mesmo quando
      // o conteúdo é alto e empurra até o fim.
      padding: '20px 20px 100px',
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: 'var(--bg)', borderRadius: 16, padding: 24, maxWidth: 440, width: '100%',
        maxHeight: '85vh', overflowY: 'auto',
      }}>{children}</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Espelho do Epona Stud no Haras (pedido da usuária, 17/11/2026).
// O Haras mostra a reprodução do Repro Team filtrada pelo local
// "Epona Stud": são os MESMOS registros (workspace 'repro'), sem cópia,
// então registrar de um lado aparece do outro. Cobranças, faturas, km e
// orçamentos ficam só no Repro Team. Registro novo feito pelo Haras sai
// em nome do Alexandre: as vets do haras são assalariadas e não entram
// na divisão da fatura do Repro.
// ─────────────────────────────────────────────────────────────
export const ehLocalEponaStud = (l) => norm(l?.nome || '').replace(/\s+/g, ' ').trim() === 'epona stud';

export function dadosEspelhoEponaStud({
  locaisRepro = [], cavalos = [], proprietarios = [], registrosReproducao = [],
  agendamentosRepro = [], avisosRepro = [], vetsExternos = [],
}) {
  const locais = (locaisRepro || []).filter(ehLocalEponaStud);
  const idsLocal = new Set(locais.map(l => l.id));
  const eguasTodas = (cavalos || []).filter(c => c.workspaceId === 'repro');
  // Mesmo critério do filtro "Local" do Repro Team: égua pelo local
  // padrão; registro e visita agendada pelo local onde foram feitos.
  const eguas = eguasTodas.filter(c => idsLocal.has(c.localId));
  const registros = (registrosReproducao || []).filter(r => r.workspaceId === 'repro' && idsLocal.has(r.localId));
  const agendamentos = (agendamentosRepro || []).filter(a => idsLocal.has(a.localId));
  const idsEguas = new Set(eguas.map(e => e.id));
  const idsRegistros = new Set(registros.map(r => r.id));
  const avisos = (avisosRepro || []).filter(a =>
    (a.eguaId && idsEguas.has(a.eguaId)) || (a.referenciaId && idsRegistros.has(a.referenciaId)));
  const vets = vetsExternos || [];
  const vetAlexandre = vets.find(v => v.ativo !== false && /alexandre/i.test(v.nome || ''))
    || vets.find(v => /alexandre/i.test(v.nome || '')) || null;
  return {
    locais, localId: locais[0]?.id || null,
    eguas, eguasTodas, registros, agendamentos, avisos,
    propTodos: (proprietarios || []).filter(p => p.workspaceId === 'repro'),
    vetAlexandre,
  };
}

// Gravações feitas pelo Haras: sempre no Repro Team, no local Epona Stud,
// e registro novo em nome do Alexandre. Editar não troca o vet de quem
// registrou (mesma regra do caderno).
function gravacoesDoEspelho(espelho, vetsExternos, { addRegistroReproducao, updateRegistroReproducao, addAgendamentoRepro }) {
  const alexandre = espelho.vetAlexandre;
  const ehVet = (id) => !!id && (vetsExternos || []).some(v => v.id === id);
  return {
    add: (reg) => addRegistroReproducao({
      ...reg,
      workspaceId: 'repro',
      localId: reg.localId || espelho.localId,
      vetId: alexandre?.id || (ehVet(reg.vetId) ? reg.vetId : null),
      autor: alexandre?.nome || reg.autor,
    }),
    update: (id, patch = {}) => {
      const p = { ...patch };
      if ('localId' in p && !p.localId) p.localId = espelho.localId;
      if ('vetId' in p && !ehVet(p.vetId)) p.vetId = alexandre?.id || null;
      return updateRegistroReproducao(id, p);
    },
    addAgendamento: (a) => addAgendamentoRepro({ ...a, localId: a.localId || espelho.localId }),
  };
}

function SemLocalEponaStud() {
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
      padding: '14px 16px', fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.5,
    }}>
      Não encontrei o local "Epona Stud" no Repro Team. Confira o nome em Repro Team → Cadastros → Locais.
    </div>
  );
}

// Kanban da reprodução do Epona Stud na Home do Haras.
export function KanbanReproEponaStud({
  espelho, vetsExternos = [], insumos = [],
  updateRegistroReproducao, updateAgendamentoRepro,
  onSelectEvento, onAbrir,
}) {
  return (
    <div style={{ padding: '20px 20px 0' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
        <h2 style={{ fontFamily: 'var(--serif)', fontSize: 18, fontWeight: 400, margin: 0, color: 'var(--ink)' }}>Reprodução · Epona Stud</h2>
        <button onClick={onAbrir} style={{ background: 'transparent', border: 'none', fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>Abrir</button>
      </div>
      {espelho.localId ? (
        <Planner
          registros={espelho.registros}
          eguasRepro={espelho.eguas}
          eguasReproLookup={espelho.eguasTodas}
          vetsExternos={vetsExternos}
          insumos={insumos}
          agendamentos={espelho.agendamentos}
          onSelectEvento={onSelectEvento}
          updateRegistroReproducao={updateRegistroReproducao}
          updateAgendamentoRepro={updateAgendamentoRepro}
        />
      ) : <SemLocalEponaStud />}
    </div>
  );
}

// Tela "Reprodução · Epona Stud" do Haras: avisos, caderno, kanban,
// embriões em acompanhamento e histórico da égua — tudo do Repro Team,
// só do local Epona Stud.
export function ReproEspelhoEponaStud({
  espelho, currentUser, vetsExternos = [], centraisRepro = [], insumos = [], servicos = [],
  addRegistroReproducao, updateRegistroReproducao, deleteRegistroReproducao,
  addAgendamentoRepro, updateAgendamentoRepro, deleteAgendamentoRepro,
  resolverAvisoRepro,
  eventoInicial = null, onConsumirEvento, onBack,
}) {
  const [sub, setSub] = useState('inicio'); // 'inicio' | 'caderno' | 'historico'
  const [preFill, setPreFill] = useState(null);
  const [historicoEguaId, setHistoricoEguaId] = useState('');
  const grava = gravacoesDoEspelho(espelho, vetsExternos, { addRegistroReproducao, updateRegistroReproducao, addAgendamentoRepro });

  const abrirEvento = (ev) => {
    if (!ev) return;
    setPreFill(preFillDoEvento(ev, { deleteAgendamentoRepro, localPadraoId: espelho.localId }));
    setSub('caderno');
  };
  // Card tocado no kanban da Home: já chega com o caderno aberto.
  useEffect(() => {
    if (!eventoInicial) return;
    abrirEvento(eventoInicial);
    if (onConsumirEvento) onConsumirEvento();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventoInicial]);

  const voltarParaInicio = () => { setSub('inicio'); setHistoricoEguaId(''); };
  const voltar = () => { if (sub !== 'inicio') voltarParaInicio(); else if (onBack) onBack(); };
  const nomeAlexandre = (espelho.vetAlexandre?.nome || 'Alexandre').split(' ')[0];
  const egHistorico = sub === 'historico' ? espelho.eguasTodas.find(e => e.id === historicoEguaId) : null;

  let content;
  if (!espelho.localId) {
    content = <div style={{ padding: '14px 20px 0' }}><SemLocalEponaStud /></div>;
  } else if (sub === 'caderno') {
    content = <ReproCaderno
      registrosRepro={espelho.registros}
      eguasRepro={espelho.eguas}
      eguasParaLookup={espelho.eguasTodas}
      propRepro={espelho.propTodos}
      propParaLookup={espelho.propTodos}
      locaisRepro={espelho.locais}
      centraisRepro={centraisRepro}
      vetsExternos={vetsExternos}
      currentUser={currentUser}
      servicos={servicos}
      insumos={insumos}
      preFill={preFill}
      onConsumirPreFill={() => setPreFill(null)}
      addRegistroReproducao={grava.add}
      updateRegistroReproducao={grava.update}
      deleteRegistroReproducao={deleteRegistroReproducao}
      agendamentos={espelho.agendamentos}
      addAgendamentoRepro={grava.addAgendamento}
      deleteAgendamentoRepro={deleteAgendamentoRepro}
    />;
  } else if (egHistorico) {
    content = <HistoricoEgua
      egua={egHistorico}
      registrosRepro={espelho.registros}
      vetsExternos={vetsExternos}
      locaisRepro={espelho.locais}
      propRepro={espelho.propTodos}
      onBack={voltarParaInicio}
      onOpenRegistro={(r) => { setPreFill({ editarRegistroId: r.id }); setSub('caderno'); }}
    />;
  } else {
    const avisosPend = filtrarAvisosParaMural(espelho.avisos, { currentUser, genealogicosRepro: [] });
    content = (
      <div style={{ padding: '14px 20px 0' }}>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.5, marginBottom: 12 }}>
          Mesmos registros do Epona Repro Team (local Epona Stud). Registros novos feitos aqui saem em nome de {nomeAlexandre}.
        </div>
        {avisosPend.length > 0 && (
          <MuralAvisos
            avisos={avisosPend}
            onResolver={(id) => resolverAvisoRepro && resolverAvisoRepro(id, currentUser?.id)}
            montarMensagemReserva={(aviso) => montarMensagemReservaReceptora(aviso, {
              registros: espelho.registros, cavalos: espelho.eguasTodas, proprietarios: espelho.propTodos,
            })}
          />
        )}
        <button onClick={() => { setPreFill(null); setSub('caderno'); }} style={{
          width: '100%', background: `linear-gradient(135deg, ${CORES_TAB_ATIVA}, #591e6a)`, color: '#fff',
          border: 'none', borderRadius: 16, padding: '18px 18px', cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left',
          marginBottom: 12, boxShadow: '0 8px 20px rgba(124,45,140,0.22)',
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12, background: 'rgba(255,255,255,0.18)',
            display: 'grid', placeItems: 'center', flexShrink: 0,
          }}>
            <Icon name="edit" size={22} color="#fff" />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 18 }}>Caderno de reprodução</div>
            <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>Nova IA / CE / CF / DG · agendar visita</div>
          </div>
          <span style={{ fontSize: 20, opacity: 0.85 }}>›</span>
        </button>
        <Planner
          registros={espelho.registros}
          eguasRepro={espelho.eguas}
          eguasReproLookup={espelho.eguasTodas}
          vetsExternos={vetsExternos}
          insumos={insumos}
          agendamentos={espelho.agendamentos}
          onSelectEvento={abrirEvento}
          updateRegistroReproducao={grava.update}
          updateAgendamentoRepro={updateAgendamentoRepro}
        />
        <PainelEmbrioesAcompanhamento
          registrosRepro={espelho.registros}
          eguasLookup={espelho.eguasTodas}
          centraisRepro={centraisRepro}
          updateRegistroReproducao={grava.update}
          onEditarRegistro={(id) => { setPreFill({ editarRegistroId: id }); setSub('caderno'); }}
        />
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: 90 }}>
      <div style={{
        padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 10,
        background: 'var(--bg)', borderBottom: '1px solid var(--line)',
      }}>
        <button onClick={voltar} style={{
          background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer',
          padding: '6px 8px 6px 0', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--sans)',
        }}>
          <Icon name="arrow-left" size={14} /> Voltar
        </button>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 14, color: 'var(--ink-2)', flex: 1, minWidth: 0 }}>
          Reprodução · Epona Stud
        </div>
        {espelho.eguas.length > 0 && (
          <select value={sub === 'historico' ? historicoEguaId : ''} onChange={e => {
            const v = e.target.value;
            if (v) { setHistoricoEguaId(v); setSub('historico'); }
          }} style={{
            padding: '6px 8px', borderRadius: 8, border: '1px solid var(--line)',
            background: 'var(--card)', fontSize: 11, color: 'var(--ink-2)', maxWidth: 140,
          }}>
            <option value="">Histórico da égua…</option>
            {[...espelho.eguas].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt')).map(e => (
              <option key={e.id} value={e.id}>{e.nome}</option>
            ))}
          </select>
        )}
      </div>
      {content}
    </div>
  );
}
