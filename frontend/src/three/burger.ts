/** Medidas do burger. Este módulo não importa three: serve ao 3D e às imagens estáticas. */
export const MODEL_KEYS = ['bun_bottom', 'patty', 'cheese', 'bacon', 'lettuce', 'tomato', 'onion', 'bun_top'] as const;
export type ModelKey = (typeof MODEL_KEYS)[number];

/** Quanto cada peça ergue a seguinte. As folhas afundam na de baixo, por isso não é a espessura. */
const RISE: Record<ModelKey, number> = {
  bun_bottom: 0.27,
  patty: 0.34,
  cheese: 0.03,
  bacon: 0.13,
  lettuce: 0.07,
  tomato: 0.14,
  onion: 0.07,
  bun_top: 0.72,
};
/** Espaço entre as camadas com o burger aberto. */
export const GAP = 0.52;
/** Lado da peça mais larga, em unidades da cena, com folga. */
export const WIDTH = 2.75;
export const FOV = 9;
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
