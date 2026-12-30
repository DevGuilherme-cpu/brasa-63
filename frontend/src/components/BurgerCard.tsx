import { Link } from 'react-router';
import type { Product } from '../api/client';
import { useProduct } from '../api/queries';
import { money } from '../app/format';
import { layersOf, withIds } from '../three/burger';
import { BurgerSprites } from '../three/BurgerStage';
import { AddButton } from './ui';

/** O desenho sai da própria receita. Passar o mouse abre as camadas. */
export function BurgerCard({ product }: { product: Product }) {
  // Já deixa a receita em cache: a página do produto abre pronta.
  const recipe = useProduct(product.slug).data?.recipe;
  const layers = layersOf(recipe ?? []);
  return (
    <article className="row-span-5 grid grid-rows-subgrid gap-0">
      <Link to={`/cardapio/${product.slug}`} className="group row-span-4 grid grid-rows-subgrid">
        <div className="palco-burger corte mb-5 aspect-[4/3] sm:aspect-[10/11] w-full">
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
