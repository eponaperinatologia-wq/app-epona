// gestacao.jsx — Gestação e Partos: gestantes, detalhe e acompanhamento mensal
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { norm, addDescartaveis } from './data';
import { TopBar } from './screens';
import { DESFECHOS, temGestacaoAtiva, validarDesfecho, encerrarGestacao, editarSinistro, podeDesfazer, desfazerDesfecho, diffDias, hojeIso } from './utils/desfechoGestacao';
import { listarHistoricoGestacoes, periodoGestacional, cruzamentoDoHistorico, partoDoHistorico, editarAnotacoesHistorico, avaliacaoNeonatal, corrigirGestacaoEncerrada, mesTemDados, mesesComDadosHistorico, mesesDoAcompanhamentoHistorico, editarAcompanhamentoHistorico, nomesProprietarios, ehGestante, foraDoHaras, gestantesNoHaras, entradaGestacaoFora, listarGestantesForaDoHaras, editarAcompanhamentoGestacao, editarCoberturaGestacao, editarAnotacoesGestacao } from './utils/historicoGestacao';
import { calcAgendaVac, calcAgendaVerm } from './veterinaria';
import { gerarPdfGestacaoDoElemento, nomePdfGestacao, nomePdfHistoricoGestacao } from './utils/pdfGestacao';

// ── Helpers ───────────────────────────────────────────────────
const pad2 = n => String(n).padStart(2, '0');
const toDateStr = d => `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
const fmtDate = ds => { if (!ds) return '—'; const [y,m,d] = ds.split('-'); return `${pad2(parseInt(d))}/${pad2(parseInt(m))}/${y}`; };
const NOMES_MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
// Data por extenso, usada na previsão de parto em destaque: "03 de Setembro de 2026"
const fmtDataExtenso = ds => { if (!ds) return '—'; const [y,m,d] = ds.split('-'); return `${pad2(parseInt(d))} de ${NOMES_MESES[parseInt(m) - 1]} de ${y}`; };
const fmtCurrency = v => `R$ ${Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export const previsaoParto = dataCobricao => {
  if (!dataCobricao) return null;
  const d = new Date(dataCobricao + 'T12:00:00');
  d.setDate(d.getDate() + 330);
  return toDateStr(d);
};

export const diasAteParto = dataCobricao => {
  const prev = previsaoParto(dataCobricao);
  if (!prev) return null;
  return Math.ceil((new Date(prev+'T12:00:00') - new Date()) / 86400000);
};

const mesDaGestacao = dataCobricao => {
  if (!dataCobricao) return 0;
  const diff = Math.floor((new Date() - new Date(dataCobricao+'T12:00:00')) / 86400000);
  return Math.min(Math.max(Math.floor(diff / 30), 0), 11);
};

// Campos ultra (do 3º mês em diante). JUP saiu — só entra a partir do 4º mês
// e como o usuário pediu, ficou removido dos meses iniciais. Mantido em 4-11.
const CAMPOS_ULTRA_BASE = [
  { key: 'liquidoAmniotico',    label: 'Aspecto líquido amniótico',   tipo: 'text' },
  { key: 'liquidoAlantoideano', label: 'Aspecto líquido alantoideano', tipo: 'text' },
  // Órbita ocular: 3 medidas em uma linha. orbitaLargura é o "âncora"
  // do grupo — os outros dois (altura, volume) são renderizados junto
  // sob esse item e ficam pulados na iteração.
  { key: 'orbitaLargura',       label: 'Órbita ocular',                tipo: 'group-orbita' },
  { key: 'orbitaAltura',        label: '',                             tipo: 'skip' },
  { key: 'orbitaVolume',        label: '',                             tipo: 'skip' },
  { key: 'aorta',               label: 'Artéria aorta (mm)',           tipo: 'number' },
  { key: 'freqCardiaca',        label: 'Frequência cardíaca (bpm)',    tipo: 'number' },
  { key: 'biparietal',          label: 'Espaço biparietal (mm)',       tipo: 'number' },
];
const CAMPO_JUP = { key: 'jup', label: 'JUP (mm)', tipo: 'number' };
const CAMPO_OBS = { key: 'obs', label: 'Observações', tipo: 'textarea' };

// Retorna os campos ultra pra um dado mês. JUP entra a partir do 3º mês.
function camposUltraDoMes(mes) {
  const inclui = [...CAMPOS_ULTRA_BASE];
  if (mes >= 3) inclui.push(CAMPO_JUP);
  inclui.push(CAMPO_OBS);
  return inclui;
}

// Meses 0, 1 e 2 têm palpações múltiplas com esses campos.
const CAMPOS_PALPACAO = [
  { key: 'tamanhoVesicula',    label: 'Tamanho da vesícula',       tipo: 'text' },
  { key: 'aspectoUterino',     label: 'Aspecto uterino',           tipo: 'text' },
  { key: 'presencaCL',         label: 'Presença de CL',            tipo: 'simnao' },
  { key: 'iniciarProgesterona',label: 'Iniciar Progesterona',      tipo: 'check' },
  { key: 'batimentoCardiaco',  label: 'Presença de Batimento Cardíaco', tipo: 'simnao' },
  { key: 'obs',                label: 'Observações',               tipo: 'textarea' },
];

const PALPACAO_VAZIA = { data: '', tamanhoVesicula: '', aspectoUterino: '', presencaCL: '', iniciarProgesterona: false, batimentoCardiaco: '', obs: '' };

const SEXAGEM_OPTIONS = [
  { value: 'macho',      label: '♂ Macho',     color: '#1e40af', bg: '#dbeafe' },
  { value: 'femea',      label: '♀ Fêmea',     color: '#9d174d', bg: '#fce7f3' },
  { value: 'indefinido', label: '? Indefinido', color: '#6b7280', bg: '#f3f4f6' },
];

const ACOMP_VAZIO = { liquidoAmniotico:'', liquidoAlantoideano:'', orbitaLargura:'', orbitaAltura:'', orbitaVolume:'', aorta:'', freqCardiaca:'', biparietal:'', jup:'', obs:'' };

// Meses com palpações múltiplas em vez do formulário único de ultrassom.
const MESES_PALPACAO = new Set([0, 1, 2]);
// Estática Fetal só aparece a partir do 8º mês.
const MES_ESTATICA_FETAL = 8;

// Detecta se a égua tem alguma palpação com estatica_fetal='posterior' num
// mês >=8. Serve tanto pra alerta na card quanto no header da tela.
export function temApresentacaoPosterior(cavalo) {
  const acomp = cavalo?.gestacao?.acompanhamento || {};
  for (let mes = MES_ESTATICA_FETAL; mes <= 11; mes++) {
    const dados = acomp[mes];
    if (dados && dados.estaticaFetal === 'posterior') return true;
  }
  return false;
}

// ── JUP: análise de placenta ────────────────────────────────
// Referência clínica por MÊS de gestação. Abaixo do min sugere
// Placenta Insuficiente, acima do max sugere Placentite.
const JUP_REFS_POR_MES = {
  3:  { min: 2.1, max: 4.4 },
  4:  { min: 2.3, max: 4.7 },
  5:  { min: 3.5, max: 5.4 },
  6:  { min: 4.0, max: 6.0 },
  7:  { min: 4.5, max: 7.4 },
  8:  { min: 5.0, max: 7.9 },
  9:  { min: 5.5, max: 8.0 },
  10: { min: 7.5, max: 10.0 },
  11: { min: 8.0, max: 12.6 },
};

function _refJupPorMes(mes) {
  return JUP_REFS_POR_MES[mes] || null;
}

function _classificarJup(mes, valorMm) {
  if (valorMm === '' || valorMm == null) return null;
  const v = parseFloat(valorMm);
  if (isNaN(v)) return null;
  const ref = _refJupPorMes(mes);
  if (!ref) return null;
  if (v < ref.min) return 'insuficiencia';
  if (v > ref.max) return 'placentite';
  return 'normal';
}

// Retorna { mes, valor, status } da MEDIÇÃO MAIS RECENTE de JUP, ou null
// se ainda não há medição. Se o último valor voltou à normalidade, o
// status é 'normal' — alerta somem sozinhos.
export function analisarJupCavalo(cavalo) {
  const acomp = cavalo?.gestacao?.acompanhamento || {};
  for (let mes = 11; mes >= 3; mes--) {
    const dados = acomp[mes];
    if (!dados) continue;
    if (dados.jup === '' || dados.jup == null) continue;
    const status = _classificarJup(mes, dados.jup);
    return { mes, valor: parseFloat(dados.jup), status };
  }
  return null;
}

// ── Frequência Cardíaca fetal ──────────────────────────────
// Faixa esperada por mês. Fora da faixa = alteração leve
// (destaca a caixa + texto sutil + chip no acordeão).
const FC_REFS_POR_MES = {
  3:  { min: 120, max: 145 },
  4:  { min: 120, max: 145 },
  5:  { min: 104, max: 122 },
  6:  { min: 100, max: 122 },
  7:  { min: 100, max: 112 },
  8:  { min: 85,  max: 98 },
  9:  { min: 79,  max: 94 },
  10: { min: 64,  max: 80 },
  11: { min: 60,  max: 72 },
};

function _refFcPorMes(mes) { return FC_REFS_POR_MES[mes] || null; }

function _classificarFc(mes, valorBpm) {
  if (valorBpm === '' || valorBpm == null) return null;
  const v = parseFloat(valorBpm);
  if (isNaN(v)) return null;
  const ref = _refFcPorMes(mes);
  if (!ref) return null;
  if (v < ref.min) return 'baixa';
  if (v > ref.max) return 'alta';
  return 'normal';
}

// Alerta crítico (banner grande, tipo placentite):
// - Meses 3-10: FC < 57 → Bradicardia muito acentuada
// - Mês 11: FC < 50 → Bradicardia muito acentuada
// - Mês 11: FC > 100 → Taquicardia muito acentuada
function _classificarFcCritico(mes, valorBpm) {
  const v = parseFloat(valorBpm);
  if (isNaN(v)) return null;
  if (mes === 11) {
    if (v < 50) return 'bradicardia';
    if (v > 100) return 'taquicardia';
    return null;
  }
  if (mes >= 3 && mes <= 10) {
    if (v < 57) return 'bradicardia';
  }
  return null;
}

// Retorna { mes, valor, critico } da medição mais recente com FC crítica,
// ou null. Segue a mesma lógica do JUP — só a última medição conta, se
// normalizou não alerta.
export function analisarFcCritico(cavalo) {
  const acomp = cavalo?.gestacao?.acompanhamento || {};
  for (let mes = 11; mes >= 3; mes--) {
    const dados = acomp[mes];
    if (!dados) continue;
    if (dados.freqCardiaca === '' || dados.freqCardiaca == null) continue;
    const crit = _classificarFcCritico(mes, dados.freqCardiaca);
    // Retorna sempre o último mês com FC preenchida (com ou sem crítico)
    // — se o último não é crítico, alerta some.
    return { mes, valor: parseFloat(dados.freqCardiaca), critico: crit };
  }
  return null;
}

// ── Órbita fetal ──────────────────────────────────────────
// Volume tem prioridade sobre largura. Regra:
// - fora de ±20% do esperado → alerta sutil (chip OF ↑/↓ + msg)
// - abaixo de 30% do esperado → alerta grande (Restrição Crescimento
//   Intrauterino)
// Faixas por mês. Quando o valor é único (não range), min=max.
const OF_LARGURA_REF_MM = {
  3:  { min: 11.0, max: 13.0 },
  4:  { min: 15.3, max: 15.3 },
  5:  { min: 19.1, max: 19.1 },
  6:  { min: 22.5, max: 22.5 },
  7:  { min: 25.3, max: 25.3 },
  8:  { min: 27.5, max: 27.5 },
  9:  { min: 29.2, max: 29.2 },
  10: { min: 30.4, max: 30.4 },
  11: { min: 31.0, max: 31.0 },
};
const OF_VOLUME_REF_CM3 = {
  3:  { min: 1.5,  max: 2.0 },
  4:  { min: 3.5,  max: 3.5 },
  5:  { min: 7.0,  max: 7.0 },
  6:  { min: 11.5, max: 11.5 },
  7:  { min: 16.5, max: 16.5 },
  8:  { min: 21.0, max: 21.0 },
  9:  { min: 25.5, max: 25.5 },
  10: { min: 29.5, max: 29.5 },
  11: { min: 32.0, max: 35.0 },
};

// Volume calculado a partir de altura e largura (mm): (l² × a) / 1000.
export function calcularVolumeOrbita(alturaMm, larguraMm) {
  const a = parseFloat(alturaMm);
  const l = parseFloat(larguraMm);
  if (isNaN(a) || isNaN(l) || a <= 0 || l <= 0) return null;
  return +(l * l * a / 1000).toFixed(2);
}

// Escolhe qual referência usar (volume tem prioridade). Retorna
// { valor, ref, tipo } ou null se não há medida.
function _medidaOfDe(dados, mes) {
  const vol = parseFloat(dados?.orbitaVolume);
  if (!isNaN(vol) && vol > 0) {
    const ref = OF_VOLUME_REF_CM3[mes];
    if (ref) return { valor: vol, ref, tipo: 'volume', unidade: 'cm³' };
  }
  const larg = parseFloat(dados?.orbitaLargura);
  if (!isNaN(larg) && larg > 0) {
    const ref = OF_LARGURA_REF_MM[mes];
    if (ref) return { valor: larg, ref, tipo: 'largura', unidade: 'mm' };
  }
  return null;
}

// Classifica em: 'critico' (< 70% do min), 'baixa' (< 80% do min),
// 'alta' (> 120% do max), 'normal'. null se não há medida ou ref.
function _classificarOf(mes, dados) {
  const med = _medidaOfDe(dados, mes);
  if (!med) return null;
  const { valor, ref } = med;
  if (valor < ref.min * 0.7) return { ...med, classe: 'critico' };
  if (valor > ref.max * 1.2) return { ...med, classe: 'alta' };
  if (valor < ref.min * 0.8) return { ...med, classe: 'baixa' };
  return { ...med, classe: 'normal' };
}

// Última medição da OF em que foi classificado como crítico ('critico').
// Se a última for normal/alta/baixa, retorna essa — assim o alerta grande
// some quando o próximo mês normaliza.
export function analisarOfCritico(cavalo) {
  const acomp = cavalo?.gestacao?.acompanhamento || {};
  for (let mes = 11; mes >= 3; mes--) {
    const dados = acomp[mes];
    if (!dados) continue;
    const res = _classificarOf(mes, dados);
    if (!res) continue;
    return { mes, ...res };
  }
  return null;
}

// ── Aorta fetal ──────────────────────────────────────────
// Referência (valor único por mês, mm). Faixas:
// - > +15% da referência → 'alta' (chip sutil)
// - até -15% da referência → 'baixa' (chip sutil)
// - -20% ou mais → 'critico' (banner grande 'Restrição de Crescimento
//   Intrauterino' — mesma msg que a OF crítica).
const AORTA_REF_POR_MES_MM = {
  3: 3.2, 4: 5.5, 5: 7.8, 6: 10.1, 7: 12.4,
  8: 14.7, 9: 17.1, 10: 19.4, 11: 21.7,
};

function _refAortaPorMes(mes) { return AORTA_REF_POR_MES_MM[mes] || null; }

function _classificarAorta(mes, valorMm) {
  if (valorMm === '' || valorMm == null) return null;
  const v = parseFloat(valorMm);
  if (isNaN(v)) return null;
  const ref = _refAortaPorMes(mes);
  if (!ref) return null;
  if (v <= ref * 0.80) return 'critico'; // ≥ 20% abaixo
  if (v <  ref * 0.85) return 'baixa';    // até 15% abaixo (aceita a faixa 15-20% como sutil)
  if (v >  ref * 1.15) return 'alta';     // > 15% acima
  return 'normal';
}

// Última medição de aorta. Retorna { mes, valor, status } ou null.
export function analisarAortaCritica(cavalo) {
  const acomp = cavalo?.gestacao?.acompanhamento || {};
  for (let mes = 11; mes >= 3; mes--) {
    const dados = acomp[mes];
    if (!dados) continue;
    if (dados.aorta === '' || dados.aorta == null) continue;
    const status = _classificarAorta(mes, dados.aorta);
    return { mes, valor: parseFloat(dados.aorta), status };
  }
  return null;
}

// ── Espaço biparietal ──────────────────────────────────
// Mesma mecânica de aorta: >15% acima ou abaixo = sutil; -20% = crítico.
const BIPARIETAL_REF_POR_MES_MM = {
  3: 20.6, 4: 33.5, 5: 45.0, 6: 54.9, 7: 63.4,
  8: 70.5, 9: 76.3, 10: 80.5, 11: 83.2,
};

function _refBiparietalPorMes(mes) { return BIPARIETAL_REF_POR_MES_MM[mes] || null; }

function _classificarBiparietal(mes, valorMm) {
  if (valorMm === '' || valorMm == null) return null;
  const v = parseFloat(valorMm);
  if (isNaN(v)) return null;
  const ref = _refBiparietalPorMes(mes);
  if (!ref) return null;
  if (v <= ref * 0.80) return 'critico';
  if (v <  ref * 0.85) return 'baixa';
  if (v >  ref * 1.15) return 'alta';
  return 'normal';
}

// Última medição de biparietal. Retorna { mes, valor, status } ou null.
export function analisarBiparietalCritico(cavalo) {
  const acomp = cavalo?.gestacao?.acompanhamento || {};
  for (let mes = 11; mes >= 3; mes--) {
    const dados = acomp[mes];
    if (!dados) continue;
    if (dados.biparietal === '' || dados.biparietal == null) continue;
    const status = _classificarBiparietal(mes, dados.biparietal);
    return { mes, valor: parseFloat(dados.biparietal), status };
  }
  return null;
}

// Fórmula: Y (kg) = -19,62 + 2,925 * X (mm da aorta fetal).
// Válido só a partir do 11º mês, quando o cálculo é aplicável.
export function pesoSugeridoNascimento(aortaMm) {
  const x = parseFloat(aortaMm);
  if (isNaN(x) || x <= 0) return null;
  const y = -19.62 + 2.925 * x;
  if (!isFinite(y) || y <= 0) return null;
  return +y.toFixed(2);
}

// Retorna o peso sugerido a partir do registro de aorta no 11º mês, ou
// null. Usado no box de Desenvolvimento fetal.
// (já estava exportado) usado no PDF de gestação também
export function pesoSugeridoDoCavalo(cavalo) {
  const aorta11 = cavalo?.gestacao?.acompanhamento?.[11]?.aorta;
  return pesoSugeridoNascimento(aorta11);
}

// ── Desenvolvimento fetal ──────────────────────────────────────
// Fases guiadas por dias desde a cobrição. Cada fase tem uma imagem
// realista (public/assets/feto/diaXXX.png) que troca automaticamente
// nas fronteiras definidas em minDia.
const ImgFase = ({ src, alt }) => (
  <img src={src} alt={alt} style={{ width:'100%', height:'100%', objectFit:'contain' }} />
);

// Definição das fases. Cada linha começa em minDia e vale até o minDia
// da linha seguinte (inclusive maxDia calculado). Imagem em
// public/assets/feto/diaXXX.png.
export const FASES_FETO = [
  { minDia: 12,  maxDia: 23,  img: '/assets/feto/dia012.png',
    frase: 'O embrião é uma pequena vesícula!',
    medidas: 'Poucos milímetros',
    descricao: 'Nesse estágio a gestação ainda é uma vesícula esférica preenchida por líquido. O embrião propriamente dito começa a se formar dentro dela.' },
  { minDia: 24,  maxDia: 39,  img: '/assets/feto/dia024.png',
    frase: 'O embrião começa a se enrolar!',
    medidas: 'Poucos milímetros',
    descricao: 'Início da formação do corpo. O embrião assume a forma curva característica e os primeiros esboços de órgãos começam a aparecer.' },
  { minDia: 40,  maxDia: 54,  img: '/assets/feto/dia040.png',
    frase: 'O feto está do tamanho de uma azeitona!',
    medidas: 'Cerca de 2 cm',
    descricao: 'A vesícula tem cerca de 6,3 cm de diâmetro. O embrião de 2 cm é reconhecível como uma criatura de quatro patas. Possui cabeça, pálpebras, orelhas rudimentares, cotovelos funcionais e articulações do joelho.' },
  { minDia: 55,  maxDia: 59,  img: '/assets/feto/dia055.png',
    frase: 'O feto está do tamanho de uma noz pecan!',
    medidas: 'Cerca de 2,5 cm',
    descricao: 'O embrião tem pouco mais de 2,5 cm. Pequenas costelas são visíveis sob a pele, a cabeça desenvolveu um crânio distinto. Pequenos triângulos representam as orelhas; articulações do jarrete e boleto se desenvolveram.' },
  { minDia: 60,  maxDia: 79,  img: '/assets/feto/dia060.png',
    frase: 'O feto está do tamanho de um hamster!',
    medidas: 'Cerca de 6 cm e 20 g',
    descricao: 'O feto tem cerca de 6,3 cm. Assemelha-se claramente a um cavalo, com cascos minúsculos, solas e ranilhas. Não tem pelos.' },
  { minDia: 80,  maxDia: 99,  img: '/assets/feto/dia080.png',
    frase: 'O feto está do tamanho de um esquilo!',
    medidas: 'Cerca de 10 cm e 50 g',
    descricao: 'A cabeça e o pescoço se separam e estão nivelados com a coluna. O sexo está definido (pequenos caroços para escroto ou úbere).' },
  { minDia: 100, maxDia: 149, img: '/assets/feto/dia100.png',
    frase: 'O feto está do tamanho de um gatinho!',
    medidas: 'Quase 18 cm e 0,5 kg',
    descricao: 'O feto tem cerca de 18 cm. Um pouco de pelo surge nos lábios, as orelhas estão desamassando da cabeça, com quase 1,5 cm de comprimento e enroladas para a frente.' },
  { minDia: 150, maxDia: 199, img: '/assets/feto/dia150.png',
    frase: 'O feto está do tamanho de um coelho!',
    medidas: 'Cerca de 30 cm e 2,7 kg',
    descricao: 'Ganhando mais de meio quilo a cada 10 dias. Pelos enfeitam o queixo, focinho e pálpebras. Cílios já surgiram.' },
  { minDia: 200, maxDia: 249, img: '/assets/feto/dia200.png',
    frase: 'O feto está do tamanho de um beagle!',
    medidas: 'Quase 50 cm e mais de 11 kg',
    descricao: 'O feto quadruplicou seu peso em apenas 30 dias. Os pelos da crina e da cauda apareceram.' },
  { minDia: 250, maxDia: 299, img: '/assets/feto/dia250.png',
    frase: 'O feto está do tamanho de um cordeirinho!',
    medidas: 'Cerca de 60 cm e 20 kg',
    descricao: 'Já parece um potro completo. Continua ganhando peso e amadurecendo pra vida fora do útero.' },
  { minDia: 300, maxDia: 329, img: '/assets/feto/dia300.png',
    frase: 'O potro está quase pronto!',
    medidas: 'Cerca de 70 cm e 30 kg',
    descricao: 'Os últimos sistemas amadurecem — em especial o respiratório e o imunológico. O potro se prepara pra chegar ao mundo.' },
  { minDia: 330, maxDia: 400, img: '/assets/feto/dia330.png',
    frase: 'O potro está pronto pra nascer!',
    medidas: 'Cerca de 80 cm e 40–50 kg',
    descricao: 'Todos os sistemas amadureceram. O parto pode acontecer a qualquer momento a partir daqui — fique atenta aos sinais.' },
];

// Retorna a fase atual dado a data de cobrição. Antes do minDia da 1ª
// fase (dia 12), mostra placeholder de contagem.
export function faseDoFeto(dataCobricao) {
  if (!dataCobricao) return null;
  const inicio = new Date(dataCobricao + 'T12:00:00');
  const dias = Math.floor((new Date() - inicio) / 86400000);
  if (dias < FASES_FETO[0].minDia) return { antesInicio: true, dias };
  const fase = FASES_FETO.find(f => dias >= f.minDia && dias <= f.maxDia);
  if (!fase) return { fase: FASES_FETO[FASES_FETO.length - 1], dias, fim: true };
  return { fase, dias };
}

function BoxDesenvolvimentoFetal({ dataCobricao, cavalo }) {
  const info = faseDoFeto(dataCobricao);
  if (!info) return null;
  const { fase, dias, antesInicio } = info;
  const peso = pesoSugeridoDoCavalo(cavalo);

  return (
    <div style={{
      background:'var(--card)', border:'1px solid var(--line)', borderRadius:14,
      padding:'14px', marginBottom:14,
    }}>
      <div style={{
        fontSize:12, fontWeight:700, color:'var(--ink-3)',
        textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:10,
      }}>Desenvolvimento fetal</div>

      {antesInicio ? (
        <div style={{ padding:'20px 8px', textAlign:'center' }}>
          <div style={{ fontSize:26, marginBottom:4 }}>🌱</div>
          <div style={{ fontSize:13, color:'var(--ink-2)', marginBottom:2 }}>
            {dias >= 0 ? `${dias} dia${dias!==1?'s':''}` : `${Math.abs(dias)} dia${Math.abs(dias)!==1?'s':''} até a cobrição`}
          </div>
          <div style={{ fontSize:12, color:'var(--ink-3)', lineHeight:1.5 }}>
            Ilustrações começam a partir do 12º dia de gestação.
          </div>
        </div>
      ) : (
        <div style={{ display:'flex', gap:14, alignItems:'flex-start' }}>
          <div style={{
            width:130, height:130, flexShrink:0, borderRadius:14,
            background:'#0b0b0f', border:'1px solid #e7e5e4',
            display:'grid', placeItems:'center', overflow:'hidden',
          }}>
            <ImgFase src={fase.img} alt={fase.frase} />
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:11, fontWeight:700, color:'var(--accent)',
              textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:3 }}>
              {fase.minDia}–{fase.maxDia} dias · dia {dias}
            </div>
            <div style={{ fontSize:16, fontWeight:700, color:'var(--ink)', fontFamily:'var(--serif)', marginBottom:2, lineHeight:1.25 }}>
              {fase.frase}
            </div>
            <div style={{ fontSize:12, color:'var(--ink-2)', marginBottom:8 }}>
              {fase.medidas}
            </div>
            <div style={{ fontSize:12, color:'var(--ink-2)', lineHeight:1.5 }}>
              {fase.descricao}
            </div>
            {peso != null && (
              <div style={{ marginTop:10, padding:'8px 10px', background:'#eff6ff', border:'1px solid #bfdbfe', borderRadius:9, display:'flex', alignItems:'center', gap:8 }}>
                <span style={{ fontSize:16 }}>⚖️</span>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:9, fontWeight:700, color:'#1d4ed8', textTransform:'uppercase', letterSpacing:'0.06em' }}>Peso sugerido de nascimento</div>
                  <div style={{ fontSize:14, fontWeight:700, color:'#1e3a8a', fontFamily:'var(--serif)' }}>{peso.toFixed(2).replace('.', ',')} kg</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Shared UI ─────────────────────────────────────────────────
// `contagem` (opcional) vai numa segunda linha: com quatro abas, rótulo e
// número na mesma linha quebravam de jeitos diferentes em cada aba.
const SubTabBar = ({ tabs, active, onChange }) => (
  <div style={{ display:'flex', borderBottom:'1px solid var(--line)', background:'var(--bg)', flexShrink:0 }}>
    {tabs.map(t => (
      <button key={t.id} onClick={() => onChange(t.id)} aria-pressed={active===t.id} style={{
        flex:1, minWidth:0, padding: t.contagem != null ? '8px 2px 7px' : '11px 4px', border:'none', background:'none',
        borderBottom:`2px solid ${active===t.id ? 'var(--accent)' : 'transparent'}`,
        color: active===t.id ? 'var(--accent)' : 'var(--ink-3)',
        fontSize: t.contagem != null ? 11.5 : 12, fontWeight:600, cursor:'pointer', fontFamily:'var(--sans)',
        lineHeight:1.25,
      }}>
        {t.label}
        {t.contagem != null && <span style={{ display:'block', fontSize:11, fontWeight:700 }}>{t.contagem}</span>}
      </button>
    ))}
  </div>
);

const SexagemBadge = ({ sexagem }) => {
  const opt = SEXAGEM_OPTIONS.find(o => o.value === sexagem);
  if (!opt) return null;
  return (
    <span style={{ fontSize:11, fontWeight:700, padding:'3px 10px', borderRadius:8,
      background:opt.bg, color:opt.color, border:`1px solid ${opt.color}40` }}>
      {opt.label}
    </span>
  );
};

// ─────────────────────────────────────────────────────────────
// TELA PRINCIPAL — Gestação e Partos (2 sub-tabs)
// ─────────────────────────────────────────────────────────────
export function GestacaoPartosScreen({
  setScreen, setSelected, partos, cavalos, proprietarios, movimentacoes, onBack,
  insumos = [], currentUser,
  progProgramas = [], progAplicacoes = [],
  addProgesteronaPrograma, encerrarProgesteronaPrograma, deleteProgesteronaPrograma,
  updateProgesteronaAplicacao,
  addRegistro, deleteRegistro, addAtividade,
  // Sem updateCavalo (proprietário) o histórico é só leitura.
  updateCavalo = null,
  // Callback opcional: se fornecido, mostra botão "+" que cadastra
  // uma égua gestante direto dessa tela (usado no Repro Team).
  onCadastrarGestante = null,
}) {
  const [subTab, setSubTab] = useState('gestacoes');
  const [busca, setBusca] = useState('');
  // Item do histórico aberto: "cavaloId:indice".
  const [histSel, setHistSel] = useState(null);
  // Égua fora do haras aberta (id) e o acordeão "Éguas fora do haras" do
  // Histórico. O acordeão fica aqui para continuar aberto na volta da página
  // de uma égua. Na busca ele abre sozinho; `foraFechadoNaBusca` guarda se a
  // pessoa o fechou nessa busca.
  const [foraSel, setForaSel] = useState(null);
  const [foraAberto, setForaAberto] = useState(false);
  const [foraFechadoNaBusca, setForaFechadoNaBusca] = useState(false);
  // PDF da gestação aberta. Os elementos dele ficam na mesma posição nas
  // duas telas (página e lista): voltar enquanto o PDF é gerado não
  // interrompe a geração.
  const pdfHist = usePdfHistorico();
  // Alertas do acompanhamento (placentite, FC, RCIU, migrar p/ maternidade…)
  // são controle veterinário: o proprietário não vê, para não criar alarde.
  const verAlertas = currentUser?.role !== 'proprietario';

  const q = busca.trim().toLowerCase();

  // Égua que continua marcada como gestante depois de um parto registrado
  // antes da correção do registro de parto: o cadastro fica como o registro
  // de hoje deixaria (a gestação vai para o histórico e "Gestante" sai), uma
  // vez (depois disso ela não casa mais com a regra).
  const corrigidasRef = useRef(new Set());
  useEffect(() => {
    if (!updateCavalo) return;
    (cavalos || []).forEach(c => {
      if (corrigidasRef.current.has(c.id)) return;
      const patch = corrigirGestacaoEncerrada(c, partos);
      if (!patch) return;
      corrigidasRef.current.add(c.id);
      updateCavalo(c.id, patch);
    });
  }, [cavalos, partos, updateCavalo]);

  // Aba Gestações: só as gestantes que estão no haras (a mesma regra conta o
  // card do hub). Quem pariu vai para o Histórico (o parto registrado tira a
  // égua daqui, mesmo que ela tenha ficado marcada como gestante); quem saiu
  // do haras ainda gestante também, no acordeão "Éguas fora do haras".
  const gestantes = useMemo(() => gestantesNoHaras(cavalos, { partos })
    .map(c => ({ ...c, _dias: diasAteParto(c.gestacao?.dataCobricao) }))
    .sort((a, b) => (a._dias ?? 9999) - (b._dias ?? 9999))
  , [cavalos, partos]);

  const gestantesFiltradas = q
    ? gestantes.filter(c => norm(c.nome).includes(norm(q)) || proprietarios.find(p => p.id === c.proprietarioId)?.nome && norm(proprietarios.find(p => p.id === c.proprietarioId).nome).includes(norm(q)))
    : gestantes;

  const historico = useMemo(
    () => listarHistoricoGestacoes(cavalos, { proprietarios, busca: q }),
    [cavalos, proprietarios, q]
  );
  const foraDoHarasItens = useMemo(
    () => listarGestantesForaDoHaras(cavalos, { proprietarios, busca: q, partos }),
    [cavalos, proprietarios, q, partos]
  );
  const foraExpandido = q ? !foraFechadoNaBusca : foraAberto;
  const alternarFora = () => (q ? setForaFechadoNaBusca(v => !v) : setForaAberto(v => !v));
  const mudarBusca = (texto) => { setBusca(texto); setForaFechadoNaBusca(false); };
  // Atalho da aba Gestações: abre o Histórico já no acordeão.
  const verForaDoHaras = () => { setSubTab('historico'); setForaAberto(true); setForaFechadoNaBusca(false); };

  const sortedPartos = useMemo(() => [...partos].sort((a,b) => (b.data+b.hora).localeCompare(a.data+a.hora)), [partos]);

  const partosFiltrados = q
    ? sortedPartos.filter(pt => {
        const egua = cavalos.find(c => c.id === pt.eguaId);
        const potro = cavalos.find(c => c.id === pt.potroId);
        return norm(egua?.nome).includes(norm(q)) || norm(potro?.nome).includes(norm(q));
      })
    : sortedPartos;

  // Página de uma gestação concluída (aba Histórico). Some sozinha se o
  // item deixar de existir (ex.: sinistro desfeito).
  const histAberto = (() => {
    if (!histSel) return null;
    const sep = histSel.lastIndexOf(':');
    const c = cavalos.find(x => x.id === histSel.slice(0, sep));
    const indice = parseInt(histSel.slice(sep + 1), 10);
    const h = c?.historicoGestacional?.[indice];
    return h ? { c, h, indice } : null;
  })();

  // Página de uma égua que saiu do haras ainda gestante (acordeão do
  // Histórico). Some sozinha se ela voltar ao haras ou a gestação terminar.
  const foraAberta = foraSel
    ? cavalos.find(x => x.id === foraSel && ehGestante(x, { partos }) && foraDoHaras(x)) || null
    : null;

  // Seleção que deixou de existir é esquecida: não reaparece sozinha depois.
  const temHistAberto = !!histAberto;
  const temForaAberta = !!foraAberta;
  useEffect(() => {
    if (histSel && !temHistAberto) setHistSel(null);
    if (foraSel && !temForaAberta) setForaSel(null);
  }, [histSel, temHistAberto, foraSel, temForaAberta]);

  if (!histAberto && foraAberta) {
    const c = foraAberta;
    const entrada = entradaGestacaoFora(c);
    const acoes = acoesDaGestacaoFora(c, updateCavalo);
    const gerarPdf = () => pdfHist.gerar(pedidoPdfHistorico({
      c, h: entrada, insumos,
      proprietarioNome: nomesProprietarios(c, proprietarios),
    }));
    return (
      <>
        {pdfHist.elementos}
        <div>
          <div style={{ position:'sticky', top:0, zIndex:10, background:'var(--bg)' }}>
            <TopBar
              title={c.nome}
              subtitle={subtituloDoHistorico(entrada)}
              onBack={() => setForaSel(null)}
              action={<BotaoPdfTopo gerando={pdfHist.gerando} onClick={gerarPdf} />}
            />
          </div>
          <div style={{ padding:'14px 16px 90px' }}>
            <div style={{ background:'var(--card)', border:'1px solid var(--line)', borderRadius:14, overflow:'hidden' }}>
              <HistoricoGestacaoDetalhe
                key={c.id}
                naPagina
                entry={entrada}
                egua={c}
                insumos={insumos}
                setScreen={setScreen}
                setSelected={setSelected}
                onSalvarMes={updateCavalo ? acoes.salvarMes : null}
                onSalvarAnotacoes={updateCavalo ? acoes.salvarAnotacoes : null}
                onEditarCobertura={updateCavalo ? acoes.editarCobertura : null}
                ocultarAlertas={!verAlertas}
              />
            </div>
            {/* Aborto ou natimorto informado depois da saída: a gestação vai
                para o histórico, como na tela da gestante. */}
            {updateCavalo && (
              <RegistrarSinistro c={c} updateCavalo={updateCavalo} aoRegistrar={() => setForaSel(null)} />
            )}
          </div>
        </div>
      </>
    );
  }

  if (histAberto) {
    const { c, h, indice } = histAberto;
    const desf = DESFECHOS[h.desfecho];
    const acoes = acoesDoHistorico(c, updateCavalo);
    const potro = h.potroId ? cavalos.find(cv => cv.id === h.potroId) : null;
    const partoRel = partoDoHistorico(h, c, partos);
    const gerarPdf = () => pdfHist.gerar(pedidoPdfHistorico({
      c, h, potro, partoRel, insumos,
      proprietarioNome: nomesProprietarios(c, proprietarios),
    }));
    return (
      <>
        {pdfHist.elementos}
        <div>
          <div style={{ position:'sticky', top:0, zIndex:10, background:'var(--bg)' }}>
            <TopBar
              title={c.nome}
              subtitle={subtituloDoHistorico(h)}
              onBack={() => setHistSel(null)}
              action={<BotaoPdfTopo gerando={pdfHist.gerando} onClick={gerarPdf} />}
            />
          </div>
          <div style={{ padding:'14px 16px 90px' }}>
            <div style={{ background:'var(--card)', border:'1px solid var(--line)', borderRadius:14, overflow:'hidden' }}>
              <HistoricoGestacaoDetalhe
                key={histSel}
                naPagina
                entry={h}
                egua={c}
                potroExistente={potro}
                partoRel={partoRel}
                insumos={insumos}
                setScreen={setScreen}
                setSelected={setSelected}
                podeDesfazer={!!updateCavalo && podeDesfazer(c, indice)}
                motivoSemDesfazer={acoes.motivoSemDesfazer(indice)}
                onDesfazer={() => acoes.desfazer(indice, () => setHistSel(null))}
                podeEditar={!!updateCavalo && !!desf}
                onEditar={(form) => acoes.editar(indice, form)}
                onSalvarAnotacoes={updateCavalo ? (texto) => acoes.salvarAnotacoes(indice, texto) : null}
                onSalvarMes={updateCavalo ? (mes, dados, sexagem) => acoes.salvarMes(indice, mes, dados, sexagem) : null}
                ocultarAlertas={!verAlertas}
              />
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
    {pdfHist.elementos}
    <div>
      <div style={{ position:'sticky', top:0, zIndex:10, background:'var(--bg)' }}>
        <TopBar title="Gestação e Partos" onBack={onBack || (() => setScreen('home'))} action={
          onCadastrarGestante ? (
            <button onClick={onCadastrarGestante} title="Cadastrar égua gestante" style={{
              width: 36, height: 36, borderRadius: 12, background: 'var(--accent)', color: '#fff',
              display: 'grid', placeItems: 'center', border: 'none', cursor: 'pointer',
            }}>
              <Icon name="plus" size={18} color="#fff" />
            </button>
          ) : undefined
        } />
        <SubTabBar
          tabs={[
            { id:'gestacoes', label:'Gestações', contagem: gestantesFiltradas.length },
            { id:'historico', label:'Histórico', contagem: historico.length + foraDoHarasItens.length },
            { id:'partos', label:'Partos', contagem: partosFiltrados.length },
            { id:'progesterona', label:'Progesterona', contagem: (progProgramas||[]).filter(p => p.status === 'ativo').length },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
        <div style={{ padding:'8px 16px', borderBottom:'1px solid var(--line)' }}>
          <div style={{
            display:'flex', alignItems:'center', gap:10,
            background:'var(--card)', border:'1px solid var(--line)',
            borderRadius:12, padding:'9px 14px',
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
            </svg>
            <input
              value={busca}
              onChange={e => mudarBusca(e.target.value)}
              placeholder={subTab === 'historico' ? 'Buscar égua, garanhão, potro ou proprietário…' : 'Buscar égua, potro ou proprietário…'}
              style={{
                flex:1, minWidth:0, border:'none', outline:'none', background:'transparent',
                fontSize:14, color:'var(--ink)', fontFamily:'var(--sans)',
              }}
            />
            {busca && (
              <button onClick={() => mudarBusca('')} style={{
                background:'none', border:'none', padding:0, cursor:'pointer',
                color:'var(--ink-3)', fontSize:16, lineHeight:1,
              }}>×</button>
            )}
          </div>
        </div>
      </div>
      <div style={{ paddingBottom:90 }}>
        {subTab === 'gestacoes' && (
          <GestaoesTab
            gestantes={gestantesFiltradas} proprietarios={proprietarios}
            setScreen={setScreen} setSelected={setSelected} verAlertas={verAlertas}
            buscando={!!q} qtdForaDoHaras={foraDoHarasItens.length} onVerForaDoHaras={verForaDoHaras}
          />
        )}
        {subTab === 'historico' && (
          <HistoricoTab
            itens={historico} buscando={!!q} onAbrir={setHistSel}
            fora={foraDoHarasItens} foraExpandido={foraExpandido}
            onAlternarFora={alternarFora} onAbrirFora={setForaSel}
          />
        )}
        {subTab === 'partos' && (
          <PartosTab partos={partosFiltrados} cavalos={cavalos} proprietarios={proprietarios} setScreen={setScreen} setSelected={setSelected} />
        )}
        {subTab === 'progesterona' && (
          <ProgesteronaTab
            cavalos={cavalos} proprietarios={proprietarios} insumos={insumos}
            currentUser={currentUser}
            programas={progProgramas} aplicacoes={progAplicacoes}
            addPrograma={addProgesteronaPrograma}
            encerrarPrograma={encerrarProgesteronaPrograma}
            deletePrograma={deleteProgesteronaPrograma}
            updateAplicacao={updateProgesteronaAplicacao}
            addRegistro={addRegistro} deleteRegistro={deleteRegistro} addAtividade={addAtividade}
            busca={busca}
          />
        )}
      </div>
    </div>
    </>
  );
}

// ── Histórico: gestações concluídas de todas as éguas ─────────────
// A égua sai da lista de gestantes quando a gestação termina (parto,
// aborto ou natimorto) e a gestação aparece aqui, a mais recente primeiro,
// separada por ano. Tocar abre a página com todos os dados. Abaixo, num
// acordeão à parte, as éguas que saíram do haras ainda gestantes, com os
// dados coletados até a saída.
const ROTULO_TIPO_HIST = {
  parto: { label: 'Parto', cor: '#15803d', fundo: '#dcfce7' },
  concluida: { label: 'Concluída', cor: '#4b5563', fundo: '#f3f4f6' },
};
const rotuloTipoHist = (tipo) => DESFECHOS[tipo] || ROTULO_TIPO_HIST[tipo] || ROTULO_TIPO_HIST.concluida;

function HistoricoTab({ itens, buscando = false, onAbrir, fora = [], foraExpandido = false, onAlternarFora, onAbrirFora }) {
  if (itens.length === 0 && fora.length === 0) return (
    <div style={{ textAlign:'center', padding:'48px 24px', color:'var(--ink-3)' }}>
      <div style={{ fontSize:32, marginBottom:12 }}>📖</div>
      <div style={{ fontSize:14, fontWeight:600, marginBottom:6 }}>{buscando ? 'Nada encontrado no histórico' : 'Nenhuma gestação concluída'}</div>
      {!buscando && (
        <div style={{ fontSize:12, lineHeight:1.5 }}>
          Quando um parto, aborto ou natimorto é registrado, a égua sai da lista de gestantes e a gestação vem para cá com todos os dados. Éguas que saem do haras ainda gestantes também vêm para cá, em "Éguas fora do haras".
        </div>
      )}
    </div>
  );

  const grupos = [];
  itens.forEach(it => {
    const ano = (it.dataFim || it.entrada.dataCobricao || '').slice(0, 4) || 'Sem data';
    const g = grupos[grupos.length - 1];
    if (g && g.ano === ano) g.itens.push(it); else grupos.push({ ano, itens: [it] });
  });

  return (
    <div style={{ padding:'14px 16px 0' }}>
      {itens.length === 0 && (
        <div style={{ textAlign:'center', padding:'8px 16px 18px', color:'var(--ink-3)', fontSize:12 }}>
          {buscando ? 'Nenhuma gestação concluída encontrada.' : 'Nenhuma gestação concluída ainda.'}
        </div>
      )}
      {grupos.map(g => (
        <div key={g.ano}>
          <div style={{ fontSize:11, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', margin:'2px 0 8px' }}>{g.ano}</div>
          {g.itens.map(it => {
            const rot = rotuloTipoHist(it.tipo);
            const fim = it.tipo === 'parto' ? 'Parto' : (DESFECHOS[it.tipo]?.label || 'Fim');
            return (
              <button key={it.chave} onClick={() => onAbrir(it.chave)} style={{
                width:'100%', textAlign:'left', fontFamily:'var(--sans)', cursor:'pointer',
                background:'var(--card)', border:'1px solid var(--line)', borderRadius:14,
                padding:'12px 14px', marginBottom:10, display:'flex', alignItems:'flex-start', gap:12,
              }}>
                <div style={{ width:44, height:44, borderRadius:12, background: rot.fundo, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, fontSize:22 }}>
                  {it.tipo === 'parto' ? '🍼' : '🐴'}
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:2 }}>
                    <span style={{ fontFamily:'var(--serif)', fontSize:16, color:'var(--ink)' }}>{it.cavalo.nome}</span>
                    <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background: rot.fundo, color: rot.cor }}>{rot.label}</span>
                  </div>
                  <div style={{ fontSize:12, color:'var(--ink-2)', marginBottom:4 }}>
                    {it.pai ? `${it.pai} × ${it.maeBiologica}` : 'Garanhão não informado'}
                    {it.receptora ? ' · receptora' : ''}
                  </div>
                  <div style={{ fontSize:11, color:'var(--ink-3)', display:'flex', gap:'2px 10px', flexWrap:'wrap' }}>
                    <span>Cobertura: {fmtDate(it.entrada.dataCobricao)}</span>
                    <span>{fim}: {fmtDate(it.dataFim)}</span>
                    {it.dias != null && <span>{it.dias} dias de gestação</span>}
                    {it.potro && <span>Potro: {it.potro.nome}</span>}
                    {it.proprietario && <span>{it.proprietario.nome}</span>}
                  </div>
                </div>
                <Icon name="chevron-right" size={16} color="var(--ink-3)" />
              </button>
            );
          })}
        </div>
      ))}
      {fora.length > 0 && (
        // Área à parte, depois das gestações concluídas.
        <div style={{ marginTop: itens.length ? 8 : 0, paddingTop:16, borderTop:'1px dashed var(--line)' }}>
          <AcordeaoForaDoHaras itens={fora} expandido={foraExpandido} onAlternar={onAlternarFora} onAbrir={onAbrirFora} />
        </div>
      )}
    </div>
  );
}

// Acordeão "Éguas fora do haras": gestantes com saída registrada. Fechado
// por padrão; na busca abre sozinho. Tocar numa égua abre a página com os
// dados coletados até a saída, editáveis.
const COR_FORA = '#6b7280';
function AcordeaoForaDoHaras({ itens, expandido, onAlternar, onAbrir }) {
  return (
    <div style={{
      background:'var(--card)', border:'1px solid var(--line)', borderRadius:14,
      borderLeft:`4px solid ${COR_FORA}`, marginBottom:10, overflow:'hidden',
    }}>
      <button type="button" onClick={onAlternar} aria-expanded={expandido} style={{
        width:'100%', display:'flex', alignItems:'center', gap:10, padding:'12px 14px',
        background: expandido ? '#f3f4f6' : 'none', border:'none', cursor:'pointer',
        textAlign:'left', fontFamily:'var(--sans)',
      }}>
        <span aria-hidden="true" style={{ fontSize:20, flexShrink:0 }}>📤</span>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ fontSize:14, fontWeight:700, color:'var(--ink)' }}>Éguas fora do haras</div>
          <div style={{ fontSize:11, color:'var(--ink-3)', marginTop:2 }}>Saíram ainda gestantes · dados até a saída</div>
        </div>
        <span style={{
          minWidth:28, padding:'2px 8px', borderRadius:999, textAlign:'center', boxSizing:'border-box',
          fontSize:12, fontWeight:700, flexShrink:0, background:'#e5e7eb', color:'#374151',
        }}>{itens.length}</span>
        <Icon name="chevron-down" size={16} color="var(--ink-3)"
          style={{ flexShrink:0, transform: expandido ? 'rotate(180deg)' : 'none', transition:'transform 0.2s' }} />
      </button>
      {expandido && (
        <div style={{ padding:'10px 10px 0' }}>
          {itens.map(it => (
            <button key={it.chave} onClick={() => onAbrir(it.chave)} style={{
              width:'100%', textAlign:'left', fontFamily:'var(--sans)', cursor:'pointer',
              // Dentro do cartão do acordeão: fundo da página para destacar.
              background:'var(--bg)', border:'1px solid var(--line)', borderRadius:12,
              padding:'12px 14px', marginBottom:10, display:'flex', alignItems:'flex-start', gap:12,
            }}>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:2 }}>
                  <span style={{ fontFamily:'var(--serif)', fontSize:16, color:'var(--ink)' }}>{it.cavalo.nome}</span>
                  {it.entrada.sexagem && (
                    <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#e5e7eb', color:'#374151' }}>
                      {SEXAGEM_OPTIONS.find(o => o.value === it.entrada.sexagem)?.label || it.entrada.sexagem}
                    </span>
                  )}
                </div>
                <div style={{ fontSize:12, color:'var(--ink-2)', marginBottom:4 }}>
                  {it.pai ? `${it.pai} × ${it.maeBiologica}` : 'Garanhão não informado'}
                  {it.receptora ? ' · receptora' : ''}
                </div>
                <div style={{ fontSize:11, color:'var(--ink-3)', display:'flex', gap:'2px 10px', flexWrap:'wrap' }}>
                  <span>Cobertura: {fmtDate(it.entrada.dataCobricao)}</span>
                  <span>Saída: {fmtDate(it.entrada.dataSaida)}</span>
                  {it.dias != null && <span>{it.dias} dias de gestação na saída</span>}
                  <span>Previsão: {fmtDate(it.previsao)}</span>
                  {it.proprietario && <span>{it.proprietario.nome}</span>}
                </div>
              </div>
              <Icon name="chevron-right" size={16} color="var(--ink-3)" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Lista de gestantes ────────────────────────────────────────
// Só as gestantes que estão no haras. As que saíram ainda gestantes ficam
// no Histórico ("Éguas fora do haras"); um atalho no fim leva até lá.
function GestaoesTab({ gestantes, proprietarios, setScreen, setSelected, verAlertas = true, buscando = false, qtdForaDoHaras = 0, onVerForaDoHaras }) {
  const atalhoFora = qtdForaDoHaras > 0 && onVerForaDoHaras && (
    <button onClick={onVerForaDoHaras} style={{
      display:'block', width:'100%', background:'none', border:'none', padding:'6px 4px 14px',
      color:'var(--ink-3)', fontSize:12, cursor:'pointer', fontFamily:'var(--sans)', textAlign:'center',
    }}>
      📤 {qtdForaDoHaras === 1 ? '1 égua gestante fora do haras está' : `${qtdForaDoHaras} éguas gestantes fora do haras estão`} no Histórico <span style={{ textDecoration:'underline' }}>ver</span>
    </button>
  );

  if (gestantes.length === 0) return (
    <div style={{ padding:'0 16px' }}>
      <div style={{ textAlign:'center', padding:'48px 24px 24px', color:'var(--ink-3)' }}>
        <div style={{ fontSize:32, marginBottom:12 }}>🐴</div>
        <div style={{ fontSize:14, fontWeight:600, marginBottom:6 }}>{buscando ? 'Nenhuma gestante encontrada' : 'Nenhuma égua gestante no haras'}</div>
        {!buscando && <div style={{ fontSize:12 }}>Defina a categoria "Gestante" no perfil de uma égua para ela aparecer aqui.</div>}
      </div>
      {atalhoFora}
    </div>
  );

  const renderCard = (c) => {
    const prop = proprietarios.find(p => p.id === c.proprietarioId);
    const dias = c._dias;
    const atrasada = verAlertas && dias !== null && dias < 0;
    const alerta = verAlertas && dias !== null && dias >= 0 && dias <= 30;
    const mes = mesDaGestacao(c.gestacao?.dataCobricao);
    const pct = Math.round((mes / 11) * 100);
    const sexagem = c.gestacao?.sexagem;
    const posterior = verAlertas && temApresentacaoPosterior(c);
    const jup = verAlertas ? analisarJupCavalo(c) : null;
    const suspInsuf = jup && jup.status === 'insuficiencia';
    const suspPlac = jup && jup.status === 'placentite';
    const temAlertaJup = suspInsuf || suspPlac;
    const fcCrit = verAlertas ? analisarFcCritico(c) : null;
    const brady = fcCrit && fcCrit.critico === 'bradicardia';
    const taqui = fcCrit && fcCrit.critico === 'taquicardia';
    const temAlertaFc = brady || taqui;
    const ofCrit = verAlertas ? analisarOfCritico(c) : null;
    const aortaCrit = verAlertas ? analisarAortaCritica(c) : null;
    const bpCrit = verAlertas ? analisarBiparietalCritico(c) : null;
    const rciu = (ofCrit && ofCrit.classe === 'critico')
      || (aortaCrit && aortaCrit.status === 'critico')
      || (bpCrit && bpCrit.status === 'critico');
    const temAlertaOf = rciu;

    const cardVermelho = posterior || temAlertaJup || temAlertaFc || temAlertaOf;

    return (
      <div key={c.id} onClick={() => { setSelected(c.id); setScreen('eguaGestanteDetalhe'); }}
        style={{
          background: cardVermelho ? '#fef2f2' : 'var(--card)',
          border: `1px solid ${cardVermelho ? '#dc2626' : (alerta || atrasada ? '#fca5a5' : 'var(--line)')}`,
          borderRadius:14, marginBottom:10, overflow:'hidden', cursor:'pointer',
          boxShadow: cardVermelho ? '0 0 0 1px #fecaca' : 'none',
        }}>

        {posterior && (
          <div style={{ background:'#dc2626', color:'#fff', padding:'8px 14px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:7 }}>
            ⚠️ Feto em apresentação posterior — acompanhar
          </div>
        )}
        {suspInsuf && (
          <div style={{ background:'#b45309', color:'#fff', padding:'8px 14px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:7 }}>
            ⚠️ Suspeita de Placenta Insuficiente — acompanhar
          </div>
        )}
        {suspPlac && (
          <div style={{ background:'#be123c', color:'#fff', padding:'8px 14px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:7 }}>
            ⚠️ Suspeita de Placentite — acompanhar
          </div>
        )}
        {brady && (
          <div style={{ background:'#7f1d1d', color:'#fff', padding:'8px 14px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:7 }}>
            ⚠️ Bradicardia muito acentuada! Checar urgente
          </div>
        )}
        {taqui && (
          <div style={{ background:'#7f1d1d', color:'#fff', padding:'8px 14px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:7 }}>
            ⚠️ Taquicardia muito acentuada! Checar urgente
          </div>
        )}
        {rciu && (
          <div style={{ background:'#7f1d1d', color:'#fff', padding:'8px 14px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:7 }}>
            ⚠️ Restrição de Crescimento Intrauterino!
          </div>
        )}
        {atrasada && (
          <div style={{ background:'#7c3aed', color:'#fff', padding:'8px 14px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:7 }}>
            ⚠️ Gestação além da previsão · +{Math.abs(dias)}d
          </div>
        )}
        {alerta && !atrasada && (
          <div style={{ background:'#dc2626', color:'#fff', padding:'8px 14px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:7 }}>
            🏥 Migrar para o piquete maternidade · {dias}d
          </div>
        )}

        <div style={{ padding:'12px 14px' }}>
          <div style={{ display:'flex', alignItems:'flex-start', gap:12 }}>
            <div style={{ width:44, height:44, borderRadius:12, background:'#fdf4ff', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, fontSize:22 }}>
              🐴
            </div>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:2 }}>
                <span style={{ fontFamily:'var(--serif)', fontSize:16, color:'var(--ink)' }}>{c.nome}</span>
                {sexagem && <SexagemBadge sexagem={sexagem} />}
              </div>
              <div style={{ fontSize:12, color:'var(--ink-2)', marginBottom:4 }}>{prop?.nome || '—'}</div>

              {c.gestacao?.dataCobricao ? (
                <>
                  <div style={{ fontSize:11, color:'var(--ink-3)', display:'flex', gap:10, flexWrap:'wrap', marginBottom:6 }}>
                    <span>Cobrição: {fmtDate(c.gestacao.dataCobricao)}</span>
                    <span>Previsão: {fmtDate(previsaoParto(c.gestacao.dataCobricao))}</span>
                    {c.gestacao.pai && <span>Pai: {c.gestacao.pai}</span>}
                  </div>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <div style={{ flex:1, height:5, background:'var(--soft)', borderRadius:3, overflow:'hidden' }}>
                      <div style={{ height:'100%', width:`${pct}%`, background: alerta ? '#dc2626' : 'var(--accent)', borderRadius:3, transition:'width 0.3s' }} />
                    </div>
                    <span style={{ fontSize:11, fontWeight:700, color: atrasada ? '#7c3aed' : alerta ? '#dc2626' : 'var(--accent)', whiteSpace:'nowrap' }}>
                      {mes}°/11 · {dias !== null ? (dias > 0 ? `${dias}d` : dias === 0 ? 'hoje' : `+${Math.abs(dias)}d`) : '—'}
                    </span>
                  </div>
                </>
              ) : (
                <div style={{ fontSize:11, color:'var(--ink-3)', fontStyle:'italic' }}>Data de cobrição não cadastrada</div>
              )}
            </div>
            <Icon name="chevron-right" size={16} color="var(--ink-3)" />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ padding:'14px 16px 0' }}>
      {gestantes.map(c => renderCard(c))}
      {atalhoFora}
    </div>
  );
}

// ── Sub-aba de partos ─────────────────────────────────────────
function PartosTab({ partos, cavalos, proprietarios, setScreen, setSelected }) {
  const fmtDateShort = ds => { if (!ds) return '—'; const [,m,d] = ds.split('-'); return `${parseInt(d)}/${parseInt(m)}`; };

  return (
    <div style={{ padding:'14px 16px 0' }}>
      <button onClick={() => setScreen('registrarParto')} style={{
        width:'100%', padding:'16px', borderRadius:14, border:'none',
        background:'linear-gradient(135deg, #3d6043, #2a4330)',
        color:'#fff', cursor:'pointer', fontFamily:'var(--sans)',
        display:'flex', alignItems:'center', justifyContent:'center', gap:12,
        boxShadow:'0 6px 20px rgba(61,96,67,0.3)', marginBottom:16,
      }}>
        <Icon name="heart" size={20} color="#fff" />
        <div style={{ textAlign:'left' }}>
          <div style={{ fontSize:16, fontWeight:700 }}>Registrar Parto</div>
          <div style={{ fontSize:11, opacity:0.8, marginTop:1 }}>Iniciar acompanhamento neonatal</div>
        </div>
      </button>

      {partos.length === 0 ? (
        <div style={{ textAlign:'center', padding:'30px 20px', color:'var(--ink-3)', fontSize:14 }}>Nenhum parto registrado</div>
      ) : (
        partos.map(pt => {
          const egua = cavalos.find(c => c.id === pt.eguaId);
          const potro = cavalos.find(c => c.id === pt.potroId);
          const emAndamento = pt.status === 'em_andamento';
          return (
            <div key={pt.id} onClick={() => { setSelected(pt.id); setScreen('partoDetalhe'); }}
              style={{ background:'var(--card)', border:`1px solid ${emAndamento ? '#fde68a' : 'var(--line)'}`, borderRadius:14, padding:'12px 14px', marginBottom:10, cursor:'pointer', display:'flex', alignItems:'center', gap:12 }}>
              <div style={{ width:38, height:38, borderRadius:10, background: emAndamento ? '#fffbeb' : 'var(--soft)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                <Icon name="heart" size={18} color={emAndamento ? '#d97706' : 'var(--accent)'} />
              </div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <span style={{ fontFamily:'var(--serif)', fontSize:15, color:'var(--ink)' }}>{potro?.nome || 'Potro'}</span>
                  <span style={{ fontSize:10, fontWeight:700, padding:'2px 6px', borderRadius:5,
                    background: emAndamento ? '#fef9c3' : '#dcfce7',
                    color: emAndamento ? '#92400e' : '#16a34a',
                    border:`1px solid ${emAndamento ? '#fde68a' : '#bbf7d0'}`,
                  }}>{emAndamento ? 'Em andamento' : 'Concluído'}</span>
                </div>
                <div style={{ fontSize:12, color:'var(--ink-3)', marginTop:2 }}>Mãe: {egua?.nome || '—'} · {fmtDateShort(pt.data)}{pt.hora ? ` às ${pt.hora}` : ''}</div>
              </div>
              <Icon name="chevron-right" size={15} color="var(--ink-3)" />
            </div>
          );
        })
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// DETALHE DA ÉGUA GESTANTE — 3 abas
// ─────────────────────────────────────────────────────────────
export function EguaGestanteDetalheScreen({
  id, setScreen, setSelected, cavalos, updateCavalo, proprietarios, insumos, addAviso, addAtividade, currentUser,
  partos = [],
  protocolosVacinacao = [], vacinacoesAnimais = [], upsertVacinacaoAnimal,
  protocolosVermifugacao = [], vermifugacoesAnimais = [], addVermifugacaoAnimal,
  addRegistro, servicos = [], addProcedimento,
  // Registrar sinistro só onde o histórico fica alcançável depois (a ficha
  // do cavalo, no app do haras). No Repro Team e na assessoria a égua sai da
  // lista de gestantes e o registro ficaria sem tela onde aparecer.
  permiteRegistrarSinistro = false,
}) {
  const c = cavalos.find(cv => cv.id === id);
  const [subTab, setSubTab] = useState('gestacao');
  // PDF pro proprietário: ao tocar no botão, monta fora da tela uma cópia
  // da aba Gestação com largura de celular (cabeçalho + conteúdo, sem as
  // abas, o botão Salvar, a tabbar, as faixas de alerta e o histórico
  // gestacional) e o html2canvas fotografa essa cópia.
  // Hooks ficam antes do return antecipado (!c).
  const pdfRef = useRef(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  useEffect(() => {
    if (!gerandoPdf) return;
    let ativo = true;
    gerarPdfGestacaoDoElemento(pdfRef.current)
      .then(doc => { if (ativo) doc.save(nomePdfGestacao(c)); })
      .catch(e => window.alert('Erro ao gerar PDF: ' + (e.message || 'desconhecido')))
      .finally(() => { if (ativo) setGerandoPdf(false); });
    return () => { ativo = false; };
  }, [gerandoPdf]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!c) return (
    <div style={{ paddingBottom:90 }}>
      <TopBar title="Gestante" onBack={() => setScreen('partos')} />
      <div style={{ padding:24, textAlign:'center', color:'var(--ink-3)' }}>Égua não encontrada.</div>
    </div>
  );

  const prop = proprietarios.find(p => p.id === c.proprietarioId);
  const dias = diasAteParto(c.gestacao?.dataCobricao);
  const atrasada = dias !== null && dias < 0;
  const alerta = dias !== null && dias >= 0 && dias <= 30;
  const mes = mesDaGestacao(c.gestacao?.dataCobricao);

  const diasLabel = dias === null ? null
    : dias > 0 ? `${dias}d para parto`
    : dias === 0 ? 'Parto hoje!'
    : `+${Math.abs(dias)}d além`;

  // Selo de dias: aparece na tela e no PDF.
  const badgeDias = diasLabel && (
    <span style={{ fontSize:11, fontWeight:700, padding:'4px 10px', borderRadius:8,
      background: atrasada ? '#f5f3ff' : alerta ? '#fef2f2' : 'var(--accent-soft)',
      color: atrasada ? '#7c3aed' : alerta ? '#dc2626' : 'var(--accent)',
      border:`1px solid ${atrasada ? '#ddd6fe' : alerta ? '#fca5a5' : 'var(--accent)'}40`,
    }}>
      {diasLabel}
    </span>
  );

  // Faixas de alerta: só na tela (são para a equipe, não vão para o PDF).
  const alertas = (
    <>
      {temApresentacaoPosterior(c) && (
        <div style={{ background:'#dc2626', color:'#fff', padding:'8px 16px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:6 }}>
          ⚠️ Feto em apresentação posterior — acompanhar
        </div>
      )}
      {(() => {
        const jup = analisarJupCavalo(c);
        if (!jup) return null;
        if (jup.status === 'insuficiencia') {
          return (
            <div style={{ background:'#b45309', color:'#fff', padding:'8px 16px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:6 }}>
              ⚠️ Suspeita de Placenta Insuficiente — acompanhar (JUP {jup.valor} mm)
            </div>
          );
        }
        if (jup.status === 'placentite') {
          return (
            <div style={{ background:'#be123c', color:'#fff', padding:'8px 16px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:6 }}>
              ⚠️ Suspeita de Placentite — acompanhar (JUP {jup.valor} mm)
            </div>
          );
        }
        return null;
      })()}
      {(() => {
        const fc = analisarFcCritico(c);
        if (!fc || !fc.critico) return null;
        if (fc.critico === 'bradicardia') {
          return (
            <div style={{ background:'#7f1d1d', color:'#fff', padding:'8px 16px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:6 }}>
              ⚠️ Bradicardia muito acentuada! Checar urgente (FC {fc.valor} bpm)
            </div>
          );
        }
        if (fc.critico === 'taquicardia') {
          return (
            <div style={{ background:'#7f1d1d', color:'#fff', padding:'8px 16px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:6 }}>
              ⚠️ Taquicardia muito acentuada! Checar urgente (FC {fc.valor} bpm)
            </div>
          );
        }
        return null;
      })()}
      {(() => {
        const of = analisarOfCritico(c);
        const aorta = analisarAortaCritica(c);
        const bp = analisarBiparietalCritico(c);
        const ofCrit = of && of.classe === 'critico';
        const aortaCritico = aorta && aorta.status === 'critico';
        const bpCritico = bp && bp.status === 'critico';
        if (!ofCrit && !aortaCritico && !bpCritico) return null;
        const detalhes = [];
        if (ofCrit) detalhes.push(`OF ${of.valor} ${of.unidade}`);
        if (aortaCritico) detalhes.push(`Aorta ${aorta.valor} mm`);
        if (bpCritico) detalhes.push(`BP ${bp.valor} mm`);
        return (
          <div style={{ background:'#7f1d1d', color:'#fff', padding:'8px 16px', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:6 }}>
            ⚠️ Restrição de Crescimento Intrauterino! ({detalhes.join(' · ')})
          </div>
        );
      })()}
      {atrasada && (
        <div style={{ background:'#7c3aed', color:'#fff', padding:'8px 16px', fontSize:12, fontWeight:700 }}>
          ⚠️ Gestação além da previsão · +{Math.abs(dias)} dias
        </div>
      )}
      {alerta && !atrasada && (
        <div style={{ background:'#dc2626', color:'#fff', padding:'8px 16px', fontSize:12, fontWeight:700 }}>
          🏥 Migrar para o piquete maternidade
        </div>
      )}
    </>
  );

  return (
    <div>
      <div style={{ position:'sticky', top:0, zIndex:10, background:'var(--bg)' }}>
        <TopBar
          title={c.nome}
          subtitle={prop?.nome || '—'}
          onBack={() => setScreen('partos')}
          action={
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              {badgeDias}
              <button
                onClick={() => setGerandoPdf(true)}
                disabled={gerandoPdf}
                title="Compartilhar PDF da gestação"
                style={{
                  padding:'7px 10px', borderRadius:8, border:'none',
                  background:'var(--accent)', color:'#fff',
                  fontSize:11, fontWeight:700,
                  cursor: gerandoPdf ? 'default' : 'pointer',
                  opacity: gerandoPdf ? 0.6 : 1,
                  fontFamily:'var(--sans)',
                  display:'flex', alignItems:'center', gap:4,
                }}>
                <Icon name="share" size={12} color="#fff" /> {gerandoPdf ? '…' : 'PDF'}
              </button>
            </div>
          }
        />
        {/* Alertas do acompanhamento são controle veterinário: o proprietário não vê. */}
        {currentUser?.role !== 'proprietario' && alertas}
        <SubTabBar
          tabs={[
            { id:'gestacao', label:'Gestação' },
            { id:'alimentacao', label:'Alimentação' },
            { id:'acompanhamento', label:'Acompanhamento' },
            { id:'vacverm', label:'Vac. / Verm.' },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>
      <div style={{ paddingBottom:90 }}>
        {subTab === 'gestacao' && (
          <GestacaoTab c={c} updateCavalo={updateCavalo} mes={mes} partos={partos} cavalos={cavalos} insumos={insumos} proprietarios={proprietarios} ocultarAlertas={currentUser?.role === 'proprietario'} setScreen={setScreen} setSelected={setSelected} permiteRegistrarSinistro={permiteRegistrarSinistro} />
        )}
        {subTab === 'alimentacao' && <AlimentacaoTab c={c} insumos={insumos} />}
        {subTab === 'acompanhamento' && <AcompanhamentoTab c={c} updateCavalo={updateCavalo} mesAtual={mes} addAviso={addAviso} addAtividade={addAtividade} currentUser={currentUser} />}
        {subTab === 'vacverm' && (
          <VacinacaoVermifugacaoTab
            cavalo={c}
            protocolosVacinacao={protocolosVacinacao}
            vacinacoesAnimais={vacinacoesAnimais}
            upsertVacinacaoAnimal={upsertVacinacaoAnimal}
            protocolosVermifugacao={protocolosVermifugacao}
            vermifugacoesAnimais={vermifugacoesAnimais}
            addVermifugacaoAnimal={addVermifugacaoAnimal}
            insumos={insumos}
            addRegistro={addRegistro}
            addAtividade={addAtividade}
            addProcedimento={addProcedimento}
            servicos={servicos}
            currentUser={currentUser}
          />
        )}
      </div>

      {/* Cópia do PDF, fora da tela, com largura de iPhone: mesmo
          cabeçalho (sem voltar/PDF) e aba Gestação só leitura. As faixas
          de alerta ficam de fora (uso interno). */}
      {gerandoPdf && (
        <div aria-hidden="true" style={{ position:'fixed', left:-10000, top:0, width:390, pointerEvents:'none' }}>
          <div ref={pdfRef} style={{ background:'var(--bg)', padding:'12px 0 6px' }}>
            <TopBar title={c.nome} subtitle={prop?.nome || '—'} action={badgeDias} />
            <GestacaoTab c={c} mes={mes} partos={partos} cavalos={cavalos} modoPdf />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Shared subcomponents (module-level to avoid inline re-definition) ──
const GestacaoLabel = ({ t }) => <div style={{ fontSize:11, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:5 }}>{t}</div>;
const AlimentacaoRow = ({ label, value, sub }) => (
  <div style={{ padding:'10px 0', borderBottom:'1px solid var(--line)', display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
    <div>
      <div style={{ fontSize:13, color:'var(--ink)' }}>{label}</div>
      {sub && <div style={{ fontSize:11, color:'var(--ink-3)', marginTop:2 }}>{sub}</div>}
    </div>
    <span style={{ fontSize:13, fontWeight:600, color:'var(--ink-2)', textAlign:'right', maxWidth:'55%' }}>{value}</span>
  </div>
);

// ── Aba Gestação ──────────────────────────────────────────────
function GestacaoTab({ c, updateCavalo, mes, partos = [], cavalos = [], insumos = [], proprietarios = [], ocultarAlertas = false, setScreen, setSelected, modoPdf = false, permiteRegistrarSinistro = false }) {
  const g = c.gestacao || {};
  const [dataCobricao, setDataCobricao] = useState(g.dataCobricao || '');
  const [pai, setPai] = useState(g.pai || '');
  const [saved, setSaved] = useState(false);
  // Sem updateCavalo → tela é read-only (proprietário só visualiza).
  const readOnly = !updateCavalo;

  const previsao = previsaoParto(dataCobricao);
  const dias = diasAteParto(dataCobricao);

  const handleSave = () => {
    if (readOnly) return;
    updateCavalo(c.id, { gestacao: { ...g, dataCobricao, pai } });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const inputStyle = {
    width:'100%', boxSizing:'border-box', padding:'11px 13px', borderRadius:10,
    border:'1px solid var(--line)', background:'var(--card)',
    fontSize:14, color:'var(--ink)', fontFamily:'var(--sans)', outline:'none',
  };

  const sexagem = g.sexagem;

  return (
    <div style={{ padding:'14px 16px 0' }}>

      {/* Sexagem destaque */}
      {sexagem && (
        <div style={{ marginBottom:14 }}>
          {(() => {
            const opt = SEXAGEM_OPTIONS.find(o => o.value === sexagem);
            return (
              <div style={{ background:opt.bg, border:`1px solid ${opt.color}40`, borderRadius:14, padding:'14px', display:'flex', alignItems:'center', gap:12 }}>
                <div style={{ fontSize:32 }}>{sexagem === 'macho' ? '♂' : sexagem === 'femea' ? '♀' : '?'}</div>
                <div>
                  <div style={{ fontSize:11, fontWeight:700, color:opt.color, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:2 }}>Sexagem (4º mês)</div>
                  <div style={{ fontSize:18, fontWeight:800, color:opt.color }}>{opt.label}</div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Progresso */}
      {dataCobricao && (
        <div style={{ background:'var(--card)', border:'1px solid var(--line)', borderRadius:14, padding:'14px', marginBottom:14 }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
            <span style={{ fontSize:13, fontWeight:700, color:'var(--ink)' }}>Mês {mes} de 11</span>
            <span style={{ fontSize:13, fontWeight:700, color: dias !== null && dias < 0 ? '#7c3aed' : dias !== null && dias <= 30 ? '#dc2626' : 'var(--accent)' }}>
              {dias !== null ? (dias > 0 ? `${dias} dias para o parto` : dias === 0 ? '🍼 Parto hoje!' : `+${Math.abs(dias)} dias além`) : '—'}
            </span>
          </div>
          <div style={{ height:8, background:'var(--soft)', borderRadius:4, overflow:'hidden' }}>
            <div style={{ height:'100%', width:`${Math.round((mes/11)*100)}%`, background: dias !== null && dias < 0 ? '#7c3aed' : dias !== null && dias <= 30 ? '#dc2626' : 'var(--accent)', borderRadius:4 }} />
          </div>
        </div>
      )}

      {/* Filiação e cobrição. A previsão de parto (o que o proprietário
          quer saber) fica em destaque no topo; a data de cobrição vai pra
          linha de baixo e continua editável tocando nela. */}
      <div style={{ background:'var(--card)', border:'1px solid var(--line)', borderRadius:14, padding:'14px', marginBottom:14 }}>
        <div style={{ fontSize:12, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:12 }}>Filiação e cobrição</div>
        <div style={{ marginBottom:12 }}>
          <GestacaoLabel t="Previsão de parto (330 dias)" />
          <div style={{ ...inputStyle, fontWeight:700 }}>{fmtDataExtenso(previsao)}</div>
        </div>
        <div style={{ marginBottom:12 }}>
          <div style={{ display:'flex', alignItems:'flex-start', gap:8 }}>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:11, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:4, textAlign:'center' }}>Garanhão (pai)</div>
              {modoPdf ? (
                <div style={{ ...inputStyle, textAlign:'center' }}>{pai || '—'}</div>
              ) : (
                <input value={pai} onChange={e => setPai(e.target.value)} disabled={readOnly} placeholder="Nome do garanhão…" style={{ ...inputStyle, textAlign:'center' }} />
              )}
            </div>
            <div style={{ fontSize:22, fontWeight:900, color:'var(--ink-3)', flexShrink:0, marginTop:24 }}>×</div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:11, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:4, textAlign:'center' }}>Mãe Biológica</div>
              <div style={{ ...inputStyle, textAlign:'center', background:'var(--soft)', color:'var(--ink)', fontWeight:600 }}>
                {c.categorias?.includes('Receptora') ? (g.mae || '—') : c.nome}
              </div>
            </div>
          </div>
          {c.categorias?.includes('Receptora') && (
            <div style={{ display:'flex', justifyContent:'space-between', padding:'8px 0 0', marginTop:8, borderTop:'1px solid var(--line)' }}>
              <span style={{ fontSize:12, color:'var(--ink-3)' }}>Receptora (portadora)</span>
              <span style={{ fontSize:13, fontWeight:600, color:'var(--ink)' }}>{c.nome}</span>
            </div>
          )}
        </div>
        <div style={{ position:'relative', overflow:'hidden', display:'flex', justifyContent:'space-between', alignItems:'center', padding:'8px 0', borderTop:'1px solid var(--line)' }}>
          <span style={{ fontSize:12, color:'var(--ink-3)' }}>Data de cobrição</span>
          <span style={{ display:'flex', alignItems:'center', gap:5, fontSize:13, fontWeight:700, color:'var(--accent)' }}>
            {fmtDate(dataCobricao)}
            {!readOnly && <Icon name="calendar" size={13} color="var(--accent)" />}
          </span>
          {/* Input nativo invisível cobrindo a linha: o toque abre o
              calendário do aparelho e a data continua sempre em DD/MM/AAAA. */}
          {!readOnly && (
            <input
              type="date" value={dataCobricao} aria-label="Data de cobrição"
              onChange={e => setDataCobricao(e.target.value)}
              onClick={e => { try { e.currentTarget.showPicker(); } catch (err) { /* sem showPicker: o toque já abre */ } }}
              style={{
                position:'absolute', inset:0, width:'100%', height:'100%', minWidth:0,
                margin:0, padding:0, border:'none', opacity:0, cursor:'pointer',
                WebkitAppearance:'none', appearance:'none', fontSize:16,
              }}
            />
          )}
        </div>
      </div>

      {/* Desenvolvimento fetal — muda só com a idade gestacional */}
      <BoxDesenvolvimentoFetal dataCobricao={dataCobricao} cavalo={c} />

      {!readOnly && (
        <button onClick={handleSave} style={{
          width:'100%', padding:'13px', borderRadius:12, border:'none',
          background: saved ? '#16a34a' : 'var(--accent)',
          color:'#fff', fontSize:14, fontWeight:700, cursor:'pointer', fontFamily:'var(--sans)',
          transition:'background 0.2s', marginBottom:14,
        }}>
          {saved ? '✓ Salvo!' : 'Salvar dados de gestação'}
        </button>
      )}

      {/* Histórico gestacional — partos, abortos e natimortos. Fica fora
          do PDF: é controle veterinário interno. */}
      {!modoPdf && (
        <HistoricoGestacional c={c} partos={partos} cavalos={cavalos} insumos={insumos} proprietarios={proprietarios} ocultarAlertas={ocultarAlertas || !updateCavalo} setScreen={setScreen} setSelected={setSelected} updateCavalo={updateCavalo} />
      )}

      {/* Encerrar sem parto: discreto de propósito, é exceção. */}
      {!modoPdf && !readOnly && permiteRegistrarSinistro && temGestacaoAtiva(c) && (
        <RegistrarSinistro
          c={c}
          updateCavalo={updateCavalo}
          // Cobrição ou pai alterados na aba e ainda não salvos: registrar
          // agora arquivaria a versão antiga sem avisar.
          alteracoesNaoSalvas={(dataCobricao || '') !== (g.dataCobricao || '') || (pai || '') !== (g.pai || '')}
          aoRegistrar={() => setScreen && setScreen('partos')}
        />
      )}
    </div>
  );
}

// ── PDF de uma gestação do histórico ──────────────────────────────
// Mesma técnica do PDF da gestante: monta fora da tela uma cópia só
// leitura com largura de celular, o html2canvas fotografa e vira um PDF
// formato cupom. Quando fica pronto, abre a folha para compartilhar
// (WhatsApp, e-mail…) ou salvar. O compartilhamento não dispara sozinho:
// no iPhone ele precisa partir de um toque, e o PDF leva alguns segundos.
function usePdfHistorico() {
  const ref = useRef(null);
  const [pedido, setPedido] = useState(null); // { conteudo, nomeArquivo, titulo }
  const [pronto, setPronto] = useState(null); // { doc, nomeArquivo, titulo }
  useEffect(() => {
    if (!pedido) return undefined;
    let vivo = true;
    gerarPdfGestacaoDoElemento(ref.current)
      .then(doc => { if (vivo) setPronto({ doc, nomeArquivo: pedido.nomeArquivo, titulo: pedido.titulo }); })
      .catch(e => { if (vivo) window.alert('Erro ao gerar PDF: ' + (e?.message || 'desconhecido')); })
      .finally(() => { if (vivo) setPedido(null); });
    return () => { vivo = false; };
  }, [pedido]);
  const elementos = (
    <>
      {pedido && createPortal(
        <div aria-hidden="true" style={{ position:'fixed', left:-10000, top:0, width:390, pointerEvents:'none' }}>
          <div ref={ref} style={{ background:'var(--bg)', padding:'12px 0 6px', fontFamily:'var(--sans)', color:'var(--ink)' }}>
            {pedido.conteudo}
          </div>
        </div>,
        document.body
      )}
      {pronto && (
        <FolhaPdfPronto
          doc={pronto.doc}
          nomeArquivo={pronto.nomeArquivo}
          titulo={pronto.titulo}
          onClose={() => setPronto(null)}
        />
      )}
    </>
  );
  return {
    gerando: !!pedido,
    gerar: (p) => { if (!pedido) setPedido(p); },
    elementos,
  };
}

// Pedido de PDF de um item do histórico (conteúdo + nome do arquivo).
function pedidoPdfHistorico({ c, h, proprietarioNome, potro, partoRel, insumos }) {
  return {
    nomeArquivo: nomePdfHistoricoGestacao(c, h),
    titulo: `Histórico gestacional — ${c.nome}`,
    conteudo: (
      <PaginaPdfHistorico c={c} h={h} proprietarioNome={proprietarioNome} potro={potro} partoRel={partoRel} insumos={insumos} />
    ),
  };
}

// O que vai para o PDF: cabeçalho, a gestação inteira sem botões (meses do
// acompanhamento abertos) e a data em que o PDF foi gerado.
function PaginaPdfHistorico({ c, h, proprietarioNome, potro, partoRel, insumos = [] }) {
  return (
    <>
      <TopBar title={c.nome} subtitle={subtituloDoHistorico(h)} />
      <div style={{ padding:'12px 16px 4px' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', gap:10, marginBottom:8 }}>
          <span style={{ fontSize:11, fontWeight:700, color:'var(--accent)', textTransform:'uppercase', letterSpacing:'0.08em' }}>Histórico gestacional</span>
          {proprietarioNome && <span style={{ fontSize:12, color:'var(--ink-2)', textAlign:'right' }}>Proprietário: {proprietarioNome}</span>}
        </div>
        <div style={{ background:'var(--card)', border:'1px solid var(--line)', borderRadius:14, overflow:'hidden' }}>
          <HistoricoGestacaoDetalhe modoPdf naPagina entry={h} egua={c} potroExistente={potro} partoRel={partoRel} insumos={insumos} />
        </div>
        <div style={{ fontSize:10, color:'var(--ink-3)', textAlign:'center', marginTop:10 }}>
          Gerado em {fmtDate(hojeIso())}
        </div>
      </div>
    </>
  );
}

// Folha com o PDF pronto. Vai direto para o <body> (por cima da barra
// inferior, como a do sinistro).
function FolhaPdfPronto({ doc, nomeArquivo, titulo, onClose }) {
  const [compartilhando, setCompartilhando] = useState(false);
  const salvar = () => { doc.save(nomeArquivo); onClose(); };
  const compartilhar = () => {
    let arquivo = null;
    try { arquivo = new File([doc.output('blob')], nomeArquivo, { type: 'application/pdf' }); } catch (e) { arquivo = null; }
    // Sem compartilhamento de arquivos (computador, navegador antigo): salva.
    if (!arquivo || !navigator.share || !navigator.canShare?.({ files: [arquivo] })) { salvar(); return; }
    setCompartilhando(true);
    navigator.share({ files: [arquivo], title: titulo })
      .then(onClose)
      .catch(e => {
        setCompartilhando(false);
        // Cancelado: a folha fica aberta (dá para salvar em vez disso).
        if (e?.name !== 'AbortError') salvar();
      });
  };
  const botao = (primario) => ({
    flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:6,
    padding:'14px 8px', borderRadius:14, cursor: compartilhando ? 'default' : 'pointer',
    border: primario ? 'none' : '1px solid var(--line)',
    background: primario ? 'var(--accent)' : 'var(--soft)',
    color: primario ? '#fff' : 'var(--ink)',
    fontSize:13, fontWeight:700, fontFamily:'var(--sans)',
    opacity: compartilhando ? 0.6 : 1,
  });
  return createPortal(
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.45)', zIndex:10000, display:'flex', alignItems:'flex-end', justifyContent:'center', fontFamily:'var(--sans)' }}>
      <div onClick={compartilhando ? undefined : onClose} style={{ position:'absolute', inset:0 }} />
      <div role="dialog" aria-modal="true" aria-label="PDF pronto" style={{
        position:'relative', background:'var(--card)', width:'100%', maxWidth:520,
        borderRadius:'16px 16px 0 0', boxSizing:'border-box', boxShadow:'0 -4px 32px rgba(0,0,0,0.14)',
        padding:'14px 18px calc(18px + env(safe-area-inset-bottom, 0px))',
      }}>
        <div style={{ width:36, height:4, borderRadius:2, background:'var(--line-2)', margin:'0 auto 14px' }} />
        <div style={{ fontFamily:'var(--serif)', fontSize:20, color:'var(--ink)' }}>PDF pronto</div>
        <div style={{ fontSize:12, color:'var(--ink-3)', marginTop:4, overflowWrap:'anywhere' }}>{nomeArquivo}</div>
        <div style={{ display:'flex', gap:10, marginTop:16 }}>
          <button onClick={compartilhar} disabled={compartilhando} style={botao(true)}>
            <Icon name="share" size={20} color="#fff" />
            {compartilhando ? 'Compartilhando…' : 'Compartilhar'}
          </button>
          <button onClick={salvar} disabled={compartilhando} style={botao(false)}>
            <Icon name="download" size={20} color="var(--ink-2)" />
            Salvar PDF
          </button>
        </div>
        <button onClick={onClose} disabled={compartilhando} style={{ marginTop:10, width:'100%', background:'none', border:'none', padding:10, fontSize:13, color:'var(--ink-3)', cursor:'pointer', fontFamily:'var(--sans)' }}>
          Fechar
        </button>
      </div>
    </div>,
    document.body
  );
}

// Botão "PDF" do topo da página (mesmo do topo da égua gestante).
const BotaoPdfTopo = ({ gerando, onClick }) => (
  <button
    onClick={onClick}
    disabled={gerando}
    title="Gerar PDF desta gestação para compartilhar"
    aria-label="Gerar PDF desta gestação"
    style={{
      padding:'7px 10px', borderRadius:8, border:'none', marginTop:4, flexShrink:0,
      background:'var(--accent)', color:'#fff', fontSize:11, fontWeight:700,
      cursor: gerando ? 'default' : 'pointer', opacity: gerando ? 0.6 : 1,
      fontFamily:'var(--sans)', display:'flex', alignItems:'center', gap:4,
    }}>
    <Icon name="share" size={12} color="#fff" /> {gerando ? 'Gerando…' : 'PDF'}
  </button>
);

// ── Histórico gestacional (partos, abortos e natimortos) ──────────
// Usado na aba Gestação da égua gestante e na ficha do cavalo: depois de
// um aborto a égua sai da lista de gestantes, e é na ficha que o registro
// continua visível.
export function HistoricoGestacional({
  c, partos = [], cavalos = [], insumos = [], setScreen, setSelected, updateCavalo,
  // Só para o cabeçalho do PDF.
  proprietarios = [],
  // Sem permissão de edição (proprietário), sem as classificações das medidas.
  ocultarAlertas = !updateCavalo,
}) {
  const [histExpandido, setHistExpandido] = useState(null); // index do card aberto
  const pdfHist = usePdfHistorico();
  const hist = c?.historicoGestacional || [];
  if (!hist.length) return null;
  const acoes = acoesDoHistorico(c, updateCavalo);
  const proprietarioNome = nomesProprietarios(c, proprietarios);

  return (
    <div style={{ marginBottom:14 }}>
      {pdfHist.elementos}
      <div style={{ fontSize:11, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8 }}>Histórico gestacional</div>
      {hist.map((h, i) => {
        const aberto = histExpandido === i;
        const desf = DESFECHOS[h.desfecho];
        const per = periodoGestacional(h);
        const potroExistente = h.potroId ? cavalos.find(cv => cv.id === h.potroId) : null;
        const partoRel = partoDoHistorico(h, c, partos);
        return (
          <div key={i} style={{ background:'var(--card)', border:`1px solid ${aberto ? 'var(--accent)' : 'var(--line)'}`, borderRadius:12, marginBottom:8, overflow:'hidden' }}>
            <button
              onClick={() => setHistExpandido(aberto ? null : i)}
              style={{
                width:'100%', background: aberto ? 'var(--accent-soft)' : 'transparent',
                border:'none', padding:'12px 14px', cursor:'pointer', textAlign:'left',
                display:'flex', alignItems:'center', gap:10, fontFamily:'var(--sans)',
              }}
            >
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:13, fontWeight:600, color:'var(--ink)', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                  <span>Gestação {i+1} · Cobrição {fmtDate(h.dataCobricao)}</span>
                  {desf && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:desf.fundo, color:desf.cor }}>{desf.label}</span>}
                </div>
                <div style={{ fontSize:12, color:'var(--ink-3)', marginTop:3 }}>
                  {desf
                    ? `${desf.label} em ${fmtDate(h.dataDesfecho)}`
                    : (h.dataParto ? `Parto ${fmtDate(h.dataParto)}` : `Previsão ${fmtDate(h.dataPrevisao)}`)}
                  {(desf || h.dataParto) && per.dias != null ? ` · ${per.dias} dias de gestação` : ''}
                  {h.pai ? ` · Pai: ${h.pai}` : ''}
                  {h.sexagem ? ` · ${SEXAGEM_OPTIONS.find(o=>o.value===h.sexagem)?.label}` : ''}
                  {potroExistente ? ` · Potro: ${potroExistente.nome}` : ''}
                  {desf && !h.diagnostico && <span style={{ color:'#b45309' }}> · diagnóstico pendente</span>}
                </div>
              </div>
              <Icon name={aberto ? 'chevron-down' : 'chevron-right'} size={14} color="var(--ink-3)" />
            </button>
            {aberto && (
              <HistoricoGestacaoDetalhe
                entry={h}
                egua={c}
                potroExistente={potroExistente}
                partoRel={partoRel}
                insumos={insumos}
                setScreen={setScreen}
                setSelected={setSelected}
                podeDesfazer={!!updateCavalo && podeDesfazer(c, i)}
                motivoSemDesfazer={acoes.motivoSemDesfazer(i)}
                onDesfazer={() => acoes.desfazer(i, () => setHistExpandido(null))}
                podeEditar={!!updateCavalo && !!desf}
                onEditar={(form) => acoes.editar(i, form)}
                onSalvarAnotacoes={updateCavalo ? (texto) => acoes.salvarAnotacoes(i, texto) : null}
                onSalvarMes={updateCavalo ? (mes, dados, sexagem) => acoes.salvarMes(i, mes, dados, sexagem) : null}
                ocultarAlertas={ocultarAlertas}
                gerandoPdf={pdfHist.gerando}
                onPdf={() => pdfHist.gerar(pedidoPdfHistorico({
                  c, h, potro: potroExistente, partoRel, insumos, proprietarioNome,
                }))}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Sinistro da gestação: aborto ou natimorto ─────────────────────
// Discreto (uma linha de texto no fim da aba) porque é exceção. Abre uma
// folha com tipo, data, suspeita, diagnóstico e observações; ao confirmar,
// a gestação vai inteira para o histórico e a égua passa a constar como
// vazia (sai da lista de gestantes). O diagnóstico pode ser completado
// depois, pelo histórico.
const campoTexto = {
  width:'100%', boxSizing:'border-box', padding:'10px 12px', borderRadius:10,
  border:'1px solid var(--line)', background:'var(--bg)', color:'var(--ink)',
  fontSize:16, fontFamily:'var(--sans)', outline:'none',
};
const rotuloSinistro = { fontSize:11, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.06em', margin:'12px 0 5px' };

function TipoSinistro({ valor, onChange }) {
  return (
    <div style={{ display:'flex', gap:8 }}>
      {Object.entries(DESFECHOS).map(([k, d]) => {
        const ativo = valor === k;
        return (
          <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={ativo} style={{
            flex:1, padding:'10px', borderRadius:10, fontSize:14, fontWeight:700, cursor:'pointer', fontFamily:'var(--sans)',
            border:`1.5px solid ${ativo ? d.cor : 'var(--line)'}`, background: ativo ? d.fundo : 'var(--card)', color: ativo ? d.cor : 'var(--ink-2)',
          }}>{d.label}</button>
        );
      })}
    </div>
  );
}

function CamposSinistro({ tipo, setTipo, data, setData, suspeita, setSuspeita, diagnostico, setDiagnostico, observacoes, setObservacoes, dataCobricao, hoje }) {
  const dias = dataCobricao ? diffDias(dataCobricao, data) : null;
  return (
    <>
      <div style={rotuloSinistro}>Tipo</div>
      <TipoSinistro valor={tipo} onChange={setTipo} />

      <div style={rotuloSinistro}>{DESFECHOS[tipo]?.labelData || 'Data do sinistro'}</div>
      <input type="date" value={data} max={hoje} min={dataCobricao || undefined} onChange={e => setData(e.target.value)} style={campoTexto} />
      {dias != null && dias >= 0 && <div style={{ fontSize:11, color:'var(--ink-3)', marginTop:4 }}>{dias} dias de gestação</div>}

      <div style={rotuloSinistro}>Suspeita</div>
      <textarea value={suspeita} onChange={e => setSuspeita(e.target.value)} rows={2} placeholder="Ex.: placentite, torção de cordão…" style={{ ...campoTexto, resize:'vertical' }} />

      <div style={rotuloSinistro}>Diagnóstico</div>
      <textarea value={diagnostico} onChange={e => setDiagnostico(e.target.value)} rows={2} placeholder="Pode ser completado depois, quando o laudo sair" style={{ ...campoTexto, resize:'vertical' }} />

      <div style={rotuloSinistro}>Observações</div>
      <textarea value={observacoes} onChange={e => setObservacoes(e.target.value)} rows={3} style={{ ...campoTexto, resize:'vertical' }} />
    </>
  );
}

function RegistrarSinistro({ c, updateCavalo, aoRegistrar, alteracoesNaoSalvas = false }) {
  const hoje = hojeIso();
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState(''); // sem padrão: a escolha é sempre explícita
  const [data, setData] = useState(hoje);
  const [suspeita, setSuspeita] = useState('');
  const [diagnostico, setDiagnostico] = useState('');
  const [observacoes, setObservacoes] = useState('');

  const abrir = () => { setTipo(''); setData(hojeIso()); setSuspeita(''); setDiagnostico(''); setObservacoes(''); setAberto(true); };
  const erro = alteracoesNaoSalvas
    ? 'Há alterações não salvas na cobrição ou no pai. Salve a gestação antes de registrar o sinistro.'
    : validarDesfecho(c, { tipo, data }, hoje);
  const confirmar = () => {
    if (erro) return;
    updateCavalo(c.id, encerrarGestacao(c, { tipo, data, suspeita, diagnostico, observacoes }, { hoje }));
    setAberto(false);
    if (aoRegistrar) aoRegistrar();
  };

  return (
    <>
      {/* Folga extra embaixo: é o último item da aba e não pode encostar
          na barra inferior do app. */}
      <div style={{ textAlign:'center', padding:'4px 0 28px' }}>
        <button onClick={abrir} style={{ background:'none', border:'none', padding:'10px 14px', color:'var(--ink-3)', textDecoration:'underline', fontSize:12, cursor:'pointer', fontFamily:'var(--sans)' }}>
          Registrar sinistro (aborto ou natimorto)
        </button>
      </div>

      {/* A janela vai direto para o <body>. Dentro da área rolável do app,
          o iPhone a desenhava por baixo da barra inferior e o botão de
          confirmar ficava inacessível. Os botões ficam num rodapé fixo da
          janela: só os campos rolam, os botões estão sempre à vista.
          Tocar no fundo NÃO fecha: no iPhone é o gesto de baixar o teclado,
          e fechar aqui apagaria o que já foi digitado. */}
      {aberto && createPortal(
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.45)', zIndex:10000, display:'flex', alignItems:'flex-end', justifyContent:'center', fontFamily:'var(--sans)' }}>
          <div role="dialog" aria-modal="true" aria-label="Registrar sinistro" style={{ background:'var(--card)', width:'100%', maxWidth:520, maxHeight:'92%', display:'flex', flexDirection:'column', borderRadius:'16px 16px 0 0', boxSizing:'border-box', boxShadow:'0 -4px 32px rgba(0,0,0,0.14)' }}>
            <div style={{ flex:'1 1 auto', minHeight:0, overflowY:'auto', overscrollBehavior:'contain', padding:'18px 18px 12px' }}>
              <div style={{ fontSize:17, fontWeight:700, color:'var(--ink)' }}>Registrar sinistro · {c.nome}</div>
              <div style={{ fontSize:12, color:'var(--ink-3)', marginTop:6, lineHeight:1.45 }}>
                Encerra a gestação: {c.nome} sai da lista de gestantes e passa a constar como vazia. Os dados da gestação (cobrição, pai e acompanhamento) ficam salvos no histórico gestacional, na ficha da égua. Se for lançado por engano, dá para desfazer por lá.
              </div>

              <CamposSinistro
                tipo={tipo} setTipo={setTipo} data={data} setData={setData}
                suspeita={suspeita} setSuspeita={setSuspeita}
                diagnostico={diagnostico} setDiagnostico={setDiagnostico}
                observacoes={observacoes} setObservacoes={setObservacoes}
                dataCobricao={c.gestacao?.dataCobricao} hoje={hoje}
              />
            </div>

            <div style={{ flexShrink:0, borderTop:'1px solid var(--line)', padding:'12px 18px calc(16px + env(safe-area-inset-bottom, 0px))' }}>
              {erro && <div style={{ fontSize:12, color:'#b91c1c', marginBottom:10 }}>{erro}</div>}
              <div style={{ display:'flex', gap:10 }}>
                <button onClick={() => setAberto(false)} style={{ flex:1, padding:'12px', borderRadius:12, border:'1px solid var(--line)', background:'var(--card)', color:'var(--ink-2)', fontSize:14, fontWeight:600, cursor:'pointer', fontFamily:'var(--sans)' }}>Cancelar</button>
                <button onClick={confirmar} disabled={!!erro} style={{ flex:1, padding:'12px', borderRadius:12, border:'none', background: erro ? 'var(--line)' : '#991b1b', color: erro ? 'var(--ink-3)' : '#fff', fontSize:14, fontWeight:700, cursor: erro ? 'default' : 'pointer', fontFamily:'var(--sans)' }}>
                  Registrar sinistro
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// ── Detalhe de um item do histórico gestacional ─────────────────
// Tudo da gestação concluída, na ordem: cruzamento, datas e período
// gestacional, acompanhamento mês a mês, relatório do parto (ou o registro
// do aborto/natimorto) e "mais observações". Usado no histórico da ficha
// da égua e na aba Histórico de Gestação e Partos.
const tituloSecaoHist = { fontSize:11, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8 };
const rotuloMiniHist = { fontSize:10, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.06em', fontWeight:700, marginBottom:2 };

const textoDifPrevisao = (d) => {
  if (d == null) return null;
  if (d === 0) return 'no dia previsto';
  const n = Math.abs(d);
  const dias = `${n} ${n === 1 ? 'dia' : 'dias'}`;
  return d > 0 ? `${dias} após a previsão` : `${dias} antes da previsão`;
};

// "Parto em 13/04/2026", "Aborto em 01/09/2025" ou "Gestação concluída".
const subtituloDoHistorico = (h) => {
  const desf = DESFECHOS[h?.desfecho];
  if (desf) return `${desf.label} em ${fmtDate(h.dataDesfecho)}`;
  if (h?.fora) return h.dataSaida ? `Fora do haras desde ${fmtDate(h.dataSaida)}` : 'Fora do haras';
  return h?.dataParto ? `Parto em ${fmtDate(h.dataParto)}` : 'Gestação concluída';
};

// Égua fora do haras: as correções vão para a gestação em andamento
// (c.gestacao). Cada ação devolve a mensagem de erro, ou null.
function acoesDaGestacaoFora(c, updateCavalo) {
  const aplicar = (r) => {
    if (!updateCavalo) return 'Sem permissão para editar.';
    if (r.erro) return r.erro;
    updateCavalo(c.id, r.patch);
    return null;
  };
  return {
    salvarMes: (mes, dados, sexagem) => aplicar(editarAcompanhamentoGestacao(c, mes, dados, { sexagem })),
    salvarAnotacoes: (texto) => aplicar(editarAnotacoesGestacao(c, texto)),
    editarCobertura: (form) => aplicar(editarCoberturaGestacao(c, form)),
  };
}

// Ações do histórico de uma égua (desfazer/corrigir sinistro, acompanhamento
// e anotações), compartilhadas pela ficha e pela aba Histórico.
function acoesDoHistorico(c, updateCavalo) {
  const hist = c?.historicoGestacional || [];
  return {
    desfazer: (i, depois) => {
      const patch = desfazerDesfecho(c, i);
      if (!patch || !updateCavalo) return;
      const tipo = (DESFECHOS[hist[i].desfecho]?.label || '').toLowerCase();
      if (!window.confirm(`Desfazer o registro de ${tipo}? A gestação de ${c.nome} volta a ficar em andamento, com o acompanhamento que tinha.`)) return;
      updateCavalo(c.id, patch);
      if (depois) depois();
    },
    // Completar ou corrigir o sinistro (o laudo costuma chegar depois).
    editar: (i, form) => {
      if (!updateCavalo) return 'Sem permissão para editar.';
      const r = editarSinistro(c, i, form);
      if (r.erro) return r.erro;
      updateCavalo(c.id, r.patch);
      return null;
    },
    salvarAnotacoes: (i, texto) => {
      if (!updateCavalo) return 'Sem permissão para editar.';
      const r = editarAnotacoesHistorico(c, i, texto);
      if (r.erro) return r.erro;
      updateCavalo(c.id, r.patch);
      return null;
    },
    // Um mês do acompanhamento (no 4º mês, também a sexagem).
    salvarMes: (i, mes, dados, sexagem) => {
      if (!updateCavalo) return 'Sem permissão para editar.';
      const r = editarAcompanhamentoHistorico(c, i, mes, dados, { sexagem });
      if (r.erro) return r.erro;
      updateCavalo(c.id, r.patch);
      return null;
    },
    motivoSemDesfazer: (i) => {
      if (!updateCavalo || !DESFECHOS[hist[i]?.desfecho] || podeDesfazer(c, i)) return null;
      if (temGestacaoAtiva(c)) return 'Para desfazer este registro, a égua não pode estar com outra gestação em andamento.';
      return 'Só o registro mais recente do histórico pode ser desfeito.';
    },
  };
}

function HistoricoGestacaoDetalhe({
  entry, egua, potroExistente, partoRel, insumos = [], setScreen, setSelected,
  podeDesfazer: permiteDesfazer = false, motivoSemDesfazer = null, onDesfazer,
  podeEditar = false, onEditar, onSalvarAnotacoes = null, naPagina = false,
  // Acompanhamento: salvar um mês (sem ele, só leitura) e esconder as
  // classificações das medidas (proprietário).
  onSalvarMes = null, ocultarAlertas = false,
  // PDF: botão dentro do detalhe (no acordeão da ficha; na página ele fica
  // no topo) e a versão estática, sem botões, que vai para o PDF.
  onPdf = null, gerandoPdf = false, modoPdf = false,
  // Égua fora do haras (entry.fora): corrigir a data de cobertura e o
  // garanhão da gestação em andamento.
  onEditarCobertura = null,
}) {
  const desf = DESFECHOS[entry?.desfecho];
  const fora = !!entry?.fora;
  const hoje = hojeIso();
  const [editandoCob, setEditandoCob] = useState(false);
  const [fCob, setFCob] = useState('');
  const [fPai, setFPai] = useState('');
  const [erroCob, setErroCob] = useState(null);
  const abrirEdicaoCob = () => {
    setFCob(entry.dataCobricao || ''); setFPai(entry.pai || ''); setErroCob(null); setEditandoCob(true);
  };
  const salvarCob = () => {
    const erro = onEditarCobertura ? onEditarCobertura({ dataCobricao: fCob, pai: fPai }) : 'Sem permissão para editar.';
    if (erro) setErroCob(erro); else setEditandoCob(false);
  };
  const [editando, setEditando] = useState(false);
  const [fTipo, setFTipo] = useState('');
  const [fData, setFData] = useState('');
  const [fSusp, setFSusp] = useState('');
  const [fDiag, setFDiag] = useState('');
  const [fObs, setFObs] = useState('');
  const [erroEdicao, setErroEdicao] = useState(null);
  const abrirEdicao = () => {
    setFTipo(entry.desfecho); setFData(entry.dataDesfecho || ''); setFSusp(entry.suspeita || '');
    setFDiag(entry.diagnostico || ''); setFObs(entry.observacoes || ''); setErroEdicao(null); setEditando(true);
  };
  const salvarEdicao = () => {
    const erro = onEditar ? onEditar({ tipo: fTipo, data: fData, suspeita: fSusp, diagnostico: fDiag, observacoes: fObs }) : 'Sem permissão para editar.';
    if (erro) setErroEdicao(erro); else setEditando(false);
  };
  const acomp = entry?.gestacaoCompleta?.acompanhamento || {};
  const mesesComDados = mesesComDadosHistorico(entry);
  const per = periodoGestacional(entry);
  const cruz = cruzamentoDoHistorico(entry, egua);
  const sexagemOpt = SEXAGEM_OPTIONS.find(o => o.value === entry?.sexagem);
  const temParto = !desf && !!entry?.dataParto;
  const abrirParto = () => {
    if (!partoRel || !setScreen || !setSelected) return;
    setSelected(partoRel.id);
    setScreen('partoDetalhe');
  };
  const abrirPotro = () => {
    if (!potroExistente || !setScreen || !setSelected) return;
    setSelected(potroExistente.id);
    setScreen('cavaloDetalhe');
  };
  const secao = { padding:'12px 0', borderBottom:'1px solid var(--line)' };
  // Fora do haras: mês da gestação no dia da saída (mesma conta da gestante).
  const mesNaSaida = fora && per.dias != null ? Math.min(Math.floor(per.dias / 30), 11) : null;
  return (
    <div style={naPagina ? { padding:'2px 14px 14px' } : { padding:'0 14px 14px', borderTop:'1px solid var(--line)' }}>
      {fora && (
        <div style={{ margin:'12px 0 0', padding:'9px 12px', borderRadius:10, background:'#f3f4f6', border:'1px solid #e5e7eb', fontSize:12, color:'#4b5563', lineHeight:1.45 }}>
          <strong style={{ color:'#374151' }}>📤 Fora do haras{entry.dataSaida ? ` desde ${fmtDate(entry.dataSaida)}` : ''}.</strong>
          {modoPdf
            ? ' Saiu ainda gestante; abaixo, os dados coletados até a saída.'
            : ' Saiu ainda gestante; abaixo, os dados coletados até a saída. Se ela voltar ao haras, volta para a lista de Gestações.'}
        </div>
      )}
      {/* Cruzamento: garanhão × mãe biológica (e a receptora, na TE) */}
      <div style={secao}>
        <div style={tituloSecaoHist}>Cruzamento</div>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          <div style={{ flex:1, minWidth:0, textAlign:'center' }}>
            <div style={rotuloMiniHist}>Garanhão (pai)</div>
            <div style={{ fontSize:14, fontWeight:700, color:'var(--ink)', overflowWrap:'anywhere' }}>{cruz.pai || '—'}</div>
          </div>
          <div style={{ fontSize:18, fontWeight:900, color:'var(--ink-3)', flexShrink:0 }}>×</div>
          <div style={{ flex:1, minWidth:0, textAlign:'center' }}>
            <div style={rotuloMiniHist}>Mãe biológica</div>
            <div style={{ fontSize:14, fontWeight:700, color:'var(--ink)', overflowWrap:'anywhere' }}>{cruz.maeBiologica || '—'}</div>
          </div>
        </div>
        {cruz.receptora && (
          <div style={{ fontSize:12, color:'var(--ink-3)', textAlign:'center', marginTop:8 }}>
            Receptora (portadora): <strong style={{ color:'var(--ink)' }}>{cruz.receptora}</strong>
          </div>
        )}
      </div>

      {/* Datas e período gestacional */}
      <div style={{ ...secao, display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
        <ResumoItem label="Data de cobertura" valor={fmtDate(entry.dataCobricao)} />
        <ResumoItem label="Previsão do parto" valor={fmtDate(per.previsao)} />
        {fora
          ? <ResumoItem label="Saída do haras" valor={fmtDate(entry.dataSaida)} />
          : desf
            ? <ResumoItem label={desf.labelData} valor={fmtDate(entry.dataDesfecho)} />
            : <ResumoItem label="Data do parto" valor={entry.dataParto ? fmtDate(entry.dataParto) : '—'} />}
        {fora
          ? <ResumoItem label="Gestação na saída" valor={per.dias != null ? `${per.dias} dias` : '—'} nota={mesNaSaida != null ? `${mesNaSaida}º mês` : null} />
          : <ResumoItem label="Período gestacional" valor={per.dias != null ? `${per.dias} dias` : '—'} nota={temParto ? textoDifPrevisao(per.difPrevisao) : null} />}
        {sexagemOpt && <ResumoItem label="Sexagem" valor={sexagemOpt.label} />}
        {potroExistente && <ResumoItem label="Potro" valor={potroExistente.nome} />}
        {/* Fora do haras: a gestação ainda está em andamento, então a
            cobertura e o garanhão continuam corrigíveis. */}
        {fora && onEditarCobertura && !modoPdf && (
          <div style={{ gridColumn:'1 / -1' }}>
            {!editandoCob ? (
              <button onClick={abrirEdicaoCob} style={{ background:'none', border:'none', padding:'2px 0', color:'var(--accent)', textDecoration:'underline', fontSize:12, cursor:'pointer', fontFamily:'var(--sans)' }}>
                Corrigir cobertura ou garanhão
              </button>
            ) : (
              <div>
                <div style={{ ...rotuloSinistro, marginTop:0 }}>Data de cobertura</div>
                <input type="date" value={fCob} max={hoje} onChange={e => setFCob(e.target.value)} aria-label="Data de cobertura" style={campoTexto} />
                <div style={rotuloSinistro}>Garanhão (pai)</div>
                <input value={fPai} onChange={e => setFPai(e.target.value)} placeholder="Nome do garanhão…" aria-label="Garanhão (pai)" style={campoTexto} />
                {erroCob && <div style={{ fontSize:12, color:'#b91c1c', marginTop:8 }}>{erroCob}</div>}
                <div style={{ display:'flex', gap:8, marginTop:12 }}>
                  <button onClick={() => setEditandoCob(false)} style={{ flex:1, padding:'10px', borderRadius:10, border:'1px solid var(--line)', background:'var(--card)', color:'var(--ink-2)', fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:'var(--sans)' }}>Cancelar</button>
                  <button onClick={salvarCob} style={{ flex:1, padding:'10px', borderRadius:10, border:'none', background:'var(--accent)', color:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:'var(--sans)' }}>Salvar</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Acompanhamento gestacional: meses em acordeão e editáveis, como
          na égua gestante. No PDF, só os meses com dados, todos abertos. */}
      <div style={secao}>
        <div style={tituloSecaoHist}>Acompanhamento gestacional</div>
        {!modoPdf ? (
          <AcompanhamentoHistorico entry={entry} onSalvarMes={onSalvarMes} ocultarAlertas={ocultarAlertas} />
        ) : mesesComDados.length === 0 ? (
          <SemAcompanhamento />
        ) : (
          mesesComDados.map(mesNum => (
            <MesHistoricoView key={mesNum} mes={mesNum} dados={acomp[mesNum]} />
          ))
        )}
      </div>

      {/* Aborto / natimorto: suspeita, diagnóstico e observações */}
      {desf && (
        <div style={secao}>
          <div style={tituloSecaoHist}>Registro do {desf.label.toLowerCase()}</div>
          {[['Suspeita', entry.suspeita], ['Diagnóstico', entry.diagnostico], ['Observações', entry.observacoes]]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} style={{ marginBottom:8 }}>
                <div style={rotuloMiniHist}>{k}</div>
                <div style={{ fontSize:13, color:'var(--ink)', whiteSpace:'pre-wrap' }}>{v}</div>
              </div>
            ))}
          {!entry.suspeita && !entry.diagnostico && !entry.observacoes && (
            <div style={{ fontSize:12, color:'var(--ink-3)', fontStyle:'italic' }}>Sem suspeita, diagnóstico ou observações registrados.</div>
          )}
          {podeEditar && !modoPdf && !editando && (
            <button onClick={abrirEdicao} style={{ marginTop:6, background:'none', border:'none', padding:'6px 0', color:'var(--accent)', textDecoration:'underline', fontSize:12, cursor:'pointer', fontFamily:'var(--sans)' }}>
              {entry.diagnostico ? 'Corrigir sinistro' : 'Completar diagnóstico'}
            </button>
          )}
          {podeEditar && !modoPdf && editando && (
            <div style={{ marginTop:6 }}>
              <CamposSinistro
                tipo={fTipo} setTipo={setFTipo} data={fData} setData={setFData}
                suspeita={fSusp} setSuspeita={setFSusp}
                diagnostico={fDiag} setDiagnostico={setFDiag}
                observacoes={fObs} setObservacoes={setFObs}
                dataCobricao={entry.dataCobricao} hoje={hoje}
              />
              {erroEdicao && <div style={{ fontSize:12, color:'#b91c1c', marginTop:8 }}>{erroEdicao}</div>}
              <div style={{ display:'flex', gap:8, marginTop:12 }}>
                <button onClick={() => setEditando(false)} style={{ flex:1, padding:'10px', borderRadius:10, border:'1px solid var(--line)', background:'var(--card)', color:'var(--ink-2)', fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:'var(--sans)' }}>Cancelar</button>
                <button onClick={salvarEdicao} style={{ flex:1, padding:'10px', borderRadius:10, border:'none', background:'var(--accent)', color:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:'var(--sans)' }}>Salvar</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Relatório do parto (no PDF, só se o registro do parto existir) */}
      {temParto && (!modoPdf || partoRel) && (
        <div style={secao}>
          <div style={tituloSecaoHist}>Relatório do parto</div>
          {partoRel
            ? <RelatorioPartoHistorico pt={partoRel} insumos={insumos} />
            : <div style={{ fontSize:12, color:'var(--ink-3)', fontStyle:'italic' }}>O registro deste parto não foi encontrado.</div>}
          {!modoPdf && (potroExistente || partoRel) && (
            <div style={{ display:'flex', gap:8, marginTop:12 }}>
              {potroExistente && (
                <button onClick={abrirPotro} style={{
                  flex:1, padding:'10px 12px', borderRadius:10,
                  background:'var(--card)', border:'1px solid var(--line)', color:'var(--ink)',
                  fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:'var(--sans)',
                  display:'flex', alignItems:'center', justifyContent:'center', gap:6,
                }}>
                  🐴 Ver potro · {potroExistente.nome}
                </button>
              )}
              {partoRel && (
                <button onClick={abrirParto} style={{
                  flex:1, padding:'10px 12px', borderRadius:10,
                  background:'var(--accent)', border:'none', color:'#fff',
                  fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:'var(--sans)',
                  display:'flex', alignItems:'center', justifyContent:'center', gap:6,
                }}>
                  🍼 Abrir registro do parto
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mais observações: anotações livres, feitas depois */}
      <AnotacoesHistorico
        valor={entry.anotacoes || ''}
        onSalvar={modoPdf ? null : onSalvarAnotacoes}
        placeholder={fora ? 'Anotações sobre esta gestação, a saída do haras ou o parto…' : undefined}
      />

      {onPdf && !modoPdf && (
        <button onClick={onPdf} disabled={gerandoPdf} style={{
          width:'100%', marginTop:14, padding:'10px 12px', borderRadius:10,
          border:'1px solid var(--accent)', background:'var(--card)', color:'var(--accent)',
          fontSize:13, fontWeight:700, cursor: gerandoPdf ? 'default' : 'pointer',
          opacity: gerandoPdf ? 0.6 : 1, fontFamily:'var(--sans)',
          display:'flex', alignItems:'center', justifyContent:'center', gap:6,
        }}>
          <Icon name="share" size={14} color="var(--accent)" />
          {gerandoPdf ? 'Gerando PDF…' : 'PDF desta gestação'}
        </button>
      )}

      {desf && !modoPdf && permiteDesfazer && onDesfazer && (
        <div style={{ textAlign:'center', paddingTop:12 }}>
          <button onClick={onDesfazer} style={{ background:'none', border:'none', padding:0, color:'var(--ink-3)', textDecoration:'underline', fontSize:12, cursor:'pointer', fontFamily:'var(--sans)' }}>
            Desfazer este registro de {desf.label.toLowerCase()}
          </button>
        </div>
      )}
      {desf && !modoPdf && !permiteDesfazer && motivoSemDesfazer && (
        <div style={{ fontSize:11, color:'var(--ink-3)', textAlign:'center', paddingTop:12 }}>{motivoSemDesfazer}</div>
      )}
    </div>
  );
}

const SemAcompanhamento = () => (
  <div style={{ fontSize:12, color:'var(--ink-3)', fontStyle:'italic', padding:'4px 0' }}>
    Nenhum dado de acompanhamento foi registrado nesta gestação.
  </div>
);

// Acompanhamento de uma gestação concluída: os mesmos meses em acordeão da
// égua gestante (palpações nos meses 0–2, ultrassom do 3º ao 11º), todos
// fechados, sem "mês atual". Com permissão, cada mês é editável e tem o seu
// "Salvar"; sem ela (proprietário), só os meses com dados.
function AcompanhamentoHistorico({ entry, onSalvarMes = null, ocultarAlertas = false }) {
  const [expandido, setExpandido] = useState(null);
  const acomp = entry?.gestacaoCompleta?.acompanhamento || {};
  const editavel = !!onSalvarMes;
  const meses = editavel ? mesesDoAcompanhamentoHistorico(entry) : mesesComDadosHistorico(entry);
  if (meses.length === 0) return <SemAcompanhamento />;
  const salvar = (mes, dados, sexagem) => {
    const erro = onSalvarMes(mes, dados, sexagem);
    if (erro) window.alert(erro);
  };
  return (
    <div>
      {editavel && (
        <div style={{ fontSize:12, color:'var(--ink-3)', marginBottom:10 }}>
          Toque no mês para ver ou corrigir as medidas.
        </div>
      )}
      {meses.map(mes => {
        const alternar = () => setExpandido(expandido === mes ? null : mes);
        return MESES_PALPACAO.has(mes) ? (
          <MesPalpacoes
            key={mes}
            mes={mes}
            mesAtual={null}
            dados={acomp[mes] || { palpacoes: [] }}
            expandido={expandido === mes}
            temDados={mesTemDados(mes, acomp[mes])}
            readOnly={!editavel}
            onToggle={alternar}
            onSalvar={(dados) => salvar(mes, dados)}
          />
        ) : (
          <MesAcompanhamento
            key={mes}
            mes={mes}
            mesAtual={null}
            dados={acomp[mes] || { ...ACOMP_VAZIO }}
            sexagemAtual={entry?.sexagem || ''}
            expandido={expandido === mes}
            temDados={mesTemDados(mes, acomp[mes])}
            readOnly={!editavel}
            ocultarAlertas={ocultarAlertas}
            onToggle={alternar}
            onSalvar={(dados, sexagem) => salvar(mes, dados, sexagem)}
          />
        );
      })}
    </div>
  );
}

// Relatório do parto (read-only): os mesmos itens da aba Relatório do
// registro do parto, sem a cobrança.
function RelatorioPartoHistorico({ pt, insumos = [] }) {
  const linha = (label, valor, cor) => (
    <div key={label} style={{ display:'flex', justifyContent:'space-between', gap:10, fontSize:12, padding:'3px 0' }}>
      <span style={{ color:'var(--ink-3)' }}>{label}</span>
      <span style={{ color: cor || 'var(--ink)', fontWeight:600, textAlign:'right' }}>{valor}</span>
    </div>
  );
  const subtitulo = (t) => <div style={{ fontSize:11, fontWeight:700, color:'var(--ink-2)', margin:'10px 0 2px' }}>{t}</div>;
  const texto = (label, valor) => (valor ? (
    <div style={{ marginTop:10 }}>
      <div style={rotuloMiniHist}>{label}</div>
      <div style={{ fontSize:13, color:'var(--ink)', whiteSpace:'pre-wrap', lineHeight:1.45 }}>{valor}</div>
    </div>
  ) : null);
  // Só os insumos que ainda existem no cadastro (o nome vem de lá).
  const usados = (pt.insumosUsados || [])
    .map(u => ({ u, ins: insumos.find(i => i.id === u.insumoId) }))
    .filter(x => x.ins)
    .map(({ u, ins }) => `${ins.nome} (${u.qtd} ${ins.unidade || 'un'})`);
  return (
    <div>
      {pt.status === 'em_andamento' && (
        <div style={{ display:'inline-block', fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:6, background:'#fef9c3', color:'#92400e', border:'1px solid #fde68a', marginBottom:6 }}>
          Acompanhamento neonatal em andamento
        </div>
      )}
      {linha('Nascimento', `${fmtDate(pt.data)}${pt.hora ? ` às ${pt.hora}` : ''}`)}
      {subtitulo('Avaliação neonatal')}
      {avaliacaoNeonatal(pt).map(l => linha(l.label, l.valor, l.estado === 'sim' ? '#16a34a' : l.estado === 'nao' ? '#dc2626' : undefined))}
      {subtitulo('Biometria do potro')}
      {linha('Altura', pt.altura ? `${pt.altura} cm` : '—')}
      {linha('Peso', pt.peso ? `${pt.peso} kg` : '—')}
      {texto('Aprumos', pt.obsAprumo)}
      {texto('Observações do parto', pt.obsGerais)}
      {usados.length > 0 && texto('Insumos e procedimentos', usados.join('\n'))}
    </div>
  );
}

// "Mais observações": texto livre guardado no próprio item do histórico.
// Sem permissão de edição (proprietário), só mostra o que houver.
function AnotacoesHistorico({ valor, onSalvar, placeholder = 'Anotações sobre esta gestação, o parto ou o potro…' }) {
  const [texto, setTexto] = useState(valor);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState(null);
  useEffect(() => { setTexto(valor); }, [valor]);
  if (!onSalvar) {
    if (!valor) return null;
    return (
      <div style={{ padding:'12px 0 0' }}>
        <div style={tituloSecaoHist}>Mais observações</div>
        <div style={{ fontSize:13, color:'var(--ink)', whiteSpace:'pre-wrap', lineHeight:1.45 }}>{valor}</div>
      </div>
    );
  }
  const alterado = texto.trim() !== (valor || '').trim();
  const salvar = () => {
    const e = onSalvar(texto);
    if (e) { setErro(e); return; }
    setErro(null);
    setSalvo(true);
    setTimeout(() => setSalvo(false), 2000);
  };
  return (
    <div style={{ padding:'12px 0 0' }}>
      <div style={tituloSecaoHist}>Mais observações</div>
      <textarea
        value={texto}
        onChange={e => { setTexto(e.target.value); setSalvo(false); }}
        rows={3}
        aria-label="Mais observações"
        placeholder={placeholder}
        style={{ ...campoTexto, resize:'vertical', lineHeight:1.45 }}
      />
      {erro && <div style={{ fontSize:12, color:'#b91c1c', marginTop:6 }}>{erro}</div>}
      <button onClick={salvar} disabled={!alterado} style={{
        marginTop:8, width:'100%', padding:'10px', borderRadius:10, border:'none',
        background: salvo ? '#16a34a' : (alterado ? 'var(--accent)' : 'var(--line)'),
        color: salvo || alterado ? '#fff' : 'var(--ink-3)',
        fontSize:13, fontWeight:700, cursor: alterado ? 'pointer' : 'default', fontFamily:'var(--sans)',
      }}>
        {salvo ? '✓ Observações salvas' : 'Salvar observações'}
      </button>
    </div>
  );
}

const ResumoItem = ({ label, valor, nota }) => (
  <div>
    <div style={rotuloMiniHist}>{label}</div>
    <div style={{ fontSize:13, color:'var(--ink)', fontWeight:500 }}>{valor}</div>
    {nota && <div style={{ fontSize:11, color:'var(--ink-3)', marginTop:2 }}>{nota}</div>}
  </div>
);

// Renderiza os dados de UM mês do acompanhamento (read-only). Suporta tanto
// meses de palpação (0-2, dados.palpacoes[]) quanto meses de ultrassom (3-11).
function MesHistoricoView({ mes, dados }) {
  if (!dados) return null;
  const isPalpacao = MESES_PALPACAO.has(mes);
  const linhas = [];
  if (isPalpacao) {
    const paps = Array.isArray(dados.palpacoes) ? dados.palpacoes : [];
    if (paps.length === 0) return null;
    const simNao = (v) => ({ sim: 'Sim', nao: 'Não' }[v] || v);
    paps.forEach((p, idx) => {
      const itens = [];
      if (p.data) itens.push(['Data', fmtDate(p.data)]);
      if (p.tamanhoVesicula) itens.push(['Tamanho da vesícula', p.tamanhoVesicula]);
      if (p.aspectoUterino) itens.push(['Aspecto uterino', p.aspectoUterino]);
      if (p.presencaCL) itens.push(['Presença de CL', simNao(p.presencaCL)]);
      if (p.iniciarProgesterona) itens.push(['Iniciar progesterona', 'Sim']);
      if (p.batimentoCardiaco) itens.push(['Batimento cardíaco', simNao(p.batimentoCardiaco)]);
      if (p.obs) itens.push(['Observações', p.obs]);
      if (itens.length > 0) linhas.push({ subtitulo: `Palpação ${idx + 1}`, itens });
    });
  } else {
    const itens = [];
    const push = (label, val, unidade) => {
      if (val === '' || val == null) return;
      itens.push([label, unidade ? `${val} ${unidade}` : String(val)]);
    };
    push('Líquido amniótico', dados.liquidoAmniotico);
    push('Líquido alantoideano', dados.liquidoAlantoideano);
    // orbitaOcular: campo antigo, guardava só a largura.
    const largura = dados.orbitaLargura || dados.orbitaOcular;
    if (largura || dados.orbitaAltura || dados.orbitaVolume) {
      const partes = [];
      if (largura) partes.push(`L ${largura} mm`);
      if (dados.orbitaAltura) partes.push(`A ${dados.orbitaAltura} mm`);
      if (dados.orbitaVolume) partes.push(`V ${dados.orbitaVolume} cm³`);
      itens.push(['Órbita ocular', partes.join(' · ')]);
    }
    push('Aorta (mm)', dados.aorta);
    push('Freq. cardíaca (bpm)', dados.freqCardiaca);
    push('Biparietal (mm)', dados.biparietal);
    push('JUP (mm)', dados.jup);
    push('Estática fetal', { anterior: 'Apresentação anterior', posterior: 'Apresentação posterior' }[dados.estaticaFetal] || dados.estaticaFetal);
    push('Observações', dados.obs);
    if (itens.length > 0) linhas.push({ subtitulo: null, itens });
  }
  if (linhas.length === 0) return null;
  return (
    <div style={{ background:'var(--soft)', border:'1px solid var(--line)', borderRadius:10, padding:'10px 12px', marginBottom:6 }}>
      <div style={{ fontSize:12, fontWeight:700, color:'var(--ink)', marginBottom:6 }}>{mes}º Mês</div>
      {linhas.map((bloco, i) => (
        <div key={i} style={{ marginTop: i > 0 ? 8 : 0, paddingTop: i > 0 ? 8 : 0, borderTop: i > 0 ? '1px dashed var(--line)' : 'none' }}>
          {bloco.subtitulo && (
            <div style={{ fontSize:11, fontWeight:600, color:'var(--ink-2)', marginBottom:4 }}>{bloco.subtitulo}</div>
          )}
          {bloco.itens.map(([label, val], j) => (
            <div key={j} style={{ display:'flex', justifyContent:'space-between', gap:8, fontSize:12, padding:'2px 0' }}>
              <span style={{ color:'var(--ink-3)' }}>{label}</span>
              <span style={{ color:'var(--ink)', fontWeight:500, textAlign:'right' }}>{val}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ── Aba Alimentação ───────────────────────────────────────────
function AlimentacaoTab({ c, insumos }) {
  const n = c.nutricao || {};
  const racao = insumos.find(i => i.id === n.racaoId);
  const oleoDia = (n.oleoMlManha || 0) + (n.oleoMlTarde || 0) || n.oleoMlDia || 0;
  const suplementos = (n.suplementos || []).map(s => ({
    ...s,
    ins: insumos.find(i => i.id === s.insumoId),
  }));


  return (
    <div style={{ padding:'14px 16px 0' }}>
      <div style={{ background:'var(--card)', border:'1px solid var(--line)', borderRadius:14, padding:'0 14px', marginBottom:14 }}>
        <div style={{ fontSize:12, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', padding:'12px 0 8px' }}>Ração</div>
        {racao ? (
          <>
            <AlimentacaoRow label={racao.nome} value={`${(n.racaoKgManha||0)+(n.racaoKgTarde||0)+(n.racaoKgAlmoco||0)} kg/dia`}
              sub={`Manhã ${n.racaoKgManha||0}kg · Tarde ${n.racaoKgTarde||0}kg${n.comeAlmoco ? ` · Almoço ${n.racaoKgAlmoco||0}kg` : ''}`} />
          </>
        ) : (
          <div style={{ padding:'10px 0', fontSize:13, color:'var(--ink-3)', fontStyle:'italic' }}>Sem ração cadastrada</div>
        )}
      </div>

      {oleoDia > 0 && (
        <div style={{ background:'var(--card)', border:'1px solid var(--line)', borderRadius:14, padding:'0 14px', marginBottom:14 }}>
          <div style={{ fontSize:12, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', padding:'12px 0 8px' }}>Óleo</div>
          <AlimentacaoRow label="Óleo de soja" value={`${oleoDia} ml/dia`}
            sub={`Manhã ${n.oleoMlManha || 0}ml · Tarde ${n.oleoMlTarde || 0}ml`} />
        </div>
      )}

      {suplementos.length > 0 && (
        <div style={{ background:'var(--card)', border:'1px solid var(--line)', borderRadius:14, padding:'0 14px', marginBottom:14 }}>
          <div style={{ fontSize:12, fontWeight:700, color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'0.07em', padding:'12px 0 8px' }}>Suplementos</div>
          {suplementos.map(s => {
            const turnos = [s.manha ? 'Manhã' : '', s.tarde ? 'Tarde' : ''].filter(Boolean).join(' + ') || 'Dia';
            const qtdTrato = s.manha && s.tarde ? `${(s.qtdDia / 2).toFixed(1)}/trato` : `${s.qtdDia}/dia`;
            return (
              <AlimentacaoRow key={s.insumoId} label={s.ins?.nome || s.insumoId}
                value={`${s.qtdDia} ${s.ins?.unidade || 'un'}/dia`}
                sub={`${turnos} · ${qtdTrato}`} />
            );
          })}
        </div>
      )}

      {!racao && oleoDia === 0 && suplementos.length === 0 && (
        <div style={{ textAlign:'center', padding:'30px 20px', color:'var(--ink-3)', fontSize:13, fontStyle:'italic' }}>
          Nenhum plano alimentar cadastrado. Edite o perfil da égua para definir a alimentação.
        </div>
      )}
    </div>
  );
}

// ── Aba Acompanhamento ────────────────────────────────────────
function AcompanhamentoTab({ c, updateCavalo, mesAtual, addAviso, addAtividade, currentUser }) {
  const [expandido, setExpandido] = useState(mesAtual);
  const g = c.gestacao || {};
  const acomp = g.acompanhamento || {};
  const readOnly = !updateCavalo;
  // Proprietário vê as medidas, sem as classificações/alertas (controle veterinário).
  const ocultarAlertas = currentUser?.role === 'proprietario';

  const salvarMes = (mes, dados, sexagem) => {
    if (readOnly) return;
    const novoAcomp = { ...acomp, [mes]: dados };
    const novaGestacao = { ...g, acompanhamento: novoAcomp };
    if (mes === 4 && sexagem !== undefined) novaGestacao.sexagem = sexagem;
    updateCavalo(c.id, { gestacao: novaGestacao });
    if (addAtividade) {
      const agora = new Date();
      const hora = agora.toTimeString().slice(0, 5);
      const data = agora.toLocaleDateString('sv-SE');
      const mesRef = agora.getFullYear() + '-' + String(agora.getMonth() + 1).padStart(2, '0');
      addAtividade({
        id: 'at_' + Date.now(), tipo: 'gestacao',
        cavaloId: c.id,
        usuario: currentUser?.nome || 'Usuário',
        texto: `Feito acompanhamento gestacional de ${c.nome}`,
        data, hora, mes: mesRef,
      });
    }
  };

  const temDados = (mes) => {
    const d = acomp[mes];
    if (!d) return false;
    // Meses de palpação usam { palpacoes: [...] }
    if (MESES_PALPACAO.has(mes)) return Array.isArray(d.palpacoes) && d.palpacoes.length > 0;
    return Object.values(d).some(v => v && v !== '');
  };

  return (
    <div style={{ padding:'14px 16px 0' }}>
      <div style={{ fontSize:12, color:'var(--ink-3)', marginBottom:14 }}>
        Acompanhamento mensal da gestação. Mês atual estimado: <strong>Mês {mesAtual}</strong>.
      </div>

      {Array.from({ length:12 }, (_, i) => i).map(mes => (
        MESES_PALPACAO.has(mes) ? (
          <MesPalpacoes
            key={mes}
            mes={mes}
            mesAtual={mesAtual}
            dados={acomp[mes] || { palpacoes: [] }}
            expandido={expandido === mes}
            temDados={temDados(mes)}
            readOnly={readOnly}
            onToggle={() => setExpandido(expandido === mes ? null : mes)}
            onSalvar={(dados) => salvarMes(mes, dados)}
          />
        ) : (
          <MesAcompanhamento
            key={mes}
            mes={mes}
            mesAtual={mesAtual}
            dados={acomp[mes] || { ...ACOMP_VAZIO }}
            sexagemAtual={g.sexagem || ''}
            expandido={expandido === mes}
            temDados={temDados(mes)}
            readOnly={readOnly}
            ocultarAlertas={ocultarAlertas}
            onToggle={() => setExpandido(expandido === mes ? null : mes)}
            onSalvar={(dados, sexagem) => salvarMes(mes, dados, sexagem)}
          />
        )
      ))}
    </div>
  );
}

function MesAcompanhamento({ mes, mesAtual, dados, sexagemAtual, expandido, temDados, onToggle, onSalvar, readOnly = false, ocultarAlertas = false }) {
  const [form, setForm] = useState(() => {
    const base = { ...ACOMP_VAZIO, ...dados };
    // Backward compat: até o refactor, o campo era só "orbitaOcular" e
    // guardava a LARGURA. Se dados antigos tiverem esse campo e não houver
    // orbitaLargura, migra pra não perder as medições registradas.
    if (base.orbitaOcular && (base.orbitaLargura === '' || base.orbitaLargura == null)) {
      base.orbitaLargura = base.orbitaOcular;
    }
    return base;
  });
  const [sexagem, setSexagem] = useState(sexagemAtual);
  const [estaticaFetal, setEstaticaFetal] = useState(dados?.estaticaFetal || '');
  const [saved, setSaved] = useState(false);
  const isAtual = mes === mesAtual;
  const is4 = mes === 4;
  const isEstaticaFetal = mes >= MES_ESTATICA_FETAL;
  const camposDoMes = camposUltraDoMes(mes);

  const handleSalvar = () => {
    const finalForm = isEstaticaFetal ? { ...form, estaticaFetal } : form;
    onSalvar(finalForm, is4 ? sexagem : undefined);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const inputStyle = {
    width:'100%', boxSizing:'border-box', padding:'9px 11px', borderRadius:9,
    border:'1px solid var(--line)', background:'var(--bg)',
    fontSize:13, color:'var(--ink)', fontFamily:'var(--sans)', outline:'none',
  };

  // ocultarAlertas (proprietário): sem chips, destaques e textos de
  // classificação — só os valores medidos.
  const isPosterior = !ocultarAlertas && estaticaFetal === 'posterior';
  const fcStatus = ocultarAlertas ? null : _classificarFc(mes, form.freqCardiaca);
  const ofClasse = ocultarAlertas ? null : _classificarOf(mes, form);
  const aortaStatus = ocultarAlertas ? null : _classificarAorta(mes, form.aorta);
  const bpStatus = ocultarAlertas ? null : _classificarBiparietal(mes, form.biparietal);
  const jupStatus = ocultarAlertas ? null : _classificarJup(mes, form.jup);

  // Auto-preenche o volume ao editar altura/largura. Se o usuário digitar
  // volume manualmente, ele vai ser sobrescrito no próximo edit de a/l —
  // aceito o compromisso pra não complicar com "modo manual vs auto".
  useEffect(() => {
    const vol = calcularVolumeOrbita(form.orbitaAltura, form.orbitaLargura);
    if (vol == null) return;
    const volStr = String(vol);
    if (String(form.orbitaVolume ?? '') === volStr) return;
    setForm(f => ({ ...f, orbitaVolume: volStr }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.orbitaAltura, form.orbitaLargura]);

  return (
    <div style={{ marginBottom:8, background:'var(--card)', border:`1px solid ${isAtual ? 'var(--accent)' : 'var(--line)'}`, borderRadius:12, overflow:'hidden' }}>
      <button onClick={onToggle} style={{
        width:'100%', padding:'12px 14px', border:'none', background: isAtual ? 'var(--accent-soft)' : 'transparent',
        cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'space-between', fontFamily:'var(--sans)',
      }}>
        <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
          <span style={{ fontSize:14, fontWeight:700, color: isAtual ? 'var(--accent)' : 'var(--ink)' }}>
            {mes}º Mês
          </span>
          {isAtual && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'var(--accent)', color:'#fff' }}>Atual</span>}
          {is4 && <span style={{ fontSize:10, fontWeight:600, padding:'2px 7px', borderRadius:6, background:'#f0fdf4', color:'#16a34a', border:'1px solid #bbf7d0' }}>Sexagem</span>}
          {isPosterior && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#fee2e2', color:'#b91c1c', border:'1px solid #fca5a5' }}>⚠ POSTERIOR</span>}
          {/* Chips por parâmetro — uma cor pra cada. Críticos ficam sempre vermelhos. */}
          {fcStatus === 'alta' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#fce7f3', color:'#be185d', border:'1px solid #f9a8d4' }}>FC ↑</span>}
          {fcStatus === 'baixa' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#fce7f3', color:'#be185d', border:'1px solid #f9a8d4' }}>FC ↓</span>}
          {ofClasse?.classe === 'alta' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#ede9fe', color:'#6d28d9', border:'1px solid #c4b5fd' }}>OF ↑</span>}
          {ofClasse?.classe === 'baixa' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#ede9fe', color:'#6d28d9', border:'1px solid #c4b5fd' }}>OF ↓</span>}
          {ofClasse?.classe === 'critico' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#fee2e2', color:'#7f1d1d', border:'1px solid #fca5a5' }}>⚠ OF ↓↓</span>}
          {aortaStatus === 'alta' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#ccfbf1', color:'#0f766e', border:'1px solid #5eead4' }}>AF ↑</span>}
          {aortaStatus === 'baixa' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#ccfbf1', color:'#0f766e', border:'1px solid #5eead4' }}>AF ↓</span>}
          {aortaStatus === 'critico' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#fee2e2', color:'#7f1d1d', border:'1px solid #fca5a5' }}>⚠ AF ↓↓</span>}
          {bpStatus === 'alta' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#fef3c7', color:'#b45309', border:'1px solid #fcd34d' }}>BP ↑</span>}
          {bpStatus === 'baixa' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#fef3c7', color:'#b45309', border:'1px solid #fcd34d' }}>BP ↓</span>}
          {bpStatus === 'critico' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#fee2e2', color:'#7f1d1d', border:'1px solid #fca5a5' }}>⚠ BP ↓↓</span>}
          {jupStatus === 'placentite' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#e0f2fe', color:'#0369a1', border:'1px solid #7dd3fc' }}>JUP ↑</span>}
          {jupStatus === 'insuficiencia' && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'#e0f2fe', color:'#0369a1', border:'1px solid #7dd3fc' }}>JUP ↓</span>}
          {temDados && !expandido && <span style={{ fontSize:10, color:'var(--ink-3)' }}>✓ preenchido</span>}
        </div>
        <Icon name={expandido ? 'chevron-down' : 'chevron-right'} size={14} color="var(--ink-3)" />
      </button>

      {expandido && (
        <div style={{ padding:'0 14px 14px' }}>
          {/* Sexagem no 4º mês */}
          {is4 && (
            <div style={{ marginBottom:14, padding:'12px', background:'#f0fdf4', borderRadius:10, border:'1px solid #bbf7d0' }}>
              <div style={{ fontSize:11, fontWeight:700, color:'#16a34a', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8 }}>Sexagem</div>
              <div style={{ display:'flex', gap:6 }}>
                <button onClick={() => setSexagem('')} style={{
                  flex:1, padding:'8px 4px', borderRadius:8, cursor:'pointer', fontFamily:'var(--sans)',
                  border:`1px solid ${!sexagem ? '#6b7280' : 'var(--line)'}`,
                  background: !sexagem ? '#f3f4f6' : 'var(--bg)',
                  color: !sexagem ? '#374151' : 'var(--ink-3)', fontSize:11, fontWeight: !sexagem ? 700 : 400,
                }}>—</button>
                {SEXAGEM_OPTIONS.map(opt => (
                  <button key={opt.value} onClick={() => setSexagem(opt.value)} style={{
                    flex:1, padding:'8px 4px', borderRadius:8, cursor:'pointer', fontFamily:'var(--sans)',
                    border:`1px solid ${sexagem===opt.value ? opt.color : 'var(--line)'}`,
                    background: sexagem===opt.value ? opt.bg : 'var(--bg)',
                    color: sexagem===opt.value ? opt.color : 'var(--ink-3)', fontSize:11, fontWeight: sexagem===opt.value ? 700 : 400,
                  }}>{opt.label}</button>
                ))}
              </div>
            </div>
          )}

          {/* Estática Fetal (a partir do 8º mês) */}
          {isEstaticaFetal && (
            <div style={{ marginBottom:14, padding:'12px', background: isPosterior ? '#fef2f2' : '#f0f9ff', borderRadius:10, border: `1px solid ${isPosterior ? '#fca5a5' : '#bae6fd'}` }}>
              <div style={{ fontSize:11, fontWeight:700, color: isPosterior ? '#b91c1c' : '#0c4a6e', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:8 }}>Estática Fetal</div>
              <div style={{ display:'flex', gap:6 }}>
                {[
                  { value: '', label: '—', cor: '#6b7280', bg: '#f3f4f6' },
                  { value: 'anterior', label: 'Apresentação Anterior', cor: '#0284c7', bg: '#e0f2fe' },
                  { value: 'posterior', label: 'Apresentação Posterior', cor: '#dc2626', bg: '#fee2e2' },
                ].map(opt => (
                  <button key={opt.value || 'vazio'} onClick={() => setEstaticaFetal(opt.value)} style={{
                    flex:1, padding:'8px 6px', borderRadius:8, cursor:'pointer', fontFamily:'var(--sans)',
                    border:`1px solid ${estaticaFetal===opt.value ? opt.cor : 'var(--line)'}`,
                    background: estaticaFetal===opt.value ? opt.bg : 'var(--bg)',
                    color: estaticaFetal===opt.value ? opt.cor : 'var(--ink-3)',
                    fontSize:11, fontWeight: estaticaFetal===opt.value ? 700 : 500, lineHeight: 1.3,
                  }}>{opt.label}</button>
                ))}
              </div>
              {isPosterior && (
                <div style={{ marginTop:8, fontSize:11, color:'#b91c1c', display:'flex', alignItems:'center', gap:6 }}>
                  ⚠ Feto em apresentação posterior — dispara alerta na ficha da égua e na lista de gestantes.
                </div>
              )}
            </div>
          )}

          {/* Campos clínicos */}
          {camposDoMes.map(campo => {
            if (campo.tipo === 'skip') return null;
            const ehJup = campo.key === 'jup';
            const refJup = ehJup ? _refJupPorMes(mes) : null;
            const classe = !ocultarAlertas && ehJup && form.jup !== '' && form.jup != null
              ? _classificarJup(mes, form.jup) : null;
            const corClasse = classe === 'insuficiencia' ? '#b45309'
              : classe === 'placentite' ? '#be123c'
              : classe === 'normal' ? '#15803d' : null;
            const labelClasse = classe === 'insuficiencia' ? 'Insuficiente (< ' + refJup.min.toFixed(1) + ')'
              : classe === 'placentite' ? 'Placentite (> ' + refJup.max.toFixed(1) + ')'
              : classe === 'normal' ? 'Dentro do esperado' : null;

            const ehFc = campo.key === 'freqCardiaca';
            const refFc = ehFc ? _refFcPorMes(mes) : null;
            const fcClasse = ehFc && !ocultarAlertas ? _classificarFc(mes, form.freqCardiaca) : null;
            const fcAlterada = fcClasse === 'alta' || fcClasse === 'baixa';
            const fcInputStyle = fcAlterada
              ? { ...inputStyle, background:'#fef2f2', border:'1px solid #fca5a5', color:'#7f1d1d' }
              : inputStyle;

            const ehAorta = campo.key === 'aorta';
            const refAorta = ehAorta ? _refAortaPorMes(mes) : null;
            const aortaClasse = ehAorta && !ocultarAlertas ? _classificarAorta(mes, form.aorta) : null;
            const aortaAlterada = aortaClasse && aortaClasse !== 'normal';
            const aortaInputStyle = aortaAlterada
              ? { ...inputStyle, background: aortaClasse === 'critico' ? '#fee2e2' : '#fef2f2', border:'1px solid #fca5a5', color:'#7f1d1d' }
              : inputStyle;

            const ehBp = campo.key === 'biparietal';
            const refBp = ehBp ? _refBiparietalPorMes(mes) : null;
            const bpClasse = ehBp && !ocultarAlertas ? _classificarBiparietal(mes, form.biparietal) : null;
            const bpAlterada = bpClasse && bpClasse !== 'normal';
            const bpInputStyle = bpAlterada
              ? { ...inputStyle, background: bpClasse === 'critico' ? '#fee2e2' : '#fef2f2', border:'1px solid #fca5a5', color:'#7f1d1d' }
              : inputStyle;

            // Campos da órbita — Volume tem prioridade. Destaca sutil no
            // input que a classificação está aplicando (usually o volume
            // se estiver preenchido, senão a largura).
            const ehOf = campo.key === 'orbitaAltura' || campo.key === 'orbitaLargura' || campo.key === 'orbitaVolume';
            const ofClasseAtiva = ofClasse?.classe === 'alta' || ofClasse?.classe === 'baixa' || ofClasse?.classe === 'critico';
            const ofDestaqueEste = ehOf && ofClasseAtiva && (
              (ofClasse.tipo === 'volume' && campo.key === 'orbitaVolume') ||
              (ofClasse.tipo === 'largura' && campo.key === 'orbitaLargura')
            );
            const ofInputStyle = ofDestaqueEste
              ? { ...inputStyle, background: ofClasse.classe === 'critico' ? '#fee2e2' : '#fef2f2', border:'1px solid #fca5a5', color:'#7f1d1d' }
              : inputStyle;

            // Grupo Órbita ocular — 3 medidas em uma linha
            if (campo.tipo === 'group-orbita') {
              const ofInputStyleFor = (key) => {
                const destaqueEste = ofClasseAtiva && (
                  (ofClasse.tipo === 'volume' && key === 'orbitaVolume') ||
                  (ofClasse.tipo === 'largura' && key === 'orbitaLargura')
                );
                return destaqueEste
                  ? { ...inputStyle, background: ofClasse.classe === 'critico' ? '#fee2e2' : '#fef2f2', border:'1px solid #fca5a5', color:'#7f1d1d' }
                  : inputStyle;
              };
              return (
                <div key={campo.key} style={{ marginBottom:10 }}>
                  <div style={{ fontSize:11, fontWeight:600, color:'var(--ink-3)', marginBottom:6 }}>Órbita ocular</div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:6 }}>
                    <div>
                      <div style={{ fontSize:10, color:'var(--ink-3)', marginBottom:3 }}>Largura (mm)</div>
                      <input type="number" value={form.orbitaLargura || ''} onChange={e => setForm(f => ({...f, orbitaLargura: e.target.value}))} style={ofInputStyleFor('orbitaLargura')} />
                    </div>
                    <div>
                      <div style={{ fontSize:10, color:'var(--ink-3)', marginBottom:3 }}>Altura (mm)</div>
                      <input type="number" value={form.orbitaAltura || ''} onChange={e => setForm(f => ({...f, orbitaAltura: e.target.value}))} style={inputStyle} />
                    </div>
                    <div>
                      <div style={{ fontSize:10, color:'var(--ink-3)', marginBottom:3 }}>Volume (cm³)</div>
                      <input type="number" value={form.orbitaVolume || ''} onChange={e => setForm(f => ({...f, orbitaVolume: e.target.value}))} style={ofInputStyleFor('orbitaVolume')} />
                    </div>
                  </div>
                  {ofClasse && (
                    <div style={{ marginTop:4, fontSize:10, color: ofClasseAtiva ? (ofClasse.classe === 'critico' ? '#7f1d1d' : '#b91c1c') : 'var(--ink-3)', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                      {ofClasse.classe === 'alta' && <span>Órbita fetal acima da medida esperada (ref. {ofClasse.ref.min === ofClasse.ref.max ? ofClasse.ref.min : `${ofClasse.ref.min}–${ofClasse.ref.max}`} {ofClasse.unidade})</span>}
                      {ofClasse.classe === 'baixa' && <span>Órbita fetal abaixo da medida esperada (ref. {ofClasse.ref.min === ofClasse.ref.max ? ofClasse.ref.min : `${ofClasse.ref.min}–${ofClasse.ref.max}`} {ofClasse.unidade})</span>}
                      {ofClasse.classe === 'critico' && <span>⚠ Órbita fetal muito abaixo do esperado — restrição de crescimento intrauterino</span>}
                      {ofClasse.classe === 'normal' && <span>Dentro da faixa esperada ({ofClasse.ref.min === ofClasse.ref.max ? ofClasse.ref.min : `${ofClasse.ref.min}–${ofClasse.ref.max}`} {ofClasse.unidade}) · usando {ofClasse.tipo}</span>}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div key={campo.key} style={{ marginBottom:10 }}>
                <div style={{ fontSize:11, fontWeight:600, color:'var(--ink-3)', marginBottom:4 }}>{campo.label}</div>
                {campo.tipo === 'textarea' ? (
                  <textarea
                    value={form[campo.key] || ''}
                    onChange={e => setForm(f => ({...f, [campo.key]: e.target.value}))}
                    placeholder="Observações…"
                    style={{ ...inputStyle, minHeight:55, resize:'vertical', lineHeight:1.5 }}
                  />
                ) : (
                  <input
                    type={campo.tipo}
                    value={form[campo.key] || ''}
                    onChange={e => setForm(f => ({...f, [campo.key]: e.target.value}))}
                    style={ehFc ? fcInputStyle : (ehAorta ? aortaInputStyle : (ehBp ? bpInputStyle : inputStyle))}
                  />
                )}
                {ehJup && refJup && (
                  <div style={{ marginTop:4, fontSize:10, color:'var(--ink-3)', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                    <span>Referência ({mes}º mês): {refJup.min.toFixed(1)} – {refJup.max.toFixed(1)} mm</span>
                    {classe && corClasse && (
                      <span style={{ fontSize:10, fontWeight:700, padding:'2px 6px', borderRadius:5, color:'#fff', background:corClasse }}>
                        {labelClasse}
                      </span>
                    )}
                  </div>
                )}
                {ehFc && refFc && (
                  <div style={{ marginTop:4, fontSize:10, color: fcAlterada ? '#b91c1c' : 'var(--ink-3)', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                    {fcClasse === 'alta' && <span>Frequência cardíaca acima do esperado ({refFc.min}–{refFc.max} bpm)</span>}
                    {fcClasse === 'baixa' && <span>Frequência cardíaca abaixo do esperado ({refFc.min}–{refFc.max} bpm)</span>}
                    {(!fcClasse || fcClasse === 'normal') && <span>Referência ({mes}º mês): {refFc.min}–{refFc.max} bpm</span>}
                  </div>
                )}
                {ehAorta && refAorta && (
                  <div style={{ marginTop:4, fontSize:10, color: aortaAlterada ? (aortaClasse === 'critico' ? '#7f1d1d' : '#b91c1c') : 'var(--ink-3)', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                    {aortaClasse === 'alta' && <span>Aorta fetal acima do esperado (ref. {refAorta} mm)</span>}
                    {aortaClasse === 'baixa' && <span>Aorta fetal abaixo do esperado (ref. {refAorta} mm)</span>}
                    {aortaClasse === 'critico' && <span>⚠ Aorta fetal muito abaixo do esperado — restrição de crescimento intrauterino</span>}
                    {(!aortaClasse || aortaClasse === 'normal') && <span>Referência ({mes}º mês): {refAorta} mm</span>}
                  </div>
                )}
                {ehBp && refBp && (
                  <div style={{ marginTop:4, fontSize:10, color: bpAlterada ? (bpClasse === 'critico' ? '#7f1d1d' : '#b91c1c') : 'var(--ink-3)', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                    {bpClasse === 'alta' && <span>Espaço biparietal acima do esperado (ref. {refBp} mm)</span>}
                    {bpClasse === 'baixa' && <span>Espaço biparietal abaixo do esperado (ref. {refBp} mm)</span>}
                    {bpClasse === 'critico' && <span>⚠ Espaço biparietal muito abaixo do esperado — restrição de crescimento intrauterino</span>}
                    {(!bpClasse || bpClasse === 'normal') && <span>Referência ({mes}º mês): {refBp} mm</span>}
                  </div>
                )}
                {/* Peso sugerido do nascimento — só no 11º mês, embaixo da aorta */}
                {ehAorta && mes === 11 && (() => {
                  const peso = pesoSugeridoNascimento(form.aorta);
                  if (peso == null) return null;
                  return (
                    <div style={{ marginTop:8, padding:'10px 12px', background:'#eff6ff', border:'1px solid #bfdbfe', borderRadius:9, display:'flex', alignItems:'center', gap:10 }}>
                      <span style={{ fontSize:18 }}>⚖️</span>
                      <div style={{ flex:1 }}>
                        <div style={{ fontSize:10, fontWeight:700, color:'#1d4ed8', textTransform:'uppercase', letterSpacing:'0.06em' }}>Peso sugerido de nascimento</div>
                        <div style={{ fontSize:16, fontWeight:700, color:'#1e3a8a', fontFamily:'var(--serif)', marginTop:1 }}>{peso.toFixed(2).replace('.', ',')} kg</div>
                      </div>
                    </div>
                  );
                })()}
                {/* Hint sob o campo Volume — mostra sempre ali quando OF tem
                    classificação com volume prioritário. Se só largura tem
                    valor, o hint vai embaixo do input de largura. */}
                {ehOf && ofClasse && (
                  (ofClasse.tipo === 'volume' && campo.key === 'orbitaVolume') ||
                  (ofClasse.tipo === 'largura' && campo.key === 'orbitaLargura')
                ) && (
                  <div style={{ marginTop:4, fontSize:10, color: ofClasseAtiva ? (ofClasse.classe === 'critico' ? '#7f1d1d' : '#b91c1c') : 'var(--ink-3)', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                    {ofClasse.classe === 'alta' && <span>Órbita fetal acima da medida esperada (ref. {ofClasse.ref.min === ofClasse.ref.max ? ofClasse.ref.min : `${ofClasse.ref.min}–${ofClasse.ref.max}`} {ofClasse.unidade})</span>}
                    {ofClasse.classe === 'baixa' && <span>Órbita fetal abaixo da medida esperada (ref. {ofClasse.ref.min === ofClasse.ref.max ? ofClasse.ref.min : `${ofClasse.ref.min}–${ofClasse.ref.max}`} {ofClasse.unidade})</span>}
                    {ofClasse.classe === 'critico' && <span>⚠ Órbita fetal muito abaixo do esperado — restrição de crescimento intrauterino</span>}
                    {ofClasse.classe === 'normal' && <span>Dentro da faixa esperada ({ofClasse.ref.min === ofClasse.ref.max ? ofClasse.ref.min : `${ofClasse.ref.min}–${ofClasse.ref.max}`} {ofClasse.unidade})</span>}
                  </div>
                )}
              </div>
            );
          })}

          {!readOnly && (
            <button onClick={handleSalvar} style={{
              width:'100%', padding:'10px', borderRadius:10, border:'none',
              background: saved ? '#16a34a' : 'var(--accent)',
              color:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:'var(--sans)',
              transition:'background 0.2s',
            }}>
              {saved ? '✓ Salvo!' : `Salvar ${mes}º mês`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Componente pros meses 0-2, que aceitam MÚLTIPLAS palpações.
// Estrutura: dados = { palpacoes: [ { data, ...campos }, ... ] }
function MesPalpacoes({ mes, mesAtual, dados, expandido, temDados, onToggle, onSalvar, readOnly = false }) {
  const [palpacoes, setPalpacoes] = useState(() => {
    const p = dados?.palpacoes;
    return Array.isArray(p) && p.length > 0 ? p.map(x => ({ ...PALPACAO_VAZIA, ...x })) : [{ ...PALPACAO_VAZIA, data: '' }];
  });
  const [saved, setSaved] = useState(false);
  const isAtual = mes === mesAtual;

  const inputStyle = {
    width:'100%', boxSizing:'border-box', padding:'9px 11px', borderRadius:9,
    border:'1px solid var(--line)', background:'var(--bg)',
    fontSize:13, color:'var(--ink)', fontFamily:'var(--sans)', outline:'none',
  };

  const updatePalpacao = (idx, key, valor) => {
    setPalpacoes(prev => prev.map((p, i) => i === idx ? { ...p, [key]: valor } : p));
  };
  const removerPalpacao = (idx) => {
    setPalpacoes(prev => prev.length > 1 ? prev.filter((_, i) => i !== idx) : [{ ...PALPACAO_VAZIA }]);
  };
  const adicionarPalpacao = () => {
    setPalpacoes(prev => [...prev, { ...PALPACAO_VAZIA }]);
  };

  const handleSalvar = () => {
    // Filtra palpações vazias antes de salvar
    const naoVazias = palpacoes.filter(p =>
      p.data || p.tamanhoVesicula || p.aspectoUterino || p.presencaCL ||
      p.iniciarProgesterona || p.batimentoCardiaco || p.obs
    );
    onSalvar({ palpacoes: naoVazias });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  return (
    <div style={{ marginBottom:8, background:'var(--card)', border:`1px solid ${isAtual ? 'var(--accent)' : 'var(--line)'}`, borderRadius:12, overflow:'hidden' }}>
      <button onClick={onToggle} style={{
        width:'100%', padding:'12px 14px', border:'none', background: isAtual ? 'var(--accent-soft)' : 'transparent',
        cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'space-between', fontFamily:'var(--sans)',
      }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <span style={{ fontSize:14, fontWeight:700, color: isAtual ? 'var(--accent)' : 'var(--ink)' }}>
            {mes}º Mês
          </span>
          {isAtual && <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:6, background:'var(--accent)', color:'#fff' }}>Atual</span>}
          {temDados && !expandido && <span style={{ fontSize:10, color:'var(--ink-3)' }}>✓ {(dados?.palpacoes || []).length} registro(s)</span>}
        </div>
        <Icon name={expandido ? 'chevron-down' : 'chevron-right'} size={14} color="var(--ink-3)" />
      </button>

      {expandido && (
        <div style={{ padding:'0 14px 14px' }}>
          {palpacoes.map((p, idx) => (
            <div key={idx} style={{
              marginBottom:12, padding:'12px', borderRadius:10,
              background:'var(--bg)', border:'1px solid var(--line)',
            }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
                <span style={{ fontSize:11, fontWeight:700, color:'var(--ink-2)', textTransform:'uppercase', letterSpacing:'0.05em' }}>Palpação #{idx + 1}</span>
                {palpacoes.length > 1 && (
                  <button onClick={() => removerPalpacao(idx)} style={{
                    background:'transparent', color:'#dc2626', border:'1px solid #fca5a5',
                    borderRadius:6, padding:'2px 8px', fontSize:11, fontWeight:600, cursor:'pointer', fontFamily:'var(--sans)',
                  }}>Remover</button>
                )}
              </div>
              {/* Data */}
              <div style={{ marginBottom:10 }}>
                <div style={{ fontSize:11, fontWeight:600, color:'var(--ink-3)', marginBottom:4 }}>Data</div>
                <input type="date" value={p.data || ''} onChange={e => updatePalpacao(idx, 'data', e.target.value)} style={inputStyle} />
              </div>
              {/* Campos da palpação */}
              {CAMPOS_PALPACAO.map(campo => (
                <div key={campo.key} style={{ marginBottom:10 }}>
                  <div style={{ fontSize:11, fontWeight:600, color:'var(--ink-3)', marginBottom:4 }}>{campo.label}</div>
                  {campo.tipo === 'textarea' ? (
                    <textarea value={p[campo.key] || ''} onChange={e => updatePalpacao(idx, campo.key, e.target.value)}
                      placeholder="Observações…" style={{ ...inputStyle, minHeight:55, resize:'vertical', lineHeight:1.5 }} />
                  ) : campo.tipo === 'simnao' ? (
                    <div style={{ display:'flex', gap:6 }}>
                      {[
                        { v: '', l: '—' },
                        { v: 'sim', l: 'Sim' },
                        { v: 'nao', l: 'Não' },
                      ].map(opt => {
                        const sel = (p[campo.key] || '') === opt.v;
                        return (
                          <button key={opt.v || 'vazio'} onClick={() => updatePalpacao(idx, campo.key, opt.v)} style={{
                            flex:1, padding:'8px 4px', borderRadius:8, cursor:'pointer', fontFamily:'var(--sans)',
                            border:`1px solid ${sel ? 'var(--accent)' : 'var(--line)'}`,
                            background: sel ? 'var(--accent-soft)' : 'var(--card)',
                            color: sel ? 'var(--accent)' : 'var(--ink-3)',
                            fontSize:12, fontWeight: sel ? 700 : 500,
                          }}>{opt.l}</button>
                        );
                      })}
                    </div>
                  ) : campo.tipo === 'check' ? (
                    <label style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 11px', background:'var(--card)', border:'1px solid var(--line)', borderRadius:9, cursor:'pointer' }}>
                      <input type="checkbox" checked={!!p[campo.key]} onChange={e => updatePalpacao(idx, campo.key, e.target.checked)} style={{ width:18, height:18, accentColor:'var(--accent)' }} />
                      <span style={{ fontSize:13, color:'var(--ink)' }}>Marcar</span>
                    </label>
                  ) : (
                    <input type={campo.tipo} value={p[campo.key] || ''} onChange={e => updatePalpacao(idx, campo.key, e.target.value)} style={inputStyle} />
                  )}
                </div>
              ))}
            </div>
          ))}

          {!readOnly && (
            <button onClick={adicionarPalpacao} style={{
              width:'100%', padding:'10px', borderRadius:10, border:'1px dashed var(--accent)',
              background:'var(--accent-soft)', color:'var(--accent)',
              fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:'var(--sans)', marginBottom:10,
            }}>+ Adicionar palpação</button>
          )}

          {!readOnly && (
            <button onClick={handleSalvar} style={{
              width:'100%', padding:'10px', borderRadius:10, border:'none',
              background: saved ? '#16a34a' : 'var(--accent)',
              color:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:'var(--sans)',
              transition:'background 0.2s',
            }}>
              {saved ? '✓ Salvo!' : `Salvar ${mes}º mês`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Aba: Vacinação / Vermifugação da égua gestante
// Reutiliza calcAgendaVac / calcAgendaVerm (definidos em veterinaria.jsx)
// e filtra pra ESTE cavalo específico. "Aplicar" chama a mesma pipeline
// da Vacinação/Vermifugação padrão — cobrança via addRegistro.
// ─────────────────────────────────────────────────────────────
function VacinacaoVermifugacaoTab({
  cavalo, protocolosVacinacao, vacinacoesAnimais, upsertVacinacaoAnimal,
  protocolosVermifugacao, vermifugacoesAnimais, addVermifugacaoAnimal,
  insumos = [], addRegistro, addAtividade, currentUser,
}) {
  const hojeStr = new Date().toLocaleDateString('sv-SE');
  // Esta aba é do período GESTACIONAL — só mostra doses relevantes à gestação
  // atual. Ignora vacinas antigas (ex.: protocolo de potro aplicado em 2017
  // quando esta hoje-égua era potra) que só poluem a lista.
  const inicioGestacao = cavalo.gestacao?.dataCobricao || null;
  const filtrarPorGestacao = (item) => {
    if (!inicioGestacao) return true;
    if (item.feito) {
      const dataFeita = (item.feitoEm || '').slice(0, 10) || item.dataPrevista;
      return !!dataFeita && dataFeita >= inicioGestacao;
    }
    return item.dataPrevista && item.dataPrevista >= inicioGestacao;
  };

  // Agenda de vacinas pra este cavalo (inclui feitas — calcAgendaVac já emite)
  const agendaVacFull = useMemo(
    () => calcAgendaVac(protocolosVacinacao || [], [cavalo], vacinacoesAnimais || []),
    [protocolosVacinacao, cavalo, vacinacoesAnimais]
  );
  const agendaVac = useMemo(
    () => agendaVacFull
      .filter(i => i.cavaloId === cavalo.id && filtrarPorGestacao(i))
      .map(i => ({ ...i, tipo: 'vac' })),
    [agendaVacFull, cavalo.id, inicioGestacao]
  );

  // Vermifugações pendentes (calcAgendaVerm só emite pendentes)
  const agendaVermFull = useMemo(
    () => calcAgendaVerm(protocolosVermifugacao || [], [cavalo], vermifugacoesAnimais || []),
    [protocolosVermifugacao, cavalo, vermifugacoesAnimais]
  );
  const agendaVerm = useMemo(
    () => agendaVermFull
      .filter(i => i.cavaloId === cavalo.id && filtrarPorGestacao(i))
      .map(i => ({ ...i, tipo: 'verm' })),
    [agendaVermFull, cavalo.id, inicioGestacao]
  );

  // Vermifugações realizadas — calcAgendaVerm não devolve feitas, então
  // resolvemos direto da tabela e reconstruímos os campos que LinhaAgenda usa.
  const vermFeitas = useMemo(() => {
    return (vermifugacoesAnimais || [])
      .filter(v => v.cavaloId === cavalo.id && !v.cancelado && !v.reagendadoPara)
      .filter(v => !inicioGestacao || (v.dataRealizacao || '') >= inicioGestacao)
      .map(v => {
        const prot = (protocolosVermifugacao || []).find(p => p.id === v.protocoloId);
        const etapa = prot && v.etapaIdx != null ? (prot.etapas || [])[v.etapaIdx] : null;
        return {
          key: `verm_feita_${v.id}`,
          tipo: 'verm',
          protocoloId: v.protocoloId,
          protocoloNome: prot?.nome || v.produto || 'Vermífugo',
          cavaloId: v.cavaloId, cavaloNome: cavalo.nome,
          dataPrevista: v.dataRealizacao || null,
          feitoEm: v.dataRealizacao || null,
          feitoPor: v.registradoPor || '',
          feito: true,
          insumoId: etapa?.insumoId || prot?.insumoId || '',
          etapaIdx: v.etapaIdx,
          etapaLabel: etapa?.label || null,
          diasRestantes: null,
        };
      });
  }, [vermifugacoesAnimais, protocolosVermifugacao, cavalo.id, cavalo.nome, inicioGestacao]);

  // Lista única: vacinação + vermifugação juntos
  const agendaTudo = useMemo(
    () => [...agendaVac, ...agendaVerm, ...vermFeitas],
    [agendaVac, agendaVerm, vermFeitas]
  );

  // Separar em atrasadas / hoje / futuras / feitas, ordenadas por data
  const splitAgenda = (items) => {
    const atrasadas = [], hoje = [], futuras = [], feitas = [];
    items.forEach(it => {
      if (it.feito) { feitas.push(it); return; }
      const dias = it.diasRestantes;
      if (dias == null) { futuras.push(it); return; }
      if (dias < 0) atrasadas.push(it);
      else if (dias === 0) hoje.push(it);
      else futuras.push(it);
    });
    const dataDe = (it) => (it.feitoEm || '').slice(0, 10) || it.dataPrevista || '';
    const cmp = (a, b) => (dataDe(a) || '').localeCompare(dataDe(b) || '');
    atrasadas.sort(cmp); hoje.sort(cmp); futuras.sort(cmp); feitas.sort(cmp);
    return { atrasadas, hoje, futuras, feitas };
  };

  const grupos = splitAgenda(agendaTudo);

  // Handler de aplicar vacina (mesma pipeline da tela de Vacinação)
  const aplicarVacina = (item) => {
    const vacId = `vac_${item.protocoloId}_${item.doseIdx}_${item.cavaloId}`;
    const vacinaId = item.dose?.insumoId || item.insumoId;
    const vacina = insumos.find(i => i.id === vacinaId);
    upsertVacinacaoAnimal({
      id: vacId, protocoloId: item.protocoloId, doseIdx: item.doseIdx,
      cavaloId: item.cavaloId, dataPrevista: item.dataPrevista,
      feito: true, feitoPor: currentUser?.nome || '', feitoEm: hojeStr + 'T12:00:00',
    });
    if (vacina) {
      addRegistro && addRegistro({
        id: 'reg_vac_' + Date.now() + '_' + cavalo.id,
        cavaloId: cavalo.id, insumoId: vacina.id, qtd: 1,
        hora: new Date().toTimeString().slice(0, 5),
        usuario: currentUser?.nome || '', isAuto: false, data: hojeStr,
      });
      (vacina.descartaveis || []).forEach(d => {
        addRegistro && addRegistro({
          id: 'reg_vac_desc_' + d.insumoId + '_' + Date.now() + '_' + cavalo.id,
          cavaloId: cavalo.id, insumoId: d.insumoId, qtd: d.qtd || 1,
          hora: new Date().toTimeString().slice(0, 5),
          usuario: currentUser?.nome || '', isAuto: true, data: hojeStr,
        });
      });
      addAtividade && addAtividade({
        id: 'at_vac_' + Date.now() + '_' + cavalo.id,
        tipo: 'vacinacao', cavaloId: cavalo.id, insumoId: vacina.id, qtd: 1,
        motivo: `${item.protocoloNome} · ${item.dose?.label || 'Dose ' + (item.doseIdx + 1)}`,
        usuario: currentUser?.nome || '', autor: currentUser?.nome || '',
        mes: hojeStr.slice(0, 7), data: hojeStr,
        hora: new Date().toTimeString().slice(0, 5), texto: '',
      });
    }
  };

  // Handler aplicar vermifugação
  const aplicarVermifugacao = (item) => {
    const insumo = insumos.find(i => i.id === item.insumoId);
    const vermId = 'verm_' + Date.now() + '_' + cavalo.id;
    addVermifugacaoAnimal && addVermifugacaoAnimal({
      id: vermId, protocoloId: item.protocoloId, cavaloId: cavalo.id,
      dataRealizacao: hojeStr, produto: insumo?.nome || '',
      registradoPor: currentUser?.nome || '',
      etapaIdx: item.etapaIdx ?? null,
    });
    // Mesma regra das outras telas: dose programada (antes sempre 1 unidade)
    const doseVerm = Number(item.dose) > 0 ? Number(item.dose) : 1;
    if (insumo) {
      addRegistro && addRegistro({
        id: 'reg_verm_' + Date.now() + '_' + cavalo.id,
        cavaloId: cavalo.id, insumoId: insumo.id, qtd: doseVerm,
        hora: new Date().toTimeString().slice(0, 5),
        usuario: currentUser?.nome || '', isAuto: false, data: hojeStr,
      });
      addAtividade && addAtividade({
        id: 'at_verm_' + Date.now() + '_' + cavalo.id,
        tipo: 'vermifugacao', cavaloId: cavalo.id, insumoId: insumo.id, qtd: 1,
        motivo: `${item.protocoloNome}${item.etapaLabel ? ' · ' + item.etapaLabel : ''}`,
        usuario: currentUser?.nome || '', autor: currentUser?.nome || '',
        mes: hojeStr.slice(0, 7), data: hojeStr,
        hora: new Date().toTimeString().slice(0, 5), texto: '',
      });
    }
  };

  // Cancelar dose de vacina — cria um registro cancelado.
  const cancelarVacina = (item) => {
    const vacId = `vac_${item.protocoloId}_${item.doseIdx}_${item.cavaloId}`;
    upsertVacinacaoAnimal({
      id: vacId, protocoloId: item.protocoloId, doseIdx: item.doseIdx,
      cavaloId: item.cavaloId, dataPrevista: item.dataPrevista,
      feito: false, cancelado: true,
      canceladoPor: currentUser?.nome || '', canceladoEm: new Date().toISOString(),
    });
  };
  // Cancelar dose de vermífugo — insere um registro cancelado.
  const cancelarVermifugacao = (item) => {
    const vermId = 'verm_cancel_' + Date.now() + '_' + cavalo.id;
    addVermifugacaoAnimal && addVermifugacaoAnimal({
      id: vermId, protocoloId: item.protocoloId, cavaloId: cavalo.id,
      dataRealizacao: hojeStr, produto: '(cancelada)',
      registradoPor: currentUser?.nome || '',
      etapaIdx: item.etapaIdx ?? null,
      cancelado: true, canceladoPor: currentUser?.nome || '',
      canceladoEm: new Date().toISOString(),
    });
  };

  const secaoVazia = agendaTudo.length === 0;

  // Dispatcher: cada item traz seu tipo (vac | verm)
  const aplicarItem = (it) => it.tipo === 'verm' ? aplicarVermifugacao(it) : aplicarVacina(it);
  const cancelarItem = (it) => it.tipo === 'verm' ? cancelarVermifugacao(it) : cancelarVacina(it);
  const tipoLabelItem = (it) => it.tipo === 'verm' ? 'vermífugo' : 'vacina';

  return (
    <div style={{ padding: '14px 16px 16px' }}>
      {secaoVazia && (
        <div style={{ background: 'var(--card)', border: '1px dashed var(--line)', borderRadius: 12, padding: 20, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
          Sem vacinas ou vermifugações no período gestacional.
        </div>
      )}

      {agendaTudo.length > 0 && (
        <BlocoAgenda
          titulo="Vacinação e Vermifugação"
          icone="syringe"
          cor="#1d4ed8"
          grupos={grupos}
          insumos={insumos}
          onAplicar={aplicarItem}
          onCancelar={cancelarItem}
          tipoLabelPorItem={tipoLabelItem}
        />
      )}
    </div>
  );
}

function BlocoAgenda({ titulo, icone, cor, grupos, insumos, onAplicar, onCancelar, tipoLabel, tipoLabelPorItem }) {
  const labelDe = (it) => tipoLabelPorItem ? tipoLabelPorItem(it) : tipoLabel;
  return (
    <div style={{ marginBottom: 18, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--line)' }}>
        <span style={{ width: 28, height: 28, borderRadius: 8, background: cor + '22', display: 'grid', placeItems: 'center' }}>
          <Icon name={icone} size={15} color={cor} />
        </span>
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>{titulo}</span>
      </div>

      <div style={{ padding: '10px 12px' }}>
        {grupos.atrasadas.length > 0 && (
          <>
            <SubTituloAgenda cor="#dc2626">Atrasadas ({grupos.atrasadas.length})</SubTituloAgenda>
            {grupos.atrasadas.map(it => <LinhaAgenda key={it.key} it={it} cor="#dc2626" insumos={insumos} onAplicar={onAplicar} onCancelar={onCancelar} tipoLabel={labelDe(it)} />)}
          </>
        )}
        {grupos.hoje.length > 0 && (
          <>
            <SubTituloAgenda cor="var(--accent)">Hoje ({grupos.hoje.length})</SubTituloAgenda>
            {grupos.hoje.map(it => <LinhaAgenda key={it.key} it={it} cor="var(--accent)" insumos={insumos} onAplicar={onAplicar} onCancelar={onCancelar} tipoLabel={labelDe(it)} />)}
          </>
        )}
        {grupos.futuras.length > 0 && (
          <>
            <SubTituloAgenda cor="#b45309">Futuras ({grupos.futuras.length})</SubTituloAgenda>
            {grupos.futuras.map(it => <LinhaAgenda key={it.key} it={it} cor="#b45309" insumos={insumos} onAplicar={onAplicar} onCancelar={onCancelar} tipoLabel={labelDe(it)} />)}
          </>
        )}
        {grupos.feitas.length > 0 && (
          <>
            <SubTituloAgenda cor="#6b7280">Realizadas ({grupos.feitas.length})</SubTituloAgenda>
            {grupos.feitas.map(it => <LinhaAgenda key={it.key} it={it} cor="#6b7280" insumos={insumos} feita />)}
          </>
        )}
      </div>
    </div>
  );
}

function SubTituloAgenda({ cor, children }) {
  return (
    <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: cor, marginTop: 8, marginBottom: 6 }}>
      {children}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
// PROGESTERONA — controle de aplicação exógena em receptoras
// ═════════════════════════════════════════════════════════════
const DIAS_SEMANA_ABREV = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function ProgesteronaTab({
  cavalos, proprietarios, insumos, currentUser,
  programas, aplicacoes, busca,
  addPrograma, encerrarPrograma, deletePrograma, updateAplicacao,
  addRegistro, deleteRegistro, addAtividade,
}) {
  const [showForm, setShowForm] = useState(false);

  const q = (busca || '').trim().toLowerCase();
  const programasVisiveis = programas.filter(p => {
    if (!q) return true;
    const cav = cavalos.find(c => c.id === p.cavaloId);
    const prop = cav && proprietarios.find(o => o.id === cav.proprietarioId);
    return norm(cav?.nome).includes(norm(q)) || (prop?.nome && norm(prop.nome).includes(norm(q)));
  });

  const ativos = programasVisiveis.filter(p => p.status === 'ativo');
  const encerrados = programasVisiveis.filter(p => p.status !== 'ativo');

  // Todas as gestantes elegíveis: qualquer égua marcada como Gestante
  // (categoria ou lista de categorias) OU com data de cobertura registrada.
  // Sem exigir cobertura — algumas não têm essa data preenchida ainda mas
  // já estão sob cuidado gestacional. Ordem alfabética.
  const isGestante = (c) =>
    c.categoria === 'Gestante' ||
    (c.categorias || []).includes('Gestante') ||
    !!c.gestacao?.dataCobricao;
  const gestantesElegiveis = cavalos
    .filter(c =>
      c.presente && isGestante(c) &&
      !programas.some(p => p.cavaloId === c.id && p.status === 'ativo')
    )
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

  const marcarAplicacao = async (aplicacao, programa) => {
    const insumo = insumos.find(i => i.id === programa.insumoId);
    const hoje = new Date().toLocaleDateString('sv-SE');
    const hora = new Date().toTimeString().slice(0, 5);
    const usuario = currentUser?.nome || '';
    const rid = 'reg_prog_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    let descartaveisRegistros = [];
    if (insumo) {
      addRegistro && addRegistro({
        id: rid, cavaloId: programa.cavaloId, insumoId: insumo.id,
        qtd: Number(programa.doseQtd) || 1,
        hora, usuario, isAuto: false, data: hoje,
      });
      addAtividade && addAtividade({
        id: 'at_' + rid, tipo: 'insumo', cavaloId: programa.cavaloId,
        insumoId: insumo.id, qtd: Number(programa.doseQtd) || 1,
        motivo: `Progesterona · ${insumo.nome}`,
        usuario, autor: usuario, mes: hoje.slice(0, 7),
        data: hoje, hora, texto: '',
      });
      // Progesterona é injetável — cobra 1 kit descartável (agulha, seringa,
      // algodão) por dose. Mesma pipeline da vacinação e emergência.
      if (insumo.injetavel && insumo.descartaveis?.length) {
        descartaveisRegistros = addDescartaveis(
          addRegistro, insumo.id, programa.cavaloId, 1,
          insumos, hora, usuario, hoje
        );
      }
    }
    await updateAplicacao(aplicacao.id, {
      status: 'feito', feitoEm: new Date().toISOString(),
      feitoPor: usuario, registroId: rid,
      descartaveisRegistros,
    });
  };

  const desmarcarAplicacao = async (aplicacao) => {
    if (!window.confirm('Desfazer? Remove a cobrança da fatura (medicamento + descartáveis).')) return;
    // Remove registro do medicamento
    if (aplicacao.registroId) {
      try { deleteRegistro && deleteRegistro(aplicacao.registroId); } catch (e) { console.error(e); }
    }
    // Remove registros dos descartáveis (agulha, seringa, algodão)
    (aplicacao.descartaveisRegistros || []).forEach(d => {
      try { deleteRegistro && deleteRegistro(d.registroId); } catch (e) { console.error(e); }
    });
    await updateAplicacao(aplicacao.id, {
      status: 'programado', feitoEm: null, feitoPor: '', registroId: null,
      descartaveisRegistros: [],
    });
  };

  const cancelarAplicacao = async (aplicacao) => {
    if (!window.confirm('Cancelar esta aplicação (não vai aplicar nessa data)?')) return;
    await updateAplicacao(aplicacao.id, { status: 'cancelado' });
  };

  return (
    <div style={{ padding: '14px 16px 16px' }}>
      {!showForm && gestantesElegiveis.length > 0 && (
        <button
          onClick={() => setShowForm(true)}
          style={{
            width: '100%', background: 'var(--accent)', color: '#fff',
            border: 'none', borderRadius: 10, padding: '10px', fontSize: 13, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'var(--sans)', marginBottom: 14,
          }}
        >
          + Novo programa de progesterona
        </button>
      )}

      {showForm && (
        <ProgesteronaForm
          gestantes={gestantesElegiveis}
          insumos={insumos}
          onCancel={() => setShowForm(false)}
          onSave={async (data) => {
            const id = await addPrograma(data);
            if (id) setShowForm(false);
          }}
        />
      )}

      {ativos.length === 0 && encerrados.length === 0 && !showForm && (
        <div style={{ background: 'var(--card)', border: '1px dashed var(--line)', borderRadius: 12, padding: 24, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
          Nenhum programa de progesterona ativo.
          {gestantesElegiveis.length === 0 && (
            <div style={{ fontSize: 11, marginTop: 8 }}>
              Cadastre uma égua gestante (com data de cobertura) para poder criar um programa.
            </div>
          )}
        </div>
      )}

      {ativos.length > 0 && (
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--accent)', marginBottom: 8 }}>
            Ativos ({ativos.length})
          </div>
          {ativos.map(p => (
            <ProgramaCard
              key={p.id} programa={p}
              cavalo={cavalos.find(c => c.id === p.cavaloId)}
              proprietario={proprietarios.find(pr => {
                const cav = cavalos.find(c => c.id === p.cavaloId);
                return cav && pr.id === cav.proprietarioId;
              })}
              insumo={insumos.find(i => i.id === p.insumoId)}
              aplicacoes={aplicacoes.filter(a => a.programaId === p.id)}
              onMarcar={(apl) => marcarAplicacao(apl, p)}
              onDesmarcar={desmarcarAplicacao}
              onCancelar={cancelarAplicacao}
              onEncerrar={() => { if (window.confirm('Encerrar programa? Aplicações futuras serão canceladas.')) encerrarPrograma(p.id); }}
              onDelete={() => { if (window.confirm('EXCLUIR programa e todas as aplicações? Não pode ser desfeito.')) deletePrograma(p.id); }}
            />
          ))}
        </div>
      )}

      {encerrados.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--ink-3)', marginBottom: 8 }}>
            Encerrados ({encerrados.length})
          </div>
          {encerrados.map(p => (
            <ProgramaCard
              key={p.id} programa={p} dim
              cavalo={cavalos.find(c => c.id === p.cavaloId)}
              proprietario={proprietarios.find(pr => {
                const cav = cavalos.find(c => c.id === p.cavaloId);
                return cav && pr.id === cav.proprietarioId;
              })}
              insumo={insumos.find(i => i.id === p.insumoId)}
              aplicacoes={aplicacoes.filter(a => a.programaId === p.id)}
              onDelete={() => { if (window.confirm('EXCLUIR programa encerrado e todo o histórico?')) deletePrograma(p.id); }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ProgramaCard({ programa, cavalo, proprietario, insumo, aplicacoes, onMarcar, onDesmarcar, onCancelar, onEncerrar, onDelete, dim }) {
  const [aberto, setAberto] = useState(!dim);
  const hoje = new Date().toLocaleDateString('sv-SE');
  const feitas = aplicacoes.filter(a => a.status === 'feito').length;
  const programadas = aplicacoes.filter(a => a.status === 'programado').length;
  const proxima = aplicacoes
    .filter(a => a.status === 'programado')
    .sort((a, b) => a.data.localeCompare(b.data))[0];

  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)',
      borderLeft: `3px solid ${dim ? '#9ca3af' : '#7c3aed'}`,
      borderRadius: 10, padding: '10px 12px', marginBottom: 8,
      opacity: dim ? 0.7 : 1,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          onClick={() => setAberto(v => !v)}
          style={{ flex: 1, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
        >
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>
            {cavalo?.nome || '—'}
            {proprietario && <span style={{ fontSize: 11, color: 'var(--ink-3)', fontWeight: 400, marginLeft: 6 }}>· {proprietario.nome}</span>}
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
            {insumo?.nome || '—'} · {programa.doseQtd} {insumo?.unidade || 'ml'} · a cada {programa.freqDias}d ({DIAS_SEMANA_ABREV[programa.diaSemana]})
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
            {fmtDate(programa.inicio)} → {fmtDate(programa.fim)} · <b>{feitas}</b> feitas · <b>{programadas}</b> programadas
            {proxima && `· próxima ${fmtDate(proxima.data)}`}
          </div>
        </button>
        <span style={{ fontSize: 12, color: 'var(--ink-3)', transform: aberto ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}>▸</span>
      </div>

      {aberto && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
          {aplicacoes.length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textAlign: 'center', padding: '8px 0' }}>
              Nenhuma aplicação gerada.
            </div>
          ) : aplicacoes
            .sort((a, b) => a.data.localeCompare(b.data))
            .map(a => (
              <LinhaAplicacao
                key={a.id} a={a} hoje={hoje}
                insumo={insumo}
                doseQtd={programa.doseQtd}
                dim={dim}
                onMarcar={onMarcar && (() => onMarcar(a))}
                onDesmarcar={onDesmarcar && (() => onDesmarcar(a))}
                onCancelar={onCancelar && (() => onCancelar(a))}
              />
            ))}

          <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
            {onEncerrar && (
              <button
                onClick={onEncerrar}
                style={{ flex: 1, background: 'var(--soft)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 8, padding: '7px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}
              >Encerrar programa</button>
            )}
            {onDelete && (
              <button
                onClick={onDelete}
                style={{ background: 'transparent', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 8, padding: '7px 12px', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}
              >Excluir</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function LinhaAplicacao({ a, hoje, insumo, doseQtd, dim, onMarcar, onDesmarcar, onCancelar }) {
  const CFG = {
    programado: { cor: '#7c3aed', bg: '#7c3aed10', label: 'Prog.' },
    feito:      { cor: '#15803d', bg: '#15803d10', label: 'Feito' },
    cancelado:  { cor: '#6b7280', bg: '#6b728010', label: 'Cancel.' },
  };
  const c = CFG[a.status] || CFG.programado;
  const atrasado = a.status === 'programado' && a.data < hoje;

  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)',
      borderLeft: `3px solid ${atrasado ? '#dc2626' : c.cor}`,
      borderRadius: 6, padding: '6px 8px', marginBottom: 4,
      display: 'flex', alignItems: 'center', gap: 8,
      opacity: a.status === 'cancelado' ? 0.6 : 1,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, color: 'var(--ink)', textDecoration: a.status === 'cancelado' ? 'line-through' : 'none' }}>
          {fmtDate(a.data)}
          {atrasado && <span style={{ marginLeft: 6, fontSize: 9, color: '#dc2626', background: '#fee2e2', borderRadius: 4, padding: '1px 5px', fontWeight: 700, letterSpacing: '0.05em' }}>ATRASADO</span>}
        </div>
        <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>
          {doseQtd} {insumo?.unidade || 'ml'} {insumo?.nome}
          {a.feitoPor && ` · ${a.feitoPor}`}
        </div>
      </div>
      <span style={{ fontSize: 9, fontWeight: 700, color: c.cor, background: c.bg, padding: '2px 6px', borderRadius: 4, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
        {c.label}
      </span>
      {!dim && (
        <div style={{ display: 'flex', gap: 3 }}>
          {a.status === 'programado' && onMarcar && (
            <>
              <button onClick={onMarcar} title="Aplicar" style={{ width: 24, height: 24, borderRadius: 5, background: '#15803d15', border: '1px solid #15803d45', color: '#15803d', cursor: 'pointer', fontSize: 12, fontWeight: 700, display: 'grid', placeItems: 'center', fontFamily: 'var(--sans)' }}>✓</button>
              <button onClick={onCancelar} title="Cancelar" style={{ width: 24, height: 24, borderRadius: 5, background: '#b4530915', border: '1px solid #b4530945', color: '#b45309', cursor: 'pointer', fontSize: 12, fontWeight: 700, display: 'grid', placeItems: 'center', fontFamily: 'var(--sans)' }}>⊘</button>
            </>
          )}
          {a.status === 'feito' && onDesmarcar && (
            <button onClick={onDesmarcar} title="Desfazer" style={{ width: 24, height: 24, borderRadius: 5, background: '#dc262615', border: '1px solid #dc262645', color: '#dc2626', cursor: 'pointer', fontSize: 12, fontWeight: 700, display: 'grid', placeItems: 'center', fontFamily: 'var(--sans)' }}>↺</button>
          )}
        </div>
      )}
    </div>
  );
}

function ProgesteronaForm({ gestantes, insumos, onCancel, onSave }) {
  const [cavaloId, setCavaloId] = useState('');
  const [busca, setBusca] = useState('');
  const [insumoId, setInsumoId] = useState('');
  const [doseQtd, setDoseQtd] = useState('1');
  const [freqDias, setFreqDias] = useState(7);
  const [diaSemana, setDiaSemana] = useState(1); // Segunda
  const [saving, setSaving] = useState(false);

  const cavalo = gestantes.find(c => c.id === cavaloId);
  const dataCobricao = cavalo?.gestacao?.dataCobricao;

  const gestantesFiltradas = busca.trim()
    ? gestantes.filter(c => norm(c.nome).includes(norm(busca)))
    : gestantes;

  // Defaults: início = data cobertura, fim = cobertura + 120 dias
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');

  React.useEffect(() => {
    if (!cavalo) { setInicio(''); setFim(''); return; }
    // Default de INÍCIO: hoje. Progesterona passada já foi cobrada em outro
    // lugar — o programa acompanha só as futuras.
    const hoje = new Date();
    const hojeStr = hoje.toISOString().slice(0, 10);
    setInicio(hojeStr);
    // Default de FIM: 120 dias após COBERTURA (regra clínica). Se cobertura
    // não estiver cadastrada, ou já passou dos 120d, usa hoje + 120d como
    // fallback razoável — o usuário pode ajustar.
    let fimD;
    if (dataCobricao) {
      fimD = new Date(dataCobricao + 'T12:00:00');
      fimD.setDate(fimD.getDate() + 120);
      if (fimD < hoje) {
        fimD = new Date(hoje);
        fimD.setDate(fimD.getDate() + 120);
      }
    } else {
      fimD = new Date(hoje);
      fimD.setDate(fimD.getDate() + 120);
    }
    setFim(fimD.toISOString().slice(0, 10));
  }, [cavaloId, dataCobricao]);

  const canSave = cavaloId && insumoId && Number(doseQtd) > 0 && inicio && fim && !saving;

  const insumosProgesterona = insumos
    .filter(i => i.categoria !== 'descartavel' && i.categoria !== 'racao' && i.categoria !== 'nutricao_base')
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

  const inputSt = { width: '100%', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--card)', fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)', outline: 'none', boxSizing: 'border-box' };

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave({
        cavaloId, insumoId, doseQtd: Number(doseQtd),
        freqDias: Number(freqDias), diaSemana: Number(diaSemana),
        inicio, fim,
      });
    } finally { setSaving(false); }
  };

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 14, marginBottom: 14 }}>
      <div style={{ fontFamily: 'var(--serif)', fontSize: 16, color: 'var(--ink)', marginBottom: 12 }}>Novo programa de progesterona</div>

      <div style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>Égua gestante</div>
        {cavaloId ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--accent-soft)', border: '1px solid var(--accent)', borderRadius: 10, padding: '9px 12px' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, color: 'var(--accent)', fontWeight: 700 }}>{cavalo?.nome}</div>
              {dataCobricao && (
                <div style={{ fontSize: 11, color: 'var(--accent)', opacity: 0.75, marginTop: 1 }}>Cobertura {fmtDate(dataCobricao)}</div>
              )}
            </div>
            <button onClick={() => setCavaloId('')} style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 18, cursor: 'pointer', padding: 0 }}>×</button>
          </div>
        ) : (
          <>
            <input
              value={busca} onChange={e => setBusca(e.target.value)}
              placeholder={`Buscar entre ${gestantes.length} gestante${gestantes.length !== 1 ? 's' : ''}…`}
              style={{ ...inputSt, marginBottom: 5 }}
            />
            <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--card)' }}>
              {gestantesFiltradas.length === 0 ? (
                <div style={{ padding: 10, fontSize: 12, color: 'var(--ink-3)', textAlign: 'center' }}>
                  {gestantes.length === 0 ? 'Nenhuma gestante elegível.' : 'Nenhuma égua encontrada.'}
                </div>
              ) : gestantesFiltradas.map(c => (
                <button
                  key={c.id}
                  onClick={() => { setCavaloId(c.id); setBusca(''); }}
                  style={{ width: '100%', background: 'none', border: 'none', borderBottom: '1px solid var(--line)', padding: '8px 10px', textAlign: 'left', cursor: 'pointer', fontSize: 13, color: 'var(--ink)', fontFamily: 'var(--sans)' }}
                >
                  <div style={{ fontWeight: 500 }}>{c.nome}</div>
                  <div style={{ fontSize: 10, color: 'var(--ink-3)', marginTop: 1 }}>
                    Cobertura {fmtDate(c.gestacao?.dataCobricao)}
                    {(c.categorias || []).includes('Receptora') && ' · Receptora'}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 10, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>Insumo (progesterona)</div>
        <select value={insumoId} onChange={e => setInsumoId(e.target.value)} style={inputSt}>
          <option value="">— Selecione —</option>
          {insumosProgesterona.map(i => (
            <option key={i.id} value={i.id}>{i.nome} · {i.unidade}</option>
          ))}
        </select>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 4 }}>Dose</div>
          <input type="number" min="0" step="0.1" value={doseQtd} onChange={e => setDoseQtd(e.target.value)} style={inputSt} />
        </div>
        <div>
          <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 4 }}>A cada</div>
          <select value={freqDias} onChange={e => setFreqDias(Number(e.target.value))} style={inputSt}>
            <option value={7}>7 dias</option>
            <option value={14}>14 dias</option>
          </select>
        </div>
        <div>
          <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 4 }}>Dia da semana</div>
          <select value={diaSemana} onChange={e => setDiaSemana(Number(e.target.value))} style={inputSt}>
            {DIAS_SEMANA_ABREV.map((d, i) => <option key={i} value={i}>{d}</option>)}
          </select>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 4 }}>Início</div>
          <input type="date" value={inicio} onChange={e => setInicio(e.target.value)} style={inputSt} />
        </div>
        <div>
          <div style={{ fontSize: 10, color: 'var(--ink-3)', marginBottom: 4 }}>Fim <span style={{ color: 'var(--ink-3)', textTransform: 'none' }}>(padrão: cobertura + 120d)</span></div>
          <input type="date" value={fim} onChange={e => setFim(e.target.value)} style={inputSt} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={onCancel} style={{ flex: 1, background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 8, padding: '10px', fontSize: 13, fontWeight: 600, fontFamily: 'var(--sans)', cursor: 'pointer' }}>Cancelar</button>
        <button
          onClick={handleSave}
          disabled={!canSave}
          style={{ flex: 2, background: canSave ? 'var(--accent)' : 'var(--soft)', border: 'none', color: canSave ? '#fff' : 'var(--ink-3)', borderRadius: 8, padding: '10px', fontSize: 13, fontWeight: 700, fontFamily: 'var(--sans)', cursor: canSave ? 'pointer' : 'default' }}
        >Criar programa</button>
      </div>
    </div>
  );
}

function LinhaAgenda({ it, cor, insumos, onAplicar, onCancelar, tipoLabel, feita }) {
  const insumoId = it.dose?.insumoId || it.insumoId;
  const insumo = insumos.find(i => i.id === insumoId);
  const doseLabel = it.dose?.label || it.etapaLabel || 'Aplicação';
  const dataFmt = it.dataPrevista ? fmtDate(it.dataPrevista) : '—';
  const ehVerm = it.tipo === 'verm';
  const tagCor = ehVerm ? '#15803d' : '#1d4ed8';
  const tagBg = ehVerm ? '#dcfce7' : '#dbeafe';
  const tagLabel = ehVerm ? 'VERM' : 'VAC';

  return (
    <div style={{
      background: feita ? 'var(--soft)' : 'var(--card)',
      border: '1px solid var(--line)', borderLeft: `3px solid ${cor}`,
      borderRadius: 8, padding: '8px 10px', marginBottom: 5,
      display: 'flex', alignItems: 'center', gap: 10,
    }}>
      <span style={{ background: tagBg, color: tagCor, borderRadius: 4, padding: '2px 5px', fontSize: 9, fontWeight: 700, letterSpacing: '0.05em', flexShrink: 0 }}>{tagLabel}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 500 }}>
          {it.protocoloNome} <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>· {doseLabel}</span>
        </div>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>
          {dataFmt} {insumo && `· ${insumo.nome}`}
        </div>
      </div>
      {!feita && onAplicar && (
        <button
          onClick={() => onAplicar(it)}
          title={`Aplicar ${tipoLabel}`}
          style={{
            background: cor === '#dc2626' ? '#dc2626' : 'var(--accent)',
            color: '#fff', border: 'none', borderRadius: 8,
            padding: '5px 10px', fontSize: 11, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'var(--sans)',
          }}
        >Aplicar</button>
      )}
      {!feita && onCancelar && (
        <button
          onClick={() => { if (window.confirm(`Cancelar esta dose (${tipoLabel})? Ela deixa de aparecer na agenda.`)) onCancelar(it); }}
          title="Cancelar dose"
          style={{
            background: 'var(--card)', color: '#dc2626', border: '1px solid #fecaca',
            borderRadius: 8, padding: '5px 8px', fontSize: 11, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'var(--sans)',
          }}
        >⊘</button>
      )}
      {feita && <span style={{ fontSize: 10, color: '#15803d', fontWeight: 700, letterSpacing: '0.05em' }}>✓ FEITO</span>}
    </div>
  );
}
