import { mountRun, type GameContext } from '../../core/loop';
import { boardCursor } from '../../core/input';
import { GameAudio } from '../../core/audio';
import { createLightsOutModel } from './model';
import { createView } from './view';
import { createHUD } from './hud';
export default function mount(context: GameContext) {
  const { stage, hud, store } = context;
  stage.mount(hud.element, hud.playArea, 'board', 6.5, 6.5, 0x20374b);
  const model = createLightsOutModel(store.load('state-v2', null));
  const cursor = boardCursor(() => model.size, () => hud.onChange());
  const focus = () => context.player.type === 'human' ? cursor.cell : -1;
  const render = createView(stage, model, focus), refresh = createHUD(context, model, focus);
  const canvas = stage.renderer.domElement;
  const hover = (event: PointerEvent) => {
    if (context.player.type !== 'human' || model.mode !== 'playing' || !stage.available) return;
    const cell = stage.pick(event.clientX, event.clientY);
    cursor.set(typeof cell === 'number' ? cell : -1);
  };
  const clear = () => cursor.set(-1);
  canvas.addEventListener('pointermove', hover);
  canvas.addEventListener('pointerdown', hover);
  canvas.addEventListener('pointerleave', clear);
  const audio = new GameAudio('lightsout');
  let moves = model.moves, mode = model.mode, level = model.level;
  let previous = [...model.board];
  return mountRun(context, { model, audio,
    keys: (key, repeat) => {
      if (context.player.type !== 'human' || model.mode !== 'playing') return;
      if (key.toLowerCase() === 'z') return 'undo';
      return cursor.key(key, repeat);
    },
    clearInput: clear,
    dispose: () => {
      canvas.removeEventListener('pointermove', hover);
      canvas.removeEventListener('pointerdown', hover);
      canvas.removeEventListener('pointerleave', clear);
    },
    render: dt => {
    render(dt);
    if (model.mode === 'won' && mode !== 'won') audio.play('win');
    else if (model.level === level && model.moves !== moves) audio.play('move');
    if (model.level === level && model.moves > moves) {
      const off = previous.filter((on, i) => on && !model.board[i]).length;
      if (off) hud.credit('lamps', off);
      if (model.mode === 'won') hud.credit('solve');
    }
    if (model.moves !== moves || level !== model.level) previous = [...model.board];
    moves = model.moves; mode = model.mode; level = model.level;
  }, refresh, active: render.active, inspect: () => ({ visual: render.inspect() }), persist: () => store.save('state-v2', model.saved()) });
}
