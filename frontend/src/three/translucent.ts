import type { Mesh, MeshStandardMaterial, Object3D } from 'three';

/** Quanto da luz principal atravessa cada peça fina, e com que cor ela sai do outro lado. */
const THROUGH: Record<string, string> = {
  lettuce: 'vec3(.62, .6, .2)',
  cheese: 'vec3(.3, .24, .12)',
  onion: 'vec3(.34)',
};

/** Folha contra a luz brilha: soma à face escura a luz que bate no lado de trás. Bem mais barato que transmissão real. */
export function translucent(node: Object3D) {
  node.traverse((part) => {
    const material = (part as Mesh).material as MeshStandardMaterial | undefined;
    const tint = material && THROUGH[material.name];
    if (!tint) return;
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#if NUM_DIR_LIGHTS > 0
          outgoingLight += directionalLights[0].color * max(dot(-normal, directionalLights[0].direction), 0.)
            * diffuseColor.rgb * ${tint};
        #endif
        #include <opaque_fragment>`,
      );
    };
    // Sem uma chave própria, o three reaproveitaria o mesmo shader para as três peças.
    material.customProgramCacheKey = () => tint;
  });
  return node;
}
