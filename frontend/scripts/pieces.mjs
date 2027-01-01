// Pães, carne, queijo, tomate e cebola feitos em código, com cor e relevo calculados ponto a ponto na superfície.
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, SphereGeometry, Vector3 } from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Semente fixa: o burger sai igual em toda geração.
let seed = 63;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const simplex = new SimplexNoise({ random });
const noise = (p, f, o = 0) => simplex.noise3d(p.x * f + o, p.y * f, p.z * f - o);
export const fractal = (p, f, o = 0) =>
  noise(p, f, o) * 0.55 + noise(p, f * 2.1, o) * 0.3 + noise(p, f * 4.3, o) * 0.15;
const step = (v, a, b) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hex = (value) => [16, 8, 0].map((shift) => (parseInt(value.slice(1), 16) >> shift) & 255);
const mix = (a, b, k) => a.map((v, c) => v + (b[c] - v) * k);
const linear = (v) => (v / 255) ** 2.2;
const hash = (x, y, z) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
/** Distância até a bolha mais próxima, de 0 (centro) a 1: os alvéolos do miolo. */
function cells(p, f) {
  const [x, y, z] = [p.x * f, p.y * f, p.z * f];
  const [i, j, k] = [x, y, z].map(Math.floor);
  let best = 9;
  for (let a = -1; a < 2; a++)
    for (let b = -1; b < 2; b++)
      for (let c = -1; c < 2; c++) {
        const [u, v, w] = [i + a, j + b, k + c];
        const size = 0.55 + hash(w, u, v) * 0.9;
        const d = Math.hypot(u + hash(u, v, w) - x, v + hash(v, w, u) - y, w + hash(w + 7, u, v) - z) / size;
        if (d < best) best = d;
      }
  return Math.min(1, best);
}

/** Sólido de revolução deformado, com textura de cor e de relevo. */
function turned({ profile, shape, look, segments = 150, rings = 70, width = 1536, height = 768 }) {
  const curve = new CatmullRomCurve3(
    profile.map(([x, y]) => new Vector3(x, y, 0)),
    false,
    'centripetal',
  );
  const length = curve.getLength();
  const table = Array.from({ length: 2001 }, (_, i) => curve.getPointAt(i / 2000));
  const at = (u, v) => {
    const { x, y } = table[Math.round(v * 2000)];
    const r = Math.max(0, x);
    return shape(new Vector3(Math.cos(u * 2 * Math.PI) * r, y, Math.sin(u * 2 * Math.PI) * r));
  };
  const position = [];
  const uv = [];
  const index = [];
  for (let j = 0; j <= rings; j++)
    for (let i = 0; i <= segments; i++) {
      position.push(...at(i === segments ? 0 : i / segments, j / rings).toArray());
      uv.push(i / segments, j / rings);
      if (i === segments || j === rings) continue;
      const a = j * (segments + 1) + i;
      index.push(a, a + segments + 1, a + 1, a + 1, a + segments + 1, a + segments + 2);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // A emenda tem vértices repetidos: sem a média, apareceria um risco.
  const normal = geometry.attributes.normal;
  const [a, b] = [new Vector3(), new Vector3()];
  for (let j = 0; j <= rings; j++) {
    const [first, last] = [j * (segments + 1), j * (segments + 1) + segments];
    a.fromBufferAttribute(normal, first).add(b.fromBufferAttribute(normal, last)).normalize();
    for (const i of [first, last]) normal.setXYZ(i, a.x, a.y, a.z);
  }
  for (const j of [0, rings]) {
    a.set(0, 0, 0);
    for (let i = 0; i < segments; i++) a.add(b.fromBufferAttribute(normal, j * (segments + 1) + i));
    a.normalize();
    for (let i = 0; i <= segments; i++) normal.setXYZ(j * (segments + 1) + i, a.x, a.y, a.z);
  }

  const color = new Uint8Array(width * height * 3);
  const relief = new Float32Array(width * height);
  const radius = new Float32Array(height);
  for (let y = 0; y < height; y++) {
    radius[y] = Math.max(0.06, table[Math.round(((y + 0.5) / height) * 2000)].x);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const [rgb, bump] = look(at((x + 0.5) / width, (y + 0.5) / height), (y + 0.5) / height);
      color.set(
        rgb.map((v) => Math.min(255, Math.max(0, Math.round(v)))),
        i * 3,
      );
      relief[i] = bump;
    }
  }
  const normals = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const row = y * width;
      const du = (relief[row + ((x + 1) % width)] - relief[row + ((x + width - 1) % width)]) / 2;
      const up = relief[Math.max(0, y - 1) * width + x];
      const down = relief[Math.min(height - 1, y + 1) * width + x];
      const nx = (-du * width) / (2 * Math.PI * radius[y]);
      const ny = ((down - up) / 2) * (height / length);
      const l = Math.hypot(nx, ny, 1);
      normals.set(
        [nx / l, ny / l, 1 / l].map((v) => Math.round(v * 127.5 + 127.5)),
        (row + x) * 3,
      );
    }
  return { geometry, color, normals, width, height, at, length };
}

const CRUMB = hex('#ecd9b0');
const CRUMB_DEEP = hex('#c39a5e');
const TOASTED = hex('#9c6028');
const CHAR = hex('#5d3215');
/** Miolo cortado e tostado na chapa: alvéolos fundos, tostado só onde encostou. */
function crumb(p) {
  const big = cells(p, 9);
  const small = cells(p, 24);
  const hole = Math.max(1 - step(big, 0.12, 0.42), (1 - step(small, 0.15, 0.5)) * 0.6);
  const toast = step(fractal(p, 1.9, 11) + Math.hypot(p.x, p.z) * 0.32, 0.02, 0.62) * (1 - hole * 0.75);
  let rgb = mix(CRUMB, CRUMB_DEEP, hole * 0.85);
  rgb = mix(rgb, TOASTED, toast * 0.72);
  rgb = mix(rgb, CHAR, step(fractal(p, 4.5, 5), 0.3, 0.75) * toast * 0.55);
  return [rgb.map((v) => v * (0.96 + noise(p, 30) * 0.05)), -hole * 0.024 + noise(p, 38) * 0.0016];
}

const PALE = hex('#d8ab6c');
const GOLD = hex('#b87632');
const BROWN = hex('#8a4819');
const DARK = hex('#55290e');
/** Casca: assada por igual não existe. baked vai de 0 (claro) a 1 (bem assado). */
function crust(p, baked) {
  const patch = fractal(p, 1.7, 3);
  const k = Math.min(1.1, Math.max(0, baked + patch * 0.34 + noise(p, 7, 9) * 0.07));
  let rgb = k < 0.5 ? mix(PALE, GOLD, k * 2) : mix(GOLD, BROWN, (k - 0.5) * 2);
  rgb = mix(rgb, DARK, step(patch + baked * 0.5, 0.62, 1.05) * 0.55);
  // Poros e ruguinhas da casca, com farinha tostada mais escura no fundo.
  const pore = 1 - step(cells(p, 21), 0.07, 0.24);
  const wrinkle = Math.abs(noise(p, 15, 2)) * 0.5 + Math.abs(noise(p, 33, 4)) * 0.3;
  rgb = rgb.map((v) => v * (1 - pore * 0.24) * (0.94 + wrinkle * 0.14 + noise(p, 60) * 0.035));
  return [rgb, -pore * 0.007 + wrinkle * 0.0042 + noise(p, 52) * 0.0011 + fractal(p, 5, 8) * 0.008];
}

/** Passa de um material a outro, calculando só o que aparece. */
function blend(k, first, second) {
  if (k === 0) return first();
  const [color, bump] = second();
  if (k === 1) return [color, bump];
  const [under, depth] = first();
  return [mix(under, color, k), depth + (bump - depth) * k];
}

/** Gergelins sorteados, com falhas e grupinhos; meio afundados na massa. */
function seeds(at) {
  const placed = [];
  const parts = [];
  const [up, normal, side] = [new Vector3(0, 1, 0), new Vector3(), new Vector3()];
  for (let tries = 0; placed.length < 150 && tries < 9000; tries++) {
    const [u, v] = [random(), 0.52 + random() ** 0.8 * 0.48];
    const p = at(u, v);
    if (p.y < 0.36 || random() > step(p.y, 0.3, 0.62) || random() > 0.4 + fractal(p, 2.6, 20) * 1.1) continue;
    if (placed.some((q) => q.distanceTo(p) < 0.052)) continue;
    placed.push(p);
    normal.subVectors(at((u + 0.004) % 1, v), p);
    side.subVectors(at(u, Math.min(1, v + 0.004)), p);
    normal.cross(side).normalize();
    if (normal.dot(p) < 0) normal.negate();
    const size = 0.82 + random() * 0.38;
    const geometry = new SphereGeometry(0.031, 8, 6);
    const tint = mix(hex('#eddcb8'), hex('#c4995c'), random() ** 2);
    const turn = random() * Math.PI * 2;
    const lean = (random() - 0.5) * 0.5;
    const position = geometry.attributes.position;
    const colors = new Float32Array(position.count * 3);
    const q = new Vector3();
    for (let i = 0; i < position.count; i++) {
      q.fromBufferAttribute(position, i);
      // Gota: uma ponta fina e a outra redonda.
      const taper = 1 - step(q.x, -0.005, 0.034) * 0.55;
      q.set(q.x * 1.12, q.y * 0.42 * taper, q.z * 0.66 * taper).multiplyScalar(size);
      q.applyAxisAngle(side.set(0, 0, 1), lean).applyAxisAngle(up, turn);
      position.setXYZ(i, q.x, q.y, q.z);
      colors.set(
        tint.map((c) => linear(c * (0.86 + 0.14 * taper))),
        i * 3,
      );
    }
    geometry.rotateX(Math.PI / 2).lookAt(normal.clone());
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.userData = { normal: normal.clone(), p };
    parts.push(geometry);
  }
  return parts.map((geometry) => {
    const { normal: n, p } = geometry.userData;
    geometry.translate(p.x + n.x * 0.003, p.y + n.y * 0.003, p.z + n.z * 0.003);
    geometry.computeVertexNormals();
    geometry.deleteAttribute('uv');
    return geometry;
  });
}

export function bunTop() {
  const bun = turned({
    profile: [
      [0, 0.035],
      [0.6, 0.03],
      [0.93, 0.0],
      [1.045, 0.05],
      [1.085, 0.16],
      [1.05, 0.31],
      [0.93, 0.47],
      [0.69, 0.6],
      [0.36, 0.675],
      [0, 0.69],
    ],
    shape: (p) => {
      const k = 1 + noise(p, 0.9, 5) * 0.035 + noise(p, 2.3, 1) * 0.012;
      p.set(p.x * k * 1.015, p.y * (1 + noise(p, 0.8, 30) * 0.07), p.z * k * 0.985);
      // Beira amassada onde a mão segurou e onde a fatia não assentou por igual.
      p.y += step(Math.hypot(p.x, p.z), 0.7, 1.1) * (1 - step(p.y, 0.05, 0.4)) * noise(p, 1.5, 12) * 0.03;
      return p;
    },
    look: (p, v) => {
      const edge = v + noise(p, 6) * 0.006;
      return blend(
        step(edge, 0.325, 0.345),
        () => crumb(p),
        () => crust(p, step(p.y, 0.06, 0.52) * 0.98 + 0.06),
      );
    },
  });
  return { ...bun, seeds: mergeGeometries(seeds(bun.at)) };
}

export const bunBottom = () =>
  turned({
    profile: [
      [0, 0],
      [0.75, 0],
      [0.96, 0.03],
      [1.045, 0.11],
      [1.035, 0.2],
      [0.985, 0.262],
      [0.9, 0.278],
      [0.5, 0.275],
      [0, 0.275],
    ],
    shape: (p) => {
      const k = 1 + noise(p, 1, 40) * 0.035 + noise(p, 2.6, 41) * 0.012;
      p.set(p.x * k, p.y * (1 + noise(p, 1.2, 44) * 0.08), p.z * k);
      if (p.y > 0.2) p.y += fractal(p, 3, 46) * 0.012;
      return p;
    },
    look: (p, v) => {
      const edge = v + noise(p, 6) * 0.008;
      return blend(
        step(edge, 0.525, 0.545),
        () => crust(p, 0.8 - step(p.y, 0.03, 0.22) * 0.55),
        () => crumb(p),
      );
    },
  });

function painted(geometry, paint) {
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const p = new Vector3();
  for (let i = 0; i < position.count; i++) colors.set(paint(p.fromBufferAttribute(position, i), i).map(linear), i * 3);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Fatia derretida sobre a carne: segue a superfície dela, lisa por cima dos grumos, e gruda na lateral. */
export function cheese({ at: meat, length }, base) {
  const N = 90;
  const [point, sample, outward] = [new Vector3(), new Vector3(), new Vector3()];
  const drape = (x, z, lift) => {
    const r = Math.hypot(x, z);
    const u = (Math.atan2(z, x) / (2 * Math.PI) + 1) % 1;
    point.set(0, 0, 0);
    let weight = 0;
    // A média em volta desfaz os grumos: queijo mole não copia cada um.
    for (const [du, dv] of [
      [0, 0],
      [0.02, 0],
      [-0.02, 0],
      [0, 0.03],
      [0, -0.03],
      [0.012, 0.018],
      [-0.012, 0.018],
      [0.012, -0.018],
      [-0.012, -0.018],
    ]) {
      sample.copy(meat((u + du + 1) % 1, Math.min(1, Math.max(0, 1 - r / length + dv))));
      const w = du || dv ? 1 : 2;
      point.addScaledVector(sample, w);
      weight += w;
    }
    point.divideScalar(weight);
    // Para fora da carne: para cima no topo, para o lado na beira.
    const lean = step(r, 0.86, 1.2);
    outward.set((x / (r || 1)) * lean, 1 - lean * 0.92, (z / (r || 1)) * lean).normalize();
    return point.addScaledVector(outward, 0.034 + lift);
  };
  const position = [];
  const index = [];
  const rim = [];
  for (const side of [1, -1])
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const [a, b] = [(i / N) * 2 - 1, (j / N) * 2 - 1];
        // Quadrado de cantos arredondados, com a beira irregular.
        const corner = 1 - 0.07 * (a * a * b * b) ** 2;
        const flat = new Vector3(a * 0.95 * corner, 0, b * 0.95 * corner);
        const border = Math.max(Math.abs(a), Math.abs(b));
        flat.multiplyScalar(1 + step(border, 0.55, 1) * (noise(flat, 1.6, 50) * 0.055 + noise(flat, 4, 51) * 0.018));
        const thick =
          0.019 * (1 + step(border, 0.8, 0.97) * 0.35) * Math.sqrt(Math.max(0, 1 - step(border, 0.955, 1.0)));
        const p = drape(flat.x, flat.z, side * thick);
        position.push(p.x, p.y - base, p.z);
        rim.push(border);
        if (i === N || j === N) continue;
        const k = (side === 1 ? 0 : (N + 1) ** 2) + j * (N + 1) + i;
        if (side === 1) index.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2);
        else index.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1);
      }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // A luz atravessa a parte fina: a beira clareia, como no queijo derretido.
  return painted(geometry, (p, i) =>
    mix(
      mix(hex('#df9424'), hex('#e59d2f'), 0.5 + noise(p, 1.3, 55) * 0.4),
      hex('#efb552'),
      step(rim[i], 0.88, 1) * 0.7,
    ),
  );
}

/** Anéis de uma fatia crua: quase brancos, achatados e tortos, com roxo só na película de fora. */
export function onion() {
  const rings = [
    [0.93, 0.02, -0.01, 0.062],
    [0.79, 0.05, 0.03, 0.058],
    [0.645, -0.02, 0.06, 0.056],
    [0.5, -0.1, 0.0, 0.052],
    [0.35, -0.02, -0.07, 0.048],
    [0.2, 0.05, -0.02, 0.042],
  ];
  const section = 10;
  return mergeGeometries(
    rings.map(([radius, x, z, width], n) => {
      const around = Math.round(40 + radius * 90);
      const position = [];
      const index = [];
      const outside = [];
      for (let i = 0; i < around; i++) {
        const a = (i / around) * 2 * Math.PI;
        const dir = new Vector3(Math.cos(a), n * 0.7, Math.sin(a));
        const r = radius * (1 + noise(dir, 0.7, 60) * 0.06);
        const w = width * (1 + noise(dir, 0.9, 62) * 0.2);
        const lift = noise(dir, 0.6, 63) * 0.022 + 0.045;
        for (let j = 0; j < section; j++) {
          const t = ((j + 0.5) / section) * 2 * Math.PI;
          // Corte de faca, com as quinas arredondadas: nem tubo, nem caixa.
          const [c, s] = [Math.cos(t), Math.sin(t)].map((v) => Math.sign(v) * Math.abs(v) ** 0.68);
          position.push(x + dir.x * (r + (c * w) / 2), lift + s * 0.034, z + dir.z * (r + (c * w) / 2));
          outside.push(c);
          const [k, next] = [i * section + j, ((i + 1) % around) * section + j];
          const [l, m] = [i * section + ((j + 1) % section), ((i + 1) % around) * section + ((j + 1) % section)];
          index.push(k, l, next, next, l, m);
        }
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      // Só o anel de fora tem casca roxa; os de dentro, quase nada.
      const purple = [0.95, 0.3, 0.14][n] ?? 0.06;
      return painted(geometry, (p, i) =>
        mix(hex(n % 2 ? '#fbfaf3' : '#fffdf8'), hex('#8a3f70'), step(outside[i], 0.84, 0.98) * purple),
      );
    }),
  );
}

const SKIN = hex('#a3200f');
const FLESH = hex('#c9402c');
const FLESH_PALE = hex('#e08a6c');
const GEL = hex('#a5401a');
const SEED = hex('#e3c27c');
/** Uma fatia de tomate: parede, miolo pálido e bolsas de gel com sementes, fundas e molhadas. */
export function tomatoSlice(n) {
  const chambers = [5, 4, 6][n % 3];
  const id = 70 + n * 13;
  // Sementes em volta do miolo, de ponta para o centro, duas fileiras tortas por bolsa.
  const pips = [];
  for (let c = 0; c < chambers; c++)
    for (let k = 0; k < 9; k++) {
      const a = ((c + 0.5 + (random() - 0.5) * 0.62) / chambers) * 2 * Math.PI;
      const r = 0.2 + random() * 0.2;
      pips.push([Math.cos(a) * r, Math.sin(a) * r, a + (random() - 0.5) * 0.7]);
    }
  return turned({
    // Quinas vivas, de faca: a casca é só a faixa fina de fora.
    profile: [
      [0, 0],
      [0.5, 0],
      [0.594, 0],
      [0.603, 0.004],
      [0.607, 0.036],
      [0.603, 0.068],
      [0.594, 0.072],
      [0.5, 0.072],
      [0, 0.072],
    ],
    segments: 90,
    rings: 60,
    width: 768,
    height: 512,
    shape: (p) => {
      const k = 1 + noise({ x: p.x, y: 0, z: p.z }, 1.3, id) * 0.07;
      return p.set(p.x * k, p.y * (1 + noise(p, 1.1, id) * 0.12), p.z * k);
    },
    look: (p, v) => {
      const r = Math.hypot(p.x, p.z);
      const a = Math.atan2(p.z, p.x) + noise(p, 2.2, id) * 0.16;
      const cut = 1 - step(v < 0.5 ? v : 1 - v, 0.462, 0.47);
      const wall = Math.abs((((((a / (2 * Math.PI)) * chambers) % 1) + 1) % 1) - 0.5) * 2;
      const pocket =
        step(1 - wall, 0.16 + 0.05 / (r + 0.1), 0.34 + 0.05 / (r + 0.1)) *
        step(r + noise(p, 5, id) * 0.025, 0.13, 0.2) *
        (1 - step(r + noise(p, 4, id + 3) * 0.02, 0.42, 0.475));
      const fiber = Math.abs(noise({ x: a * 3, y: r * 1.5, z: n }, 2.2, id));
      let rgb = mix(FLESH, FLESH_PALE, (1 - step(r, 0.05, 0.3)) * 0.8 + fiber * 0.34);
      rgb = mix(rgb, GEL, pocket * (0.72 + noise(p, 9, id) * 0.25));
      let bump = -pocket * 0.02 + noise(p, 26, id) * 0.0016 + fiber * 0.002;
      if (pocket > 0.25)
        for (const [x, z, turn] of pips) {
          const [dx, dz] = [p.x - x, p.z - z];
          const along = dx * Math.cos(turn) + dz * Math.sin(turn);
          const across = -dx * Math.sin(turn) + dz * Math.cos(turn);
          const d = Math.hypot(along / 0.034, across / (0.017 + along * 0.18));
          if (d > 1.5) continue;
          const inside = 1 - step(d, 0.7, 1.05);
          // Cada semente tem sua gota de gel em volta.
          rgb = mix(mix(rgb, hex('#c8672c'), (1 - step(d, 1, 1.5)) * 0.5), SEED, inside * 0.9);
          bump += inside * 0.01;
        }
      return [mix(mix(SKIN, hex('#c4481f'), step(noise(p, 2, id + 5), 0, 0.8) * 0.45), rgb, cut), bump * cut];
    },
  });
}

/** Carne moída prensada: grumos miúdos, beira rachada, crosta escura onde encostou na chapa e gordura brilhando. */
export const patty = () =>
  turned({
    profile: [
      [0, 0],
      [0.8, 0],
      [1.02, 0.03],
      [1.09, 0.13],
      [1.08, 0.23],
      [1.0, 0.315],
      [0.8, 0.335],
      [0, 0.335],
    ],
    segments: 200,
    rings: 90,
    width: 1536,
    height: 896,
    shape: (p) => {
      const r = Math.hypot(p.x, p.z);
      const side = step(r, 0.75, 1.05);
      const grain = cells(p, 7.5);
      // Rachaduras que entram pela beira, como na carne prensada à mão.
      const crack = (1 - step(Math.abs(noise(p, 2.6, 90)), 0.0, 0.11)) * side;
      const push = noise(p, 1.2, 91) * 0.05 + (0.5 - grain) * 0.05 * side - crack * 0.055;
      const k = 1 + (push / Math.max(0.3, r)) * side;
      const top = p.y > 0.17 ? 1 : 0.35;
      p.set(p.x * k, p.y + ((0.5 - grain) * 0.032 + fractal(p, 2.2, 92) * 0.035) * top, p.z * k);
      return p;
    },
    look: (p) => {
      const r = Math.hypot(p.x, p.z);
      const coarse = cells(p, 7.5);
      const fine = cells(p, 19);
      const crevice = step(coarse, 0.45, 0.95) * 0.6 + step(fine, 0.45, 0.95) * 0.4;
      const sear = step(fractal(p, 2.8, 93) + (1 - step(r, 0.9, 1.08)) * 0.42 - crevice * 0.35, 0.0, 0.62);
      let rgb = mix(hex('#7a5138'), hex('#94694a'), 0.5 + noise(p, 6, 94) * 0.5);
      rgb = mix(rgb, hex('#5a2f20'), step(noise(p, 3.4, 95), 0.1, 0.7) * 0.5);
      rgb = mix(rgb, hex('#2b1a12'), sear * 0.86);
      rgb = mix(rgb, hex('#1d100b'), crevice * 0.62);
      // Pontos de gordura clara e de pimenta.
      rgb = mix(rgb, hex('#b98f68'), step(noise(p, 13, 96), 0.55, 0.8) * (1 - sear) * 0.6);
      rgb = mix(rgb, hex('#120b08'), step(noise(p, 27, 97), 0.62, 0.75) * 0.8);
      return [rgb, -crevice * 0.016 + (1 - fine) * 0.012 + noise(p, 34, 98) * 0.0034 + noise(p, 62, 99) * 0.0014];
    },
  });
