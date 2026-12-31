import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clickThrough } from '../motion/clickThrough';
import type { smoothScroll } from '../motion/smooth';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { preload3D } from '../three/BurgerStage';
import { countItems, useCart } from '../features/cart';

const LINKS = [
  ['/cardapio', 'Cardápio'],
  ['/monte', 'Monte seu burger'],
  ['/reservas', 'Reservas'],
] as const;
const MORE = [
  ['/sobre', 'Sobre'],
  ['/contato', 'Contato'],
] as const;

const navClass = ({ isActive }: { isActive: boolean }) =>
  `py-2.5 transition-colors hover:text-chama ${isActive ? 'text-chama' : ''}`;

function CartLink() {
  const count = useCart((cart) => countItems(cart.lines));
  // Só pula quando algo muda, não a cada carregamento da página.
  const [seen, setSeen] = useState({ count, changed: false });
  if (seen.count !== count) setSeen({ count, changed: true });
  return (
    <NavLink viewTransition to="/carrinho" className={navClass}>
      Carrinho
      {count > 0 && (
        <span
          key={count}
          className={`ml-2 inline-block min-w-6 bg-brasa px-1.5 text-center text-sm font-semibold text-tinta ${seen.changed ? 'pulo' : ''}`}
        >
          {count}
          <span className="sr-only">{count === 1 ? ' item' : ' itens'}</span>
        </span>
      )}
    </NavLink>
  );
}

function MobileMenu() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="py-2.5 md:hidden" onClick={() => dialog.current?.showModal()}>
        Menu
      </button>
      <dialog
        ref={dialog}
        aria-label="Menu"
        data-lenis-prevent
        className="menu m-0 h-dvh max-h-none w-full max-w-none bg-carvao px-margem py-4 text-creme"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a')) dialog.current?.close();
        }}
      >
        <div className="flex h-full flex-col">
          <button type="button" className="self-end py-2.5" onClick={() => dialog.current?.close()}>
            Fechar
          </button>
          <nav aria-label="Principal" className="my-auto flex flex-col gap-3 font-display text-3xl leading-tight">
            {[...LINKS, ...MORE].map(([to, label]) => (
              <NavLink key={to} viewTransition to={to} className={({ isActive }) => (isActive ? 'text-chama' : '')}>
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </dialog>
    </>
  );
}

export function Layout() {
  const { pathname, key } = useLocation();
  const main = useRef<HTMLElement>(null);
  const previous = useRef(pathname);
  const smooth = useRef<ReturnType<typeof smoothScroll>>(undefined);
  useEffect(() => {
    // Ao trocar de página, o leitor de tela e o teclado recomeçam no conteúdo novo.
    if (previous.current !== pathname) main.current?.focus({ preventScroll: true });
    previous.current = pathname;
  }, [pathname]);
  // Logo depois do ScrollRestoration, que é filho: a inércia não desfaz a posição restaurada.
  useLayoutEffect(() => smooth.current?.settle(), [key]);

  useEffect(() => {
    if (!matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
    let mounted = true;
    void import('../motion/smooth').then((module) => {
      if (mounted) smooth.current = module.smoothScroll();
    });
    return () => {
      mounted = false;
      smooth.current?.destroy();
      smooth.current = undefined;
    };
  }, []);

  useEffect(clickThrough, []);

  useEffect(() => {
    const timer = setTimeout(preload3D, 2500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#conteudo" className="botao absolute top-2 left-2 z-20 not-focus:sr-only">
        Pular para o conteúdo
      </a>
      <header
        className={`cabecalho z-10 flex items-center justify-between gap-6 px-margem py-4 ${pathname === '/' ? 'absolute inset-x-0 top-0' : ''}`}
      >
        <Link viewTransition to="/" className="font-display text-xl">
          Brasa 63
        </Link>
        <div className="flex items-center gap-6 lg:gap-9">
          <nav aria-label="Principal" className="hidden gap-6 md:flex lg:gap-9">
            {LINKS.map(([to, label]) => (
              <NavLink key={to} viewTransition to={to} className={navClass}>
                {label}
              </NavLink>
            ))}
          </nav>
          <CartLink />
          <MobileMenu />
        </div>
      </header>

      <main id="conteudo" ref={main} tabIndex={-1} className="flex-1">
        <Outlet />
      </main>

      <footer className="brasa mt-secao flex flex-wrap items-end justify-between gap-x-16 gap-y-8 px-margem pt-20 pb-10">
        <p className="max-w-[60ch] text-sm text-cinza">
          Brasa 63 é um restaurante fictício, criado como demonstração. Nenhum pedido, pagamento ou reserva é real.
        </p>
        <nav aria-label="Rodapé" className="flex gap-6">
          {MORE.map(([to, label]) => (
            <NavLink key={to} viewTransition to={to} className={navClass}>
              {label}
            </NavLink>
          ))}
        </nav>
      </footer>
      {/* Todo endereço aberto direto tem a mesma chave: sem o caminho, um herdaria a rolagem do outro. */}
      <ScrollRestoration getKey={({ key, pathname }) => (key === 'default' ? pathname : key)} />
    </div>
  );
}
