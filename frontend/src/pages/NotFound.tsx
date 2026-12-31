import { Link } from 'react-router';
import { Page } from '../components/ui';

export function NotFound() {
  return (
    <Page title="Página não encontrada" heading="Esta página queimou">
      <p className="mb-8 max-w-[50ch] text-lg">O endereço não existe ou saiu do cardápio.</p>
      <Link viewTransition to="/cardapio" className="botao">
        Ver cardápio
      </Link>
    </Page>
  );
}

export function Crash() {
  return (
    <Page title="Erro" heading="Algo quebrou aqui">
      <p className="mb-8 max-w-[50ch] text-lg">Seu carrinho continua salvo. Recarregue a página para continuar.</p>
      <button type="button" className="botao" onClick={() => location.reload()}>
        Recarregar
      </button>
    </Page>
  );
}
