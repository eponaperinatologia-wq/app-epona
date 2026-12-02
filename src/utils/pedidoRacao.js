// pedidoRacao.js — cálculo do pedido de ração. Módulo puro (sem React),
// para poder ser testado isolado.
//
// A cadeia segue exatamente o raciocínio de quem faz o pedido:
//
//   estoque contado
//   − uso até o dia da entrega        (kg/dia × dias da contagem até a entrega)
//   = estoque no dia da entrega
//
//   uso do mês                        (kg/dia × 30)
//   − estoque no dia da entrega
//   = pedido
//
// "Mês" é base 30 dias, a mesma do período "Mês" da tela de Consumo, para
// que os números das duas telas batam.
//
// O estoque vale para o DIA EM QUE FOI CONTADO. Se foi informado num dia
// anterior, o consumo desde então também sai dele — senão um número antigo
// passaria por estoque de hoje e o pedido sairia menor a cada dia.
//
// Se o estoque acabar ANTES da entrega, o estoque no dia da entrega é zero
// (não existe estoque negativo) e a falta vira um alerta à parte: o
// carregamento chega depois, então não cobre esses dias. Somar a falta ao
// pedido seria pedir ração para dias que já terão passado.

export const DIAS_MES = 30;
export const KG_SACO = 30; // saco padrão, usado só na regra antiga por nome

// Regra antiga, anterior ao cadastro do peso do saco: Potros Prime e Pro
// Horse eram reconhecidos pelo nome como saco de 30 kg.
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function ehRacaoSaca30PorNome(nome) {
  const n = semAcento(nome);
  return n.includes('potros prime') || n.includes('prohorse') || n.includes('pro horse');
}

// Peso do saco da ração, em kg, ou null se ela não é tratada em sacos.
// Vale o cadastro (Insumos → Peso do saco, só para categoria ração). Sem
// cadastro, cai na regra antiga por nome, para nada mudar na tela antes de
// alguém preencher o campo.
export function kgPorSacoDe(ins) {
  if (!ins) return null;
  const kg = Number(ins.kgPorSaco);
  if (ins.categoria === 'racao' && kg > 0) return kg;
  return ehRacaoSaca30PorNome(ins.nome) ? KG_SACO : null;
}

export const hojeIso = () => new Date().toLocaleDateString('sv-SE');

export const somarDias = (iso, n) => {
  if (!iso) return null;
  const d = new Date(iso + 'T12:00:00');
  if (isNaN(d)) return null;
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('sv-SE');
};

export const diffDias = (a, b) => {
  if (!a || !b) return null;
  const da = new Date(a + 'T12:00:00');
  const db = new Date(b + 'T12:00:00');
  if (isNaN(da) || isNaN(db)) return null;
  return Math.round((db - da) / 86400000);
};

// Tira o ruído de ponto flutuante antes de comparar ou arredondar:
// 0,1 × 3 − 0,3 dá −0,00000000000000004, o que acusaria falta de ração, e
// um teto ingênuo de 9,000000000000002 pediria 1 kg (ou 1 saco) a mais.
const r6 = (x) => Math.round((Number(x) || 0) * 1e6) / 1e6;
export const tetoSeguro = (x) => Math.ceil(r6(x));

// Lê número digitado: "1.200" (milhar), "12,5" (decimal), "1.200,5",
// "1,200.5", "1200", "12.5". Com os dois separadores, o último é o decimal.
// Vazio ou inválido → null, para a tela distinguir "não informado" de zero.
export function parseNumeroBR(txt) {
  if (txt == null) return null;
  const s = String(txt).trim().replace(/\s/g, '');
  if (!s || !/^[\d.,]+$/.test(s)) return null;
  const ultVirg = s.lastIndexOf(',');
  const ultPonto = s.lastIndexOf('.');
  let norm;
  if (ultVirg >= 0 && ultPonto >= 0) {
    norm = ultVirg > ultPonto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (ultVirg >= 0) {
    norm = s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    norm = s.replace(/\./g, '');
  } else {
    norm = s;
  }
  const n = Number(norm);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// A ração da nutrição é sempre em kg (campos racaoKg*), seja qual for a
// unidade do cadastro do insumo. Itens periódicos vêm na unidade do insumo:
// converte o que dá para kg; o resto (saco, un...) não tem conversão segura.
export function paraKg(qtd, unidade) {
  const u = String(unidade || '').trim().toLowerCase();
  if (u === 'kg') return Number(qtd) || 0;
  if (u === 'g') return (Number(qtd) || 0) / 1000;
  return null;
}

// Uma ração. kgDia = consumo diário somado de todos os cavalos presentes
// que comem essa ração. estoqueHoje em kg, contado em dataEstoque.
export function calcPedidoRacao({ kgDia, estoqueHoje, dataEstoque, dataEntrega, hoje = hojeIso(), diasMes = DIAS_MES, kgSaco = KG_SACO }) {
  const consumo = Math.max(0, Number(kgDia) || 0);
  const estoque = Math.max(0, Number(estoqueHoje) || 0);
  const usoMes = r6(consumo * diasMes);

  const base = dataEstoque || hoje;
  const diasBrutos = diffDias(base, dataEntrega);
  const diasParaHoje = diffDias(hoje, dataEntrega);
  if (diasBrutos == null || diasParaHoje == null) {
    return { pendente: 'data', usoMes, consumo, estoque };
  }
  const entregaNoPassado = diasParaHoje < 0;
  const diasAteEntrega = Math.max(0, diasBrutos);
  const diasDesdeContagem = Math.max(0, diffDias(base, hoje) || 0);

  const usoAteEntrega = r6(consumo * diasAteEntrega);
  const saldo = r6(estoque - usoAteEntrega);
  const estoqueNaEntrega = Math.max(0, saldo);
  const faltaAteEntrega = Math.max(0, -saldo);
  // Primeiro dia em que a ração não chega para o dia inteiro.
  const dataAcaba = (saldo < 0 && consumo > 0) ? somarDias(base, Math.floor(r6(estoque / consumo))) : null;

  const pedidoKg = Math.max(0, r6(usoMes - estoqueNaEntrega));
  return {
    consumo, estoque, dataEstoque: base, diasDesdeContagem,
    diasAteEntrega, entregaNoPassado,
    usoAteEntrega, estoqueNaEntrega, faltaAteEntrega, dataAcaba,
    usoMes, pedidoKg,
    pedidoKgArred: tetoSeguro(pedidoKg),
    pedidoSacos: kgSaco > 0 ? tetoSeguro(pedidoKg / kgSaco) : null,
  };
}
