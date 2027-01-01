// Página só de desenvolvimento: desenha cada peça do GLB com a luz do site e devolve em WebP.
import { useGLTF } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Suspense, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import MODEL from '../src/assets/burger.glb?url';
import { NeutralToneMapping } from 'three';
import { translucent } from '../src/three/translucent';
import { EXPOSURE, Lights } from '../src/three/lights';
import { ELEVATION, FOV, MODEL_KEYS, SPRITE } from '../src/three/burger';

const distance = SPRITE.height / 2 / Math.tan((FOV / 2) * (Math.PI / 180));
const center = SPRITE.height / 2 - SPRITE.base;

function Shoot() {
  const { nodes } = useGLTF(MODEL);
  const frame = useRef(0);
  useFrame(({ gl, scene, camera }) => {
    if (frame.current++ !== 5) return;
    camera.position.set(0, center + Math.sin(ELEVATION) * distance, Math.cos(ELEVATION) * distance);
    camera.lookAt(0, center, 0);
    const out: Record<string, string> = {};
    for (const key of MODEL_KEYS) {
      const node = translucent(nodes[key]!);
      node.traverse((part) => Object.assign(part, { castShadow: true, receiveShadow: true }));
      scene.add(node);
      gl.render(scene, camera);
      out[key] = gl.domElement.toDataURL('image/webp', 0.86);
      scene.remove(node);
    }
    Object.assign(window, { sprites: out });
  });
  return null;
}

createRoot(document.getElementById('root')!).render(
  <div style={{ width: 800, height: 400 }}>
    <Canvas
      dpr={1}
      camera={{ fov: FOV }}
      shadows="percentage"
      gl={{ preserveDrawingBuffer: true, alpha: true, toneMapping: NeutralToneMapping, toneMappingExposure: EXPOSURE }}
    >
      <Suspense>
        <Lights />
        <Shoot />
      </Suspense>
    </Canvas>
  </div>,
);
