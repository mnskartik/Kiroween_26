// Self-hosted fonts (latin subsets): no third-party requests, works offline and under a strict CSP.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import '@fontsource/creepster/latin-400.css';
import './styles.css';
import gsap from 'gsap';
import { buildSnapshot, normaliseRuns, stats } from './domain/history';
import type { CryptSnapshot, Grave, Run, SourceKind, Spirit } from './domain/types';
import { parseAnyReport } from './domain/vitest';
import { demoRun } from './feeds/demo';
import { FeedError, loadDemo, loadFile, loadGithub, loadSelf } from './feeds/sources';
import { Crypt } from './scene/Crypt';
import {
  $,
  liftVeil,
  renderDetails,
  renderHealth,
  renderLedger,
  renderTimeline,
  setLedgerOpen,
  setPanelsReducedMotion,
  showTooltip,
  toast,
} from './ui/panels';

// ------------------------------------------------------------------ state
type SourceTab = SourceKind | 'upload';

interface State {
  source: SourceKind;
  runs: Run[];
  runIndex: number;
  snapshot: CryptSnapshot;
  hidden: Set<Spirit>;
  query: string;
  selectedId: string | null;
  ledgerOpen: boolean;
}

// New tweens on the same property replace older ones, so fast scrubbing never leaves tweens fighting.
gsap.defaults({ overwrite: 'auto' });

const params = new URLSearchParams(location.search);
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = motionQuery.matches || params.has('still');
// `?lite` (or a weak CPU) drops bloom, shadows and antialiasing for older devices.
const lowPower = params.has('lite') || (navigator.hardwareConcurrency ?? 8) <= 4;
setPanelsReducedMotion(reducedMotion);

const state: State = {
  source: 'demo',
  runs: [],
  runIndex: -1,
  snapshot: { runs: [], runIndex: -1, graves: [] },
  hidden: new Set(),
  query: '',
  selectedId: null,
  ledgerOpen: false,
};

// ------------------------------------------------------------------ scene
let crypt: Crypt | null = null;
try {
  crypt = new Crypt({
    canvas: $<HTMLCanvasElement>('#crypt'),
    reducedMotion,
    lowPower,
    fixedQuality: params.has('hq'),
    onHover: (g, x, y) => showTooltip(g, x, y),
    onContextLost: () => toast('The graphics context was lost. Reload if the graveyard does not return.', 'error', 8000),
    onSelect: (g) => {
      state.selectedId = g?.id ?? null;
      showTooltip(null, 0, 0);
      renderDetails(g, state.snapshot.runs, state.snapshot.runIndex);
      if (state.ledgerOpen) renderLedger(visibleGraves(), state.selectedId, pick);
    },
  });
} catch (err) {
  console.error(err);
  document.documentElement.classList.add('webgl-fallback');
  state.ledgerOpen = true;
  toast('WebGL is unavailable here, so the graveyard is shown as a ledger.', 'error', 8000);
}

motionQuery.addEventListener('change', (e) => {
  reducedMotion = e.matches;
  setPanelsReducedMotion(reducedMotion);
  crypt?.setReducedMotion(reducedMotion);
});

// ------------------------------------------------------------------ derived views
function matches(g: Grave): boolean {
  if (state.hidden.has(g.spirit)) return false;
  if (!state.query) return true;
  const hay = `${g.name} ${g.file} ${g.suite.join(' ')}`.toLowerCase();
  return state.query
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}

const visibleGraves = () => state.snapshot.graves.filter(matches);

function render() {
  state.snapshot = buildSnapshot(state.runs, state.runIndex);
  state.runIndex = state.snapshot.runIndex;
  const s = stats(state.snapshot.graves);
  crypt?.setGraves(state.snapshot.graves);
  crypt?.setFilter(matches);
  renderHealth(s);
  renderTimeline(state.snapshot.runs, state.runIndex, state.source === 'demo');
  renderLedger(visibleGraves(), state.selectedId, pick);
  const sel = state.snapshot.graves.find((g) => g.id === state.selectedId) ?? null;
  if (state.selectedId && !sel) state.selectedId = null;
  renderDetails(sel, state.snapshot.runs, state.runIndex);
  setLedgerOpen(state.ledgerOpen);
}

function refilter() {
  crypt?.setFilter(matches);
  renderLedger(visibleGraves(), state.selectedId, pick);
}

function pick(id: string) {
  state.selectedId = id;
  if (crypt) crypt.focus(id);
  else renderDetails(state.snapshot.graves.find((g) => g.id === id) ?? null, state.snapshot.runs, state.runIndex);
  if (matchMedia('(max-width: 820px)').matches) {
    state.ledgerOpen = false;
    setLedgerOpen(false);
  }
}

function setRuns(source: SourceKind, runs: Run[], label?: string) {
  state.source = source;
  state.runs = normaliseRuns(runs);
  state.runIndex = state.runs.length - 1;
  for (const b of document.querySelectorAll<HTMLButtonElement>('.sources button')) {
    b.setAttribute('aria-pressed', String(b.dataset.source === source || (source === 'vitest' && b.dataset.source === 'upload')));
  }
  $('#live-badge').hidden = !(import.meta.hot && source === 'self');
  const switched = booted && state.snapshot.runs[0]?.id !== state.runs[0]?.id;
  render();
  // A new graveyard has a new size: re-frame it (the first load does its own swoop).
  if (switched) crypt?.frameAll();
  if (label) toast(label, 'good');
}

function setUrl(p: Record<string, string | undefined>) {
  const u = new URL(location.href);
  u.search = '';
  for (const [k, v] of Object.entries(p)) if (v) u.searchParams.set(k, v);
  history.replaceState(null, '', u);
}

// ------------------------------------------------------------------ sources
let inflight: AbortController | null = null;

async function load(tab: SourceTab, opts: Record<string, string> = {}) {
  inflight?.abort();
  inflight = new AbortController();
  const signal = inflight.signal;
  try {
    switch (tab) {
      case 'demo':
        setUrl({});
        setRuns('demo', loadDemo());
        break;
      case 'self': {
        const runs = await loadSelf(signal);
        setUrl({ source: 'self' });
        setRuns('self', runs, `Unearthed ${runs.length} run${runs.length === 1 ? '' : 's'} of this repo's own tests.`);
        break;
      }
      case 'github': {
        if (!opts.repo) return openGithubDialog();
        toast(`Digging up ${opts.repo}…`);
        const token = sessionStorage.getItem('crypt-gh-token') ?? undefined;
        const runs = await loadGithub({
          repo: opts.repo,
          branch: opts.branch || undefined,
          workflow: opts.workflow || undefined,
          runs: Number(opts.runs) || 12,
          token,
          signal,
        });
        setUrl({ source: 'github', repo: opts.repo, branch: opts.branch, workflow: opts.workflow, runs: opts.runs });
        setRuns('github', runs, `Raised ${runs.length} workflow runs from ${opts.repo}.`);
        break;
      }
      case 'upload':
        $<HTMLInputElement>('#file-input').click();
        break;
      case 'vitest':
        break;
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') return;
    console.error(err);
    toast(err instanceof FeedError ? err.message : 'The spirits could not be reached (network error).', 'error', 6500);
    if (state.runs.length === 0) setRuns('demo', loadDemo());
  }
}

async function uploadFiles(files: FileList | File[]) {
  const list = [...files];
  if (!list.length) return;
  try {
    const batches = await Promise.all(list.map(loadFile));
    // Several reports uploaded together form a history; a single one is appended to earlier uploads.
    const prior = state.source === 'vitest' ? state.runs : [];
    const runs = [...prior, ...batches.flat()];
    setUrl({});
    setRuns('vitest', runs, `Buried ${batches.flat().length} report${batches.flat().length === 1 ? '' : 's'}.`);
  } catch (err) {
    toast(err instanceof FeedError ? err.message : 'Could not read that file.', 'error', 6500);
  }
}

// ------------------------------------------------------------------ GitHub dialog
const ghDialog = $<HTMLDialogElement>('#gh-dialog');
const ghForm = $<HTMLFormElement>('#gh-form');

function openGithubDialog() {
  const f = ghForm.elements as unknown as Record<string, HTMLInputElement>;
  f.repo!.value = params.get('repo') ?? f.repo!.value;
  f.token!.value = sessionStorage.getItem('crypt-gh-token') ?? '';
  ghDialog.showModal();
  if (!reducedMotion) gsap.from(ghDialog, { opacity: 0, y: 24, scale: 0.97, duration: 0.35, ease: 'power3.out' });
}

ghForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(ghForm)) as Record<string, string>;
  if (data.token) sessionStorage.setItem('crypt-gh-token', data.token.trim());
  else sessionStorage.removeItem('crypt-gh-token');
  delete data.token;
  ghDialog.close();
  void load('github', data);
});
$('#gh-cancel').addEventListener('click', () => ghDialog.close());
for (const b of ghDialog.querySelectorAll<HTMLButtonElement>('[data-repo]')) {
  b.addEventListener('click', () => {
    (ghForm.elements.namedItem('repo') as HTMLInputElement).value = b.dataset.repo!;
  });
}

// ------------------------------------------------------------------ controls
for (const b of document.querySelectorAll<HTMLButtonElement>('.sources button')) {
  b.addEventListener('click', () => void load(b.dataset.source as SourceTab));
}
$<HTMLInputElement>('#file-input').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.files) void uploadFiles(input.files);
  input.value = '';
});

// Drag a report anywhere onto the graveyard.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files.length) void uploadFiles(e.dataTransfer.files);
});

for (const chip of document.querySelectorAll<HTMLButtonElement>('.chip')) {
  chip.addEventListener('click', () => {
    const s = chip.dataset.spirit as Spirit;
    if (state.hidden.has(s)) state.hidden.delete(s);
    else state.hidden.add(s);
    chip.setAttribute('aria-pressed', String(!state.hidden.has(s)));
    refilter();
  });
}

let searchTimer: ReturnType<typeof setTimeout> | undefined;
$<HTMLInputElement>('#search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = (e.target as HTMLInputElement).value.trim();
    refilter();
  }, 120);
});

function stepRun(delta: number) {
  const next = Math.min(Math.max(state.runIndex + delta, 0), state.runs.length - 1);
  if (next === state.runIndex) return;
  state.runIndex = next;
  render();
}
$('#run-prev').addEventListener('click', () => stepRun(-1));
$('#run-next').addEventListener('click', () => stepRun(1));
// Dragging the slider fires many input events; render at most once per frame.
let scrubFrame = 0;
$<HTMLInputElement>('#run-range').addEventListener('input', (e) => {
  const value = Number((e.target as HTMLInputElement).value);
  cancelAnimationFrame(scrubFrame);
  scrubFrame = requestAnimationFrame(() => {
    if (value === state.runIndex) return;
    state.runIndex = value;
    render();
  });
});

function summon() {
  if (state.source !== 'demo') return;
  const nextIndex = state.runs.length;
  state.runs = [...state.runs, demoRun(nextIndex)];
  state.runIndex = state.runs.length - 1;
  render();
  const s = stats(state.snapshot.graves);
  toast(`Night ${nextIndex + 1} falls: ${s.counts.tombstone} dead, ${s.counts.ghost} haunting.`);
}
$('#btn-summon').addEventListener('click', summon);

$('#btn-frame').addEventListener('click', () => crypt?.frameAll());
$('#btn-ledger').addEventListener('click', () => {
  state.ledgerOpen = !state.ledgerOpen;
  setLedgerOpen(state.ledgerOpen);
  if (state.ledgerOpen) $('#ledger').focus();
});
$('#ledger-close').addEventListener('click', () => {
  state.ledgerOpen = false;
  setLedgerOpen(false);
});
$('#details-close').addEventListener('click', () => crypt ? crypt.focus(null) : renderDetails(null, [], 0));
const helpDialog = $<HTMLDialogElement>('#help-dialog');
$('#btn-help').addEventListener('click', () => helpDialog.showModal());

// Swipe the bottom-sheet drawer down to dismiss it on touch screens.
{
  const drawer = $('#details');
  let startY = 0;
  drawer.addEventListener('touchstart', (e) => (startY = e.touches[0]!.clientY), { passive: true });
  drawer.addEventListener('touchend', (e) => {
    const dy = e.changedTouches[0]!.clientY - startY;
    if (dy > 70 && drawer.scrollTop <= 0) $('#details-close').click();
  });
}

window.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable;
  if (e.key === 'Escape') {
    if (typing) (t as HTMLInputElement).blur();
    if (state.selectedId) crypt?.focus(null);
    else if (state.ledgerOpen) $('#ledger-close').click();
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  switch (e.key) {
    case '/':
      e.preventDefault();
      $('#search').focus();
      break;
    case 'l':
    case 'L':
      $('#btn-ledger').click();
      break;
    case 'f':
    case 'F':
      crypt?.frameAll();
      break;
    case 'n':
    case 'N':
      summon();
      break;
    case 'ArrowLeft':
      stepRun(-1);
      break;
    case 'ArrowRight':
      stepRun(1);
      break;
    case '?':
      helpDialog.showModal();
      break;
  }
});

// ------------------------------------------------------------------ live feed (dev server)
if (import.meta.hot) {
  import.meta.hot.on('crypt:results', (data: unknown) => {
    if (state.source !== 'self') {
      toast('New local test results arrived — switch to “This repo” to see them.');
      return;
    }
    try {
      const runs = parseAnyReport(data, 'self');
      const before = state.runs.length;
      setRuns('self', runs);
      if (runs.length >= before) toast('The graveyard stirs — fresh test results.', 'good');
    } catch (err) {
      console.error(err);
    }
  });
}

// ------------------------------------------------------------------ boot
let booted = false;

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast('Something went bump in the night. Try again.', 'error');
});

async function boot() {
  // Plot labels are drawn to canvas, so wait briefly for the web fonts to be ready.
  await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1200))]);
  const src = params.get('source');
  if (src === 'github' && params.get('repo')) {
    setRuns('demo', loadDemo());
    await load('github', Object.fromEntries(params) as Record<string, string>);
  } else if (src === 'self') {
    await load('self');
  } else {
    setRuns('demo', loadDemo());
  }
  liftVeil();
  booted = true;
}

void boot();
