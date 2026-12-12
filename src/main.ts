import { games } from './games/registry';
import { mountHub } from './hub/hub';
import { getStage, reducedMotionPreference } from './core/stage';
import { HUD } from './core/hud';
import { Player, HumanPlayer, TamevPlayer } from './ai/player';
import { namespace, save, setPlayProfile, type PlayProfile } from './core/storage';
import { themeAccent, themePreference } from './core/theme';
import '../styles/tokens.css';
import '../styles/hub.css';
import '../styles/game.css';
const root = document.querySelector<HTMLElement>('#app')!;
document.documentElement.dataset.theme = themePreference();
let dispose = () => { }, version = 0;
async function route(profile: PlayProfile = 'human') {
  document.documentElement.dataset.motion = reducedMotionPreference(themePreference()) ? 'reduce' : 'full';
  const ticket = ++version;
  dispose();
  dispose = () => { };
  const entry = games.find(game => game.id === location.hash.slice(1));
  if (!entry) {
    setPlayProfile('human');
    const returning = root.querySelector<HTMLElement>('.game-stage')?.dataset.game;
    dispose = mountHub(root);
    if (returning) root.querySelector<HTMLButtonElement>('.hub-card[data-game="' + returning + '"]')?.focus({ preventScroll: true });
    return;
  }
  if (entry.id === 'pushball')
    profile = 'human';
  const claim = setPlayProfile(profile);
  const player = new Player(profile === 'ai' ? new TamevPlayer() : new HumanPlayer(), claim);
  const hud = new HUD(root, entry, player, () => { location.hash = 'hub'; });
  hud.element.dataset.game = entry.id;
  const close = () => { player.dispose(); hud.dispose(); };
  dispose = close;
  hud.element.style.setProperty('--accent', themeAccent(entry.accent, themePreference()));
  try {
    const stage = getStage();
    const closeStage = () => { close(); stage.clear(); };
    dispose = closeStage;
    stage.mount(hud.element, hud.playArea);
    hud.notice('Opening game…');
    const module = await entry.load();
    if (ticket !== version) {
      player.dispose();
      return;
    }
    hud.notice('');
    save('last-game', entry.id);
    document.title = entry.name + ' · AeroPlay';
    const teardown = module.default({ entry, stage, hud, store: namespace(entry.id === '2048' ? 'game2048' : entry.id), player,
      returnPersonal: () => { void route('human'); } });
    dispose = () => { teardown(); closeStage(); };
    stage.renderer.domElement.focus({ preventScroll: true });
    if (profile === 'ai')
      player.start();
  }
  catch (error) {
    player.dispose();
    if (ticket !== version) return;
    hud.panel('Could not open game', 'Please try again.', [{ label: 'Back', symbol: 'back', press: () => { location.hash = 'hub'; } }]);
    console.error(error);
  }
}
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/service-worker.js').catch(error => console.warn(error)); });
window.addEventListener('hashchange', () => { void route(); });
window.addEventListener('keydown', event => { if (event.metaKey || event.ctrlKey || event.altKey || event.key.toLowerCase() !== 'f' || event.repeat || event.target instanceof HTMLElement && event.target.closest('button,select,input'))
  return; if (document.fullscreenElement)
  void document.exitFullscreen();
else
  void document.documentElement.requestFullscreen?.(); });
void route();
