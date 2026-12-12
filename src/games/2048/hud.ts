import { formatCount } from '../../core/hud';
import type { GameContext } from '../../core/loop';
import type { MergeModel } from './model';
export function createHUD({ hud, player }: GameContext, model: MergeModel) {
  const submit = (input: string) => { player.submitHumanInput(input); };
  const restart = hud.button('restart', 'Restart', 'restart', () => submit('restart'));
  const undo = hud.button('undo', 'Undo', 'undo', () => submit('undo'));
  const redo = hud.button('redo', 'Redo', 'redo', () => submit('redo'));
  let highest = model.summary().highest, lastMoves = model.moves, feedbackUntil = 0;
  hud.intro('2048', 'Swipe or use arrows to merge equal tiles.');
  const refresh = () => {
    const s = model.summary();
    hud.stats({ Score: s.score, Best: s.best, Tile: s.highest });
    const merges = model.changes.filter(change => change.merged);
    const gain = merges.reduce((sum, change) => sum + change.value, 0);
    hud.insight(gain ? (merges.length > 1 ? merges.length + ' merges · ' : '') + '+' + gain : 'Next tile ' + s.highest * 2);
    if (s.moves === 0 && lastMoves > 0) {
      highest = s.highest;
      feedbackUntil = 0;
    }
    if (s.moves > lastMoves && s.highest > highest) {
      highest = s.highest;
      if (highest >= 128) {
        hud.notice(highest >= 2048 ? highest + '! Keep going.' : highest + ' tile!');
        feedbackUntil = model.clock + 1.6;
      }
    }
    if (!feedbackUntil || model.clock >= feedbackUntil || model.mode === 'over') {
      hud.notice('');
      feedbackUntil = 0;
    }
    lastMoves = s.moves;
    undo.disabled = !s.undoCount || player.type === 'ai';
    restart.disabled = player.type === 'ai';
    redo.disabled = !s.redoCount || model.mode !== 'playing';
    redo.hidden = player.type === 'ai' || model.mode === 'over';
    undo.hidden = restart.hidden = model.mode === 'over';
    if (model.mode === 'over')
      hud.panel('No moves left', formatCount(model.score, 'point') + ' · ' + s.highest + ' best tile', player.type === 'ai' ? [] : [
        ...(s.undoCount ? [{ label: 'Undo', symbol: 'undo', press: () => submit('undo') }] : []),
        { label: 'New game', symbol: 'restart', press: () => submit('restart') }
      ]);
    else if (model.mode === 'paused')
      hud.panel('Paused', '', player.type === 'ai' ? [] : [{ label: 'Resume', press: () => player.resume() }]);
    else
      hud.panel('');
  };
  return Object.assign(refresh, { active: () => feedbackUntil > model.clock && model.mode === 'playing' });
}
