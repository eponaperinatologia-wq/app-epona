// natal.jsx — Decoração de Natal de 01/12/2026 a 06/01/2027 (Dia de Reis).
// Some sozinha depois, mesmo com o app aberto (reconfere à meia-noite).
//
// • DecoracaoNatal: pisca-pisca no alto da tela e neve leve caindo, por cima
//   das 3 áreas (haras, proprietários e Repro Team) e do login.
//   Não atrapalha nada: não recebe toques (pointer-events: none), não tem
//   texto (aria-hidden; nada para leitor de tela nem para buscas de texto),
//   não muda o layout (camada própria dentro da moldura do app) e fica fora
//   das áreas que viram PDF. Quem pede menos movimento no aparelho fica sem
//   neve e com as luzes paradas.
// • GorroNatal: gorrinho de Papai Noel por cima do logo (login e Hoje).
// • SaudacaoNatal: linha "Feliz Natal e boas festas!" nas telas iniciais.
import React, { useEffect, useLayoutEffect, useState } from 'react';

const INICIO = new Date(2026, 11, 1); // 01/12/2026, 00:00
const FIM = new Date(2027, 0, 7);     // 07/01/2027, 00:00 → último dia é 06/01

export const ehEpocaDeNatal = (d = new Date()) => d >= INICIO && d < FIM;

// Liga/desliga na virada do dia com o app aberto.
export function useEpocaDeNatal() {
  const [hoje, setHoje] = useState(() => new Date());
  useEffect(() => {
    const meiaNoite = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
    const t = setTimeout(() => setHoje(new Date()), Math.max(1000, meiaNoite - Date.now() + 1000));
    return () => clearTimeout(t);
  }, [hoje]);
  return ehEpocaDeNatal(hoje);
}

const CSS = `
@keyframes natal-pisca { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
@keyframes natal-neve {
  0%   { transform: translate3d(0, -24px, 0) rotate(0deg); }
  25%  { transform: translate3d(14px, 25vh, 0) rotate(90deg); }
  50%  { transform: translate3d(-6px, 50vh, 0) rotate(180deg); }
  75%  { transform: translate3d(12px, 75vh, 0) rotate(270deg); }
  100% { transform: translate3d(0, calc(100vh + 24px), 0) rotate(360deg); }
}
.natal-lampada { animation: natal-pisca ease-in-out infinite; }
.natal-floco { animation: natal-neve linear infinite; will-change: transform; }
@media (prefers-reduced-motion: reduce) {
  .natal-lampada { animation: none; }
  .natal-floco { display: none; }
}
`;

// O CSS vai para o <head> (e não para dentro da camada) para a decoração não
// ter nenhum texto dentro do app.
function useCssNatal() {
  useLayoutEffect(() => {
    if (document.getElementById('epona-natal-css')) return undefined;
    const el = document.createElement('style');
    el.id = 'epona-natal-css';
    el.textContent = CSS;
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
}

// ── Pisca-pisca ─────────────────────────────────────────────
// Fio em festões (curvas que pendem entre pontos presos no topo) com
// lâmpadas penduradas. O fio é SVG esticado na largura da tela; as lâmpadas
// são posicionadas pela mesma conta da curva, então ficam sempre em cima do
// fio em qualquer largura.
const ARCOS = 6;         // festões na largura da tela
const POR_ARCO = 3;      // lâmpadas por festão
const PRESO = 1.5;       // altura (px) dos pontos presos no topo
const CAIDA = 4;         // quanto (px) o fio pende no meio de cada festão
const CORES = ['#e53935', '#f9b300', '#2e9e4f', '#1e7fe0'];
const RITMOS = [2.3, 2.9, 2.6, 3.3];
const INCLINACAO = [-14, 0, 14];
// Curva quadrática de cada festão: y(t) = PRESO + 4·CAIDA·t·(1 − t).
const yFio = (t) => PRESO + 4 * CAIDA * t * (1 - t);

function PiscaPisca() {
  const d = Array.from({ length: ARCOS }, (_, i) =>
    `${i === 0 ? 'M0' : 'L' + i * 100} ${PRESO} Q${i * 100 + 50} ${PRESO + 2 * CAIDA} ${(i + 1) * 100} ${PRESO}`).join(' ');
  const lampadas = [];
  for (let i = 0; i < ARCOS; i++) {
    for (let k = 0; k < POR_ARCO; k++) {
      const t = (k + 0.5) / POR_ARCO;
      const n = i * POR_ARCO + k;
      lampadas.push({ n, x: ((i + t) / ARCOS) * 100, y: yFio(t), cor: CORES[n % CORES.length], ritmo: RITMOS[n % RITMOS.length], inclina: INCLINACAO[k % INCLINACAO.length] });
    }
  }
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 16 }}>
      <svg viewBox={`0 0 ${ARCOS * 100} 16`} preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: 16, overflow: 'visible' }}>
        <path d={d} fill="none" stroke="#1f4a2c" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      </svg>
      {lampadas.map(l => (
        <div key={l.n} style={{
          position: 'absolute', left: `${l.x}%`, top: l.y - 0.5,
          transform: `translateX(-50%) rotate(${l.inclina}deg)`, transformOrigin: '50% 0',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
        }}>
          <div style={{ width: 3, height: 2.5, background: '#2f3a2f', borderRadius: '1px 1px 0 0' }} />
          <div className="natal-lampada" style={{
            width: 5.5, height: 7.5, borderRadius: '50% 50% 50% 50% / 40% 40% 60% 60%',
            background: `radial-gradient(circle at 35% 30%, rgba(255,255,255,0.85) 0 18%, ${l.cor} 45%)`,
            boxShadow: `0 0 5px 1.5px ${l.cor}aa`,
            animationDuration: `${l.ritmo}s`, animationDelay: `${-((l.n * 0.43) % l.ritmo)}s`,
          }} />
        </div>
      ))}
    </div>
  );
}

// ── Neve ────────────────────────────────────────────────────
// Poucos flocos, pequenos e lentos — enfeite, sem cobrir o que se lê.
const FLOCOS = [
  { x: 4, tam: 13, dur: 19, atraso: 2, op: 0.8 },
  { x: 13, tam: 9, dur: 23, atraso: 14, op: 0.7 },
  { x: 22, tam: 15, dur: 21, atraso: 7, op: 0.8 },
  { x: 31, tam: 10, dur: 26, atraso: 19, op: 0.7 },
  { x: 40, tam: 14, dur: 18, atraso: 11, op: 0.8 },
  { x: 49, tam: 9, dur: 24, atraso: 3, op: 0.7 },
  { x: 58, tam: 16, dur: 22, atraso: 16, op: 0.8 },
  { x: 67, tam: 10, dur: 20, atraso: 9, op: 0.7 },
  { x: 76, tam: 13, dur: 25, atraso: 21, op: 0.8 },
  { x: 85, tam: 9, dur: 19, atraso: 5, op: 0.7 },
  { x: 93, tam: 14, dur: 23, atraso: 13, op: 0.8 },
];

function Floco({ tam }) {
  return (
    <svg width={tam} height={tam} viewBox="-10 -10 20 20" style={{ display: 'block' }}>
      <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" fill="none">
        {[0, 60, 120].map(a => <line key={a} x1="0" y1="-9" x2="0" y2="9" transform={`rotate(${a})`} />)}
        {[0, 60, 120, 180, 240, 300].map(a => (
          <path key={'r' + a} d="M-3.2 -7 L0 -4.2 L3.2 -7" transform={`rotate(${a})`} />
        ))}
      </g>
    </svg>
  );
}

export function DecoracaoNatal() {
  const ativa = useEpocaDeNatal();
  if (!ativa) return null;
  return <CamadaNatal />;
}

function CamadaNatal() {
  useCssNatal();
  return (
    <div aria-hidden="true" data-decoracao="natal" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 60 }}>
      {FLOCOS.map((f, i) => (
        <div key={i} className="natal-floco" style={{
          position: 'absolute', top: 0, left: `${f.x}%`, color: '#8eaecb', opacity: f.op,
          animationDuration: `${f.dur}s`, animationDelay: `-${f.atraso}s`,
        }}>
          <Floco tam={f.tam} />
        </div>
      ))}
      <PiscaPisca />
    </div>
  );
}

// ── Gorrinho de Papai Noel ──────────────────────────────────
// Desenhado para o logo: quem usa passa a posição/tamanho em `style`.
export function GorroNatal({ style }) {
  const ativa = useEpocaDeNatal();
  if (!ativa) return null;
  return (
    <svg viewBox="0 0 64 50" aria-hidden="true" focusable="false"
      style={{ position: 'absolute', pointerEvents: 'none', overflow: 'visible', ...style }}>
      <path d="M9 39 C 12 21, 27 7, 44 9 C 53 10, 59 18, 59 28 L 54.5 29 C 53.5 23, 50 19.5, 45 19.5 C 50 26, 53 33, 54 39 Z" fill="#d32f2f" />
      <path d="M44 9 C 53 10, 59 18, 59 28 L 54.5 29 C 53.5 23, 50 19.5, 45 19.5 C 46 15, 45.5 11.5, 44 9 Z" fill="#a51d1d" />
      <circle cx="57" cy="31" r="5.5" fill="#fff" stroke="#e5e1da" strokeWidth="0.8" />
      <rect x="5" y="36" width="53" height="11" rx="5.5" fill="#fff" stroke="#e5e1da" strokeWidth="0.8" />
    </svg>
  );
}

// ── Saudação nas telas iniciais ─────────────────────────────
export function SaudacaoNatal({ style }) {
  const ativa = useEpocaDeNatal();
  if (!ativa) return null;
  return (
    <div style={{
      fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600, lineHeight: 1.3,
      color: '#b3261e', letterSpacing: '0.01em', ...style,
    }}>
      🎄 Feliz Natal e boas festas!
    </div>
  );
}
