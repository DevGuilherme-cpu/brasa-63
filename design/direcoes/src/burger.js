// Burger provisório, todo em código. Será trocado pelos GLB da Meshy na etapa 4.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Semente fixa: o burger precisa ser igual em toda carga.
let semente = 63;
const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
const simplex = new SimplexNoise({ random: rnd });
const ruido = (p, f) => simplex.noise3d(p.x * f, p.y * f, p.z * f);
const { clamp, lerp, damp, smoothstep } = THREE.MathUtils;
const cor = (hex) => new THREE.Color(hex);

function pintar(geo, fn) {
  const pos = geo.attributes.position;
  const cores = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    fn(p.fromBufferAttribute(pos, i), c);
    c.toArray(cores, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  return geo;
}

function deformar(geo, fn) {
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    fn(p.fromBufferAttribute(pos, i));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Sólido de revolução com a emenda soldada, para o relevo não abrir costura.
function torno(perfil, seg = 128, divisoes = 90) {
  const curva = new THREE.CatmullRomCurve3(perfil.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  const pts = curva.getSpacedPoints(divisoes).map((v) => new THREE.Vector2(Math.max(0, v.x), v.y));
  const g = new THREE.LatheGeometry(pts, seg);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  return mergeVertices(g, 1e-4);
}

const material = (extra) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, ...extra });

function paoDeCima() {
  const g = new THREE.Group();
  const geo = deformar(
    torno([[0, 0], [0.7, 0], [0.98, 0.02], [1.07, 0.13], [1.05, 0.29], [0.92, 0.47], [0.66, 0.62], [0.34, 0.7], [0, 0.72]]),
    (p) => p.multiplyScalar(1 + ruido(p, 1.4) * 0.018 + ruido(p, 9) * 0.0025),
  );
  const claro = cor('#e2a65a'), dourado = cor('#b8641f'), tostado = cor('#7d3511'), miolo = cor('#f0d6a4');
  pintar(geo, (p, c) => {
    const h = p.y / 0.72 + ruido(p, 3) * 0.06;
    if (p.y < 0.03) c.copy(miolo).lerp(tostado, smoothstep(ruido(p, 5), 0, 0.9) * 0.7);
    else c.copy(claro).lerp(dourado, smoothstep(h, 0.08, 0.38)).lerp(tostado, smoothstep(h, 0.45, 1.05) * 0.85);
  });
  g.add(new THREE.Mesh(geo, material({ roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.35 })));

  const semen = new THREE.SphereGeometry(0.03, 10, 8).scale(1, 0.5, 0.62);
  const n = 130;
  const inst = new THREE.InstancedMesh(semen, new THREE.MeshStandardMaterial({ color: '#f3dcae', roughness: 0.5 }), n);
  const raio = new THREE.Raycaster();
  const casca = g.children[0];
  const o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / n) * 0.86 + rnd() * 0.03;
    raio.set(new THREE.Vector3(Math.cos(a) * r, 3, Math.sin(a) * r), new THREE.Vector3(0, -1, 0));
    const hit = raio.intersectObject(casca)[0];
    if (!hit) continue;
    o.position.copy(hit.point);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), hit.face.normal.clone().multiplyScalar(Math.sign(hit.face.normal.y) || 1));
    o.rotateY(rnd() * Math.PI);
    o.updateMatrix();
    inst.setMatrixAt(i, o.matrix);
  }
  g.add(inst);
  return g;
}

function paoDeBaixo() {
  const geo = deformar(
    torno([[0, 0], [0.8, 0], [0.97, 0.04], [1.03, 0.15], [1.0, 0.25], [0.9, 0.28], [0, 0.28]]),
    (p) => p.multiplyScalar(1 + ruido(p, 1.6) * 0.015),
  );
  const claro = cor('#e8b56c'), dourado = cor('#a9561c'), miolo = cor('#f2dcae');
  pintar(geo, (p, c) => {
    if (p.y > 0.255) c.copy(miolo).lerp(dourado, smoothstep(ruido(p, 6), 0.1, 0.9) * 0.6);
    else c.copy(dourado).lerp(claro, smoothstep(p.y, 0.05, 0.24));
  });
  return new THREE.Mesh(geo, material({ roughness: 0.55 }));
}

function carne() {
  const geo = deformar(
    torno([[0, 0], [0.8, 0], [1.0, 0.04], [1.07, 0.15], [1.02, 0.27], [0.84, 0.31], [0, 0.31]], 220, 130),
    (p) => {
      const d = ruido(p, 2.4) * 0.03 + Math.abs(ruido(p, 8)) * 0.045 + Math.abs(ruido(p, 19)) * 0.02;
      const r = Math.hypot(p.x, p.z) || 1;
      p.x += (p.x / r) * d; p.z += (p.z / r) * d;
      p.y += p.y > 0.2 ? d * 0.7 : 0;
    },
  );
  const escuro = cor('#1f0d07'), marrom = cor('#5a2a17'), suco = cor('#8a4022');
  pintar(geo, (p, c) => c.copy(escuro)
    .lerp(marrom, smoothstep(Math.abs(ruido(p, 8)), 0.02, 0.45))
    .lerp(suco, smoothstep(ruido(p, 14), 0.35, 0.9) * 0.6));
  return new THREE.Mesh(geo, material({ roughness: 0.58, clearcoat: 0.35, clearcoatRoughness: 0.4 }));
}

function queijo() {
  const geo = deformar(new THREE.BoxGeometry(1.84, 0.05, 1.84, 70, 2, 70), (p) => {
    const r = Math.hypot(p.x, p.z);
    const cai = Math.max(0, r - 0.95);
    p.y += 0.03 - cai * 0.3 - cai * cai * 1.6 + ruido(p, 2) * 0.01;
    if (r > 0.95) { const k = (0.95 + cai * 0.78) / r; p.x *= k; p.z *= k; }
  });
  return new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: '#f0a01e', roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
}

function bacon() {
  const g = new THREE.Group();
  const carneB = cor('#8c2415'), gordura = cor('#e9b78a'), tostado = cor('#571409');
  [[-0.42, 0.12], [0.1, -0.1], [0.52, 0.06]].forEach(([z, giro], i) => {
    const geo = deformar(new THREE.BoxGeometry(2.42, 0.035, 0.4, 110, 1, 16), (p) => {
      p.z += Math.sin(p.x * 3 + i) * 0.03;
      p.y += Math.sin(p.x * 9 + i * 2) * 0.04 + Math.sin(p.z * 12) * 0.008 - Math.max(0, Math.abs(p.x) - 0.95) * 0.45;
    });
    pintar(geo, (p, c) => {
      const faixa = Math.sin(p.z * 32 + ruido(p, 2.2) * 2.4);
      c.copy(carneB).lerp(gordura, smoothstep(faixa, 0.25, 0.8)).lerp(tostado, smoothstep(ruido(p, 5), 0.2, 0.9) * 0.6);
    });
    const m = new THREE.Mesh(geo, material({ roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
    m.position.set(0, 0.06 + i * 0.012, z);
    m.rotation.y = giro;
    g.add(m);
  });
  return g;
}

function alface() {
  const claro = cor('#b9d765'), folha = cor('#5c9a2b'), borda = cor('#38721a');
  const g = new THREE.Group();
  [0, 1].forEach((n) => {
    const geo = new THREE.RingGeometry(0.02, 1.2 - n * 0.07, 220, 34).rotateX(-Math.PI / 2);
    geo.deleteAttribute('uv');
    geo.deleteAttribute('normal');
    const solda = mergeVertices(geo, 1e-4);
    deformar(solda, (p) => {
      const r = Math.hypot(p.x, p.z), a = Math.atan2(p.z, p.x) + n;
      const f = smoothstep(r, 0.55, 1.2);
      p.multiplyScalar(1 + f * 0.05 * Math.sin(a * 5 + n));
      p.y = f * (Math.sin(a * 11) * 0.075 + Math.sin(a * 23 + 1) * 0.04 - 0.05) + ruido(p, 4) * 0.015 + n * 0.035;
    });
    pintar(solda, (p, c) => {
      const r = Math.hypot(p.x, p.z);
      const veio = Math.abs(Math.sin(Math.atan2(p.z, p.x) * 14 + ruido(p, 3)));
      c.copy(claro).lerp(folha, smoothstep(r, 0.45, 1.0) * (0.55 + veio * 0.45)).lerp(borda, smoothstep(r, 1.02, 1.24));
    });
    g.add(new THREE.Mesh(solda, material({ roughness: 0.5, clearcoat: 0.25 })));
  });
  return g;
}

function tomate() {
  const g = new THREE.Group();
  const pele = cor('#a81408'), polpa = cor('#e0402a'), gel = cor('#e8812f'), semen = cor('#f3cf82');
  [[-0.4, -0.3, 0], [0.44, -0.24, 0.02], [0, 0.44, 0.04]].forEach(([x, z, y], i) => {
    const geo = torno([[0, 0], [0.5, 0], [0.58, 0.02], [0.6, 0.05], [0.58, 0.09], [0.5, 0.11], [0, 0.11]], 120, 80);
    pintar(deformar(geo, () => {}), (p, c) => {
      const r = Math.hypot(p.x, p.z), a = Math.atan2(p.z, p.x);
      const bolsa = smoothstep(Math.abs(Math.sin(a * 2.5)), 0.35, 0.6) * smoothstep(r, 0.16, 0.24) * (1 - smoothstep(r, 0.4, 0.47));
      const ponto = smoothstep(ruido(p, 16), 0.35, 0.6);
      c.copy(polpa).lerp(gel, bolsa * 0.8).lerp(semen, bolsa * ponto).lerp(pele, smoothstep(r, 0.52, 0.575));
    });
    const m = new THREE.Mesh(geo, material({ roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.15 }));
    m.position.set(x, y, z);
    m.rotation.set(0.03 * i, i * 1.7, 0.02);
    g.add(m);
  });
  return g;
}

function cebola() {
  const g = new THREE.Group();
  const branco = cor('#f3e4ea'), roxo = cor('#8e3268');
  [[0.92, 0, 0], [0.72, 0.04, 0.05], [0.52, -0.06, 0.02], [0.33, 0.05, -0.04]].forEach(([r, x, z], i) => {
    const geo = new THREE.TorusGeometry(r, 0.045, 14, 110).rotateX(Math.PI / 2);
    deformar(geo, (p) => { p.y += Math.sin(Math.atan2(p.z, p.x) * 2 + i) * 0.014; });
    pintar(geo, (p, c) => c.copy(branco).lerp(roxo, smoothstep(Math.hypot(p.x, p.z), r + 0.005, r + 0.04)));
    const m = new THREE.Mesh(geo, material({ roughness: 0.25, clearcoat: 0.6, transparent: true, opacity: 0.93 }));
    m.position.set(x, 0.045, z);
    g.add(m);
  });
  return g;
}

// De baixo para cima: [nome, construtor, altura de repouso, espessura usada para ancorar o texto]
const CAMADAS = [
  ['Pão de baixo', paoDeBaixo, 0, 0.28],
  ['Carne', carne, 0.27, 0.32],
  ['Queijo', queijo, 0.61, 0.06],
  ['Bacon', bacon, 0.64, 0.1],
  ['Alface', alface, 0.77, 0.1],
  ['Tomate', tomate, 0.84, 0.13],
  ['Cebola', cebola, 0.98, 0.09],
  ['Pão de cima', paoDeCima, 1.05, 0.72],
];
const ALTURA = 1.77;

function criarBrasas(qtd) {
  const pos = new Float32Array(qtd * 3), fase = new Float32Array(qtd);
  for (let i = 0; i < qtd; i++) {
    pos.set([(rnd() - 0.5) * 7, rnd() * 6, (rnd() - 0.5) * 4], i * 3);
    fase[i] = rnd();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('fase', new THREE.BufferAttribute(fase, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, px: { value: 1 } },
    vertexShader: `attribute float fase; uniform float t, px; varying float v;
      void main(){ vec3 p = position; float vida = fract(p.y/6. + t*(.03+fase*.05));
        p.y = vida*6. - 2.6; p.x += sin(t*(.4+fase)+fase*40.)*.28;
        v = smoothstep(0.,.12,vida)*(1.-smoothstep(.35,.95,vida))*(.55+.45*sin(t*(3.+fase*5.)+fase*90.));
        vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv;
        gl_PointSize = px*(1.6+fase*3.2); }`,
    fragmentShader: `varying float v; void main(){ float d = length(gl_PointCoord-.5);
      gl_FragColor = vec4(mix(vec3(1.,.28,.05), vec3(1.,.75,.35), smoothstep(.3,.0,d)), smoothstep(.5,.0,d)*v); }`,
  });
  return new THREE.Points(g, m);
}

/**
 * Monta a cena num <canvas>.
 * op: { luz: 'baixo'|'estudio'|'lateral', fov, elevacao, inclinacao, vao, brasas, giro }
 * estado (alvo, amortecido): { abrir 0..1, foco indice|null, quadro altura visível, x, y }
 */
export function montar(canvas, op = {}) {
  op = { luz: 'estudio', fov: 24, elevacao: 0.16, inclinacao: 0, vao: 0.42, brasas: 60, giro: 0.12, ...op };
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch {
    // Sem WebGL os textos seguem funcionando, com as camadas em posições fixas. A imagem estática entra na etapa 3.
    const tela = CAMADAS.map(([nome], i) => { const p = { x: innerWidth / 2, y: innerHeight * (0.88 - i * 0.107) }; return { nome, base: p, topo: p }; });
    return { alvo: {}, aoDesenhar: (fn) => { const f = () => { fn(tela, { abrir: 1 }); requestAnimationFrame(f); }; f(); } };
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));

  const cena = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const luzes = {
    baixo: { env: 0.2, l: [['#ff5a1a', 9, [0.4, -3, 2.6]], ['#ffb066', 2.6, [-3, 3, 3]], ['#ff7a2a', 4, [3, 1, -3]]] },
    estudio: { env: 0.42, l: [['#ffe3b8', 3.6, [-2.5, 4, 3]], ['#ff8a3a', 3.4, [3, 1.5, -3]], ['#ffc56b', 1, [2, -1, 3]]] },
    lateral: { env: 0.22, l: [['#ffe9cf', 5, [4, 2.6, 2]], ['#ff5f1f', 3.6, [-4, 0.5, -2]]] },
  }[op.luz];
  cena.environmentIntensity = luzes.env;
  luzes.l.forEach(([c, i, p]) => { const d = new THREE.DirectionalLight(c, i); d.position.set(...p); cena.add(d); });

  const eixo = new THREE.Group();
  eixo.rotation.z = op.inclinacao;
  cena.add(eixo);
  const grupos = CAMADAS.map(([nome, fn]) => { const g = new THREE.Group(); g.add(fn()); g.name = nome; eixo.add(g); return g; });
  const brasas = op.brasas ? criarBrasas(op.brasas) : null;
  if (brasas) cena.add(brasas);

  const camera = new THREE.PerspectiveCamera(op.fov, 1, 0.1, 100);
  const alvo = { abrir: 0, foco: null, quadro: 3, x: 0, y: 0 };
  const v = { abrir: 0, y: 0, quadro: 3, x: 0, oy: 0, mx: 0, my: 0, giro: 0 };
  const mouse = { x: 0, y: 0 };
  const quadros = [];
  let W = 1, H = 1, visivel = true, antes = performance.now(), pronto = false;

  const yDe = (i, abrir) => CAMADAS[i][2] - ALTURA / 2 + (i - 3.5) * op.vao * abrir;

  new ResizeObserver(() => {
    W = canvas.clientWidth || 1; H = canvas.clientHeight || 1;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    if (brasas) brasas.material.uniforms.px.value = renderer.getPixelRatio() * 1.2;
    pronto = false;
  }).observe(canvas);
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; }).observe(canvas);
  if (!calmo) addEventListener('pointermove', (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; }, { passive: true });

  const p = new THREE.Vector3();
  const naTela = (y) => { p.set(0, y, 0).applyMatrix4(eixo.matrixWorld).project(camera); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H }; };

  renderer.setAnimationLoop((agora) => {
    const dt = Math.min(0.05, (agora - antes) / 1000); antes = agora;
    if (!visivel || document.hidden) return;
    const suave = (a, b, k) => (calmo || !pronto ? b : damp(a, b, k, dt));
    v.abrir = suave(v.abrir, alvo.abrir, 6);
    v.y = suave(v.y, alvo.foco == null ? 0 : yDe(alvo.foco, alvo.abrir) + CAMADAS[alvo.foco][3] / 2, 5);
    v.quadro = suave(v.quadro, alvo.quadro, 5);
    v.x = suave(v.x, alvo.x, 5); v.oy = suave(v.oy, alvo.y, 5);
    v.mx = suave(v.mx, mouse.x, 4); v.my = suave(v.my, mouse.y, 4);
    if (!calmo) v.giro += dt * op.giro;
    pronto = true;

    grupos.forEach((g, i) => { g.position.y = yDe(i, v.abrir); g.rotation.y = v.giro + i * 0.12 * v.abrir + v.mx * 0.9; });
    // O quadro é a altura visível; em tela estreita garante também a largura do burger.
    const quadro = Math.max(v.quadro, 2.75 / camera.aspect);
    const dist = quadro / 2 / Math.tan(THREE.MathUtils.degToRad(op.fov / 2));
    const el = op.elevacao + v.my * 0.12;
    const cy = v.y * Math.cos(op.inclinacao), cx = -v.y * Math.sin(op.inclinacao);
    camera.position.set(cx, cy + Math.sin(el) * dist, Math.cos(el) * dist);
    camera.lookAt(cx, cy, 0);
    // x e y deslocam o burger na tela em fração do quadro, sem mudar a perspectiva.
    camera.setViewOffset(W, H, -v.x * W, v.oy * H, W, H);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(); eixo.updateMatrixWorld();
    if (brasas) { brasas.position.set(cx, cy, 0); if (!calmo) brasas.material.uniforms.t.value += dt; }
    renderer.render(cena, camera);
    if (quadros.length) {
      const tela = CAMADAS.map((c, i) => { const y = grupos[i].position.y; return { nome: c[0], base: naTela(y), topo: naTela(y + c[3]) }; });
      quadros.forEach((fn) => fn(tela, v));
    }
  });

  return { alvo, aoDesenhar: (fn) => quadros.push(fn) };
}

/** Progresso 0..1 de um elemento alto com palco fixo dentro. */
export function rolagem(el, fn) {
  const calc = () => { const r = el.getBoundingClientRect(); fn(clamp(-r.top / (r.height - innerHeight), 0, 1)); };
  addEventListener('scroll', calc, { passive: true });
  addEventListener('resize', calc);
  calc();
}

export const faixa = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
export { lerp, CAMADAS };
