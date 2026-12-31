import { useMutation } from '@tanstack/react-query';
import { request, type Contact as Message } from '../api/client';
import { DemoNotice, Field, fieldError, focusOn, FormError, Page, useFocusInvalid } from '../components/ui';

export function Contact() {
  const send = useMutation({
    mutationFn: (body: Message) => request<Message>('/contact/', { body }),
    onSuccess: () => focusOn('titulo'),
  });
  const form = useFocusInvalid(send.error);
  const messageError = fieldError(send.error, 'message');
  return (
    <Page title="Contato" heading="Fale com a gente">
      <div className="grid max-w-5xl gap-x-16 gap-y-12 md:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col gap-4 text-lg">
          <p>Palmas, Tocantins.</p>
          <p>De terça a domingo, com turnos às 18h, 20h e 22h. Fechado às segundas.</p>
        </div>
        {send.isSuccess ? (
          <p role="status" className="text-xl">
            Mensagem enviada. Como isto é uma demonstração, ninguém vai responder.
          </p>
        ) : (
          <form
            ref={form}
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              send.mutate({
                name: String(data.get('name')),
                email: String(data.get('email')),
                message: String(data.get('message')),
              });
            }}
          >
            <DemoNotice />
            <Field name="name" label="Nome" autoComplete="name" required error={fieldError(send.error, 'name')} />
            <Field
              name="email"
              label="E-mail"
              type="email"
              autoComplete="email"
              required
              error={fieldError(send.error, 'email')}
            />
            <div>
              <label htmlFor="message" className="mb-1.5 block">
                Mensagem
              </label>
              <textarea
                id="message"
                name="message"
                required
                rows={5}
                className="campo"
                aria-invalid={!!messageError}
                aria-describedby={messageError ? 'message-erro' : undefined}
              />
              {messageError && (
                <p id="message-erro" className="mt-1.5 text-sm text-erro">
                  {messageError}
                </p>
              )}
            </div>
            <FormError error={send.error} />
            <button type="submit" className="botao self-start" disabled={send.isPending}>
              {send.isPending ? 'Enviando…' : 'Enviar mensagem'}
            </button>
          </form>
        )}
      </div>
    </Page>
  );
}
