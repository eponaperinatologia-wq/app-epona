// custos-fixos.jsx — Custos fixos médios do haras e rateio do custo operacional
//
// Custos Fixos é uma lista de custos MÉDIOS por mês (energia, internet,
// contabilidade, diesel, manutenção…), cadastrada uma vez e editada quando
// precisar — sem mês, vencimento ou controle de pagamento. Junto com os
// salários e encargos do cadastro de funcionários, ela forma a base do
// rateio do custo operacional cobrado dos cavalos "pagar o custo".
// Regras e gravação em src/utils/custoOperacional.js.
import React, { useState, useMemo, useEffect } from 'react';
import { Icon } from './icons';
import {
  CATEGORIAS_ITEM, categoriaItem, baseRateioMes, salariosDoCadastro, aplicarMudanca,
  versaoVigente, normalizarConfig, ultimaVersao, rotuloMes, chaveMes, totalVersao,
  totaisDoDetalhe, totaisIguais, divergenciaSalarios, parseValorBR, itensRateaveis, somaItens,
} from './utils/custoOperacional';
import { divisorRateioMes } from './screens';

const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

const formatBRL = (v) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
const formatBRLMilhar = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDivisor = (n) => (Number(n) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const novoIdItem = () => 'ci_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);

const inputSt = {
  width: '100%', padding: '10px 12px', borderRadius: 10,
  border: '1px solid var(--line)', background: 'var(--card)',
  fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)',
  outline: 'none', boxSizing: 'border-box',
};
const cardSt = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '12px 14px', marginBottom: 14 };
const tituloSecaoSt = { fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 };
const avisoSt = (cor) => ({
  background: cor === 'vermelho' ? '#fef2f2' : '#fffbeb',
  border: `1px solid ${cor === 'vermelho' ? '#fca5a5' : '#fcd34d'}`,
  borderRadius: 12, padding: '10px 12px', marginBottom: 12,
  fontSize: 12, lineHeight: 1.5, color: cor === 'vermelho' ? '#991b1b' : '#92400e',
});
const botaoAvisoSt = (cor) => ({
  marginTop: 8, background: cor === 'vermelho' ? '#991b1b' : '#f59e0b', border: 'none', borderRadius: 8,
  padding: '7px 12px', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)',
});

// Formulário de um custo médio (novo ou editando).
function ItemForm({ inicial, onSave, onCancel, salvando }) {
  const [categoria, setCategoria] = useState(inicial?.categoria || 'energia');
  const [descricao, setDescricao] = useState(inicial?.descricao || '');
  const [valorTxt, setValorTxt] = useState(inicial ? String(inicial.valor).replace('.', ',') : '');
  const valor = parseValorBR(valorTxt);
  const valorOk = Number.isFinite(valor) && valor > 0;
  const invalido = !!valorTxt.trim() && !Number.isFinite(valor);
  const cat = categoriaItem(categoria);
  const canSave = valorOk && !salvando;

  return (
    <div style={{ background: 'var(--soft)', borderRadius: 12, padding: 14, margin: '8px 0 4px' }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)', marginBottom: 12 }}>{inicial ? 'Editar custo' : 'Novo custo'}</div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 5 }}>Categoria</div>
        <select value={categoria} onChange={e => setCategoria(e.target.value)} style={inputSt}>
          {CATEGORIAS_ITEM.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        {cat.hint && <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 4, fontStyle: 'italic' }}>{cat.hint}</div>}
      </div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 5 }}>Descrição (opcional)</div>
        <input value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Ex.: conta de luz, manutenção do trator…" style={inputSt} />
      </div>

      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginBottom: 5 }}>Valor médio por mês (R$)</div>
        <input type="text" inputMode="decimal" value={valorTxt} onChange={e => setValorTxt(e.target.value)} placeholder="0,00"
          style={{ ...inputSt, borderColor: invalido ? '#dc2626' : 'var(--line)' }} />
        <div style={{ fontSize: 11, marginTop: 4, color: invalido ? '#dc2626' : 'var(--ink-3)' }}>
          {!valorTxt.trim() ? 'Uma média: não precisa ser exato.' : invalido ? 'Valor inválido. Use só números, por exemplo 1.500,00.' : `= ${formatBRLMilhar(valor)} por mês`}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={onCancel} style={{ flex: 1, padding: 12, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', fontSize: 14, fontFamily: 'var(--sans)' }}>Cancelar</button>
        <button disabled={!canSave} onClick={() => onSave({ categoria, descricao: descricao.trim(), valor })} style={{ flex: 2, padding: 12, borderRadius: 10, border: 'none', background: canSave ? 'var(--accent)' : 'var(--soft)', color: canSave ? '#fff' : 'var(--ink-3)', fontSize: 14, fontWeight: 700, fontFamily: 'var(--sans)' }}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
}

export function CustosFixosScreen({ custosFixos = [], funcionarios = [], cavalos = [], movimentacoes = [], totaisCopia = null, detalheCO = null, aplicarValorFixo = null, recarregarValorFixo = null, custoOperacionalErro = false, onBack }) {
  const hoje = new Date();
  const mesAtual = chaveMes(hoje.getFullYear(), hoje.getMonth() + 1);
  const mesLabel = `${MESES[hoje.getMonth()]} ${hoje.getFullYear()}`;
  const [editando, setEditando] = useState(null); // null | 'novo' | item
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  // Até a releitura terminar, a lista poderia estar desatualizada.
  const [carregando, setCarregando] = useState(!!recarregarValorFixo);
  const [verLista, setVerLista] = useState(false);
  const [verHistorico, setVerHistorico] = useState(false);

  // Relê do banco ao abrir: lista, totais e cadastro de funcionários
  // (outro aparelho pode ter mudado algo; funcionários não têm realtime).
  useEffect(() => {
    let vivo = true;
    if (recarregarValorFixo) {
      Promise.resolve(recarregarValorFixo()).finally(() => { if (vivo) setCarregando(false); });
    }
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mesmo divisor da fatura: cavalos do haras ponderados pelos dias de
  // presença no mês (até hoje); potro ao pé não conta.
  const divisor = divisorRateioMes(cavalos, { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 }, movimentacoes);

  const cadastro = useMemo(() => salariosDoCadastro(funcionarios), [funcionarios]);
  const detalhe = normalizarConfig(detalheCO);
  const configurado = detalhe.versoes.length > 0;
  const totaisFatura = totaisDoDetalhe(detalhe);
  const base = baseRateioMes(custosFixos, mesAtual, totaisFatura);
  const vigente = versaoVigente(detalhe, mesAtual);
  const ultima = ultimaVersao(detalhe);
  const itens = ultima?.itens || [];
  const incluirEncargos = ultima ? ultima.incluirEncargos : true;
  const salariosMostrados = ultima ? ultima.salarios : cadastro.salarios;
  const encargosMostrados = ultima ? ultima.encargos : cadastro.encargos;
  const divergencia = divergenciaSalarios(ultima, cadastro);
  const pendente = !!detalheCO && !custoOperacionalErro && !totaisIguais(totaisFatura, totaisCopia);
  const porCavalo = divisor > 0 ? base.total / divisor : 0;
  const somaRateio = somaItens(itensRateaveis(ultima));
  const somaFora = somaItens(itens) - somaRateio;
  const podeEditar = !!aplicarValorFixo && !carregando && !salvando;
  const comSalario = funcionarios.filter(f => Number(f.salarioBase) > 0);
  const semEncargos = cadastro.semEncargos || [];

  // Toda mudança lê a lista que está no banco, aplica a mudança e grava
  // como valor do mês atual, com os salários e encargos do cadastro.
  const salvarMudanca = async (mudar) => {
    if (!aplicarValorFixo) return false;
    setSalvando(true);
    setErro('');
    try {
      const r = await aplicarValorFixo(d => aplicarMudanca(d, mudar, { mesAtual, cadastro }));
      if (!r?.ok) setErro(r?.erro || 'Não consegui salvar.');
      return !!(r?.ok || r?.parcial);
    } finally {
      setSalvando(false);
    }
  };
  const salvarItem = async (dados) => {
    const id = editando && editando !== 'novo' ? editando.id : null;
    const ok = await salvarMudanca(v => ({
      ...v,
      itens: id ? v.itens.map(i => (i.id === id ? { ...i, ...dados } : i)) : [...v.itens, { id: novoIdItem(), ...dados }],
    }));
    if (ok) setEditando(null);
  };
  const excluirItem = (item) => {
    if (!window.confirm(`Excluir "${item.descricao || categoriaItem(item.categoria).nome}" da lista de custos?`)) return;
    salvarMudanca(v => ({ ...v, itens: v.itens.filter(i => i.id !== item.id) }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--line)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {onBack && <button onClick={onBack} style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 22, padding: 0, cursor: 'pointer', lineHeight: 1 }}>‹</button>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 20, color: 'var(--ink)' }}>Custos Fixos</div>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>Média mensal de cada custo · cadastre uma vez e edite quando precisar</div>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 20px 90px' }}>
        {/* Rateio do custo operacional */}
        <div style={{ background: 'linear-gradient(135deg, #3d6043, #2d4a32)', borderRadius: 14, padding: 16, marginBottom: 12, color: '#fff' }}>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>Rateio do custo operacional · {mesLabel}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            <div style={{ fontSize: 28, fontFamily: 'var(--serif)', fontWeight: 400 }}>{formatBRL(porCavalo)}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>por cavalo/mês</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 10px', fontSize: 11, color: 'rgba(255,255,255,0.95)', marginBottom: 6, lineHeight: 1.6 }}>
            {base.fixo && vigente ? (
              <>
                <div>Salários dos funcionários: <strong>{formatBRL(vigente.salarios)}</strong></div>
                {vigente.incluirEncargos && <div>+ Encargos (FGTS, férias, 13º, INSS): <strong>{formatBRL(vigente.encargos)}</strong></div>}
                <div>+ Custos da lista que entram no rateio: <strong>{formatBRL(somaItens(itensRateaveis(vigente)))}</strong></div>
              </>
            ) : (
              <div>Ainda sem custos médios cadastrados: este mês usa as saídas lançadas ({formatBRL(base.total)}).</div>
            )}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.2)', marginTop: 4, paddingTop: 4 }}>= <strong>{formatBRL(base.total)}</strong> ÷ {fmtDivisor(divisor)} cavalos</div>
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5 }}>
            Cobrado só dos cavalos marcados "pagar o custo", proporcional aos dias no haras. Cavalos contados pelos dias no haras até hoje; potro ao pé não conta.
          </div>
        </div>

        {custoOperacionalErro && (
          <div style={avisoSt('vermelho')}>
            Não consegui conferir a cópia usada no app dos proprietários. As faturas daqui não dependem dela.
            {recarregarValorFixo && <div><button onClick={() => recarregarValorFixo()} style={botaoAvisoSt('vermelho')}>Tentar de novo</button></div>}
          </div>
        )}
        {erro && <div style={avisoSt('vermelho')}>{erro}</div>}
        {pendente && aplicarValorFixo && (
          <div style={avisoSt('amarelo')}>
            A última mudança ainda não chegou ao app dos proprietários (a estimativa deles fica com o valor anterior). As faturas daqui já usam o valor novo.
            <div><button disabled={!podeEditar} onClick={() => salvarMudanca(v => v)} style={botaoAvisoSt('amarelo')}>Enviar de novo</button></div>
          </div>
        )}
        {divergencia && aplicarValorFixo && (
          <div style={avisoSt('amarelo')}>
            {divergencia.salarios
              ? <>Os salários do cadastro de funcionários ({formatBRL(cadastro.salarios)}) estão diferentes dos usados no rateio ({formatBRL(ultima.salarios)}).</>
              : <>A provisão de encargos do cadastro ({formatBRL(cadastro.encargos)}) está diferente da usada no rateio ({formatBRL(ultima.encargos)}).</>}
            {' '}O rateio continua com o valor anterior até você atualizar.
            <div><button disabled={!podeEditar} onClick={() => salvarMudanca(v => v)} style={botaoAvisoSt('amarelo')}>Atualizar com o cadastro</button></div>
          </div>
        )}

        {/* Equipe */}
        <div style={cardSt}>
          <div style={tituloSecaoSt}>Equipe</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <div style={{ fontSize: 13, color: 'var(--ink)' }}>Salários dos funcionários</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{formatBRL(salariosMostrados)}</div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 4, lineHeight: 1.5 }}>
            {cadastro.n > 0
              ? <>Do cadastro de funcionários ({cadastro.n} com salário). Para mudar, edite o salário em Cadastros → Funcionários. <button onClick={() => setVerLista(v => !v)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent)', fontSize: 11, cursor: 'pointer', fontFamily: 'var(--sans)' }}>{verLista ? 'Ocultar' : 'Ver quem'}</button></>
              : <span style={{ color: '#b45309' }}>Nenhum funcionário com salário no cadastro. Preencha o salário em Cadastros → Funcionários.</span>}
          </div>
          {verLista && comSalario.length > 0 && (
            <div style={{ marginTop: 6, borderTop: '1px dashed var(--line)', paddingTop: 6 }}>
              {comSalario.map(f => {
                const pct = Number(f.encargosPct) || 0;
                return (
                  <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, color: 'var(--ink-2)', padding: '2px 0' }}>
                    <span>{f.nome}</span>
                    <span style={{ textAlign: 'right' }}>{formatBRL(f.salarioBase)} · encargos {pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</span>
                  </div>
                );
              })}
            </div>
          )}
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 10, cursor: podeEditar ? 'pointer' : 'default' }}>
            <input type="checkbox" checked={incluirEncargos} disabled={!podeEditar}
              onChange={e => { const marcado = e.target.checked; salvarMudanca(v => ({ ...v, incluirEncargos: marcado })); }}
              style={{ width: 18, height: 18, marginTop: 1, cursor: 'pointer', flexShrink: 0 }} />
            <span style={{ fontSize: 12, color: 'var(--ink)', lineHeight: 1.4 }}>
              Somar encargos (FGTS, férias + 1/3, 13º e INSS patronal): <strong>+ {formatBRL(encargosMostrados)}</strong>
              <span style={{ display: 'block', fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>Pelo % de encargos do cadastro de cada funcionário (padrão CLT: 47,44% do salário).</span>
            </span>
          </label>
          {incluirEncargos && semEncargos.length > 0 && (
            <div style={{ ...avisoSt('amarelo'), marginTop: 8, marginBottom: 0, fontSize: 11, padding: '6px 8px', borderRadius: 8 }}>
              {semEncargos.length === 1 ? 'Está' : 'Estão'} com 0% de encargos no cadastro e {semEncargos.length === 1 ? 'entra' : 'entram'} sem encargos: <strong>{semEncargos.map(f => f.nome || 'sem nome').join(', ')}</strong>. Ajuste o % em Cadastros → Funcionários{configurado ? ' e toque em "Atualizar com o cadastro"' : ''}.
            </div>
          )}
        </div>

        {/* Custos médios */}
        <div style={cardSt}>
          <div style={tituloSecaoSt}>Custos médios por mês</div>
          {itens.length === 0 && editando !== 'novo' && (
            <div style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.5, marginBottom: 8 }}>
              Nenhum custo cadastrado. Adicione a média de energia, internet, contabilidade, diesel, manutenção…
            </div>
          )}
          {itens.map(item => {
            const cat = categoriaItem(item.categoria);
            if (editando && editando !== 'novo' && editando.id === item.id) {
              return <ItemForm key={item.id} inicial={item} salvando={salvando} onSave={salvarItem} onCancel={() => setEditando(null)} />;
            }
            return (
              <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{cat.nome}</div>
                  {(item.descricao || !cat.rateavel) && (
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>
                      {item.descricao}{item.descricao && !cat.rateavel ? ' · ' : ''}{!cat.rateavel ? 'não entra no rateio' : ''}
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{formatBRL(item.valor)}</div>
                {aplicarValorFixo && (
                  <>
                    <button disabled={!podeEditar} onClick={() => { setErro(''); setEditando(item); }} style={{ background: 'var(--soft)', border: '1px solid var(--line)', borderRadius: 6, padding: '4px 8px', fontSize: 11, cursor: 'pointer', fontFamily: 'var(--sans)', flexShrink: 0 }}>Editar</button>
                    <button disabled={!podeEditar} onClick={() => excluirItem(item)} title="Excluir" style={{ background: '#fef2f2', border: 'none', borderRadius: 6, padding: '6px 7px', cursor: 'pointer', flexShrink: 0 }}><Icon name="x" size={10} color="#dc2626" /></button>
                  </>
                )}
              </div>
            );
          })}
          {itens.length > 0 && (
            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8, marginTop: 2, fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>Entram no rateio</span><strong>{formatBRL(somaRateio)}</strong></div>
              {somaFora > 0.004 && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>Fora do rateio (já cobrados no consumo)</span><strong>{formatBRL(somaFora)}</strong></div>}
            </div>
          )}
          {editando === 'novo' && <ItemForm salvando={salvando} onSave={salvarItem} onCancel={() => setEditando(null)} />}
          {aplicarValorFixo && editando !== 'novo' && (
            <button disabled={!podeEditar} onClick={() => { setErro(''); setEditando('novo'); }} style={{ marginTop: 10, width: '100%', background: 'var(--accent-soft)', border: '1px dashed var(--accent)', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: 'var(--accent)', cursor: podeEditar ? 'pointer' : 'default', fontFamily: 'var(--sans)', fontWeight: 600 }}>
              {carregando ? 'Carregando…' : '+ Adicionar custo'}
            </button>
          )}
        </div>

        <div style={{ fontSize: 11, color: 'var(--ink-3)', lineHeight: 1.6, marginBottom: 12 }}>
          Total por mês (equipe + lista): <strong>{formatBRL(salariosMostrados + (incluirEncargos ? encargosMostrados : 0) + somaItens(itens))}</strong>.
          {' '}Cada mudança vale a partir de {mesLabel}; meses anteriores continuam com o valor que tinham, e faturas já fechadas não mudam.
        </div>

        {configurado && (
          <div style={{ marginBottom: 12 }}>
            <button onClick={() => setVerHistorico(v => !v)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent)', fontSize: 12, cursor: 'pointer', fontFamily: 'var(--sans)' }}>
              {verHistorico ? 'Ocultar histórico do rateio' : 'Ver histórico do rateio'}
            </button>
            {verHistorico && (
              <div style={{ ...cardSt, marginTop: 8 }}>
                {[...detalhe.versoes].reverse().map(v => (
                  <div key={v.desde} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--ink-2)', padding: '4px 0' }}>
                    <span>Desde {rotuloMes(v.desde)}{vigente && v.desde === vigente.desde ? ' · vale agora' : ''}</span>
                    <strong style={{ whiteSpace: 'nowrap' }}>{formatBRL(totalVersao(v))}/mês</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
