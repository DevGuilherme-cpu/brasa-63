import type { components } from './schema';

type Schemas = components['schemas'];
export type Product = Schemas['Product'];
export type ProductDetail = Schemas['ProductDetail'];
export type Ingredient = Schemas['Ingredient'];
export type Category = Schemas['Category'];
export type OrderItemInput = Schemas['OrderItemInput'];
export type OrderInput = Schemas['OrderInput'];
export type Quote = Schemas['Quote'];
export type Order = Schemas['Order'];
export type Availability = Schemas['Availability'];
export type Reservation = Schemas['Reservation'];
export type ReservationInput = Schemas['ReservationInput'];
export type Contact = Schemas['Contact'];
type ErrorBody = Schemas['ErrorBody'];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorBody,
  ) {
    super(body.message);
  }
}

const isErrorPayload = (data: unknown): data is Schemas['Error'] =>
  typeof data === 'object' && data !== null && 'error' in data;

export async function request<T>(path: string, options: { body?: unknown; key?: string; signal?: AbortSignal } = {}) {
  const { body, key, signal } = options;
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(key && { 'Idempotency-Key': key }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new ApiError(0, {
      code: 'offline',
      message: 'Sem conexão com o restaurante. Confira a internet e tente de novo.',
    });
  }
  // Um proxy fora do ar responde HTML ou nada, não o formato da API.
  const data: unknown = await response.json().catch(() => null);
  if (response.ok && data !== null) return data as T;
  throw new ApiError(
    response.status,
    isErrorPayload(data)
      ? data.error
      : { code: 'server_error', message: 'O servidor não respondeu direito. Tente de novo em instantes.' },
  );
}
