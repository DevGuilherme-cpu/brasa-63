import { PerformanceMonitor, useGLTF } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdditiveBlending,
  NeutralToneMapping,
  MathUtils,
  type Group,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type ShaderMaterial,
  type Texture,
  WebGLRenderer,
  type WebGLRendererParameters,
} from 'three';
import { FOV, layerY, settle, stack, type Layer } from './burger';
import { EXPOSURE, Lights } from './lights';
import { advance, MODEL, PHONE } from './load';
import { translucent } from './translucent';

export interface CanvasProps {
  layers: Layer[];
  /** Ângulo pedido por quem arrasta. Referência, para não renderizar o React a cada movimento. */
  turn: { current: number };
  drop: boolean;
  embers: boolean;
  /** Para o que se move sozinho; arrastar, rolar e montar continuam. */
  paused: boolean;
  onReady: () => void;
  /** A placa de vídeo derrubou a cena: voltam as imagens. */
  onLost: () => void;
}

function Burger({ layers, turn, drop, paused, onReady }: Omit<CanvasProps, 'embers' | 'onLost'>) {
  const { nodes } = useGLTF(MODEL, false);
  const { gl, camera } = useThree();
  const sizes = useMemo(() => stack(layers.map((layer) => layer.key)), [layers]);
  // As peças repetidas dividem geometria e material; só a posição é própria.
  const objects = useMemo(
    () =>
      layers.map((layer, i) => {
        const source = nodes[layer.key];
        const object = source && translucent(source).clone();
        object?.traverse((node) => Object.assign(node, { castShadow: true, receiveShadow: true }));
        return { id: layer.id, object, loose: settle(layer, layers[i - 1]) };
      }),
    [layers, nodes],
  );
  const groups = useRef(new Map<string, { group: Group; speed: number }>());
  // A abertura e o quadro vêm do CSS (stage.css): textos, imagens e 3D seguem a mesma transição.
  const css = useMemo(() => getComputedStyle(gl.domElement), [gl]);
  const state = useRef({ frames: 0, spin: 0, turn: 0, px: 0, py: 0 });
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const move = (event: PointerEvent) => {
      pointer.current.x = event.clientX / innerWidth - 0.5;
      pointer.current.y = event.clientY / innerHeight - 0.5;
    };
    addEventListener('pointermove', move, { passive: true });
    return () => removeEventListener('pointermove', move);
  }, []);

  useFrame(({ size }, delta) => {
    const dt = Math.min(delta, 0.05);
    const s = state.current;
    const open = Number(css.getPropertyValue('--open'));
    const giro = Number(css.getPropertyValue('--giro'));
    if (!paused) s.spin += dt * 0.2;
    s.turn = MathUtils.damp(s.turn, turn.current, 8, dt);
    s.px = MathUtils.damp(s.px, pointer.current.x, 4, dt);
    s.py = MathUtils.damp(s.py, pointer.current.y, 4, dt);

    layers.forEach(({ id }, i) => {
      const entry = groups.current.get(id);
      if (!entry) return;
      const { group } = entry;
      const target = layerY(sizes, i, open);
      if (drop && s.frames > 0) {
        // Mola amortecida: a peça nova cai de cima e as outras cedem um pouco.
        entry.speed += ((target - group.position.y) * 130 - entry.speed * 17) * dt;
        group.position.y += entry.speed * dt;
      } else {
        group.position.y = target;
      }
      group.rotation.y = giro + s.spin + s.turn + i * 0.12 * open + s.px * 0.9;
    });

    const frame = Math.max(
      Number(css.getPropertyValue('--frame')),
      (Number(css.getPropertyValue('--largura')) * size.height) / size.width,
    );
    const distance = frame / 2 / Math.tan(MathUtils.degToRad(FOV / 2));
    const elevation = Number(css.getPropertyValue('--eleva')) + s.py * 0.12;
    camera.position.set(0, Math.sin(elevation) * distance, Math.cos(elevation) * distance);
    camera.lookAt(0, 0, 0);
    if (++s.frames === 2) {
      advance('scene');
      onReady();
    }
  });

  return objects.map(
    ({ id, object, loose }) =>
      object && (
        <group
          key={id}
          position={[0, 3.2, 0]}
          ref={(group) => {
            if (group) groups.current.set(id, { group, speed: 0 });
            else groups.current.delete(id);
          }}
        >
          {/* Num grupo à parte: a peça já traz do arquivo a sua própria posição e escala. */}
          <group position={[loose.x, 0, loose.z]} rotation={[loose.tiltX, loose.turn, loose.tiltZ]}>
            <primitive object={object} />
          </group>
        </group>
      ),
  );
}

const EMBERS = 46;
function Embers({ paused }: { paused: boolean }) {
  const material = useRef<ShaderMaterial>(null);
  const { positions, phases, uniforms } = useMemo(() => {
    // Sequência de razão áurea: espalha sem sorteio, igual em toda carga.
    const spread = (i: number, k: number) => (i * k) % 1;
    return {
      positions: Float32Array.from({ length: EMBERS * 3 }, (_, n) => {
        const i = Math.floor(n / 3) + 1;
        return [(spread(i, 0.618) - 0.5) * 4.4, spread(i, 0.755) * 6, (spread(i, 0.57) - 0.5) * 2.5][n % 3] ?? 0;
      }),
      phases: Float32Array.from({ length: EMBERS }, (_, i) => spread(i + 1, 0.381)),
      uniforms: { t: { value: 0 }, sopro: { value: 1 } },
    };
  }, []);
  useFrame((_, delta) => {
    if (!material.current || paused) return;
    const { t, sopro } = material.current.uniforms;
    const dt = Math.min(delta, 0.05);
    // A brasa chega soprada, com a abertura do burger, e assenta.
    sopro!.value = MathUtils.damp(sopro!.value as number, 0, 0.9, dt);
    t!.value += dt * (1 + 5 * (sopro!.value as number));
  });
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-phase" args={[phases, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        uniforms={uniforms}
        vertexShader={`attribute float phase; uniform float t, sopro; varying float v;
          void main(){ vec3 p = position; float life = fract(p.y/6. + t*(.03+phase*.05));
            p.y = life*6. - 3.; p.x += sin(t*(.4+phase)+phase*40.)*.28;
            v = smoothstep(0.,.1,life)*(1.-smoothstep(.35,.95,life))*(.55+.45*sin(t*(3.+phase*5.)+phase*90.));
            gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); gl_PointSize = (2.+phase*4.)*(1.+sopro*.8); }`}
        fragmentShader={`varying float v; void main(){ float d = length(gl_PointCoord-.5);
          gl_FragColor = vec4(mix(vec3(1.,.28,.05), vec3(1.,.75,.35), smoothstep(.3,.0,d)), smoothstep(.5,.0,d)*v); }`}
      />
    </points>
  );
}

/** Um véu de fumaça atrás do burger. Preso à tela do 3D, some antes da borda em qualquer enquadramento. */
function Smoke({ paused }: { paused: boolean }) {
  const material = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ t: { value: 0 } }), []);
  useFrame((_, dt) => {
    if (material.current && !paused) material.current.uniforms.t!.value += Math.min(dt, 0.05);
  });
  return (
    <mesh frustumCulled={false} renderOrder={-1}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={material}
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`varying vec2 p; void main(){ p = uv; gl_Position = vec4(position.xy, 1., 1.); }`}
        fragmentShader={`varying vec2 p; uniform float t;
          float hash(vec2 q){ return fract(sin(dot(q, vec2(41.3,289.1)))*4375.85); }
          float noise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x), f.y); }
          void main(){ vec2 q = vec2(p.x*3.4, p.y*2.6 - t*.13);
            q += (vec2(noise(q*1.7 + t*.05), noise(q*1.7 + 19. - t*.04)) - .5)*1.5;
            float n = noise(q*1.5)*.5 + noise(q*3.3 + 7.)*.32 + noise(q*7.1 + 3.)*.18;
            float edge = smoothstep(.04,.42,p.x)*smoothstep(.96,.58,p.x)*smoothstep(.04,.35,p.y)*smoothstep(.96,.5,p.y);
            gl_FragColor = vec4(mix(vec3(.62,.36,.22), vec3(.6,.55,.5), p.y), smoothstep(.38,.85,n)*edge*.3); }`}
      />
    </mesh>
  );
}

/** Devolve a vez ao navegador entre dois trabalhos pesados. */
const breathe = () => new Promise((next) => setTimeout(next));

/** Cria o WebGL numa tarefa só dele: junto com a montagem da cena, travava o celular. */
async function createRenderer(props: WebGLRendererParameters) {
  const gl = new WebGLRenderer({ ...props, stencil: false });
  // Conferir erro de shader obriga a placa a parar e responder; só interessa em desenvolvimento.
  gl.debug.checkShaderErrors = import.meta.env.DEV;
  await breathe();
  return gl;
}

/** Compila os shaders e envia as texturas antes do primeiro quadro: a imagem fica na tela e nada trava. */
function Warmup({ onWarm }: { onWarm: () => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const textures = new Set<Texture>();
      const drawn: Object3D[] = [];
      scene.traverse((object) => {
        const { material } = object as Mesh;
        if (!material) return;
        drawn.push(object);
        const { map, normalMap } = material as MeshStandardMaterial;
        if (map) textures.add(map);
        if (normalMap) textures.add(normalMap);
      });
      // Um passo por vez, devolvendo a vez ao navegador: todos juntos travam o toque num celular.
      const steps = [
        ...[...textures].map((texture) => () => gl.initTexture(texture)),
        ...drawn.map((object) => () => gl.compile(object, camera, scene)),
      ];
      for (const step of steps) {
        step();
        await breathe();
        if (!mounted) return;
      }
      await gl.compileAsync(scene, camera);
      if (mounted) onWarm();
    })();
    return () => {
      mounted = false;
    };
  }, [gl, scene, camera, onWarm]);
  return null;
}

export default function BurgerCanvas({ embers, onLost, ...burger }: CanvasProps) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [warm, setWarm] = useState(false);
  const onWarm = useCallback(() => setWarm(true), []);
  // Começa no meio e sobe ou desce conforme a máquina aguenta, em passos largos: cada troca custa um tranco.
  const [quality, setQuality] = useState(0.5);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => setVisible(entries.at(-1)?.isIntersecting ?? true));
    if (wrapper.current) observer.observe(wrapper.current);
    return () => observer.disconnect();
  }, []);
  const ceiling = Math.min(window.devicePixelRatio, 1.5);
  return (
    <div ref={wrapper} className="absolute inset-0">
      <Canvas
        shadows={PHONE ? false : 'percentage'}
        dpr={MathUtils.lerp(Math.min(ceiling, 0.8), ceiling, quality)}
        frameloop={warm && visible ? 'always' : 'never'}
        camera={{ fov: FOV, near: 1, far: 120, position: [0, 0, 40] }}
        gl={(props) => createRenderer(props as WebGLRendererParameters)}
        onCreated={({ gl }) => {
          // Realces que perdem cor aos poucos, como numa câmera, em vez de estourar no laranja.
          gl.toneMapping = NeutralToneMapping;
          gl.toneMappingExposure = EXPOSURE;
          gl.domElement.addEventListener('webglcontextlost', onLost);
        }}
      >
        <PerformanceMonitor
          bounds={(refresh) => (refresh > 90 ? [55, 85] : [52, 58])}
          factor={0.5}
          step={0.25}
          flipflops={3}
          onChange={({ factor }) => setQuality(factor)}
        />
        <Suspense>
          <Lights />
          <Burger {...burger} />
          {embers && <Embers paused={burger.paused} />}
          {embers && <Smoke paused={burger.paused} />}
          <Warmup onWarm={onWarm} />
        </Suspense>
      </Canvas>
    </div>
  );
}
