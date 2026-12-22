// app.jsx — Main App Epona shell
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTweaks, TweaksPanel, TweakSection, TweakRadio, TweakSelect } from './tweaks-panel';
import { AddInsumoScreen, EditarInsumoScreen } from './insumo-form';
import {
  HomeScreen, CavalosScreen, CavaloDetalheScreen, EditarCavaloScreen, AddCavaloScreen,
  ProprietarioScreen,
  CadastrosScreen, CadProprietariosScreen, CadInsumosScreen, CadMensalidadesScreen, CadCavalosScreen, CadEmpresaScreen,
  FinanceiroScreen, FaturaDetalheScreen, ConsumoScreen,
  HistoricoScreen,
  TabBar, OperacionalTabBar,
  calcMensalidadeProporcional, calcPerfilMes, cavaloAtivoNoMes, calcFaturaProprietario, montarLinhasFechamento,
} from './screens';
import { isProprietarioProprio } from './utils/empresa';
import { aplicarRemocoes, cobrancasPendentes } from './utils/cobrancasRepro';
import { TIPO_BOTIJAO, TIPO_PALHETA_BOTIJAO, TIPO_MOVIMENTO_BOTIJAO, fromDbBotijaoRepro, toDbBotijaoRepro, dadosIaApagada } from './botijao-repro';
import { DecoracaoNatal } from './natal';
// Cobranças de reprodução/parto que nunca foram lançadas: recupera a partir
// desta data (faturas de setembro/2026 em diante).
const COBRANCAS_PENDENTES_DESDE = '2026-09-01';

// Cutoff: faturas com competência >= esta data ganham lançamento de entrada vinculado.
// Faturas anteriores são fechadas (auto ou manualmente) sem lançar em Entradas.
const CUTOFF_LANCAMENTO = '2026-06'; // junho/2026 em diante
const isCompetenciaAptaParaLancamento = (ano, mes) => `${ano}-${String(mes).padStart(2, '0')}` >= CUTOFF_LANCAMENTO;
import { AvisosScreen, MovimentacaoScreen } from './extra-screens';
import { ListaComprasScreen } from './compras';
import { CustosFixosScreen } from './custos-fixos';
import { RegistrarHub, RegistrarPorCavalo, RegistrarPorInsumo, RegistrarPorSetor } from './register';
import { LoginScreen, ROLE_COLORS } from './auth';
import { NutricionalScreen } from './nutricional';
import { InsumosProprietarioScreen } from './insumos-proprietario';
import { PedidoRacaoScreen } from './pedido-racao';
import { coberturaGeral, anotarInsumosDoDono } from './utils/insumosProp';
import { FuncionariosScreen, FuncionarioDetalheScreen, PlannerScreen, MinhaContaScreen } from './funcionarios';
import { CadVetsExternosScreen } from './repro-admin';
import { RegistrarPartoScreen, PartoDetalheScreen } from './partos';
import { GestacaoPartosScreen, EguaGestanteDetalheScreen } from './gestacao';
import { TrocarSenhaScreen, CadastroCompletoScreen, AssinaturaContratoScreen } from './proprietario-onboarding';
import { ProprietarioApp } from './proprietario-app';
import { ReproApp, TrocarSenhaVetScreen, TIPO_VISITA_AGENDADA, dadosEspelhoEponaStud, KanbanReproEponaStud, ReproEspelhoEponaStud } from './repro-app';
import { VeterinariaScreen } from './veterinaria';
import { CronogramaVetScreen } from './cronograma-vet';
import { CadServicosScreen, RegistrarProcedimentoScreen } from './servicos';
import { seedDatabase } from './utils/seedDatabase';
import { supabase } from './utils/supabase';
import {
  fetchAll, dbInsert, dbInsertIgnore, dbUpdate, dbDelete,
  fromDbCavalo, fromDbProprietario, fromDbInsumo, fromDbServico, fromDbFuncionario,
  fromDbVetExterno, toDbVetExterno,
  fromDbLocalRepro, toDbLocalRepro,
  fromDbCentralRepro, toDbCentralRepro,
  fromDbOrcamentoRepro, toDbOrcamentoRepro,
  fromDbGenealogicoRepro, toDbGenealogicoRepro,
  fromDbVetKmLocal, toDbVetKmLocal,
  fromDbAvisoRepro, toDbAvisoRepro,
  fromDbRegistro, fromDbProcedimento, fromDbParto, fromDbMovimentacao, fromDbEvento,
  fromDbFaturaFechada, toDbFaturaFechada,
  fromDbFaturaRepro, toDbFaturaRepro,
  fromDbAjusteFaturaRepro, toDbAjusteFaturaRepro,
  fromDbContratoAssessoria, toDbContratoAssessoria,
  fromDbVisitaClinica, toDbVisitaClinica,
  fromDbLancamento, toDbLancamento,
  fromDbRecorrencia, toDbRecorrencia,
  fromDbEstoqueCompra, toDbEstoqueCompra,
  fromDbAviso, toDbAviso,
  fromDbListaCompra, toDbListaCompra,
  fromDbAtividade, toDbAtividade,
  fromDbConfiguracao, toDbConfiguracao,
  fromDbProtocoloVacinacao, toDbProtocoloVacinacao,
  fromDbCampanhaVacinacao, toDbCampanhaVacinacao,
  fromDbVacinacaoAnimal, toDbVacinacaoAnimal,
  fromDbProtocoloVermifugacao, toDbProtocoloVermifugacao,
  fromDbVermifugacaoAnimal, toDbVermifugacaoAnimal,
  fromDbOpg, toDbOpg,
  fromDbCustoFixo, toDbCustoFixo,
  fromDbEmergencia, toDbEmergencia,
  fromDbEmergenciaMedicacao, toDbEmergenciaMedicacao,
  fromDbEmergenciaParamAgenda, toDbEmergenciaParamAgenda,
  fromDbEmergenciaParametro, toDbEmergenciaParametro,
  fromDbEmergenciaNota, toDbEmergenciaNota,
  fromDbEmergenciaExame, toDbEmergenciaExame,
  fromDbFrascoAberto, toDbFrascoAberto,
  fromDbInsumoProp, toDbInsumoProp,
  fromDbProgesteronaPrograma, toDbProgesteronaPrograma,
  fromDbProgesteronaAplicacao, toDbProgesteronaAplicacao,
  EMERGENCIA_MAP, EMERG_MED_MAP, EMERG_AGE_MAP, FRASCO_MAP, INSUMO_PROP_MAP,
  PROG_PROG_MAP, PROG_APL_MAP,
  dbUpsert, notifyUploadError, outboxPendentes, liberarSincronizacao,
  toDbCavalo, toDbProprietario, toDbInsumo, toDbServico, toDbFuncionario,
  toDbRegistro, toDbProcedimento, toDbParto, toDbMovimentacao, toDbEvento,
  partialToDb, CAVALO_MAP, PROPRIETARIO_MAP, INSUMO_MAP, SERVICO_MAP, PARTO_MAP, FUNCIONARIO_MAP, CUSTO_FIXO_MAP,
} from './utils/db';
import { subscribeToPush, sendPush } from './utils/push';
import {
  getActiveSession, getSessions, upsertActive, updateActiveUser, removeSession, clearAllSessions,
  atualizarTokensDaConta, descartarSessoesSemToken, getSessionByKey,
} from './utils/multiSession';
import { carregarMeuAcesso, completarCadastroProprietario, carregarDadosRateio } from './auth-conta';
import { DecoracaoHalloween } from './halloween';
import { ID_CONFIG_CUSTO_OPERACIONAL, ID_DETALHE_CUSTO_OPERACIONAL, totaisDaLinha, detalheDaLinha, ehLinhaDetalheCustoOperacional, gravarValorFixo, totaisDoDetalhe, totaisIguais, salariosDoCadastro, divergenciaSalarios } from './utils/custoOperacional';

const TWEAKS_DEFAULTS = /*EDITMODE-BEGIN*/{
  "density": "comfortable",
  "defaultFlow": "cavalo"
}/*EDITMODE-END*/;

function AppEpona() {
  const recentlyUpdatedPartos = useRef(new Set());
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [tab, setTab] = useState('home');
  const [screen, setScreen] = useState('home');
  const [selected, setSelected] = useState(null);

  const [cavalos, setCavalos] = useState([]);
  const [proprietarios, setProprietarios] = useState([]);
  const [registros, setRegistros] = useState([]);
  const [avisos, setAvisos] = useState([]);
  const [compras, setCompras] = useState([]);
  const [atividades, setAtividades] = useState([]);
  const [movimentacoes, setMovimentacoes] = useState([]);
  const [insumos, setInsumos] = useState([]);
  const [funcionarios, setFuncionarios] = useState([]);
  // Vets externos (Epona Repro Team) e locais que atendem — workspace 'repro'
  const [vetsExternos, setVetsExternos] = useState([]);
  const [locaisRepro, setLocaisRepro] = useState([]);
  const [centraisRepro, setCentraisRepro] = useState([]);
  const [orcamentosRepro, setOrcamentosRepro] = useState([]);
  const [genealogicosRepro, setGenealogicosRepro] = useState([]);
  const [vetKmLocais, setVetKmLocais] = useState([]);
  const [avisosRepro, setAvisosRepro] = useState([]);
  const [notas, setNotas] = useState({});
  const [eventos, setEventos] = useState([]);
  const [partos, setPartos] = useState([]);
  // Espelho síncrono de partos: updateParto precisa do registro mesclado
  // fora do updater do setState (o React só roda o updater na hora na 1ª vez).
  const partosRef = useRef([]);
  partosRef.current = partos;
  const [servicos, setServicos] = useState([]);
  const [procedimentos, setProcedimentos] = useState([]);
  const [faturasFechadas, setFaturasFechadas] = useState([]);
  const [faturasRepro, setFaturasRepro] = useState([]);
  const [ajustesFaturasRepro, setAjustesFaturasRepro] = useState([]);
  const [contratosAssessoria, setContratosAssessoria] = useState([]);
  const [visitasClinicas, setVisitasClinicas] = useState([]);
  const [lancamentos, setLancamentos] = useState([]);
  const [recorrencias, setRecorrencias] = useState([]);
  const [estoqueCompras, setEstoqueCompras] = useState([]);
  const [empresaInfo, setEmpresaInfo] = useState({});
  // Valor fixo do custo operacional rateado. detalheCO = salários,
  // encargos, outros e adicional (linha especial de custos_fixos; null se
  // nunca foi configurado) — é a fonte da verdade e o admin fatura por
  // ele. custoOperacional = cópia só dos totais por versão (configuracoes
  // 'custo_operacional'), para os outros perfis, como a estimativa do app
  // do proprietário.
  const [custoOperacional, setCustoOperacional] = useState(null);
  const [detalheCO, setDetalheCO] = useState(null);
  // Cada gravação do valor fixo invalida leituras que já estavam em curso
  // (senão uma resposta atrasada desfaria o que acabou de ser salvo).
  const geracaoValorFixoRef = useRef(0);
  const papelRef = useRef(null);
  papelRef.current = currentUser?.role;
  // true quando a leitura falhou: não fecha fatura nem regrava a config às cegas.
  const [custoOperacionalErro, setCustoOperacionalErro] = useState(false);
  const [nutricaoOrdem, setNutricaoOrdem] = useState([]);
  const [protocolosVacinacao, setProtocolosVacinacao] = useState([]);
  const [campanhasVacinacao, setCampanhasVacinacao] = useState([]);
  const [vacinacoesAnimais, setVacinacoesAnimais] = useState([]);
  const [protocolosVermifugacao, setProtocolosVermifugacao] = useState([]);
  const [vermifugacoesAnimais, setVermifugacoesAnimais] = useState([]);
  const [opgs, setOpgs] = useState([]);
  const [medicoes, setMedicoes] = useState([]);
  const [anotacoesClinicas, setAnotacoesClinicas] = useState([]);
  const [exames, setExames] = useState([]);
  const [registrosReproducao, setRegistrosReproducao] = useState([]);
  // Visitas agendadas do Repro Team (só agenda/kanban). Ficam na mesma
  // tabela (tipo 'visita_agendada'), mas em estado separado pra nunca
  // entrarem em cobranças, estatísticas ou histórico de procedimentos.
  const [agendamentosRepro, setAgendamentosRepro] = useState([]);
  // Botijão de sêmen do Repro Team: botijões, lotes de palhetas e o
  // histórico de movimentações moram na tabela botijao_repro
  // (reproducao_registros exige égua em todo registro).
  const [botijoesRepro, setBotijoesRepro] = useState([]);
  const [palhetasRepro, setPalhetasRepro] = useState([]);
  const [movimentosBotijaoRepro, setMovimentosBotijaoRepro] = useState([]);
  // null = tabela do botijão pronta; 'sem_tabela' = falta a migração;
  // outro texto = erro ao carregar. Enquanto não está pronta, a tela avisa
  // e nada é gravado.
  const [botijaoReproAviso, setBotijaoReproAviso] = useState('carregando');
  const [custosFixos, setCustosFixos] = useState([]);
  const [emergencias, setEmergencias] = useState([]);
  const [emergMedicacoes, setEmergMedicacoes] = useState([]);
  const [emergAgendas, setEmergAgendas] = useState([]);
  const [emergParametros, setEmergParametros] = useState([]);
  const [emergNotas, setEmergNotas] = useState([]);
  const [emergExames, setEmergExames] = useState([]);
  const [frascosAbertos, setFrascosAbertos] = useState([]);
  const [insumosProp, setInsumosProp] = useState([]);

  // Insumos trazidos pelo proprietário: anexa a cada registro quanto o
  // estoque dele cobre. Feito aqui, na origem, porque calcFaturaProprietario
  // é chamada de seis lugares — passar o estoque por todos convidaria a
  // esquecer um, e esquecer significa cobrar o dono por algo que ele trouxe.
  const registrosComCobertura = useMemo(() => {
    const cob = coberturaGeral(insumosProp, cavalos, registros);
    if (!cob.size) return registros;
    return registros.map(r => cob.has(r.id) ? { ...r, qtdCobertaProp: cob.get(r.id) } : r);
  }, [registros, insumosProp, cavalos]);
  // Mesma ideia para a nutrição: nos cavalos vinculados, anota quais
  // insumos vêm do estoque do proprietário (insumosDoDono), para a fatura
  // e o custo do haras não cobrarem o suplemento/periódico dele. Sai do
  // estoque, então não depende da ordem em que dieta e estoque foram
  // cadastrados. Só leitura: o campo não existe no banco.
  const cavalosComInsumoProp = useMemo(
    () => anotarInsumosDoDono(cavalos, insumosProp),
    [cavalos, insumosProp],
  );
  const [progProgramas, setProgProgramas] = useState([]);
  const [progAplicacoes, setProgAplicacoes] = useState([]);
  const [loadError, setLoadError] = useState(null);
  // Proprietário: base do custo fixo rateado da fatura em aberto (o banco não
  // entrega custos nem cavalos dos outros — só este resumo, sem nomes/valores).
  const [rateioProp, setRateioProp] = useState(null);
  // Aviso na tela de login (ex.: sessões antigas descartadas, sessão expirada).
  const [avisoLogin, setAvisoLogin] = useState('');
  const hoje = new Date();
  const [faturaRef, setFaturaRef] = useState({ ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 });
  // Mês de destino ao registrar insumo/procedimento a partir de uma fatura ('YYYY-MM' ou null = hoje)
  const [mesRegistroDestino, setMesRegistroDestino] = useState(null);

  // Tela "Reprodução · Epona Stud" (espelho do Repro Team no Haras): para
  // onde o Voltar leva e, se veio de um card do kanban, qual evento abrir.
  const [espelhoAbrir, setEspelhoAbrir] = useState(null);
  const [novoCavaloPendente, setNovoCavaloPendente] = useState(null);
  const [pendingEntradaCavalo, setPendingEntradaCavalo] = useState(false);
  const [fluxo, setFluxo] = useState(null);
  const [tweaks, setTweak] = useTweaks(TWEAKS_DEFAULTS);
  const [dbErrorMsg, setDbErrorMsg] = useState(null);
  const [dbSyncMsg, setDbSyncMsg] = useState(null);

  React.useEffect(() => {
    const syncTimer = { id: null };
    const showSync = (msg, ms) => {
      setDbSyncMsg(msg);
      if (syncTimer.id) clearTimeout(syncTimer.id);
      syncTimer.id = setTimeout(() => setDbSyncMsg(null), ms);
    };
    const onError = (e) => {
      setDbErrorMsg(`Erro ao salvar (${e.detail.table}): ${e.detail.msg}`);
      setTimeout(() => setDbErrorMsg(null), 6000);
    };
    const onQueued = (e) => {
      showSync(`Sem conexão — ${e.detail.pendentes} alteraç${e.detail.pendentes > 1 ? 'ões' : 'ão'} salva${e.detail.pendentes > 1 ? 's' : ''} no aparelho. Sincroniza sozinho quando a internet voltar.`, 7000);
    };
    const onSynced = (e) => {
      if (e.detail.pendentes === 0) showSync('✓ Tudo sincronizado com o servidor.', 4000);
    };
    window.addEventListener('db-error', onError);
    window.addEventListener('db-queued', onQueued);
    window.addEventListener('db-synced', onSynced);
    return () => {
      window.removeEventListener('db-error', onError);
      window.removeEventListener('db-queued', onQueued);
      window.removeEventListener('db-synced', onSynced);
    };
  }, []);

 // Cadastro dos clientes + dados pessoais (CPF, RG, endereço…), que ficam numa
 // tabela à parte: só admin e o próprio cliente recebem; para os demais vem vazia.
 const carregarProprietarios = async () => {
   const [linhas, pessoais] = await Promise.all([
     fetchAll('proprietarios'),
     fetchAll('proprietarios_dados_pessoais'),
   ]);
   const porId = new Map((pessoais || []).map(d => [d.proprietario_id, d]));
   return (linhas || []).map(p => fromDbProprietario({ ...p, ...(porId.get(p.id) || {}) }));
 };
 // Operacional: o próprio cadastro inteiro; dos colegas só nome, função,
 // aniversário e escala (sem salário), para o planner.
 const carregarEquipeOperacional = async () => {
   const [proprio, { data: publica, error }] = await Promise.all([
     fetchAll('funcionarios', fromDbFuncionario),
     supabase.rpc('equipe_publica'),
   ]);
   if (error) return proprio;
   const ids = new Set(proprio.map(f => f.id));
   return [...proprio, ...(publica || []).filter(f => !ids.has(f.id)).map(fromDbFuncionario)];
 };

 // Botijão de sêmen (Veterinária → Botijão do Repro Team), tabela própria.
 // Nunca derruba a carga do app: sem a migração, ou com erro, a tela avisa.
 const carregarBotijaoRepro = async () => {
   try {
     const { error } = await supabase.from('botijao_repro').select('id').limit(1);
     if (error) {
       const msg = String(error.message || '');
       console.warn('botijao_repro:', msg);
       return { rows: [], aviso: /relation .* does not exist|Could not find the table/i.test(msg) ? 'sem_tabela' : (msg || 'erro') };
     }
     return { rows: await fetchAll('botijao_repro', fromDbBotijaoRepro), aviso: null };
   } catch (e) {
     console.warn('botijao_repro:', e);
     return { rows: [], aviso: String(e?.message || e || 'erro') };
   }
 };

 // ── Carregamento inicial ──────────────────────────────────────
 // Só roda com alguém logado: o banco entrega a cada conta apenas o que ela
 // pode ver (proprietário recebe só os dados dele; tabelas da equipe vêm vazias).
const loadAllData = async (user = currentUser) => {
  const ehProprietario = user?.role === 'proprietario';
  const ehOperacional = user?.role === 'operacional';
  // Financeiro (lançamentos, custos, faturas) só para quem enxerga: não roda
  // as migrações automáticas no aparelho do proprietário nem do operacional.
  const veFinanceiro = !ehProprietario && !ehOperacional;
  try {
    const [cavalosData, propsData, insumosData, servicosData, funcData,
      registrosData, partosData, eventosData, movsData, procsData, ffData, avisosData, comprasData, atividadesData, lancamentosData, recorrenciasData, estoqueComprasData, configResult,
      protocolosVacData, campanhasVacData, vacinacoesAnimaisData,
      protocolosVermData, vermifugacoesData, opgsData, medicoesData, anotacoesData, examesData, reprosData, custosFixosData,
      emergenciasData, emergMedData, emergAgeData, emergParData, emergNotasData, emergExamesData, frascosData, supPropData,
      progProgramasData, progAplicacoesData,
      vetsExternosData, locaisReproData, centraisReproData, orcamentosReproData, genealogicosReproData, vetKmLocaisData,
      avisosReproData, faturasReproData, ajustesFaturasReproData,
      contratosAssessoriaData, visitasClinicasData, botijaoReproData, custoOperacionalResult,
    ] = await Promise.all([
      fetchAll('cavalos', fromDbCavalo),
      carregarProprietarios(),
      // Proprietário e operacional não leem a tabela (custo de compra, markup,
      // fornecedor): recebem o catálogo só com preço de venda.
      ehProprietario || ehOperacional
        ? supabase.rpc('catalogo_insumos').then(({ data, error }) => (
          error ? fetchAll('insumos', fromDbInsumo) : (data || []).map(fromDbInsumo)
        ))
        : fetchAll('insumos', fromDbInsumo),
      fetchAll('servicos', fromDbServico),
      ehOperacional ? carregarEquipeOperacional() : fetchAll('funcionarios', fromDbFuncionario),
      fetchAll('registros', fromDbRegistro),
      fetchAll('partos', fromDbParto),
      fetchAll('eventos', fromDbEvento),
      fetchAll('movimentacoes', fromDbMovimentacao),
      fetchAll('procedimentos', fromDbProcedimento),
      fetchAll('faturas_fechadas', fromDbFaturaFechada),
      fetchAll('avisos', fromDbAviso, 5000),
      fetchAll('lista_compras', fromDbListaCompra),
      fetchAll('atividades', fromDbAtividade),
      fetchAll('financeiro_lancamentos', fromDbLancamento),
      fetchAll('lancamentos_recorrentes', fromDbRecorrencia),
      fetchAll('estoque_compras', fromDbEstoqueCompra),
      supabase.from('configuracoes').select('*').eq('id', 'global').maybeSingle().then(res => res).catch(() => ({ data: null })),
      fetchAll('protocolos_vacinacao', fromDbProtocoloVacinacao),
      fetchAll('campanhas_vacinacao', fromDbCampanhaVacinacao),
      fetchAll('vacinacoes_animais', fromDbVacinacaoAnimal),
      fetchAll('protocolos_vermifugacao', fromDbProtocoloVermifugacao),
      fetchAll('vermifugacoes_animais_verm', fromDbVermifugacaoAnimal),
      fetchAll('opgs', fromDbOpg),
      fetchAll('medicoes', r => ({ id: r.id, cavaloId: r.cavalo_id, dataRegistro: r.data_registro, peso: r.peso, alturaCernelha: r.altura_cernelha, perimetroCanela: r.perimetro_canela, perimetroAbdominal: r.perimetro_abdominal, perimetroToracico: r.perimetro_toracico, perimetroPescoco1: r.perimetro_pescoco_1, perimetroPescoco2: r.perimetro_pescoco_2, perimetroPescoco3: r.perimetro_pescoco_3, gorduraBaseCauda: r.gordura_base_cauda, gorduraCostelas: r.gordura_costelas, gorduraPescoco: r.gordura_pescoco, observacoes: r.observacoes, registradoPor: r.registrado_por, visitaClinicaId: r.visita_clinica_id || null })),
      fetchAll('anotacoes_clinicas', r => ({ id: r.id, cavaloId: r.cavalo_id, data: r.data, hora: r.hora || '', tipo: r.tipo || 'Outro', gravidade: r.gravidade || '', titulo: r.titulo, descricao: r.descricao || '', autor: r.autor || '', mes: r.mes, insumosCriados: r.insumos_criados || [], procsCriados: r.procs_criados || [], visitaClinicaId: r.visita_clinica_id || null })),
      fetchAll('exames_complementares', r => ({ id: r.id, cavaloId: r.cavalo_id, data: r.data, tipo: r.tipo, descricao: r.descricao || '', arquivoUrl: r.arquivo_url || '', arquivoNome: r.arquivo_nome || '', arquivoTipo: r.arquivo_tipo || '', mes: r.mes })),
      fetchAll('reproducao_registros', r => ({ id: r.id, eguaId: r.egua_id, data: r.data, tipo: r.tipo, dados: typeof r.dados === 'string' ? JSON.parse(r.dados || '{}') : (r.dados || {}), insumosUsados: typeof r.insumos_usados === 'string' ? JSON.parse(r.insumos_usados || '[]') : (r.insumos_usados || []), dataRetorno: r.data_retorno || null, autor: r.autor || '', mes: r.mes, workspaceId: r.workspace_id || 'haras', vetId: r.vet_id || null, localId: r.local_id || null })),
      fetchAll('custos_fixos', fromDbCustoFixo),
      fetchAll('emergencias', fromDbEmergencia),
      fetchAll('emergencia_medicacoes', fromDbEmergenciaMedicacao),
      fetchAll('emergencia_param_agenda', fromDbEmergenciaParamAgenda),
      fetchAll('emergencia_parametros', fromDbEmergenciaParametro),
      fetchAll('emergencia_notas', fromDbEmergenciaNota),
      fetchAll('emergencia_exames', fromDbEmergenciaExame),
      fetchAll('frascos_abertos', fromDbFrascoAberto),
      fetchAll('suplementos_proprietario', fromDbInsumoProp).catch(() => []),
      fetchAll('progesterona_programas', fromDbProgesteronaPrograma),
      fetchAll('progesterona_aplicacoes', fromDbProgesteronaAplicacao),
      fetchAll('vets_externos', fromDbVetExterno),
      fetchAll('locais_repro', fromDbLocalRepro),
      fetchAll('centrais_repro', fromDbCentralRepro).catch(() => []),
      fetchAll('orcamentos_repro', fromDbOrcamentoRepro).catch(() => []),
      fetchAll('genealogicos_repro', fromDbGenealogicoRepro).catch(() => []),
      fetchAll('vet_km_por_local', fromDbVetKmLocal),
      fetchAll('avisos_repro', fromDbAvisoRepro),
      fetchAll('faturas_repro', fromDbFaturaRepro),
      fetchAll('faturas_repro_ajustes', fromDbAjusteFaturaRepro).catch(() => []),
      fetchAll('contratos_assessoria', fromDbContratoAssessoria),
      fetchAll('visitas_clinicas', fromDbVisitaClinica),
      user?.role === 'repro' ? carregarBotijaoRepro() : Promise.resolve({ rows: [], aviso: null }),
      supabase.from('configuracoes').select('*').eq('id', ID_CONFIG_CUSTO_OPERACIONAL).maybeSingle().then(res => res).catch(e => ({ data: null, error: e })),
    ]);
    setCavalos(cavalosData || []);
    let proprietariosVisiveis = propsData || [];
    if (ehProprietario) {
      // O proprietário só lê o próprio cadastro; dos coproprietários dos
      // cavalos dele vem só o nome (senão a ficha mostra "Sem proprietário").
      const { data: copro, error: erroCopro } = await supabase.rpc('nomes_coproprietarios');
      if (!erroCopro && copro?.length) {
        const ids = new Set(proprietariosVisiveis.map(p => p.id));
        proprietariosVisiveis = [...proprietariosVisiveis,
          ...copro.filter(c => !ids.has(c.id)).map(c => fromDbProprietario({ id: c.id, nome: c.nome }))];
      }
    }
    setProprietarios(proprietariosVisiveis);
    setInsumos(insumosData || []);
    setServicos(servicosData || []);
    setFuncionarios(funcData || []);
    setRegistros(registrosData || []);
    setPartos(partosData || []);
    setEventos(eventosData || []);
    setMovimentacoes(movsData || []);
    setProcedimentos(procsData || []);
    setFaturasFechadas(ffData || []);
    setAvisos(avisosData || []);
    setCompras(comprasData || []);
    setAtividades(atividadesData || []);
    setRecorrencias(recorrenciasData || []);
    setProtocolosVacinacao(protocolosVacData || []);
    setCampanhasVacinacao(campanhasVacData || []);
    setVacinacoesAnimais(vacinacoesAnimaisData || []);
    setProtocolosVermifugacao(protocolosVermData || []);
    setVermifugacoesAnimais(vermifugacoesData || []);
    setOpgs(opgsData || []);
    setMedicoes(medicoesData || []);
    setAnotacoesClinicas(anotacoesData || []);
    setExames(examesData || []);
    const tiposForaDoCaderno = new Set([TIPO_VISITA_AGENDADA, TIPO_BOTIJAO, TIPO_PALHETA_BOTIJAO]);
    setRegistrosReproducao((reprosData || []).filter(r => !tiposForaDoCaderno.has(r.tipo)));
    setAgendamentosRepro((reprosData || []).filter(r => r.tipo === TIPO_VISITA_AGENDADA));
    setBotijoesRepro(botijaoReproData.rows.filter(r => r.tipo === TIPO_BOTIJAO));
    setPalhetasRepro(botijaoReproData.rows.filter(r => r.tipo === TIPO_PALHETA_BOTIJAO));
    setMovimentosBotijaoRepro(botijaoReproData.rows.filter(r => r.tipo === TIPO_MOVIMENTO_BOTIJAO));
    setBotijaoReproAviso(botijaoReproData.aviso);
    setCustosFixos((custosFixosData || []).filter(c => !ehLinhaDetalheCustoOperacional(c)));
    const linhaDetalheCO = (custosFixosData || []).find(ehLinhaDetalheCustoOperacional);
    setDetalheCO(linhaDetalheCO ? detalheDaLinha(linhaDetalheCO) : null);
    setEmergencias(emergenciasData || []);
    setEmergMedicacoes(emergMedData || []);
    setEmergAgendas(emergAgeData || []);
    setEmergParametros(emergParData || []);
    setEmergNotas(emergNotasData || []);
    setEmergExames(emergExamesData || []);
    setFrascosAbertos(frascosData || []);
    setInsumosProp(supPropData || []);
    setProgProgramas(progProgramasData || []);
    setProgAplicacoes(progAplicacoesData || []);
    setVetsExternos(vetsExternosData || []);
    setLocaisRepro(locaisReproData || []);
    setCentraisRepro(centraisReproData || []);
    setOrcamentosRepro(orcamentosReproData || []);
    setGenealogicosRepro(genealogicosReproData || []);
    setVetKmLocais(vetKmLocaisData || []);
    setAvisosRepro(avisosReproData || []);
    setFaturasRepro(faturasReproData || []);
    setAjustesFaturasRepro(ajustesFaturasReproData || []);
    setContratosAssessoria(contratosAssessoriaData || []);
    setVisitasClinicas(visitasClinicasData || []);
    if (ehProprietario) {
      try { setRateioProp(await carregarDadosRateio()); }
      catch (e) { console.warn('dados do rateio:', e); setRateioProp(null); }
    } else {
      setRateioProp(null);
    }

    // Migração: cria saídas para compras de estoque cujo lancamento não chegou
    // ao banco. Ignora compras marcadas semLancamento=true — nesse caso o
    // usuário optou por não gerar saída (boletos parcelados são lançados à
    // parte, evita duplicar o valor).
    const today = new Date().toLocaleDateString('sv-SE');
    const lancamentosIds = new Set((lancamentosData || []).map(l => l.id));
    const comprasSemLan = (estoqueComprasData || []).filter(c =>
      c.tipo !== 'ajuste' && (c.valorTotal || 0) > 0 &&
      !c.semLancamento &&
      (!c.lancamentoId || !lancamentosIds.has(c.lancamentoId))
    );
    console.log('[EPONA] loadAllData estoque_compras:', estoqueComprasData?.length, '| lancamentos no DB:', lancamentosData?.length, '| comprasSemLan:', comprasSemLan.length, comprasSemLan.map(c => ({ id: c.id, tipo: c.tipo, valor: c.valorTotal, lancId: c.lancamentoId })));
    const lansEstoque = comprasSemLan.map(c => {
      const ins = (insumosData || []).find(i => i.id === c.insumoId);
      const lancId = c.lancamentoId || ('lan_' + c.id);
      const dataLan = c.pago ? c.data : (c.dataVencimento || c.data || today);
      return {
        id: lancId, tipo: 'saida', valor: c.valorTotal,
        data: dataLan, quem: c.fornecedor || '',
        motivo: `${c.qtd} ${c.unidade || ins?.unidade || 'un'} de ${ins?.nome || c.insumoId}`,
        categoria: 'Compra de Insumo',
        pago: c.pago || false, pagoEm: c.pago ? c.data : null, recorrenciaId: null,
        _ecId: c.id, _novoId: !c.lancamentoId,
      };
    });
    if (lansEstoque.length > 0 && veFinanceiro) {
      lansEstoque.forEach(({ _ecId, _novoId, ...lan }) => {
        dbInsertIgnore('financeiro_lancamentos', toDbLancamento(lan));
        if (_novoId) dbUpdate('estoque_compras', _ecId, { lancamento_id: lan.id });
      });
    }
    setEstoqueCompras((estoqueComprasData || []).map(c => {
      const lan = lansEstoque.find(l => l._ecId === c.id);
      return lan ? { ...c, lancamentoId: lan.id } : c;
    }));

    const novosLans = _gerarLansRecorrentes(recorrenciasData || [], lancamentosData || []);
    const lansEstoqueLimpos = lansEstoque.map(({ _ecId, _novoId, ...l }) => l);

    // Backfill: limpa lançamentos órfãos vinculados a faturas anteriores ao cutoff.
    // (Antes desta correção, qualquer fatura fechada gerava lançamento — agora só >= cutoff.)
    let lancamentosCorrigidos = [...(lancamentosData || [])];
    const lansParaDeletar = [];
    (ffData || []).forEach(f => {
      if (isCompetenciaAptaParaLancamento(f.ano, f.mes)) return;
      const lanId = `lan_${f.id}`;
      const idx = lancamentosCorrigidos.findIndex(l => l.id === lanId);
      if (idx !== -1) {
        lansParaDeletar.push(lanId);
        lancamentosCorrigidos.splice(idx, 1);
      }
    });

    setLancamentos([...lancamentosCorrigidos, ...novosLans, ...lansEstoqueLimpos]);
    if (veFinanceiro) {
      if (novosLans.length > 0) novosLans.forEach(l => dbInsertIgnore('financeiro_lancamentos', toDbLancamento(l)));
      lansParaDeletar.forEach(id => dbDelete('financeiro_lancamentos', id));
    }
    setEmpresaInfo(fromDbConfiguracao(configResult?.data));
    // Sem a linha (ainda não configurado) → sem valor fixo, regra antiga.
    // Erro na leitura → marca, para o fechamento automático não congelar a
    // fatura com a regra errada.
    const erroCustoOperacional = !custoOperacionalResult || !!custoOperacionalResult.error;
    if (erroCustoOperacional) console.warn('custo operacional fixo:', custoOperacionalResult?.error);
    setCustoOperacionalErro(erroCustoOperacional);
    setCustoOperacional(erroCustoOperacional ? null : totaisDaLinha(custoOperacionalResult.data));
    setNutricaoOrdem(configResult?.data?.nutricao_ordem || []);
  } catch (err) {
    console.error('Erro ao carregar dados:', err);
    setLoadError(err?.message || 'Falha ao carregar dados. Verifique conexão e tente novamente.');
  }
};
  const validateScreen = (s, user) => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (user.role === 'operacional') return ['avisos', 'nutricional', 'compras', 'planner', 'funcionarioDetalhe', 'minhaConta'].includes(s);
    if (user.role === 'vet') return !['faturas', 'faturaDetalhe', 'cadMensalidades'].includes(s);
    return true;
  };

   useEffect(() => {
    const initializeApp = async () => {
      try {
        setLoading(true);
        // Sessões de antes do login de verdade (sem token) não valem mais.
        if (descartarSessoesSemToken()) {
          setAvisoLogin('Atualizamos a segurança do app. Entre de novo com a sua senha de sempre.');
        }
        const parsedUser = await restaurarSessao();
        if (parsedUser) {
          await loadAllData(parsedUser);
          setCurrentUser(parsedUser);
          aposEntrar(parsedUser);
          const savedSession = sessionStorage.getItem('epona_session');
          if (savedSession) {
            try {
              const { screen: savedScreen, tab: savedTab, fluxo: savedFluxo, selected: savedSelected } = JSON.parse(savedSession);
              if (savedTab && ['home','cavalos','cadastros','faturas','nutricional','avisos','equipe','partos','compras','veterinaria'].includes(savedTab)) setTab(savedTab);
              if (savedFluxo) setFluxo(savedFluxo);
              if (savedSelected) setSelected(savedSelected);
              if (savedScreen && validateScreen(savedScreen, parsedUser)) setScreen(savedScreen);
              else setScreen(parsedUser.role === 'operacional' ? 'avisos' : 'home');
            } catch (e) {
              const target = parsedUser.role === 'operacional' ? 'avisos' : 'home';
              setScreen(target); setTab('home');
            }
          } else {
            const target = parsedUser.role === 'operacional' ? 'avisos' : 'home';
            setScreen(target); setTab('home');
          }
        } else {
          sessionStorage.removeItem('epona_session');
          setScreen('login');
        }
      } catch (error) {
        console.error('Erro grave:', error);
        setScreen('login');
      } finally {
        setLoading(false);
      }
    };
    initializeApp();
  }, []);

  // Tokens renovados pelo Supabase ficam guardados na conta dona da sessão
  // (a troca de contas reusa esses tokens).
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) atualizarTokensDaConta(session.user.id, session);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // ── Realtime sync entre logins ────────────────────────────
  // Só com alguém logado: cada conta recebe apenas as mudanças que pode ver.
  useEffect(() => {
    if (!currentUser) return undefined;
    const ch = supabase.channel('epona-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cavalos' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setCavalos(prev => prev.some(c => c.id === n.id) ? prev : [...prev, fromDbCavalo(n)]);
        if (et === 'UPDATE') setCavalos(prev => prev.map(c => c.id === n.id ? fromDbCavalo(n) : c));
        if (et === 'DELETE') setCavalos(prev => o?.id ? prev.filter(c => c.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'procedimentos' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setProcedimentos(prev => prev.some(p => p.id === n.id) ? prev : [...prev, fromDbProcedimento(n)]);
        if (et === 'UPDATE') setProcedimentos(prev => prev.map(p => p.id === n.id ? fromDbProcedimento(n) : p));
        if (et === 'DELETE') setProcedimentos(prev => o?.id ? prev.filter(p => p.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'atividades' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setAtividades(prev => prev.some(a => a.id === n.id) ? prev : [...prev, fromDbAtividade(n)]);
        if (et === 'UPDATE') setAtividades(prev => prev.map(a => a.id === n.id ? fromDbAtividade(n) : a));
        if (et === 'DELETE') setAtividades(prev => o?.id ? prev.filter(a => a.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'registros' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setRegistros(prev => prev.some(r => r.id === n.id) ? prev : [...prev, fromDbRegistro(n)]);
        if (et === 'UPDATE') setRegistros(prev => prev.map(r => r.id === n.id ? fromDbRegistro(n) : r));
        if (et === 'DELETE') setRegistros(prev => o?.id ? prev.filter(r => r.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'avisos' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setAvisos(prev => prev.some(a => a.id === n.id) ? prev : [fromDbAviso(n), ...prev]);
        if (et === 'UPDATE') setAvisos(prev => prev.map(a => a.id === n.id ? fromDbAviso(n) : a));
        if (et === 'DELETE') setAvisos(prev => o?.id ? prev.filter(a => a.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'partos' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setPartos(prev => prev.some(p => p.id === n.id) ? prev : [...prev, fromDbParto(n)]);
        if (et === 'UPDATE' && !recentlyUpdatedPartos.current.has(n.id)) setPartos(prev => prev.map(p => p.id === n.id ? fromDbParto(n) : p));
        if (et === 'DELETE') setPartos(prev => o?.id ? prev.filter(p => p.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'movimentacoes' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setMovimentacoes(prev => prev.some(m => m.id === n.id) ? prev : [...prev, fromDbMovimentacao(n)]);
        if (et === 'UPDATE') setMovimentacoes(prev => prev.map(m => m.id === n.id ? fromDbMovimentacao(n) : m));
        if (et === 'DELETE') setMovimentacoes(prev => o?.id ? prev.filter(m => m.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lista_compras' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setCompras(prev => prev.some(c => c.id === n.id) ? prev : [...prev, fromDbListaCompra(n)]);
        if (et === 'UPDATE') setCompras(prev => prev.map(c => c.id === n.id ? fromDbListaCompra(n) : c));
        if (et === 'DELETE') setCompras(prev => o?.id ? prev.filter(c => c.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'faturas_fechadas' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setFaturasFechadas(prev => prev.some(f => f.id === n.id) ? prev : [...prev, fromDbFaturaFechada(n)]);
        if (et === 'UPDATE') setFaturasFechadas(prev => prev.map(f => f.id === n.id ? fromDbFaturaFechada(n) : f));
        if (et === 'DELETE') setFaturasFechadas(prev => o?.id ? prev.filter(f => f.id !== o.id) : prev);
      })
      // Realtime da tabela configuracoes (id='global') — sincroniza
      // empresaInfo entre dispositivos. Essencial pra antecipação de
      // fechamento ser vista por todos os usuários sem recarregar.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'configuracoes' }, ({ eventType: et, new: n }) => {
        if ((et === 'INSERT' || et === 'UPDATE') && n?.id === 'global') {
          setEmpresaInfo(fromDbConfiguracao(n));
        }
        if ((et === 'INSERT' || et === 'UPDATE') && n?.id === ID_CONFIG_CUSTO_OPERACIONAL) {
          setCustoOperacional(totaisDaLinha(n));
          setCustoOperacionalErro(false);
          // O detalhe (custos_fixos) não tem realtime: outro aparelho do
          // admin acabou de salvar, então relê para faturar pelo valor novo.
          if (papelRef.current === 'admin') lerDetalheValorFixo();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'faturas_repro' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setFaturasRepro(prev => prev.some(f => f.id === n.id) ? prev : [...prev, fromDbFaturaRepro(n)]);
        if (et === 'UPDATE') setFaturasRepro(prev => prev.map(f => f.id === n.id ? fromDbFaturaRepro(n) : f));
        if (et === 'DELETE') setFaturasRepro(prev => o?.id ? prev.filter(f => f.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contratos_assessoria' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setContratosAssessoria(prev => prev.some(c => c.id === n.id) ? prev : [...prev, fromDbContratoAssessoria(n)]);
        if (et === 'UPDATE') setContratosAssessoria(prev => prev.map(c => c.id === n.id ? fromDbContratoAssessoria(n) : c));
        if (et === 'DELETE') setContratosAssessoria(prev => o?.id ? prev.filter(c => c.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'visitas_clinicas' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setVisitasClinicas(prev => prev.some(v => v.id === n.id) ? prev : [...prev, fromDbVisitaClinica(n)]);
        if (et === 'UPDATE') setVisitasClinicas(prev => prev.map(v => v.id === n.id ? fromDbVisitaClinica(n) : v));
        if (et === 'DELETE') setVisitasClinicas(prev => o?.id ? prev.filter(v => v.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'financeiro_lancamentos' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setLancamentos(prev => prev.some(l => l.id === n.id) ? prev : [...prev, fromDbLancamento(n)]);
        if (et === 'UPDATE') setLancamentos(prev => prev.map(l => l.id === n.id ? fromDbLancamento(n) : l));
        if (et === 'DELETE') setLancamentos(prev => o?.id ? prev.filter(l => l.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lancamentos_recorrentes' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setRecorrencias(prev => prev.some(r => r.id === n.id) ? prev : [...prev, fromDbRecorrencia(n)]);
        if (et === 'UPDATE') setRecorrencias(prev => prev.map(r => r.id === n.id ? fromDbRecorrencia(n) : r));
        if (et === 'DELETE') setRecorrencias(prev => o?.id ? prev.filter(r => r.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estoque_compras' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setEstoqueCompras(prev => prev.some(c => c.id === n.id) ? prev : [...prev, fromDbEstoqueCompra(n)]);
        if (et === 'UPDATE') setEstoqueCompras(prev => prev.map(c => c.id === n.id ? fromDbEstoqueCompra(n) : c));
        if (et === 'DELETE') setEstoqueCompras(prev => o?.id ? prev.filter(c => c.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emergencias' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setEmergencias(prev => prev.some(e => e.id === n.id) ? prev : [fromDbEmergencia(n), ...prev]);
        if (et === 'UPDATE') setEmergencias(prev => prev.map(e => e.id === n.id ? fromDbEmergencia(n) : e));
        if (et === 'DELETE') setEmergencias(prev => o?.id ? prev.filter(e => e.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emergencia_medicacoes' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setEmergMedicacoes(prev => prev.some(m => m.id === n.id) ? prev : [...prev, fromDbEmergenciaMedicacao(n)]);
        if (et === 'UPDATE') setEmergMedicacoes(prev => prev.map(m => m.id === n.id ? fromDbEmergenciaMedicacao(n) : m));
        if (et === 'DELETE') setEmergMedicacoes(prev => o?.id ? prev.filter(m => m.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emergencia_param_agenda' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setEmergAgendas(prev => prev.some(a => a.id === n.id) ? prev : [...prev, fromDbEmergenciaParamAgenda(n)]);
        if (et === 'UPDATE') setEmergAgendas(prev => prev.map(a => a.id === n.id ? fromDbEmergenciaParamAgenda(n) : a));
        if (et === 'DELETE') setEmergAgendas(prev => o?.id ? prev.filter(a => a.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emergencia_parametros' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setEmergParametros(prev => prev.some(p => p.id === n.id) ? prev : [...prev, fromDbEmergenciaParametro(n)]);
        if (et === 'UPDATE') setEmergParametros(prev => prev.map(p => p.id === n.id ? fromDbEmergenciaParametro(n) : p));
        if (et === 'DELETE') setEmergParametros(prev => o?.id ? prev.filter(p => p.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emergencia_notas' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setEmergNotas(prev => prev.some(x => x.id === n.id) ? prev : [fromDbEmergenciaNota(n), ...prev]);
        if (et === 'UPDATE') setEmergNotas(prev => prev.map(x => x.id === n.id ? fromDbEmergenciaNota(n) : x));
        if (et === 'DELETE') setEmergNotas(prev => o?.id ? prev.filter(x => x.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emergencia_exames' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setEmergExames(prev => prev.some(x => x.id === n.id) ? prev : [fromDbEmergenciaExame(n), ...prev]);
        if (et === 'UPDATE') setEmergExames(prev => prev.map(x => x.id === n.id ? fromDbEmergenciaExame(n) : x));
        if (et === 'DELETE') setEmergExames(prev => o?.id ? prev.filter(x => x.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'frascos_abertos' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setFrascosAbertos(prev => prev.some(f => f.id === n.id) ? prev : [...prev, fromDbFrascoAberto(n)]);
        if (et === 'UPDATE') setFrascosAbertos(prev => prev.map(f => f.id === n.id ? fromDbFrascoAberto(n) : f));
        if (et === 'DELETE') setFrascosAbertos(prev => o?.id ? prev.filter(f => f.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'suplementos_proprietario' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setInsumosProp(prev => prev.some(x => x.id === n.id) ? prev : [...prev, fromDbInsumoProp(n)]);
        if (et === 'UPDATE') setInsumosProp(prev => prev.map(x => x.id === n.id ? fromDbInsumoProp(n) : x));
        if (et === 'DELETE') setInsumosProp(prev => o?.id ? prev.filter(x => x.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'progesterona_programas' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setProgProgramas(prev => prev.some(p => p.id === n.id) ? prev : [...prev, fromDbProgesteronaPrograma(n)]);
        if (et === 'UPDATE') setProgProgramas(prev => prev.map(p => p.id === n.id ? fromDbProgesteronaPrograma(n) : p));
        if (et === 'DELETE') setProgProgramas(prev => o?.id ? prev.filter(p => p.id !== o.id) : prev);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'progesterona_aplicacoes' }, ({ eventType: et, new: n, old: o }) => {
        if (et === 'INSERT') setProgAplicacoes(prev => prev.some(a => a.id === n.id) ? prev : [...prev, fromDbProgesteronaAplicacao(n)]);
        if (et === 'UPDATE') setProgAplicacoes(prev => prev.map(a => a.id === n.id ? fromDbProgesteronaAplicacao(n) : a));
        if (et === 'DELETE') setProgAplicacoes(prev => o?.id ? prev.filter(a => a.id !== o.id) : prev);
      })
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [currentUser?.id, currentUser?.role]); // eslint-disable-line react-hooks/exhaustive-deps

  // Botijão em canal próprio e só com a tabela pronta: se ela ainda não
  // existir no banco, a inscrição falha sem derrubar o realtime acima.
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'repro' || botijaoReproAviso) return undefined;
    const ch = supabase.channel('epona-realtime-botijao')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'botijao_repro' }, ({ eventType: et, new: n, old: o }) => {
        if ((et === 'INSERT' || et === 'UPDATE') && n?.id) {
          const row = fromDbBotijaoRepro(n);
          const setLista = row.tipo === TIPO_BOTIJAO ? setBotijoesRepro
            : row.tipo === TIPO_PALHETA_BOTIJAO ? setPalhetasRepro
              : row.tipo === TIPO_MOVIMENTO_BOTIJAO ? setMovimentosBotijaoRepro : null;
          if (setLista) setLista(prev => (prev.some(x => x.id === row.id) ? prev.map(x => (x.id === row.id ? row : x)) : [...prev, row]));
        }
        if (et === 'DELETE' && o?.id) {
          setBotijoesRepro(prev => prev.filter(x => x.id !== o.id));
          setPalhetasRepro(prev => prev.filter(x => x.id !== o.id));
          setMovimentosBotijaoRepro(prev => prev.filter(x => x.id !== o.id));
        }
      })
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [currentUser?.id, currentUser?.role, botijaoReproAviso]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Session persistence ──────────────────────────────────
  useEffect(() => {
    if (!currentUser) return;
    try {
      sessionStorage.setItem('epona_session', JSON.stringify({ screen, tab, fluxo, selected }));
    } catch (e) {}
  }, [screen, tab, fluxo, selected, currentUser]);

  // ── Recorrência: helper puro (não usa state) ─────────────
  const _gerarDatasRec = (rec, hoje) => {
    const datas = [];
    const ini = new Date(rec.dataInicio + 'T00:00:00');
    const limite = new Date((rec.dataFim && rec.dataFim < hoje ? rec.dataFim : hoje) + 'T00:00:00');
    if (rec.frequencia === 'mensal') {
      let a = ini.getFullYear(), m = ini.getMonth();
      for (let i = 0; i < 360; i++) {
        const d = new Date(a, m, rec.diaMes || 1);
        if (d > limite) break;
        if (d >= ini) datas.push(d.toISOString().split('T')[0]);
        m++; if (m > 11) { m = 0; a++; }
      }
    } else {
      const iv = rec.frequencia === 'quinzenal' ? 14 : 7;
      let d = new Date(ini);
      while (d <= limite) { datas.push(d.toISOString().split('T')[0]); d = new Date(d.getTime() + iv * 86400000); }
    }
    return datas;
  };

  const _gerarLansRecorrentes = (recs, lans) => {
    const hoje = new Date().toLocaleDateString('sv-SE');
    const novos = [];
    for (const rec of recs) {
      if (!rec.ativo) continue;
      for (const data of _gerarDatasRec(rec, hoje)) {
        const id = `lan_rec_${rec.id}_${data}`;
        if (!lans.some(l => l.id === id)) {
          novos.push({ id, tipo: rec.tipo, valor: rec.valor, data, quem: rec.quem || '', motivo: rec.descricao || '', categoria: rec.categoria || '', pago: false, pagoEm: null, recorrenciaId: rec.id });
        }
      }
    }
    return novos;
  };

  // ── Recorrências CRUD ─────────────────────────────────────
  const addRecorrencia = (data) => {
    const nova = { id: 'rec_' + Date.now(), ...data };
    setRecorrencias(prev => [...prev, nova]);
    dbInsert('lancamentos_recorrentes', toDbRecorrencia(nova));
    setLancamentos(prev => {
      const novos = _gerarLansRecorrentes([nova], prev);
      if (novos.length > 0) novos.forEach(l => dbInsertIgnore('financeiro_lancamentos', toDbLancamento(l)));
      return [...prev, ...novos];
    });
  };
  const updateRecorrencia = (id, data) => {
    setRecorrencias(prev => prev.map(r => r.id === id ? { ...r, ...data } : r));
    dbUpdate('lancamentos_recorrentes', id, toDbRecorrencia({ id, ...data }));
  };
  const deleteRecorrencia = (id) => {
    setRecorrencias(prev => prev.filter(r => r.id !== id));
    dbDelete('lancamentos_recorrentes', id);
  };

  // ── Vacinação CRUD ───────────────────────────────────────
  const addProtocoloVacinacao = (p) => {
    setProtocolosVacinacao(prev => [...prev, p]);
    dbInsert('protocolos_vacinacao', toDbProtocoloVacinacao(p));
  };
  const updateProtocoloVacinacao = (id, data) => {
    setProtocolosVacinacao(prev => prev.map(p => p.id === id ? { ...p, ...data } : p));
    dbUpdate('protocolos_vacinacao', id, toDbProtocoloVacinacao({ id, ...data }));
  };
  const deleteProtocoloVacinacao = (id) => {
    setProtocolosVacinacao(prev => prev.filter(p => p.id !== id));
    dbDelete('protocolos_vacinacao', id);
  };
  const addCampanhaVacinacao = (c) => {
    setCampanhasVacinacao(prev => [...prev, c]);
    dbInsert('campanhas_vacinacao', toDbCampanhaVacinacao(c));
  };
  const updateCampanhaVacinacao = (id, data) => {
    setCampanhasVacinacao(prev => prev.map(c => c.id === id ? { ...c, ...data } : c));
    dbUpdate('campanhas_vacinacao', id, toDbCampanhaVacinacao({ id, ...data }));
  };
  const deleteCampanhaVacinacao = (id) => {
    setCampanhasVacinacao(prev => prev.filter(c => c.id !== id));
    setVacinacoesAnimais(prev => prev.filter(v => v.campanhaId !== id));
    dbDelete('campanhas_vacinacao', id);
  };
  const upsertVacinacaoAnimal = (v) => {
    setVacinacoesAnimais(prev => prev.some(x => x.id === v.id) ? prev.map(x => x.id === v.id ? v : x) : [...prev, v]);
    dbUpsert('vacinacoes_animais', toDbVacinacaoAnimal(v));
  };

  // ── Vermifugação CRUD ─────────────────────────────────────
  const addProtocoloVermifugacao = (p) => {
    setProtocolosVermifugacao(prev => [...prev, p]);
    dbInsert('protocolos_vermifugacao', toDbProtocoloVermifugacao(p));
  };
  const updateProtocoloVermifugacao = (id, data) => {
    setProtocolosVermifugacao(prev => prev.map(p => p.id === id ? { ...p, ...data } : p));
    const dbRow = toDbProtocoloVermifugacao({ id, ...data });
    delete dbRow.id;
    dbUpdate('protocolos_vermifugacao', id, dbRow);
  };
  const deleteProtocoloVermifugacao = (id) => {
    setProtocolosVermifugacao(prev => prev.filter(p => p.id !== id));
    dbDelete('protocolos_vermifugacao', id);
  };
  const addVermifugacaoAnimal = (v) => {
    setVermifugacoesAnimais(prev => [...prev, v]);
    dbInsert('vermifugacoes_animais_verm', toDbVermifugacaoAnimal(v));
  };

  // ── OPG CRUD ─────────────────────────────────────────────
  const addOpg = (o) => {
    setOpgs(prev => [...prev, o]);
    dbInsert('opgs', toDbOpg(o));
  };
  const updateOpg = (id, data) => {
    setOpgs(prev => prev.map(o => o.id === id ? { ...o, ...data } : o));
    const dbRow = toDbOpg({ id, ...data });
    delete dbRow.id;
    dbUpdate('opgs', id, dbRow);
  };
  const deleteOpg = (id) => {
    setOpgs(prev => prev.filter(o => o.id !== id));
    dbDelete('opgs', id);
  };

  // ── EMERGÊNCIAS CRUD ─────────────────────────────────────
  // Todo o pipeline segue o padrão otimista com rollback usado no resto do app.
  const _rid = (pfx) => pfx + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const addEmergencia = async (data) => {
    const nova = { id: _rid('emg'), status: 'ativa', abertaEm: new Date().toISOString(), autorAbertura: currentUser?.nome || '', ...data };
    setEmergencias(prev => [nova, ...prev]);
    const ok = await dbInsert('emergencias', toDbEmergencia(nova));
    if (!ok) setEmergencias(prev => prev.filter(e => e.id !== nova.id));
    return ok ? nova.id : null;
  };
  const updateEmergencia = async (id, patch) => {
    const snap = emergencias;
    setEmergencias(prev => prev.map(e => e.id === id ? { ...e, ...patch } : e));
    const ok = await dbUpdate('emergencias', id, partialToDb(patch, EMERGENCIA_MAP));
    if (!ok) setEmergencias(snap);
    return ok;
  };
  const encerrarEmergencia = async (id) => {
    // Auto-cancela medicações programadas e desativa agendas de parâmetros.
    const agora = new Date().toISOString();
    setEmergMedicacoes(prev => prev.map(m => (m.emergenciaId === id && m.status === 'programado') ? { ...m, status: 'cancelado' } : m));
    setEmergAgendas(prev => prev.map(a => a.emergenciaId === id ? { ...a, ativo: false } : a));
    await updateEmergencia(id, { status: 'encerrada', encerradaEm: agora });
    // Persiste cancelamentos em batch (fire-and-forget).
    emergMedicacoes.filter(m => m.emergenciaId === id && m.status === 'programado').forEach(m => {
      dbUpdate('emergencia_medicacoes', m.id, { status: 'cancelado' });
    });
    emergAgendas.filter(a => a.emergenciaId === id && a.ativo).forEach(a => {
      dbUpdate('emergencia_param_agenda', a.id, { ativo: false });
    });
  };
  const deleteEmergencia = (id) => {
    setEmergencias(prev => prev.filter(e => e.id !== id));
    dbDelete('emergencias', id);
    // Cascata local — o DB pode ter FKs próprios; aqui limpo o state.
    setEmergMedicacoes(prev => prev.filter(m => m.emergenciaId !== id));
    setEmergAgendas(prev => prev.filter(a => a.emergenciaId !== id));
    setEmergParametros(prev => prev.filter(p => p.emergenciaId !== id));
    setEmergNotas(prev => prev.filter(n => n.emergenciaId !== id));
    setEmergExames(prev => prev.filter(e => e.emergenciaId !== id));
  };

  const addEmergMedicacao = async (data) => {
    const nova = { id: _rid('emed'), status: 'programado', ...data };
    setEmergMedicacoes(prev => [...prev, nova]);
    const ok = await dbInsert('emergencia_medicacoes', toDbEmergenciaMedicacao(nova));
    if (!ok) setEmergMedicacoes(prev => prev.filter(m => m.id !== nova.id));
    return ok ? nova.id : null;
  };
  const updateEmergMedicacao = async (id, patch) => {
    const snap = emergMedicacoes;
    setEmergMedicacoes(prev => prev.map(m => m.id === id ? { ...m, ...patch } : m));
    const ok = await dbUpdate('emergencia_medicacoes', id, partialToDb(patch, EMERG_MED_MAP));
    if (!ok) setEmergMedicacoes(snap);
    return ok;
  };
  const deleteEmergMedicacao = (id) => {
    setEmergMedicacoes(prev => prev.filter(m => m.id !== id));
    dbDelete('emergencia_medicacoes', id);
  };

  const addEmergAgenda = async (data) => {
    const nova = { id: _rid('eage'), ativo: true, ...data };
    setEmergAgendas(prev => [...prev, nova]);
    const ok = await dbInsert('emergencia_param_agenda', toDbEmergenciaParamAgenda(nova));
    if (!ok) setEmergAgendas(prev => prev.filter(a => a.id !== nova.id));
    return ok ? nova.id : null;
  };
  const updateEmergAgenda = async (id, patch) => {
    const snap = emergAgendas;
    setEmergAgendas(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a));
    const ok = await dbUpdate('emergencia_param_agenda', id, partialToDb(patch, EMERG_AGE_MAP));
    if (!ok) setEmergAgendas(snap);
    return ok;
  };
  const deleteEmergAgenda = (id) => {
    setEmergAgendas(prev => prev.filter(a => a.id !== id));
    dbDelete('emergencia_param_agenda', id);
  };

  const addEmergParametro = async (data) => {
    const novo = { id: _rid('epar'), autor: currentUser?.nome || '', ...data };
    setEmergParametros(prev => [...prev, novo]);
    const ok = await dbInsert('emergencia_parametros', toDbEmergenciaParametro(novo));
    if (!ok) setEmergParametros(prev => prev.filter(p => p.id !== novo.id));
    return ok ? novo.id : null;
  };
  const updateEmergParametro = async (id, patch) => {
    const snap = emergParametros;
    setEmergParametros(prev => prev.map(p => p.id === id ? { ...p, ...patch } : p));
    // Mapa pequeno inline — só agenda_id e data_hora precisam de rename.
    const map = { agendaId: 'agenda_id', dataHora: 'data_hora' };
    const ok = await dbUpdate('emergencia_parametros', id, partialToDb(patch, map));
    if (!ok) setEmergParametros(snap);
    return ok;
  };
  const deleteEmergParametro = (id) => {
    setEmergParametros(prev => prev.filter(p => p.id !== id));
    dbDelete('emergencia_parametros', id);
  };

  const addEmergNota = async (data) => {
    const nova = { id: _rid('enot'), autor: currentUser?.nome || '', ...data };
    setEmergNotas(prev => [nova, ...prev]);
    const ok = await dbInsert('emergencia_notas', toDbEmergenciaNota(nova));
    if (!ok) setEmergNotas(prev => prev.filter(n => n.id !== nova.id));
    return ok ? nova.id : null;
  };
  const updateEmergNota = async (id, patch) => {
    const snap = emergNotas;
    setEmergNotas(prev => prev.map(n => n.id === id ? { ...n, ...patch } : n));
    const map = { dataHora: 'data_hora' };
    const ok = await dbUpdate('emergencia_notas', id, partialToDb(patch, map));
    if (!ok) setEmergNotas(snap);
    return ok;
  };
  const deleteEmergNota = (id) => {
    setEmergNotas(prev => prev.filter(n => n.id !== id));
    dbDelete('emergencia_notas', id);
  };

  // Upload de exame de emergência — reusa o mesmo bucket 'exames' do Storage.
  const uploadEmergExame = async (meta, file) => {
    const ext = file.name.split('.').pop();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `emergencias/${meta.emergenciaId}/${Date.now()}_${safeName}`;
    const { error: upErr } = await supabase.storage.from('exames').upload(path, file, { upsert: false });
    if (upErr) {
      notifyUploadError('emergencia_exames', upErr.message);
      return null;
    }
    const { data: urlData } = supabase.storage.from('exames').getPublicUrl(path);
    const exame = { id: _rid('eexa'), ...meta, arquivoUrl: urlData.publicUrl, arquivoNome: file.name, arquivoTipo: file.type, dataHora: new Date().toISOString(), autor: currentUser?.nome || '' };
    setEmergExames(prev => [exame, ...prev]);
    const ok = await dbInsert('emergencia_exames', toDbEmergenciaExame(exame));
    if (!ok) setEmergExames(prev => prev.filter(e => e.id !== exame.id));
    return ok ? exame.id : null;
  };
  const deleteEmergExame = (id) => {
    setEmergExames(prev => prev.filter(e => e.id !== id));
    dbDelete('emergencia_exames', id);
  };

  // Frascos abertos — CRUD interno, usado pelo pipeline de cobrança.
  const addFrascoAberto = async (data) => {
    const novo = { id: _rid('frs'), consumido: 0, ...data };
    setFrascosAbertos(prev => [...prev, novo]);
    const ok = await dbInsert('frascos_abertos', toDbFrascoAberto(novo));
    if (!ok) setFrascosAbertos(prev => prev.filter(f => f.id !== novo.id));
    return ok ? novo : null;
  };
  const updateFrascoAberto = async (id, patch) => {
    const snap = frascosAbertos;
    setFrascosAbertos(prev => prev.map(f => f.id === id ? { ...f, ...patch } : f));
    const ok = await dbUpdate('frascos_abertos', id, partialToDb(patch, FRASCO_MAP));
    if (!ok) setFrascosAbertos(snap);
    return ok;
  };

  // ── Suplementos entregues pelo proprietário ──────────────
  // Estoque do proprietário: ele compra, entrega, e o app organiza o
  // consumo sem cobrar. A fatura lê o vínculo do estoque com o cavalo
  // (cavalosComInsumoProp, acima); a tela também grava o flag antigo
  // fornecidoProp no suplemento/periódico do cavalo, como reserva.
  const addInsumoProp = async (data) => {
    const novo = { id: _rid('sup'), cavaloIds: [], entregas: [], ativo: true, ...data };
    setInsumosProp(prev => [...prev, novo]);
    const ok = await dbInsert('suplementos_proprietario', toDbInsumoProp(novo));
    if (!ok) setInsumosProp(prev => prev.filter(x => x.id !== novo.id));
    return ok ? novo : null;
  };
  const updateInsumoProp = async (id, patch) => {
    const snap = insumosProp;
    setInsumosProp(prev => prev.map(x => x.id === id ? { ...x, ...patch } : x));
    const ok = await dbUpdate('suplementos_proprietario', id, partialToDb(patch, INSUMO_PROP_MAP));
    if (!ok) setInsumosProp(snap);
    return ok;
  };
  const deleteInsumoProp = (id) => {
    setInsumosProp(prev => prev.filter(x => x.id !== id));
    dbDelete('suplementos_proprietario', id);
  };

  // ── Progesterona (programas + aplicações) ────────────────
  // Cria o programa E expande as aplicações programadas (uma linha por
  // ocorrência esperada). Retorna id do programa.
  const _fmtDataLocal = (d) => {
    const yy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };
  const _expandirProgesterona = (programa) => {
    // Nunca gera aplicações no passado. Progesterona anterior já foi cobrada
    // em outro fluxo — o programa acompanha apenas dose futuras.
    const hoje0h = new Date(); hoje0h.setHours(0, 0, 0, 0);
    const inicioReq = new Date(programa.inicio + 'T12:00:00');
    const inicio = inicioReq < hoje0h ? hoje0h : inicioReq;
    const fim = new Date(programa.fim + 'T23:59:59');
    if (fim < hoje0h) return []; // fim já passou, nada a gerar
    const freqDias = Number(programa.freqDias) || 7;
    const diaSemana = Number(programa.diaSemana);
    let cursor = new Date(inicio);
    // Avança até o próximo dia-da-semana desejado (inclusive hoje se bater)
    while (cursor.getDay() !== diaSemana && cursor <= fim) {
      cursor.setDate(cursor.getDate() + 1);
    }
    const out = [];
    let safety = 0;
    while (cursor <= fim && safety < 200) {
      out.push({
        id: 'progapl_' + Date.now() + '_' + safety + '_' + Math.random().toString(36).slice(2, 4),
        programaId: programa.id, cavaloId: programa.cavaloId,
        data: _fmtDataLocal(cursor), status: 'programado',
      });
      cursor = new Date(cursor.getTime() + freqDias * 86400000);
      safety++;
    }
    return out;
  };
  const addProgesteronaPrograma = async (data) => {
    const programa = {
      id: 'progprg_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      status: 'ativo', criadoEm: new Date().toISOString(),
      criadoPor: currentUser?.nome || '', ...data,
    };
    setProgProgramas(prev => [...prev, programa]);
    const ok = await dbInsert('progesterona_programas', toDbProgesteronaPrograma(programa));
    if (!ok) {
      setProgProgramas(prev => prev.filter(p => p.id !== programa.id));
      return null;
    }
    const aplicacoes = _expandirProgesterona(programa);
    setProgAplicacoes(prev => [...prev, ...aplicacoes]);
    for (const a of aplicacoes) {
      await dbInsert('progesterona_aplicacoes', toDbProgesteronaAplicacao(a));
    }
    return programa.id;
  };
  const encerrarProgesteronaPrograma = async (id) => {
    const snap = progProgramas;
    setProgProgramas(prev => prev.map(p => p.id === id ? { ...p, status: 'encerrado' } : p));
    // Cancela aplicações programadas futuras
    setProgAplicacoes(prev => prev.map(a => (a.programaId === id && a.status === 'programado') ? { ...a, status: 'cancelado' } : a));
    const ok = await dbUpdate('progesterona_programas', id, { status: 'encerrado' });
    if (!ok) setProgProgramas(snap);
    progAplicacoes.filter(a => a.programaId === id && a.status === 'programado').forEach(a => {
      dbUpdate('progesterona_aplicacoes', a.id, { status: 'cancelado' });
    });
  };
  const deleteProgesteronaPrograma = (id) => {
    setProgProgramas(prev => prev.filter(p => p.id !== id));
    setProgAplicacoes(prev => prev.filter(a => a.programaId !== id));
    dbDelete('progesterona_programas', id);
    progAplicacoes.filter(a => a.programaId === id).forEach(a => {
      dbDelete('progesterona_aplicacoes', a.id);
    });
  };
  const updateProgesteronaAplicacao = async (id, patch) => {
    const snap = progAplicacoes;
    setProgAplicacoes(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a));
    const ok = await dbUpdate('progesterona_aplicacoes', id, partialToDb(patch, PROG_APL_MAP));
    if (!ok) setProgAplicacoes(snap);
    return ok;
  };

  // ── Medições (Desenvolvimento) CRUD ──────────────────────
  const MED_FIELD_MAP = { peso:'peso', alturaCernelha:'altura_cernelha', perimetroCanela:'perimetro_canela', perimetroAbdominal:'perimetro_abdominal', perimetroToracico:'perimetro_toracico', perimetroPescoco1:'perimetro_pescoco_1', perimetroPescoco2:'perimetro_pescoco_2', perimetroPescoco3:'perimetro_pescoco_3', gorduraBaseCauda:'gordura_base_cauda', gorduraCostelas:'gordura_costelas', gorduraPescoco:'gordura_pescoco' };
  const medToDb = (src) => { const r = {}; Object.entries(MED_FIELD_MAP).forEach(([c,s]) => { if (src[c] != null) r[s] = src[c]; }); return r; };
  const addMedicao = (m) => {
    setMedicoes(prev => [...prev, m]);
    dbInsert('medicoes', { id: m.id, cavalo_id: m.cavaloId, data_registro: m.dataRegistro, ...medToDb(m), observacoes: m.observacoes || null, registrado_por: m.registradoPor || null, visita_clinica_id: m.visitaClinicaId || null });
  };
  const updateMedicao = (id, data) => {
    setMedicoes(prev => prev.map(m => m.id === id ? { ...m, ...data } : m));
    dbUpdate('medicoes', id, { data_registro: data.dataRegistro, ...medToDb(data), observacoes: data.observacoes || null });
  };
  const deleteMedicao = (id) => {
    setMedicoes(prev => prev.filter(m => m.id !== id));
    dbDelete('medicoes', id);
  };

  const addAnotacaoClinica = (a) => {
    setAnotacoesClinicas(prev => [a, ...prev]);
    dbInsert('anotacoes_clinicas', { id: a.id, cavalo_id: a.cavaloId, data: a.data, hora: a.hora || '', tipo: a.tipo, gravidade: a.gravidade || null, titulo: a.titulo, descricao: a.descricao || '', autor: a.autor || '', mes: a.mes, insumos_criados: a.insumosCriados || [], procs_criados: a.procsCriados || [], visita_clinica_id: a.visitaClinicaId || null });
  };
  const updateAnotacaoClinica = (id, data) => {
    setAnotacoesClinicas(prev => prev.map(a => a.id === id ? { ...a, ...data } : a));
    const patch = { titulo: data.titulo, descricao: data.descricao || '', tipo: data.tipo, gravidade: data.gravidade || null, hora: data.hora || '', data: data.data, mes: data.mes };
    if (data.visitaClinicaId !== undefined) patch.visita_clinica_id = data.visitaClinicaId;
    dbUpdate('anotacoes_clinicas', id, patch);
  };
  const deleteAnotacaoClinica = (id) => {
    setAnotacoesClinicas(prev => prev.filter(a => a.id !== id));
    dbDelete('anotacoes_clinicas', id);
  };

  const uploadExame = async (meta, file) => {
    const ext = file.name.split('.').pop();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${meta.cavaloId}/${Date.now()}_${safeName}`;
    const { error: upErr } = await supabase.storage.from('exames').upload(path, file, { upsert: false });
    if (upErr) {
      notifyUploadError('exames', upErr.message);
      return;
    }
    const { data: urlData } = supabase.storage.from('exames').getPublicUrl(path);
    const exame = { id: 'exm_' + Date.now(), ...meta, arquivoUrl: urlData.publicUrl, arquivoNome: file.name, arquivoTipo: file.type };
    setExames(prev => [exame, ...prev]);
    dbInsert('exames_complementares', { id: exame.id, cavalo_id: exame.cavaloId, data: exame.data, tipo: exame.tipo, descricao: exame.descricao || '', arquivo_url: exame.arquivoUrl, arquivo_nome: exame.arquivoNome, arquivo_tipo: exame.arquivoTipo, mes: exame.mes });
  };

  const deleteExame = (id) => {
    setExames(prev => prev.filter(e => e.id !== id));
    dbDelete('exames_complementares', id);
  };

  const addRegistroReproducao = (r) => {
    setRegistrosReproducao(prev => [r, ...prev]);
    dbInsert('reproducao_registros', {
      id: r.id, egua_id: r.eguaId, data: r.data, tipo: r.tipo,
      dados: r.dados || {}, insumos_usados: r.insumosUsados || [],
      data_retorno: r.dataRetorno || null, autor: r.autor || '', mes: r.mes,
      workspace_id: r.workspaceId || 'haras',
      vet_id: r.vetId || null,
      local_id: r.localId || null,
    });
    // IA repro marcando "transferência de embrião" cria um aviso persistente
    // pra reservar receptora na central — visível a todo o time.
    if (r.workspaceId === 'repro' && r.tipo === 'inseminacao_artificial' && r.dados?.destino === 'transferencia') {
      const egua = cavalos.find(c => c.id === r.eguaId);
      const nomeEgua = (egua?.nome || 'ÉGUA').toUpperCase();
      addAvisoRepro({
        tipo: 'reservar_receptora',
        texto: `RESERVAR RECEPTORA NA CENTRAL PARA ${nomeEgua}`,
        eguaId: r.eguaId,
        referenciaId: r.id,
        criadoPor: r.vetId || null,
      });
    }
    // CF repro marcando "induzir ovulação" com horário cria aviso de
    // indução — fica no mural até alguém marcar como feito. Visível pra
    // todo o time que precisa induzir no horário programado.
    if (r.workspaceId === 'repro' && r.tipo === 'controle_folicular'
      && r.dados?.dataInducaoOvulacao && r.dados?.horaInducaoOvulacao) {
      const egua = cavalos.find(c => c.id === r.eguaId);
      const nomeEgua = (egua?.nome || 'ÉGUA').toUpperCase();
      addAvisoRepro({
        tipo: 'inducao_ovulacao',
        texto: `INDUZIR OVULAÇÃO DA ${nomeEgua} ÀS ${r.dados.horaInducaoOvulacao}`,
        eguaId: r.eguaId,
        referenciaId: r.id,
        criadoPor: r.vetId || null,
      });
    }
    // Também dispara auto-criação de genealógico quando o novo registro
    // já nasce com DG45+ (ex: DG separado criado com resultado positivo).
    criarGenealogicoAutoSeNecessario(r, null);
  };
  // Cria processo de registro genealógico automaticamente quando um
  // DG45+ é marcado no registro `novo` (CE/Inovulação/IA prenhez).
  // Dedup: só cria se não existe processo pra esse origem_id. Também
  // detecta DG45 em registros separados tipo diagnostico_gestacao
  // apontando pra IA destino=prenhez (classifica por diferença de dias).
  const criarGenealogicoAutoSeNecessario = (novo, antes) => {
    if (!novo || (novo.workspaceId || 'haras') !== 'repro') return;
    const d = novo.dados || {};
    const dAntes = antes?.dados || {};
    // Helper: já existe processo pra essa origem?
    const jaExiste = (origemId) => (genealogicosRepro || []).some(g => g.origemId === origemId);
    // Helper: resolve nomes/datas e cria o processo
    const criarPara = ({ origemTipo, origemId, iaId, teId, inovulacaoId, matrizId, receptoraNomeHint }) => {
      if (!origemId || jaExiste(origemId)) return;
      // IA de origem (pode vir diretamente ou via CE.iaOrigemId)
      const ia = iaId ? registrosReproducao.find(r => r.id === iaId) : null;
      const te = teId ? registrosReproducao.find(r => r.id === teId) : null;
      const inov = inovulacaoId ? registrosReproducao.find(r => r.id === inovulacaoId) : null;
      // Égua doadora: pra CE é a égua do registro CE; pra IA prenhez é a
      // própria matriz do registro IA.
      const doadoraId = te?.eguaId || matrizId;
      const doadora = cavalos.find(c => c.id === doadoraId);
      // Proprietário: pega o primeiro da doadora
      const propIds = doadora?.proprietarioIds || (doadora?.proprietarioId ? [doadora.proprietarioId] : []);
      const prop = propIds.length > 0 ? proprietarios.find(p => p.id === propIds[0]) : null;
      // Receptora: hint (via destinos.eguaNome, inovulacao.eguaId etc)
      let receptoraNome = receptoraNomeHint || '';
      if (!receptoraNome && inov) {
        const egRec = cavalos.find(c => c.id === inov.eguaId);
        receptoraNome = egRec?.nome || '';
      }
      const payload = {
        origemTipo, origemId,
        garanhaoNome: ia?.dados?.garanhao || te?.dados?.garanhao || inov?.dados?.garanhao || '',
        eguaDoadoraNome: doadora?.nome || inov?.dados?.eguaDoadoraNome || '',
        proprietarioId: prop?.id || null,
        proprietarioNome: prop?.nome || '',
        receptoraNome,
        dataIa: ia?.data || null,
        dataTe: te?.data || null,
        status: 'em_andamento',
      };
      addGenealogicoRepro(payload);
    };
    // Caso 1: CE positiva, dg45 marcado agora (via dgsEmbrioes OU dados.dg45 legado)
    if (novo.tipo === 'transferencia_embriao' && d.resultado === 'positivo') {
      const qtd = Math.max(1, Number(d.qtdEmbrioes) || 1);
      // Embrião único (legado)
      if (qtd === 1) {
        if (d.dg45 === 'positivo' && dAntes.dg45 !== 'positivo') {
          criarPara({ origemTipo: 'ce', origemId: novo.id, iaId: d.iaOrigemId, teId: novo.id,
            receptoraNomeHint: (d.destinos?.[0]?.eguaNome) || d.receptora || '' });
        }
      } else {
        const arrNovo = Array.isArray(d.dgsEmbrioes) ? d.dgsEmbrioes : [];
        const arrAntes = Array.isArray(dAntes.dgsEmbrioes) ? dAntes.dgsEmbrioes : [];
        for (let i = 0; i < arrNovo.length; i++) {
          if (arrNovo[i]?.dg45 === 'positivo' && arrAntes[i]?.dg45 !== 'positivo') {
            // Cada embrião vira um processo próprio (origem = ce.id + ':' + i)
            const origemId = `${novo.id}:${i}`;
            if (jaExiste(origemId)) continue;
            criarPara({ origemTipo: 'ce', origemId, iaId: d.iaOrigemId, teId: novo.id,
              receptoraNomeHint: (d.destinos?.[i]?.eguaNome) || '' });
          }
        }
      }
    }
    // Caso 2: Inovulação com dg45 marcado agora
    if (novo.tipo === 'inovulacao_embriao' && d.dg45 === 'positivo' && dAntes.dg45 !== 'positivo') {
      // CE de origem (opcional, pra puxar doadora e IA)
      const ceOrig = d.ceOrigemId ? registrosReproducao.find(r => r.id === d.ceOrigemId) : null;
      const iaId = ceOrig?.dados?.iaOrigemId || null;
      criarPara({ origemTipo: 'inovulacao', origemId: novo.id, iaId, teId: ceOrig?.id || null,
        inovulacaoId: novo.id });
    }
    // Caso 3: IA destino=prenhez com dg45 marcado agora (direto na IA)
    if (novo.tipo === 'inseminacao_artificial' && d.destino === 'prenhez'
        && d.dg45 === 'positivo' && dAntes.dg45 !== 'positivo') {
      criarPara({ origemTipo: 'prenhez', origemId: novo.id, iaId: novo.id, matrizId: novo.eguaId });
    }
    // Caso 4: DG separado (tipo=diagnostico_gestacao) positivo. Classifica
    // por diferença de dias com a IA mais próxima da mesma égua. Se cai
    // na janela de "DG45" (31-50 dias após IA), cria.
    if (novo.tipo === 'diagnostico_gestacao' && d.resultado === 'positivo'
        && dAntes.resultado !== 'positivo') {
      // Busca a IA destino=prenhez mais recente antes do DG, pra mesma égua
      const ia = [...registrosReproducao]
        .filter(x => x.tipo === 'inseminacao_artificial' && x.eguaId === novo.eguaId
          && x.dados?.destino === 'prenhez' && x.data && x.data <= (novo.data || ''))
        .sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0];
      if (ia && novo.data && ia.data) {
        const dias = Math.round((new Date(novo.data + 'T12:00:00') - new Date(ia.data + 'T12:00:00')) / 86400000);
        if (dias >= 31 && dias <= 60) {
          criarPara({ origemTipo: 'prenhez', origemId: ia.id, iaId: ia.id, matrizId: ia.eguaId });
        }
      }
    }
  };

  const updateRegistroReproducao = (id, patch) => {
    // Pega o registro ANTES do patch pra detectar transições (ex: indução
    // de ovulação adicionada agora pela 1ª vez → cria aviso).
    const antes = registrosReproducao.find(r => r.id === id);
    setRegistrosReproducao(prev => prev.map(r => r.id === id ? { ...r, ...patch } : r));
    // Envia SÓ as colunas alteradas. Antes regravava a linha inteira a partir
    // da cópia local: outro aparelho que marcou DG45 nesse meio-tempo tinha a
    // alteração apagada (e a cobrança do resultado se perdia).
    const MAPA = {
      eguaId: ['egua_id', v => v], data: ['data', v => v], tipo: ['tipo', v => v],
      dados: ['dados', v => v || {}], insumosUsados: ['insumos_usados', v => v || []],
      dataRetorno: ['data_retorno', v => v || null], autor: ['autor', v => v || ''], mes: ['mes', v => v],
      workspaceId: ['workspace_id', v => v || 'haras'], vetId: ['vet_id', v => v || null], localId: ['local_id', v => v || null],
    };
    const cols = {};
    for (const [k, v] of Object.entries(patch || {})) {
      if (MAPA[k]) cols[MAPA[k][0]] = MAPA[k][1](v);
    }
    dbUpdate('reproducao_registros', id, cols);

    // Detecta: CF repro que PASSOU A TER indução de ovulação agora (não tinha
    // antes). Cria aviso de indução. Evita duplicar se já existe aviso ativo.
    const novo = { ...(antes || {}), ...patch };
    const dadosNovos = novo.dados || {};
    const dadosAntes = antes?.dados || {};
    const tipoRepro = novo.workspaceId === 'repro' && novo.tipo === 'controle_folicular';
    const temInducaoAgora = dadosNovos.dataInducaoOvulacao && dadosNovos.horaInducaoOvulacao;
    const naoTinhaAntes = !(dadosAntes.dataInducaoOvulacao && dadosAntes.horaInducaoOvulacao);
    if (tipoRepro && temInducaoAgora && naoTinhaAntes) {
      const avisoAtivo = (avisosRepro || []).find(a => a.referenciaId === id && a.tipo === 'inducao_ovulacao' && !a.resolvidoEm);
      if (!avisoAtivo) {
        const egua = cavalos.find(c => c.id === novo.eguaId);
        const nomeEgua = (egua?.nome || 'ÉGUA').toUpperCase();
        addAvisoRepro({
          tipo: 'inducao_ovulacao',
          texto: `INDUZIR OVULAÇÃO DA ${nomeEgua} ÀS ${dadosNovos.horaInducaoOvulacao}`,
          eguaId: novo.eguaId,
          referenciaId: id,
          criadoPor: novo.vetId || null,
        });
      }
    }
    // Auto-criação de processo genealógico quando DG45+ é marcado em
    // CE/Inovulação. Dedup: um processo por registro de origem.
    criarGenealogicoAutoSeNecessario(novo, antes);
  };
  const deleteRegistroReproducao = (id) => {
    const reg = registrosReproducao.find(r => r.id === id);
    setRegistrosReproducao(prev => prev.filter(r => r.id !== id));
    dbDelete('reproducao_registros', id);
    // IA que tirou palhetas do botijão: as palhetas voltam para o estoque e o
    // histórico do botijão guarda que a IA foi apagada.
    const iaApagada = currentUser?.role === 'repro' && botijaoReproAviso === null ? dadosIaApagada(reg) : null;
    if (iaApagada) {
      addMovimentoBotijaoRepro({ autor: currentUser?.nome || '', vetId: currentUser?.id || null, dados: iaApagada });
    }
  };

  // ── Visitas agendadas (Repro Team) ─────────────────────────
  // a = { eguaId, data, vetId, localId, observacao, autor }
  const addAgendamentoRepro = (a) => {
    const novo = {
      id: a.id || 'ag_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      eguaId: a.eguaId, data: a.data, tipo: TIPO_VISITA_AGENDADA,
      dados: { observacao: a.observacao || '' }, insumosUsados: [], dataRetorno: null,
      autor: a.autor || '', mes: (a.data || '').slice(0, 7),
      workspaceId: 'repro', vetId: a.vetId || null, localId: a.localId || null,
    };
    setAgendamentosRepro(prev => [novo, ...prev]);
    dbInsert('reproducao_registros', {
      id: novo.id, egua_id: novo.eguaId, data: novo.data, tipo: novo.tipo,
      dados: novo.dados, insumos_usados: [], data_retorno: null,
      autor: novo.autor, mes: novo.mes, workspace_id: 'repro',
      vet_id: novo.vetId, local_id: novo.localId,
    });
    return novo;
  };
  const updateAgendamentoRepro = (id, patch) => {
    setAgendamentosRepro(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a));
    const cols = {};
    if ('data' in patch) { cols.data = patch.data; cols.mes = (patch.data || '').slice(0, 7); }
    if ('dados' in patch) cols.dados = patch.dados || {};
    if ('vetId' in patch) cols.vet_id = patch.vetId || null;
    if ('eguaId' in patch) cols.egua_id = patch.eguaId;
    if ('localId' in patch) cols.local_id = patch.localId || null;
    dbUpdate('reproducao_registros', id, cols);
  };
  const deleteAgendamentoRepro = (id) => {
    setAgendamentosRepro(prev => prev.filter(a => a.id !== id));
    dbDelete('reproducao_registros', id);
  };

  // ── Botijão de sêmen (Repro Team) ──────────────────────────
  // Tabela botijao_repro (migration_botijao_repro.sql). x = { id?, dados,
  // autor, vetId }. O saldo das palhetas é calculado (cadastrado − usado nas
  // IAs), então aqui só se grava o cadastro.
  const novaLinhaBotijaoRepro = (tipo, x, prefixo) => ({
    id: x.id || prefixo + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    tipo, dados: x.dados || {}, autor: x.autor || '', vetId: x.vetId || null,
    data: new Date().toLocaleDateString('sv-SE'), criadoEm: new Date().toISOString(), workspaceId: 'repro',
  });
  const addBotijaoRepro = (b) => {
    const novo = novaLinhaBotijaoRepro(TIPO_BOTIJAO, b, 'btj_');
    setBotijoesRepro(prev => (prev.some(x => x.id === novo.id) ? prev : [...prev, novo]));
    // Botijões padrão têm id fixo: se outro aparelho já criou, não duplica.
    if (b.id) dbInsertIgnore('botijao_repro', toDbBotijaoRepro(novo));
    else dbInsert('botijao_repro', toDbBotijaoRepro(novo));
    return novo;
  };
  const updateBotijaoRepro = (id, patch) => {
    setBotijoesRepro(prev => prev.map(x => (x.id === id ? { ...x, ...patch } : x)));
    if ('dados' in patch) dbUpdate('botijao_repro', id, { dados: patch.dados || {} });
  };
  const addPalhetaRepro = (p) => {
    const novo = novaLinhaBotijaoRepro(TIPO_PALHETA_BOTIJAO, p, 'plh_');
    setPalhetasRepro(prev => [...prev, novo]);
    dbInsert('botijao_repro', toDbBotijaoRepro(novo));
    return novo;
  };
  const updatePalhetaRepro = (id, patch) => {
    setPalhetasRepro(prev => prev.map(x => (x.id === id ? { ...x, ...patch } : x)));
    if ('dados' in patch) dbUpdate('botijao_repro', id, { dados: patch.dados || {} });
  };
  // Movimentações (entrada, saída por outro motivo, correção, troca de
  // lugar): só se acrescentam; cancelar uma saída é marcar, não apagar.
  const addMovimentoBotijaoRepro = (m) => {
    const novo = novaLinhaBotijaoRepro(TIPO_MOVIMENTO_BOTIJAO, m, 'mov_');
    setMovimentosBotijaoRepro(prev => [...prev, novo]);
    dbInsert('botijao_repro', toDbBotijaoRepro(novo));
    return novo;
  };
  const updateMovimentoBotijaoRepro = (id, patch) => {
    setMovimentosBotijaoRepro(prev => prev.map(x => (x.id === id ? { ...x, ...patch } : x)));
    if ('dados' in patch) dbUpdate('botijao_repro', id, { dados: patch.dados || {} });
  };

  // ── Avisos Repro (mural persistente) ──────────────────────
  const addAvisoRepro = (a) => {
    const novo = {
      id: a.id || 'av_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      workspaceId: 'repro',
      criadoEm: new Date().toISOString(),
      ...a,
    };
    setAvisosRepro(prev => [novo, ...prev]);
    dbInsert('avisos_repro', toDbAvisoRepro(novo));
  };
  const resolverAvisoRepro = (id, resolvedorId) => {
    const agora = new Date().toISOString();
    setAvisosRepro(prev => prev.map(a => a.id === id ? { ...a, resolvidoEm: agora, resolvidoPor: resolvedorId || null } : a));
    dbUpdate('avisos_repro', id, { resolvido_em: agora, resolvido_por: resolvedorId || null });
  };

  // ── Custos Fixos CRUD ────────────────────────────────────
  const addCustoFixo = (c) => {
    setCustosFixos(prev => [c, ...prev]);
    dbInsert('custos_fixos', toDbCustoFixo(c));
  };
  const updateCustoFixo = (id, data) => {
    setCustosFixos(prev => prev.map(c => c.id === id ? { ...c, ...data } : c));
    dbUpdate('custos_fixos', id, partialToDb(data, CUSTO_FIXO_MAP));
  };
  const deleteCustoFixo = (id) => {
    setCustosFixos(prev => prev.filter(c => c.id !== id));
    dbDelete('custos_fixos', id);
  };

  // ── Ordem dos grupos de nutrição ─────────────────────────
  const updateNutricaoOrdem = (ordem) => {
    setNutricaoOrdem(ordem);
    dbUpdate('configuracoes', 'global', { nutricao_ordem: ordem });
  };

  // ── Estoque de compras CRUD ───────────────────────────────
  const addEstoqueCompra = (data) => {
    const ecId = 'ec_' + Date.now();
    const ins = insumos.find(i => i.id === data.insumoId);
    let lancamentoId = null;
    // Flag persistida na tabela — a migração no loadAllData vai consultá-la
    // pra NÃO recriar saída em compras que o usuário optou por não lançar.
    const semLancamento = data.tipo !== 'ajuste' && data.criarLancamento === false;

    // Cria lançamento em Saídas apenas se o usuário optou por isso.
    // Quando desmarcado (ex.: boletos parcelados serão lançados à parte),
    // só entra no estoque, sem tocar em Financeiro.
    if (data.tipo !== 'ajuste' && data.criarLancamento !== false && (data.valorTotal || 0) > 0) {
      const lancId = 'lan_' + ecId;
      lancamentoId = lancId;
      const dataLan = data.pago ? data.data : (data.dataVencimento || data.data);
      const lancamento = {
        id: lancId, tipo: 'saida', valor: data.valorTotal,
        data: dataLan,
        quem: data.fornecedor || '',
        motivo: `${data.qtd} ${data.unidade || ins?.unidade || 'un'} de ${ins?.nome || data.insumoId}`,
        categoria: 'Compra de Insumo',
        pago: data.pago || false,
        pagoEm: data.pago ? data.data : null,
        recorrenciaId: null,
      };
      setLancamentos(prev => [...prev, lancamento]);
      dbInsert('financeiro_lancamentos', toDbLancamento(lancamento));
    }

    // Compra atualiza o valor de compra do insumo em Cadastro e recalcula
    // o valor de venda mantendo o markup existente.
    if (data.tipo === 'compra' && ins && Number(data.valorUnit) > 0) {
      const markup = Number(ins.markup) || 0;
      const novoValorCompra = Number(data.valorUnit);
      const novoValorVenda = Number((novoValorCompra * (1 + markup / 100)).toFixed(2));
      updateInsumo(ins.id, { valorCompra: novoValorCompra, valorVenda: novoValorVenda });
    }

    const novaCompra = { ...data, id: ecId, lancamentoId, semLancamento };
    setEstoqueCompras(prev => [...prev, novaCompra]);
    dbInsert('estoque_compras', toDbEstoqueCompra(novaCompra));
  };
  const deleteEstoqueCompra = (id) => {
    const compra = estoqueCompras.find(c => c.id === id);
    setEstoqueCompras(prev => prev.filter(c => c.id !== id));
    dbDelete('estoque_compras', id);
    if (compra?.lancamentoId) {
      setLancamentos(prev => prev.filter(l => l.id !== compra.lancamentoId));
      dbDelete('financeiro_lancamentos', compra.lancamentoId);
    }
  };

  // ── Avisos periódicos + maternidade ──────────────────────
  // Só a equipe gera avisos (o aparelho do proprietário não grava nada).
  useEffect(() => {
    if (currentUser && currentUser.role !== 'proprietario' && cavalos.length > 0) {
      gerarAvisosPeriodicos();
      gerarAvisosMaternidade();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]);

  // ── Auth (multi-sessão) ───────────────────────────────────
  const [adicionandoConta, setAdicionandoConta] = useState(false);
  const [sessions, setSessions] = useState(() => getSessions());
  const [activeKey, setActiveKey] = useState(() => {
    const s = getActiveSession();
    return s ? s.key : null;
  });
  const refreshSessoes = () => {
    setSessions(getSessions());
    const a = getActiveSession();
    setActiveKey(a ? a.key : null);
  };
  const irParaInicio = (user) => {
    if (user.role === 'operacional') { setScreen('avisos'); setTab('avisos'); }
    else { setScreen('home'); setTab('home'); }
  };
  // Depois de entrar numa conta: fila offline só sobe com a equipe, e só a
  // equipe recebe notificações.
  const aposEntrar = (user) => {
    const ehEquipe = user.role !== 'proprietario';
    liberarSincronizacao(ehEquipe);
    if (ehEquipe) subscribeToPush(user.login || user.nome, user.role);
  };
  const irParaLogin = () => {
    setCurrentUser(null);
    liberarSincronizacao(false);
    setScreen('login'); setTab('home');
  };

  // Reabre a sessão guardada no aparelho e confirma NO SERVIDOR quem é a
  // conta (o que está no localStorage não é mais confiável por si só).
  const restaurarSessao = async () => {
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const ativa = getActiveSession();
      let { data: { session } } = await supabase.auth.getSession();
      if (ativa && (!session || session.user.id !== ativa.userId)) {
        const { data, error } = await supabase.auth.setSession(ativa.tokens);
        if (error && /fetch|network|load failed/i.test(error.message || '')) return ativa.user; // sem rede
        if (error || !data?.session) { removeSession(ativa.key); continue; }
        session = data.session;
      }
      if (!session) return null;
      let acesso;
      try {
        acesso = await carregarMeuAcesso();
      } catch (e) {
        return ativa?.user || null; // sem rede: segue; o banco confere tudo de novo a cada leitura
      }
      if (!acesso) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        if (ativa) { removeSession(ativa.key); continue; }
        return null;
      }
      upsertActive(acesso.usuario, session);
      refreshSessoes();
      return acesso.usuario;
    }
    return null;
  };

  // Ativa a sessão guardada de outra conta do aparelho e recarrega os dados
  // (cada conta vê um pedaço diferente do banco).
  const entrarNaConta = async (entry) => {
    const { data, error } = await supabase.auth.setSession(entry.tokens || {});
    if (error || !data?.session) {
      removeSession(entry.key);
      refreshSessoes();
      setAvisoLogin(`A sessão de ${entry.user?.nome || 'outra conta'} expirou. Entre de novo.`);
      return false;
    }
    let user = entry.user;
    try {
      const acesso = await carregarMeuAcesso();
      if (!acesso) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        removeSession(entry.key);
        refreshSessoes();
        return false;
      }
      user = acesso.usuario;
    } catch (e) { /* sem rede: segue com o que está guardado */ }
    upsertActive(user, data.session);
    refreshSessoes();
    setLoading(true);
    await loadAllData(user);
    setCurrentUser(user);
    setLoading(false);
    aposEntrar(user);
    irParaInicio(user);
    return true;
  };

  const handleLogin = async (user) => {
    // A tela de login já entrou no Supabase Auth; aqui guarda a conta,
    // carrega os dados que ela pode ver e abre o app.
    const { data: { session } } = await supabase.auth.getSession();
    upsertActive(user, session);
    refreshSessoes();
    setAvisoLogin('');
    await loadAllData(user);
    setCurrentUser(user);
    setAdicionandoConta(false);
    aposEntrar(user);
    irParaInicio(user);
  };
  // Sai só desta conta (mantém as outras). Se sobrar 0 → tela de login.
  const handleLogout = async () => {
    const active = getActiveSession();
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    if (active) removeSession(active.key);
    refreshSessoes();
    sessionStorage.removeItem('epona_session');
    const proxima = getActiveSession();
    if (proxima && await entrarNaConta(proxima)) return;
    irParaLogin();
  };
  const handleSwitchSession = async (key) => {
    const entry = getSessionByKey(key);
    if (!entry) return;
    sessionStorage.removeItem('epona_session');
    if (!(await entrarNaConta(entry))) irParaLogin();
  };
  const handleRemoveSessao = (key) => {
    removeSession(key);
    refreshSessoes();
  };
  const handleAddAccount = () => {
    // Mantém as sessões salvas — só sai da tela atual e mostra login.
    setAdicionandoConta(true);
    setCurrentUser(null);
    sessionStorage.removeItem('epona_session');
    setScreen('login'); setTab('home');
  };
  // eslint-disable-next-line no-unused-vars
  const handleSairDeTodas = async () => {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    clearAllSessions();
    refreshSessoes();
    setAdicionandoConta(false);
    sessionStorage.removeItem('epona_session');
    irParaLogin();
  };

  // ── Registros ─────────────────────────────────────────────────
  const addRegistro = (r) => {
    setRegistros(prev => [...prev, r]);
    dbInsert('registros', toDbRegistro(r));
  };
  const deleteRegistro = (id) => {
    setRegistros(prev => prev.filter(r => r.id !== id));
    dbDelete('registros', id);
  };
  const updateRegistro = (id, data) => {
    setRegistros(prev => prev.map(r => r.id === id ? { ...r, ...data } : r));
    dbUpdate('registros', id, data);
  };
  const deleteProcedimento = (id) => {
    setProcedimentos(prev => prev.filter(p => p.id !== id));
    dbDelete('procedimentos', id);
  };

  // ── Insumos ───────────────────────────────────────────────────
  const addInsumo = async (ins) => {
    setInsumos(prev => [...prev, ins]);
    const ok = await dbInsert('insumos', toDbInsumo(ins));
    if (!ok) setInsumos(prev => prev.filter(i => i.id !== ins.id));
    return ok;
  };
  const updateInsumo = async (id, data) => {
    const prevState = insumos;
    setInsumos(prev => prev.map(i => i.id === id ? { ...i, ...data } : i));
    const ok = await dbUpdate('insumos', id, partialToDb(data, INSUMO_MAP));
    if (!ok) setInsumos(prevState);
    return ok;
  };
  const deleteInsumo = (id) => {
    setInsumos(prev => prev.filter(i => i.id !== id));
    dbDelete('insumos', id);
  };

  // ── Funcionários ──────────────────────────────────────────────
  // A senha da equipe não fica mais na tabela: a tela define pelo servidor
  // (Supabase Auth). Aqui só dados do cadastro.
  const addFuncionario = (data) => {
    const { senha, ...dados } = data; // eslint-disable-line no-unused-vars
    const newId = 'fn' + Date.now();
    const newFn = { id: newId, ...dados };
    setFuncionarios(prev => [...prev, newFn]);
    dbInsert('funcionarios', toDbFuncionario(newFn));
    return newId;
  };
  const updateFuncionario = (id, data) => {
    const { senha, ...dados } = data; // eslint-disable-line no-unused-vars
    setFuncionarios(prev => prev.map(f => f.id === id ? { ...f, ...dados } : f));
    dbUpdate('funcionarios', id, partialToDb(dados, FUNCIONARIO_MAP));
  };
  const deleteFuncionario = (id) => {
    setFuncionarios(prev => prev.filter(f => f.id !== id));
    dbDelete('funcionarios', id);
  };

  // ── Eventos ───────────────────────────────────────────────────
  const addEvento = (ev) => {
    const newEv = { id: 'ev' + Date.now(), ...ev };
    setEventos(prev => [...prev, newEv]);
    dbInsert('eventos', toDbEvento(newEv));
  };
  const removeEvento = (id) => {
    setEventos(prev => prev.filter(e => e.id !== id));
    dbDelete('eventos', id);
  };

  // ── Cavalos ───────────────────────────────────────────────────
  const addCavalo = async (data) => {
    const newId = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const newCavalo = { id: newId, ...data };
    setCavalos(prev => [...prev, newCavalo]);
    const ok = await dbInsert('cavalos', toDbCavalo(newCavalo));
    if (!ok) {
      setCavalos(prev => prev.filter(c => c.id !== newId));
      return null;
    }
    return newId;
  };
  const updateCavalo = async (id, partialData) => {
    setCavalos(prev => prev.map(c => c.id === id ? { ...c, ...partialData } : c));
    const ok = await dbUpdate('cavalos', id, partialToDb(partialData, CAVALO_MAP));
    if (!ok) {
      const { data } = await supabase.from('cavalos').select('*').eq('id', id).single();
      if (data) setCavalos(prev => prev.map(c => c.id === id ? fromDbCavalo(data) : c));
    }
  };
  const deleteCavalo = (id) => {
    setCavalos(prev => prev.filter(c => c.id !== id));
    dbDelete('cavalos', id);
  };

  // ── Proprietários ─────────────────────────────────────────────
  const addProprietario = (nome, workspaceId = 'haras') => {
    // Sufixo aleatório para evitar colisão em cliques duplos / multi-usuário.
    const newId = 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novoProp = { id: newId, nome, telefone: '', email: '', workspaceId };
    setProprietarios(prev => [...prev, novoProp]);
    dbInsert('proprietarios', toDbProprietario(novoProp));
    return newId;
  };
  const updateProprietario = (id, updatedData) => {
    setProprietarios(prev => prev.map(p => p.id === id ? { ...p, ...updatedData } : p));
    // Grava só os campos alterados: gravar a linha inteira com o estado da
    // tela apagava o que o próprio proprietário preencheu (cadastro, contrato).
    return dbUpdate('proprietarios', id, partialToDb(updatedData, PROPRIETARIO_MAP));
  };
  // Recarrega um proprietário do banco — usado após RPC (criar credencial,
  // trocar senha) que muda campos fora do fluxo normal do setState.
  const refetchProprietario = async (id) => {
    const [{ data }, { data: pessoais }] = await Promise.all([
      supabase.from('proprietarios').select('*').eq('id', id).single(),
      supabase.from('proprietarios_dados_pessoais').select('*').eq('proprietario_id', id).maybeSingle(),
    ]);
    if (data) setProprietarios(prev => prev.map(p => p.id === id ? fromDbProprietario({ ...data, ...(pessoais || {}) }) : p));
  };
  const deleteProprietario = (id) => {
    setProprietarios(prev => prev.filter(p => p.id !== id));
    dbDelete('proprietarios', id);
    setCavalos(prev => prev.map(c => {
      if ((c.proprietarioIds || []).includes(id)) {
        return { ...c, proprietarioIds: c.proprietarioIds.filter(pid => pid !== id) };
      }
      if (c.proprietarioId === id) {
        return { ...c, proprietarioId: undefined };
      }
      return c;
    }));
  };

  // ── Vets Externos (Epona Repro Team) ─────────────────────────
  const addVetExterno = (data) => {
    const newId = 've_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = { id: newId, nome: data.nome || 'Novo vet', cor: data.cor || '#7c2d8c', ativo: true, residente: !!data.residente };
    setVetsExternos(prev => [...prev, novo]);
    // A marca de residente vai num update à parte: sem a coluna no banco
    // (migração ainda não rodada), só ela falha, e a vet é criada.
    dbInsert('vets_externos', toDbVetExterno({ ...novo, residente: false })).then(ok => {
      if (ok && novo.residente) dbUpdate('vets_externos', newId, { residente: true });
    });
    return newId;
  };
  const updateVetExterno = (id, patch) => {
    setVetsExternos(prev => prev.map(v => v.id === id ? { ...v, ...patch } : v));
    const cur = vetsExternos.find(v => v.id === id);
    const linha = toDbVetExterno({ ...cur, ...patch });
    // Mudou a marca de residente: grava sempre (toDbVetExterno só manda a
    // coluna quando o banco já a tem ou quando a vet é residente).
    if ('residente' in patch && !!patch.residente !== !!cur?.residente) linha.residente = !!patch.residente;
    dbUpdate('vets_externos', id, linha);
  };
  const refetchVetExterno = async (id) => {
    const { data } = await supabase.from('vets_externos').select('*').eq('id', id).single();
    if (data) setVetsExternos(prev => prev.map(v => v.id === id ? fromDbVetExterno(data) : v));
  };
  const deleteVetExterno = (id) => {
    setVetsExternos(prev => prev.filter(v => v.id !== id));
    dbDelete('vets_externos', id);
  };

  // ── Locais Repro (harás de terceiros que a equipe atende) ────
  const addLocalRepro = (data) => {
    const newId = 'loc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = { id: newId, workspaceId: 'repro', ...data };
    setLocaisRepro(prev => [...prev, novo]);
    dbInsert('locais_repro', toDbLocalRepro(novo));
    return newId;
  };
  const updateLocalRepro = (id, patch) => {
    setLocaisRepro(prev => prev.map(l => l.id === id ? { ...l, ...patch } : l));
    const cur = locaisRepro.find(l => l.id === id);
    dbUpdate('locais_repro', id, toDbLocalRepro({ ...cur, ...patch }));
  };
  const deleteLocalRepro = (id) => {
    setLocaisRepro(prev => prev.filter(l => l.id !== id));
    dbDelete('locais_repro', id);
  };

  // ── Centrais de reprodução (destinos de embriões coletados) ──
  const addCentralRepro = (data) => {
    const newId = 'cen_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = { id: newId, workspaceId: 'repro', ...data };
    setCentraisRepro(prev => [...prev, novo]);
    dbInsert('centrais_repro', toDbCentralRepro(novo));
    return newId;
  };
  const updateCentralRepro = (id, patch) => {
    setCentraisRepro(prev => prev.map(c => c.id === id ? { ...c, ...patch } : c));
    const cur = centraisRepro.find(c => c.id === id);
    dbUpdate('centrais_repro', id, toDbCentralRepro({ ...cur, ...patch }));
  };
  const deleteCentralRepro = (id) => {
    setCentraisRepro(prev => prev.filter(c => c.id !== id));
    dbDelete('centrais_repro', id);
  };

  // ── Orçamentos do Repro Team ─────────────────────────────────
  const addOrcamentoRepro = (data) => {
    const newId = 'orc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = {
      id: newId, workspaceId: 'repro',
      criadoPor: currentUser?.nome || '',
      criadoEm: new Date().toISOString(),
      ...data,
    };
    setOrcamentosRepro(prev => [novo, ...prev]);
    dbInsert('orcamentos_repro', toDbOrcamentoRepro(novo));
    return newId;
  };
  const updateOrcamentoRepro = (id, patch) => {
    setOrcamentosRepro(prev => prev.map(o => o.id === id ? { ...o, ...patch, atualizadoEm: new Date().toISOString() } : o));
    const cur = orcamentosRepro.find(o => o.id === id);
    dbUpdate('orcamentos_repro', id, toDbOrcamentoRepro({ ...cur, ...patch }));
  };
  const deleteOrcamentoRepro = (id) => {
    setOrcamentosRepro(prev => prev.filter(o => o.id !== id));
    dbDelete('orcamentos_repro', id);
  };

  // ── Processos de Registro Genealógico (ABCCH) ────────────────
  const addGenealogicoRepro = (data) => {
    const newId = 'gen_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = {
      id: newId, workspaceId: 'repro',
      criadoPor: currentUser?.nome || '',
      criadoEm: new Date().toISOString(),
      ...data,
    };
    setGenealogicosRepro(prev => [novo, ...prev]);
    dbInsert('genealogicos_repro', toDbGenealogicoRepro(novo));
    return newId;
  };
  const updateGenealogicoRepro = (id, patch) => {
    const cur = genealogicosRepro.find(g => g.id === id);
    setGenealogicosRepro(prev => prev.map(g => g.id === id ? { ...g, ...patch, atualizadoEm: new Date().toISOString() } : g));
    dbUpdate('genealogicos_repro', id, toDbGenealogicoRepro({ ...cur, ...patch }));
    // Agendou inspeção agora (não tinha antes)? Cria aviso 'pegar maleta'
    // que fica no mural pro inspetor até a inspeção ser realizada.
    // Dedup: se já existe aviso ativo pra esse processo, não cria outro.
    const agendouAgora = patch.inspecaoAgendadaData && cur?.inspecaoAgendadaData !== patch.inspecaoAgendadaData;
    if (agendouAgora) {
      const avisoAtivo = (avisosRepro || []).find(a =>
        a.tipo === 'pegar_maleta' && a.referenciaId === id && !a.resolvidoEm);
      if (!avisoAtivo) {
        const nomePotro = patch.nomePotro || cur?.nomePotro || '';
        const nomeCruzamento = `${cur?.garanhaoNome || '—'} × ${cur?.eguaDoadoraNome || '—'}`;
        const label = nomePotro || nomeCruzamento;
        addAvisoRepro({
          tipo: 'pegar_maleta',
          texto: `PEGAR MALETA DE INSPEÇÃO · ${label.toUpperCase()} · ${new Date(patch.inspecaoAgendadaData + 'T12:00:00').toLocaleDateString('pt-BR')}`,
          eguaId: null,
          referenciaId: id,
          criadoPor: currentUser?.id || null,
        });
      }
    }
    // Inspeção realizada agora? Resolve o aviso 'pegar maleta' (se
    // existir) e cria aviso 'enviar documentação ABCCH'.
    const realizadaAgora = patch.inspecaoFeita === true && !cur?.inspecaoFeita;
    if (realizadaAgora) {
      // Resolve o aviso de pegar maleta
      const avisoMaleta = (avisosRepro || []).find(a =>
        a.tipo === 'pegar_maleta' && a.referenciaId === id && !a.resolvidoEm);
      if (avisoMaleta) resolverAvisoRepro(avisoMaleta.id, currentUser?.id);
      // Cria aviso de documentação (não duplica)
      const avisoDocAtivo = (avisosRepro || []).find(a =>
        a.tipo === 'enviar_doc_abcch' && a.referenciaId === id && !a.resolvidoEm);
      if (!avisoDocAtivo) {
        const nomePotro = patch.nomePotro || cur?.nomePotro || '';
        const nomeCruzamento = `${cur?.garanhaoNome || '—'} × ${cur?.eguaDoadoraNome || '—'}`;
        const label = nomePotro || nomeCruzamento;
        addAvisoRepro({
          tipo: 'enviar_doc_abcch',
          texto: `ENVIAR DOCUMENTAÇÃO ABCCH · ${label.toUpperCase()}`,
          eguaId: null,
          referenciaId: id,
          criadoPor: currentUser?.id || null,
        });
      }
    }
  };
  const deleteGenealogicoRepro = (id) => {
    setGenealogicosRepro(prev => prev.filter(g => g.id !== id));
    dbDelete('genealogicos_repro', id);
  };

  // ── Valor de km por vet+local (Epona Repro Team) ─────────────
  // Upsert por (vet_id, local_id) — cada vet cobra um valor próprio
  // pelo mesmo local. Se já existe registro pro par, atualiza; senão,
  // cria. Delete quando o valor for zerado explicitamente.
  const upsertVetKmLocal = (vetId, localId, valor) => {
    const existente = vetKmLocais.find(k => k.vetId === vetId && k.localId === localId);
    if (existente) {
      const patch = { valor: Number(valor) || 0 };
      setVetKmLocais(prev => prev.map(k => k.id === existente.id ? { ...k, ...patch } : k));
      dbUpdate('vet_km_por_local', existente.id, { valor: patch.valor });
      return existente.id;
    }
    const newId = 'kml_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = { id: newId, vetId, localId, valor: Number(valor) || 0 };
    setVetKmLocais(prev => [...prev, novo]);
    dbInsert('vet_km_por_local', toDbVetKmLocal(novo));
    return newId;
  };

  // ── Partos ────────────────────────────────────────────────────
  const addParto = (data) => {
    const newId = 'pt_' + Date.now();
    const newParto = { id: newId, ...data };
    setPartos(prev => [...prev, newParto]);
    dbInsert('partos', toDbParto(newParto));
    return newId;
  };
  const updateParto = (id, data) => {
    recentlyUpdatedPartos.current.add(id);
    clearTimeout(recentlyUpdatedPartos.current['t_' + id]);
    recentlyUpdatedPartos.current['t_' + id] = setTimeout(() => {
      recentlyUpdatedPartos.current.delete(id);
    }, 3000);
    // Antes, merged era atribuído dentro do updater do setPartos; a partir da
    // 2ª edição o React adia o updater e merged ficava null → dbUpdate nunca
    // rodava e as edições do parto (incl. insumos) se perdiam no reload.
    const atual = partosRef.current.find(p => p.id === id);
    const merged = atual ? { ...atual, ...data } : null;
    if (merged) partosRef.current = partosRef.current.map(p => p.id === id ? merged : p);
    setPartos(prev => prev.map(p => p.id === id ? { ...p, ...data } : p));
    if (merged) {
      const dbRow = toDbParto(merged);
      delete dbRow.id;
      dbUpdate('partos', id, dbRow);
    }
  };
  const deleteParto = (id) => {
    setPartos(prev => prev.filter(p => p.id !== id));
    dbDelete('partos', id);
  };

  // ── Serviços e Procedimentos ──────────────────────────────────
  const addServico = (data) => {
    const newSv = { id: 'sv_' + Date.now(), ...data };
    setServicos(prev => [...prev, newSv]);
    dbInsert('servicos', toDbServico(newSv));
  };
  const updateServico = (id, data) => {
    setServicos(prev => prev.map(s => s.id === id ? { ...s, ...data } : s));
    dbUpdate('servicos', id, partialToDb(data, SERVICO_MAP));
  };
  const deleteServico = (id) => {
    setServicos(prev => prev.filter(s => s.id !== id));
    dbDelete('servicos', id);
  };
  const addProcedimento = (data) => {
    // Sufixo aleatório: dois procedimentos no mesmo milissegundo (ex.: nota
    // clínica com vários serviços) geravam o mesmo id e um deles se perdia.
    const newProc = { id: 'proc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), ...data };
    setProcedimentos(prev => [...prev, newProc]);
    dbInsert('procedimentos', toDbProcedimento(newProc));
  };

  // ── Lançamentos financeiros ───────────────────────────────────
  const addLancamento = (data) => {
    const novo = { id: 'lan_' + Date.now(), ...data };
    setLancamentos(prev => [...prev, novo]);
    dbInsert('financeiro_lancamentos', toDbLancamento(novo));
  };
  const updateLancamento = (id, changes) => {
    setLancamentos(prev => {
      const updated = prev.map(l => l.id === id ? { ...l, ...changes } : l);
      const full = updated.find(l => l.id === id);
      if (full) dbUpdate('financeiro_lancamentos', id, toDbLancamento(full));
      return updated;
    });
  };
  const deleteLancamento = (id) => {
    setLancamentos(prev => prev.filter(l => l.id !== id));
    dbDelete('financeiro_lancamentos', id);
    // Se o lançamento estava vinculado a uma compra de estoque, marca a
    // compra como semLancamento pra evitar que a migração no loadAllData
    // recrie a saída no próximo refresh.
    const compraVinculada = estoqueCompras.find(c => c.lancamentoId === id);
    if (compraVinculada) {
      setEstoqueCompras(prev => prev.map(c =>
        c.id === compraVinculada.id ? { ...c, lancamentoId: null, semLancamento: true } : c
      ));
      dbUpdate('estoque_compras', compraVinculada.id, { lancamento_id: null, sem_lancamento: true });
    }
  };

  // ── Avisos ────────────────────────────────────────────────────
  const addAviso = (a) => {
    const novoAviso = { id: 'av_' + Date.now(), resolvido: false, respostas: [], ...a };
    setAvisos(prev => [novoAviso, ...prev]);
    dbInsert('avisos', toDbAviso(novoAviso));
    if (novoAviso.urgente) {
      sendPush('⚠️ Aviso urgente', novoAviso.texto, 'all');
    }
  };
  const removeAviso = (id) => {
    setAvisos(prev => prev.filter(a => a.id !== id));
    dbDelete('avisos', id);
  };

  const getDiaSemana = () => new Date().getDay();
  const isSemanaPar = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7);
    const semana = Math.ceil((((d - new Date(d.getFullYear(), 0, 4)) / 86400000) + 1) / 7);
    return semana % 2 === 0;
  };
  const getFreqDias = (freq) => {
    if (freq === 'diario') return 1;
    if (freq === 'semanal') return 7;
    if (freq === 'quinzenal') return 14;
    if (freq?.startsWith('cada')) return parseInt(freq.replace('cada', '')) || 7;
    return 7;
  };
  const gerarAvisosPeriodicos = () => {
    const hoje = new Date().toLocaleDateString('sv-SE');
    const diaSemana = getDiaSemana();
    const semanaPar = isSemanaPar();
    for (const c of cavalos) {
      if (!c.nutricao?.periodicos) continue;
      for (const p of c.nutricao.periodicos) {
        if (p.frequencia === 'diario') {
          // always create alert for daily items
        } else if (p.frequencia?.startsWith('cada')) {
          const interval = getFreqDias(p.frequencia);
          const daysSinceEpoch = Math.floor(Date.now() / 86400000);
          if (daysSinceEpoch % interval !== 0) continue;
        } else {
          if (p.diaSemana !== diaSemana) continue;
          if (p.frequencia === 'quinzenal' && !semanaPar) continue;
        }
        const ins = insumos.find(i => i.id === p.insumoId);
        const texto = `📅 ${ins?.nome || p.insumoId} para ${c.nome} (${p.qtd} ${ins?.unidade || 'un'})`;
        const avisoId = `av_per_${hoje}_${c.id}_${(p.insumoId || 'x').replace(/[^a-zA-Z0-9]/g, '_')}`;
        const jaExiste = avisos.some(a => a.id === avisoId || (a.texto === texto && a.data_entrada === hoje));
        if (!jaExiste) {
          const novoAviso = {
            id: avisoId,
            autor: 'Sistema', avatar: '⚙️', tempo: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), texto,
            urgente: false, resolvido: false, resolvidoPor: '',
            tipo: 'periodico', cavaloId: c.id,
            data_entrada: hoje, respostas: [],
          };
          setAvisos(prev => prev.some(a => a.id === avisoId) ? prev : [novoAviso, ...prev]);
          dbInsertIgnore('avisos', toDbAviso(novoAviso));
        }
      }
    }
  };
  const gerarAvisosMaternidade = () => {
    const hoje = new Date().toLocaleDateString('sv-SE');
    // Rate-limit cross-device: usa o campo ultimo_push_em do próprio
    // aviso (persistido no banco). Antes era via localStorage, que é
    // por dispositivo — cada login de qualquer usuário disparava push
    // novo. Com DB, o 1º dispositivo que disparou grava a data; os
    // demais veem a data == hoje e não disparam.

    for (const c of cavalos) {
      if (!c.gestacao?.dataCobricao) continue;
      if (c.presente === false) continue;
      if (c.workspaceId === 'repro') continue;

      const dataCobricao = new Date(c.gestacao.dataCobricao + 'T00:00:00');
      const diasDeGestacao = Math.floor((Date.now() - dataCobricao.getTime()) / (1000 * 60 * 60 * 24));
      if (diasDeGestacao < 300) continue;

      const avisoId = 'av_mat_' + c.id + '_' + c.gestacao.dataCobricao;
      const texto = `A égua ${c.nome} completou ${diasDeGestacao} dias de gestação e deve ser transferida para o piquete maternidade.`;
      const avisoExistente = avisos.find(a =>
        a.id === avisoId ||
        (a.tipo === 'maternidade' && a.cavaloId === c.id),
      );

      if (avisoExistente) {
        // Resolvido → nunca mais notifica.
        if (avisoExistente.resolvido) continue;
        // Já disparou push hoje em qualquer dispositivo? Pula.
        if ((avisoExistente.ultimoPushEm || '').slice(0, 10) === hoje) continue;
        // Dispara UMA vez e persiste a data no banco.
        sendPush('🏥 Alerta maternidade', texto, 'all');
        setAvisos(prev => prev.map(a => a.id === avisoExistente.id ? { ...a, ultimoPushEm: hoje } : a));
        dbUpdate('avisos', avisoExistente.id, { ultimo_push_em: hoje });
        continue;
      }

      // Cria aviso novo. Push dispara agora e marca ultimo_push_em.
      const novoAviso = {
        id: avisoId,
        autor: 'Sistema', avatar: '🏥',
        tempo: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        texto, urgente: true, resolvido: false, resolvidoPor: '',
        tipo: 'maternidade', cavaloId: c.id,
        data_entrada: hoje, respostas: [],
        ultimoPushEm: hoje,
      };
      setAvisos(prev => {
        if (prev.some(a => a.id === novoAviso.id)) return prev;
        dbInsertIgnore('avisos', toDbAviso(novoAviso));
        return [novoAviso, ...prev];
      });
      sendPush('🏥 Alerta maternidade', texto, 'all');
    }
  };

  const resolverAviso = (id) => {
    const nome = currentUser?.nome || 'Usuário';
    setAvisos(prev => prev.map(a => a.id === id ? { ...a, urgente: false, resolvido: true, resolvidoPor: nome } : a));
    dbUpdate('avisos', id, { urgente: false, resolvido: true, resolvido_por: nome });
  };
  const addResposta = (avisoId, texto) => {
    if (!texto.trim()) return;
    const autor = currentUser?.nome || 'Usuário';
    const avatar = currentUser?.iniciais || 'US';
    const reply = { autor, avatar, texto: texto.trim(), tempo: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) };
    setAvisos(prev => {
      const aviso = prev.find(a => a.id === avisoId);
      if (!aviso) return prev;
      const novasRespostas = [...(aviso.respostas || []), reply];
      dbUpdate('avisos', avisoId, { respostas: novasRespostas });
      return prev.map(a => a.id === avisoId ? { ...a, respostas: novasRespostas } : a);
    });
  };
  const removeFaturaFechada = (id) => {
    setFaturasFechadas(prev => prev.filter(f => f.id !== id));
    dbDelete('faturas_fechadas', id);
    // Remove o lançamento de entrada vinculado — exceto se já está PAGO
    // (antes o pagamento sumia e o cliente voltava a aparecer devendo).
    const lanId = `lan_${id}`;
    const lan = lancamentos.find(l => l.id === lanId);
    if (lan?.pago) return;
    setLancamentos(prev => prev.filter(l => l.id !== lanId));
    dbDelete('financeiro_lancamentos', lanId);
  };

  // ── Lista de Compras ──────────────────────────────────────────
  const addCompra = (c) => {
    const nova = { ...c, id: c.id || 'c_' + Date.now() };
    setCompras(prev => [nova, ...prev]);
    dbInsert('lista_compras', toDbListaCompra(nova));
    sendPush('🛒 Lista de compras', `${nova.nome}${nova.quantidade ? ' · ' + nova.quantidade : ''} adicionado`, 'admin');
  };
  const deleteCompra = (id) => {
    setCompras(prev => prev.filter(c => c.id !== id));
    dbDelete('lista_compras', id);
  };
  const toggleCompra = (id) => {
    // Lê do estado atual (não de dentro do updater, que pode rodar depois).
    const toggled = compras.find(c => c.id === id);
    setCompras(prev => prev.map(c => c.id === id ? { ...c, comprado: !c.comprado } : c));
    if (toggled) dbUpdate('lista_compras', id, { comprado: !toggled.comprado });
  };
  const removeAtividade = (id) => {
    setAtividades(prev => prev.filter(a => a.id !== id));
    dbDelete('atividades', id);
  };

  // ── Atividades (feed da Home) ──────────────────────────────
  const addAtividade = (a) => {
    const nova = { id: a.id || 'at_' + Date.now(), ...a };
    setAtividades(prev => [nova, ...prev]);
    dbInsert('atividades', toDbAtividade(nova));
  };

  // ── Movimentações ─────────────────────────────────────────────
  const addMovimentacao = (m) => {
    setMovimentacoes(prev => [...prev, m]);
    dbInsert('movimentacoes', toDbMovimentacao(m));
  };

  // ── Empresa info ─────────────────────────────────────────────
  const updateEmpresaInfo = (data) => {
    setEmpresaInfo(data);
    dbUpsert('configuracoes', toDbConfiguracao(data));
  };

  // ── Valor fixo do custo operacional (rateio) ─────────────────
  // Gravação direto no banco (sem fila offline) e a partir do que está no
  // banco, não do estado deste aparelho: assim um aparelho desatualizado
  // ou uma gravação reenviada depois não apaga o que outro salvou.
  // op(detalheAtual) → novo detalhe. Devolve { ok, erro?, parcial? }.
  const aplicarValorFixo = async (op) => {
    if (currentUser?.role !== 'admin') return { ok: false, erro: 'Só o administrador muda o valor fixo.' };
    geracaoValorFixoRef.current += 1;
    const r = await gravarValorFixo({
      lerDetalhe: () => supabase.from('custos_fixos').select('*').eq('id', ID_DETALHE_CUSTO_OPERACIONAL).maybeSingle(),
      gravarDetalhe: (linha) => supabase.from('custos_fixos').upsert(linha),
      gravarTotais: (linha) => supabase.from('configuracoes').upsert(linha),
    }, op);
    if (r.detalhe) setDetalheCO(r.detalhe);
    if (r.ok) {
      setCustoOperacional(r.totais);
      setCustoOperacionalErro(false);
      return { ok: true };
    }
    const erro = {
      ler: 'Sem conexão com o banco agora. Tente de novo em instantes.',
      op: r.erro || 'Não consegui montar o valor fixo.',
      detalhe: 'O banco não aceitou salvar o valor fixo. Nada foi alterado.',
      totais: 'A alteração foi salva e já vale nas faturas, mas ainda não chegou ao app dos proprietários. Toque em "Enviar de novo" no aviso.',
    }[r.etapa];
    return { ok: false, parcial: r.etapa === 'totais', erro };
  };
  const lerDetalheValorFixo = async () => {
    const geracao = geracaoValorFixoRef.current;
    const d = await supabase.from('custos_fixos').select('*').eq('id', ID_DETALHE_CUSTO_OPERACIONAL).maybeSingle()
      .then(x => x, e => ({ error: e }));
    if (d.error || geracao !== geracaoValorFixoRef.current) return false;
    setDetalheCO(d.data ? detalheDaLinha(d.data) : null);
    return true;
  };
  // Relê do banco o valor fixo (totais e detalhe) e, para o admin, o
  // cadastro de funcionários (a tabela não tem realtime: outro aparelho
  // pode ter mudado um salário). Devolve true se leu os totais.
  const recarregarValorFixo = async () => {
    const geracao = geracaoValorFixoRef.current;
    const r = await supabase.from('configuracoes').select('*').eq('id', ID_CONFIG_CUSTO_OPERACIONAL).maybeSingle()
      .then(x => x, e => ({ error: e }));
    if (geracao === geracaoValorFixoRef.current) {
      if (r.error) setCustoOperacionalErro(true);
      else { setCustoOperacional(totaisDaLinha(r.data)); setCustoOperacionalErro(false); }
    }
    if (papelRef.current === 'admin') {
      await lerDetalheValorFixo();
      // Com alteração de funcionário ainda na fila offline, a lista do banco
      // está atrás da deste aparelho: não troca.
      if (outboxPendentes() === 0) {
        try {
          const lista = await fetchAll('funcionarios', fromDbFuncionario);
          if (outboxPendentes() === 0) setFuncionarios(lista);
        } catch (e) { console.warn('funcionarios:', e); }
      }
    }
    return !r.error;
  };
  // Conta da fatura: o admin usa o detalhe (gravado primeiro, sempre o
  // valor salvo); os demais perfis, a cópia dos totais.
  const custoOperacionalFatura = useMemo(
    () => (currentUser?.role === 'admin' ? totaisDoDetalhe(detalheCO) : custoOperacional),
    [currentUser?.role, detalheCO, custoOperacional],
  );
  // Aviso na lista de Faturas do admin.
  const avisoValorFixo = useMemo(() => {
    if (currentUser?.role !== 'admin' || !detalheCO) return null;
    if (!custoOperacionalErro && !totaisIguais(totaisDoDetalhe(detalheCO), custoOperacional)) return { tipo: 'pendente' };
    // Compara com a última versão (vigente ou programada): um aumento já
    // programado para o mês que vem não é divergência.
    const ultima = detalheCO.versoes[detalheCO.versoes.length - 1];
    const div = divergenciaSalarios(ultima, salariosDoCadastro(funcionarios));
    return div ? { tipo: 'salarios', ...div } : null;
  }, [currentUser?.role, custoOperacionalErro, detalheCO, custoOperacional, funcionarios]);

  // Sincroniza empresaInfo.fakeHoje com o override global do _hojeDia
  // em screens.jsx. Permite que admin ative antecipação de fechamento
  // (ex: fingir que hoje é 31/10 pra fechar faturas no dia 30). Todos
  // os usuários veem automaticamente via realtime na tabela configuracoes.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (empresaInfo?.fakeHoje) window.__eponaFakeHoje = empresaInfo.fakeHoje;
    else delete window.__eponaFakeHoje;
  }, [empresaInfo?.fakeHoje]);

  // ── Faturas fechadas ──────────────────────────────────────────
  const addFaturaFechada = async (f) => {
    const prevSnapshot = faturasFechadas;
    setFaturasFechadas(prev => [...prev.filter(x => !(x.proprietarioId === f.proprietarioId && x.ano === f.ano && x.mes === f.mes)), f]);
    // Upsert: refechar (após Desfazer) ou auto-fechar bater com manual sobrescreve em vez de quebrar com PK duplicada.
    const ok = await dbUpsert('faturas_fechadas', toDbFaturaFechada(f));
    if (!ok) {
      // DB rejeitou (coluna faltando, RLS, etc.) — desfaz o estado otimista
      // para que o usuário NÃO veja "fechada ✓" enganosamente.
      setFaturasFechadas(prevSnapshot);
      return false;
    }
    // Cria lançamento de entrada apenas para faturas com competência >= cutoff (junho/2026).
    // Competências anteriores são fechadas sem lançar — o usuário cadastrará atrasos manualmente.
    if ((f.total || 0) > 0 && isCompetenciaAptaParaLancamento(f.ano, f.mes)) {
      const prop = proprietarios.find(p => p.id === f.proprietarioId);
      const mesNome = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][f.mes - 1];
      // Vencimento = data de fechamento + 5 dias (editável depois individualmente)
      const fechadaEm = f.fechadaEm ? new Date(f.fechadaEm) : new Date();
      const vencD = new Date(fechadaEm);
      vencD.setDate(vencD.getDate() + 5);
      const dataLanc = vencD.toLocaleDateString('sv-SE');
      const vencimentoStr = vencD.toLocaleDateString('pt-BR');
      const lanc = {
        id: `lan_${f.id}`,
        tipo: 'entrada',
        valor: f.total,
        data: dataLanc,
        quem: prop?.nome || f.proprietarioNome || '',
        motivo: `Fatura ${mesNome}/${f.ano} — ${prop?.nome || f.proprietarioNome || ''} (venc. ${vencimentoStr})`,
        categoria: 'Faturamento clientes',
        // Refechamento após "Desfazer": preserva o pagamento já registrado.
        pago: lancamentos.find(l => l.id === `lan_${f.id}`)?.pago || false,
        pagoEm: lancamentos.find(l => l.id === `lan_${f.id}`)?.pagoEm || null,
        recorrenciaId: null,
        _faturaFechadaId: f.id,
      };
      setLancamentos(prev => [lanc, ...prev.filter(l => l.id !== lanc.id)]);
      // Upsert para tolerar PK duplicada quando a fatura é reaberta e refechada.
      dbUpsert('financeiro_lancamentos', toDbLancamento(lanc));
    }
    return true;
  };

  // ── Faturas Repro (Epona Repro Team) ──────────────────────────
  // Snapshot da fatura mensal (calcFaturaRepro) + divisão congelada
  // (dividirFatura). Status: 'fechada' | 'paga'. Reabrir = DELETE.
  const addFaturaRepro = async (f) => {
    const prevSnapshot = faturasRepro;
    setFaturasRepro(prev => [...prev.filter(x => x.id !== f.id), f]);
    const ok = await dbUpsert('faturas_repro', toDbFaturaRepro(f));
    if (!ok) {
      setFaturasRepro(prevSnapshot);
      return false;
    }
    return true;
  };
  const updateFaturaRepro = async (id, patch) => {
    const prevSnapshot = faturasRepro;
    const atual = faturasRepro.find(f => f.id === id);
    if (!atual) return false;
    const merged = { ...atual, ...patch };
    setFaturasRepro(prev => prev.map(f => f.id === id ? merged : f));
    const ok = await dbUpsert('faturas_repro', toDbFaturaRepro(merged));
    if (!ok) {
      setFaturasRepro(prevSnapshot);
      return false;
    }
    return true;
  };
  const removeFaturaRepro = (id) => {
    setFaturasRepro(prev => prev.filter(f => f.id !== id));
    dbDelete('faturas_repro', id);
  };
  // Ajustes manuais de visitas na fatura do Repro (excluir/acrescentar).
  // Ficam fora do snapshot: reabrir a fatura não os perde.
  const addAjusteFaturaRepro = async (a) => {
    const id = a.id || 'afr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = { ...a, id };
    setAjustesFaturasRepro(prev => [...prev, novo]);
    const ok = await dbInsert('faturas_repro_ajustes', toDbAjusteFaturaRepro(novo));
    if (!ok) {
      setAjustesFaturasRepro(prev => prev.filter(x => x.id !== id));
      return false;
    }
    return true;
  };
  const removeAjusteFaturaRepro = (id) => {
    setAjustesFaturasRepro(prev => prev.filter(a => a.id !== id));
    dbDelete('faturas_repro_ajustes', id);
  };

  // ── Contratos de assessoria ──────────────────────────────────
  const addContratoAssessoria = async (c) => {
    const id = c.id || 'ca_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const novo = { ...c, id, workspaceId: c.workspaceId || 'repro' };
    setContratosAssessoria(prev => [...prev, novo]);
    const ok = await dbInsert('contratos_assessoria', toDbContratoAssessoria(novo));
    if (!ok) setContratosAssessoria(prev => prev.filter(x => x.id !== id));
    return ok ? id : null;
  };
  const updateContratoAssessoria = (id, patch) => {
    setContratosAssessoria(prev => prev.map(c => c.id === id ? { ...c, ...patch } : c));
    const atual = contratosAssessoria.find(c => c.id === id);
    if (!atual) return;
    const merged = { ...atual, ...patch };
    const dbRow = toDbContratoAssessoria(merged);
    delete dbRow.id;
    dbUpdate('contratos_assessoria', id, dbRow);
  };
  const deleteContratoAssessoria = (id) => {
    setContratosAssessoria(prev => prev.filter(c => c.id !== id));
    dbDelete('contratos_assessoria', id);
  };

  // ── Visitas clínicas ─────────────────────────────────────────
  const addVisitaClinica = async (v) => {
    const id = v.id || 'vc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const nova = { ...v, id, workspaceId: v.workspaceId || 'repro' };
    setVisitasClinicas(prev => [...prev, nova]);
    const ok = await dbInsert('visitas_clinicas', toDbVisitaClinica(nova));
    if (!ok) setVisitasClinicas(prev => prev.filter(x => x.id !== id));
    return ok ? id : null;
  };
  const updateVisitaClinica = (id, patch) => {
    setVisitasClinicas(prev => prev.map(v => v.id === id ? { ...v, ...patch } : v));
    const atual = visitasClinicas.find(v => v.id === id);
    if (!atual) return;
    const merged = { ...atual, ...patch };
    const dbRow = toDbVisitaClinica(merged);
    delete dbRow.id;
    dbUpdate('visitas_clinicas', id, dbRow);
  };
  const deleteVisitaClinica = (id) => {
    setVisitasClinicas(prev => prev.filter(v => v.id !== id));
    dbDelete('visitas_clinicas', id);
  };

  // ── Minha conta ───────────────────────────────────────────────
  const updateMinhaConta = (data) => {
    if (!currentUser) return;
    const fn = funcionarios.find(f => f.id === currentUser.id);
    // Só os campos da tela: regravar a linha inteira levava salário/função do
    // estado da tela (e o banco só deixa admin mudar esses campos).
    if (fn) updateFuncionario(fn.id, data);
    setCurrentUser(prev => {
      const next = {
        ...prev,
        nome: data.nome || prev.nome,
        iniciais: (data.nome || prev.nome).split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase(),
      };
      updateActiveUser(next);
      return next;
    });
  };

  // ── Auto-fechar faturas dos meses anteriores ─────────────────
  // Roda uma vez por sessão, depois do carregamento dos dados.
  // Fecha todas as faturas de competências anteriores ao mês atual que ainda
  // não estão fechadas. Para competências < cutoff (junho/2026), addFaturaFechada
  // não cria lançamento de entrada — exatamente o comportamento desejado.
  const autoFechouRef = useRef(false);
  useEffect(() => {
    if (autoFechouRef.current) return;
    if (loading) return;
    if (proprietarios.length === 0 || cavalos.length === 0) return;
    // Só o admin fecha automaticamente (antes qualquer login/dispositivo,
    // inclusive vet e proprietário, congelava o mês anterior).
    if (currentUser?.role !== 'admin') return;
    // Não fecha com lançamentos ainda na fila offline (ficariam de fora).
    if (outboxPendentes() > 0) return;
    autoFechouRef.current = true;

    const hoje = new Date();
    const anoAtual = hoje.getFullYear();
    const mesAtual = hoje.getMonth() + 1;
    // Só haras (as éguas/proprietários do Repro Team têm fatura própria e
    // entravam no rateio do custo fixo, baixando a cota).
    const cavalosH = cavalosComInsumoProp.filter(c => (c.workspaceId || 'haras') === 'haras');
    const proprietariosH = proprietarios.filter(p => (p.workspaceId || 'haras') === 'haras');

    // 1º lança o que ficou sem cobrança (caderno de reprodução do haras e
    // insumos de parto, de set/2026 em diante) — ANTES de fechar o mês, senão
    // o fechamento congelaria a fatura sem esses itens. Ids fixos: rodar de
    // novo (outro aparelho/sessão) não duplica.
    const idsRepro = new Set(cavalos.filter(c => (c.workspaceId || 'haras') === 'repro').map(c => c.id));
    const pend = cobrancasPendentes({
      registrosReproducao, partos, registros, procedimentos, insumos,
      idsCavalosRepro: idsRepro, desde: COBRANCAS_PENDENTES_DESDE,
    });
    if (pend.novosRegistros.length || pend.novosProcedimentos.length || pend.partosPatch.length || pend.remocoes.length) {
      console.log(`[Cobranças pendentes] ${pend.novosRegistros.length} insumo(s), ${pend.novosProcedimentos.length} procedimento(s), ${pend.partosPatch.length} parto(s), ${pend.remocoes.length} assistência(s) de parto convertida(s) de insumo para procedimento`);
      if (pend.novosRegistros.length) {
        setRegistros(prev => { const ids = new Set(prev.map(r => r.id)); return [...prev, ...pend.novosRegistros.filter(r => !ids.has(r.id))]; });
        pend.novosRegistros.forEach(r => dbInsertIgnore('registros', toDbRegistro(r)));
      }
      const insercoesProc = new Map();
      if (pend.novosProcedimentos.length) {
        setProcedimentos(prev => { const ids = new Set(prev.map(p => p.id)); return [...prev, ...pend.novosProcedimentos.filter(p => !ids.has(p.id))]; });
        pend.novosProcedimentos.forEach(p => {
          const gravacao = dbInsertIgnore('procedimentos', toDbProcedimento(p));
          insercoesProc.set(p.id, gravacao);
          // Não gravou: sai também da tela, senão aparece junto com o
          // registro que continua cobrando (a próxima carga tenta de novo).
          Promise.resolve(gravacao).then(ok => {
            if (ok === false) setProcedimentos(prev => prev.filter(x => x.id !== p.id));
          });
        });
      }
      // Parto com procedimento novo só é atualizado depois de gravá-lo.
      pend.partosPatch.forEach(pp => {
        const gravacoes = (pp.aposGravar || []).map(id => insercoesProc.get(id)).filter(Boolean);
        Promise.all(gravacoes).then(oks => {
          if (oks.every(ok => ok !== false)) updateParto(pp.id, { insumosUsados: pp.insumosUsados });
        });
      });
      // Assistência ao parto que estava como insumo: cada registro antigo só
      // sai depois que o procedimento que o substitui foi gravado.
      aplicarRemocoes(pend.remocoes, insercoesProc, deleteRegistro);
    }
    // O fechamento automático logo abaixo usa estas listas: sem tirar os
    // registros convertidos, o mês fecharia contando a assistência duas vezes.
    const removidos = new Set(pend.remocoes.map(r => r.registroId));
    const registrosC = [...registrosComCobertura.filter(r => !removidos.has(String(r.id))), ...pend.novosRegistros];
    const procedimentosC = [...procedimentos, ...pend.novosProcedimentos];
    const deps = { cavalos: cavalosH, registros: registrosC, procedimentos: procedimentosC, servicos, insumos, movimentacoes, custosFixos, custoOperacional: custoOperacionalFatura };

    const fechamentos = [];
    // Volta até 24 meses ou até encontrar 3 meses consecutivos sem nada para fechar
    let mesesConsecutivosVazios = 0;
    for (let i = 1; i <= 24 && mesesConsecutivosVazios < 3; i++) {
      const d = new Date(anoAtual, mesAtual - 1 - i, 1);
      const ano = d.getFullYear();
      const mes = d.getMonth() + 1;
      const ref = { ano, mes };
      let fechadosEsseMes = 0;

      proprietariosH.forEach(prop => {
        // Epona Stud (próprio) não tem fatura.
        if (isProprietarioProprio(prop, empresaInfo)) return;
        const jaFechada = faturasFechadas.find(f => f.proprietarioId === prop.id && f.ano === ano && f.mes === mes);
        if (jaFechada) return;
        const r = calcFaturaProprietario(prop.id, ref, deps);
        if (r.cavalosObj.length === 0) return;
        if (r.total <= 0) return;

        const linhas = montarLinhasFechamento(r);

        fechamentos.push({
          id: `ff_${prop.id}_${ano}_${mes}`,
          proprietarioId: prop.id, proprietarioNome: prop.nome,
          ano, mes,
          total: r.total, mensalidades: r.mensalidades, perfilNutricional: r.perfilNutricional,
          insumosAvulsos: r.insumosAvulsos, procedimentosAvulsos: r.procedimentosAvulsos,
          custoFixoRateado: r.custoFixoRateado,
          linhas, fechadaPor: 'Sistema (auto)',
          fechadaEm: new Date().toISOString(),
        });
        fechadosEsseMes++;
      });

      if (fechadosEsseMes === 0) mesesConsecutivosVazios++;
      else mesesConsecutivosVazios = 0;
    }

    if (fechamentos.length > 0) {
      console.log(`[Auto-fechar] ${fechamentos.length} fatura(s) anteriores serão fechadas (sem lançar em Entradas para competências < ${CUTOFF_LANCAMENTO})`);
      // Batch: 1 setState só (antes eram N setStates → N re-renders → travava).
      setFaturasFechadas(prev => {
        const semAntigas = prev.filter(x => !fechamentos.some(f => f.proprietarioId === x.proprietarioId && f.ano === x.ano && f.mes === x.mes));
        return [...semAntigas, ...fechamentos];
      });
      // Serializa as inserções pra não saturar a rede/renderer.
      (async () => {
        for (const f of fechamentos) {
          await dbUpsert('faturas_fechadas', toDbFaturaFechada(f));
          if ((f.total || 0) > 0 && isCompetenciaAptaParaLancamento(f.ano, f.mes)) {
            const prop = proprietarios.find(pp => pp.id === f.proprietarioId);
            const mesNome = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][f.mes - 1];
            const fechadaEm = f.fechadaEm ? new Date(f.fechadaEm) : new Date();
            const vencD = new Date(fechadaEm); vencD.setDate(vencD.getDate() + 5);
            const dataLanc = vencD.toLocaleDateString('sv-SE');
            const vencimentoStr = vencD.toLocaleDateString('pt-BR');
            const lanc = {
              id: `lan_${f.id}`, tipo: 'entrada', valor: f.total, data: dataLanc,
              quem: prop?.nome || f.proprietarioNome || '',
              motivo: `Fatura ${mesNome}/${f.ano} — ${prop?.nome || f.proprietarioNome || ''} (venc. ${vencimentoStr})`,
              categoria: 'Faturamento clientes', pago: false, pagoEm: null, recorrenciaId: null,
              _faturaFechadaId: f.id,
            };
            setLancamentos(prev => [lanc, ...prev.filter(l => l.id !== lanc.id)]);
            await dbUpsert('financeiro_lancamentos', toDbLancamento(lanc));
          }
        }
      })();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, proprietarios.length, cavalos.length, currentUser?.role]);

  // ── Seed (dev only) ───────────────────────────────────────────
  const handleSeed = async () => {
    const log = (msg) => console.log('[Seed]', msg);
    const results = await seedDatabase({ proprietarios, cavalos, insumos, servicos, funcionarios }, log);
    const ok = results.filter(r => r.ok).length;
    const fail = results.filter(r => !r.ok);
    alert(fail.length === 0
      ? `Seed concluído! ${ok} tabelas inseridas.`
      : `Seed parcial: ${ok} ok, ${fail.map(r => r.label).join(', ')} com erro.`);
  };

  // ── Derivados ─────────────────────────────────────────────────
  // Segrega por workspace: telas do admin/vet/operacional só veem 'haras';
  // o shell do repro filtra 'repro' internamente. Garante isolamento das
  // duas contas paralelas mesmo que uma tela reutilizada esqueça de filtrar.
  const proprietariosHaras = useMemo(() => proprietarios.filter(p => (p.workspaceId || 'haras') === 'haras'), [proprietarios]);
  const cavalosHaras       = useMemo(() => cavalosComInsumoProp.filter(c => (c.workspaceId || 'haras') === 'haras'), [cavalosComInsumoProp]);
  const insumosHaras       = useMemo(() => insumos.filter(i => (i.workspaceId || 'haras') === 'haras'), [insumos]);
  const servicosHaras      = useMemo(() => servicos.filter(s => (s.workspaceId || 'haras') === 'haras'), [servicos]);
  // Dados ligados a animais: o hub vet do Repro Team grava atividades, avisos,
  // registros, procedimentos, partos etc. das éguas do Repro nas MESMAS
  // tabelas. Nas telas do haras só entram itens de animais do haras (ou sem
  // animal). Catálogo (insumos/serviços) segue compartilhado de propósito.
  const idsCavalosRepro    = useMemo(() => new Set(cavalos.filter(c => (c.workspaceId || 'haras') === 'repro').map(c => c.id)), [cavalos]);
  const soHaras = (arr, campo = 'cavaloId') => (arr || []).filter(x => !x?.[campo] || !idsCavalosRepro.has(x[campo]));
  const registrosH         = useMemo(() => soHaras(registrosComCobertura), [registrosComCobertura, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const procedimentosH     = useMemo(() => soHaras(procedimentos), [procedimentos, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const movimentacoesH     = useMemo(() => soHaras(movimentacoes), [movimentacoes, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const atividadesH        = useMemo(() => soHaras(atividades), [atividades, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const avisosH            = useMemo(() => soHaras(avisos), [avisos, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const partosH            = useMemo(() => soHaras(partos, 'eguaId'), [partos, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const registrosReproH    = useMemo(() => soHaras((registrosReproducao || []).filter(r => r.workspaceId !== 'repro'), 'eguaId'), [registrosReproducao, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const anotacoesClinicasH = useMemo(() => soHaras(anotacoesClinicas), [anotacoesClinicas, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const medicoesH          = useMemo(() => soHaras(medicoes), [medicoes, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const examesH            = useMemo(() => soHaras(exames), [exames, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const emergenciasH       = useMemo(() => soHaras(emergencias), [emergencias, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const vacinacoesAnimaisH = useMemo(() => soHaras(vacinacoesAnimais), [vacinacoesAnimais, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const vermifugacoesAnimaisH = useMemo(() => soHaras(vermifugacoesAnimais), [vermifugacoesAnimais, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const opgsH              = useMemo(() => soHaras(opgs), [opgs, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const progProgramasH     = useMemo(() => soHaras(progProgramas), [progProgramas, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const progAplicacoesH    = useMemo(() => soHaras(progAplicacoes), [progAplicacoes, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  const frascosAbertosH    = useMemo(() => soHaras(frascosAbertos), [frascosAbertos, idsCavalosRepro]); // eslint-disable-line react-hooks/exhaustive-deps
  // Reprodução do Repro Team no local Epona Stud, para o Haras (mesmos
  // registros, sem cópia; a cobrança continua só no Repro Team).
  const espelhoEponaStud   = useMemo(() => dadosEspelhoEponaStud({
    locaisRepro, cavalos, proprietarios, registrosReproducao, agendamentosRepro, avisosRepro, vetsExternos,
  }), [locaisRepro, cavalos, proprietarios, registrosReproducao, agendamentosRepro, avisosRepro, vetsExternos]);

  // ── Tab → screen sync ─────────────────────────────────────────
  useEffect(() => {
    if (!currentUser) return;
    // Proprietário roda no shell próprio (ProprietarioApp) e ignora este sync.
    if (currentUser.role === 'proprietario' || currentUser.role === 'repro') return;
    if (tab === 'home' && !['historico'].includes(screen)) setScreen('home');
    if (tab === 'cavalos' && !['addCavalo', 'cavaloDetalhe', 'editarCavalo'].includes(screen)) setScreen('cavalos');
    if (tab === 'cadastros' && !['cadProprietarios','cadCavalos','cadInsumos','cadMensalidades','cadServicos','cadEmpresa','addInsumo','editarInsumo'].includes(screen)) setScreen('cadastros');
    if (tab === 'faturas' && !['faturaDetalhe', 'consumo', 'pedidoRacao'].includes(screen)) setScreen('faturas');
    if (tab === 'nutricional' && !['editarCavalo', 'cavaloDetalhe'].includes(screen)) setScreen('nutricional');
    if (tab === 'avisos')    setScreen('avisos');
    if (tab === 'equipe')    setScreen('planner');
    if (tab === 'partos' && !['registrarParto', 'partoDetalhe', 'eguaGestanteDetalhe', 'reproEpona'].includes(screen)) setScreen('partos');
    if (tab === 'compras') setScreen('compras');
  }, [tab, currentUser]);

  // ── Fluxo de registro ─────────────────────────────────────────
  useEffect(() => {
    if (screen === 'registrar' && !fluxo) setFluxo(tweaks.defaultFlow);
    if (screen !== 'registrar') setFluxo(null);
  }, [screen]);

  const goScreen = (s) => {
    if (currentUser?.role === 'operacional' && !['avisos', 'nutricional', 'compras', 'planner', 'minhaConta'].includes(s)) return;
    if (currentUser?.role === 'vet' && ['faturas', 'faturaDetalhe', 'cadMensalidades'].includes(s)) return;
    if (currentUser?.role === 'operacional' && ['partos', 'registrarParto', 'partoDetalhe'].includes(s)) return;
    // O mês de destino de registro (correção de fatura) só vale enquanto se está no fluxo de registro
    if (s !== 'registrar' && s !== 'registrarProcedimento') setMesRegistroDestino(null);
    setScreen(s);
    if (s === 'home' || s === 'historico') setTab('home');
    if (s === 'cavalos' || s === 'addCavalo' || s === 'cavaloDetalhe' || s === 'editarCavalo') setTab('cavalos');
    if (s === 'cadastros' || s.startsWith('cad') || s === 'addInsumo' || s === 'editarInsumo' || s === 'cadEmpresa') setTab('cadastros');
    if (s === 'faturas' || s === 'faturaDetalhe' || s === 'consumo') setTab('faturas');
    if (s === 'avisos') setTab('avisos');
    if (s === 'nutricional') setTab('nutricional');
    if (s === 'compras') setTab('compras');
    // Funcionários (em Cadastros) e a ficha ficam na aba atual: a aba Equipe
    // sempre volta para a escala, que não mostra os administradores.
    if (s === 'planner') setTab('equipe');
    if (s === 'partos' || s === 'registrarParto' || s === 'partoDetalhe' || s === 'eguaGestanteDetalhe' || s === 'reproEpona') setTab('partos');
  };
  const abrirEspelhoEponaStud = (voltar, evento = null) => {
    setEspelhoAbrir({ voltar, evento });
    goScreen('reproEpona');
  };

  // ── Render ────────────────────────────────────────────────────
  let content;
  if (loading) {
    content = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 16 }}>
        <img src="assets/logo-epona.png" style={{ width: 52, height: 52, objectFit: 'contain', opacity: 0.5 }} alt="" />
        <div style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink-3)' }}>Carregando…</div>
      </div>
    );
  } else if (!currentUser) {
    content = <LoginScreen onLogin={handleLogin} aviso={avisoLogin} onCancelAddAccount={adicionandoConta && sessions.length > 0 ? () => {
      setAdicionandoConta(false);
      const a = sessions.find(s => s.key === activeKey) || sessions[0];
      if (a) handleSwitchSession(a.key);
    } : null} />;
  }
  // ─── Gates de onboarding do proprietário ────────────────────
  // ORDEM RÍGIDA: senha → cadastro → contrato.
  // Lê o estado direto do BANCO (proprietarios array vem do DB) em vez do
  // snapshot do currentUser em localStorage — que fica desatualizado após
  // refresh de página. Assim, se o banco já diz contrato_status='assinado',
  // o gate é pulado mesmo que o localStorage esteja com valor antigo.
  else if (currentUser.role === 'proprietario' && (() => {
    if (currentUser.senhaProvisoria === false) return false;
    const p = proprietarios.find(x => x.id === currentUser.id);
    return p ? p.senhaProvisoria : currentUser.senhaProvisoria;
  })()) {
    content = <TrocarSenhaScreen
      currentUser={currentUser}
      onComplete={(patch) => {
        setCurrentUser(u => { const next = { ...u, ...patch }; updateActiveUser(next); return next; });
        refetchProprietario(currentUser.id);
      }}
      onLogout={handleLogout}
    />;
  }
  else if (currentUser.role === 'proprietario' && (() => {
    if (currentUser.cadastroCompleto === true) return false;
    const p = proprietarios.find(x => x.id === currentUser.id);
    return p ? !p.cadastroCompleto : !currentUser.cadastroCompleto;
  })()) {
    const propAtual = proprietarios.find(p => p.id === currentUser.id);
    content = <CadastroCompletoScreen
      currentUser={currentUser}
      proprietarioAtual={propAtual}
      onComplete={async (patch) => {
        // Grava pelo servidor (só os campos do cadastro, só da própria linha).
        await completarCadastroProprietario(patch);
        await refetchProprietario(currentUser.id);
        setCurrentUser(u => { const next = { ...u, cadastroCompleto: true }; updateActiveUser(next); return next; });
      }}
      onLogout={handleLogout}
    />;
  }
  else if (currentUser.role === 'proprietario' && (() => {
    if (currentUser.contratoStatus === 'assinado') return false;
    const p = proprietarios.find(x => x.id === currentUser.id);
    const status = p ? p.contratoStatus : currentUser.contratoStatus;
    return status !== 'assinado';
  })()) {
    const propAtual = proprietarios.find(p => p.id === currentUser.id);
    content = <AssinaturaContratoScreen
      currentUser={currentUser}
      proprietarioAtual={propAtual}
      onComplete={async (patch) => {
        // O status já foi gravado pela Edge Function do Assinafy; só relê o
        // cadastro (gravar daqui sobrescrevia o nº do documento com vazio).
        await refetchProprietario(currentUser.id);
        setCurrentUser(u => { const next = { ...u, contratoStatus: patch.contratoStatus }; updateActiveUser(next); return next; });
      }}
      onLogout={handleLogout}
    />;
  }
  // ─── Gate + Shell do Epona Repro Team (vet externo) ─────────
  // Regra: se currentUser diz senhaProvisoria=false (setado pelo onComplete
  // depois da RPC de troca), respeita — o array vindo do boot está stale
  // até refetch. Senão, consulta DB (via array) pra não perder gate após
  // refresh.
  else if (currentUser.role === 'repro' && (() => {
    if (currentUser.senhaProvisoria === false) return false;
    const v = vetsExternos.find(x => x.id === currentUser.id);
    return v ? v.senhaProvisoria : currentUser.senhaProvisoria;
  })()) {
    content = <TrocarSenhaVetScreen
      currentUser={currentUser}
      onComplete={(patch) => {
        setCurrentUser(u => ({ ...u, ...patch }));
        // Refetch pra sincronizar o array com o DB (senha_provisoria=false).
        refetchVetExterno(currentUser.id);
      }}
      onLogout={handleLogout}
    />;
  }
  else if (currentUser.role === 'repro') {
    content = <ReproApp
      currentUser={currentUser}
      vetsExternos={vetsExternos}
      locaisRepro={locaisRepro}
      centraisRepro={centraisRepro}
      orcamentosRepro={orcamentosRepro}
      genealogicosRepro={genealogicosRepro}
      vetKmLocais={vetKmLocais}
      avisosRepro={avisosRepro}
      resolverAvisoRepro={resolverAvisoRepro}
      faturasRepro={faturasRepro}
      addFaturaRepro={addFaturaRepro}
      updateFaturaRepro={updateFaturaRepro}
      removeFaturaRepro={removeFaturaRepro}
      ajustesFaturasRepro={ajustesFaturasRepro}
      addAjusteFaturaRepro={addAjusteFaturaRepro}
      removeAjusteFaturaRepro={removeAjusteFaturaRepro}
      contratosAssessoria={contratosAssessoria}
      addContratoAssessoria={addContratoAssessoria}
      updateContratoAssessoria={updateContratoAssessoria}
      deleteContratoAssessoria={deleteContratoAssessoria}
      visitasClinicas={visitasClinicas}
      addVisitaClinica={addVisitaClinica}
      updateVisitaClinica={updateVisitaClinica}
      deleteVisitaClinica={deleteVisitaClinica}
      empresaInfo={empresaInfo}
      proprietarios={proprietarios /* completo — ReproApp filtra internamente */}
      cavalos={cavalos /* completo — ReproApp filtra internamente */}
      registrosReproducao={registrosReproducao}
      agendamentosRepro={agendamentosRepro}
      addAgendamentoRepro={addAgendamentoRepro}
      updateAgendamentoRepro={updateAgendamentoRepro}
      deleteAgendamentoRepro={deleteAgendamentoRepro}
      botijoesRepro={botijoesRepro}
      palhetasRepro={palhetasRepro}
      movimentosBotijaoRepro={movimentosBotijaoRepro}
      botijaoReproAviso={botijaoReproAviso}
      addBotijaoRepro={addBotijaoRepro}
      updateBotijaoRepro={updateBotijaoRepro}
      addPalhetaRepro={addPalhetaRepro}
      updatePalhetaRepro={updatePalhetaRepro}
      addMovimentoBotijaoRepro={addMovimentoBotijaoRepro}
      updateMovimentoBotijaoRepro={updateMovimentoBotijaoRepro}
      insumos={insumos}
      servicos={servicos}
      addLocalRepro={addLocalRepro}
      updateLocalRepro={updateLocalRepro}
      deleteLocalRepro={deleteLocalRepro}
      addCentralRepro={addCentralRepro}
      updateCentralRepro={updateCentralRepro}
      deleteCentralRepro={deleteCentralRepro}
      addOrcamentoRepro={addOrcamentoRepro}
      updateOrcamentoRepro={updateOrcamentoRepro}
      deleteOrcamentoRepro={deleteOrcamentoRepro}
      addGenealogicoRepro={addGenealogicoRepro}
      updateGenealogicoRepro={updateGenealogicoRepro}
      deleteGenealogicoRepro={deleteGenealogicoRepro}
      upsertVetKmLocal={upsertVetKmLocal}
      addProprietario={addProprietario}
      updateProprietario={updateProprietario}
      deleteProprietario={deleteProprietario}
      addCavalo={addCavalo}
      updateCavalo={updateCavalo}
      deleteCavalo={deleteCavalo}
      addRegistroReproducao={addRegistroReproducao}
      updateRegistroReproducao={updateRegistroReproducao}
      deleteRegistroReproducao={deleteRegistroReproducao}
      addInsumo={addInsumo}
      updateInsumo={updateInsumo}
      deleteInsumo={deleteInsumo}
      addServico={addServico}
      updateServico={updateServico}
      deleteServico={deleteServico}
      sessions={sessions}
      activeKey={activeKey}
      onSwitchSession={handleSwitchSession}
      onAddAccount={handleAddAccount}
      onRemoveSession={handleRemoveSessao}
      onLogout={handleLogout}
      vetBundle={{
        partos, movimentacoes, registros, procedimentos, custosFixos,
        addRegistro, addAtividade, addProcedimento, addAviso,
        deleteRegistro, deleteProcedimento,
        addParto, updateParto, deleteParto,
        protocolosVacinacao, vacinacoesAnimais, addProtocoloVacinacao,
        updateProtocoloVacinacao, deleteProtocoloVacinacao, upsertVacinacaoAnimal,
        protocolosVermifugacao, vermifugacoesAnimais, opgs,
        addProtocoloVermifugacao, updateProtocoloVermifugacao, deleteProtocoloVermifugacao,
        addVermifugacaoAnimal, addOpg, updateOpg, deleteOpg,
        medicoes, addMedicao, updateMedicao, deleteMedicao,
        anotacoesClinicas, addAnotacaoClinica, updateAnotacaoClinica, deleteAnotacaoClinica,
        exames, uploadExame, deleteExame,
        emergencias, emergMedicacoes, emergAgendas, emergParametros, emergNotas, emergExames,
        addEmergencia, updateEmergencia, encerrarEmergencia, deleteEmergencia,
        addEmergMedicacao, updateEmergMedicacao, deleteEmergMedicacao,
        addEmergAgenda, updateEmergAgenda, deleteEmergAgenda,
        addEmergParametro, updateEmergParametro, deleteEmergParametro,
        addEmergNota, updateEmergNota, deleteEmergNota,
        uploadEmergExame, deleteEmergExame,
        frascosAbertos, addFrascoAberto, updateFrascoAberto,
        progProgramas, progAplicacoes,
        addProgesteronaPrograma, encerrarProgesteronaPrograma, deleteProgesteronaPrograma,
        updateProgesteronaAplicacao,
      }}
    />;
  }
  // Todos os gates passaram → app read-only do proprietário
  else if (currentUser.role === 'proprietario') {
    content = <ProprietarioApp
      currentUser={currentUser}
      proprietarios={proprietarios /* completo — ProprietarioApp filtra internamente */}
      cavalos={cavalosComInsumoProp /* completo — ProprietarioApp filtra internamente */}
      registros={registrosComCobertura}
      procedimentos={procedimentos}
      servicos={servicos}
      insumos={insumos}
      movimentacoes={movimentacoes}
      custosFixos={custosFixos}
      custoOperacional={custoOperacional}
      faturasFechadas={faturasFechadas}
      partos={partos}
      faturaRef={faturaRef}
      setFaturaRef={setFaturaRef}
      empresaInfo={empresaInfo}
      avisos={avisos}
      atividades={atividades}
      nutricaoOrdem={nutricaoOrdem}
      rateio={rateioProp}
      vetData={{
        anotacoesClinicas, medicoes, exames, registrosReproducao,
        protocolosVacinacao, vacinacoesAnimais,
        protocolosVermifugacao, vermifugacoesAnimais, opgs,
        progProgramas, progAplicacoes,
      }}
      sessions={sessions}
      activeKey={activeKey}
      onSwitchSession={handleSwitchSession}
      onAddAccount={handleAddAccount}
      onRemoveSession={handleRemoveSessao}
      onLogout={handleLogout}
    />;
  }
  else if (screen === 'home') content = <HomeScreen registros={registrosH} setScreen={goScreen} density={tweaks.density} avisos={avisosH} cavalos={cavalosHaras} compras={compras} atividades={atividadesH} currentUser={currentUser} onSeed={handleSeed} removeAviso={removeAviso} removeAtividade={removeAtividade} insumos={insumos}
    // Mesmo cronograma da tela Veterinária → Cronograma (mesmos dados do haras)
    cronograma={<CronogramaVetScreen embutido
      cavalos={cavalosHaras} insumos={insumos} servicos={servicos} currentUser={currentUser}
      addRegistro={addRegistro} addAtividade={addAtividade} addProcedimento={addProcedimento}
      deleteRegistro={deleteRegistro} deleteProcedimento={deleteProcedimento}
      emergencias={emergenciasH} emergMedicacoes={emergMedicacoes} emergAgendas={emergAgendas} emergParametros={emergParametros}
      updateEmergMedicacao={updateEmergMedicacao} addEmergParametro={addEmergParametro}
      frascosAbertos={frascosAbertosH} addFrascoAberto={addFrascoAberto} updateFrascoAberto={updateFrascoAberto}
      protocolosVacinacao={protocolosVacinacao} vacinacoesAnimais={vacinacoesAnimaisH} upsertVacinacaoAnimal={upsertVacinacaoAnimal}
      protocolosVermifugacao={protocolosVermifugacao} vermifugacoesAnimais={vermifugacoesAnimaisH} addVermifugacaoAnimal={addVermifugacaoAnimal}
      progProgramas={progProgramasH} progAplicacoes={progAplicacoesH} updateProgesteronaAplicacao={updateProgesteronaAplicacao}
    />}
    reproducao={<KanbanReproEponaStud
      espelho={espelhoEponaStud} vetsExternos={vetsExternos} insumos={insumos}
      updateRegistroReproducao={updateRegistroReproducao} updateAgendamentoRepro={updateAgendamentoRepro}
      onAbrir={() => abrirEspelhoEponaStud('home')}
      onSelectEvento={(ev) => abrirEspelhoEponaStud('home', ev)}
    />}
  />;
  else if (screen === 'reproEpona') content = <ReproEspelhoEponaStud
    espelho={espelhoEponaStud} currentUser={currentUser} vetsExternos={vetsExternos} centraisRepro={centraisRepro}
    insumos={insumos} servicos={servicos}
    addRegistroReproducao={addRegistroReproducao} updateRegistroReproducao={updateRegistroReproducao} deleteRegistroReproducao={deleteRegistroReproducao}
    addAgendamentoRepro={addAgendamentoRepro} updateAgendamentoRepro={updateAgendamentoRepro} deleteAgendamentoRepro={deleteAgendamentoRepro}
    resolverAvisoRepro={resolverAvisoRepro}
    eventoInicial={espelhoAbrir?.evento || null}
    onConsumirEvento={() => setEspelhoAbrir(a => (a ? { ...a, evento: null } : a))}
    onBack={() => goScreen(espelhoAbrir?.voltar || 'home')}
  />;
  else if (screen === 'avisos') content = <AvisosScreen setScreen={goScreen} avisos={avisosH} addAviso={addAviso} removeAviso={removeAviso} resolverAviso={resolverAviso} addResposta={addResposta} currentUser={currentUser} />;
  else if (screen === 'insumosProprietario') content = <InsumosProprietarioScreen setScreen={goScreen} cavalos={cavalosHaras} proprietarios={proprietariosHaras} insumos={insumos} registros={registrosH} insumosProp={insumosProp} addInsumoProp={addInsumoProp} updateInsumoProp={updateInsumoProp} deleteInsumoProp={deleteInsumoProp} updateCavalo={updateCavalo} currentUser={currentUser} />;
  else if (screen === 'nutricional') content = <NutricionalScreen setScreen={goScreen} setSelected={setSelected} cavalos={cavalosHaras} insumos={insumos} currentUser={currentUser} updateCavalo={updateCavalo} addAviso={addAviso} removeAviso={removeAviso} nutricaoOrdem={nutricaoOrdem} updateNutricaoOrdem={updateNutricaoOrdem} />;
  else if (screen === 'compras') content = <ListaComprasScreen compras={compras} addCompra={addCompra} deleteCompra={deleteCompra} toggleCompra={toggleCompra} currentUser={currentUser} />;
  else if (screen === 'movimentacao') content = <MovimentacaoScreen setScreen={goScreen} addMovimentacao={addMovimentacao} addAviso={addAviso} addAtividade={addAtividade} cavalos={cavalosHaras} proprietarios={proprietariosHaras} novoCavaloPendente={novoCavaloPendente} setNovoCavaloPendente={setNovoCavaloPendente} setPendingEntradaCavalo={setPendingEntradaCavalo} servicos={servicos} addProcedimento={addProcedimento} updateCavalo={updateCavalo} insumos={insumos} addRegistro={addRegistro} currentUser={currentUser} />;
  else if (screen === 'cavalos') content = <CavalosScreen setScreen={goScreen} setSelected={setSelected} density={tweaks.density} cavalos={cavalosHaras} setCavalos={setCavalos} proprietarios={proprietariosHaras} />;
  else if (screen === 'addCavalo') content = <AddCavaloScreen setScreen={goScreen} addCavalo={addCavalo} cavalos={cavalosHaras} setNovoCavaloPendente={setNovoCavaloPendente} pendingEntradaCavalo={pendingEntradaCavalo} setPendingEntradaCavalo={setPendingEntradaCavalo} proprietarios={proprietariosHaras} addProprietario={addProprietario} insumos={insumos} />;
  else if (screen === 'cavaloDetalhe') content = <CavaloDetalheScreen id={selected} partos={partosH} setScreen={goScreen} registros={registrosH} procedimentos={procedimentosH} setSelected={setSelected} cavalos={cavalosHaras} servicos={servicos} updateCavalo={updateCavalo} deleteCavalo={deleteCavalo} proprietarios={proprietariosHaras} deleteRegistro={deleteRegistro} updateRegistro={updateRegistro} deleteProcedimento={deleteProcedimento} insumos={insumos} />;
  else if (screen === 'editarCavalo') content = <EditarCavaloScreen id={selected} setScreen={goScreen} cavalos={cavalosHaras} updateCavalo={updateCavalo} deleteCavalo={deleteCavalo} proprietarios={proprietariosHaras} addAviso={addAviso} addAtividade={addAtividade} currentUser={currentUser} insumos={insumos} />;
  else if (screen === 'proprietarioDetalhe') content = <ProprietarioScreen id={selected} setScreen={goScreen} proprietarios={proprietariosHaras} cavalos={cavalosHaras} updateProprietario={updateProprietario} refetchProprietario={refetchProprietario} />;
  else if (screen === 'cadastros') content = <CadastrosScreen setScreen={goScreen} currentUser={currentUser} cavalosCount={cavalos.length} proprietariosCount={proprietarios.length} insumosCount={insumos.length} servicosCount={servicos.length} insumosPropCount={insumosProp.filter(s => s.ativo !== false).length} />;
  else if (screen === 'cadProprietarios') content = <CadProprietariosScreen setScreen={goScreen} setSelected={setSelected} proprietarios={proprietariosHaras} cavalos={cavalosHaras} addProprietario={addProprietario} deleteProprietario={deleteProprietario} />;
  else if (screen === 'cadCavalos') content = <CadCavalosScreen setScreen={goScreen} setSelected={setSelected} cavalos={cavalosHaras} deleteCavalo={deleteCavalo} proprietarios={proprietariosHaras} />;
  else if (screen === 'cadInsumos') content = <CadInsumosScreen setScreen={goScreen} setSelected={setSelected} insumos={insumos} addInsumo={addInsumo} updateInsumo={updateInsumo} deleteInsumo={deleteInsumo} />;
  else if (screen === 'addInsumo') content = <AddInsumoScreen setScreen={goScreen} addInsumo={addInsumo} insumos={insumos} />;
  else if (screen === 'editarInsumo') content = <EditarInsumoScreen id={selected} setScreen={goScreen} insumos={insumos} updateInsumo={updateInsumo} deleteInsumo={deleteInsumo} />;
  else if (screen === 'cadServicos') content = <CadServicosScreen setScreen={goScreen} servicos={servicos} addServico={addServico} updateServico={updateServico} setSelected={setSelected} deleteServico={deleteServico} insumos={insumos} />;
  else if (screen === 'registrarProcedimento') content = <RegistrarProcedimentoScreen setScreen={goScreen} servicos={servicosHaras} cavalos={cavalosHaras} insumos={insumosHaras} addProcedimento={addProcedimento} addAtividade={addAtividade} mesDestino={mesRegistroDestino} />;
  else if (screen === 'cadMensalidades') content = <CadMensalidadesScreen setScreen={goScreen} cavalos={cavalosHaras} />;
  else if (screen === 'cadEmpresa') content = <CadEmpresaScreen setScreen={goScreen} empresaInfo={empresaInfo} onSave={updateEmpresaInfo} />;
  else if (screen === 'faturas') content = <FinanceiroScreen partos={partosH} setScreen={goScreen} setSelected={setSelected} registros={registrosH} insumos={insumos} proprietarios={proprietariosHaras} cavalos={cavalosHaras} movimentacoes={movimentacoesH} faturaRef={faturaRef} setFaturaRef={setFaturaRef} faturasFechadas={faturasFechadas} procedimentos={procedimentosH} servicos={servicos} lancamentos={lancamentos} addLancamento={addLancamento} updateLancamento={updateLancamento} deleteLancamento={deleteLancamento} recorrencias={recorrencias} addRecorrencia={addRecorrencia} deleteRecorrencia={deleteRecorrencia} updateRecorrencia={updateRecorrencia} estoqueCompras={estoqueCompras} addEstoqueCompra={addEstoqueCompra} deleteEstoqueCompra={deleteEstoqueCompra} currentUser={currentUser} custosFixos={custosFixos} custoOperacional={custoOperacionalFatura} avisoValorFixo={avisoValorFixo} onTentarValorFixo={recarregarValorFixo} updateCustoFixo={updateCustoFixo} deleteCustoFixo={deleteCustoFixo} proprietariosTodos={proprietarios} cavalosTodos={cavalos} empresaInfo={empresaInfo} updateEmpresaInfo={updateEmpresaInfo} />;
  else if (screen === 'pedidoRacao') content = <PedidoRacaoScreen setScreen={goScreen} cavalos={cavalosHaras} insumos={insumos} />;
  else if (screen === 'consumo') content = <ConsumoScreen setScreen={goScreen} cavalos={cavalosHaras} insumos={insumos} custosFixos={custosFixos} custoOperacional={custoOperacionalFatura} proprietarios={proprietariosHaras} />;
  else if (screen === 'custosFixos') content = <CustosFixosScreen custosFixos={custosFixos} funcionarios={funcionarios} cavalos={cavalosHaras} movimentacoes={movimentacoesH} totaisCopia={custoOperacional} detalheCO={detalheCO} aplicarValorFixo={currentUser?.role === 'admin' ? aplicarValorFixo : null} recarregarValorFixo={recarregarValorFixo} custoOperacionalErro={custoOperacionalErro} onBack={() => goScreen('faturas')} />;
  else if (screen === 'faturaDetalhe') content = <FaturaDetalheScreen key={`fd_${selected}_${faturaRef?.ano}_${faturaRef?.mes}`} id={selected} setScreen={goScreen} setSelected={setSelected} registros={registrosH} proprietarios={proprietariosHaras} cavalos={cavalosHaras} insumos={insumos} movimentacoes={movimentacoesH} faturaRef={faturaRef} faturasFechadas={faturasFechadas} addFaturaFechada={addFaturaFechada} removeFaturaFechada={removeFaturaFechada} currentUser={currentUser} empresaInfo={empresaInfo} procedimentos={procedimentosH} servicos={servicos} deleteRegistro={deleteRegistro} updateRegistro={updateRegistro} deleteProcedimento={deleteProcedimento} custosFixos={custosFixos} custoOperacional={custoOperacionalFatura} valorFixoIndisponivel={currentUser?.role !== 'admin' && custoOperacionalErro} onTentarValorFixo={recarregarValorFixo} setMesRegistroDestino={setMesRegistroDestino} />;
  else if (screen === 'planner') content = <PlannerScreen setScreen={goScreen} setSelected={setSelected} funcionarios={funcionarios} currentUser={currentUser} notas={notas} setNotas={setNotas} eventos={eventos} addEvento={addEvento} removeEvento={removeEvento} />;
  else if (screen === 'funcionarios') content = <FuncionariosScreen setScreen={goScreen} setSelected={setSelected} funcionarios={funcionarios} currentUser={currentUser} />;
  else if (screen === 'cadVetsExternos') content = <CadVetsExternosScreen setScreen={goScreen} vetsExternos={vetsExternos} addVetExterno={addVetExterno} updateVetExterno={updateVetExterno} deleteVetExterno={deleteVetExterno} refetchVetExterno={refetchVetExterno} />;
  else if (screen === 'funcionarioDetalhe') content = <FuncionarioDetalheScreen id={selected} setScreen={goScreen} backTo={tab === 'equipe' ? 'planner' : 'funcionarios'} funcionarios={funcionarios} addFuncionario={addFuncionario} updateFuncionario={updateFuncionario} deleteFuncionario={deleteFuncionario} />;
  else if (screen === 'minhaConta') content = <MinhaContaScreen currentUser={currentUser} funcionarios={funcionarios} onSave={updateMinhaConta} onLogout={handleLogout} setScreen={goScreen} sessions={sessions} activeKey={activeKey} onSwitchSession={handleSwitchSession} onAddAccount={handleAddAccount} onRemoveSession={handleRemoveSessao} />;
  else if (screen === 'cronogramaVet') content = <VeterinariaScreen initialSecao="cronograma" setScreen={goScreen} setSelected={setSelected} partos={partosH} cavalos={cavalosHaras} proprietarios={proprietariosHaras} movimentacoes={movimentacoesH} insumos={insumos} servicos={servicos} registros={registrosH} procedimentos={procedimentosH} empresaInfo={empresaInfo} currentUser={currentUser} addRegistro={addRegistro} addAtividade={addAtividade} addProcedimento={addProcedimento} addAviso={addAviso} deleteRegistro={deleteRegistro} deleteProcedimento={deleteProcedimento} protocolosVacinacao={protocolosVacinacao} vacinacoesAnimais={vacinacoesAnimaisH} addProtocoloVacinacao={addProtocoloVacinacao} updateProtocoloVacinacao={updateProtocoloVacinacao} deleteProtocoloVacinacao={deleteProtocoloVacinacao} upsertVacinacaoAnimal={upsertVacinacaoAnimal} protocolosVermifugacao={protocolosVermifugacao} vermifugacoesAnimais={vermifugacoesAnimaisH} opgs={opgsH} addProtocoloVermifugacao={addProtocoloVermifugacao} updateProtocoloVermifugacao={updateProtocoloVermifugacao} deleteProtocoloVermifugacao={deleteProtocoloVermifugacao} addVermifugacaoAnimal={addVermifugacaoAnimal} addOpg={addOpg} updateOpg={updateOpg} deleteOpg={deleteOpg} medicoes={medicoesH} addMedicao={addMedicao} updateMedicao={updateMedicao} deleteMedicao={deleteMedicao} anotacoesClinicas={anotacoesClinicasH} addAnotacaoClinica={addAnotacaoClinica} updateAnotacaoClinica={updateAnotacaoClinica} deleteAnotacaoClinica={deleteAnotacaoClinica} exames={examesH} uploadExame={uploadExame} deleteExame={deleteExame} registrosReproducao={registrosReproH} addRegistroReproducao={addRegistroReproducao} updateRegistroReproducao={updateRegistroReproducao} deleteRegistroReproducao={deleteRegistroReproducao} emergencias={emergenciasH} emergMedicacoes={emergMedicacoes} emergAgendas={emergAgendas} emergParametros={emergParametros} emergNotas={emergNotas} emergExames={emergExames} addEmergencia={addEmergencia} updateEmergencia={updateEmergencia} encerrarEmergencia={encerrarEmergencia} deleteEmergencia={deleteEmergencia} addEmergMedicacao={addEmergMedicacao} updateEmergMedicacao={updateEmergMedicacao} deleteEmergMedicacao={deleteEmergMedicacao} addEmergAgenda={addEmergAgenda} updateEmergAgenda={updateEmergAgenda} deleteEmergAgenda={deleteEmergAgenda} addEmergParametro={addEmergParametro} updateEmergParametro={updateEmergParametro} deleteEmergParametro={deleteEmergParametro} addEmergNota={addEmergNota} updateEmergNota={updateEmergNota} deleteEmergNota={deleteEmergNota} uploadEmergExame={uploadEmergExame} deleteEmergExame={deleteEmergExame} frascosAbertos={frascosAbertosH} addFrascoAberto={addFrascoAberto} updateFrascoAberto={updateFrascoAberto} progProgramas={progProgramasH} progAplicacoes={progAplicacoesH} addProgesteronaPrograma={addProgesteronaPrograma} encerrarProgesteronaPrograma={encerrarProgesteronaPrograma} deleteProgesteronaPrograma={deleteProgesteronaPrograma} updateProgesteronaAplicacao={updateProgesteronaAplicacao} updateCavalo={updateCavalo} deleteCavalo={deleteCavalo} updateParto={updateParto} deleteParto={deleteParto} />;
  else if (screen === 'partos') content = <VeterinariaScreen onOpenReproducao={() => abrirEspelhoEponaStud('partos')} setScreen={goScreen} setSelected={setSelected} partos={partosH} cavalos={cavalosHaras} proprietarios={proprietariosHaras} movimentacoes={movimentacoesH} insumos={insumos} servicos={servicos} registros={registrosH} procedimentos={procedimentosH} empresaInfo={empresaInfo} currentUser={currentUser} addRegistro={addRegistro} addAtividade={addAtividade} addProcedimento={addProcedimento} addAviso={addAviso} deleteRegistro={deleteRegistro} deleteProcedimento={deleteProcedimento} protocolosVacinacao={protocolosVacinacao} vacinacoesAnimais={vacinacoesAnimaisH} addProtocoloVacinacao={addProtocoloVacinacao} updateProtocoloVacinacao={updateProtocoloVacinacao} deleteProtocoloVacinacao={deleteProtocoloVacinacao} upsertVacinacaoAnimal={upsertVacinacaoAnimal} protocolosVermifugacao={protocolosVermifugacao} vermifugacoesAnimais={vermifugacoesAnimaisH} opgs={opgsH} addProtocoloVermifugacao={addProtocoloVermifugacao} updateProtocoloVermifugacao={updateProtocoloVermifugacao} deleteProtocoloVermifugacao={deleteProtocoloVermifugacao} addVermifugacaoAnimal={addVermifugacaoAnimal} addOpg={addOpg} updateOpg={updateOpg} deleteOpg={deleteOpg} medicoes={medicoesH} addMedicao={addMedicao} updateMedicao={updateMedicao} deleteMedicao={deleteMedicao} anotacoesClinicas={anotacoesClinicasH} addAnotacaoClinica={addAnotacaoClinica} updateAnotacaoClinica={updateAnotacaoClinica} deleteAnotacaoClinica={deleteAnotacaoClinica} exames={examesH} uploadExame={uploadExame} deleteExame={deleteExame} registrosReproducao={registrosReproH} addRegistroReproducao={addRegistroReproducao} updateRegistroReproducao={updateRegistroReproducao} deleteRegistroReproducao={deleteRegistroReproducao} emergencias={emergenciasH} emergMedicacoes={emergMedicacoes} emergAgendas={emergAgendas} emergParametros={emergParametros} emergNotas={emergNotas} emergExames={emergExames} addEmergencia={addEmergencia} updateEmergencia={updateEmergencia} encerrarEmergencia={encerrarEmergencia} deleteEmergencia={deleteEmergencia} addEmergMedicacao={addEmergMedicacao} updateEmergMedicacao={updateEmergMedicacao} deleteEmergMedicacao={deleteEmergMedicacao} addEmergAgenda={addEmergAgenda} updateEmergAgenda={updateEmergAgenda} deleteEmergAgenda={deleteEmergAgenda} addEmergParametro={addEmergParametro} updateEmergParametro={updateEmergParametro} deleteEmergParametro={deleteEmergParametro} addEmergNota={addEmergNota} updateEmergNota={updateEmergNota} deleteEmergNota={deleteEmergNota} uploadEmergExame={uploadEmergExame} deleteEmergExame={deleteEmergExame} frascosAbertos={frascosAbertosH} addFrascoAberto={addFrascoAberto} updateFrascoAberto={updateFrascoAberto} progProgramas={progProgramasH} progAplicacoes={progAplicacoesH} addProgesteronaPrograma={addProgesteronaPrograma} encerrarProgesteronaPrograma={encerrarProgesteronaPrograma} deleteProgesteronaPrograma={deleteProgesteronaPrograma} updateProgesteronaAplicacao={updateProgesteronaAplicacao} updateCavalo={updateCavalo} deleteCavalo={deleteCavalo} updateParto={updateParto} deleteParto={deleteParto} />;
  else if (screen === 'registrarParto') content = <RegistrarPartoScreen addProcedimento={addProcedimento} setScreen={goScreen} setSelected={setSelected} cavalos={cavalosHaras} proprietarios={proprietariosHaras} insumos={insumos} addCavalo={addCavalo} addParto={addParto} updateCavalo={updateCavalo} partos={partosH} addRegistro={addRegistro} />;
  else if (screen === 'partoDetalhe') content = <PartoDetalheScreen id={selected} deleteProcedimento={deleteProcedimento} setScreen={goScreen} partos={partosH} updateParto={updateParto} deleteParto={deleteParto} cavalos={cavalosHaras} updateCavalo={updateCavalo} deleteCavalo={deleteCavalo} proprietarios={proprietariosHaras} insumos={insumos} addProcedimento={addProcedimento} addRegistro={addRegistro} deleteRegistro={deleteRegistro} />;
  else if (screen === 'eguaGestanteDetalhe') content = <EguaGestanteDetalheScreen id={selected} permiteRegistrarSinistro setScreen={goScreen} setSelected={setSelected} cavalos={cavalosHaras} updateCavalo={updateCavalo} proprietarios={proprietariosHaras} insumos={insumos} addAviso={addAviso} addAtividade={addAtividade} currentUser={currentUser} partos={partosH} protocolosVacinacao={protocolosVacinacao} vacinacoesAnimais={vacinacoesAnimaisH} upsertVacinacaoAnimal={upsertVacinacaoAnimal} protocolosVermifugacao={protocolosVermifugacao} vermifugacoesAnimais={vermifugacoesAnimaisH} addVermifugacaoAnimal={addVermifugacaoAnimal} addRegistro={addRegistro} servicos={servicos} addProcedimento={addProcedimento} />;
  else if (screen === 'historico') content = <HistoricoScreen atividades={atividadesH} setScreen={goScreen} currentUser={currentUser} removeAtividade={removeAtividade} insumos={insumos} cavalos={cavalosHaras} />;
  else if (screen === 'registrar') {
    if (!fluxo) content = <RegistrarHub setScreen={goScreen} setFluxo={setFluxo} />;
    else if (fluxo === 'cavalo') content = <RegistrarPorCavalo setScreen={goScreen} addRegistro={addRegistro} addAtividade={addAtividade} insumos={insumosHaras} cavalos={cavalosHaras} currentUser={currentUser} mesDestino={mesRegistroDestino} />;
    else if (fluxo === 'insumo') content = <RegistrarPorInsumo setScreen={goScreen} addRegistro={addRegistro} addAtividade={addAtividade} insumos={insumosHaras} cavalos={cavalosHaras} currentUser={currentUser} mesDestino={mesRegistroDestino} />;
    else if (fluxo === 'setor') content = <RegistrarPorSetor setScreen={goScreen} addRegistro={addRegistro} addAtividade={addAtividade} insumos={insumosHaras} cavalos={cavalosHaras} currentUser={currentUser} mesDestino={mesRegistroDestino} />;
  }

  const isOperacional = currentUser?.role === 'operacional';
  const isProprietario = currentUser?.role === 'proprietario';
  const isRepro = currentUser?.role === 'repro';
  // Proprietário nunca vê a TabBar do admin — ele tem shell próprio
  // (ProprietarioApp) OU está num gate de onboarding (troca senha, cadastro,
  // contrato) que NÃO deve mostrar tab bar por cima do form.
  const showMainTabs = !loading && currentUser && !isOperacional && !isProprietario && !isRepro && ['home','cavalos','cavaloDetalhe','editarCavalo','addCavalo','cadastros','cadProprietarios','cadCavalos','cadInsumos','cadMensalidades','cadServicos','cadEmpresa','addInsumo','editarInsumo','proprietarioDetalhe','faturas','faturaDetalhe','nutricional','compras','planner','funcionarios','funcionarioDetalhe','cadVetsExternos','minhaConta','partos','registrarParto','partoDetalhe','eguaGestanteDetalhe','registrarProcedimento','historico','consumo','veterinaria','cronogramaVet','reproEpona'].includes(screen);
  const showOperacionalTabs = !loading && isOperacional && ['avisos','nutricional','compras','planner','funcionarioDetalhe','minhaConta','historico'].includes(screen);

  return (
    <>
      {loadError && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999, background: '#fee2e2', borderBottom: '1px solid #fecaca', color: '#991b1b', padding: '10px 16px', fontFamily: 'var(--sans)', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span>⚠️ Falha ao carregar dados: {loadError}</span>
          <button onClick={() => { setLoadError(null); loadAllData(); }} style={{ background: '#991b1b', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: 12, cursor: 'pointer' }}>Tentar novamente</button>
        </div>
      )}
      {dbErrorMsg && (
        <div style={{ position: 'fixed', bottom: 80, left: 16, right: 16, zIndex: 9999, background: '#fee2e2', border: '1px solid #fecaca', color: '#991b1b', padding: '10px 12px', borderRadius: 10, fontFamily: 'var(--sans)', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}>
          <span>⚠️ {dbErrorMsg}</span>
          <button onClick={() => setDbErrorMsg(null)} style={{ background: 'none', border: 'none', color: '#991b1b', fontSize: 18, cursor: 'pointer', padding: '0 4px' }}>×</button>
        </div>
      )}
      {!dbErrorMsg && dbSyncMsg && (
        <div style={{ position: 'fixed', bottom: 80, left: 16, right: 16, zIndex: 9999, background: dbSyncMsg.startsWith('✓') ? '#f0fdf4' : '#fffbeb', border: dbSyncMsg.startsWith('✓') ? '1px solid #bbf7d0' : '1px solid #fcd34d', color: dbSyncMsg.startsWith('✓') ? '#15803d' : '#92400e', padding: '10px 12px', borderRadius: 10, fontFamily: 'var(--sans)', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}>
          <span>{dbSyncMsg.startsWith('✓') ? '' : '📶 '}{dbSyncMsg}</span>
          <button onClick={() => setDbSyncMsg(null)} style={{ background: 'none', border: 'none', color: 'inherit', fontSize: 18, cursor: 'pointer', padding: '0 4px' }}>×</button>
        </div>
      )}
      <div style={{
        position: 'fixed', inset: 0,
        background: 'var(--bg)',
        fontFamily: 'var(--sans)',
        display: 'flex', flexDirection: 'column',
        maxWidth: 480, margin: '0 auto',
      }}>
          <DecoracaoHalloween />
          <DecoracaoNatal />
          {currentUser && !loading && !isProprietario && !isRepro && (
            <div style={{
              display: 'flex', justifyContent: 'flex-end', alignItems: 'center',
              padding: '4px 12px 4px',
              background: 'var(--bg)',
              borderBottom: '1px solid var(--line)',
              flexShrink: 0,
            }}>
              <button onClick={() => goScreen('minhaConta')} style={{
                background: 'var(--card)', borderRadius: 20,
                padding: '3px 10px 3px 5px',
                display: 'flex', alignItems: 'center', gap: 6,
                border: '1px solid var(--line)',
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                cursor: 'pointer',
              }}>
                <div style={{
                  width: 22, height: 22, borderRadius: 11,
                  background: ROLE_COLORS[currentUser.role], color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 9, fontWeight: 700, letterSpacing: '-0.02em',
                }}>
                  {currentUser.iniciais}
                </div>
                <span style={{ fontSize: 11, color: 'var(--ink)', fontWeight: 600 }}>
                  {currentUser.nome.split(' ')[0]}
                </span>
                <span style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1 }}>›</span>
              </button>
            </div>
          )}
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', position: 'relative', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}>
            {mesRegistroDestino && (screen === 'registrar' || screen === 'registrarProcedimento') && mesRegistroDestino !== new Date().toLocaleDateString('sv-SE').slice(0, 7) && (
              <div style={{ position: 'sticky', top: 0, zIndex: 50, background: '#fffbeb', borderBottom: '1px solid #fcd34d', color: '#92400e', padding: '8px 16px', fontSize: 12.5, fontWeight: 600, fontFamily: 'var(--sans)', textAlign: 'center' }}>
                📋 Corrigindo fatura de {new Date(parseInt(mesRegistroDestino.slice(0, 4)), parseInt(mesRegistroDestino.slice(5, 7)) - 1, 15).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })} — os itens serão lançados nesse mês.
              </div>
            )}
            {content}
          </div>
          {showMainTabs && <TabBar tab={tab} setTab={setTab} role={currentUser?.role} />}
          {showOperacionalTabs && <OperacionalTabBar tab={tab} setTab={setTab} />}
          {dbErrorMsg && (
            <div style={{
              position: 'absolute', bottom: 80, left: 12, right: 12, zIndex: 999,
              background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 12,
              padding: '12px 14px', fontSize: 13, color: '#991b1b',
              boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
            }}>
              ⚠️ {dbErrorMsg}
            </div>
          )}
      </div>

      <TweaksPanel title="Tweaks">
        <TweakSection title="Densidade da informação">
          <TweakRadio
            value={tweaks.density}
            onChange={(v) => setTweak('density', v)}
            options={[
              { value: 'compact', label: 'Compacta' },
              { value: 'comfortable', label: 'Confortável' },
            ]}
          />
        </TweakSection>
        <TweakSection title="Fluxo de registro padrão">
          <TweakSelect
            value={tweaks.defaultFlow}
            onChange={(v) => setTweak('defaultFlow', v)}
            options={[
              { value: 'cavalo', label: 'Por cavalo (1 cavalo → vários insumos)' },
              { value: 'insumo', label: 'Por insumo (1 insumo → vários cavalos)' },
              { value: 'setor', label: 'Por setor (lote rápido)' },
            ]}
          />
          <div style={{ fontSize: 11, color: '#888', marginTop: 6 }}>
            Determina qual fluxo abre quando o tratador toca em "Registrar insumo".
          </div>
        </TweakSection>
      </TweaksPanel>
    </>
  );
}

export default AppEpona;
