import * as THREE from 'three';
import { COLORS } from './constants.js';

const cache = new Map();

/** Glossy ABS plastic. */
export function makePlasticMaterial(hex) {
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

export function getColorMaterial(colorIndex) {
  if (!cache.has(colorIndex)) {
    const c = COLORS[colorIndex] ?? COLORS[0];
    cache.set(colorIndex, makePlasticMaterial(c.hex));
  }
  return cache.get(colorIndex);
}
