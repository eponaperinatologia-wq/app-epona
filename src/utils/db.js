import { supabase } from './supabase';

// ── fromDb: DB (snake_case) → App (camelCase) ─────────────────

export const fromDbCavalo = r => ({
  id: r.id, nome: r.nome, pelagem: r.pelagem || '', sexo: r.sexo || '',
  categoria: r.categoria || '', categorias: r.categorias || [],
  nascimento: r.nascimento || '',
  proprietarioId: r.proprietario_id || null,
  proprietarioIds: r.proprietario_ids || (r.proprietario_id ? [r.proprietario_id] : []),
  // Histórico de transferências: [{ proprietarioIds: [], dataInicio: 'YYYY-MM-DD' }]
  // ordenado por dataInicio ASC. Cada entrada é um período que vai até
  // dataInicio da próxima (ou hoje, se última). Se vazio, cavalo sempre
  // teve os mesmos proprietários (proprietarioIds atual).
  historicoProprietarios: r.historico_proprietarios || [],
  baia: r.baia || '', piquete: r.piquete || '', mensalidade: Number(r.mensalidade) || 0,
  obs: r.obs || '', nutricao: r.nutricao || {},
  gestacao: r.gestacao || null, historicoGestacional: r.historico_gestacional || [],
  dataEntrada: r.data_entrada || '',
  presente: r.presente !== false,
  dataSaida: r.data_saida || '',
  maeId: r.mae_id || null,
  dataDesmame: r.data_desmame || '',
  mae: r.mae || '',
  pai: r.pai || '',
  pagarOCusto: !!r.pagar_o_custo,
  workspaceId: r.workspace_id || 'haras',
});

export const fromDbProprietario = r => ({
  id: r.id, nome: r.nome, telefone: r.telefone || '', email: r.email || '',
  workspaceId: r.workspace_id || 'haras',
  // Acesso do proprietário — a senha fica no Supabase Auth; login preenchido
  // = credencial criada pelo admin.
  login: r.login || null,
  temAcesso: !!r.login,
  senhaProvisoria: !!r.senha_provisoria,
  // Cadastro completo
  nomeCompleto: r.nome_completo || '',
  rg: r.rg || '', cpf: r.cpf || '', profissao: r.profissao || '',
  nacionalidade: r.nacionalidade || '',
  estadoCivil: r.estado_civil || '',
  cep: r.cep || '', rua: r.rua || '', numero: r.numero || '',
  complemento: r.complemento || '', bairro: r.bairro || '',
  cidade: r.cidade || '', estado: r.estado || '',
  cadastroCompleto: !!r.cadastro_completo,
  // Contrato
  contratoStatus: r.contrato_status || 'pendente',
  contratoDocumentId: r.contrato_document_id || null,
  contratoUrl: r.contrato_url || null,
  contratoAssinadoEm: r.contrato_assinado_em || null,
  // Valor cobrado quando DG30+ na equipe repro (por proprietário)
  valorResultadoRepro: Number(r.valor_resultado_repro) || 0,
  // Aluguel de receptora: cobrado quando um embrião é inovulado em
  // receptora deste proprietário por doadora de OUTRO proprietário.
  // Valor cobrado na fatura do dono da DOADORA, após DG45 positivo.
  valorAluguelReceptora: Number(r.valor_aluguel_receptora) || 0,
});

export const fromDbInsumo = r => ({
  id: r.id, nome: r.nome, categoria: r.categoria, unidade: r.unidade || 'un',
  fornecedor: r.fornecedor || '', valorCompra: Number(r.valor_compra) || 0,
  markup: Number(r.markup) || 0, valorVenda: Number(r.valor_venda) || 0,
  injetavel: !!r.injetavel, descartaveis: r.descartaveis || [],
  incluidoMensalidade: !!r.incluido_mensalidade,
  formaCobranca: r.forma_cobranca || 'por_uso',
  valorFrasco: Number(r.valor_frasco) || 0,
  validadeAposAbertaDias: Number(r.validade_apos_aberta_dias) || 0,
  capacidadePorFrasco: Number(r.capacidade_por_frasco) || 0,
  kgPorSaco: Number(r.kg_por_saco) || 0,
  indutorOvulacao: !!r.indutor_ovulacao,
  workspaceId: r.workspace_id || 'haras',
});

export const fromDbServico = r => ({
  id: r.id, nome: r.nome, valor: Number(r.valor) || 0, categoria: r.categoria,
  descartaveisObrigatorios: r.descartaveis_obrigatorios || [],
  workspaceId: r.workspace_id || 'haras',
});

// ── Vet externo (Epona Repro Team) ──────────────────────────
// Senha no Supabase Auth; login preenchido = credencial criada pelo admin.
export const fromDbVetExterno = r => ({
  id: r.id, nome: r.nome, cor: r.cor || '#7c2d8c',
  login: r.login || null,
  temAcesso: !!r.login,
  senhaProvisoria: !!r.senha_provisoria,
  ativo: r.ativo !== false,
  // Flag pra regra de divisão de assessoria clínica: só internos (Alexandre,
  // Carolina) na visita → Epona 100%; externos participam → Epona 50% +
  // externos dividem 50%.
  internoEpona: !!r.interno_epona,
  // Residente contratada (salário fixo, ex.: Laura): na divisão das faturas
  // só o km das visitas é dela; o resto fica com a Epona.
  residente: !!r.residente,
  // Coluna nova (migration_vet_residente.sql): o banco já a tem?
  temColunaResidente: Object.prototype.hasOwnProperty.call(r, 'residente'),
});
export const toDbVetExterno = v => ({
  id: v.id, nome: v.nome, cor: v.cor || '#7c2d8c',
  ativo: v.ativo !== false,
  interno_epona: !!v.internoEpona,
  // Só vai no payload quando o banco já tem a coluna ou quando a vet é
  // residente: assim editar os outros vets continua funcionando antes de
  // rodar a migração.
  ...((v.residente || v.temColunaResidente) ? { residente: !!v.residente } : {}),
});

// ── Local do Repro (haras de terceiros que a equipe atende) ─
export const fromDbLocalRepro = r => ({
  id: r.id, workspaceId: r.workspace_id || 'repro',
  nome: r.nome, endereco: r.endereco || '',
  cidade: r.cidade || '', estado: r.estado || '',
  observacoes: r.observacoes || '',
});
export const toDbLocalRepro = l => ({
  id: l.id, workspace_id: l.workspaceId || 'repro',
  nome: l.nome, endereco: l.endereco || '',
  cidade: l.cidade || '', estado: l.estado || '',
  observacoes: l.observacoes || '',
});

// ── Orçamento do Repro Team ─────────────────────────────────
// Documento gerado pela equipe antes de executar procedimentos.
// Só estimativa — nada é cobrado nem gera registros no sistema.
export const fromDbOrcamentoRepro = r => ({
  id: r.id,
  workspaceId: r.workspace_id || 'repro',
  proprietarioId: r.proprietario_id || null,
  destinatarioNome: r.destinatario_nome || '',
  localId: r.local_id || null,
  titulo: r.titulo || '',
  observacoes: r.observacoes || '',
  itens: typeof r.itens === 'string' ? JSON.parse(r.itens || '[]') : (r.itens || []),
  total: Number(r.total) || 0,
  criadoPor: r.criado_por || '',
  criadoEm: r.criado_em || null,
  atualizadoEm: r.atualizado_em || null,
});
export const toDbOrcamentoRepro = o => ({
  id: o.id,
  workspace_id: o.workspaceId || 'repro',
  proprietario_id: o.proprietarioId || null,
  destinatario_nome: o.destinatarioNome || '',
  local_id: o.localId || null,
  titulo: o.titulo || '',
  observacoes: o.observacoes || '',
  itens: o.itens || [],
  total: Number(o.total) || 0,
  criado_por: o.criadoPor || '',
  // criado_em: deixa o DB preencher na inserção; só mandamos o atualizado_em
  atualizado_em: new Date().toISOString(),
});

// ── Processos de Registro Genealógico (ABCCH) ───────────────
// 1 processo = 1 potro em formação (do DG45+ ao registro final).
// Pode ser criado auto (via DG45+ dum CE/Inovulação/IA prenhez) ou
// manual (ex: Alexandre fazendo inspeção de potros de terceiros).
export const fromDbGenealogicoRepro = r => ({
  id: r.id,
  workspaceId: r.workspace_id || 'repro',
  origemTipo: r.origem_tipo || 'manual',
  origemId: r.origem_id || null,
  garanhaoNome: r.garanhao_nome || '',
  eguaDoadoraNome: r.egua_doadora_nome || '',
  proprietarioId: r.proprietario_id || null,
  proprietarioNome: r.proprietario_nome || '',
  receptoraNome: r.receptora_nome || '',
  dataIa: r.data_ia || null,
  dataTe: r.data_te || null,
  comunicadoCobricaoFeito: !!r.comunicado_cobricao_feito,
  comunicadoCobricaoData: r.comunicado_cobricao_data || null,
  nascimentoData: r.nascimento_data || null,
  nascimentoSexo: r.nascimento_sexo || '',
  nomePotro: r.nome_potro || '',
  comunicadoNascimentoFeito: !!r.comunicado_nascimento_feito,
  comunicadoNascimentoData: r.comunicado_nascimento_data || null,
  preRegistroUrl: r.pre_registro_url || '',
  preRegistroNomeArquivo: r.pre_registro_nome_arquivo || '',
  inspecaoFeita: !!r.inspecao_feita,
  inspecaoData: r.inspecao_data || null,
  inspecaoAgendadaData: r.inspecao_agendada_data || null,
  inspecaoLocalId: r.inspecao_local_id || null,
  inspecaoKmValor: Number(r.inspecao_km_valor) || 0,
  inspecaoPelagem: r.inspecao_pelagem || '',
  inspecaoMicrochip: r.inspecao_microchip || '',
  inspecaoObservacoes: r.inspecao_observacoes || '',
  pendencias: r.pendencias || '',
  observacoes: r.observacoes || '',
  status: r.status || 'em_andamento',
  criadoPor: r.criado_por || '',
  criadoEm: r.criado_em || null,
  atualizadoEm: r.atualizado_em || null,
});
export const toDbGenealogicoRepro = g => ({
  id: g.id,
  workspace_id: g.workspaceId || 'repro',
  origem_tipo: g.origemTipo || 'manual',
  origem_id: g.origemId || null,
  garanhao_nome: g.garanhaoNome || '',
  egua_doadora_nome: g.eguaDoadoraNome || '',
  proprietario_id: g.proprietarioId || null,
  proprietario_nome: g.proprietarioNome || '',
  receptora_nome: g.receptoraNome || '',
  data_ia: g.dataIa || null,
  data_te: g.dataTe || null,
  comunicado_cobricao_feito: !!g.comunicadoCobricaoFeito,
  comunicado_cobricao_data: g.comunicadoCobricaoData || null,
  nascimento_data: g.nascimentoData || null,
  nascimento_sexo: g.nascimentoSexo || '',
  nome_potro: g.nomePotro || '',
  comunicado_nascimento_feito: !!g.comunicadoNascimentoFeito,
  comunicado_nascimento_data: g.comunicadoNascimentoData || null,
  pre_registro_url: g.preRegistroUrl || '',
  pre_registro_nome_arquivo: g.preRegistroNomeArquivo || '',
  inspecao_feita: !!g.inspecaoFeita,
  inspecao_data: g.inspecaoData || null,
  inspecao_agendada_data: g.inspecaoAgendadaData || null,
  inspecao_local_id: g.inspecaoLocalId || null,
  inspecao_km_valor: Number(g.inspecaoKmValor) || 0,
  inspecao_pelagem: g.inspecaoPelagem || '',
  inspecao_microchip: g.inspecaoMicrochip || '',
  inspecao_observacoes: g.inspecaoObservacoes || '',
  pendencias: g.pendencias || '',
  observacoes: g.observacoes || '',
  status: g.status || 'em_andamento',
  criado_por: g.criadoPor || '',
  atualizado_em: new Date().toISOString(),
});

// ── Central de reprodução (destino de embriões coletados) ──
// Diferente de locais_repro: central é lugar PRA ONDE o embrião é
// enviado (nem sempre a receptora é conhecida na hora da coleta).
export const fromDbCentralRepro = r => ({
  id: r.id, workspaceId: r.workspace_id || 'repro',
  nome: r.nome, cidade: r.cidade || '', estado: r.estado || '',
  contato: r.contato || '', telefone: r.telefone || '',
  observacoes: r.observacoes || '',
});
export const toDbCentralRepro = c => ({
  id: c.id, workspace_id: c.workspaceId || 'repro',
  nome: c.nome, cidade: c.cidade || '', estado: c.estado || '',
  contato: c.contato || '', telefone: c.telefone || '',
  observacoes: c.observacoes || '',
});

// ── Valor de km por vet + local ─────────────────────────────
export const fromDbVetKmLocal = r => ({
  id: r.id, vetId: r.vet_id, localId: r.local_id,
  valor: Number(r.valor) || 0,
});
export const toDbVetKmLocal = k => ({
  id: k.id, vet_id: k.vetId, local_id: k.localId,
  valor: Number(k.valor) || 0,
});

// ── Assessoria clínica: contrato + visitas ──────────────────
export const fromDbContratoAssessoria = r => ({
  id: r.id,
  proprietarioId: r.proprietario_id,
  localId: r.local_id || null,
  nomeApelido: r.nome_apelido || '',
  valorMensal: Number(r.valor_mensal) || 0,
  diaCobranca: Number(r.dia_cobranca) || 1,
  inicio: r.inicio || null,
  fim: r.fim || null,
  observacoes: r.observacoes || '',
  workspaceId: r.workspace_id || 'repro',
  criadoEm: r.created_at || null,
});
export const toDbContratoAssessoria = c => ({
  id: c.id,
  proprietario_id: c.proprietarioId,
  local_id: c.localId || null,
  nome_apelido: c.nomeApelido || '',
  valor_mensal: Number(c.valorMensal) || 0,
  dia_cobranca: Number(c.diaCobranca) || 1,
  inicio: c.inicio,
  fim: c.fim || null,
  observacoes: c.observacoes || '',
  workspace_id: c.workspaceId || 'repro',
});

export const fromDbVisitaClinica = r => ({
  id: r.id,
  contratoId: r.contrato_id,
  data: r.data,
  localId: r.local_id || null,
  vetsParticipantes: Array.isArray(r.vets_participantes) ? r.vets_participantes : (r.vets_participantes || []),
  valorCobrado: Number(r.valor_cobrado) || 0,
  observacoes: r.observacoes || '',
  // Insumos adicionais a cobrar nesta visita (comprados pela Epona
  // e repassados ao cliente). Lista: [{insumoId, qtd, valorUnit, descricao}]
  insumosCobrados: Array.isArray(r.insumos_cobrados) ? r.insumos_cobrados : (r.insumos_cobrados || []),
  status: r.status || 'rascunho',
  finalizadaEm: r.finalizada_em || null,
  finalizadaPor: r.finalizada_por || '',
  workspaceId: r.workspace_id || 'repro',
  criadoEm: r.created_at || null,
});
export const toDbVisitaClinica = v => ({
  id: v.id,
  contrato_id: v.contratoId,
  data: v.data,
  local_id: v.localId || null,
  vets_participantes: v.vetsParticipantes || [],
  valor_cobrado: Number(v.valorCobrado) || 0,
  observacoes: v.observacoes || '',
  insumos_cobrados: v.insumosCobrados || [],
  status: v.status || 'rascunho',
  finalizada_em: v.finalizadaEm || null,
  finalizada_por: v.finalizadaPor || '',
  workspace_id: v.workspaceId || 'repro',
});

export const fromDbAvisoRepro = r => ({
  id: r.id, workspaceId: r.workspace_id || 'repro',
  tipo: r.tipo, texto: r.texto, eguaId: r.egua_id || null,
  referenciaId: r.referencia_id || null,
  criadoPor: r.criado_por || null,
  criadoEm: r.criado_em, resolvidoEm: r.resolvido_em || null,
  resolvidoPor: r.resolvido_por || null,
});
export const toDbAvisoRepro = a => ({
  id: a.id, workspace_id: a.workspaceId || 'repro',
  tipo: a.tipo, texto: a.texto, egua_id: a.eguaId || null,
  referencia_id: a.referenciaId || null,
  criado_por: a.criadoPor || null,
  resolvido_em: a.resolvidoEm || null,
  resolvido_por: a.resolvidoPor || null,
});

export const fromDbFuncionario = r => ({
  id: r.id, nome: r.nome, funcao: r.funcao, aniversario: r.aniversario || '',
  login: r.login || '', escala: r.escala || {},
  salarioBase: Number(r.salario_base) || 0,
  regimePagamento: r.regime_pagamento || 'mensal_dia_05',
  encargosPct: Number(r.encargos_pct) || 0,
});

export const fromDbRegistro = r => ({
  id: r.id, cavaloId: r.cavalo_id, insumoId: r.insumo_id,
  // qtd 0 é 0 (antes virava 1 e cobrava uma unidade que não foi usada)
  qtd: r.qtd == null || r.qtd === '' ? 1 : (Number(r.qtd) || 0), hora: r.hora || '', usuario: r.usuario || '',
  isAuto: !!r.is_auto, data: r.data,
  // Se true, cobra na fatura mesmo se insumo é incluidoMensalidade ou
  // categoria ração/nutrição — usado quando insumo é dado "avulso"
  // (ex: entregue na saída do animal do haras).
  cobrarAvulso: !!r.cobrar_avulso,
});

export const fromDbProcedimento = r => {
  const extras = r.dados_extras || {};
  const isExamesLab = !r.servico_id && (extras.examesSelecionados?.length > 0 || extras.laboratorio);
  // Recupera o servicoId sintético pra procedimentos auto-gerados pela
  // cobrança do caderno de reprodução (id do registro começa com rrhp_).
  const isReproHaras = !r.servico_id && typeof r.id === 'string' && r.id.startsWith('rrhp_');
  // Assistência ao parto: procedimento sem serviço no catálogo, id pparto_.
  const isAssistParto = !r.servico_id && typeof r.id === 'string' && r.id.startsWith('pparto_');
  const nota = String(r.nota || '');
  const reproServicoId = isReproHaras
    ? (/insemina/i.test(nota) ? '__repro_haras_ia__'
      : /coleta|embri/i.test(nota) ? '__repro_haras_ce__'
      : null)
    : null;
  return {
    id: r.id, cavaloId: r.cavalo_id,
    servicoId: r.servico_id || reproServicoId || (isAssistParto ? '__assistencia_parto__' : null) || (isExamesLab ? '__exames_lab__' : null),
    valorServico: Number(r.valor_servico) || 0,
    descartaveisObrigatorios: r.descartaveis_obrigatorios || [],
    insumosAdicionais: r.insumos_adicionais || [],
    motoboy: extras.motoboy || { ativo: false, valor: 0, nome: '' },
    laboratorio: extras.laboratorio || '',
    tubosSelecionados: extras.tubosSelecionados || [],
    examesSelecionados: extras.examesSelecionados || [],
    total: Number(r.total) || 0, hora: r.hora || '', nota: r.nota || '', data: r.data,
  };
};

export const fromDbParto = r => ({
  id: r.id, eguaId: r.egua_id, potroId: r.potro_id, data: r.data || '',
  sexoPotro: r.sexo_potro || '', nomePotro: r.nome_potro || '',
  pesoPotro: r.peso_potro, mamouColostro: !!r.mamou_colostro,
  horaPrimeiroLeite: r.hora_primeiro_leite || '', status: r.status || 'normal',
  obs: r.obs || '', insumosParto: r.insumos_parto || [],
  // Todos os campos neonatais ficam no JSONB dados_neonatal
  ...(r.dados_neonatal || {}),
});

export const fromDbMovimentacao = r => ({
  id: r.id, cavaloId: r.cavalo_id, tipo: r.tipo, data: r.data || '',
  motivo: r.motivo || '', usuario: r.usuario || '',
  gtaConfirmada: r.gta_confirmada, cobradaGTA: !!r.cobrada_gta,
});

export const fromDbEvento = r => ({
  id: r.id, tipo: r.tipo || '', data: r.data || '', hora: r.hora || '',
  descricao: r.descricao || '', cavaloId: r.cavalo_id, funcionarioId: r.funcionario_id,
});
export const fromDbAviso = r => ({
  id: r.id, autor: r.autor || '', avatar: r.avatar || '',
  tempo: r.tempo || '', texto: r.texto || '',
  urgente: !!r.urgente, resolvido: !!r.resolvido,
  resolvidoPor: r.resolvido_por || '',
  tipo: r.tipo || '', cavaloId: r.cavalo_id || null,
  data_entrada: r.data_entrada || '',
  respostas: r.respostas || [],
  // Data (YYYY-MM-DD) do último push disparado — rate-limit cross-device
  // pra evitar que cada login dispare notificação do mesmo aviso.
  ultimoPushEm: r.ultimo_push_em || null,
});

export const fromDbFaturaFechada = r => ({
  id: r.id, proprietarioId: r.proprietario_id,
  ano: r.ano, mes: r.mes, total: Number(r.total) || 0,
  mensalidades: Number(r.mensalidades) || 0,
  perfilNutricional: Number(r.perfil_nutricional) || 0,
  insumosAvulsos: Number(r.insumos_avulsos) || 0,
  procedimentosAvulsos: Number(r.procedimentos_avulsos) || 0,
  linhas: r.linhas || [], fechadaEm: r.fechada_em, fechadaPor: r.fechada_por || '',
  // Não há coluna própria: deriva das linhas (antes vinha undefined → 0 e a
  // fatura fechada mostrava subtotais que não somavam o total).
  custoFixoRateado: (r.linhas || []).filter(l => l.tipo === 'custoFixo').reduce((s, l) => s + (Number(l.valor) || 0), 0),
});

export const fromDbConfiguracao = r => r?.empresa || {};
export const toDbConfiguracao = (empresa) => ({ id: 'global', empresa });

export const toDbFaturaFechada = f => ({
  id: f.id, proprietario_id: f.proprietarioId,
  ano: f.ano, mes: f.mes, total: f.total,
  mensalidades: f.mensalidades, perfil_nutricional: f.perfilNutricional || 0,
  insumos_avulsos: f.insumosAvulsos || 0,
  procedimentos_avulsos: f.procedimentosAvulsos || 0,
  linhas: f.linhas || [],
  fechada_por: f.fechadaPor || '',
  fechada_em: f.fechadaEm || new Date().toISOString(),
});

// ── faturas_repro ────────────────────────────────────────────
// Fatura mensal da Epona Repro Team (workspace repro). O snapshot
// congela o retorno de calcFaturaRepro no fechamento; a divisão
// congela o retorno de dividirFatura. Status: 'fechada' | 'paga'.
export const fromDbFaturaRepro = r => ({
  id: r.id,
  proprietarioId: r.proprietario_id,
  ano: r.ano, mes: r.mes,
  total: Number(r.total) || 0,
  snapshot: r.snapshot || {},
  divisao: r.divisao || { epona: 0, porVet: {} },
  status: r.status || 'fechada',
  fechadaEm: r.fechada_em,
  fechadaPor: r.fechada_por || '',
  pagoEm: r.pago_em || null,
});
export const toDbFaturaRepro = f => ({
  id: f.id,
  proprietario_id: f.proprietarioId,
  ano: f.ano, mes: f.mes,
  total: Number(f.total) || 0,
  snapshot: f.snapshot || {},
  divisao: f.divisao || { epona: 0, porVet: {} },
  status: f.status || 'fechada',
  fechada_em: f.fechadaEm || new Date().toISOString(),
  fechada_por: f.fechadaPor || '',
  pago_em: f.pagoEm || null,
});

// ── faturas_repro_ajustes ────────────────────────────────────
// Ajustes manuais de visitas feitos na fatura (proprietário + mês):
// tipo 'visita_excluida' (dados.chave = vetId|data|localId da visita
// calculada) ou 'visita_adicionada' (dados = { data, vetId, localId, valor }).
export const fromDbAjusteFaturaRepro = r => ({
  id: r.id,
  proprietarioId: r.proprietario_id,
  ano: r.ano, mes: r.mes,
  tipo: r.tipo,
  dados: r.dados || {},
  criadoPor: r.criado_por || '',
});
export const toDbAjusteFaturaRepro = a => ({
  id: a.id,
  proprietario_id: a.proprietarioId,
  ano: a.ano, mes: a.mes,
  tipo: a.tipo,
  dados: a.dados || {},
  criado_por: a.criadoPor || '',
});

// ── toDb: App (camelCase) → DB (snake_case) ───────────────────

export const toDbCavalo = c => ({
  id: c.id, nome: c.nome, pelagem: c.pelagem || '', sexo: c.sexo || '',
  categoria: c.categoria || '', categorias: c.categorias || [],
  nascimento: c.nascimento || null,
  proprietario_id: c.proprietarioIds?.[0] || c.proprietarioId || null,
  proprietario_ids: c.proprietarioIds || (c.proprietarioId ? [c.proprietarioId] : []),
  historico_proprietarios: c.historicoProprietarios || [],
  baia: c.baia || '', piquete: c.piquete || '', mensalidade: Number(c.mensalidade) || 0,
  obs: c.obs || '', nutricao: c.nutricao || {},
  gestacao: c.gestacao || null, historico_gestacional: c.historicoGestacional || [],
  data_entrada: c.dataEntrada || null,
  presente: c.presente !== false,
  data_saida: c.dataSaida || null,
  mae_id: c.maeId || null,
  // Só envia quando preenchido (coluna nova: migration_desmame.sql).
  ...(c.dataDesmame ? { data_desmame: c.dataDesmame } : {}),
  mae: c.mae || null,
  pai: c.pai || null,
  pagar_o_custo: !!c.pagarOCusto,
  workspace_id: c.workspaceId || 'haras',
});

export const toDbProprietario = p => ({
  id: p.id, nome: p.nome, telefone: p.telefone || '', email: p.email || '',
  workspace_id: p.workspaceId || 'haras',
  // CPF, RG, endereço, estado civil, profissão e nacionalidade ficam em
  // proprietarios_dados_pessoais (só admin e o próprio cliente leem) e são
  // gravados pela RPC completar_cadastro_proprietario — não vão por aqui.
  nome_completo: p.nomeCompleto || null,
  cadastro_completo: !!p.cadastroCompleto,
  contrato_status: p.contratoStatus || 'pendente',
  contrato_document_id: p.contratoDocumentId || null,
  contrato_url: p.contratoUrl || null,
  contrato_assinado_em: p.contratoAssinadoEm || null,
  valor_resultado_repro: Number(p.valorResultadoRepro) || 0,
  valor_aluguel_receptora: Number(p.valorAluguelReceptora) || 0,
});

export const toDbInsumo = i => ({
  id: i.id, nome: i.nome, categoria: i.categoria, unidade: i.unidade || 'un',
  fornecedor: i.fornecedor || '', valor_compra: Number(i.valorCompra) || 0,
  markup: Number(i.markup) || 0, valor_venda: Number(i.valorVenda) || 0,
  injetavel: !!i.injetavel, descartaveis: i.descartaveis || [],
  incluido_mensalidade: !!i.incluidoMensalidade,
  forma_cobranca: i.formaCobranca || 'por_uso',
  valor_frasco: Number(i.valorFrasco) || 0,
  validade_apos_aberta_dias: Number(i.validadeAposAbertaDias) || 0,
  capacidade_por_frasco: Number(i.capacidadePorFrasco) || 0,
  // Só ração tem peso de saco. Os demais insumos nem levam a coluna, assim
  // salvá-los não depende da migração migration_insumos_kg_por_saco.sql.
  ...(i.categoria === 'racao' ? { kg_por_saco: Number(i.kgPorSaco) > 0 ? Number(i.kgPorSaco) : null } : {}),
  indutor_ovulacao: !!i.indutorOvulacao,
  workspace_id: i.workspaceId || 'haras',
});

export const toDbServico = s => ({
  id: s.id, nome: s.nome, valor: Number(s.valor) || 0, categoria: s.categoria,
  descartaveis_obrigatorios: s.descartaveisObrigatorios || [],
  workspace_id: s.workspaceId || 'haras',
});

export const toDbFuncionario = f => ({
  id: f.id, nome: f.nome, funcao: f.funcao, aniversario: f.aniversario || '',
  login: f.login || null, escala: f.escala || {},
  salario_base: Number(f.salarioBase) || 0,
  regime_pagamento: f.regimePagamento || 'mensal_dia_05',
  encargos_pct: Number(f.encargosPct) || 0,
});

export const toDbRegistro = r => ({
  id: r.id, cavalo_id: r.cavaloId, insumo_id: r.insumoId,
  qtd: r.qtd == null || r.qtd === '' ? 1 : (Number(r.qtd) || 0), hora: r.hora || '', usuario: r.usuario || '',
  is_auto: !!r.isAuto, data: r.data,
  cobrar_avulso: !!r.cobrarAvulso,
});

// IDs sintéticos que não existem na tabela servicos (procedimentos
// gerados automaticamente pelo caderno de reprodução do haras ou por
// exames laboratoriais). Setamos NULL no servico_id (coluna é
// nullable, mas tem FK — qualquer valor que não exista em servicos.id
// quebra o insert com 23503).
const SERVICO_IDS_SINTETICOS = new Set([
  '__exames_lab__',
  '__repro_haras_ia__',
  '__repro_haras_ce__',
  '__assistencia_parto__',
]);
export const toDbProcedimento = p => ({
  id: p.id, cavalo_id: p.cavaloId,
  servico_id: (!p.servicoId || SERVICO_IDS_SINTETICOS.has(p.servicoId)) ? null : p.servicoId,
  valor_servico: Number(p.valorServico) || 0,
  descartaveis_obrigatorios: p.descartaveisObrigatorios || [],
  insumos_adicionais: p.insumosAdicionais || [],
  dados_extras: {
    motoboy: p.motoboy || { ativo: false, valor: 0, nome: '' },
    laboratorio: p.laboratorio || '',
    tubosSelecionados: p.tubosSelecionados || [],
    examesSelecionados: p.examesSelecionados || [],
  },
  total: Number(p.total) || 0, hora: p.hora || '', nota: p.nota || '', data: p.data,
});

const _toNumOrNull = (v) => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const toDbParto = p => ({
  id: p.id, egua_id: p.eguaId, potro_id: p.potroId || null, data: p.data || '',
  sexo_potro: p.sexoPotro || '', nome_potro: p.nomePotro || '',
  peso_potro: _toNumOrNull(p.pesoPotro), mamou_colostro: !!p.mamouColostro,
  hora_primeiro_leite: p.horaPrimeiroLeite || '', status: p.status || 'normal',
  obs: p.obs || '', insumos_parto: p.insumosParto || [],
  dados_neonatal: {
    hora: p.hora || '',
    posicaoEsternal: p.posicaoEsternal ?? null, horaPosicaoEsternal: p.horaPosicaoEsternal || '',
    reflexoSucao: p.reflexoSucao ?? null,       horaReflexoSucao: p.horaReflexoSucao || '',
    levantou: p.levantou ?? null,               horaLevantou: p.horaLevantou || '',
    mamou: p.mamou ?? null,                     horaMamou: p.horaMamou || '',
    liberouMeconio: p.liberouMeconio ?? null,   horaLiberouMeconio: p.horaLiberouMeconio || '',
    transicaoFezes: p.transicaoFezes ?? null,   horaTransicaoFezes: p.horaTransicaoFezes || '',
    urinou: p.urinou ?? null,                   horaUrinou: p.horaUrinou || '',
    altura: p.altura || '', peso: p.peso || '',
    obsAprumo: p.obsAprumo || '', obsGerais: p.obsGerais || '',
    insumosUsados: p.insumosUsados || [],
    proprietarioId: p.proprietarioId || null,
  },
});

export const toDbMovimentacao = m => ({
  id: m.id, cavalo_id: m.cavaloId, tipo: m.tipo, data: m.data || '',
  motivo: m.motivo || '', usuario: m.usuario || '',
  gta_confirmada: m.gtaConfirmada ?? null,
  cobrada_gta: !!(m.cobradaGTA || m.cobrarGTA),
});

export const toDbEvento = e => ({
  id: e.id, tipo: e.tipo || '', data: e.data || '', hora: e.hora || '',
  descricao: e.descricao || '', cavalo_id: e.cavaloId || null,
  funcionario_id: e.funcionarioId || null,
});

export const toDbAviso = a => ({
  id: a.id, autor: a.autor || '', avatar: a.avatar || '',
  tempo: a.tempo || '', texto: a.texto || '',
  urgente: !!a.urgente, resolvido: !!a.resolvido,
  resolvido_por: a.resolvidoPor || '',
  tipo: a.tipo || '', cavalo_id: a.cavaloId || null,
  data_entrada: a.data_entrada || '',
  respostas: a.respostas || [],
  ultimo_push_em: a.ultimoPushEm || null,
});

export const fromDbListaCompra = r => ({
  id: r.id, nome: r.nome, quantidade: r.quantidade || '',
  comprado: !!r.comprado, mes: r.mes,
  criadoPor: r.criado_por || '',
});

export const toDbListaCompra = c => ({
  id: c.id, nome: c.nome, quantidade: c.quantidade || '',
  comprado: !!c.comprado, mes: c.mes,
  criado_por: c.criadoPor || '',
});

export const fromDbAtividade = r => ({
  id: r.id, tipo: r.tipo,
  cavaloId: r.cavalo_id, insumoId: r.insumo_id,
  qtd: r.qtd, motivo: r.motivo || '', usuario: r.usuario || '',
  autor: r.autor || '', texto: r.texto || '',
  mes: r.mes, data: r.data, hora: r.hora || '',
});

export const toDbAtividade = a => ({
  id: a.id, tipo: a.tipo,
  cavalo_id: a.cavaloId || null, insumo_id: a.insumoId || null,
  qtd: a.qtd ?? null, motivo: a.motivo || '', usuario: a.usuario || '',
  autor: a.autor || '', texto: a.texto || '',
  mes: a.mes || null, data: a.data || null, hora: a.hora || '',
});

export const fromDbLancamento = r => ({
  id: r.id, tipo: r.tipo, valor: Number(r.valor) || 0,
  data: r.data, quem: r.quem || '', motivo: r.motivo || '',
  categoria: r.categoria || '', pago: !!r.pago, pagoEm: r.pago_em || null,
  recorrenciaId: r.recorrencia_id || null,
});

export const toDbLancamento = l => ({
  id: l.id, tipo: l.tipo, valor: Number(l.valor) || 0, data: l.data,
  quem: l.quem || '', motivo: l.motivo || '', categoria: l.categoria || '',
  pago: !!l.pago, pago_em: l.pagoEm || null,
  ...(l.recorrenciaId ? { recorrencia_id: l.recorrenciaId } : {}),
});

export const fromDbRecorrencia = r => ({
  id: r.id, tipo: r.tipo, valor: Number(r.valor) || 0,
  descricao: r.descricao || '', categoria: r.categoria || '', quem: r.quem || '',
  frequencia: r.frequencia || 'mensal', diaMes: r.dia_mes || 1,
  dataInicio: r.data_inicio || '', dataFim: r.data_fim || null,
  ativo: r.ativo !== false,
});

export const toDbRecorrencia = r => ({
  id: r.id, tipo: r.tipo, valor: Number(r.valor) || 0,
  descricao: r.descricao || '', categoria: r.categoria || '', quem: r.quem || '',
  frequencia: r.frequencia || 'mensal', dia_mes: r.diaMes || 1,
  data_inicio: r.dataInicio, data_fim: r.dataFim || null,
  ativo: r.ativo !== false,
});

export const fromDbEstoqueCompra = r => ({
  id: r.id, insumoId: r.insumo_id, data: r.data || '',
  qtd: Number(r.qtd) || 0, unidade: r.unidade || 'un',
  valorUnit: Number(r.valor_unit) || 0, valorTotal: Number(r.valor_total) || 0,
  fornecedor: r.fornecedor || '', obs: r.obs || '',
  lancamentoId: r.lancamento_id || null,
  pago: r.pago || false,
  dataVencimento: r.data_vencimento || null,
  tipo: r.tipo || 'compra',
  semLancamento: !!r.sem_lancamento,
});

export const toDbEstoqueCompra = c => ({
  id: c.id, insumo_id: c.insumoId, data: c.data,
  qtd: Number(c.qtd) || 0, unidade: c.unidade,
  valor_unit: Number(c.valorUnit) || 0, valor_total: Number(c.valorTotal) || 0,
  fornecedor: c.fornecedor || '', obs: c.obs || '',
  lancamento_id: c.lancamentoId || null,
  pago: c.pago || false,
  data_vencimento: c.dataVencimento || null,
  tipo: c.tipo || 'compra',
  sem_lancamento: !!c.semLancamento,
});

export const fromDbProtocoloVacinacao = r => ({
  id: r.id, nome: r.nome,
  tipo: r.tipo || 'gestante', descricao: r.descricao || '',
  ativo: r.ativo !== false,
  intervaloDias: Number(r.intervalo_dias) || 0,
  insumoId: r.insumo_id || '',
  animaisAlvo: r.animais_alvo || [],
  dataFixa: r.data_fixa || null,
  eventoUnico: !!r.evento_unico,
  eventoReferencia: r.evento_referencia || '',
  doses: r.doses || [],
});
export const toDbProtocoloVacinacao = p => ({
  id: p.id, nome: p.nome,
  tipo: p.tipo || 'gestante', descricao: p.descricao || '',
  ativo: p.ativo !== false,
  intervalo_dias: Number(p.intervaloDias) || 0,
  insumo_id: p.insumoId || '',
  animais_alvo: p.animaisAlvo || [],
  data_fixa: p.dataFixa || null,
  evento_unico: !!p.eventoUnico,
  evento_referencia: p.eventoReferencia || '',
  doses: p.doses || [],
});

export const fromDbCampanhaVacinacao = r => ({
  id: r.id, protocoloId: r.protocolo_id || null,
  data: r.data || '', proximaData: r.proxima_data || null,
  obs: r.obs || '', status: r.status || 'pendente',
});
export const toDbCampanhaVacinacao = c => ({
  id: c.id, protocolo_id: c.protocoloId || null,
  data: c.data, proxima_data: c.proximaData || null,
  obs: c.obs || '', status: c.status || 'pendente',
});

export const fromDbCustoFixo = r => ({
  id: r.id,
  categoria: r.categoria,
  descricao: r.descricao || '',
  valor: Number(r.valor) || 0,
  mes: r.mes,
  dataVencimento: r.data_vencimento || '',
  pago: !!r.pago,
  pagoEm: r.pago_em || '',
  funcionarioId: r.funcionario_id || '',
  encargosPct: Number(r.encargos_pct) || 0,
  observacoes: r.observacoes || '',
});
export const toDbCustoFixo = c => ({
  id: c.id,
  categoria: c.categoria,
  descricao: c.descricao || '',
  valor: Number(c.valor) || 0,
  mes: c.mes,
  data_vencimento: c.dataVencimento || null,
  pago: !!c.pago,
  pago_em: c.pagoEm || null,
  funcionario_id: c.funcionarioId || null,
  encargos_pct: Number(c.encargosPct) || 0,
  observacoes: c.observacoes || '',
});

export const fromDbVacinacaoAnimal = r => ({
  id: r.id, protocoloId: r.protocolo_id || null, doseIdx: r.dose_idx ?? null,
  cavaloId: r.cavalo_id || null, dataPrevista: r.data_prevista || null,
  feito: !!r.feito, feitoPor: r.feito_por || '', feitoEm: r.feito_em || null,
  cancelado: !!r.cancelado, canceladoPor: r.cancelado_por || '', canceladoEm: r.cancelado_em || null,
  reagendadoPara: r.reagendado_para || null,
  visitaClinicaId: r.visita_clinica_id || null,
});
export const toDbVacinacaoAnimal = v => ({
  id: v.id, protocolo_id: v.protocoloId, dose_idx: v.doseIdx ?? null,
  cavalo_id: v.cavaloId, data_prevista: v.dataPrevista || null,
  feito: !!v.feito, feito_por: v.feitoPor || '', feito_em: v.feitoEm || null,
  cancelado: !!v.cancelado, cancelado_por: v.canceladoPor || '', cancelado_em: v.canceladoEm || null,
  reagendado_para: v.reagendadoPara || null,
  visita_clinica_id: v.visitaClinicaId || null,
});

const _safeParseArray = (v) => {
  if (Array.isArray(v)) return v;
  if (typeof v !== 'string') return [];
  try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p : []; }
  catch { return []; }
};

export const fromDbOpg = r => ({
  id: r.id,
  cavaloId: r.cavalo_id,
  protocoloId: r.protocolo_id || '',
  dataColeta: r.data_coleta || '',
  dataResultado: r.data_resultado || null,
  resultado: _safeParseArray(r.resultado),
  precisaVermifugacao: r.precisa_vermifugacao,
  insumoVermId: r.insumo_verm_id || '',
  dataAplicacao: r.data_aplicacao || '',
  aplicado: !!r.aplicado,
  dispensado: !!r.dispensado,
  principioAtivo: r.principio_ativo || '',
  observacoes: r.observacoes || '',
  proximaData: r.proxima_data || null,
  etapaIdx: r.etapa_idx ?? null,
  visitaClinicaId: r.visita_clinica_id || null,
});
export const toDbOpg = o => ({
  id: o.id,
  cavalo_id: o.cavaloId,
  protocolo_id: o.protocoloId || null,
  data_coleta: o.dataColeta,
  data_resultado: o.dataResultado || null,
  resultado: o.resultado || [],
  precisa_vermifugacao: o.precisaVermifugacao ?? null,
  insumo_verm_id: o.insumoVermId || '',
  data_aplicacao: o.dataAplicacao || null,
  aplicado: !!o.aplicado,
  dispensado: !!o.dispensado,
  principio_ativo: o.principioAtivo || '',
  observacoes: o.observacoes || '',
  proxima_data: o.proximaData || null,
  etapa_idx: o.etapaIdx ?? null,
  visita_clinica_id: o.visitaClinicaId || null,
});

export const fromDbProtocoloVermifugacao = r => ({
  id: r.id, nome: r.nome || '', descricao: r.descricao || '',
  ativo: r.ativo !== false,
  tipo: r.tipo || '',
  subtipo: r.subtipo || '',
  intervaloDias: Number(r.intervalo_dias) || 0,
  insumoId: r.insumo_id || '',
  animaisAlvo: r.animais_alvo || [],
  dataFixa: r.data_fixa || null,
  eventoUnico: !!r.evento_unico,
  eventoReferencia: r.evento_referencia || '',
  laboratorio: r.laboratorio || '',
  servicoId: r.servico_id || '',
  doses: r.doses || [],
  etapas: r.etapas || [],
});
export const toDbProtocoloVermifugacao = p => ({
  id: p.id, nome: p.nome || '', descricao: p.descricao || '',
  ativo: p.ativo !== false,
  tipo: p.tipo || '',
  subtipo: p.subtipo || '',
  intervalo_dias: Number(p.intervaloDias) || 0,
  insumo_id: p.insumoId || '',
  animais_alvo: p.animaisAlvo || [],
  data_fixa: p.dataFixa || null,
  evento_unico: !!p.eventoUnico,
  evento_referencia: p.eventoReferencia || '',
  laboratorio: p.laboratorio || '',
  servico_id: p.servicoId || '',
  doses: p.doses || [],
  etapas: p.etapas || [],
});

export const fromDbVermifugacaoAnimal = r => ({
  id: r.id,
  protocoloId: r.protocolo_id || null,
  cavaloId: r.cavalo_id || null,
  dataRealizacao: r.data_realizacao || '',
  produto: r.produto || '',
  registradoPor: r.registrado_por || '',
  etapaIdx: r.etapa_idx ?? null,
  cancelado: !!r.cancelado, canceladoPor: r.cancelado_por || '', canceladoEm: r.cancelado_em || null,
  reagendadoPara: r.reagendado_para || null,
  visitaClinicaId: r.visita_clinica_id || null,
});
export const toDbVermifugacaoAnimal = v => ({
  id: v.id,
  protocolo_id: v.protocoloId || null,
  cavalo_id: v.cavaloId,
  data_realizacao: v.dataRealizacao,
  produto: v.produto || '',
  registrado_por: v.registradoPor || '',
  etapa_idx: v.etapaIdx ?? null,
  cancelado: !!v.cancelado, cancelado_por: v.canceladoPor || '', cancelado_em: v.canceladoEm || null,
  reagendado_para: v.reagendadoPara || null,
  visita_clinica_id: v.visitaClinicaId || null,
});

// ── Emergências veterinárias ──────────────────────────────────

export const fromDbEmergencia = r => ({
  id: r.id, cavaloId: r.cavalo_id,
  titulo: r.titulo || '', motivo: r.motivo || '',
  status: r.status || 'ativa',
  observacaoUrgente: r.observacao_urgente || '',
  abertaEm: r.aberta_em, encerradaEm: r.encerrada_em,
  autorAbertura: r.autor_abertura || '',
});
export const toDbEmergencia = e => ({
  id: e.id, cavalo_id: e.cavaloId,
  titulo: e.titulo || '', motivo: e.motivo || '',
  status: e.status || 'ativa',
  observacao_urgente: e.observacaoUrgente || '',
  aberta_em: e.abertaEm || new Date().toISOString(),
  encerrada_em: e.encerradaEm || null,
  autor_abertura: e.autorAbertura || '',
});

export const fromDbEmergenciaMedicacao = r => ({
  id: r.id, emergenciaId: r.emergencia_id,
  insumoId: r.insumo_id || null, servicoId: r.servico_id || null,
  doseQtd: Number(r.dose_qtd) || 0,
  unidade: r.unidade || '',
  data: r.data || '', hora: r.hora || '',
  recorrencia: r.recorrencia || {},
  status: r.status || 'programado',
  feitoEm: r.feito_em, feitoPor: r.feito_por || '',
  registroId: r.registro_id || null,
  procedimentoId: r.procedimento_id || null,
  frascoId: r.frasco_id || null,
  descartaveisRegistros: r.descartaveis_registros || [],
  insumosAdicionais: r.insumos_adicionais || [],
  nota: r.nota || '',
});
export const toDbEmergenciaMedicacao = m => ({
  id: m.id, emergencia_id: m.emergenciaId,
  insumo_id: m.insumoId || null, servico_id: m.servicoId || null,
  dose_qtd: Number(m.doseQtd) || 0,
  unidade: m.unidade || '',
  data: m.data, hora: m.hora,
  recorrencia: m.recorrencia || {},
  status: m.status || 'programado',
  feito_em: m.feitoEm || null, feito_por: m.feitoPor || '',
  registro_id: m.registroId || null,
  procedimento_id: m.procedimentoId || null,
  frasco_id: m.frascoId || null,
  descartaveis_registros: m.descartaveisRegistros || [],
  insumos_adicionais: m.insumosAdicionais || [],
  nota: m.nota || '',
});

export const fromDbEmergenciaParamAgenda = r => ({
  id: r.id, emergenciaId: r.emergencia_id,
  intervaloHoras: Number(r.intervalo_horas) || 4,
  inicio: r.inicio, ate: r.ate || null,
  ativo: r.ativo !== false,
  quais: r.quais || [],
});
export const toDbEmergenciaParamAgenda = a => ({
  id: a.id, emergencia_id: a.emergenciaId,
  intervalo_horas: Number(a.intervaloHoras) || 4,
  inicio: a.inicio, ate: a.ate || null,
  ativo: a.ativo !== false,
  quais: a.quais || [],
});

export const fromDbEmergenciaParametro = r => ({
  id: r.id, emergenciaId: r.emergencia_id, agendaId: r.agenda_id || null,
  dataHora: r.data_hora,
  temperatura: r.temperatura == null ? null : Number(r.temperatura),
  fc: r.fc == null ? null : Number(r.fc),
  fr: r.fr == null ? null : Number(r.fr),
  mucosas: r.mucosas || '', fezes: r.fezes || '', urina: r.urina || '',
  atitude: r.atitude || '', obs: r.obs || '', autor: r.autor || '',
});
export const toDbEmergenciaParametro = p => ({
  id: p.id, emergencia_id: p.emergenciaId, agenda_id: p.agendaId || null,
  data_hora: p.dataHora,
  temperatura: p.temperatura === '' || p.temperatura == null ? null : Number(p.temperatura),
  fc: p.fc === '' || p.fc == null ? null : Number(p.fc),
  fr: p.fr === '' || p.fr == null ? null : Number(p.fr),
  mucosas: p.mucosas || '', fezes: p.fezes || '', urina: p.urina || '',
  atitude: p.atitude || '', obs: p.obs || '', autor: p.autor || '',
});

export const fromDbEmergenciaNota = r => ({
  id: r.id, emergenciaId: r.emergencia_id, dataHora: r.data_hora,
  autor: r.autor || '', texto: r.texto || '',
});
export const toDbEmergenciaNota = n => ({
  id: n.id, emergencia_id: n.emergenciaId, data_hora: n.dataHora,
  autor: n.autor || '', texto: n.texto || '',
});

export const fromDbEmergenciaExame = r => ({
  id: r.id, emergenciaId: r.emergencia_id,
  nome: r.nome || '', arquivoUrl: r.arquivo_url || '',
  arquivoNome: r.arquivo_nome || '', arquivoTipo: r.arquivo_tipo || '',
  dataHora: r.data_hora, autor: r.autor || '',
});
export const toDbEmergenciaExame = e => ({
  id: e.id, emergencia_id: e.emergenciaId,
  nome: e.nome || '', arquivo_url: e.arquivoUrl || '',
  arquivo_nome: e.arquivoNome || '', arquivo_tipo: e.arquivoTipo || '',
  data_hora: e.dataHora, autor: e.autor || '',
});

export const fromDbFrascoAberto = r => ({
  id: r.id, insumoId: r.insumo_id, cavaloId: r.cavalo_id,
  emergenciaId: r.emergencia_id || null,
  abertoEm: r.aberto_em, validoAte: r.valido_ate,
  capacidade: Number(r.capacidade) || 0,
  consumido: Number(r.consumido) || 0,
  valorCobrado: Number(r.valor_cobrado) || 0,
  registroId: r.registro_id || null,
});
export const toDbFrascoAberto = f => ({
  id: f.id, insumo_id: f.insumoId, cavalo_id: f.cavaloId,
  emergencia_id: f.emergenciaId || null,
  aberto_em: f.abertoEm, valido_ate: f.validoAte,
  capacidade: Number(f.capacidade) || 0,
  consumido: Number(f.consumido) || 0,
  valor_cobrado: Number(f.valorCobrado) || 0,
  registro_id: f.registroId || null,
});

// ── Suplementos entregues pelo proprietário ─────────────────
// O proprietário compra e entrega; o app organiza o consumo mas não
// cobra. entregas é histórico ([{data, qtd}]) porque o fluxo esperado é
// ele reabastecer. cavaloIds são os cavalos que consomem desse estoque —
// nunca todos os dele automaticamente.
export const fromDbInsumoProp = r => ({
  id: r.id,
  proprietarioId: r.proprietario_id,
  insumoId: r.insumo_id,
  cavaloIds: Array.isArray(r.cavalo_ids) ? r.cavalo_ids : [],
  entregas: Array.isArray(r.entregas) ? r.entregas : [],
  ativo: r.ativo !== false,
  obs: r.obs || '',
  criadoEm: r.criado_em,
});
export const toDbInsumoProp = s => ({
  id: s.id,
  proprietario_id: s.proprietarioId,
  insumo_id: s.insumoId,
  cavalo_ids: s.cavaloIds || [],
  entregas: s.entregas || [],
  ativo: s.ativo !== false,
  obs: s.obs || '',
});

// ── Progesterona (receptoras) ────────────────────────────────

export const fromDbProgesteronaPrograma = r => ({
  id: r.id, cavaloId: r.cavalo_id, insumoId: r.insumo_id,
  doseQtd: Number(r.dose_qtd) || 0,
  diaSemana: Number(r.dia_semana) || 1,
  freqDias: Number(r.freq_dias) || 7,
  inicio: r.inicio, fim: r.fim,
  status: r.status || 'ativo',
  criadoEm: r.criado_em, criadoPor: r.criado_por || '',
});
export const toDbProgesteronaPrograma = p => ({
  id: p.id, cavalo_id: p.cavaloId, insumo_id: p.insumoId,
  dose_qtd: Number(p.doseQtd) || 0,
  dia_semana: Number(p.diaSemana) || 1,
  freq_dias: Number(p.freqDias) || 7,
  inicio: p.inicio, fim: p.fim,
  status: p.status || 'ativo',
  criado_em: p.criadoEm || new Date().toISOString(),
  criado_por: p.criadoPor || '',
});

export const fromDbProgesteronaAplicacao = r => ({
  id: r.id, programaId: r.programa_id, cavaloId: r.cavalo_id,
  data: r.data, status: r.status || 'programado',
  feitoEm: r.feito_em, feitoPor: r.feito_por || '',
  registroId: r.registro_id || null,
  descartaveisRegistros: r.descartaveis_registros || [],
  nota: r.nota || '',
});
export const toDbProgesteronaAplicacao = a => ({
  id: a.id, programa_id: a.programaId, cavalo_id: a.cavaloId,
  data: a.data, status: a.status || 'programado',
  feito_em: a.feitoEm || null, feito_por: a.feitoPor || '',
  registro_id: a.registroId || null,
  descartaveis_registros: a.descartaveisRegistros || [],
  nota: a.nota || '',
});

// ── partialToDb: mapeia apenas os campos que diferem ──────────

const CAVALO_MAP    = { proprietarioId: 'proprietario_id', proprietarioIds: 'proprietario_ids', dataSaida: 'data_saida', dataEntrada: 'data_entrada', historicoGestacional: 'historico_gestacional', historicoProprietarios: 'historico_proprietarios', maeId: 'mae_id', dataDesmame: 'data_desmame', pagarOCusto: 'pagar_o_custo' };
const PROPRIETARIO_MAP = { workspaceId: 'workspace_id', nomeCompleto: 'nome_completo', cadastroCompleto: 'cadastro_completo', contratoStatus: 'contrato_status', contratoDocumentId: 'contrato_document_id', contratoUrl: 'contrato_url', contratoAssinadoEm: 'contrato_assinado_em', valorResultadoRepro: 'valor_resultado_repro', valorAluguelReceptora: 'valor_aluguel_receptora' };
const INSUMO_MAP    = { valorCompra: 'valor_compra', valorVenda: 'valor_venda', incluidoMensalidade: 'incluido_mensalidade', formaCobranca: 'forma_cobranca', valorFrasco: 'valor_frasco', validadeAposAbertaDias: 'validade_apos_aberta_dias', capacidadePorFrasco: 'capacidade_por_frasco', kgPorSaco: 'kg_por_saco', indutorOvulacao: 'indutor_ovulacao', workspaceId: 'workspace_id' };
const SERVICO_MAP   = { descartaveisObrigatorios: 'descartaveis_obrigatorios', workspaceId: 'workspace_id' };
const PARTO_MAP     = { eguaId: 'egua_id', potroId: 'potro_id', sexoPotro: 'sexo_potro', nomePotro: 'nome_potro', pesoPotro: 'peso_potro', mamouColostro: 'mamou_colostro', horaPrimeiroLeite: 'hora_primeiro_leite', insumosParto: 'insumos_parto' };
const FUNCIONARIO_MAP = { salarioBase: 'salario_base', regimePagamento: 'regime_pagamento', encargosPct: 'encargos_pct' };
const CUSTO_FIXO_MAP = { dataVencimento: 'data_vencimento', pagoEm: 'pago_em', funcionarioId: 'funcionario_id', encargosPct: 'encargos_pct' };
const EMERGENCIA_MAP = { cavaloId: 'cavalo_id', observacaoUrgente: 'observacao_urgente', abertaEm: 'aberta_em', encerradaEm: 'encerrada_em', autorAbertura: 'autor_abertura' };
const EMERG_MED_MAP  = { emergenciaId: 'emergencia_id', insumoId: 'insumo_id', servicoId: 'servico_id', doseQtd: 'dose_qtd', feitoEm: 'feito_em', feitoPor: 'feito_por', registroId: 'registro_id', procedimentoId: 'procedimento_id', frascoId: 'frasco_id', descartaveisRegistros: 'descartaveis_registros', insumosAdicionais: 'insumos_adicionais' };
const EMERG_AGE_MAP  = { emergenciaId: 'emergencia_id', intervaloHoras: 'intervalo_horas' };
const FRASCO_MAP     = { insumoId: 'insumo_id', cavaloId: 'cavalo_id', emergenciaId: 'emergencia_id', abertoEm: 'aberto_em', validoAte: 'valido_ate', valorCobrado: 'valor_cobrado', registroId: 'registro_id' };
const INSUMO_PROP_MAP   = { proprietarioId: 'proprietario_id', insumoId: 'insumo_id', cavaloIds: 'cavalo_ids', criadoEm: 'criado_em' };
const PROG_PROG_MAP  = { cavaloId: 'cavalo_id', insumoId: 'insumo_id', doseQtd: 'dose_qtd', diaSemana: 'dia_semana', freqDias: 'freq_dias' };
const PROG_APL_MAP   = { programaId: 'programa_id', cavaloId: 'cavalo_id', feitoEm: 'feito_em', feitoPor: 'feito_por', registroId: 'registro_id', descartaveisRegistros: 'descartaveis_registros' };

export function partialToDb(partial, keyMap) {
  const result = {};
  for (const [k, v] of Object.entries(partial)) {
    if (v === undefined) continue; // não sobrescreve campos no DB com NULL acidentalmente
    const mapped = keyMap[k];
    if (!mapped && /[A-Z]/.test(k)) {
      // Chave camelCase sem mapeamento → provavelmente bug. Loga e pula para
      // evitar erro "column does not exist" no Supabase.
      // eslint-disable-next-line no-console
      console.warn(`[partialToDb] chave camelCase sem mapeamento, ignorando: ${k}`);
      continue;
    }
    result[mapped || k] = v;
  }
  return result;
}

export { CAVALO_MAP, PROPRIETARIO_MAP, INSUMO_MAP, SERVICO_MAP, PARTO_MAP, FUNCIONARIO_MAP, CUSTO_FIXO_MAP, EMERGENCIA_MAP, EMERG_MED_MAP, EMERG_AGE_MAP, FRASCO_MAP, INSUMO_PROP_MAP, PROG_PROG_MAP, PROG_APL_MAP };

// ── Helpers genéricos ─────────────────────────────────────────

// Pagina por baixo do teto do PostgREST (default 1000 linhas/req) — assim não
// truncamos a base do cliente quando tem >1000 registros numa tabela (ex.: muitas
// faturas após o auto-close).
export async function fetchAll(table, mapper, hardLimit = 50000) {
  const PAGE = 1000;
  const out = [];
  const vistos = new Set();
  let offset = 0;
  // Ordena por id: sem ORDER BY o Postgres não garante a mesma ordem entre
  // páginas, então uma linha podia vir 2× (insumo duplicado na fatura) e
  // outra sumir. Se a tabela não tiver coluna id, cai para sem ordem.
  let ordenar = true;
  while (offset < hardLimit) {
    let q = supabase.from(table).select('*');
    if (ordenar) q = q.order('id', { ascending: true });
    const { data, error } = await q.range(offset, offset + PAGE - 1);
    if (error) {
      const msg = String(error.message || '');
      if (ordenar && /column .*id.* does not exist/i.test(msg)) { ordenar = false; continue; }
      // Tabela ainda não criada (migração pendente): trata como vazia, como antes.
      if (offset === 0 && /relation .* does not exist|Could not find the table/i.test(msg)) {
        console.warn(`fetchAll ${table}: tabela ausente`);
        return [];
      }
      // Falha no meio da paginação: antes retornava dados PARCIAIS em silêncio
      // (e o auto-fechar congelava faturas incompletas). Agora falha alto.
      console.error(`fetchAll ${table}:`, msg);
      throw new Error(`Falha ao carregar "${table}": ${msg}`);
    }
    const rows = data || [];
    for (const r of rows) {
      const k = r?.id;
      if (k != null) { if (vistos.has(k)) continue; vistos.add(k); }
      out.push(r);
    }
    if (rows.length < PAGE) break; // fim
    offset += PAGE;
  }
  return mapper ? out.map(mapper) : out;
}

// Traduz erros comuns do Postgres para PT-BR amigável.
const _traduzErro = (raw) => {
  if (!raw) return 'Erro desconhecido';
  const s = String(raw);
  if (s.includes('duplicate key') || s.includes('23505')) return 'Já existe um registro com esse identificador.';
  if (s.includes('violates foreign key') || s.includes('23503')) return 'Referência inválida (item vinculado não existe).';
  if (s.includes('not-null') || s.includes('23502')) return 'Campo obrigatório em branco.';
  if (s.includes('relation') && s.includes('does not exist')) return 'Tabela ausente no banco — rode a migração SQL.';
  if (s.includes('column') && s.includes('does not exist')) return 'Coluna ausente no banco — rode a migração SQL.';
  if (s.includes('invalid input syntax')) return 'Formato inválido em algum campo.';
  if (_isNetworkError(s)) return 'Sem conexão com o servidor.';
  return s;
};

// Traduz erros específicos de upload no Supabase Storage
const _traduzErroUpload = (raw) => {
  if (!raw) return 'Erro desconhecido no upload';
  const s = String(raw);
  if (s.includes('row-level security') || s.includes('403') || /bucket.*not\s*found/i.test(s)) {
    return 'Arquivo não foi enviado — o bucket "exames" precisa ser criado no Supabase Storage (peça ao admin).';
  }
  if (/exceed|too large/i.test(s)) return 'Arquivo muito grande para o servidor.';
  if (_isNetworkError(s)) return 'Sem conexão para enviar o arquivo.';
  return s;
};

const notifyDbError = (op, table, msg) => {
  const friendly = _traduzErro(msg);
  console.error(`${op} ${table}:`, msg);
  window.dispatchEvent(new CustomEvent('db-error', { detail: { op, table, msg: friendly, raw: msg } }));
};

export const notifyUploadError = (table, msg) => {
  const friendly = _traduzErroUpload(msg);
  console.error(`upload ${table}:`, msg);
  window.dispatchEvent(new CustomEvent('db-error', { detail: { op: 'upload', table, msg: friendly, raw: msg } }));
};

// ── Resiliência de rede: retry + outbox persistente ──────────
// "Load failed" = Safari/iOS · "Failed to fetch" = Chrome · "NetworkError" = Firefox.
// No haras a rede oscila e o iOS mata fetches quando a tela bloqueia — por isso
// toda escrita tenta de novo e, se seguir sem rede, entra numa fila no
// localStorage que sincroniza sozinha quando a conexão volta.
const _isNetworkError = (msg) =>
  /load failed|failed to fetch|networkerror|network request failed|fetch failed|network connection was lost|timed out|timeout|aborted|socket/i
    .test(String(msg || ''));

const OUTBOX_KEY = 'epona_outbox_v1';
const _loadOutbox = () => {
  try { const p = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]'); return Array.isArray(p) ? p : []; }
  catch { return []; }
};
let _outbox = _loadOutbox();
const _saveOutbox = () => {
  try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(_outbox)); } catch { /* storage cheio */ }
};

export const outboxPendentes = () => _outbox.length;

const _sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Executa uma operação. `idempotent`: em retries/replays, inserts viram upsert
// ignoreDuplicates — se a 1ª tentativa chegou ao servidor mas a resposta se
// perdeu, o replay não cria erro de chave duplicada.
const _attempt = async (item, idempotent) => {
  const { op, table, row, id, changes } = item;
  // Depuração em campo: `window.__eponaSimulaOffline = true` no console força
  // falha de rede para validar a fila offline sem desligar o Wi-Fi.
  if (typeof window !== 'undefined' && window.__eponaSimulaOffline) {
    return { ok: false, msg: 'TypeError: Load failed (simulado)' };
  }
  try {
    let q;
    if (op === 'insert') {
      q = idempotent
        ? supabase.from(table).upsert([row], { onConflict: 'id', ignoreDuplicates: true })
        : supabase.from(table).insert([row]);
    } else if (op === 'insertIgnore') {
      q = supabase.from(table).upsert([row], { onConflict: 'id', ignoreDuplicates: true });
    } else if (op === 'upsert') {
      q = supabase.from(table).upsert([row]);
    } else if (op === 'update') {
      q = supabase.from(table).update(changes).eq('id', id);
    } else if (op === 'delete') {
      q = supabase.from(table).delete().eq('id', id);
    } else {
      return { ok: false, msg: `operação desconhecida: ${op}` };
    }
    const { error } = await q;
    return error ? { ok: false, msg: error.message } : { ok: true };
  } catch (e) {
    return { ok: false, msg: e?.message || String(e) };
  }
};

const _enqueue = (item) => {
  _outbox.push({ ...item, ts: Date.now() });
  _saveOutbox();
  window.dispatchEvent(new CustomEvent('db-queued', { detail: { op: item.op, table: item.table, pendentes: _outbox.length } }));
};

// Fluxo de toda escrita: tenta → retry com backoff → enfileira se for rede.
// Erros de dados (não-rede) continuam indo para o toast de erro.
const _run = async (item) => {
  let res = await _attempt(item, false);
  if (res.ok) return true;
  if (!_isNetworkError(res.msg)) { notifyDbError(item.op, item.table, res.msg); return false; }
  for (const delay of [800, 2500]) {
    await _sleep(delay);
    res = await _attempt(item, true);
    if (res.ok) return true;
    if (!_isNetworkError(res.msg)) { notifyDbError(item.op, item.table, res.msg); return false; }
  }
  _enqueue(item);
  return true; // dado preservado na fila — será sincronizado
};

// A fila só sobe com uma conta da equipe logada: sem login o banco recusa
// (e a fila descartaria os itens como "erro de dados").
let _sincronizacaoLiberada = false;
export const liberarSincronizacao = (liberada) => {
  _sincronizacaoLiberada = !!liberada;
  if (_sincronizacaoLiberada) setTimeout(() => { flushOutbox(); }, 500);
};

let _flushing = false;
export const flushOutbox = async () => {
  if (!_sincronizacaoLiberada) return;
  if (_flushing || _outbox.length === 0) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  _flushing = true;
  try {
    while (_outbox.length > 0) {
      const item = _outbox[0];
      const res = await _attempt(item, true);
      if (!res.ok && _isNetworkError(res.msg)) break; // ainda sem rede — tenta depois
      if (!res.ok) notifyDbError(item.op, item.table, res.msg); // erro de dados: descarta p/ não travar a fila
      _outbox.shift();
      _saveOutbox();
      window.dispatchEvent(new CustomEvent('db-synced', { detail: { op: item.op, table: item.table, pendentes: _outbox.length } }));
    }
  } finally {
    _flushing = false;
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { flushOutbox(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') flushOutbox();
  });
  setInterval(() => { flushOutbox(); }, 30000);
  setTimeout(() => { flushOutbox(); }, 3000); // pendências de sessões anteriores
}

export const dbInsert = (table, row) => _run({ op: 'insert', table, row });

export const dbUpdate = (table, id, changes) => {
  if (!changes || Object.keys(changes).length === 0) return Promise.resolve(true); // no-op
  return _run({ op: 'update', table, id, changes });
};

export const dbDelete = (table, id) => _run({ op: 'delete', table, id });

export const dbUpsert = (table, row) => _run({ op: 'upsert', table, row });

// Insert silently ignoring PK conflict — used for auto-generated avisos
export const dbInsertIgnore = (table, row) => _run({ op: 'insertIgnore', table, row });
