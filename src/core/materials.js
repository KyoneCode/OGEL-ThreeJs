import * as THREE from 'three';
import { COLORS } from './constants.js';

const cache = new Map();

/**
 * Glossy ABS plastic. lite = true gives a MeshStandardMaterial tuned to look close to the
 * clearcoated physical one at a fraction of the fragment-shader cost (used on phones).
 */
export function makePlasticMaterial(hex, lite = false) {
  if (lite) {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: 0.24,
      metalness: 0,
      envMapIntensity: 1.25,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    roughness: 0.32,
    metalness: 0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    specularIntensity: 0.6,
    envMapIntensity: 1,
  });
}

export function getColorMaterial(colorIndex, lite = false) {
  const key = lite ? `lite:${colorIndex}` : colorIndex;
  if (!cache.has(key)) {
    const c = COLORS[colorIndex] ?? COLORS[0];
    cache.set(key, makePlasticMaterial(c.hex, lite));
  }
  return cache.get(key);
}
