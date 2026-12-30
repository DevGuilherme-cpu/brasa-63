// Página só de desenvolvimento: calcula os reflexos uma vez e devolve os pixels em RGB9E5.
import { DataUtils, PMREMGenerator, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ENVIRONMENT_SIZES } from '../src/three/lights';

const renderer = new WebGLRenderer();
const gl = renderer.getContext() as WebGL2RenderingContext;
const generator = new PMREMGenerator(renderer) as PMREMGenerator & { _setSize: () => void; _cubeSize: number };
// O three exige 256; as peças são foscas o bastante para 64, que pesa 16 vezes menos.
generator._setSize = () => (generator._cubeSize = ENVIRONMENT_SIZES[0]!);
const target = generator.fromScene(new RoomEnvironment(), 0.04);
const { __webglFramebuffer: buffers } = renderer.properties.get(target) as { __webglFramebuffer: WebGLFramebuffer[][] };

function pack(red: number, green: number, blue: number) {
  const max = Math.max(red, green, blue, 0);
  let exponent = Math.max(-16, Math.floor(Math.log2(max || 1e-9))) + 16;
  if (Math.round(max / 2 ** (exponent - 24)) === 512) exponent++;
  const [r, g, b] = [red, green, blue].map((v) => Math.round(Math.max(0, v) / 2 ** (exponent - 24)));
  return ((exponent << 27) | (b! << 18) | (g! << 9) | r!) >>> 0;
}

const data: number[] = [];
ENVIRONMENT_SIZES.forEach((size, level) => {
  // O three espelha em X as texturas de cubo comuns: aqui o cubo já sai espelhado, para o resultado voltar ao certo.
  for (const face of [1, 0, 2, 3, 4, 5]) {
    const half = new Uint16Array(size * size * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffers[face]![level]!);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.HALF_FLOAT, half);
    for (let y = 0; y < size; y++) {
      for (let x = size - 1; x >= 0; x--) {
        const i = (y * size + x) * 4;
        data.push(pack(...([0, 1, 2].map((c) => DataUtils.fromHalfFloat(half[i + c]!)) as [number, number, number])));
      }
    }
  }
});
Object.assign(window, { environment: data, glError: gl.getError() });
