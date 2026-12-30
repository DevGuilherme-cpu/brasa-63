import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { useProducts } from '../api/queries';
import { money } from '../app/format';
import { BurgerGrid } from '../components/BurgerCard';
import { AddButton, Failure, Loading } from '../components/ui';
import { GAP, MODEL_KEYS, stack, withIds } from '../three/burger';
import { BurgerStage } from '../three/BurgerStage';
import './home.css';

/** De cima para baixo: nome, texto e altura do meio da peça a partir da base dela. */
const STEPS = [
  ['Pão', 'Massa de batata, pincelada com manteiga e tostada do lado de dentro.', 0.36],
  ['Cebola', 'Roxa, em anéis finos, passada no gelo para perder o ardor.', 0.045],
  ['Tomate', 'Cortado na hora do pedido, com sal só no fim.', 0.065],
  ['Alface', 'Seca folha por folha, para não molhar o pão.', 0.05],
  ['Bacon', 'Defumado e terminado na grelha, até a borda quebrar.', 0.05],
  ['Queijo', 'Entra com a carne ainda no fogo e derrete no calor dela.', 0.03],
  ['Carne', '180 g moídos no dia. Vira uma vez só, para criar crosta.', 0.16],
  ['Pão', 'Mais grosso que o de cima, para aguentar o suco.', 0.14],
] as const;
const LAYERS = withIds(MODEL_KEYS);
const SIZES = stack(MODEL_KEYS);
const LAST = STEPS.length;

/** -1: abertura. 0 a 7: camada em destaque. 8: burger fechado. */
function useStep() {
  const section = useRef<HTMLElement>(null);
  const [step, setStep] = useState(-1);
  useEffect(() => {
    const measure = () => {
      if (!section.current) return;
      const { top, height } = section.current.getBoundingClientRect();
      const p = -top / (height - innerHeight);
      setStep(
        p > 0.86 ? LAST : p < 0.06 ? -1 : Math.max(0, Math.min(LAST - 1, Math.floor(((p - 0.08) / 0.76) * LAST))),
      );
    };
    measure();
    addEventListener('scroll', measure, { passive: true });
    addEventListener('resize', measure);
    return () => {
      removeEventListener('scroll', measure);
      removeEventListener('resize', measure);
    };
  }, []);
  return { section, step };
}

function Hero() {
  const { section, step } = useStep();
  // Chega fechado e se abre sozinho uma vez.
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setArrived(true), 700);
    return () => clearTimeout(timer);
  }, []);
  const house = useProducts().data?.find((product) => product.slug === 'brasa-63');
  const phase = step < 0 ? 'abertura' : step === LAST ? 'fecho' : 'camadas';
  const open = arrived && step !== LAST ? 1 : 0;

  return (
    <section ref={section} className="palco">
      <div className="cena" data-fase={phase} style={{ '--open': open } as CSSProperties}>
        <div className="brasa cena-brasa" />
        <h1 className="pilha" aria-label="Brasa 63: pão, cebola, tomate, alface, bacon, queijo, carne e pão">
          {STEPS.map(([name, , middle], i) => (
            <span
              key={i}
              aria-hidden="true"
              className={i === step ? 'ferro-quente' : ''}
              style={
                {
                  '--y': (SIZES.bases[7 - i] ?? 0) - SIZES.height / 2 + middle,
                  '--vao': (3.5 - i) * GAP,
                } as CSSProperties
              }
            >
              {name}
            </span>
          ))}
        </h1>
        <div className="cena-burger">
          <BurgerStage
            embers
            layers={LAYERS}
            open={open}
            frame={0}
            label="Hambúrguer aberto em camadas, cada uma ao lado do seu nome"
          />
        </div>
        {STEPS.map(([, text, middle], i) => (
          <p
            key={i}
            className={`nota ${i === step ? 'nota-ativa' : ''}`}
            style={
              {
                '--y': (SIZES.bases[7 - i] ?? 0) - SIZES.height / 2 + middle,
                '--vao': (3.5 - i) * GAP,
              } as CSSProperties
            }
          >
            {text}
          </p>
        ))}
        <div className="abertura">
          <p>Oito camadas, nesta ordem. Hambúrguer artesanal na brasa, em Palmas.</p>
          <Link to="/cardapio" className="botao">
            Ver cardápio
          </Link>
        </div>
        <div className="fecho">
          <h2 className="text-4xl">Brasa 63</h2>
          <p className="mt-3 mb-6 text-lg">
            {house ? `Tudo isso, por ${money(house.price)}.` : 'Tudo isso, num burger só.'}
          </p>
          {house && (
            <AddButton
              disabled={!house.available}
              line={{
                choice: { type: 'product', product: house.slug },
                name: house.name,
                detail: '',
                layers: [...MODEL_KEYS],
                quantity: 1,
              }}
            >
              {house.available ? 'Adicionar ao carrinho' : 'Esgotado'}
            </AddButton>
          )}
        </div>
      </div>
    </section>
  );
}

export function Home() {
  const products = useProducts();
  return (
    <>
      <title>Brasa 63 | Hambúrguer artesanal em Palmas</title>
      <Hero />
      <section className="px-margem pt-secao" aria-label="Burgers da casa">
        {products.isPending && <Loading />}
        {products.isError && <Failure error={products.error} retry={() => void products.refetch()} />}
        {products.data && <BurgerGrid products={products.data.filter((product) => product.category === 'burgers')} />}
      </section>
      <section className="grid gap-x-10 gap-y-16 px-margem pt-20 md:grid-cols-2">
        <div className="flex flex-col items-start gap-5">
          <h2 className="text-3xl">Monte o seu</h2>
          <p className="max-w-[42ch] text-lg">
            Escolha as camadas e a ordem. O burger cresce na tela e o preço acompanha.
          </p>
          <Link to="/monte" className="botao">
            Montar meu burger
          </Link>
        </div>
        <div className="flex flex-col items-start gap-5">
          <h2 className="text-3xl">Venha comer aqui</h2>
          <p className="max-w-[42ch] text-lg">
            De terça a domingo, em três turnos: 18h, 20h e 22h. Mesas de até 8 pessoas.
          </p>
          <Link to="/reservas" className="botao">
            Reservar mesa
          </Link>
        </div>
      </section>
    </>
  );
}
