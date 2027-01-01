import {
  Component,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { GAP, settle, SPRITE, stack, type Layer } from './burger';
import type { CanvasProps } from './BurgerCanvas';
import { loadCanvas } from './load';
import './stage.css';

// O nome do arquivo muda junto com o conteúdo, então o navegador pode guardar para sempre.
const SPRITES = import.meta.glob<string>('../assets/layers/*.webp', { eager: true, query: '?url', import: 'default' });

/** Sem WebGL, com WebGL por software ou com movimento reduzido, ficam as imagens estáticas. */
let supported: boolean | undefined;
function canUse3D() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (supported === undefined) {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    // O Chrome não avisa que desenha pelo processador: só o nome da placa denuncia.
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    supported = gl !== null && !/swiftshader|llvmpipe|softpipe|basic render/i.test(renderer);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return supported;
}

/** Com a página parada, já baixa o 3D: a próxima tela com burger abre com tudo em cache. */
export function preload3D() {
  if (canUse3D()) loadCanvas().catch(() => {});
}

class Fallback extends Component<{ onError: () => void; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface SpritesProps {
  layers: Layer[];
  /** Apoia o burger na base da caixa em vez de centralizar. */
  grounded?: boolean;
  className?: string;
}

/** O burger em imagens, uma por camada, na mesma escala e luz do 3D. Serve para qualquer receita. */
export function BurgerSprites({ layers, grounded = false, className = '' }: SpritesProps) {
  const { bases, height } = stack(layers.map((layer) => layer.key));
  return (
    <div className={`camadas ${grounded ? 'camadas-no-chao' : ''} ${className}`} aria-hidden="true">
      {layers.map((layer, i) => (
        <img
          key={layer.id}
          src={SPRITES[`../assets/layers/${layer.key}.webp`]}
          alt=""
          width={800}
          height={400}
          draggable={false}
          style={
            {
              '--y': (bases[i] ?? 0) - (grounded ? 0 : height / 2) + SPRITE.height / 2 - SPRITE.base,
              '--vao': (grounded ? i : i - (layers.length - 1) / 2) * GAP,
              '--x': settle(layer, layers[i - 1]).x,
              '--torto': `${settle(layer, layers[i - 1]).tiltZ}rad`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

interface StageProps {
  layers: Layer[];
  label: string;
  open: number;
  frame: number;
  /** Arrastar gira. */
  drag?: boolean;
  /** Peças novas caem na pilha. */
  drop?: boolean;
  embers?: boolean;
  /** O burger já está na forma final: em 3D, ou em imagens quando não há 3D. */
  onSettled?: () => void;
  className?: string;
}

export function BurgerStage({
  layers,
  label,
  open,
  frame,
  drag = false,
  drop = false,
  embers = false,
  onSettled,
  className = '',
}: StageProps) {
  const [use3D, setUse3D] = useState(canUse3D);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  // Sem React.lazy, que guardaria uma falha de rede até recarregar: a próxima tela tenta de novo.
  const [BurgerCanvas, setBurgerCanvas] = useState<ComponentType<CanvasProps>>();
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!use3D) return;
    let mounted = true;
    // Primeiro o que já dá para ver: junto com as imagens, o 3D disputaria a rede do celular com elas.
    const images = [...(stage.current?.querySelectorAll('img') ?? [])];
    void Promise.allSettled(images.map((image) => image.decode()))
      // Decodificada ainda não é pintada: 100 ms bastam para ela aparecer.
      .then(() => new Promise((painted) => setTimeout(painted, 100)))
      .then(loadCanvas)
      .then(
        (module) => mounted && setBurgerCanvas(() => module.default),
        () => mounted && setUse3D(false),
      );
    return () => {
      mounted = false;
    };
  }, [use3D]);
  const settled = ready || !use3D;
  useEffect(() => {
    if (settled) onSettled?.();
  }, [settled, onSettled]);
  const turn = useRef(0);
  const onPointerMove = (event: PointerEvent) => {
    if (event.buttons & 1) turn.current += event.movementX * 0.012;
  };
  return (
    <>
      <div
        ref={stage}
        role="img"
        aria-label={label}
        className={`palco-burger ${drag && use3D ? 'cursor-grab touch-pan-y active:cursor-grabbing' : ''} ${className}`}
        style={{ '--open': open, '--frame': frame } as CSSProperties}
        onPointerDown={drag ? (event) => event.currentTarget.setPointerCapture(event.pointerId) : undefined}
        onPointerMove={drag ? onPointerMove : undefined}
      >
        <BurgerSprites layers={layers} className={use3D && ready ? 'invisible' : ''} />
        {use3D && BurgerCanvas && (
          <Fallback onError={() => setUse3D(false)}>
            <Suspense>
              <div className={ready ? 'absolute inset-0' : 'absolute inset-0 opacity-0'}>
                <BurgerCanvas
                  layers={layers}
                  turn={turn}
                  drop={drop}
                  embers={embers}
                  paused={paused}
                  onReady={() => setReady(true)}
                  onLost={() => setUse3D(false)}
                />
              </div>
            </Suspense>
          </Fallback>
        )}
      </div>
      {use3D && ready && (
        <button type="button" className="pausa link" onClick={() => setPaused(!paused)}>
          {paused ? 'Retomar' : 'Pausar'}
          <span className="sr-only"> animação do burger</span>
        </button>
      )}
    </>
  );
}
