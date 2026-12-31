import { keepPreviousData, QueryClient, useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  ApiError,
  request,
  type Availability,
  type Category,
  type Ingredient,
  type Order,
  type OrderInput,
  type OrderItemInput,
  type Product,
  type Quote,
  type Reservation,
  type ReservationInput,
} from './client';

export const queryClient = new QueryClient({
  defaultOptions: {
    // Sem isto, sem internet o envio ficaria parado sem aviso e sairia sozinho quando a rede voltasse.
    mutations: { networkMode: 'always' },
    queries: {
      networkMode: 'always',
      refetchOnReconnect: true,
      staleTime: 60_000,
      // Erro 4xx não se resolve repetindo.
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});

const get = <T>(path: string) => ({
  queryKey: [path],
  queryFn: ({ signal }: { signal: AbortSignal }) => request<T>(path, { signal }),
});

export const orderQuery = (id: string) => get<Order>(`/orders/${id}/`);
export const reservationQuery = (id: string) => get<Reservation>(`/reservations/${id}/`);

export const useCategories = () => useQuery(get<Category[]>('/categories/'));
export const useProducts = () => useQuery(get<Product[]>('/products/'));
/** Vindo do cardápio, a página já abre com o que a lista trouxe. */
export const useProduct = (slug: string) =>
  useQuery({
    ...get<Product>(`/products/${slug}/`),
    initialData: () => queryClient.getQueryData<Product[]>(['/products/'])?.find((product) => product.slug === slug),
    initialDataUpdatedAt: () => queryClient.getQueryState(['/products/'])?.dataUpdatedAt,
  });
export const useIngredients = () => useQuery(get<Ingredient[]>('/ingredients/'));

export const useAvailability = (date: string, people: number) =>
  useQuery({
    ...get<Availability>(`/reservations/availability/?date=${date}&party_size=${people}`),
    enabled: date !== '',
    staleTime: 0,
  });

const QUOTE_DELAY = 300;

/** Espera a pessoa parar de clicar antes de cotar. "settled" diz se o preço já é o destes itens. */
export function useQuote(items: OrderItemInput[], enabled = true) {
  const json = JSON.stringify(items);
  const [settledJson, setSettledJson] = useState(json);
  useEffect(() => {
    const timer = setTimeout(() => setSettledJson(json), QUOTE_DELAY);
    return () => clearTimeout(timer);
  }, [json]);
  const query = useQuery({
    queryKey: ['quote', settledJson],
    queryFn: ({ signal }) =>
      request<Quote>('/orders/quote/', { body: { items: JSON.parse(settledJson) as OrderItemInput[] }, signal }),
    enabled: enabled && json === settledJson && items.length > 0,
    placeholderData: keepPreviousData,
  });
  return { ...query, settled: json === settledJson && query.isSuccess && !query.isPlaceholderData };
}

/**
 * Repetir o mesmo envio usa a mesma chave: clique duplo, queda da rede ou recarregar a página não criam
 * dois registros. Guarda só o resumo do corpo, nunca nome ou telefone.
 * onSuccess roda mesmo que a pessoa já tenha saído da página.
 */
function useCreate<Body, Result>(path: string, onSuccess: (result: Result, body: Body) => void) {
  const slot = `brasa63-envio${path}`;
  return useMutation<Result, Error, Body>({
    mutationFn: async (body) => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)));
      const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const [savedHash, savedKey] = sessionStorage.getItem(slot)?.split(' ') ?? [];
      const key = savedHash === hash && savedKey ? savedKey : crypto.randomUUID();
      sessionStorage.setItem(slot, `${hash} ${key}`);
      return request<Result>(path, { body, key });
    },
    onSuccess: (result, body) => {
      sessionStorage.removeItem(slot);
      onSuccess(result, body);
    },
  });
}
export const useCreateOrder = (onSuccess: (order: Order, input: OrderInput) => void) =>
  useCreate<OrderInput, Order>('/orders/', onSuccess);
export const useCreateReservation = (onSuccess: (reservation: Reservation) => void) =>
  useCreate<ReservationInput, Reservation>('/reservations/', onSuccess);
