import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** Luz lateral da direção C e brasa vinda de baixo, da direção A. */
export function Lights() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const target = pmrem.fromScene(new RoomEnvironment(), 0.04);
    // eslint-disable-next-line react-hooks/immutability -- a cena do three é mutável por natureza
    scene.environment = target.texture;
    scene.environmentIntensity = 0.26;
    pmrem.dispose();
    return () => target.dispose();
  }, [gl, scene]);
  return (
    <>
      <directionalLight color="#ffe9cf" intensity={4.4} position={[4, 2.8, 2.4]} />
      <directionalLight color="#ff5f1f" intensity={3.6} position={[-4, 0.5, -1.4]} />
      <directionalLight color="#ff5a1a" intensity={5} position={[0.2, -3.4, 2]} />
    </>
  );
}
