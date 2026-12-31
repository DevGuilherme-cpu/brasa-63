import type { PointerEvent } from 'react';
import { Link, useViewTransitionState } from 'react-router';
import type { Product } from '../api/client';
import { useProduct } from '../api/queries';
import { money } from '../app/format';
import { layersOf, withIds } from '../three/burger';
import { BurgerSprites } from '../three/BurgerStage';
import { AddButton } from './ui';

const still = matchMedia('(prefers-reduced-motion: reduce)');
function tilt({ currentTarget, pointerType, clientX, clientY }: PointerEvent<HTMLElement>) {
  if (pointerType !== 'mouse' || still.matches) return;
  const box = currentTarget.getBoundingClientRect();
  currentTarget.style.setProperty('--px', String((clientX - box.left) / box.width - 0.5));
  currentTarget.style.setProperty('--py', String((clientY - box.top) / box.height - 0.5));
}
function level({ currentTarget }: PointerEvent<HTMLElement>) {
  currentTarget.style.removeProperty('--px');
  currentTarget.style.removeProperty('--py');
}

/** O desenho sai da própria receita. Passar o mouse abre as camadas. */
export function BurgerCard({ product }: { product: Product }) {
  // Já deixa a receita em cache: a página do produto abre pronta.
  const recipe = useProduct(product.slug).data?.recipe;
  const layers = layersOf(recipe ?? []);
  const path = `/cardapio/${product.slug}`;
  // Só o burger escolhido viaja até a página do produto, e volta dela.
  const travels = useViewTransitionState(path);
  return (
    <article className="row-span-5 grid grid-rows-subgrid gap-0">
      <Link
        viewTransition
        to={path}
        className="group row-span-4 grid grid-rows-subgrid"
        onPointerMove={tilt}
        onPointerLeave={level}
      >
        <div
          className="palco-burger corte inclina mb-5 aspect-[4/3] w-full sm:aspect-[10/11]"
          style={{ viewTransitionName: travels ? 'burger' : undefined }}
        >
          <BurgerSprites layers={withIds(layers)} grounded />
        </div>
        <h3 className="text-2xl transition-colors group-hover:text-chama">{product.name}</h3>
        <p className="mt-2 text-cinza">{product.description}</p>
        <p className="mt-3 text-lg font-semibold">{money(product.price)}</p>
      </Link>
      <AddButton
        className="botao-linha mt-4 mb-14 justify-self-start"
        disabled={!product.available}
        line={{
          choice: { type: 'product', product: product.slug },
          name: product.name,
          detail: '',
          layers,
          quantity: 1,
        }}
      >
        {product.available ? 'Adicionar' : 'Esgotado'}
      </AddButton>
    </article>
  );
}

export function BurgerGrid({ products }: { products: Product[] }) {
  return (
    <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-10">
      {products.map((product) => (
        <BurgerCard key={product.slug} product={product} />
      ))}
    </div>
  );
}
