import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { OrderItemInput } from '../api/client';
import type { ModelKey } from '../three/burger';

export const MAX_QUANTITY = 20;
export const MAX_LINES = 20;

type Choice = { type: 'product'; product: string } | { type: 'custom'; ingredients: string[] };
/** O preço não fica aqui: quem calcula é o servidor, na cotação. */
export interface CartLine {
  id: string;
  choice: Choice;
  name: string;
  detail: string;
  layers: ModelKey[];
  quantity: number;
}

interface Cart {
  lines: CartLine[];
  /** Devolve o motivo quando não coube. */
  add: (line: Omit<CartLine, 'id'>) => string | null;
  setQuantity: (id: string, quantity: number) => void;
  remove: (id: string) => void;
  /** Tira só o que foi pedido: algo pode ter entrado durante o envio. */
  take: (items: OrderItemInput[]) => void;
}

const lineId = (choice: Choice) =>
  choice.type === 'product' ? choice.product : `custom:${choice.ingredients.join('+')}`;

export const useCart = create<Cart>()(
  persist(
    (set, get) => ({
      lines: [],
      add: (line) => {
        const id = lineId(line.choice);
        const { lines } = get();
        const current = lines.find((other) => other.id === id);
        if ((current?.quantity ?? 0) + line.quantity > MAX_QUANTITY) return `Máximo de ${MAX_QUANTITY} por item`;
        if (!current && lines.length >= MAX_LINES) return 'Carrinho cheio';
        set({
          lines: current
            ? lines.map((other) =>
                other === current
                  ? {
                      ...other,
                      layers: line.layers.length > 0 ? line.layers : other.layers,
                      quantity: other.quantity + line.quantity,
                    }
                  : other,
              )
            : [...lines, { ...line, id }],
        });
        return null;
      },
      setQuantity: (id, quantity) =>
        set({ lines: get().lines.map((line) => (line.id === id ? { ...line, quantity } : line)) }),
      remove: (id) => set({ lines: get().lines.filter((line) => line.id !== id) }),
      take: (items) => {
        const sent = new Map(items.map((item) => [lineId(item as Choice), item.quantity]));
        set({
          lines: get().lines.flatMap((line) => {
            const quantity = line.quantity - (sent.get(line.id) ?? 0);
            return quantity > 0 ? [{ ...line, quantity }] : [];
          }),
        });
      },
    }),
    { name: 'brasa63-carrinho', version: 1 },
  ),
);

/** Outra aba mudou o carrinho: recarrega, para uma não apagar o que a outra adicionou. */
globalThis.addEventListener?.('storage', (event) => {
  if (event.key === 'brasa63-carrinho') void useCart.persist.rehydrate();
});

export const toItems = (lines: CartLine[]): OrderItemInput[] =>
  lines.map(({ choice, quantity }) => ({ ...choice, quantity }));

export const countItems = (lines: CartLine[]) => lines.reduce((sum, line) => sum + line.quantity, 0);
