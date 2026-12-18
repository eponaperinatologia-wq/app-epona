// desfechoGestacao.js — sinistro da gestação (aborto ou natimorto):
// encerrar a gestação sem parto, completar o registro depois e desfazer um
// registro feito por engano. Módulo puro (sem React), testado isolado: ele
// reescreve categoria, gestação e histórico da égua.
//
// O registro vai para cavalo.historicoGestacional no mesmo formato que o
// parto usa (gestacaoCompleta guarda a gestação inteira, com o
// acompanhamento), mais o campo `desfecho` e os dados do sinistro. A égua
// deixa de ser gestante, ou seja, passa a constar como vazia.

export const DESFECHOS = {
  aborto: { label: 'Aborto', labelData: 'Data do aborto', cor: '#991b1b', fundo: '#fee2e2' },
  natimorto: { label: 'Natimorto', labelData: 'Data do natimorto', cor: '#374151', fundo: '#e5e7eb' },
};

export const hojeIso = () => new Date().toLocaleDateString('sv-SE');

const dataValida = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T12:00:00'));

export const diffDias = (a, b) => {
  if (!dataValida(a) || !dataValida(b)) return null;
  return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
};

// Mesma conta da previsão de parto da tela de gestação (cobrição + 330).
export const previsao330 = (dataCobricao) => {
  if (!dataValida(dataCobricao)) return null;
  const d = new Date(dataCobricao + 'T12:00:00');
  d.setDate(d.getDate() + 330);
  return d.toLocaleDateString('sv-SE');
};

const lista = (x) => (Array.isArray(x) ? x : []);
const mesmaLista = (a, b) => JSON.stringify(lista(a)) === JSON.stringify(lista(b));

// "Mais observações" feitas enquanto a gestação estava em andamento (égua
// fora do haras) vão junto quando ela é arquivada (parto ou sinistro).
export const anotacoesDaGestacao = (g) => (g?.anotacoes
  ? { anotacoes: g.anotacoes, anotacoesEm: g.anotacoesEm || null }
  : {});

// A lista de gestantes filtra pela categoria; o resto do app também olha a
// gestação em si. Qualquer um dos dois conta como gestação em andamento.
export const temGestacaoAtiva = (c) => !!c && (
  c.categoria === 'Gestante'
  || lista(c.categorias).includes('Gestante')
  || !!c.gestacao?.dataCobricao
);

// Categoria que a égua assume ao sair de Gestante. Tira "Gestante" de
// `categoria` e de `categorias` (senão ela continua na lista de gestantes)
// e mantém o papel dela no haras: receptora continua receptora. "Matriz"
// só quando não sobra outra. A categoria principal sempre entra também na
// lista — com a lista vazia, a tela de edição abria sem nenhuma categoria
// marcada e apagava a categoria ao salvar.
const PREFERENCIA = ['Matriz', 'Receptora', 'Doadora'];
function categoriasSemGestante(c) {
  const restantes = lista(c.categorias).filter(x => x !== 'Gestante');
  const categoria = (!c.categoria || c.categoria === 'Gestante')
    ? (PREFERENCIA.find(p => restantes.includes(p)) || restantes[0] || 'Matriz')
    : c.categoria;
  return { categoria, categorias: restantes.includes(categoria) ? restantes : [...restantes, categoria] };
}

const validarTipoEData = (tipo, data, dataCobricao, hoje) => {
  if (!DESFECHOS[tipo]) return 'Escolha aborto ou natimorto.';
  if (!data) return 'Informe a data.';
  if (!dataValida(data)) return 'Data inválida.';
  if (data > hoje) return 'A data não pode ser no futuro.';
  if (dataValida(dataCobricao) && data < dataCobricao) return 'A data não pode ser antes da cobrição.';
  return null;
};

export function validarDesfecho(c, form, hoje = hojeIso()) {
  if (!c) return 'Égua não encontrada.';
  return validarTipoEData(form?.tipo, form?.data, c.gestacao?.dataCobricao, hoje);
}

const textos = (form) => ({
  suspeita: String(form?.suspeita || '').trim(),
  diagnostico: String(form?.diagnostico || '').trim(),
  observacoes: String(form?.observacoes || '').trim(),
});

// Registra o sinistro. Devolve o patch para updateCavalo. Lança erro se o
// formulário for inválido.
export function encerrarGestacao(c, form, { hoje = hojeIso(), agora = new Date().toISOString() } = {}) {
  const erro = validarDesfecho(c, form, hoje);
  if (erro) throw new Error(erro);
  const g = c.gestacao || {};
  const depois = categoriasSemGestante(c);
  const entrada = {
    desfecho: form.tipo,
    dataDesfecho: form.data,
    diasGestacao: dataValida(g.dataCobricao) ? diffDias(g.dataCobricao, form.data) : null,
    ...textos(form),
    dataCobricao: g.dataCobricao || null,
    dataPrevisao: previsao330(g.dataCobricao),
    pai: g.pai || '',
    sexagem: g.sexagem || null,
    gestacaoCompleta: c.gestacao || {},
    // Para o desfazer: como as categorias estavam antes e como ficaram.
    categoriaAntes: c.categoria || null,
    categoriasAntes: Array.isArray(c.categorias) ? [...c.categorias] : null,
    categoriaDepois: depois.categoria,
    categoriasDepois: [...depois.categorias],
    registradoEm: agora,
    ...anotacoesDaGestacao(g),
  };
  return {
    gestacao: null,
    ...depois,
    historicoGestacional: [...(c.historicoGestacional || []), entrada],
  };
}

// Completa ou corrige um sinistro já registrado (o laudo de necropsia ou de
// exame costuma chegar dias depois). Vale para qualquer sinistro do
// histórico. Devolve { patch } ou { erro }.
export function editarSinistro(c, indice, form, { hoje = hojeIso(), agora = new Date().toISOString() } = {}) {
  const hist = c?.historicoGestacional || [];
  const e = hist[indice];
  if (!e || !DESFECHOS[e.desfecho]) return { erro: 'Registro não encontrado.' };
  const tipo = form?.tipo ?? e.desfecho;
  const data = form?.data ?? e.dataDesfecho;
  const erro = validarTipoEData(tipo, data, e.dataCobricao, hoje);
  if (erro) return { erro };
  const novo = {
    ...e,
    desfecho: tipo,
    dataDesfecho: data,
    diasGestacao: dataValida(e.dataCobricao) ? diffDias(e.dataCobricao, data) : null,
    ...textos({
      suspeita: form?.suspeita ?? e.suspeita,
      diagnostico: form?.diagnostico ?? e.diagnostico,
      observacoes: form?.observacoes ?? e.observacoes,
    }),
    atualizadoEm: agora,
  };
  return { patch: { historicoGestacional: hist.map((h, i) => (i === indice ? novo : h)) } };
}

// Só o ÚLTIMO item do histórico, e só se for sinistro, pode ser desfeito — e
// só se a égua não tiver outra gestação em andamento, senão a gestação
// restaurada sobrescreveria a atual.
export function podeDesfazer(c, indice) {
  const hist = c?.historicoGestacional || [];
  const e = hist[indice];
  return !!e && indice === hist.length - 1 && !!DESFECHOS[e.desfecho] && !temGestacaoAtiva(c);
}

// Desfaz um sinistro lançado por engano: devolve a gestação e tira o
// registro do histórico. Se as categorias não mudaram desde o registro,
// voltam exatamente como estavam; se alguém as editou depois, mantém as
// edições e só recoloca "Gestante" (mesma convenção do "Desfazer parto").
export function desfazerDesfecho(c, indice) {
  if (!podeDesfazer(c, indice)) return null;
  const hist = c.historicoGestacional;
  const e = hist[indice];
  const gc = e.gestacaoCompleta && Object.keys(e.gestacaoCompleta).length
    ? e.gestacaoCompleta
    : { dataCobricao: e.dataCobricao || '', pai: e.pai || '', sexagem: e.sexagem || null };
  const intocadas = e.categoriaDepois !== undefined
    && c.categoria === e.categoriaDepois && mesmaLista(c.categorias, e.categoriasDepois);
  let categoria;
  let categorias;
  if (intocadas) {
    categoria = e.categoriaAntes || 'Gestante';
    categorias = Array.isArray(e.categoriasAntes) ? [...e.categoriasAntes] : [...lista(c.categorias).filter(x => x !== 'Gestante'), 'Gestante'];
  } else {
    categoria = (!e.categoriaAntes || e.categoriaAntes === 'Gestante') ? 'Gestante' : (c.categoria || 'Gestante');
    categorias = [...lista(c.categorias).filter(x => x !== 'Gestante'), 'Gestante'];
  }
  return {
    gestacao: gc,
    categoria,
    categorias,
    historicoGestacional: hist.filter((_, i) => i !== indice),
  };
}
