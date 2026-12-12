import { games, type GameEntry } from '../games/registry';
import { dailyProgress, dailyTarget, localDay, watchDaily } from '../core/daily';
import { formatCount } from '../core/hud';
import { load, namespace } from '../core/storage';
import { setTheme, themePreference, type Theme } from '../core/theme';

function personalRecord(id: GameEntry['id']) {
  const store = namespace(id === '2048' ? 'game2048' : id);
  const best = store.load<number>('best', 0);
  const score = best ? 'Best ' + best.toLocaleString() : 'No record yet';
  switch (id) {
    case 'cargo': {
      const run = store.load<{ level: number; moves: number } | null>('run', null);
      const count = Object.keys(store.load('stars', {}) ?? {}).length;
      return { text: 'Island ' + ((run?.level ?? 0) + 1) + ' · ' + count + ' delivered', resume: !!run?.moves };
    }
    case 'pushball': {
      const wins = store.load<number>('wins', 0), matches = store.load<number>('matches', 0);
      return { text: formatCount(wins, 'win') + ' · ' + formatCount(matches, 'match', 'matches') };
    }
    case 'lightsout': {
      const run = store.load<{ level: number; moves: number } | null>('state-v2', null);
      return { text: 'Puzzle ' + (run?.level ?? 1) + ' · ' + formatCount(run?.moves ?? 0, 'move'), resume: !!run?.moves };
    }
    case 'sudoku': {
      const time = store.load<number | null>('bestSeconds', null);
      const run = store.load<{ number?: number; puzzleIndex?: number; elapsedSeconds?: number } | null>('state-v2', null);
      const number = run?.number ?? (run?.puzzleIndex ?? 0) + 1;
      const record = time === null ? '' : ' · Best ' + Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0');
      return { text: 'Puzzle ' + number + record, resume: !!run?.elapsedSeconds };
    }
    case 'flappy':
    case 'sky': {
      const flight = store.load<{ mode?: string; state?: { mode: string } } | null>('run', null);
      return { text: score, resume: ['playing', 'paused'].includes(flight?.state?.mode ?? flight?.mode ?? '') };
    }
    default: {
      const run = store.load<{ moves: number } | null>(id === '2048' ? 'state' : 'run', null);
      return { text: score, resume: !!run?.moves };
    }
  }
}

export function mountHub(root: HTMLElement) {
  root.innerHTML = `<main class="hub">
    <header>
      <h1><svg viewBox="0 0 50 44" aria-hidden="true"><path d="M0 38 24 3h24L24 38H0Z" fill="currentColor"/><path d="M0 3h18L9 16Z" fill="var(--coral)"/><path d="M31 38 44 19v19Z" fill="var(--gold)"/></svg>aero<span>play</span></h1>
      <span class="offline-state" role="status"></span>
      <fieldset class="theme-picker"><legend>Theme</legend>
        <label><input type="radio" name="theme" value="postmodern"><span>Postmodern</span></label>
        <label><input type="radio" name="theme" value="jelly"><span>Jelly</span></label>
      </fieldset>
    </header>
    <section class="daily" aria-label="Daily challenges">
      <strong>Daily Three</strong>
      <span class="daily-count" role="status"></span>
      <span class="daily-copy"></span>
      <div class="week" role="img"></div>
    </section>
    <div class="hub-grid"></div>
  </main>`;
  document.title = 'AeroPlay';
  const grid = root.querySelector<HTMLElement>('.hub-grid')!;
  const cards = games.map((entry, index) => {
    const card = document.createElement('button');
    card.className = 'hub-card';
    card.dataset.game = entry.id;
    card.style.setProperty('--accent', entry.accent);
    card.innerHTML = `<span class="card-media">
        <img class="card-preview" alt="">
        <span class="card-edition" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
        <span class="card-return" hidden></span>
      </span>
      <span class="card-caption"><strong>${entry.name}</strong>
        <span class="card-record"></span>
        <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 16h19M16 6l10 10-10 10" stroke="currentColor" stroke-width="2.8" fill="none"/></svg>
      </span>
      <span class="card-goal"><i class="star"></i><span></span><b></b></span>`;
    card.addEventListener('click', () => { location.hash = entry.id; });
    card.setAttribute('aria-keyshortcuts', String(index + 1));
    grid.append(card);
    return { id: entry.id, card, image: card.querySelector('img')!, goal: card.querySelector<HTMLElement>('.card-goal')! };
  });
  function records(change?: StorageEvent) {
    const key = change?.key;
    const all = !key || key === 'aeroplay:last-game';
    const source = !all && key.startsWith('aeroplay:') ? key.split(':')[1] : '';
    const changed = source === 'game2048' ? '2048' : source;
    const recent = load<string>('last-game', '');
    for (const { id, card } of cards) {
      if (!all && id !== changed) continue;
      const record = personalRecord(id);
      const badge = card.querySelector<HTMLElement>('.card-return')!;
      if (recent === id) card.dataset.last = 'true';
      else delete card.dataset.last;
      badge.hidden = recent !== id;
      badge.textContent = record.resume ? 'Continue' : 'Last played';
      card.querySelector('.card-record')!.textContent = record.text;
    }
  }
  records();
  window.addEventListener('storage', records);
  const refresh = () => {
    const day = localDay(), week = Array<number>(7).fill(0);
    for (const { id, card, goal } of cards) {
      const { count, target, label, completed, done } = dailyProgress(id, day);
      for (const stamp of completed) week[6 + stamp - day]++;
      card.dataset.done = String(done);
      goal.querySelector('span')!.textContent = label;
      goal.querySelector('b')!.textContent = done ? 'Done' : count ? count + '/' + target : '';
    }
    const total = week[6];
    const completed = total >= dailyTarget;
    const summary = root.querySelector<HTMLElement>('.daily')!;
    summary.dataset.done = String(completed);
    summary.querySelector('.daily-count')!.textContent = completed ? formatCount(total, 'goal') : total + ' / ' + dailyTarget;
    summary.querySelector('.daily-copy')!.textContent = total === games.length ? 'All 8 complete!' : completed ? 'Day complete!' : 'Finish any 3 goals';
    const strip = summary.querySelector('.week')!;
    strip.setAttribute('aria-label', week.filter(n => n >= dailyTarget).length + ' of the last 7 days complete');
    strip.replaceChildren(...week.map((earned, i) => {
      const slot = document.createElement('span');
      const date = new Date((day - 6 + i) * 86400000);
      slot.textContent = 'SMTWTFS'[date.getUTCDay()];
      slot.title = date.toLocaleDateString('en', { timeZone: 'UTC', month: 'short', day: 'numeric' }) + ' · ' + formatCount(earned, 'goal');
      slot.classList.toggle('complete', earned >= dailyTarget);
      return slot;
    }));
  };
  const stop = watchDaily(refresh);
  function showPreviews(theme: Theme) {
    for (const { id, image } of cards)
      image.src = '/assets/previews/' + id + (theme === 'jelly' ? '-jelly' : '') + '.jpg';
  }
  const theme = themePreference();
  showPreviews(theme);
  root.querySelectorAll<HTMLInputElement>('.theme-picker input').forEach(choice => {
    choice.checked = choice.value === theme;
    choice.addEventListener('change', () => {
      if (!choice.checked) return;
      const selection = choice.value === 'jelly' ? 'jelly' : 'postmodern';
      setTheme(selection);
      showPreviews(selection);
    });
  });
  const keyboard = (event: KeyboardEvent) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.repeat) return;
    if (/^[1-8]$/.test(event.key)) cards[Number(event.key) - 1].card.click();
    if (!(event.target instanceof HTMLButtonElement)) return;
    const index = cards.findIndex(({ card }) => card === event.target);
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    if (index >= 0 && offset) {
      event.preventDefault();
      cards[index + offset]?.card.focus();
    }
  };
  window.addEventListener('keydown', keyboard);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const status = root.querySelector('.offline-state')!;
    void navigator.serviceWorker.ready.then(() => { status.textContent = 'Offline ready'; });
  }
  return () => {
    stop();
    window.removeEventListener('storage', records);
    window.removeEventListener('keydown', keyboard);
  };
}
