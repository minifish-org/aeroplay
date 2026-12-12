import { formatCount, type HUD } from '../../core/hud';
import type { SudokuModel } from './model';
const time = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, '0')}`;
export function createSudokuHUD(hud: HUD, model: SudokuModel, human: (input: unknown) => void, utility: (input: unknown) => void, personal: () => boolean) {
  const notes = hud.button('notes', 'Notes', 'notes', () => human({ type: 'notes' }));
  const undo = hud.button('undo', 'Undo', 'undo', () => utility('undo'));
  const hint = hud.button('hint', 'Hint · 3', 'hint', () => utility('hint'));
  const next = hud.button('next', 'New', 'next', () => utility('next'));
  const fill = hud.button('fill-notes', 'Fill candidates', 'notes', () => human('fill-notes'));
  hud.primary(fill, false);
  const bank = hud.bank('digits', 190);
  const digits = Array.from({ length: 9 }, (_, index) => hud.button('digit-' + (index + 1), String(index + 1), 'notes', () => human({ type: 'value', value: index + 1 }), bank));
  digits.push(hud.button('erase', 'Erase', 'erase', () => human({ type: 'value', value: 0 }), bank));
  hud.intro('sudoku', 'Choose a cell, then a digit. More can fill notes.');
  return () => {
    const stats = model.summary();
    hud.stats({ Puzzle: stats.number + ' · ' + stats.difficulty, Time: time(stats.elapsedSeconds) });
    hud.insight((81 - stats.filled) + ' empty · ' + formatCount(stats.mistakes, 'error'));
    fill.disabled = !personal() || model.mode !== 'playing';
    fill.hidden = !personal();
    const counts = Array(10).fill(0);
    for (const digit of model.board) counts[digit]++;
    digits.slice(0, 9).forEach((button, index) => {
      const remaining = Math.max(0, 9 - counts[index + 1]);
      const marked = model.selected !== null && model.notes[model.selected].includes(index + 1);
      if (button.dataset.remaining !== String(remaining)) {
        button.dataset.remaining = String(remaining);
        button.setAttribute('aria-description', remaining + ' remaining');
      }
      button.classList.toggle('penciled', marked);
    });
    bank.classList.toggle('note-mode', model.noteMode);
    notes.setAttribute('aria-pressed', String(model.noteMode));
    notes.disabled = !personal() || model.mode !== 'playing';
    undo.disabled = !personal() || !stats.undoCount || model.mode === 'won';
    hint.disabled = !personal() || !model.hints || model.mode !== 'playing';
    next.disabled = !personal();
    hud.label(hint, 'Hint ' + model.hints, 'Hint · ' + model.hints);
    digits.forEach(button => { button.disabled = !personal() || model.mode !== 'playing' || model.selected === null || model.givens.includes(model.selected); });
    if (model.mode === 'won') {
      const best = model.bestSeconds !== null ? ' · Best ' + time(model.bestSeconds) : '';
      hud.panel('Puzzle solved', time(stats.elapsedSeconds) + ' · ' + formatCount(model.mistakes, 'mistake') + best,
        personal() ? [{ label: 'Next puzzle', symbol: 'next', press: () => utility('next') }] : []);
    } else if (model.mode === 'paused')
      hud.panel('Paused', '', personal() ? [{ label: 'Resume', press: () => utility('resume') }] : []);
    else
      hud.panel('');
  };
}
