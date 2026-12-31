import { Link } from 'react-router';
import { useCategories, useProducts } from '../api/queries';
import type { Product } from '../api/client';
import { money } from '../app/format';
import { BurgerGrid } from '../components/BurgerCard';
import { AddButton, Failure, Loading, Page } from '../components/ui';

function PlainItem({ product }: { product: Product }) {
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 border-t border-grelha py-5 sm:grid-cols-[1fr_6rem_10rem]">
      <div>
        <Link viewTransition to={`/cardapio/${product.slug}`} className="font-display text-xl hover:text-chama">
          {product.name}
        </Link>
        <p className="text-cinza">{product.description}</p>
      </div>
      <p className="text-lg font-semibold">{money(product.price)}</p>
      <AddButton
        className="botao-linha max-sm:justify-self-start"
        disabled={!product.available}
        line={{
          choice: { type: 'product', product: product.slug },
          name: product.name,
          detail: '',
          layers: [],
          quantity: 1,
        }}
      >
        {product.available ? 'Adicionar' : 'Esgotado'}
      </AddButton>
    </li>
  );
}

export function Menu() {
  const categories = useCategories();
  const products = useProducts();
  const failed = [categories, products].find((query) => query.isError && !query.data);
  return (
    <Page title="Cardápio">
      {failed?.error ? (
        <Failure
          error={failed.error}
          retry={() => {
            void categories.refetch();
            void products.refetch();
          }}
        />
      ) : !categories.data || !products.data ? (
        <Loading />
      ) : products.data.length === 0 ? (
        <p>O cardápio está sendo atualizado. Volte daqui a pouco.</p>
      ) : (
        categories.data.map((category) => {
          const items = products.data.filter((product) => product.category === category.slug);
          if (items.length === 0) return null;
          return (
            <section key={category.slug} aria-labelledby={category.slug} className="mb-16">
              <h2 id={category.slug} className="mb-6 text-2xl">
                {category.name}
              </h2>
              {category.slug === 'burgers' ? (
                <BurgerGrid products={items} />
              ) : (
                <ul>
                  {items.map((product) => (
                    <PlainItem key={product.slug} product={product} />
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}
    </Page>
  );
}
