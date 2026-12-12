import { CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { gelRebound, gelSpring } from '../../core/gel';
import type { Stage } from '../../core/stage';
import { INK, printBackdrop } from '../../core/print';
import type { SudokuModel } from './model';

const css = (ink: number) => '#' + ink.toString(16).padStart(6, '0');
const ease = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };

export function createSudokuView(stage: Stage, model: SudokuModel) {
  const jelly = stage.theme === 'jelly';
  const tileHeight = jelly ? .092 : .065;
  const digitHeight = jelly ? .077 : .043;
  const selectDuration = jelly ? .28 : .12;
  const printDuration = jelly ? .28 : .14;
  const eraseDuration = jelly ? .34 : .22;
  const regionColors = [0xe5edff, 0xf8ddf3, 0xe2e0ff];
  stage.framing('board', 9.3, 9.3);
  stage.relief(13);
  printBackdrop(stage, 'measure');
  const base = stage.box(9.25, 9.25, .48, jelly ? 0xa17cd8 : INK.black, jelly ? .18 : .045);
  base.position.z = -.37;
  const backingColor = jelly ? 0xe4b8ee : 0xd7cbb3;
  const backing = stage.box(9.12, 9.12, .13, backingColor, .025);
  backing.position.set(.035, -.025, -.065);
  backing.material = stage.material(backingColor, 0, 'paper');
  const trayColor = jelly ? 0xcbb9eb : INK.paper;
  const paper = stage.box(9.04, 9.04, .04, trayColor, .015);
  paper.position.z = .035;
  paper.material = stage.material(trayColor, 0, 'paper');
  stage.content.add(base, backing, paper);
  stage.gridBounds(9, 9, 9, 9);
  const paperColor = new Color(stage.color(INK.paper));
  const tint = (ink: number, amount: number) => paperColor.clone().lerp(new Color(stage.color(ink)), amount).getHex();
  const semantic = jelly
    ? { peer: 0x78c0f7, same: 0x8a71db, selected: 0xff93cd, error: 0xf17da1 }
    : { peer: 0xbaccda, same: 0x7aabc8, selected: tint(INK.yellow, .84), error: tint(INK.red, .42) };

  // Every square uses the same quad. Only nonempty marks need a texture.
  const face = new PlaneGeometry(.94, .94);
  const numerals = new Map<number, CanvasTexture>();
  function label() {
    const mesh = new Mesh(face, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
    if (jelly) mesh.renderOrder = 2;
    return mesh;
  }
  function stamp(mesh: Mesh, canvas: HTMLCanvasElement) {
    const material = mesh.material as MeshBasicMaterial;
    material.map?.dispose();
    material.map = new CanvasTexture(canvas);
    material.map.colorSpace = SRGBColorSpace;
    material.needsUpdate = true;
  }
  function releaseNotes(mesh: Mesh) {
    const material = mesh.material as MeshBasicMaterial;
    if (!material.map) return;
    material.map.dispose();
    material.map = null;
    mesh.userData.printKey = '';
  }
  function digit(mesh: Mesh, value: number, color: number) {
    const key = value + ':' + color;
    if (mesh.userData.printKey === key) return;
    mesh.userData.printKey = key;
    let texture = numerals.get(value);
    if (!texture) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const ink = canvas.getContext('2d')!;
      ink.fillStyle = '#fff';
      ink.textAlign = 'center';
      ink.textBaseline = 'middle';
      ink.font = '600 185px Georgia, ui-serif, serif';
      ink.fillText(String(value), 128, 137.5);
      texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      numerals.set(value, texture);
    }
    const material = mesh.material as MeshBasicMaterial;
    if (!material.map) material.needsUpdate = true;
    material.map = texture;
    material.color.set(stage.ink(css(color)));
  }
  function pencilMarks(mesh: Mesh, notes: string) {
    if (mesh.userData.printKey === notes) return;
    mesh.userData.printKey = notes;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ink = canvas.getContext('2d')!;
    ink.fillStyle = stage.ink(css(INK.blue));
    ink.font = '500 72px ui-monospace, monospace';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    for (const note of notes) {
      const coordinate = Number(note) - 1;
      ink.fillText(note, (coordinate % 3 + .5) * 256 / 3, (Math.floor(coordinate / 3) + .5) * 256 / 3);
    }
    stamp(mesh, canvas);
  }
  function eraseGlyph(mesh: Mesh, age: number, y: number) {
    const progress = Math.min(1, age / eraseDuration), lifted = ease(progress);
    const recoil = jelly ? gelRebound(progress) : 0;
    const size = 1 - (jelly ? .65 : .38) * lifted;
    mesh.position.set(0, y + .17 * lifted + .06 * recoil, digitHeight + .14 * lifted);
    mesh.scale.set(size * (1 + .43 * recoil), size * (1 - .53 * recoil), 1);
    mesh.rotation.z = .38 * recoil;
    (mesh.material as MeshBasicMaterial).opacity = (1 - progress) ** 1.2;
    mesh.visible = progress < 1;
  }
  const cells = Array.from({ length: 81 }, (_, index) => {
    const column = index % 9, row = Math.floor(index / 9);
    const x = column - 4, y = 4 - row;
    const input = { type: 'select', index };
    const region = (Math.floor(column / 3) + Math.floor(row / 3) * 2) % regionColors.length;
    const baseColor = jelly ? new Color(regionColors[region]) : paperColor;
    const tile = jelly
      ? stage.box(.955, .955, .14, baseColor.getHex(), .052)
      : stage.tile(x, y, .982, .982, INK.paper, .012, input);
    if (jelly) {
      tile.userData.input = input;
      tile.castShadow = false;
      stage.content.add(tile);
    }
    tile.position.set(x, y, tileHeight);
    tile.material = jelly ? stage.gelMaterial(baseColor.getHex(), 0, 'paper').clone() : stage.material(INK.paper, 0, 'paper').clone();
    const text = label();
    tile.add(text);
    text.position.set(0, .015, digitHeight);
    const error = stage.box(.36, .035, .012, INK.red, .002);
    error.position.set(0, -.345, jelly ? .088 : .049);
    error.visible = false;
    tile.add(error);
    return { tile, text, error, value: model.board[index], pencil: null as Mesh | null, notes: '',
      erasedPencil: null as Mesh | null, removedNotes: '', eraseNoteAge: 1,
      blank: baseColor.getHex(), color: baseColor.clone(), from: baseColor.clone(), to: baseColor.clone(), colorAge: 1,
      printAge: 1, erasing: false, noteAge: 1 };
  });
  for (let index = 0; index <= 9; index++) {
      if (jelly && index % 3) continue;
      const position = index - 4.5, thickness = index % 3 ? .012 : .045;
      const color = jelly ? 0xa77ad2 : INK.black;
      const vertical = stage.tile(position, 0, thickness, 9.04, color, .006);
      vertical.position.z = .080;
      const horizontal = stage.tile(0, position, 9.04, thickness, color, .006);
      horizontal.position.z = .080;
  }
  const selector = stage.box(.94, .94, .018, semantic.selected, .004);
  selector.material = stage.material(semantic.selected, 0, 'paper');
  selector.visible = false;
  stage.content.add(selector);
  const focus = new Group();
  for (const [x, y, w, h] of [[0, .465, .96, .025], [0, -.465, .96, .025], [-.465, 0, .025, .96], [.465, 0, .025, .96]]) {
    const width = jelly ? (w < .1 ? .052 : .88) : w;
    const height = jelly ? (h < .1 ? .052 : .88) : h;
    const edge = stage.box(width, height, jelly ? .045 : .014, INK.red, jelly ? .018 : .002);
    edge.position.set(x, y, jelly ? .174 : .12);
    focus.add(edge);
  }
  focus.visible = false;
  stage.content.add(focus);
  const completion = new Group();
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const horizontal = stage.box(.46, .025, .014, INK.red, .002);
    horizontal.position.set(x * 4.35, y * 4.57, .085);
    const vertical = stage.box(.025, .46, .014, INK.red, .002);
    vertical.position.set(x * 4.57, y * 4.35, .085);
    completion.add(horizontal, vertical);
  }
  completion.visible = model.mode === 'won';
  stage.content.add(completion);
  let won = model.mode === 'won', initialized = false, selected: number | null = null, selectAge = 1;
  let fromX = 0, fromY = 0, epoch = model.epoch, puzzle = model.number;

  return {
    draw(dt = 0) {
      const reset = initialized && epoch !== model.epoch && (puzzle !== model.number || model.selected === null);
      const instant = stage.reducedMotion || !initialized || reset;
      if (selected !== model.selected) {
        const hadSelection = selected !== null;
        selected = model.selected;
        if (selected !== null) {
          fromX = hadSelection ? selector.position.x : selected % 9 - 4;
          fromY = hadSelection ? selector.position.y : 4 - Math.floor(selected / 9);
          selectAge = instant ? 1 : 0;
          focus.position.set(selected % 9 - 4, 4 - Math.floor(selected / 9), 0);
        }
      }
      const row = selected === null ? -1 : Math.floor(selected / 9), column = selected === null ? -1 : selected % 9;
      focus.visible = selected !== null;
      selector.visible = !jelly && focus.visible;
      selectAge = instant ? 1 : Math.min(1, selectAge + Math.max(0, dt));
      const selection = ease(selectAge / .12);
      selector.position.set(fromX + (column - 4 - fromX) * selection, fromY + (4 - row - fromY) * selection, .086 - .014 * Math.sin(selection * Math.PI));
      const focusPress = jelly && selectAge < selectDuration ? 1 - gelSpring(selectAge / selectDuration) : 0;
      if (jelly) {
        focus.position.set(selector.position.x, selector.position.y, .08 * Math.max(0, -focusPress));
        focus.scale.set(1 - .10 * focusPress, 1 - .10 * focusPress, 1);
      }
      cells.forEach((cell, index) => {
        const { tile, text, error } = cell, given = model.givens.includes(index), current = index === selected, y = Math.floor(index / 9), x = index % 9;
        const peer = selected !== null && (y === row || x === column || Math.floor(y / 3) === Math.floor(row / 3) && Math.floor(x / 3) === Math.floor(column / 3));
        const same = selected !== null && model.board[index] && model.board[index] === model.board[selected];
        const invalid = model.invalid(index) || !given && model.conflict(index);
        const color = invalid ? semantic.error : current ? semantic.selected : same ? semantic.same : peer ? semantic.peer : cell.blank;
        if (cell.to.getHex() !== color || instant) {
          cell.from.copy(cell.color);
          cell.to.setHex(color);
          cell.colorAge = instant ? 1 : 0;
        }
        cell.colorAge = instant ? 1 : Math.min(1, cell.colorAge + Math.max(0, dt));
        cell.color.copy(cell.from).lerp(cell.to, ease(cell.colorAge / .12));
        tile.material.color.copy(cell.color);
        error.visible = !!invalid;
        if (cell.value !== model.board[index]) {
          cell.value = model.board[index];
          cell.erasing = !cell.value && !instant;
          cell.printAge = instant ? 1 : 0;
          if (invalid && !instant) {
            error.scale.x = .7;
            stage.tween(error, { sx: 1 }, 'failure', .20);
          }
        }
        cell.printAge = instant ? 1 : Math.min(1, cell.printAge + Math.max(0, dt));
        const placement = jelly && !cell.erasing && cell.value ? 1 - gelSpring(cell.printAge / printDuration) : 0;
        if (jelly) {
          const squash = placement || (current ? focusPress : 0);
          tile.scale.set(1 + .08 * squash, 1 + .08 * squash, 1 - .44 * squash);
          tile.position.z = tileHeight + Math.max(0, -squash) * .23;
        }
        const notes = model.notes[index].join('');
        if (cell.erasing && !instant && !notes && cell.printAge < eraseDuration) eraseGlyph(text, cell.printAge, .015);
        else {
          cell.erasing = false;
          text.visible = !!cell.value;
          if (cell.value) {
            digit(text, cell.value, invalid ? INK.red : given ? INK.black : INK.blue);
            const print = ease(cell.printAge / .14);
            text.position.set(0, .015, digitHeight + .13 * (1 - print));
            text.rotation.z = 0;
            text.scale.setScalar(.82 + .18 * print);
            (text.material as MeshBasicMaterial).opacity = print;
          }
        }
        if (notes !== cell.notes) {
          const added = [...notes].some(note => !cell.notes.includes(note));
          const removed = [...cell.notes].filter(note => !notes.includes(note)).join('');
          if (removed && !instant && !cell.value) {
            cell.removedNotes = removed;
            cell.eraseNoteAge = 0;
          } else {
            cell.removedNotes = [...cell.removedNotes].filter(note => !notes.includes(note)).join('');
          }
          if (notes) {
            if (!cell.pencil) {
              cell.pencil = label();
              tile.add(cell.pencil);
              cell.pencil.position.set(0, 0, digitHeight);
            }
            pencilMarks(cell.pencil, notes);
          } else if (cell.pencil) releaseNotes(cell.pencil);
          cell.noteAge = instant || !added ? 1 : 0;
          cell.notes = notes;
        }
        if (cell.pencil) {
          cell.noteAge = instant ? 1 : Math.min(1, cell.noteAge + Math.max(0, dt));
          cell.pencil.visible = !cell.value && !!notes;
          (cell.pencil.material as MeshBasicMaterial).opacity = .55 + .45 * ease(cell.noteAge / .12);
        }
        cell.eraseNoteAge = instant ? 1 : Math.min(1, cell.eraseNoteAge + Math.max(0, dt));
        if (instant || cell.value || cell.eraseNoteAge >= eraseDuration) cell.removedNotes = '';
        if (cell.removedNotes) {
          if (!cell.erasedPencil) {
            cell.erasedPencil = label();
            tile.add(cell.erasedPencil);
          }
          pencilMarks(cell.erasedPencil, cell.removedNotes);
          eraseGlyph(cell.erasedPencil, cell.eraseNoteAge, 0);
        } else if (cell.erasedPencil) {
          cell.erasedPencil.visible = false;
          releaseNotes(cell.erasedPencil);
        }
      });
      completion.visible = model.mode === 'won';
      if (completion.visible && !won) {
        completion.scale.setScalar(.99);
        stage.tween(completion, { scale: 1 }, 'entry', .20);
      }
      won = completion.visible;
      initialized = true;
      epoch = model.epoch;
      puzzle = model.number;
    },
    dispose: () => numerals.forEach(texture => texture.dispose()),
    active: () => selectAge < selectDuration || cells.some(cell => cell.colorAge < .12 || cell.printAge < printDuration || cell.noteAge < .12 || cell.erasing || cell.removedNotes),
    inspect: () => ({ digitTextures: numerals.size, selectAge, printing: cells.filter(cell => cell.printAge < printDuration).length,
      erasing: cells.filter(cell => cell.erasing || cell.removedNotes).length })
  };
}
