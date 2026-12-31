import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError, request, type Reservation } from '../api/client';
import { queryClient, reservationQuery } from '../api/queries';
import { longDate } from '../app/format';
import { Failure, focusOn, FormError, Loading, Page } from '../components/ui';
import { NotFound } from './NotFound';

export function ReservationPage() {
  const { id = '' } = useParams();
  const query = reservationQuery(id);
  const { data: reservation, error, refetch } = useQuery(query);
  const cancel = useMutation({
    mutationFn: () => request<Reservation>(`/reservations/${id}/cancel/`, { body: {} }),
    onSuccess: (canceled) => {
      queryClient.setQueryData(query.queryKey, canceled);
      focusOn('titulo');
    },
  });
  if (error instanceof ApiError && error.status === 404) return <NotFound />;
  if (!reservation)
    return <Page title="Reserva">{error ? <Failure error={error} retry={() => void refetch()} /> : <Loading />}</Page>;
  const confirmed = reservation.status === 'confirmed';
  return (
    <Page
      title="Reserva"
      heading={<span aria-live="polite">{confirmed ? 'Mesa reservada' : 'Reserva cancelada'}</span>}
    >
      <p className="max-w-[40ch] font-display text-2xl leading-snug">
        {reservation.name}, {reservation.party_size} {reservation.party_size === 1 ? 'pessoa' : 'pessoas'},{' '}
        {longDate(reservation.date)}, às {reservation.time}.
      </p>
      {confirmed ? (
        <div className="mt-10 flex flex-col items-start gap-5">
          <p className="text-sm text-cinza">Guarde o endereço desta página: é por ele que você volta à reserva.</p>
          <FormError error={cancel.error} />
          <button
            type="button"
            className="botao botao-linha"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {cancel.isPending ? 'Cancelando…' : 'Cancelar reserva'}
          </button>
        </div>
      ) : (
        <Link viewTransition to="/reservas" className="botao mt-10">
          Reservar outra mesa
        </Link>
      )}
    </Page>
  );
}
