// desfechoGestacao.js — encerrar uma gestação sem parto (aborto ou
// natimorto) e desfazer esse registro. Módulo puro (sem React), testado
// isolado: ele reescreve categoria, gestação e histórico da égua.
//
// O registro vai para cavalo.historicoGestacional no mesmo formato que o
// parto usa (gestacaoCompleta guarda a gestação inteira, com o
// acompanhamento), mais o campo `desfecho` e os dados do evento.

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
const previsao330 = (dataCobricao) => {
  if (!dataValida(dataCobricao)) return null;
  const d = new Date(dataCobricao + 'T12:00:00');
  d.setDate(d.getDate() + 330);
  return d.toLocaleDateString('sv-SE');
};

// A lista de gestantes filtra pela categoria; o resto do app também olha
// a gestação em si. Qualquer um dos dois conta como gestação em andamento.
export const temGestacaoAtiva = (c) => !!c && (
  c.categoria === 'Gestante'
  || (Array.isArray(c.categorias) && c.categorias.includes('Gestante'))
  || !!c.gestacao?.dataCobricao
);

// Categoria que a égua assume ao sair de Gestante. Tira "Gestante" de
// `categoria` e de `categorias` (senão ela continua na lista de gestantes)
// e mantém o papel dela no haras: receptora continua receptora. "Matriz"
// só quando não sobra outra categoria.
const PREFERENCIA = ['Matriz', 'Receptora', 'Doadora'];
function categoriasSemGestante(c) {
  const restantes = (Array.isArray(c.categorias) ? c.categorias : []).filter(x => x !== 'Gestante');
  const categoria = (!c.categoria || c.categoria === 'Gestante')
    ? (PREFERENCIA.find(p => restantes.includes(p)) || restantes[0] || 'Matriz')
    : c.categoria;
  return { categoria, categorias: restantes };
}

export function validarDesfecho(c, form, hoje = hojeIso()) {
  if (!c) return 'Égua não encontrada.';
  if (!DESFECHOS[form?.tipo]) return 'Escolha aborto ou natimorto.';
  if (!form.data) return 'Informe a data.';
  if (!dataValida(form.data)) return 'Data inválida.';
  if (form.data > hoje) return 'A data não pode ser no futuro.';
  const cob = c.gestacao?.dataCobricao;
  if (dataValida(cob) && form.data < cob) return 'A data não pode ser antes da cobrição.';
  return null;
}

// Devolve o patch para updateCavalo. Lança erro se o formulário for inválido.
export function encerrarGestacao(c, form, { hoje = hojeIso(), agora = new Date().toISOString() } = {}) {
  const erro = validarDesfecho(c, form, hoje);
  if (erro) throw new Error(erro);
  const g = c.gestacao || {};
  const entrada = {
    desfecho: form.tipo,
    dataDesfecho: form.data,
    diasGestacao: dataValida(g.dataCobricao) ? diffDias(g.dataCobricao, form.data) : null,
    suspeita: String(form.suspeita || '').trim(),
    diagnostico: String(form.diagnostico || '').trim(),
    observacoes: String(form.observacoes || '').trim(),
    dataCobricao: g.dataCobricao || null,
    dataPrevisao: previsao330(g.dataCobricao),
    pai: g.pai || '',
    sexagem: g.sexagem || null,
    gestacaoCompleta: c.gestacao || {},
    // Para desfazer exatamente como estava.
    categoriaAntes: c.categoria || null,
    categoriasAntes: Array.isArray(c.categorias) ? [...c.categorias] : null,
    registradoEm: agora,
  };
  return {
    gestacao: null,
    ...categoriasSemGestante(c),
    historicoGestacional: [...(c.historicoGestacional || []), entrada],
  };
}

// Só o ÚLTIMO item do histórico, e só se for aborto/natimorto, pode ser
// desfeito — e só se a égua não tiver outra gestação em andamento, senão
// a gestação restaurada sobrescreveria a atual.
export function podeDesfazer(c, indice) {
  const hist = c?.historicoGestacional || [];
  const e = hist[indice];
  return !!e && indice === hist.length - 1 && !!DESFECHOS[e.desfecho] && !temGestacaoAtiva(c);
}

export function desfazerDesfecho(c, indice) {
  if (!podeDesfazer(c, indice)) return null;
  const hist = c.historicoGestacional;
  const e = hist[indice];
  const gc = e.gestacaoCompleta && Object.keys(e.gestacaoCompleta).length
    ? e.gestacaoCompleta
    : { dataCobricao: e.dataCobricao || '', pai: e.pai || '', sexagem: e.sexagem || null };
  const categorias = Array.isArray(e.categoriasAntes)
    ? [...e.categoriasAntes]
    : [...(Array.isArray(c.categorias) ? c.categorias : []).filter(x => x !== 'Gestante'), 'Gestante'];
  return {
    gestacao: gc,
    categoria: e.categoriaAntes || 'Gestante',
    categorias,
    historicoGestacional: hist.filter((_, i) => i !== indice),
  };
}
