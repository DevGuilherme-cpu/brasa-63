import { useMemo, useState } from 'react';
import type { Ingredient } from '../api/client';
import { useIngredients, useQuote } from '../api/queries';
import { money } from '../app/format';
import { AddButton, Failure, focusOn, Loading, messageOf, Page } from '../components/ui';
import { frameFor, isModelKey, stack, type Layer } from '../three/burger';
import { BurgerStage } from '../three/BurgerStage';

const MAX_FILLINGS = 10;
const OPEN = 0.16;

interface Piece {
  id: string;
  ingredient: Ingredient;
}

function Workbench({ ingredients }: { ingredients: Ingredient[] }) {
  const bottom = ingredients.find((item) => item.role === 'bun_bottom');
  const top = ingredients.find((item) => item.role === 'bun_top');
  const patty = ingredients.find((item) => item.role === 'patty' && item.available);
  const options = ingredients.filter((item) => item.role === 'patty' || item.role === 'filling');
  const [pieces, setPieces] = useState<Piece[]>(() => (patty ? [{ id: 'p0', ingredient: patty }] : []));
  const [nextId, setNextId] = useState(1);

  const all = useMemo<Piece[]>(
    () => (bottom && top ? [{ id: 'base', ingredient: bottom }, ...pieces, { id: 'topo', ingredient: top }] : []),
    [bottom, top, pieces],
  );
  const layers = useMemo<Layer[]>(
    () =>
      all.flatMap(({ id, ingredient }) =>
        isModelKey(ingredient.model_key) ? [{ id, key: ingredient.model_key }] : [],
      ),
    [all],
  );
  const hasPatty = pieces.some((piece) => piece.ingredient.role === 'patty');
  const slugs = all.map((piece) => piece.ingredient.slug);
  const quote = useQuote([{ type: 'custom', ingredients: slugs, quantity: 1 }], hasPatty);

  if (!bottom?.available || !top?.available)
    return <p>O pão acabou por hoje. Os acompanhamentos e as bebidas seguem no cardápio.</p>;

  const add = (ingredient: Ingredient) => {
    setPieces([...pieces, { id: `p${nextId}`, ingredient }]);
    setNextId(nextId + 1);
  };
  const count = (slug: string) => pieces.filter((piece) => piece.ingredient.slug === slug).length;
  const full = pieces.length >= MAX_FILLINGS;
  const ready = hasPatty && quote.settled;

  return (
    <>
      <div className="flex flex-col gap-x-8 gap-y-6 lg:grid lg:grid-cols-[20rem_1fr_18rem]">
        <section aria-labelledby="ingredientes" className="max-lg:order-2">
          <h2 id="ingredientes" className="mb-2 text-xl lg:mb-3">
            Ingredientes
          </h2>
          <ul className="grid grid-cols-2 gap-x-5 lg:grid-cols-1">
            {options.map((item) => {
              const used = count(item.slug);
              const blocked = !item.available || full || used >= item.max_per_burger;
              return (
                <li key={item.slug} className="border-t border-grelha">
                  <button
                    type="button"
                    aria-disabled={blocked}
                    onClick={() => !blocked && add(item)}
                    className="group grid w-full grid-cols-[1fr_auto] gap-x-3 py-3 text-left lg:text-lg aria-disabled:cursor-not-allowed aria-disabled:text-cinza"
                  >
                    <span className="font-semibold transition-colors group-not-aria-disabled:group-hover:text-chama">
                      <span className="sr-only">Adicionar </span>
                      {item.name}
                    </span>
                    <span className="tabular-nums">{item.available ? `+ ${money(item.extra_price)}` : 'Esgotado'}</span>
                    <span className="text-sm text-cinza max-sm:sr-only lg:text-base">{item.description}</span>
                    <span className="text-sm text-cinza sm:text-right lg:text-base">
                      {used} de {item.max_per_burger}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="relative max-lg:sticky max-lg:top-0 max-lg:z-1 max-lg:order-1 max-lg:bg-carvao">
          <div className="brasa-atras" />
          <BurgerStage
            drag
            drop
            layers={layers}
            open={OPEN}
            frame={Math.max(2.5, frameFor(stack(layers.map((layer) => layer.key)), OPEN))}
            label={`Seu burger, de baixo para cima: ${all.map((piece) => piece.ingredient.name).join(', ')}`}
            className="h-[32svh] lg:-mx-8 lg:h-[calc(100svh-17rem)] lg:min-h-[26rem]"
          />
        </div>

        <section aria-labelledby="resumo" className="max-lg:order-3">
          <h2 id="resumo" tabIndex={-1} className="mb-3 text-xl">
            Seu burger
          </h2>
          <ul>
            {all.toReversed().map(({ id, ingredient }) => (
              <li
                key={id}
                className="entra flex min-h-12 items-center justify-between gap-4 border-t border-grelha lg:text-lg"
              >
                {ingredient.name}
                {id.startsWith('p') && (
                  <button
                    type="button"
                    className="link py-2 text-base"
                    onClick={() => {
                      setPieces(pieces.filter((piece) => piece.id !== id));
                      focusOn('resumo');
                    }}
                  >
                    Tirar<span className="sr-only"> {ingredient.name}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
          {full && <p className="mt-3 text-base text-cinza">São no máximo {MAX_FILLINGS} camadas entre os pães.</p>}
        </section>
      </div>
      <div className="barra-preco sticky bottom-0 z-1 mt-6 flex items-center justify-between gap-5 border-t border-apagado bg-carvao py-3 lg:justify-end lg:gap-8">
        <p aria-live="polite" className="text-2xl font-semibold tabular-nums">
          {!hasPatty ? (
            <span className="text-base font-normal">Falta escolher a carne.</span>
          ) : quote.data ? (
            money(quote.data.total)
          ) : quote.isError ? (
            <span className="text-base font-normal text-erro">
              {messageOf(quote.error)}{' '}
              <button type="button" className="link" onClick={() => void quote.refetch()}>
                Calcular de novo
              </button>
            </span>
          ) : (
            '…'
          )}
        </p>
        <AddButton
          disabled={!ready}
          line={{
            choice: { type: 'custom', ingredients: slugs },
            name: 'Burger montado',
            detail: pieces.map((piece) => piece.ingredient.name).join(', '),
            layers: layers.map((layer) => layer.key),
            quantity: 1,
          }}
        />
      </div>
    </>
  );
}

export function Builder() {
  const ingredients = useIngredients();
  return (
    <Page compact title="Monte seu burger">
      {ingredients.data ? (
        // Vem antes do erro: uma falha ao atualizar não pode apagar o burger montado.
        <Workbench ingredients={ingredients.data} />
      ) : ingredients.isError ? (
        <Failure error={ingredients.error} retry={() => void ingredients.refetch()} />
      ) : (
        <Loading />
      )}
    </Page>
  );
}
