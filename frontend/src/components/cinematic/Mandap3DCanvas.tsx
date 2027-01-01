'use client';

import React, { Component, type ComponentRef, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls, useAnimations, useGLTF } from '@react-three/drei';
import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createMandapTextures, type MandapTextureSet } from './mandapTextures';
import { createGlowSpriteTexture, createRosePetalGeometry, createSacredFireMaterial } from './mandapShaders';

// Synthesizes clean triplanar/box-projected UVs for meshes exported without UV maps
function ensureBoxUVs(geometry: THREE.BufferGeometry, tileScale = 1.0): void {
  if (geometry.attributes.uv) return;
  const pos = geometry.attributes.position;
  if (!pos) return;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const norm = geometry.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u: number;
    let v: number;
    if (ny >= nx && ny >= nz) {
      u = x * tileScale;
      v = z * tileScale;
    } else if (nx >= ny && nx >= nz) {
      u = z * tileScale;
      v = y * tileScale;
    } else {
      u = x * tileScale;
      v = y * tileScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function upgradeMaterial(
  rawMat: THREE.Material,
  textures: MandapTextureSet
): THREE.Material {
  const src = rawMat as THREE.MeshStandardMaterial;
  const name = (src.name || '').toLowerCase();
  const color = src.color ? src.color.clone() : new THREE.Color('#c8a56c');

  // Royal Burgundy Velvet Carpet
  if (name.includes('burgundy velvet carpet')) {
    return new THREE.MeshPhysicalMaterial({
      name: src.name,
      color: new THREE.Color('#c8a8a8'),
      map: textures.carpetColor,
      bumpMap: textures.carpetBump,
      bumpScale: 0.038,
      roughnessMap: textures.carpetRough,
      roughness: 0.94,
      metalness: 0.02,
      sheen: 0.72,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#6e1620'),
      envMapIntensity: 0.35,
    });
  }

  // Woven Gold Thread (Zari embroidery border)
  if (name.includes('woven gold thread')) {
    return new THREE.MeshPhysicalMaterial({
      name: src.name,
      color: color.multiplyScalar(1.18),
      bumpMap: textures.zariBump,
      bumpScale: 0.02,
      metalness: 0.72,
      roughness: 0.36,
      envMapIntensity: 1.5,
    });
  }

  // Antique Champagne Brass / Aged Bronze / Polished Gold
  if (
    name.includes('champagne brass') ||
    name.includes('aged bronze') ||
    name.includes('polished gold')
  ) {
    const isPolished = name.includes('polished');
    const isBronze = name.includes('bronze');
    return new THREE.MeshPhysicalMaterial({
      name: src.name,
      color: isBronze
        ? new THREE.Color('#6f4120')
        : isPolished
        ? new THREE.Color('#e0b369')
        : new THREE.Color('#bd8642'),
      metalness: isPolished ? 0.92 : isBronze ? 0.82 : 0.88,
      roughness: isPolished ? 0.22 : isBronze ? 0.42 : 0.32,
      roughnessMap: textures.goldRough,
      bumpMap: textures.goldBump,
      bumpScale: isPolished ? 0.012 : 0.035,
      clearcoat: isPolished ? 0.35 : 0.12,
      clearcoatRoughness: 0.25,
      envMapIntensity: isPolished ? 1.85 : 1.45,
    });
  }

  // Champagne Silk Canopy & Draped Swags
  if (name.includes('silk')) {
    return new THREE.MeshPhysicalMaterial({
      name: src.name,
      color: name.includes('folds') ? new THREE.Color('#f7e6c9') : new THREE.Color('#e8caa0'),
      normalMap: textures.silkNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.silkRough,
      roughness: 0.48,
      metalness: 0.06,
      sheen: 1.0,
      sheenRoughness: 0.38,
      sheenColor: new THREE.Color('#fff2d6'),
      envMapIntensity: 0.72,
      side: THREE.DoubleSide,
    });
  }

  // Dark Indian Rosewood
  if (name.includes('rosewood')) {
    return new THREE.MeshPhysicalMaterial({
      name: src.name,
      color: new THREE.Color('#ffffff'),
      map: textures.woodColor,
      bumpMap: textures.woodBump,
      bumpScale: 0.025,
      roughness: 0.44,
      metalness: 0.04,
      clearcoat: 0.28,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.85,
    });
  }

  // Blush Upholstered Velvet (Bride & Groom Chairs)
  if (name.includes('blush upholstered')) {
    return new THREE.MeshPhysicalMaterial({
      name: src.name,
      color: new THREE.Color('#863a35'),
      bumpMap: textures.velvetBump,
      bumpScale: 0.045,
      roughness: 0.88,
      metalness: 0.02,
      sheen: 0.9,
      sheenRoughness: 0.56,
      sheenColor: new THREE.Color('#cf887d'),
      envMapIntensity: 0.42,
    });
  }

  // Roses & Marigolds (Soft Botanical Velvet)
  if (name.includes('petal') || name.includes('marigold')) {
    return new THREE.MeshPhysicalMaterial({
      name: src.name,
      color: name.includes('ivory')
        ? new THREE.Color('#f4e6d2')
        : name.includes('dusty')
        ? new THREE.Color('#d2756b')
        : name.includes('blush')
        ? new THREE.Color('#e48b80')
        : name.includes('amber')
        ? new THREE.Color('#d15e12')
        : new THREE.Color('#f48b1b'),
      bumpMap: textures.petalBump,
      bumpScale: 0.02,
      roughness: 0.68,
      metalness: 0.0,
      sheen: 0.65,
      sheenRoughness: 0.65,
      sheenColor: color.clone().lerp(new THREE.Color('#fff5e8'), 0.45),
      envMapIntensity: 0.55,
    });
  }

  // Eucalyptus & Olive Foliage
  if (name.includes('foliage')) {
    return new THREE.MeshStandardMaterial({
      name: src.name,
      color: name.includes('olive') ? new THREE.Color('#425923') : new THREE.Color('#1f3b24'),
      bumpMap: textures.leafBump,
      bumpScale: 0.025,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.65,
    });
  }

  // Warm Crystal Lamps & Hanging Drops (Bloom-triggering HDR emissive, balanced to avoid hotspots)
  if (name.includes('crystal lamps')) {
    return new THREE.MeshPhysicalMaterial({
      name: src.name,
      color: new THREE.Color('#ffe7b5'),
      emissive: new THREE.Color('#ffad42'),
      emissiveIntensity: 1.72,
      roughness: 0.14,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      toneMapped: false,
    });
  }

  // Candle Wax
  if (name.includes('candle wax')) {
    return new THREE.MeshStandardMaterial({
      name: src.name,
      color: new THREE.Color('#f7e4be'),
      emissive: new THREE.Color('#ff9d3b'),
      emissiveIntensity: 0.22,
      roughness: 0.34,
    });
  }

  // Charred Sacred Wood
  if (name.includes('charred wood')) {
    return new THREE.MeshStandardMaterial({
      name: src.name,
      color: new THREE.Color('#24120a'),
      emissive: new THREE.Color('#ff4e08'),
      emissiveIntensity: 0.55,
      bumpMap: textures.woodBump,
      bumpScale: 0.05,
      roughness: 0.94,
    });
  }

  // Embedded procedural flame meshes (softened so custom GLSL volumetric fire leads)
  if (name.includes('flame')) {
    const isHeart = name.includes('ivory');
    const isGold = name.includes('golden');
    return new THREE.MeshBasicMaterial({
      name: src.name,
      color: isHeart ? '#fff2be' : isGold ? '#ffae38' : '#ff5808',
      transparent: true,
      opacity: isHeart ? 0.58 : isGold ? 0.44 : 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
  }

  return rawMat;
}

// Luxury dark Rajasthani courtyard floor & subtle atmospheric twilight dome (zero stark box silhouettes)
function PalaceCourtyard({ textures }: { textures: MandapTextureSet }) {
  const lanterns = useMemo(() => {
    const count = 12;
    const radius = 11.5;
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2;
      return {
        key: i,
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
      };
    });
  }, []);

  return (
    <group>
      {/* Sandstone courtyard floor with realistic subtle firelight reflections */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, 0]} receiveShadow>
        <circleGeometry args={[36, 64]} />
        <meshStandardMaterial
          map={textures.stoneColor}
          bumpMap={textures.stoneBump}
          bumpScale={0.036}
          roughnessMap={textures.stoneRough}
          roughness={0.82}
          metalness={0.06}
          envMapIntensity={0.45}
        />
      </mesh>

      {/* Soft perimeter courtyard diya pools grounding the full 360° horizon */}
      {lanterns.map((l) => (
        <group key={l.key} position={[l.x, 0, l.z]}>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.14, 0.18, 0.16, 12]} />
            <meshStandardMaterial color="#4a2e19" metalness={0.65} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.21, 0]}>
            <sphereGeometry args={[0.055, 8, 8]} />
            <meshBasicMaterial color="#ffb452" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// Deterministic pseudo-random helper (pure for React 19 Compiler)
function seeded(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return x - Math.floor(x);
}

// Custom animated GLSL sacred fire layered directly at the havan kund [0, 0.87, 0.39]
function SacredFireFX({ reduced }: { reduced: boolean }) {
  const m1Ref = useRef<THREE.ShaderMaterial | null>(null);
  const m2Ref = useRef<THREE.ShaderMaterial | null>(null);
  const m3Ref = useRef<THREE.ShaderMaterial | null>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  const materials = useMemo(() => {
    return {
      m1: createSacredFireMaterial(),
      m2: createSacredFireMaterial(),
      m3: createSacredFireMaterial(),
    };
  }, []);

  useEffect(() => {
    m1Ref.current = materials.m1;
    m2Ref.current = materials.m2;
    m3Ref.current = materials.m3;
    return () => {
      materials.m1.dispose();
      materials.m2.dispose();
      materials.m3.dispose();
    };
  }, [materials]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (!reduced) {
      if (m1Ref.current) m1Ref.current.uniforms.uTime.value = t;
      if (m2Ref.current) m2Ref.current.uniforms.uTime.value = t * 1.13 + 2.4;
      if (m3Ref.current) m3Ref.current.uniforms.uTime.value = t * 0.92 + 5.1;
      if (lightRef.current) {
        const flick =
          1 +
          0.16 * Math.sin(t * 9.3) +
          0.11 * Math.sin(t * 16.7 + 1.2) +
          0.07 * Math.cos(t * 25.1);
        lightRef.current.intensity = 14.5 * flick;
      }
    }
  });

  return (
    <group position={[0, 0.86, 0.39]}>
      <mesh position={[0, 0.62, 0]} material={materials.m1}>
        <planeGeometry args={[1.05, 1.32, 8, 16]} />
      </mesh>
      <mesh position={[0, 0.6, 0]} rotation={[0, Math.PI / 3, 0]} material={materials.m2}>
        <planeGeometry args={[0.96, 1.22, 8, 16]} />
      </mesh>
      <mesh position={[0, 0.56, 0]} rotation={[0, (Math.PI * 2) / 3, 0]} material={materials.m3}>
        <planeGeometry args={[0.88, 1.14, 8, 16]} />
      </mesh>
      <pointLight
        ref={lightRef}
        position={[0, 0.52, 0]}
        color="#ff9330"
        intensity={14.5}
        distance={11}
        decay={1.85}
      />
    </group>
  );
}

// GPU-lightweight rising golden embers + ambient 360° golden dust motes
function AtmosphericParticles({ count = 160, reduced }: { count?: number; reduced: boolean }) {
  const pointsRef = useRef<THREE.Points>(null);
  const sprite = useMemo(() => createGlowSpriteTexture(), []);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const kinds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const isEmber = i < Math.floor(count * 0.42);
      kinds[i] = isEmber ? 0 : 1;
      if (isEmber) {
        const ang = seeded(i * 3.1 + 1) * Math.PI * 2;
        const r = seeded(i * 5.7 + 2) * 0.42;
        positions[i * 3] = Math.cos(ang) * r;
        positions[i * 3 + 1] = 0.9 + seeded(i * 7.3 + 3) * 2.8;
        positions[i * 3 + 2] = 0.39 + Math.sin(ang) * r;
        speeds[i] = 0.45 + seeded(i * 11.1 + 4) * 0.85;
      } else {
        const ang = seeded(i * 4.3 + 5) * Math.PI * 2;
        const r = 1.8 + seeded(i * 6.9 + 6) * 9.5;
        positions[i * 3] = Math.cos(ang) * r;
        positions[i * 3 + 1] = 0.6 + seeded(i * 8.7 + 7) * 5.2;
        positions[i * 3 + 2] = Math.sin(ang) * r;
        speeds[i] = 0.08 + seeded(i * 13.3 + 8) * 0.16;
      }
      phases[i] = seeded(i * 17.9 + 9) * Math.PI * 2;
    }
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
    return g;
  }, [count]);

  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({
        map: sprite,
        color: new THREE.Color('#ffcf78'),
        size: 0.12,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    [sprite]
  );

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
      sprite.dispose();
    };
  }, [geo, mat, sprite]);

  useFrame(({ clock }, rawDelta) => {
    if (reduced || !pointsRef.current) return;
    const g = pointsRef.current.geometry;
    const dt = Math.min(0.05, rawDelta);
    const t = clock.getElapsedTime();
    const pos = g.attributes.position as THREE.BufferAttribute;
    const speeds = g.attributes.aSpeed as THREE.BufferAttribute;
    const phases = g.attributes.aPhase as THREE.BufferAttribute;
    const kinds = g.attributes.aKind as THREE.BufferAttribute;

    for (let i = 0; i < count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const sp = speeds.getX(i);
      const ph = phases.getX(i);
      const isEmber = kinds.getX(i) === 0;

      if (isEmber) {
        y += sp * dt;
        x += Math.sin(t * 2.2 + ph) * 0.28 * dt;
        z += Math.cos(t * 1.9 + ph) * 0.24 * dt;
        if (y > 3.95) {
          y = 0.92;
          x = (seeded(t * 13 + i) - 0.5) * 0.45;
          z = 0.39 + (seeded(t * 17 + i * 2) - 0.5) * 0.45;
        }
      } else {
        y += sp * Math.sin(t * 0.6 + ph) * dt;
        x += Math.cos(t * 0.35 + ph) * 0.12 * dt;
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  });

  return <points ref={pointsRef} geometry={geo} material={mat} frustumCulled={false} />;
}

// Instanced slowly falling tumbling rose & marigold petals surrounding the entire 360° mandap
function FallingPetals({ count = 48, reduced }: { count?: number; reduced: boolean }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => createRosePetalGeometry(), []);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.65,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    []
  );

  const itemsRef = useRef<
    Array<{ x: number; y: number; z: number; vy: number; phase: number; rx: number; ry: number; color: string }>
  >([]);
  const dummyRef = useRef(new THREE.Object3D());

  useEffect(() => {
    const items = Array.from({ length: count }, (_, i) => {
      const ang = (i / count) * Math.PI * 2 + seeded(i * 4.1 + 10) * 0.5;
      const r = 1.6 + seeded(i * 6.3 + 20) * 4.4;
      const color = i % 3 === 0 ? '#c93c48' : i % 3 === 1 ? '#e27472' : '#ee8c1e';
      return {
        x: Math.cos(ang) * r,
        y: 0.4 + seeded(i * 8.9 + 30) * 5.0,
        z: Math.sin(ang) * r,
        vy: 0.24 + seeded(i * 11.7 + 40) * 0.24,
        phase: seeded(i * 14.3 + 50) * Math.PI * 2,
        rx: seeded(i * 19.1 + 60) * Math.PI,
        ry: seeded(i * 23.7 + 70) * Math.PI,
        color,
      };
    });
    itemsRef.current = items;

    const inst = meshRef.current;
    if (inst) {
      const c = new THREE.Color();
      items.forEach((it, i) => {
        c.set(it.color);
        inst.setColorAt(i, c);
      });
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [count, geo, mat]);

  useFrame(({ clock }, rawDelta) => {
    const inst = meshRef.current;
    const items = itemsRef.current;
    if (!inst || items.length === 0) return;
    const dt = Math.min(0.05, rawDelta);
    const t = clock.getElapsedTime();
    const dummy = dummyRef.current;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!reduced) {
        it.y -= it.vy * dt;
        if (it.y < 0.08) it.y = 4.9 + seeded(t + i) * 0.6;
        it.rx += 0.9 * dt;
        it.ry += 0.65 * dt;
      }
      dummy.position.set(
        it.x + Math.sin(t * 0.8 + it.phase) * 0.28,
        it.y,
        it.z + Math.cos(t * 0.65 + it.phase) * 0.24
      );
      dummy.rotation.set(it.rx, it.ry, Math.sin(t + it.phase) * 0.4);
      dummy.scale.setScalar(0.9 + (i % 4) * 0.14);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={meshRef} args={[geo, mat, count]} frustumCulled={false} />;
}

interface MandapModelProps {
  url: string;
  reduced: boolean;
  textures: MandapTextureSet;
  onLoaded: () => void;
}

function MandapModel({ url, reduced, textures, onLoaded }: MandapModelProps) {
  const gltf = useGLTF(url, false, false, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder);
  });

  const { sceneRoot, upgradedMaterials } = useMemo(() => {
    const root = clone(gltf.scene) as THREE.Group;
    const cache = new Map<string, THREE.Material>();
    const created: THREE.Material[] = [];

    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;

        if (mesh.geometry) {
          const matName = Array.isArray(mesh.material)
            ? mesh.material[0]?.name || ''
            : mesh.material?.name || '';
          const scale = matName.toLowerCase().includes('carpet') ? 0.28 : 0.75;
          ensureBoxUVs(mesh.geometry, scale);
        }

        const swap = (m: THREE.Material) => {
          const key = m.name || m.uuid;
          const existing = cache.get(key);
          if (existing) return existing;
          const next = upgradeMaterial(m, textures);
          cache.set(key, next);
          if (next !== m) created.push(next);
          return next;
        };

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(swap);
        } else if (mesh.material) {
          mesh.material = swap(mesh.material);
        }
      }
    });

    return { sceneRoot: root, upgradedMaterials: created };
  }, [gltf.scene, textures]);

  const { actions } = useAnimations(gltf.animations, sceneRoot);

  useEffect(() => {
    onLoaded();
  }, [onLoaded]);

  useEffect(() => {
    const clips = Object.values(actions).filter(Boolean);
    if (!reduced) {
      clips.forEach((a) => {
        a?.reset().play();
      });
    }
    return () => {
      clips.forEach((a) => a?.stop());
    };
  }, [actions, reduced]);

  useEffect(() => {
    return () => {
      upgradedMaterials.forEach((m) => m.dispose());
    };
  }, [upgradedMaterials]);

  return <primitive object={sceneRoot} dispose={null} />;
}

type OrbitControlsRef = ComponentRef<typeof OrbitControls>;

interface OrbitRigProps {
  resetSignal: number;
  autoRotate: boolean;
  isUserInteractingRef: React.MutableRefObject<boolean>;
  hasInteractedRef: React.MutableRefObject<boolean>;
  controlsRef: React.RefObject<OrbitControlsRef | null>;
}

const INTRO_CAM_POS = new THREE.Vector3(8.8, 5.1, 16.5);
const DEFAULT_CAM_POS = new THREE.Vector3(6.6, 4.15, 13.4);
const DEFAULT_TARGET = new THREE.Vector3(0, 2.05, 0);

function CameraRig({
  resetSignal,
  autoRotate,
  isUserInteractingRef,
  hasInteractedRef,
  controlsRef,
}: OrbitRigProps) {
  const { camera, size } = useThree();
  const [dragging, setDragging] = useState(false);
  const resettingRef = useRef(false);
  const introDoneRef = useRef(false);
  const prevResetRef = useRef(resetSignal);
  const dollyProgressRef = useRef(0);

  // Offset desktop projection cleanly so the mandap orbits in place right of the headline copy
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    if (!('setViewOffset' in cam)) return;
    if (size.width > 960) {
      cam.setViewOffset(size.width, size.height, -size.width * 0.145, 0, size.width, size.height);
    } else {
      cam.clearViewOffset();
    }
    cam.updateProjectionMatrix();
    return () => {
      if ('clearViewOffset' in cam) {
        cam.clearViewOffset();
        cam.updateProjectionMatrix();
      }
    };
  }, [camera, size.width, size.height]);

  useEffect(() => {
    if (resetSignal !== prevResetRef.current) {
      prevResetRef.current = resetSignal;
      resettingRef.current = true;
      hasInteractedRef.current = true;
    }
  }, [resetSignal, hasInteractedRef]);

  useFrame((_, rawDelta) => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const dt = Math.min(0.05, rawDelta);

    // Smooth one-shot establishing dolly-in on first arrival (immediately yields to manual drag!)
    if (!introDoneRef.current && !hasInteractedRef.current) {
      dollyProgressRef.current = Math.min(1, dollyProgressRef.current + dt * 0.45);
      const ease = 1 - Math.pow(1 - dollyProgressRef.current, 3);
      camera.position.lerpVectors(INTRO_CAM_POS, DEFAULT_CAM_POS, ease);
      ctrl.target.copy(DEFAULT_TARGET);
      ctrl.update();
      if (dollyProgressRef.current >= 1) introDoneRef.current = true;
      return;
    }

    if (resettingRef.current && !isUserInteractingRef.current) {
      camera.position.lerp(DEFAULT_CAM_POS, 0.08);
      ctrl.target.lerp(DEFAULT_TARGET, 0.08);
      ctrl.update();
      if (camera.position.distanceTo(DEFAULT_CAM_POS) < 0.06) {
        camera.position.copy(DEFAULT_CAM_POS);
        ctrl.target.copy(DEFAULT_TARGET);
        resettingRef.current = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      target={[DEFAULT_TARGET.x, DEFAULT_TARGET.y, DEFAULT_TARGET.z]}
      enablePan={false}
      enableZoom={false}
      enableRotate
      enableDamping
      dampingFactor={0.065}
      rotateSpeed={0.62}
      // Unlimited 360° horizontal orbit — NO minAzimuthAngle / maxAzimuthAngle!
      minPolarAngle={Math.PI * 0.22}
      maxPolarAngle={Math.PI * 0.485}
      autoRotate={autoRotate && !dragging}
      autoRotateSpeed={0.48}
      onStart={() => {
        setDragging(true);
        isUserInteractingRef.current = true;
        hasInteractedRef.current = true;
        resettingRef.current = false;
      }}
      onEnd={() => {
        setDragging(false);
        isUserInteractingRef.current = false;
      }}
    />
  );
}

// React Error Boundary ensuring the photorealistic fallback image remains visible on any WebGL error
class MandapErrorBoundary extends Component<
  { children: React.ReactNode; onError: () => void },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; onError: () => void }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function SceneContent({
  modelUrl,
  reduced,
  isMobile,
  resetSignal,
  autoRotate,
  isUserInteractingRef,
  hasInteractedRef,
  onLoaded,
}: {
  modelUrl: string;
  reduced: boolean;
  isMobile: boolean;
  resetSignal: number;
  autoRotate: boolean;
  isUserInteractingRef: React.MutableRefObject<boolean>;
  hasInteractedRef: React.MutableRefObject<boolean>;
  onLoaded: () => void;
}) {
  const { gl } = useThree();
  const controlsRef = useRef<OrbitControlsRef | null>(null);
  const textures = useMemo(() => createMandapTextures(gl.capabilities.getMaxAnisotropy()), [gl]);

  useEffect(() => {
    return () => {
      textures.dispose();
    };
  }, [textures]);

  return (
    <>
      <color attach="background" args={['#100b08']} />
      <fogExp2 attach="fog" args={['#110c09', 0.044]} />

      {/* Procedural Studio HDR Environment — zero external HDRI fetches (100% CSP safe) */}
      <Environment resolution={256} frames={1} environmentIntensity={0.95}>
        <Lightformer
          form="ring"
          intensity={3.0}
          color="#ffdca4"
          position={[0, 9, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={12}
        />
        <Lightformer
          form="rect"
          intensity={2.6}
          color="#ffcf92"
          position={[-8, 5, 7]}
          rotation={[0, Math.PI / 4, 0]}
          scale={[10, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#ffa955"
          position={[9, 4, -6]}
          rotation={[0, (-Math.PI * 3) / 4, 0]}
          scale={[10, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#8faad4"
          position={[0, 6, -12]}
          scale={[18, 6, 1]}
        />
        <Lightformer
          form="circle"
          intensity={1.5}
          color="#6c231c"
          position={[0, -3, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={16}
        />
      </Environment>

      {/* Balanced 360° Luxury Venue Lighting Rig (front, sides, AND back equally sculpted) */}
      <hemisphereLight args={['#ffdcb2', '#26140c', 0.58]} />
      <directionalLight
        position={[-6, 10, 8]}
        intensity={2.25}
        color="#ffd4a0"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-6}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
      />
      <directionalLight position={[7, 7, -8]} intensity={1.85} color="#ffb163" />
      <directionalLight position={[-8, 5, -7]} intensity={1.1} color="#b5c9e8" />
      <pointLight position={[0, 3.65, 0]} color="#ffd58f" intensity={11.5} distance={10} decay={1.7} />

      {/* Subtle warm corner architectural uplights (avoiding petal hotspot blowout) */}
      <pointLight position={[-3.3, 1.35, 2.3]} color="#ff9d42" intensity={2.2} distance={6.5} decay={2} />
      <pointLight position={[3.3, 1.35, 2.3]} color="#ff9d42" intensity={2.2} distance={6.5} decay={2} />
      <pointLight position={[-3.3, 1.35, -2.3]} color="#ff9d42" intensity={2.2} distance={6.5} decay={2} />
      <pointLight position={[3.3, 1.35, -2.3]} color="#ff9d42" intensity={2.2} distance={6.5} decay={2} />

      <Suspense fallback={null}>
        <MandapModel url={modelUrl} reduced={reduced} textures={textures} onLoaded={onLoaded} />
      </Suspense>

      <SacredFireFX reduced={reduced} />
      <AtmosphericParticles count={isMobile ? 76 : 160} reduced={reduced} />
      <FallingPetals count={isMobile ? 24 : 48} reduced={reduced} />
      <PalaceCourtyard textures={textures} />

      <ContactShadows
        position={[0, 0.005, 0]}
        opacity={0.62}
        scale={16}
        blur={2.1}
        far={6}
        resolution={isMobile ? 256 : 512}
        frames={1}
        color="#090503"
      />

      <CameraRig
        resetSignal={resetSignal}
        autoRotate={autoRotate}
        isUserInteractingRef={isUserInteractingRef}
        hasInteractedRef={hasInteractedRef}
        controlsRef={controlsRef}
      />

      {!isMobile && (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur luminanceThreshold={1.32} intensity={0.30} radius={0.62} />
          <Vignette eskil={false} offset={0.3} darkness={0.44} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      )}
    </>
  );
}

export interface Mandap3DCanvasProps {
  modelUrl?: string;
  active: boolean;
  reduced: boolean;
  resetSignal: number;
  autoRotate: boolean;
  onLoaded: () => void;
  onError: () => void;
}

function useIsMobileViewport(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('resize', cb, { passive: true });
      return () => window.removeEventListener('resize', cb);
    },
    () => window.innerWidth <= 768,
    () => false
  );
}

export default function Mandap3DCanvas({
  modelUrl = '/models/cinematic/Sidana-Mandap.opt.glb',
  active,
  reduced,
  resetSignal,
  autoRotate,
  onLoaded,
  onError,
}: Mandap3DCanvasProps) {
  const isMobile = useIsMobileViewport();
  const isUserInteractingRef = useRef(false);
  const hasInteractedRef = useRef(false);

  return (
    <MandapErrorBoundary onError={onError}>
      <Canvas
        shadows="percentage"
        dpr={[1, isMobile ? 1.5 : 2]}
        camera={{ position: [8.8, 5.1, 16.5], fov: 36, near: 0.15, far: 90 }}
        frameloop={active ? 'always' : 'never'}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          touchAction: 'pan-y',
          cursor: 'grab',
        }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          const handleLost = (e: Event) => {
            e.preventDefault();
            onError();
          };
          canvas.addEventListener('webglcontextlost', handleLost, { once: true });
        }}
      >
        <SceneContent
          modelUrl={modelUrl}
          reduced={reduced}
          isMobile={isMobile}
          resetSignal={resetSignal}
          autoRotate={autoRotate && !reduced}
          isUserInteractingRef={isUserInteractingRef}
          hasInteractedRef={hasInteractedRef}
          onLoaded={onLoaded}
        />
      </Canvas>
    </MandapErrorBoundary>
  );
}
