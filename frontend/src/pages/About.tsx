import { Link } from 'react-router';
import { Page } from '../components/ui';

export function About() {
  return (
    <Page title="Sobre" heading="Fogo, tempo e oito camadas">
      <div className="flex max-w-[62ch] flex-col gap-6 text-lg">
        <p>
          O 63 é o DDD do Tocantins. A brasa é o jeito de fazer: a carne é moída no dia, vira uma vez só e sai com
          crosta.
        </p>
        <p>
          Os nomes do cardápio vêm daqui. O Jalapão leva manteiga de garrafa e pimenta-de-cheiro. O Taquaruçu, um molho
          agridoce de buriti. O Cerrado, maionese de pequi.
        </p>
        <h2 className="mt-8 text-2xl">O que é de verdade</h2>
        <p>
          O restaurante não existe. O site, sim: o preço é calculado no servidor, o estoque baixa a cada pedido e a
          lotação das mesas não estoura, mesmo com reservas ao mesmo tempo. O pagamento é simulado.
        </p>
        <p>
          <Link viewTransition to="/cardapio" className="botao mt-4">
            Ver cardápio
          </Link>
        </p>
      </div>
    </Page>
  );
}
