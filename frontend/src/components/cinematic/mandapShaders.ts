import * as THREE from 'three';

/**
 * Custom GLSL volumetric-look sacred havan fire shader material.
 * Renders soft, layered, flickering amber -> gold -> ivory flames with zero boxy edges.
 */
export function createSacredFireMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vHeight;
      void main() {
        vUv = uv;
        vHeight = uv.y;
        vec3 p = position;
        float sway = sin(uTime * 5.2 + uv.y * 4.5 + p.x * 3.0) * 0.08 * uv.y * uv.y;
        float swayZ = cos(uTime * 4.1 + uv.y * 3.8 + p.z * 2.5) * 0.06 * uv.y * uv.y;
        p.x += sway;
        p.z += swayZ;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying float vHeight;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.08;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = vUv;
        float cx = (uv.x - 0.5) * 2.0;
        float cy = uv.y;

        // Upward turbulent displacement
        float n = fbm(vec2(cx * 2.4, cy * 3.2 - uTime * 3.8));
        float n2 = fbm(vec2(cx * 4.5 + 3.1, cy * 5.0 - uTime * 5.6));
        float turb = n * 0.65 + n2 * 0.35;

        // Tapered teardrop flame silhouette
        float width = mix(0.95, 0.08, pow(cy, 0.85));
        float dist = abs(cx + (turb - 0.5) * (0.48 * cy + 0.14));
        float flame = smoothstep(width, width * 0.15, dist);

        // Soft fade at bottom and flickering wispy tips
        float vert = smoothstep(0.0, 0.16, cy) * smoothstep(1.02, 0.25 + turb * 0.55, cy);
        float mask = clamp(flame * vert * (0.72 + turb * 0.58), 0.0, 1.0);

        // Hot blackbody ramp: deep crimson -> amber -> gold -> incandescent ivory
        vec3 crimson = vec3(0.95, 0.16, 0.01);
        vec3 amber = vec3(1.0, 0.48, 0.06);
        vec3 gold = vec3(1.0, 0.82, 0.28);
        vec3 whiteCore = vec3(1.0, 0.96, 0.82);

        float heat = clamp(mask * (1.25 - cy * 0.82), 0.0, 1.0);
        vec3 col = mix(crimson, amber, smoothstep(0.08, 0.38, heat));
        col = mix(col, gold, smoothstep(0.38, 0.70, heat));
        col = mix(col, whiteCore, smoothstep(0.70, 0.95, heat));

        // Subtle HDR push triggers realistic selective bloom around the flame core
        gl_FragColor = vec4(col * (1.85 * uIntensity), mask * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Generates a soft circular radial sprite texture for glowing golden embers & dust motes.
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 250, 224, 1)');
  g.addColorStop(0.25, 'rgba(255, 206, 112, 0.9)');
  g.addColorStop(0.6, 'rgba(240, 134, 42, 0.28)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a gently cupped 3D rose petal geometry for instanced falling petals.
 */
export function createRosePetalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.095, 0.115, 4, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    // Natural cupped rose petal silhouette
    const curve = (x * x) * 5.2 + (y * y) * 2.8;
    const taper = 1 - Math.max(0, -y * 5.2);
    pos.setX(i, x * Math.max(0.32, taper));
    pos.setZ(i, curve);
  }
  geo.computeVertexNormals();
  return geo;
}
