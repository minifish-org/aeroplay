import { formatCount, type HUD } from '../../core/hud';
import { joystick } from '../../core/input';
import { DASH_COOLDOWN, idleAction, normalizeAction, type Action, type PushballRun } from './model';
export function pushballHUD(hud: HUD, model: PushballRun, start: () => void, pause: () => void, retry: () => void, available = () => true, direction = (x: number, y: number) => ({ x, y })) {
  let action = idleAction();
  const held = new Set<string>();
  const bank = hud.bank('arena', 150), stick = document.createElement('div');
  bank.append(stick);
  const pad = joystick(stick, (x, y) => { action = { ...action, x, y }; });
  const dash = hud.button('dash', 'Dash', 'boost', () => { action.dash = true; }, bank), pauseButton = hud.button('pause', 'Pause', 'pause', pause), retryButton = hud.button('retry-ai', 'Retry AI', 'restart', retry);
  dash.addEventListener('pointerdown', event => { if (event.button === 0 && !dash.disabled) { event.preventDefault(); action.dash = true; } });
  dash.addEventListener('click', event => { if (event.detail > 0) event.stopImmediatePropagation(); }, true);
  dash.addEventListener('pointercancel', () => { action.dash = false; });
  const charge = document.createElement('progress');
  charge.max = 1;
  charge.setAttribute('aria-label', 'Dash charge');
  charge.style.cssText = 'width:28px;height:5px';
  dash.append(charge);
  const reset = () => { held.clear(); action = idleAction(); pad.reset(); };
  const down = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || hud.element.querySelector('.hud-more[open]')) return;
    const key = event.key.toLowerCase();
    if (key === ' ' && event.target instanceof Element && event.target.closest('button,summary')) return;
    if ((key === 'p' || key === 'escape') && !event.repeat) {
      event.preventDefault();
      pause();
    } else if (model.mode === 'playing' && ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
      event.preventDefault();
      held.add(key);
    } else if (key === ' ' && model.mode === 'playing') {
      event.preventDefault();
      if (!event.repeat) action.dash = true;
    }
  };
  const up = (event: KeyboardEvent) => { held.delete(event.key.toLowerCase()); };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', reset);
  window.addEventListener('resize', reset);
  const instructions = matchMedia('(pointer: coarse)').matches
    ? 'Move with the stick. Tap Dash to follow the arrow.'
    : 'Move with WASD or arrows. Space dashes where you face.';
  hud.intro('pushball', 'You’re blue. Aim at the coral goal.');
  return {
    read: (): Action => {
      const x = held.size ? Number(held.has('d') || held.has('arrowright')) - Number(held.has('a') || held.has('arrowleft')) : action.x;
      const y = held.size ? Number(held.has('s') || held.has('arrowdown')) - Number(held.has('w') || held.has('arrowup')) : action.y;
      const next = normalizeAction({ ...direction(x, y), dash: action.dash });
      if (next.dash && Math.hypot(next.x, next.y) <= .1) {
        next.x = model.state.robots[0].facingX;
        next.y = model.state.robots[0].facingY;
      }
      action.dash = false;
      return next;
    }, reset,
    refresh: (loading: boolean, error: string, opponentError: string) => {
      const state = model.state, graphics = available();
      hud.stats({ You: state.score[0], TAMEV: state.score[1] });
      const remaining = Math.ceil(state.robots[0].cooldown * 10) / 10;
      hud.insight(state.mode === 'playing' ? remaining ? 'Dash in ' + remaining.toFixed(1) + 's' : 'Dash ready' : 'First to 3');
      pauseButton.hidden = state.mode !== 'playing';
      pauseButton.disabled = !graphics || !['playing', 'paused'].includes(state.mode);
      hud.label(pauseButton, state.mode === 'paused' ? 'Resume' : 'Pause');
      charge.value = Math.max(0, 1 - state.robots[0].cooldown / DASH_COOLDOWN);
      charge.setAttribute('aria-valuetext', state.robots[0].cooldown > 0 ? remaining.toFixed(1) + ' seconds to recharge' : 'Ready');
      dash.disabled = !graphics || state.mode !== 'playing' || state.kickoff > 0 || state.robots[0].cooldown > 0;
      hud.label(dash, state.robots[0].cooldown > 0 ? remaining.toFixed(1) + 's' : 'Dash');
      retryButton.hidden = !opponentError || state.mode !== 'playing';
      hud.notice(error || opponentError || (state.mode === 'playing' && state.kickoff > 0 ? (state.goalSerial ? (state.lastScorer === 0 ? 'You scored!' : 'TAMEV scored') : 'Get ready') + ' · ' + Math.ceil(state.kickoff) : ''));
      const title = loading ? 'Loading TAMEV…' : state.mode === 'ready' ? 'First to three'
        : state.mode === 'paused' ? 'Match paused' : state.mode === 'over' ? state.winner === 0 ? 'You win!' : 'TAMEV wins' : '';
      const detail = state.mode === 'over'
        ? state.score.join('–') + ' · ' + formatCount(model.wins, 'win') + ' / ' + formatCount(model.matches, 'match', 'matches')
        : state.mode === 'ready' ? instructions : '';
      const startLabel = state.mode === 'over' ? 'Play again' : error ? 'Retry loading' : 'Start match';
      hud.panel(title, detail, loading ? [] : state.mode === 'paused' ? [
        { label: 'Continue match', press: pause },
        { label: 'New match', symbol: 'restart', press: start }
      ] : [{ label: startLabel, symbol: 'play', press: start }]);
      if (!hud.helpOpen)
        hud.element.querySelectorAll<HTMLButtonElement>('.hud-panel button').forEach(button => { button.disabled = loading || !graphics; });
    },
    dispose: () => { reset(); pad.dispose(); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', reset); window.removeEventListener('resize', reset); }
  };
}
