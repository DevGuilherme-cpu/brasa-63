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

/** Luz lateral da direção C e brasa vinda de baixo, da direção A. */
export function Lights() {
  const scene = useThree((state) => state.scene);
  // Reflexos já calculados (scripts/bake-environment.mjs): fazer isso ao abrir a página travava o celular.
  const data = useLoader(BufferLoader, ENVIRONMENT) as ArrayBuffer;
  const texture = useMemo(() => environmentFrom(data), [data]);
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- a cena do three é mutável por natureza
    scene.environment = texture;
    scene.environmentIntensity = 0.26;
    return () => texture.dispose();
  }, [scene, texture]);
  return (
    <>
      <directionalLight color="#ffe9cf" intensity={4.4} position={[4, 2.8, 2.4]} />
      <directionalLight color="#ff5f1f" intensity={3.6} position={[-4, 0.5, -1.4]} />
      <directionalLight color="#ff5a1a" intensity={5} position={[0.2, -3.4, 2]} />
    </>
  );
}
