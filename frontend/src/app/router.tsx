import { createBrowserRouter } from 'react-router';
import { About } from '../pages/About';
import { Builder } from '../pages/Builder';
import { Cart } from '../pages/Cart';
import { Contact } from '../pages/Contact';
import { Home } from '../pages/Home';
import { Menu } from '../pages/Menu';
import { Crash, NotFound } from '../pages/NotFound';
import { OrderPage } from '../pages/Order';
import { ProductPage } from '../pages/Product';
import { ReservationPage } from '../pages/Reservation';
import { Reserve } from '../pages/Reserve';
import { Layout } from './Layout';

export const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <Crash />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/cardapio', element: <Menu /> },
      { path: '/cardapio/:slug', element: <ProductPage /> },
      { path: '/monte', element: <Builder /> },
      { path: '/carrinho', element: <Cart /> },
      { path: '/pedido/:id', element: <OrderPage /> },
      { path: '/reservas', element: <Reserve /> },
      { path: '/reserva/:id', element: <ReservationPage /> },
      { path: '/sobre', element: <About /> },
      { path: '/contato', element: <Contact /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
