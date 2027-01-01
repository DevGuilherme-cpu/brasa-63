import ENVIRONMENT from '../assets/environment.bin?url';
import DESKTOP_MODEL from '../assets/burger.glb?url';
import PHONE_MODEL from '../assets/burger-celular.glb?url';

/** Celular e tablet: modelo e texturas mais leves, sem sombra em tempo real. */
export const PHONE = matchMedia('(pointer: coarse)').matches;
export const MODEL = PHONE ? PHONE_MODEL : DESKTOP_MODEL;

/** Tamanho aproximado de cada parte, em KB: só define quanto cada uma pesa na barra. */
const WEIGHT = { model: 1620, environment: 128, code: 270, scene: 150 };
const TOTAL = Object.values(WEIGHT).reduce((a, b) => a + b);
const done = { model: 0, environment: 0, code: 0, scene: 0 };
const listeners = new Set<(progress: number) => void>();

const progress = () =>
  (Object.keys(done) as (keyof typeof done)[]).reduce((sum, part) => sum + done[part] * WEIGHT[part], 0) / TOTAL;

export function advance(part: keyof typeof done, fraction = 1) {
  done[part] = Math.max(done[part], fraction);
  listeners.forEach((listener) => listener(progress()));
}

export const isLoaded = () => progress() === 1;

/** Avisa a fração já baixada e preparada do 3D, de 0 a 1. */
export function onProgress(listener: (progress: number) => void) {
  listeners.add(listener);
  listener(progress());
  return () => void listeners.delete(listener);
}

/** Baixa contando os bytes e deixa no cache do navegador, de onde o three lê em seguida. */
async function download(url: string, part: keyof typeof done) {
  const response = await fetch(url);
  const total = Number(response.headers.get('Content-Length')) || WEIGHT[part] * 1024;
  const reader = response.body?.getReader();
  let received = 0;
  for (let chunk = await reader?.read(); chunk && !chunk.done; chunk = await reader?.read()) {
    received += chunk.value.length;
    advance(part, Math.min(0.99, received / total));
  }
  advance(part);
}

let loading: Promise<typeof import('./BurgerCanvas')> | undefined;
export function loadCanvas() {
  loading ??= (async () => {
    const code = import('./BurgerCanvas').then((module) => {
      advance('code');
      return module;
    });
    // Se o download falhar aqui, o three tenta de novo e cai nas imagens se não der.
    await Promise.allSettled([download(MODEL, 'model'), download(ENVIRONMENT, 'environment')]);
    return code;
  })().catch((error: unknown) => {
    // Sem guardar a falha: a próxima tela tenta de novo.
    loading = undefined;
    throw error;
  });
  return loading;
}
