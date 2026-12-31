import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError, request, type Order } from '../api/client';
import { orderQuery, queryClient } from '../api/queries';
import { clock, money } from '../app/format';
import { Failure, focusOn, FormError, Loading, Page } from '../components/ui';
import { NotFound } from './NotFound';

const STEPS = [
  ['received', 'Recebido'],
  ['paid', 'Pago'],
  ['preparing', 'Em preparo'],
  ['ready', 'Pronto'],
  ['picked_up', 'Retirado'],
] as const satisfies readonly (readonly [Order['status'], string])[];

const HEADINGS: Record<Order['status'], string> = {
  received: 'Falta pagar',
  paid: 'Pagamento aprovado',
  preparing: 'Está na brasa',
  ready: 'Pode vir buscar',
  picked_up: 'Bom apetite',
  canceled: 'Pedido cancelado',
};

function Payment({ order }: { order: Order }) {
  const query = orderQuery(order.public_id);
  const pay = useMutation({
    mutationFn: (outcome: 'approve' | 'decline') =>
      request<Order>(`/orders/${order.public_id}/pay/`, { body: { outcome } }),
    onSuccess: async (paid) => {
      // Uma consulta que saiu antes do pagamento não pode desfazer o "pago" na tela.
      await queryClient.cancelQueries({ queryKey: query.queryKey });
      queryClient.setQueryData(query.queryKey, paid);
      focusOn('titulo');
    },
    // Se outra aba já pagou ou a equipe cancelou, a página mostra o status verdadeiro.
    onError: () => queryClient.invalidateQueries({ queryKey: query.queryKey }),
  });
  return (
    <section aria-labelledby="pagamento" className="flex flex-col items-start gap-5 border border-chama p-6">
      <h2 id="pagamento" className="text-2xl">
        Pagamento simulado
      </h2>
      <p>Nada é cobrado. Escolha o resultado para ver como o site reage.</p>
      <FormError error={pay.error} />
      {pay.error instanceof ApiError && pay.error.body.code === 'out_of_stock' && (
        <Link viewTransition to="/cardapio" className="link">
          Montar outro pedido no cardápio
        </Link>
      )}
      <div className="flex flex-wrap gap-4">
        <button type="button" className="botao" disabled={pay.isPending} onClick={() => pay.mutate('approve')}>
          Simular aprovação
        </button>
        <button
          type="button"
          className="botao botao-linha"
          disabled={pay.isPending}
          onClick={() => pay.mutate('decline')}
        >
          Simular recusa
        </button>
      </div>
    </section>
  );
}

function Tracking({ order }: { order: Order }) {
  const times = new Map(order.events.map((event) => [event.status, event.created_at]));
  return (
    <ol className="flex flex-col">
      {STEPS.map(([status, label]) => {
        const at = times.get(status);
        return (
          <li
            key={status}
            aria-current={order.status === status ? 'step' : undefined}
            className={`flex items-baseline justify-between gap-6 border-l-2 py-2.5 pl-5 ${at ? 'border-brasa' : 'border-grelha text-cinza'} ${order.status === status ? 'font-display text-2xl' : 'text-lg'}`}
          >
            {label}
            <span className="font-sans text-base tabular-nums">
              {at ? clock(at) : <span className="sr-only">ainda não</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function OrderPage() {
  const { id = '' } = useParams();
  const {
    data: order,
    error,
    isError,
    refetch,
  } = useQuery({
    ...orderQuery(id),
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data && !['picked_up', 'canceled'].includes(state.data.status) ? 4000 : false,
  });
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  if (!order)
    return <Page title="Pedido">{isError ? <Failure error={error} retry={() => void refetch()} /> : <Loading />}</Page>;
  return (
    <Page title="Pedido" heading={<span aria-live="polite">{HEADINGS[order.status]}</span>}>
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2">
        <div className="flex flex-col gap-10">
          {order.status === 'received' && <Payment order={order} />}
          {order.status === 'canceled' ? <p>A equipe cancelou este pedido.</p> : <Tracking order={order} />}
          <p className="text-sm text-cinza">Guarde o endereço desta página: é por ele que você volta ao pedido.</p>
        </div>
        <section aria-labelledby="itens">
          <h2 id="itens" className="mb-4 text-2xl">
            Seu pedido
          </h2>
          <ul>
            {order.items.map((item, i) => (
              <li key={i} className="flex justify-between gap-6 border-t border-grelha py-4">
                <div>
                  <p>
                    {item.quantity} × {item.name}
                  </p>
                  {item.ingredients.length > 0 && (
                    <p className="text-sm text-cinza">{item.ingredients.map((layer) => layer.name).join(', ')}</p>
                  )}
                </div>
                <p className="tabular-nums">{money(item.subtotal)}</p>
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-apagado py-4 text-xl font-semibold">
            Total <span className="tabular-nums">{money(order.total)}</span>
          </p>
        </section>
      </div>
    </Page>
  );
}
