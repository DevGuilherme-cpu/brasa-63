import { useLoader, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo } from 'react';
import {
  CubeTexture,
  DataTexture,
  FileLoader,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBFormat,
  UnsignedInt5999Type,
} from 'three';
import ENVIRONMENT from '../assets/environment.bin?url';

/** Lado do cubo de reflexos em cada nível, do mais nítido ao mais difuso. */
export const ENVIRONMENT_SIZES = [64, 32, 16, 8];

export const EXPOSURE = 1;

class BufferLoader extends FileLoader {
  override responseType = 'arraybuffer' as const;
}

function environmentFrom(data: ArrayBuffer) {
  let offset = 0;
  // O three conta os níveis sem o primeiro: o último, vazio, só completa a conta e nunca é lido.
  const levels = [...ENVIRONMENT_SIZES, 4].map((size) =>
    Array.from({ length: 6 }, () => {
      const length = size * size;
      const pixels = offset < data.byteLength ? new Uint32Array(data, offset, length) : new Uint32Array(length);
      offset += length * 4;
      return new DataTexture(pixels, size, size, RGBFormat, UnsignedInt5999Type);
    }),
  );
  const cube = new CubeTexture(levels[0]);
  Object.assign(cube, { isPMREMTexture: true, mipmaps: levels.slice(1).map((image) => ({ image })) });
  cube.format = RGBFormat;
  cube.type = UnsignedInt5999Type;
  cube.magFilter = LinearFilter;
  cube.minFilter = LinearMipmapLinearFilter;
  cube.generateMipmaps = false;
  cube.needsUpdate = true;
  return cube;
}

/** Luz de foto de comida: uma janela neutra e suave de lado, e a brasa só no contorno de trás. */
export function Lights() {
  const scene = useThree((state) => state.scene);
  // Reflexos já calculados (scripts/bake-environment.mjs): fazer isso ao abrir a página travava o celular.
  const data = useLoader(BufferLoader, ENVIRONMENT) as ArrayBuffer;
  const texture = useMemo(() => environmentFrom(data), [data]);
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- a cena do three é mutável por natureza
    scene.environment = texture;
    scene.environmentIntensity = 0.34;
    return () => texture.dispose();
  }, [scene, texture]);
  return (
    <>
      {/* Só ela faz sombra: é a sombra que assenta uma camada na outra. */}
      <directionalLight
        castShadow
        color="#fff4e6"
        intensity={3.1}
        position={[5, 6, 3.4]}
        shadow-mapSize={[512, 512]}
        shadow-radius={3}
        shadow-intensity={0.65}
        shadow-normalBias={0.02}
        shadow-bias={-0.0004}
      >
        <orthographicCamera attach="shadow-camera" args={[-2, 2, 3.4, -3.4, 0.5, 18]} />
      </directionalLight>
      <directionalLight color="#ff8a4d" intensity={1} position={[-4, 0.4, -4]} />
    </>
  );
}
