import { Link, useNavigate } from 'react-router';
import { orderQuery, queryClient, useCreateOrder, useQuote } from '../api/queries';
import { ApiError } from '../api/client';
import { money } from '../app/format';
import {
  DemoNotice,
  Field,
  fieldError,
  focusOn,
  FormError,
  MAX_QUANTITY,
  messageOf,
  Page,
  Stepper,
  useFocusInvalid,
} from '../components/ui';
import { toItems, useCart } from '../features/cart';
import { withIds } from '../three/burger';
import { BurgerSprites } from '../three/BurgerStage';

/** Erros de um item chegam como "items.0.product" ou "items.0.ingredients". */
const lineError = (error: Error | null, index: number) =>
  error instanceof ApiError
    ? Object.entries(error.body.fields ?? {}).find(([path]) => path.startsWith(`items.${index}.`))?.[1][0]
    : undefined;

export function Cart() {
  const { lines, setQuantity, remove, take } = useCart();
  const items = toItems(lines);
  const quote = useQuote(items);
  const navigate = useNavigate();
  const create = useCreateOrder((order, sent) => {
    queryClient.setQueryData(orderQuery(order.public_id).queryKey, order);
    void navigate(`/pedido/${order.public_id}`);
    take(sent.items);
  });
  const form = useFocusInvalid(create.error);
  const priced = quote.data?.items.length === lines.length ? quote.data : undefined;

  if (lines.length === 0 && !create.isPending && !create.isSuccess)
    return (
      <Page title="Carrinho" heading="Seu carrinho está vazio">
        <div className="flex flex-wrap gap-4">
          <Link viewTransition to="/cardapio" className="botao">
            Ver cardápio
          </Link>
          <Link viewTransition to="/monte" className="botao botao-linha">
            Montar meu burger
          </Link>
        </div>
      </Page>
    );

  return (
    <Page title="Carrinho">
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[1.6fr_1fr]">
        <div>
          {/* Durante o envio, o que está na tela é o que foi pedido. */}
          <ul inert={create.isPending}>
            {lines.map((line, i) => (
              <li
                key={line.id}
                className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-5 gap-y-3 border-t border-grelha py-5 sm:grid-cols-[6rem_1fr_auto_6rem]"
              >
                <div className="palco-burger corte aspect-square w-full self-start">
                  {line.layers.length > 0 && <BurgerSprites layers={withIds(line.layers)} grounded />}
                </div>
                <div>
                  <h2 className="text-xl">{line.name}</h2>
                  {line.detail && <p className="text-sm text-cinza">{line.detail}</p>}
                  {lineError(quote.error, i) && <p className="text-sm text-erro">{lineError(quote.error, i)}</p>}
                  <button
                    type="button"
                    className="link py-2 text-sm"
                    onClick={() => {
                      remove(line.id);
                      focusOn('titulo');
                    }}
                  >
                    Remover<span className="sr-only"> {line.name}</span>
                  </button>
                </div>
                <p className="text-right text-lg font-semibold tabular-nums sm:order-last">
                  {priced?.items[i] ? money(priced.items[i].subtotal) : '…'}
                </p>
                <div className="col-start-2 sm:col-start-auto">
                  <Stepper
                    label={`Quantidade de ${line.name}`}
                    value={line.quantity}
                    max={MAX_QUANTITY}
                    onChange={(quantity) => setQuantity(line.id, quantity)}
                  />
                </div>
              </li>
            ))}
          </ul>
          {quote.isError && (
            <p role="alert" className="mt-4 text-erro">
              {messageOf(quote.error)}{' '}
              <button type="button" className="link" onClick={() => void quote.refetch()}>
                Calcular de novo
              </button>
            </p>
          )}
        </div>

        <form
          ref={form}
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            create.mutate(
              { items, customer_name: String(data.get('customer_name')), phone: String(data.get('phone')) },
              // O cardápio pode ter mudado: a nova cotação aponta qual item tirar.
              { onError: () => void quote.refetch() },
            );
          }}
        >
          <h2 className="text-2xl">Retirada no balcão</h2>
          <DemoNotice />
          <Field
            name="customer_name"
            label="Nome"
            autoComplete="name"
            required
            maxLength={80}
            error={fieldError(create.error, 'customer_name')}
          />
          <Field
            name="phone"
            label="Telefone com DDD"
            type="tel"
            autoComplete="tel"
            required
            placeholder="63 99999-0000"
            error={fieldError(create.error, 'phone')}
          />
          <p className="flex items-baseline justify-between text-xl font-semibold">
            Total{' '}
            <span className="tabular-nums" aria-live="polite">
              {priced ? money(priced.total) : '…'}
            </span>
          </p>
          <FormError error={create.error} />
          <button type="submit" className="botao" disabled={create.isPending || !priced || !quote.settled}>
            {create.isPending ? 'Enviando…' : 'Fazer pedido'}
          </button>
          <p className="text-sm text-cinza">
            O pagamento vem na próxima tela e é simulado: nada é cobrado e nenhum cartão é pedido.
          </p>
        </form>
      </div>
    </Page>
  );
}
