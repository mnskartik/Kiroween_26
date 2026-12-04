import gsap from 'gsap';
import type { Grave, Run, Spirit } from '../domain/types';
import type { CryptStats } from '../domain/history';
import { epitaph, esc, ms, pct, relTime, SPIRIT_LABEL, SPIRIT_ORDER, verdict } from './format';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

let reduced = false;
export function setPanelsReducedMotion(v: boolean) {
  reduced = v;
}

// ---------------------------------------------------------------- epitaph / health
const shownCounts: Record<string, number> = {};

function countTo(el: HTMLElement, key: string, value: number, fmt: (n: number) => string = (n) => String(Math.round(n))) {
  const state = { v: shownCounts[key] ?? 0 };
  shownCounts[key] = value;
  gsap.to(state, {
    v: value,
    duration: reduced ? 0 : 0.9,
    ease: 'power2.out',
    onUpdate: () => {
      el.textContent = fmt(state.v);
    },
  });
}

/** Draw the moon phase: fully lit at 100% pass rate, a sliver as health collapses. */
export function moonPath(fraction: number): string {
  const f = Math.min(1, Math.max(0, fraction));
  const r = 20;
  const cx = 32;
  const cy = 32;
  // Terminator ellipse x-radius runs from +r (new moon) through 0 (half) to -r (full).
  const rx = r * (1 - 2 * f);
  const sweep = rx < 0 ? 1 : 0;
  return `M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx} ${cy + r} A${Math.abs(rx)} ${r} 0 0 ${sweep} ${cx} ${cy - r}Z`;
}

export function renderHealth(s: CryptStats) {
  const rateEl = $('#pass-rate');
  countTo(rateEl, 'rate', s.passRate * 100, (n) => `${Math.round(n)}%`);
  for (const k of ['plant', 'tombstone', 'ghost', 'dormant'] as Spirit[]) countTo($(`#n-${k}`), k, s.counts[k]);
  $('#verdict').textContent = verdict(s);
  const moon = $('#moon');
  moon.classList.toggle('blood', s.passRate < 0.8);
  moon.setAttribute('aria-label', `Suite health: ${pct(s.passRate)} passing`);
  const lit = moon.querySelector('#moon-lit') as SVGPathElement;
  const state = { f: Number(lit.dataset.f ?? 0) };
  gsap.to(state, {
    f: s.passRate,
    duration: reduced ? 0 : 1.2,
    ease: 'power2.inOut',
    onUpdate: () => {
      lit.setAttribute('d', moonPath(state.f));
      lit.dataset.f = String(state.f);
    },
  });
}

// ---------------------------------------------------------------- timeline
export function renderTimeline(runs: readonly Run[], index: number, canSummon: boolean) {
  const range = $<HTMLInputElement>('#run-range');
  range.max = String(Math.max(0, runs.length - 1));
  range.value = String(index);
  range.disabled = runs.length < 2;
  const run = runs[index];
  $('#run-label').textContent = run ? run.label : 'No runs';
  const bits = run
    ? [
        `${index + 1}/${runs.length}`,
        run.branch && `⎇ ${run.branch}`,
        run.commit && `#${run.commit}`,
        relTime(run.startedAt),
      ].filter(Boolean)
    : [];
  $('#run-sub').textContent = bits.join(' · ');
  $<HTMLButtonElement>('#run-prev').disabled = index <= 0;
  $<HTMLButtonElement>('#run-next').disabled = index >= runs.length - 1;
  $('#btn-summon').hidden = !canSummon;
}

// ---------------------------------------------------------------- details drawer
export function renderDetails(g: Grave | null, runs: readonly Run[], runIndex: number) {
  const drawer = $('#details');
  const body = $('#details-body');
  if (!g) {
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    return;
  }
  const historyCells = g.history
    .map((o, i) => {
      const run = runs[runIndex - g.history.length + 1 + i];
      const cls = `${o ?? 'missing'}${i === g.history.length - 1 ? ' current' : ''}`;
      return `<i class="${cls}" title="${esc(`${run?.label ?? ''}: ${o ?? 'not run'}`)}"></i>`;
    })
    .join('');
  const t = g.latest;
  body.innerHTML = `
    <span class="d-kind ${g.spirit}"><i class="dot ${g.spirit}"></i>${SPIRIT_LABEL[g.spirit]}</span>
    <h2 class="d-title">${esc(g.name)}</h2>
    <div class="d-path">${esc([g.file, ...g.suite].join(' › '))}</div>
    <p class="d-epitaph">${esc(epitaph(g, runs, runIndex))}</p>
    <div class="d-stats">
      <div><b>${ms(t.durationMs)}</b><span>Duration</span></div>
      <div><b>${t.retries}</b><span>Retries</span></div>
      <div><b>${pct(g.flakiness)}</b><span>Flakiness</span></div>
    </div>
    <div class="d-section">Last ${g.history.length} runs</div>
    <div class="d-history" role="img" aria-label="${esc(g.history.map((o) => o ?? 'not run').join(', '))}">${historyCells}</div>
    ${t.failureMessages.length ? `<div class="d-section">Cause of death</div><pre class="d-pre">${esc(t.failureMessages.join('\n\n'))}</pre>` : ''}
    ${t.notes?.length ? `<div class="d-section">Steps</div><ul class="d-notes">${t.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    ${t.url && /^https?:\/\//i.test(t.url) ? `<a class="d-link" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">${/github\.com/i.test(t.url) ? 'Open on GitHub ↗' : 'Open run ↗'}</a>` : ''}
  `;
  const wasOpen = drawer.classList.contains('open');
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  if (!reduced) {
    gsap.from(body.children, { opacity: 0, y: 12, duration: 0.4, stagger: 0.04, ease: 'power2.out', delay: wasOpen ? 0 : 0.15 });
  }
}

// ---------------------------------------------------------------- ledger
export function renderLedger(graves: readonly Grave[], selectedId: string | null, onPick: (id: string) => void) {
  const list = $('#ledger-list');
  $('#ledger-count').textContent = `${graves.length} test${graves.length === 1 ? '' : 's'}`;
  const frag = document.createDocumentFragment();
  if (graves.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No graves match. The dead are hiding.';
    frag.append(li);
  }
  const sorted = [...graves].sort(
    (a, b) => a.file.localeCompare(b.file) || SPIRIT_ORDER[a.spirit] - SPIRIT_ORDER[b.spirit] || a.name.localeCompare(b.name),
  );
  let file = '';
  for (const g of sorted) {
    if (g.file !== file) {
      file = g.file;
      const h = document.createElement('li');
      h.className = 'file';
      h.textContent = file;
      frag.append(h);
    }
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'row';
    b.dataset.id = g.id;
    if (g.id === selectedId) b.setAttribute('aria-current', 'true');
    b.setAttribute('aria-label', `${SPIRIT_LABEL[g.spirit]}: ${g.name}`);
    b.innerHTML = `<i class="dot ${g.spirit}"></i><span class="name">${esc(g.name)}</span><span class="ms">${ms(g.latest.durationMs)}</span>`;
    b.addEventListener('click', () => onPick(g.id));
    li.append(b);
    frag.append(li);
  }
  list.replaceChildren(frag);
}

export function setLedgerOpen(open: boolean) {
  const el = $('#ledger');
  el.classList.toggle('open', open);
  el.setAttribute('aria-hidden', String(!open));
  $('#btn-ledger').setAttribute('aria-expanded', String(open));
  if (open && !reduced) {
    const rows = [...el.querySelectorAll('#ledger-list > li')].slice(0, 30);
    gsap.from(rows, { opacity: 0, x: -16, duration: 0.35, stagger: 0.015, ease: 'power2.out', delay: 0.1 });
  }
}

// ---------------------------------------------------------------- tooltip & toasts
export function showTooltip(g: Grave | null, x: number, y: number) {
  const tip = $('#tooltip');
  if (!g) {
    tip.hidden = true;
    return;
  }
  tip.hidden = false;
  tip.innerHTML = `<i class="dot ${g.spirit}"></i> ${esc(g.name)}<small>${esc(g.file)} · ${SPIRIT_LABEL[g.spirit]} · ${ms(g.latest.durationMs)}</small>`;
  const w = tip.offsetWidth;
  const left = Math.min(x, window.innerWidth - w - 24);
  tip.style.left = `${left}px`;
  tip.style.top = `${Math.min(y, window.innerHeight - 80)}px`;
}

export function toast(message: string, kind: 'info' | 'error' | 'good' = 'info', ttl = 4200) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.textContent = message;
  $('#toasts').append(el);
  gsap.fromTo(el, { opacity: 0, y: 20, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: reduced ? 0 : 0.35, ease: 'back.out(2)' });
  gsap.to(el, { opacity: 0, y: -10, delay: ttl / 1000, duration: reduced ? 0 : 0.4, onComplete: () => el.remove() });
}

export function liftVeil() {
  const veil = $('#veil');
  if (reduced) {
    veil.remove();
    return;
  }
  gsap
    .timeline()
    .to('.veil-sub', { opacity: 0, duration: 0.3 })
    .to('.veil-title', { scale: 1.3, opacity: 0, filter: 'blur(12px)', duration: 0.9, ease: 'power2.in' }, '<0.1')
    .to(veil, { opacity: 0, duration: 0.9, ease: 'power1.out', onComplete: () => veil.remove() }, '<0.3')
    .from('.topbar', { y: -30, opacity: 0, duration: 0.6, ease: 'power3.out' }, '<0.2')
    .from('.epitaph', { x: -40, opacity: 0, duration: 0.7, ease: 'power3.out' }, '<0.1')
    .from('.timeline', { y: 40, opacity: 0, duration: 0.7, ease: 'power3.out', clearProps: 'transform' }, '<0.1');
}
