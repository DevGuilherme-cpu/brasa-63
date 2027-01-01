/** Medidas do burger. Este módulo não importa three: serve ao 3D e às imagens estáticas. */
export const MODEL_KEYS = ['bun_bottom', 'patty', 'cheese', 'bacon', 'lettuce', 'tomato', 'onion', 'bun_top'] as const;
export type ModelKey = (typeof MODEL_KEYS)[number];

/** Quanto cada peça ergue a seguinte. As folhas afundam na de baixo, por isso não é a espessura. */
const RISE: Record<ModelKey, number> = {
  bun_bottom: 0.26,
  patty: 0.345,
  cheese: 0.035,
  bacon: 0.155,
  lettuce: 0.055,
  tomato: 0.12,
  onion: 0.085,
  bun_top: 0.7,
};
/** Espaço entre as camadas com o burger aberto. */
export const GAP = 0.52;
export const FOV = 9;
/** Igual ao valor inicial de --eleva, em stage.css. */
export const ELEVATION = 0.1;
/** Cada imagem estática cobre 2,8 x 1,4 unidades, com a base da peça a 0,5 da borda de baixo. */
export const SPRITE = { width: 2.8, height: 1.4, base: 0.5 };

export const isModelKey = (key: string): key is ModelKey => (MODEL_KEYS as readonly string[]).includes(key);

export function stack(keys: readonly ModelKey[]) {
  let y = 0;
  const bases = keys.map((key) => {
    const base = y;
    y += RISE[key];
    return base;
  });
  return { bases, height: y };
}

/** Altura da camada i em relação ao centro do burger. open: 0 fechado, 1 aberto. */
export const layerY = (s: ReturnType<typeof stack>, i: number, open: number) =>
  (s.bases[i] ?? 0) - s.height / 2 + (i - (s.bases.length - 1) / 2) * GAP * open;

/** Quanto cada peça pode sair do lugar: deslize, inclinação e giro. Ninguém monta um burger com régua. */
const LOOSE: Record<ModelKey, readonly [number, number, number]> = {
  bun_bottom: [0, 0, 1],
  patty: [0.05, 0.02, 1],
  cheese: [0.05, 0.015, 0.7],
  bacon: [0.07, 0.02, 0.35],
  lettuce: [0.06, 0.025, 1],
  tomato: [0.09, 0.02, 1],
  onion: [0.12, 0.02, 1],
  bun_top: [0.06, 0.035, 1],
};
interface Loose {
  x: number;
  z: number;
  tiltX: number;
  tiltZ: number;
  turn: number;
}
/** Desalinho da peça, sempre o mesmo para o mesmo id: ela não pula quando a pilha muda. */
export function settle({ id, key }: Layer, below?: Layer): Loose {
  // Queijo derretido gruda: acompanha a carne em que foi moldado.
  if (key === 'cheese' && below?.key === 'patty') return settle(below);
  let seed = [...(id + key)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
  const next = () => ((seed = (seed * 137 + 29) % 9973) / 9973) * 2 - 1;
  const [slide, tilt, turn] = LOOSE[key];
  return { x: next() * slide, z: next() * slide, tiltX: next() * tilt, tiltZ: next() * tilt, turn: next() * turn };
}

/** Altura total ocupada, para enquadrar qualquer receita. */
export const frameFor = (s: ReturnType<typeof stack>, open: number) =>
  (s.height + (s.bases.length - 1) * GAP * open) * 1.16 + 0.3;

/** O id acompanha a peça quando a pilha muda, para só a nova cair. */
export interface Layer {
  id: string;
  key: ModelKey;
}

/** Repete a peça conforme a quantidade da receita e ignora ingrediente sem peça 3D. */
export const layersOf = (recipe: readonly { model_key: string; quantity: number }[]) =>
  recipe.flatMap(({ model_key, quantity }) => (isModelKey(model_key) ? Array<ModelKey>(quantity).fill(model_key) : []));

export const withIds = (keys: readonly ModelKey[]): Layer[] => keys.map((key, i) => ({ id: String(i), key }));
