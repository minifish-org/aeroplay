import { games } from '../games/registry';
import { load, namespace } from '../core/storage';
import { setTheme, themePreference, type Theme } from '../core/theme';
export function mountHub(root: HTMLElement) {
  root.innerHTML = `<main class="hub"><header><h1>aero<span>play</span></h1><div class="hub-tools">
    <span class="offline-state" role="status"></span>
    <fieldset class="theme-picker"><legend>Theme</legend>
      <label><input type="radio" name="theme" value="postmodern"><span>Postmodern</span></label>
      <label><input type="radio" name="theme" value="jelly"><span>Jelly</span></label>
    </fieldset>
  </div></header><div class="hub-grid"></div></main>`;
  document.title = 'AeroPlay';
  const grid = root.querySelector<HTMLElement>('.hub-grid')!, last = load('last-game', '2048');
  const previews = new Map<string, { image: HTMLImageElement; media: HTMLElement }>();
  function showPreviews(theme: Theme) {
    for (const [id, { image, media }] of previews) {
      const source = '/assets/previews/' + id + (theme === 'jelly' ? '-jelly' : '') + '.jpg';
      image.src = source;
      if (theme === 'jelly')
        media.style.setProperty('--preview-fill', `url(${source})`);
      else
        media.style.removeProperty('--preview-fill');
    }
  }
  function layout() { const phone = Math.min(innerWidth, innerHeight) <= 700, columns = phone && innerHeight > innerWidth ? 2 : 4; grid.style.setProperty('--columns', String(columns)); grid.style.setProperty('--rows', String(8 / columns)); }
  layout();
  window.addEventListener('resize', layout);
  function record(id: string) {
    const store = namespace(id === '2048' ? 'game2048' : id);
    if (id === 'cargo')
      return Object.keys(store.load<Record<string, number>>('stars', {})).length + ' islands delivered';
    if (id === 'pushball')
      return store.load('wins', 0) + ' wins';
    if (id === 'lightsout')
      return 'Puzzle ' + store.load('state-v2', { level: 1 }).level;
    if (id === 'sudoku') {
      const best = store.load<number | null>('bestSeconds', null);
      const puzzle = store.load<{ number?: number }>('state-v2', {}).number ?? 1;
      return (best === null ? 'No record yet' : Math.floor(best / 60) + ':' + String(Math.floor(best % 60)).padStart(2, '0') + ' best') + ' · #' + puzzle;
    }
    const best = store.load<number>('best', 0);
    return best ? 'Best ' + best.toLocaleString() : 'No record yet';
  }
  for (const [index, entry] of games.entries()) {
    const card = document.createElement('button');
    card.className = 'hub-card';
    card.dataset.game = entry.id;
    card.style.setProperty('--accent', entry.accent);
    const image = document.createElement('img');
    image.alt = '';
    image.className = 'card-preview';
    const media = document.createElement('div');
    media.className = 'card-media';
    media.append(image);
    previews.set(entry.id, { image, media });
    const title = document.createElement('strong');
    title.textContent = entry.name;
    const value = document.createElement('span');
    value.textContent = record(entry.id);
    value.className = 'card-record';
    const caption = document.createElement('div');
    caption.className = 'card-caption';
    const edition = document.createElement('span');
    edition.className = 'card-edition';
    edition.textContent = String(index + 1).padStart(2, '0');
    edition.setAttribute('aria-hidden', 'true');
    caption.append(title, value, edition);
    card.append(media, caption);
    if (entry.id === last)
      card.dataset.last = 'true';
    card.addEventListener('click', () => { location.hash = entry.id; });
    grid.append(card);
  }
  const theme = themePreference();
  showPreviews(theme);
  root.querySelectorAll<HTMLInputElement>('.theme-picker input').forEach(choice => {
    choice.checked = choice.value === theme;
    choice.addEventListener('change', () => {
      if (!choice.checked)
        return;
      const selection = choice.value === 'jelly' ? 'jelly' : 'postmodern';
      setTheme(selection);
      showPreviews(selection);
    });
  });
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    void navigator.serviceWorker.ready.then(() => { const state = root.querySelector('.offline-state'); if (state)
      state.textContent = 'Offline ready'; });
  return () => { window.removeEventListener('resize', layout); };
}
