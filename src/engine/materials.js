/**
 * Shared PBR MaterialLibrary obeying Visual Bible palettes, roughness/metalness contrast,
 * vertex-color AO, night emissives, and rain wet-road transitions.
 */
import * as THREE from 'three';

export class MaterialLibrary {
  constructor(textures) {
    this.textures = textures;

    this.limestone = new THREE.MeshStandardMaterial({
      map: textures.limestone.map,
      normalMap: textures.limestone.normalMap,
      roughnessMap: textures.limestone.roughnessMap,
      roughness: 0.86,
      metalness: 0.04,
      vertexColors: true,
    });

    this.plaster = new THREE.MeshStandardMaterial({
      map: textures.plaster.map,
      normalMap: textures.plaster.normalMap,
      roughness: 0.9,
      metalness: 0.02,
      vertexColors: true,
    });

    this.terracotta = new THREE.MeshStandardMaterial({
      map: textures.terracotta.map,
      normalMap: textures.terracotta.normalMap,
      roughness: 0.78,
      metalness: 0.05,
      vertexColors: true,
    });

    this.cobble = new THREE.MeshStandardMaterial({
      map: textures.cobble.map,
      normalMap: textures.cobble.normalMap,
      roughness: 0.78,
      metalness: 0.05,
      vertexColors: true,
    });

    this.asphalt = new THREE.MeshStandardMaterial({
      map: textures.asphalt.map,
      normalMap: textures.asphalt.normalMap,
      roughnessMap: textures.asphalt.roughnessMap,
      roughness: 0.84,
      metalness: 0.06,
    });

    this.woodShutter = new THREE.MeshStandardMaterial({
      map: textures.wood.map,
      roughness: 0.65,
      metalness: 0.04,
      vertexColors: true,
    });

    this.wroughtIron = new THREE.MeshStandardMaterial({
      color: 0x22262a,
      roughness: 0.42,
      metalness: 0.85,
    });

    this.glassWindow = new THREE.MeshStandardMaterial({
      color: 0x243442,
      roughness: 0.14,
      metalness: 0.6,
      emissive: new THREE.Color(0xffb458),
      emissiveIntensity: 0.0,
    });

    this.lampEmissive = new THREE.MeshStandardMaterial({
      color: 0xffe6b3,
      roughness: 0.25,
      metalness: 0.1,
      emissive: new THREE.Color(0xffb347),
      emissiveIntensity: 0.1,
    });

    this.neonTurquoise = new THREE.MeshStandardMaterial({
      color: 0x38e8c6,
      roughness: 0.2,
      metalness: 0.1,
      emissive: new THREE.Color(0x38e8c6),
      emissiveIntensity: 0.25,
    });

    this.terrain = new THREE.MeshStandardMaterial({
      map: textures.cobble.map,
      normalMap: textures.cobble.normalMap,
      roughness: 0.92,
      metalness: 0.02,
      vertexColors: true,
    });

    this.foliage = new THREE.MeshStandardMaterial({
      map: textures.foliage,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.0,
      vertexColors: true,
    });

    this.trunk = new THREE.MeshStandardMaterial({
      color: 0x5d4633,
      roughness: 0.92,
      metalness: 0.02,
    });

    this.industrialSteel = new THREE.MeshStandardMaterial({
      roughness: 0.45,
      metalness: 0.72,
      vertexColors: true,
    });

    this.cafeFabric = new THREE.MeshStandardMaterial({
      roughness: 0.72,
      metalness: 0.02,
      vertexColors: true,
    });

    this.shrub = new THREE.MeshStandardMaterial({
      color: 0x3b6036,
      roughness: 0.85,
      metalness: 0.0,
    });

    this.blossom = new THREE.MeshStandardMaterial({
      color: 0xc82b6e,
      roughness: 0.65,
      metalness: 0.0,
    });

    this.poolWater = new THREE.MeshStandardMaterial({
      color: 0x26b7c2,
      roughness: 0.15,
      metalness: 0.2,
    });

    this.all = [
      this.limestone,
      this.plaster,
      this.terracotta,
      this.cobble,
      this.asphalt,
      this.woodShutter,
      this.wroughtIron,
      this.glassWindow,
      this.lampEmissive,
      this.neonTurquoise,
      this.terrain,
      this.foliage,
      this.trunk,
      this.industrialSteel,
      this.cafeFabric,
      this.shrub,
      this.blossom,
      this.poolWater,
    ];
  }

  setNightAndWetness(nightFactor, wetnessFactor = 0) {
    this.glassWindow.emissiveIntensity = THREE.MathUtils.lerp(0.02, 1.35, nightFactor);
    this.lampEmissive.emissiveIntensity = THREE.MathUtils.lerp(0.15, 2.2, nightFactor);
    this.neonTurquoise.emissiveIntensity = THREE.MathUtils.lerp(0.25, 2.0, nightFactor);

    // Wet asphalt after rain looks slick and dark
    this.asphalt.roughness = THREE.MathUtils.lerp(0.84, 0.22, wetnessFactor);
    this.asphalt.metalness = THREE.MathUtils.lerp(0.06, 0.28, wetnessFactor);
    this.cobble.roughness = THREE.MathUtils.lerp(0.78, 0.30, wetnessFactor);
  }

  dispose() {
    for (const m of this.all) m.dispose();
    this.textures.dispose();
  }
}

/**
 * Bake vertical ambient occlusion into vertex colors so walls & recesses feel grounded.
 */
export function applyVertexColorAO(geometry, baseHex = 0xffffff, bottomAo = 0.62, topAo = 1.0) {
  geometry.computeBoundingBox();
  const pos = geometry.attributes.position;
  const minY = geometry.boundingBox.min.y;
  const maxY = Math.max(minY + 0.001, geometry.boundingBox.max.y);
  const c = new THREE.Color(baseHex);
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - minY) / (maxY - minY);
    const ao = bottomAo + (topAo - bottomAo) * Math.pow(Math.max(0, Math.min(1, t)), 0.75);
    colors[i * 3] = c.r * ao;
    colors[i * 3 + 1] = c.g * ao;
    colors[i * 3 + 2] = c.b * ao;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}
