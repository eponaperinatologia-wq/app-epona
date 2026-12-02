// pedido-racao.jsx — Pedido de ração (Financeiro → Consumo).
//
// A pessoa informa quanto tem de cada ração e quando chega o próximo
// carregamento; o app calcula quanto pedir de cada uma para que, no dia
// da entrega, o estoque cubra um mês de consumo. O consumo diário vem da
// mesma função que a tela de Consumo usa (consumoDiarioCavaloLive), então
// os números das duas telas batem. O cálculo em si está em
// utils/pedidoRacao.js, testado isolado.
//
// Entra no consumo: a ração principal de cada cavalo presente (sempre em
// kg) e itens periódicos de categoria ração (convertidos para kg). Fica de
// fora a ração que o proprietário trouxe (Insumos de proprietários), que
// não é comprada pelo haras.

import React, { useMemo, useState, useEffect } from 'react';
import { TopBar, consumoDiarioCavaloLive } from './screens';
import { calcPedidoRacao, parseNumeroBR, paraKg, kgPorSacoDe, hojeIso, DIAS_MES } from './utils/pedidoRacao';

// Estoque e data de entrega ficam salvos neste aparelho. Cada estoque leva
// junto a data em que foi informado: um número antigo não pode passar por
// estoque de hoje (o consumo desde a contagem é descontado no cálculo).
const STORAGE_KEY = 'epona_pedido_racao_v1';
const lerSalvo = () => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; } catch { return {}; }
};
const salvar = (dados) => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(dados)); } catch { /* sem armazenamento: segue sem salvar */ }
};
const normalizarEstoques = (obj) => {
  const out = {};
  for (const [id, v] of Object.entries(obj && typeof obj === 'object' ? obj : {})) {
    out[id] = v && typeof v === 'object'
      ? { txt: String(v.txt ?? ''), data: typeof v.data === 'string' ? v.data : null }
      : { txt: String(v ?? ''), data: null };
  }
  return out;
};

const fmtNum = (n) => (Number(n) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const fmtData = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
const plural = (n, s, p) => (n === 1 ? s : p);

const cardStyle = {
  background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14,
  padding: '12px 14px', marginBottom: 10,
};
const rotulo = {
  fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase',
  letterSpacing: '0.06em', fontWeight: 700, marginBottom: 6,
};
const inputStyle = {
  width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)',
  background: 'var(--bg)', color: 'var(--ink)', fontSize: 15, fontFamily: 'var(--sans)',
  boxSizing: 'border-box',
};

// Uma linha da cadeia de cálculo.
const Linha = ({ label, valor, forte, cor, sub, subCor }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, padding: '5px 0', borderTop: '1px solid var(--line)' }}>
    <div style={{ fontSize: 12, color: forte ? 'var(--ink)' : 'var(--ink-2)', fontWeight: forte ? 700 : 400, minWidth: 0 }}>
      {label}
      {sub && <div style={{ fontSize: 10, color: subCor || cor || 'var(--ink-3)', fontWeight: 400, marginTop: 1 }}>{sub}</div>}
    </div>
    <div style={{ fontSize: forte ? 16 : 13, color: cor || 'var(--ink)', fontWeight: forte ? 700 : 500, whiteSpace: 'nowrap' }}>{valor}</div>
  </div>
);

export function PedidoRacaoScreen({ setScreen, cavalos = [], insumos = [] }) {
  const hoje = hojeIso();
  const salvo = useMemo(() => lerSalvo(), []);
  const [dataEntrega, setDataEntrega] = useState(typeof salvo.dataEntrega === 'string' ? salvo.dataEntrega : '');
  const [estoques, setEstoques] = useState(() => normalizarEstoques(salvo.estoques));

  useEffect(() => { salvar({ dataEntrega, estoques }); }, [dataEntrega, estoques]);

  const setEstoque = (id, txt) => setEstoques(prev => ({ ...prev, [id]: { txt, data: hoje } }));

  // Consumo diário de cada ração, em kg, a partir das mesmas linhas que a
  // tela de Consumo usa. A primeira linha com o insumo da ração principal é
  // a da ração principal (kg por definição); as demais de categoria ração
  // são periódicos, na unidade do insumo.
  const { racoes, soDoDono, semConversao } = useMemo(() => {
    const mapa = new Map();
    const naoConv = new Map();
    const pegar = (id, nome, ins) => {
      if (!mapa.has(id)) mapa.set(id, { insumoId: id, nome, ins, kgDia: 0, cavalos: new Set(), doDono: new Set() });
      return mapa.get(id);
    };
    for (const cav of cavalos) {
      if (cav.presente === false) continue;
      const doDono = new Set(cav.insumosDoDono || []);
      const racaoId = cav.nutricao?.racaoId;
      let principalVisto = false;
      for (const l of consumoDiarioCavaloLive(cav, insumos)) {
        const ins = insumos.find(i => i.id === l.insumoId);
        const ehPrincipal = !principalVisto && !!racaoId && l.insumoId === racaoId;
        if (ehPrincipal) principalVisto = true;
        if (!ehPrincipal && ins?.categoria !== 'racao') continue;
        const nome = ins?.nome || l.nome;
        const kg = ehPrincipal ? (Number(l.qtdDia) || 0) : paraKg(l.qtdDia, l.unidade);
        if (kg == null) { naoConv.set(nome, l.unidade); continue; }
        if (!(kg > 0)) continue;
        const r = pegar(l.insumoId, nome, ins);
        if (doDono.has(l.insumoId)) r.doDono.add(cav.id);
        else { r.kgDia += kg; r.cavalos.add(cav.id); }
      }
    }
    const todas = [...mapa.values()].map(r => ({ ...r, cavalos: r.cavalos.size, doDono: r.doDono.size }));
    return {
      racoes: todas.filter(r => r.kgDia > 0).sort((a, b) => b.kgDia - a.kgDia),
      soDoDono: todas.filter(r => !(r.kgDia > 0) && r.doDono > 0),
      semConversao: [...naoConv.entries()],
    };
  }, [cavalos, insumos]);

  const infoData = dataEntrega ? calcPedidoRacao({ kgDia: 0, estoqueHoje: 0, dataEntrega, hoje }) : null;
  const dataInvalida = !!infoData?.pendente;

  const linhas = racoes.map(r => {
    const e = estoques[r.insumoId] || { txt: '', data: null };
    const estoque = parseNumeroBR(e.txt);
    const dataEstoque = e.data || hoje;
    // Peso do saco vem do cadastro da ração (Insumos → Peso do saco).
    const kgSaco = kgPorSacoDe(r.ins);
    const emSacos = !!kgSaco;
    const calc = estoque == null ? null : calcPedidoRacao({ kgDia: r.kgDia, estoqueHoje: estoque, dataEstoque, dataEntrega, hoje, kgSaco: kgSaco || undefined });
    return { ...r, estoqueTxt: e.txt, estoque, dataEstoque, contadoAntes: dataEstoque !== hoje, kgSaco, emSacos, calc };
  });
  const prontas = linhas.filter(l => l.calc && !l.calc.pendente);
  const faltando = prontas.filter(l => l.calc.faltaAteEntrega > 0);

  const textoPedido = (l) => (l.emSacos
    ? `${l.calc.pedidoSacos} ${plural(l.calc.pedidoSacos, 'saco', 'sacos')} (${fmtNum(l.calc.pedidoSacos * l.kgSaco)} kg)`
    : `${fmtNum(l.calc.pedidoKgArred)} kg`);

  return (
    <div style={{ paddingBottom: 100 }}>
      <TopBar
        title="Pedido de ração"
        subtitle="Com base no consumo atual dos cavalos presentes"
        onBack={() => setScreen('consumo')}
      />

      <div style={{ padding: '12px 16px 0' }}>
        {/* Data de entrega */}
        <div style={cardStyle}>
          <div style={rotulo}>Previsão de chegada do carregamento</div>
          <input type="date" value={dataEntrega} onChange={e => setDataEntrega(e.target.value)} style={inputStyle} />
          <div style={{ fontSize: 11, marginTop: 6, color: (dataInvalida || infoData?.entregaNoPassado) ? '#b91c1c' : 'var(--ink-3)' }}>
            {!dataEntrega && 'Informe a data para calcular o pedido.'}
            {dataEntrega && dataInvalida && 'Data inválida — confira o dia, o mês e o ano.'}
            {dataEntrega && !dataInvalida && infoData.entregaNoPassado && 'Essa data já passou — confira a previsão de entrega.'}
            {dataEntrega && !dataInvalida && !infoData.entregaNoPassado && (infoData.diasAteEntrega === 0
              ? 'Entrega hoje.'
              : `Faltam ${infoData.diasAteEntrega} ${plural(infoData.diasAteEntrega, 'dia', 'dias')} para a entrega.`)}
          </div>
        </div>

        {/* Resumo do pedido */}
        {prontas.length > 0 && (
          <div style={{ ...cardStyle, background: 'linear-gradient(135deg, #3d6043, #2d4a32)', border: 'none', color: '#fff' }}>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>
              Pedido para {fmtData(dataEntrega)}
            </div>
            {prontas.map(l => (
              <div key={l.insumoId} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14, padding: '3px 0' }}>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{l.nome}</span>
                <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{l.calc.pedidoKg > 0 ? textoPedido(l) : 'não precisa'}</span>
              </div>
            ))}
            {prontas.length < linhas.length && (
              <div style={{ fontSize: 11, color: '#fde68a', marginTop: 6 }}>
                Falta informar o estoque de {linhas.length - prontas.length} {plural(linhas.length - prontas.length, 'ração', 'rações')} — o pedido delas não aparece aqui.
              </div>
            )}
          </div>
        )}

        {faltando.length > 0 && (
          <div style={{ ...cardStyle, background: '#fef2f2', border: '1px solid #fca5a5' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#991b1b', marginBottom: 4 }}>Vai faltar ração antes da entrega</div>
            {faltando.map(l => (
              <div key={l.insumoId} style={{ fontSize: 12, color: '#7f1d1d', padding: '2px 0' }}>
                {l.nome}: falta a partir de {fmtData(l.calc.dataAcaba)} — {fmtNum(l.calc.faltaAteEntrega)} kg até a entrega
              </div>
            ))}
          </div>
        )}

        {linhas.length === 0 && (
          <div style={{ ...cardStyle, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
            Nenhum cavalo presente tem ração cadastrada na nutrição.
          </div>
        )}

        {/* Uma ração por card */}
        {linhas.map(l => (
          <div key={l.insumoId} style={cardStyle}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)', overflowWrap: 'anywhere' }}>{l.nome}</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 10 }}>
              {l.cavalos} {plural(l.cavalos, 'cavalo', 'cavalos')} · {fmtNum(l.kgDia)} kg/dia · {fmtNum(l.kgDia * DIAS_MES)} kg/mês
              {l.doDono > 0 && ` · ${l.doDono} com ração do proprietário (fora do pedido)`}
            </div>

            <div style={rotulo}>
              {l.estoqueTxt && l.contadoAntes ? `Estoque (kg) — contado em ${fmtData(l.dataEstoque)}` : 'Estoque hoje (kg)'}
            </div>
            <input
              value={l.estoqueTxt}
              onChange={e => setEstoque(l.insumoId, e.target.value)}
              inputMode="decimal"
              placeholder="Ex.: 300"
              style={inputStyle}
            />
            {l.estoqueTxt && l.estoque == null && (
              <div style={{ fontSize: 11, color: '#b91c1c', marginTop: 4 }}>Número inválido.</div>
            )}
            {l.emSacos && l.estoque != null && l.estoque > 0 && (
              <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 4 }}>
                ≈ {fmtNum(l.estoque / l.kgSaco)} sacos de {fmtNum(l.kgSaco)} kg
              </div>
            )}

            {!l.emSacos && (
              <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 4 }}>
                Para ver o pedido em sacos, cadastre o peso do saco desta ração em Cadastros → Insumos.
              </div>
            )}

            {l.calc == null && !l.estoqueTxt && (
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 8 }}>Informe o estoque para calcular o pedido.</div>
            )}
            {l.calc?.pendente === 'data' && (
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 8 }}>
                {dataInvalida ? 'Corrija a data de entrega para calcular o pedido.' : 'Informe a data de entrega para calcular o pedido.'}
              </div>
            )}

            {l.calc && !l.calc.pendente && (
              <div style={{ marginTop: 10 }}>
                <Linha
                  label={l.contadoAntes ? `Estoque em ${fmtData(l.dataEstoque)}` : 'Estoque hoje'}
                  valor={`${fmtNum(l.calc.estoque)} kg`}
                  sub={l.contadoAntes
                    ? `Contado há ${l.calc.diasDesdeContagem} ${plural(l.calc.diasDesdeContagem, 'dia', 'dias')}: o consumo desde então já foi descontado. Recontar deixa o pedido mais preciso.`
                    : undefined}
                  subCor="#b45309"
                />
                <Linha
                  label={`Uso até a entrega (${l.calc.diasAteEntrega} ${plural(l.calc.diasAteEntrega, 'dia', 'dias')})`}
                  valor={`− ${fmtNum(l.calc.usoAteEntrega)} kg`}
                />
                <Linha
                  label="Estoque no dia da entrega"
                  valor={`${fmtNum(l.calc.estoqueNaEntrega)} kg`}
                  cor={l.calc.faltaAteEntrega > 0 ? '#b91c1c' : undefined}
                  sub={l.calc.faltaAteEntrega > 0 ? `Acaba antes: falta a partir de ${fmtData(l.calc.dataAcaba)}` : undefined}
                />
                <Linha label={`Uso do mês (${DIAS_MES} dias)`} valor={`${fmtNum(l.calc.usoMes)} kg`} />
                <Linha
                  label="Pedido"
                  forte
                  valor={l.calc.pedidoKg > 0 ? textoPedido(l) : 'não precisa'}
                  cor={l.calc.pedidoKg > 0 ? 'var(--accent)' : 'var(--ink-3)'}
                  sub={l.calc.pedidoKg > 0 && l.emSacos
                    ? `${fmtNum(l.calc.pedidoKg)} kg arredondados para sacos inteiros de ${fmtNum(l.kgSaco)} kg`
                    : 'Uso do mês − estoque no dia da entrega'}
                />
              </div>
            )}
          </div>
        ))}

        {(soDoDono.length > 0 || semConversao.length > 0) && (
          <div style={{ ...cardStyle, background: 'var(--bg)', fontSize: 11, color: 'var(--ink-2)', lineHeight: 1.5 }}>
            {soDoDono.map(r => (
              <div key={r.insumoId}>{r.nome}: só cavalos com ração trazida pelo proprietário — não entra no pedido.</div>
            ))}
            {semConversao.map(([nome, unidade]) => (
              <div key={nome}>{nome}: item periódico em "{unidade}" não pode ser convertido para kg — não entra no pedido.</div>
            ))}
          </div>
        )}

        {linhas.length > 0 && (
          <div style={{ fontSize: 10, color: 'var(--ink-3)', lineHeight: 1.5, padding: '2px 4px 0' }}>
            O uso do mês é o consumo diário × {DIAS_MES}, a mesma base do período "Mês" da tela de Consumo.
            O estoque e a data ficam salvos neste aparelho.
          </div>
        )}
      </div>
    </div>
  );
}

export default PedidoRacaoScreen;
