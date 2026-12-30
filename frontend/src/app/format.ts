const currency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  trailingZeroDisplay: 'stripIfInteger',
});
export const money = (value: string) => currency.format(Number(value));

const TIME_ZONE = 'America/Araguaina';
/** AAAA-MM-DD em Palmas, que é o dia que vale para a reserva. */
export const dayInPalmas = (plusDays = 0, now = Date.now()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE }).format(now + plusDays * 86_400_000);

export const longDate = (isoDay: string) =>
  new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${isoDay}T00:00:00Z`),
  );

export const clock = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE }).format(new Date(iso));
