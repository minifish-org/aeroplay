import { load, save } from './storage';

export type Theme = 'postmodern' | 'jelly';

export function themePreference(): Theme {
  const current = document.documentElement.dataset.theme;
  if (current === 'postmodern' || current === 'jelly') return current;
  return load<unknown>('theme', 'postmodern') === 'jelly' ? 'jelly' : 'postmodern';
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  save('theme', theme);
}

const jellyColors = new Map([
  [0xe9ddc4, 0xe4d8ff], [0xf5f0e2, 0xfff2ff], [0x172326, 0x392557],
  [0xc43c2f, 0xec408b], [0x194d83, 0x4376df], [0xd9a641, 0xffc431],
  [0x397866, 0x0ebf96], [0x775a7b, 0xa758e0], [0xa29478, 0xb38cde],
  [0x152d46, 0x7767c0], [0x263134, 0x533c76], [0xc6bda9, 0xb7a4e6],
  [0xd7cbb3, 0xcebbf0], [0xc9c4af, 0xcfb7fa], [0xdfd1b3, 0xcec3f8],
  [0x163f65, 0x95b7ff], [0x728eaa, 0xc29df2], [0xa8b8bd, 0xb9b8f8],
  [0x8a2925, 0xb12164], [0x9b2e28, 0xc42e77], [0xa22f27, 0xca3280],
  [0xa82f27, 0xcf367c], [0xda4b39, 0xf459a7], [0xdd5340, 0xff72b5],
  [0x9b6e27, 0xef942c], [0x454944, 0x826ab1], [0x715b37, 0x7f429e],
  [0xb28c4d, 0xf094e1], [0xb78149, 0xcb71cf], [0xdbb678, 0xffbced],
  [0x244d70, 0x8bd8f1], [0x354f63, 0xaba0f2], [0x173956, 0x82b9f6],
]);

export function jellyColor(color: number | string) {
  const hex = typeof color === 'number' ? color : color.startsWith('#') ? Number('0x' + color.slice(1)) : NaN;
  return jellyColors.get(hex) ?? color;
}

const jellyInk = new Map([
  [0x172326, 0x25183f], [0xe9ddc4, 0xfff5ff], [0xc43c2f, 0xa51d59],
  [0x194d83, 0x274e9b], [0xf4dfad, 0x4b2a77],
]);

export function jellyTextColor(color: string) {
  const ink = jellyInk.get(Number('0x' + color.slice(1)));
  return ink === undefined ? color : '#' + ink.toString(16).padStart(6, '0');
}

export function themeAccent(color: string, theme: Theme) {
  if (theme === 'postmodern') return color;
  return color === '#c43c2f' ? '#a51d59' : color === '#194d83' ? '#344eac' : '#7339ae';
}
