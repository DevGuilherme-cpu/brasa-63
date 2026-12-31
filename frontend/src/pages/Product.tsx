import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError, type Product } from '../api/client';
import { useProduct } from '../api/queries';
import { money } from '../app/format';
import { AddButton, Failure, Loading, MAX_QUANTITY, Stepper } from '../components/ui';
import { frameFor, layersOf, stack, withIds } from '../three/burger';
import { BurgerStage } from '../three/BurgerStage';
import { NotFound } from './NotFound';

function Details({ product }: { product: Product }) {
  const [quantity, setQuantity] = useState(1);
  const [open, setOpen] = useState(false);
  const keys = useMemo(() => layersOf(product.recipe), [product]);
  const layers = useMemo(() => withIds(keys), [keys]);
  const hasBurger = layers.length > 0;
  return (
    <div
      className={`grid items-center gap-x-12 gap-y-8 px-margem ${hasBurger ? 'lg:grid-cols-[1.25fr_1fr]' : 'pt-10 md:pt-16'}`}
    >
      <title>{`${product.name} | Brasa 63`}</title>
      {hasBurger && (
        <div className="relative" style={{ viewTransitionName: 'burger' }}>
          <div className="brasa-atras" />
          <BurgerStage
            drag
            layers={layers}
            open={open ? 1 : 0}
            frame={frameFor(stack(keys), open ? 1 : 0)}
            label={`${product.name}, com ${layers.length} camadas`}
            className="h-[52svh] lg:h-[82svh]"
          />
          <button
            type="button"
            className="botao botao-linha relative mt-2"
            aria-pressed={open}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Fechar o burger' : 'Abrir as camadas'}
          </button>
        </div>
      )}
      <div className="max-w-xl py-6">
        <h1 className="text-4xl">{product.name}</h1>
        <p className="mt-5 text-lg">{product.description}</p>
        {hasBurger && (
          <>
            <h2 className="mt-8 mb-2 font-sans text-base font-semibold">De cima para baixo</h2>
            <p className="text-cinza">
              {product.recipe
                .toReversed()
                .map((step) => (step.quantity > 1 ? `${step.quantity} × ${step.name}` : step.name))
                .join(', ')}
              .
            </p>
          </>
        )}
        <p className="mt-4 text-cinza">
          {product.allergens.length > 0
            ? `Contém ${product.allergens.join(', ')}.`
            : 'Sem alergênicos declarados na receita.'}
        </p>
        <p className="mt-8 text-xl font-semibold">{money(product.price)}</p>
        {product.available ? (
          <div className="mt-4 flex flex-wrap gap-4">
            <Stepper label="Quantidade" value={quantity} max={MAX_QUANTITY} onChange={setQuantity} />
            <AddButton
              line={{
                choice: { type: 'product', product: product.slug },
                name: product.name,
                detail: '',
                layers: keys,
                quantity,
              }}
            />
          </div>
        ) : (
          <p className="mt-4">
            Esgotado por hoje.{' '}
            <Link viewTransition to="/cardapio" className="link">
              Ver o resto do cardápio
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

export function ProductPage() {
  const { slug = '' } = useParams();
  const product = useProduct(slug);
  if (product.error instanceof ApiError && product.error.status === 404) return <NotFound />;
  // Uma falha ao atualizar não apaga o que já está na tela.
  if (product.isError && !product.data)
    return (
      <div className="px-margem">
        <Failure error={product.error} retry={() => void product.refetch()} />
      </div>
    );
  if (!product.data)
    return (
      <div className="px-margem">
        <Loading />
      </div>
    );
  return <Details key={slug} product={product.data} />;
}
