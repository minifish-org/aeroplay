import { formatCount, type HUD } from '../../core/hud';
import type { Match3Model } from './model';
const shapes = ['circle', 'triangle', 'diamond', 'cross', 'square'];
export function createMatch3HUD(hud: HUD, model: Match3Model, utility: (input: unknown) => void, personal: () => boolean) {
  const hint = hud.button('hint', 'Hint', 'hint', () => utility('hint'));
  const restart = hud.button('restart', 'Restart', 'restart', () => utility('retry'));
  hud.intro('match3', 'Swap neighbors to match 3. Chains multiply points.');
  return (cursor: number) => {
    const selected = model.selected;
    const focus = cursor >= 0 ? { x: cursor % 8, y: Math.floor(cursor / 8) } : selected;
    if (focus) {
      const { x, y } = focus;
      const state = selected ? (selected.x === x && selected.y === y ? ' Selected.' : ' Choose a neighbor.') : '';
      hud.selection('Row ' + (y + 1) + ', column ' + (x + 1) + ', ' + shapes[model.grid[y][x]] + '.' + state);
    } else hud.selection('Move with arrows. Enter or Space selects a gem.');
    const busy = model.phase === 'clearing' || model.phase === 'falling', summary = model.summary();
    hud.stats({ Score: model.score, Best: model.best, Moves: model.moves, Pace: summary.pace });
    hud.insight(model.movePoints ? model.moveGems + ' gems · ×' + model.multiplier + ' · +' + model.movePoints : 'Swap neighbors');
    hint.disabled = !personal() || busy || model.mode !== 'playing';
    restart.disabled = !personal() || busy;
    hud.notice(model.shuffled ? 'No swap left · board reshuffled' : '');
    if (model.mode === 'paused')
      hud.panel('Paused', formatCount(summary.score, 'point') + ' in ' + formatCount(summary.moves, 'move'), personal() ? [{ label: 'Resume', press: () => utility('resume') }] : []);
    else
      hud.panel('');
  };
}
