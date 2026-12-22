// Cobranças da reprodução e do parto no HARAS.
//
// O caderno reprodutivo (mesma UI do Epona Repro Team) grava em
// reproducao_registros, que a fatura do haras NÃO lê. Para cobrar, cada
// registro do caderno gera:
//   - 1 registro de insumo (tabela registros) por insumo usado;
//   - 1 procedimento com a taxa do haras para IA e Coleta de Embrião (CE).
// Os ids carregam o id do registro do caderno como prefixo, para que editar
// ou excluir o registro remova as cobranças anteriores (sem duplicar).

// Taxas cobradas pelo haras por procedimento (fora os insumos).
export const TAXA_REPRO_HARAS = {
  inseminacao_artificial: { servicoId: '__repro_haras_ia__', nome: 'Inseminação artificial', valor: 250 },
  transferencia_embriao:  { servicoId: '__repro_haras_ce__', nome: 'Coleta de embrião', valor: 250 },
};

// Nome dos serviços "internos" (sem cadastro no catálogo) para a fatura.
export const NOMES_SERVICOS_INTERNOS = {
  __repro_haras_ia__: 'Inseminação artificial',
  __repro_haras_ce__: 'Coleta de embrião',
  __exames_lab__: 'Exames laboratoriais',
  __assistencia_parto__: 'Assistência ao parto',
};

// Assistência ao parto é cobrada como PROCEDIMENTO (aparece em
// "Procedimentos" na fatura); antes saía como insumo avulso. O preço segue
// vindo do insumo "Assistência ao Parto" do catálogo. No parto, ela é o item
// base, fixo (id 'iu_base'), e guarda o id do procedimento em procedimentoId.
export const SERVICO_ASSISTENCIA_PARTO = '__assistencia_parto__';
export const PREFIXO_PROC_PARTO = 'pparto_';
// Insumo da assistência no catálogo: mesmo critério do registro de parto.
export const ehInsumoAssistenciaParto = (ins) => !!ins && (ins.nome === 'Assistência ao Parto' || ins.id === 'im8');
export const acharInsumoAssistencia = (insumos = []) =>
  (insumos || []).find(i => i.nome === 'Assistência ao Parto') || (insumos || []).find(i => i.id === 'im8') || null;
// Item do parto que é assistência: o item base fixo, ou qualquer item com o
// insumo da assistência (ex.: adicionado à mão na aba Insumos do parto).
export const ehItemAssistenciaParto = (u, insumos = []) => !!u && (
  (u.id === 'iu_base' && !!u.fixo)
  || ehInsumoAssistenciaParto((insumos || []).find(i => i.id === u.insumoId))
);
// Ids determinísticos dos procedimentos criados pela rotina, por item.
export const idProcConvertido = (partoId, itemId) => `${PREFIXO_PROC_PARTO}cv_${partoId}_${itemId}`;
export const idProcPendente = (partoId, itemId) => `${PREFIXO_PROC_PARTO}bf_${partoId}_${itemId}`;
// Registro que a rotina (versão antiga) cria para um item do parto.
export const idRegPendente = (partoId, itemId) => `r_parto_bf_${partoId}_${itemId}`;

// Custo da assistência para o haras (tela "Nossos custos"): o custo do
// insumo da assistência, como era quando ela entrava como insumo — não o
// preço de venda gravado no procedimento.
// Com a quantidade do item do parto: quantidade × valor de compra atual,
// como era quando a assistência entrava como insumo. Sem ela, proporção
// compra/venda aplicada ao valor cobrado (vale para fração; aproxima se o
// preço mudou depois).
export function custoAssistenciaParto(proc, insumos = [], qtd = null) {
  const ins = acharInsumoAssistencia(insumos);
  const total = Number(proc?.total) || 0;
  if (!ins) return total;
  const venda = Number(ins.valorVenda) || 0;
  const compra = Number(ins.valorCompra ?? ins.valorVenda ?? 0) || 0;
  if (Number(qtd) > 0) return Number(qtd) * compra;
  if (venda <= 0) return total;
  return total * (compra / venda);
}
// Quantidade da assistência: a do item do parto que aponta para o
// procedimento (null se não achar).
export function qtdAssistenciaDoProcedimento(proc, partos = []) {
  for (const pt of partos || []) {
    for (const u of pt?.insumosUsados || []) {
      if (u && u.procedimentoId === proc?.id && Number(u.qtd) > 0) return Number(u.qtd);
    }
  }
  return null;
}

// Apaga os registros de assistência que viraram procedimento. Cada
// registro espera só a gravação do procedimento que o substitui
// (aposGravar); se ele já existia no banco (aposGravar vazio), apaga na
// hora. Se a gravação falhar, o registro fica: a cobrança continua como
// insumo e a próxima carga tenta converter de novo — nunca some, e uma
// falha em outro procedimento do lote não trava esta remoção.
// insercoes: Map(idProcedimento → Promise<boolean>), false = não gravou.
export function aplicarRemocoes(remocoes, insercoes, apagar) {
  return Promise.all((remocoes || []).map(({ registroId, aposGravar }) => {
    if (!aposGravar) { apagar(registroId); return Promise.resolve(true); }
    const gravacao = insercoes && insercoes.get(aposGravar);
    if (!gravacao) return Promise.resolve(false);
    return Promise.resolve(gravacao).then(ok => {
      if (ok === false) return false;
      apagar(registroId);
      return true;
    }, () => false);
  }));
}
export function procAssistenciaParto({ id, eguaId, data, hora = '', valor }) {
  const v = Math.max(0, Number(valor) || 0);
  return {
    id, cavaloId: eguaId, servicoId: SERVICO_ASSISTENCIA_PARTO,
    valorServico: v, total: v, descartaveisObrigatorios: [], insumosAdicionais: [],
    // Nota vazia: a Veterinária mostra "Nome — nota", e o nome já diz tudo.
    data, hora, nota: '',
  };
}

export const prefixoInsumosRepro = (regId) => `rrh_${regId}_`;
export const prefixoProcRepro = (regId) => `rrhp_${regId}_`;

// Monta as cobranças de um registro do caderno (haras). `sufixo` diferencia
// lançamentos sucessivos do mesmo registro (edições); no lançamento de
// pendências usa-se um sufixo fixo para ser idempotente.
export function montarCobrancasRepro(reg, sufixo, usuario = '') {
  const registros = [];
  const procedimentos = [];
  if (!reg?.id || !reg.eguaId || !reg.data) return { registros, procedimentos };
  const hora = new Date().toTimeString().slice(0, 5);
  (reg.insumosUsados || [])
    .filter(u => u?.insumoId && Number(u.qtd) > 0)
    .forEach((u, i) => {
      registros.push({
        id: `${prefixoInsumosRepro(reg.id)}${sufixo}_${i}`,
        cavaloId: reg.eguaId, insumoId: u.insumoId, qtd: Number(u.qtd),
        hora, usuario: reg.autor || usuario, isAuto: false, data: reg.data,
      });
    });
  const taxa = TAXA_REPRO_HARAS[reg.tipo];
  if (taxa) {
    procedimentos.push({
      id: `${prefixoProcRepro(reg.id)}${sufixo}`,
      cavaloId: reg.eguaId, servicoId: taxa.servicoId,
      valorServico: taxa.valor, total: taxa.valor,
      descartaveisObrigatorios: [], insumosAdicionais: [],
      motoboy: { ativo: false, valor: 0, nome: '' },
      laboratorio: '', tubosSelecionados: [], examesSelecionados: [],
      hora, data: reg.data, nota: `Reprodução: ${taxa.nome}`,
    });
  }
  return { registros, procedimentos };
}

// Cobranças que faltam lançar a partir de `desde` (YYYY-MM-DD):
//  - registros do caderno do haras sem nenhuma cobrança lançada;
//  - insumos de parto sem registroId (antes eram só anotados no parto).
// Ids fixos (sufixo "bf") → rodar de novo não duplica.
export function cobrancasPendentes({ registrosReproducao = [], partos = [], registros = [], procedimentos = [], insumos = [], idsCavalosRepro = new Set(), desde }) {
  const novosRegistros = [];
  const novosProcedimentos = [];
  const partosPatch = [];
  // Registros a apagar: assistências ao parto que a versão antiga lançou
  // como insumo e agora viram procedimento. aposGravar = id do procedimento
  // criado nesta execução que precisa estar gravado antes de apagar.
  const remocoes = [];
  const remover = (id, aposGravar = null) => {
    const k = String(id);
    const ja = remocoes.find(r => r.registroId === k);
    if (!ja) remocoes.push({ registroId: k, aposGravar });
    else if (!aposGravar) ja.aposGravar = null;
  };
  const regPorId = new Map(registros.map(r => [String(r.id), r]));
  const idsReg = new Set(registros.map(r => String(r.id)));
  const idsProc = new Set(procedimentos.map(p => String(p.id)));
  const temPrefixo = (ids, pref) => { for (const id of ids) if (id.startsWith(pref)) return true; return false; };

  for (const reg of registrosReproducao) {
    if ((reg.workspaceId || 'haras') === 'repro') continue;
    if (idsCavalosRepro.has(reg.eguaId)) continue;
    if (!reg.data || reg.data < desde) continue;
    const { registros: rs, procedimentos: ps } = montarCobrancasRepro(reg, 'bf');
    if (rs.length && !temPrefixo(idsReg, prefixoInsumosRepro(reg.id))) novosRegistros.push(...rs);
    if (ps.length && !temPrefixo(idsProc, prefixoProcRepro(reg.id))) novosProcedimentos.push(...ps);
  }

  // Assistência ao parto (item base ou adicionada à mão). Três casos:
  //  1. procedimento já existe → qualquer registro de assistência que sobrou
  //     para o item é duplicata (ex.: criado por uma aba com a versão antiga
  //     do app) e sai;
  //  2. ainda há registro cobrando → vira procedimento, com o mesmo valor
  //     que a fatura mostrava (preço atual do insumo × qtd);
  //  3. nada cobrando → só lança se o item nunca foi cobrado. Se tinha
  //     cobrança e ela foi removida, não recria.
  // O item sempre fica com registroId preenchido (o do registro antigo ou o
  // id do procedimento, como marca): a versão anterior desta rotina, numa
  // aba aberta antes da atualização, pula item com registroId — sem isso,
  // ela recriaria a assistência como insumo e cobraria duas vezes.
  const resolverAssistencia = (pt, u) => {
    const candidatos = [u.registroId, u.registroIdConvertido, idRegPendente(pt.id, u.id)].filter(Boolean).map(String);
    const vivos = [...new Set(candidatos)].map(id => regPorId.get(id))
      .filter(r => r && r.insumoId === u.insumoId && r.cavaloId === pt.eguaId);
    // Procedimento do item já existe (o apontado no item ou um dos ids
    // fixos que a rotina cria — ex.: o item foi regravado por uma aba
    // desatualizada sem procedimentoId) → caso 1, sem criar outro.
    const existente = [u.procedimentoId, idProcPendente(pt.id, u.id), idProcConvertido(pt.id, u.id)]
      .find(id => id && idsProc.has(String(id)));
    if (existente) {
      vivos.forEach(r => remover(r.id));
      if (u.procedimentoId === existente && u.registroId) return u;
      return { ...u, procedimentoId: existente, registroId: u.registroId || u.registroIdConvertido || existente };
    }
    if (vivos.length) {
      const reg = vivos[0];
      const procId = idProcConvertido(pt.id, u.id);
      const criar = !idsProc.has(procId);
      if (criar) {
        novosProcedimentos.push(procAssistenciaParto({
          id: procId, eguaId: pt.eguaId, data: reg.data || pt.data, hora: pt.hora || '',
          valor: precoAssistencia(insumos, reg.insumoId, u.valorUnit) * (Number(reg.qtd) || 1),
        }));
      }
      vivos.forEach(r => remover(r.id, criar ? procId : null));
      return { ...u, procedimentoId: procId, registroId: u.registroId || String(reg.id), registroIdConvertido: String(reg.id) };
    }
    if (u.procedimentoId || u.registroId) return u;
    if (!u.insumoId || !(Number(u.qtd) > 0)) return u;
    const procId = idProcPendente(pt.id, u.id);
    if (!idsProc.has(procId)) {
      novosProcedimentos.push(procAssistenciaParto({
        id: procId, eguaId: pt.eguaId, data: pt.data, hora: pt.hora || '',
        valor: precoAssistencia(insumos, u.insumoId, u.valorUnit) * (Number(u.qtd) || 1),
      }));
    }
    return { ...u, procedimentoId: procId, registroId: procId };
  };

  for (const pt of partos) {
    if (!pt?.data || pt.data < desde || !pt.eguaId) continue;
    if (idsCavalosRepro.has(pt.eguaId)) continue;
    let mudou = false;
    const procsAntes = novosProcedimentos.length;
    const itens = (pt.insumosUsados || []).map(u => {
      if (ehItemAssistenciaParto(u, insumos)) {
        const novo = resolverAssistencia(pt, u);
        if (novo !== u) mudou = true;
        return novo;
      }
      if (u.registroId || u.procedimentoId || !u.insumoId || !(Number(u.qtd) > 0)) return u;
      const registroId = idRegPendente(pt.id, u.id);
      if (!idsReg.has(registroId)) {
        novosRegistros.push({
          id: registroId, cavaloId: pt.eguaId, insumoId: u.insumoId, qtd: Number(u.qtd),
          hora: pt.hora || '', usuario: 'Parto', isAuto: false, data: pt.data,
        });
      }
      mudou = true;
      return { ...u, registroId };
    });
    // aposGravar: procedimentos criados agora para este parto. O parto só é
    // atualizado depois que eles forem gravados — senão o item ficaria
    // marcado e, se a gravação falhasse, a cobrança nunca seria criada.
    if (mudou) partosPatch.push({ id: pt.id, insumosUsados: itens, aposGravar: novosProcedimentos.slice(procsAntes).map(p => p.id) });
  }
  return { novosRegistros, novosProcedimentos, partosPatch, remocoes };
}

// Preço da assistência: o valor de venda atual do insumo (o mesmo que a
// fatura mostrava quando ela era insumo); sem o insumo, o valor gravado no
// parto.
function precoAssistencia(insumos, insumoId, valorUnit) {
  const ins = (insumos || []).find(i => i.id === insumoId);
  return ins ? (Number(ins.valorVenda) || 0) : (Number(valorUnit) || 0);
}
