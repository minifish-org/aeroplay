import { formatCount, type HUD } from '../../core/hud';
import { FLIGHT, type FlappyModel } from './model';
export function createFlappyHUD(hud: HUD, model: FlappyModel, human: (input: unknown) => void, utility: (input: unknown) => void, personal: () => boolean) {
  const pause = hud.button('pause', 'Pause', 'pause', () => utility('pause'));
  const restart = hud.button('restart', 'Restart', 'restart', () => utility('retry'));
  hud.intro('flappy', 'Tap or press Space. Gold centers earn 2 points.');
  return () => {
    hud.stats({ Score: model.score, Best: model.best, Gates: model.passed });
    hud.insight(model.mode === 'ready' ? 'Tap or Space to fly' : model.streak ? 'Perfect ×' + model.streak : (model.score - model.passed) + ' perfect');
    restart.disabled = !personal();
    restart.hidden = model.mode !== 'paused';
    pause.hidden = !personal() || model.mode !== 'playing';
    if (model.mode === 'over') {
      const title = model.y - FLIGHT.radius < 0 ? 'Too high' : model.y + FLIGHT.radius > FLIGHT.ground ? 'Grounded' : 'Pipe hit';
      const result = formatCount(model.score, 'point') + ' · ' + formatCount(model.passed, 'gate') + ' · Best streak ' + model.longest;
      hud.panel(title, result, personal() ? [
        { label: 'Try again', symbol: 'play', press: () => human('flap') },
        ...(model.seed === null ? [] : [{ label: 'Same route', symbol: 'restart', press: () => human('replay') }])
      ] : []);
    } else if (model.mode === 'paused')
      hud.panel('Paused', '', personal() ? [{ label: 'Resume', symbol: 'play', press: () => utility('resume') }] : []);
    else
      hud.panel('');
  };
}
