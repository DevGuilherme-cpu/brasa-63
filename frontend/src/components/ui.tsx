import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { ApiError } from '../api/client';
import { MAX_QUANTITY, useCart, type CartLine } from '../features/cart';

export function Page({
  title,
  heading,
  compact = false,
  children,
}: {
  title: string;
  heading?: ReactNode;
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`px-margem ${compact ? 'pt-2 lg:pt-4' : 'pt-10 md:pt-16'}`}>
      <title>{`${title} | Brasa 63`}</title>
      <h1 id="titulo" tabIndex={-1} className={compact ? 'mb-3 text-2xl lg:mb-6' : 'mb-10 text-3xl md:mb-14'}>
        {heading ?? title}
      </h1>
      {children}
    </div>
  );
}

/** Quando o botão usado some da tela, o foco vai para um título em vez de se perder. */
export const focusOn = (id: string) => document.getElementById(id)?.focus();

export const messageOf = (error: Error) =>
  error instanceof ApiError ? error.message : 'Algo deu errado. Tente de novo.';

export function Loading({ children = 'Carregando…' }: { children?: ReactNode }) {
  return (
    <p role="status" className="py-10 text-cinza">
      {children}
    </p>
  );
}

export function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-5 py-10">
      <p>{messageOf(error)}</p>
      <button type="button" className="botao botao-linha" onClick={retry}>
        Tentar de novo
      </button>
    </div>
  );
}

/** Erro de um envio. Erros de campo aparecem no próprio campo. */
export function FormError({ error }: { error: Error | null }) {
  if (!error) return null;
  const missing = error instanceof ApiError ? error.body.items : undefined;
  return (
    <div role="alert" className="border-l-2 border-erro pl-4 text-erro">
      <p>{messageOf(error)}</p>
      {missing?.map((item) => (
        <p key={item.slug}>
          {item.name}: {item.available > 0 ? `restam ${item.available}` : 'esgotado'}
        </p>
      ))}
    </div>
  );
}

export const fieldError = (error: Error | null, name: string) =>
  error instanceof ApiError ? error.body.fields?.[name]?.[0] : undefined;

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  name: string;
  label: string;
  error?: string;
}
export function Field({ label, error, ...input }: FieldProps) {
  const errorId = `${input.name}-erro`;
  return (
    <div>
      <label htmlFor={input.name} className="mb-1.5 block">
        {label}
      </label>
      <input
        id={input.name}
        className="campo"
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        {...input}
      />
      {error && (
        <p id={errorId} className="mt-1.5 text-sm text-erro">
          {error}
        </p>
      )}
    </div>
  );
}

/** Leva o foco ao primeiro campo recusado pelo servidor. */
export function useFocusInvalid(error: Error | null) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [error]);
  return form;
}

interface StepperProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
}
export function Stepper({ label, value, min = 1, max, onChange }: StepperProps) {
  const button = 'grid size-12 place-items-center text-lg transition-colors hover:text-chama disabled:text-apagado';
  return (
    <div role="group" aria-label={label} className="inline-flex items-center border border-apagado">
      <button
        type="button"
        className={button}
        aria-label="Diminuir"
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output className="min-w-8 text-center font-semibold tabular-nums">{value}</output>
      <button
        type="button"
        className={button}
        aria-label="Aumentar"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

interface AddButtonProps {
  line: Omit<CartLine, 'id'>;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}
export function AddButton({
  line,
  disabled = false,
  className = '',
  children = 'Adicionar ao carrinho',
}: AddButtonProps) {
  const add = useCart((cart) => cart.add);
  const [message, setMessage] = useState('');
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      disabled={disabled}
      className={`botao ${className}`}
      onClick={() => {
        setMessage(add(line) ?? 'Adicionado');
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setMessage(''), 1800);
      }}
    >
      <span aria-live="polite">{message || children}</span>
      {!message && <span className="sr-only"> {line.name}</span>}
    </button>
  );
}
export { MAX_QUANTITY };
