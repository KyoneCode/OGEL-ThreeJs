import * as THREE from 'three';
import { COLORS } from './constants.js';

const cache = new Map();

/**
 * Fake shadows (see stage.js): a height map of the build's shadow, shared by all plastic
 * materials. The stage that is rendering sets these right before it draws.
 */
export const fakeShadowUniforms = {
  fsOn: { value: 0 },
  fsMap: { value: null },
  fsXform: { value: new THREE.Vector4() }, // world x/z origin, 1 / plate size
};

function withFakeShadow(mat) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, fakeShadowUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFsPos;\nvarying vec3 vFsN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fsWp = vec4(transformed, 1.0);
        vec3 fsN = objectNormal;
        #ifdef USE_INSTANCING
          fsWp = instanceMatrix * fsWp;
          fsN = mat3(instanceMatrix) * fsN;
        #endif
        vFsPos = (modelMatrix * fsWp).xyz;
        vFsN = normalize(mat3(modelMatrix) * fsN);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFsPos;\nvarying vec3 vFsN;\nuniform float fsOn;\nuniform sampler2D fsMap;\nuniform vec4 fsXform;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (fsOn > 0.5) {
          // Look half a stud outward, so faces turned to the sun aren't shaded by their own brick.
          vec2 fsUv = (vFsPos.xz + vFsN.xz * 0.5 - fsXform.xy) * fsXform.zw;
          float fsCeil = texture2D(fsMap, fsUv).r;
          float fsShade = smoothstep(0.03, 0.3, fsCeil - vFsPos.y);
          reflectedLight.directDiffuse *= 1.0 - 0.8 * fsShade;
          reflectedLight.directSpecular *= 1.0 - fsShade;
          reflectedLight.indirectDiffuse *= 1.0 - 0.15 * fsShade;
        }`);
  };
  mat.customProgramCacheKey = () => 'fake-shadow';
  return mat;
}

/**
 * Glossy ABS plastic. lite = true gives a MeshStandardMaterial tuned to look close to the
 * clearcoated physical one at a fraction of the fragment-shader cost (used on phones).
 */
export function makePlasticMaterial(hex, lite = false) {
  if (lite) {
    return withFakeShadow(new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: 0.24,
      metalness: 0,
      envMapIntensity: 1.25,
    }));
  }
  return withFakeShadow(new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    roughness: 0.32,
    metalness: 0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    specularIntensity: 0.6,
    envMapIntensity: 1,
  }));
}

export function getColorMaterial(colorIndex, lite = false) {
  const key = lite ? `lite:${colorIndex}` : colorIndex;
  if (!cache.has(key)) {
    const c = COLORS[colorIndex] ?? COLORS[0];
    cache.set(key, makePlasticMaterial(c.hex, lite));
  }
  return cache.get(key);
}
