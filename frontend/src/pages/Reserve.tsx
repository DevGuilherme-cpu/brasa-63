import { useState } from 'react';
import { useNavigate } from 'react-router';
import { queryClient, reservationQuery, useAvailability, useCreateReservation } from '../api/queries';
import { dayInPalmas, longDate } from '../app/format';
import {
  DemoNotice,
  Failure,
  Field,
  fieldError,
  FormError,
  Loading,
  Page,
  Stepper,
  useFocusInvalid,
} from '../components/ui';

export function Reserve() {
  const [people, setPeople] = useState(2);
  const [date, setDate] = useState(() => dayInPalmas());
  const [chosen, setChosen] = useState('');
  const slots = useAvailability(date, people);
  const navigate = useNavigate();
  const create = useCreateReservation((reservation) => {
    queryClient.setQueryData(reservationQuery(reservation.public_id).queryKey, reservation);
    void navigate(`/reserva/${reservation.public_id}`, { viewTransition: true });
  });
  const form = useFocusInvalid(create.error);
  // Mudar o dia ou o grupo pode tirar o turno escolhido da lista.
  const time = slots.data?.slots.some((slot) => slot.time === chosen && slot.available) ? chosen : '';

  return (
    <Page title="Reservas" heading="Reserve sua mesa">
      <form
        ref={form}
        className="grid max-w-5xl gap-x-16 gap-y-10 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          create.mutate(
            { date, time, party_size: people, name: String(data.get('name')), phone: String(data.get('phone')) },
            { onError: () => void slots.refetch() },
          );
        }}
      >
        <div className="flex flex-col gap-7">
          <div>
            <p className="mb-1.5">Pessoas</p>
            <Stepper label="Pessoas" value={people} max={8} onChange={setPeople} />
          </div>
          <Field
            name="date"
            label="Data"
            type="date"
            required
            min={dayInPalmas()}
            max={dayInPalmas(60)}
            value={date}
            onChange={(event) => setDate(event.target.value)}
            error={fieldError(slots.error, 'date') ?? fieldError(create.error, 'date')}
          />
          <fieldset>
            <legend className="mb-1.5">Turno{date && <span className="text-cinza"> de {longDate(date)}</span>}</legend>
            {!date ? (
              <p className="text-cinza">Escolha a data para ver os turnos.</p>
            ) : slots.isError && !slots.data ? (
              <Failure error={slots.error} retry={() => void slots.refetch()} />
            ) : !slots.data ? (
              <Loading>Buscando mesas…</Loading>
            ) : slots.data.slots.length === 0 ? (
              <p>Fechamos às segundas. Escolha outro dia.</p>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {slots.data.slots.map((slot) => (
                  <label
                    key={slot.time}
                    className="flex flex-col items-center border border-apagado py-3 transition-colors has-checked:border-chama has-checked:text-chama has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-chama has-disabled:cursor-not-allowed has-disabled:border-grelha has-disabled:text-cinza"
                  >
                    <input
                      type="radio"
                      name="time"
                      required
                      value={slot.time}
                      checked={time === slot.time}
                      disabled={!slot.available}
                      onChange={() => setChosen(slot.time)}
                      className="sr-only"
                    />
                    <span className="font-display text-xl">{slot.time}</span>
                    <span className="text-sm">
                      {slot.available
                        ? `${slot.seats_left} lugares`
                        : slot.seats_left < people
                          ? 'Lotado'
                          : 'Encerrado'}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {fieldError(create.error, 'time') && (
              <p role="alert" className="mt-1.5 text-sm text-erro">
                {fieldError(create.error, 'time')}
              </p>
            )}
          </fieldset>
        </div>
        <div className="flex flex-col gap-5">
          <DemoNotice />
          <Field
            name="name"
            label="Nome"
            autoComplete="name"
            required
            maxLength={80}
            error={fieldError(create.error, 'name')}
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
          <FormError error={create.error} />
          <button type="submit" className="botao" disabled={create.isPending || !time}>
            {create.isPending ? 'Reservando…' : time ? 'Reservar mesa' : 'Escolha um turno'}
          </button>
          <p className="text-sm text-cinza">Dá para cancelar na página seguinte.</p>
        </div>
      </form>
    </Page>
  );
}
