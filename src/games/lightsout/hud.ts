import { formatCount } from '../../core/hud';
import type { GameContext } from '../../core/loop';
import type { LightsModel } from './model';
export function createHUD({ hud, player }: GameContext, model: LightsModel, cursor: () => number) {
  const submit = (input: string) => { player.submitHumanInput(input); };
  const undo = hud.button('undo', 'Undo', 'undo', () => submit('undo')), hint = hud.button('hint', 'Hint', 'hint', () => submit('hint'));
  const retry = hud.button('restart', 'Retry', 'restart', () => submit('retry'));
  hud.intro('lightsout', 'Turn off all lamps. Each tap flips a cross.');
  return () => {
    const s = model.summary();
    hud.stats({ Puzzle: s.level + ' · ' + s.size + '×' + s.size, Moves: s.moves + ' / ' + s.par });
    const cell = cursor();
    if (cell >= 0 && model.mode === 'playing') {
      let on = 0, off = 0;
      model.board.forEach((value, i) => {
        const dx = i % s.size - cell % s.size, dy = Math.floor(i / s.size) - Math.floor(cell / s.size);
        if (Math.abs(dx) + Math.abs(dy) <= 1) value ? off++ : on++;
      });
      hud.insight(off + ' off · ' + on + ' on');
      hud.selection('Row ' + (1 + Math.floor(cell / s.size)) + ', column ' + (1 + cell % s.size) +
        (model.board[cell] ? ', lit. ' : ', unlit. ') + off + ' off and ' + on + ' on.');
    } else {
      hud.insight(s.lit + ' lit');
      hud.selection(model.mode === 'won' ? 'Puzzle solved.' : 'Move with arrows. Enter or Space toggles a lamp.');
    }
    undo.disabled = !s.undoCount || player.type === 'ai';
    hint.disabled = model.mode !== 'playing' || player.type === 'ai';
    retry.disabled = player.type === 'ai';
    hint.hidden = retry.hidden = model.mode === 'won';
    if (model.mode === 'won')
      hud.panel('Lights out', formatCount(s.stars, 'star') + ' · ' + formatCount(s.moves, 'move') + (s.hintsUsed ? ' · Hint used' : ''), player.type === 'ai' ? [] : [
        { label: 'Next puzzle', symbol: 'next', press: () => submit('next') },
        { label: 'Retry', symbol: 'restart', press: () => submit('retry') }
      ]);
    else if (model.mode === 'paused')
      hud.panel('Paused', '', player.type === 'ai' ? [] : [{ label: 'Resume', press: () => player.resume() }]);
    else
      hud.panel('');
  };
}
