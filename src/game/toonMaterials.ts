import * as THREE from 'three';

let cachedToonGradient: THREE.DataTexture | null = null;
let cachedOutlineMat: THREE.MeshBasicMaterial | null = null;

/**
 * Shared global uniforms driving Time-of-Day dynamic anime rim lighting across
 * characters, cargo, platforms, NPCs, and stepped-wind foliage.
 */
export const globalAnimeShaderUniforms = {
  uRimColor: { value: new THREE.Color('#fffbeb') },
  uRimIntensity: { value: 0.74 },
  uSunDir: { value: new THREE.Vector3(0.42, 0.56, -0.71).normalize() },
  uSunDirView: { value: new THREE.Vector3(0.35, 0.65, 0.45).normalize() },
};

/**
 * Shared bright 4-band anime cel-shading gradient ramp texture (NearestFilter, zero smoothing).
 */
export function getToonGradientTexture(): THREE.DataTexture {
  if (cachedToonGradient) return cachedToonGradient;
  const tones = new Uint8Array([120, 182, 234, 255]);
  const tex = new THREE.DataTexture(tones, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonGradient = tex;
  return tex;
}

/**
 * Shared dark anime ink outline BackSide material.
 * Note: Dispose-safe—callers should skip disposing this shared instance or check against getAnimeOutlineMaterial().
 */
export function getAnimeOutlineMaterial(): THREE.MeshBasicMaterial {
  if (cachedOutlineMat) return cachedOutlineMat;
  cachedOutlineMat = new THREE.MeshBasicMaterial({
    color: '#18152c',
    side: THREE.BackSide,
  });
  return cachedOutlineMat;
}

/**
 * Attaches an inverted-hull anime ink outline shell to a mesh.
 */
export function addAnimeOutline(
  mesh: THREE.Mesh,
  scale = 1.045,
  outlineMat: THREE.Material = getAnimeOutlineMaterial(),
): THREE.Mesh {
  const shell = new THREE.Mesh(mesh.geometry, outlineMat);
  shell.scale.setScalar(scale);
  shell.userData.isAnimeOutline = true;
  mesh.add(shell);
  return shell;
}

export interface AnimeCelShaderOptions {
  windTimeUniform?: { value: number };
  windAmp?: number;
  stepFps?: number;
  rimWeight?: number;
}

/**
 * Composable anime cel-shader injector for MeshToonMaterial:
 * 1) Optional step-based anime wind vertex animation (~7 fps ticking)
 * 2) Sun-aligned Fresnel rim lighting driven by global Time-of-Day uniforms
 */
export function applyAnimeCelShader<T extends THREE.Material>(
  material: T,
  opts: AnimeCelShaderOptions = {},
): T {
  const hasWind = Boolean(opts.windTimeUniform);
  const amp = opts.windAmp ?? 0.085;
  const stepFps = opts.stepFps ?? 7.0;
  const rimWeight = opts.rimWeight ?? 0.85;

  material.customProgramCacheKey = () =>
    hasWind
      ? `anime-cel-wind-${amp.toFixed(3)}-${stepFps.toFixed(1)}-rim-${rimWeight.toFixed(2)}`
      : `anime-cel-rim-${rimWeight.toFixed(2)}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = globalAnimeShaderUniforms.uRimColor;
    shader.uniforms.uRimIntensity = globalAnimeShaderUniforms.uRimIntensity;
    shader.uniforms.uSunDirView = globalAnimeShaderUniforms.uSunDirView;
    shader.uniforms.uRimWeight = { value: rimWeight };

    if (hasWind && opts.windTimeUniform) {
      shader.uniforms.uWindTime = opts.windTimeUniform;
      shader.uniforms.uWindAmp = { value: amp };
      shader.uniforms.uStepFps = { value: stepFps };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uWindTime;
uniform float uWindAmp;
uniform float uStepFps;
`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float windSeed = 0.0;
#ifdef USE_INSTANCING
  windSeed = instanceMatrix[3][0] * 0.43 + instanceMatrix[3][2] * 0.67;
#endif
float steppedTime = floor(uWindTime * uStepFps + 0.5) / uStepFps;
float liftFactor = clamp(position.y + 0.35, 0.0, 1.35);
float waveA = sin(steppedTime * 3.4 + windSeed + position.y * 1.6);
float waveB = cos(steppedTime * 2.3 + windSeed * 1.3);
transformed.x += waveA * uWindAmp * liftFactor;
transformed.z += waveB * uWindAmp * 0.55 * liftFactor;
`,
        );
    }

    if (rimWeight > 0.001) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uRimColor;
uniform float uRimIntensity;
uniform float uRimWeight;
uniform vec3 uSunDirView;
`,
        )
        .replace(
          '#include <opaque_fragment>',
          `vec3 rimViewDir = normalize( vViewPosition );
float rimFresnel = 1.0 - max( dot( normalize( normal ), rimViewDir ), 0.0 );
float rimSunBias = clamp( dot( normalize( normal ), normalize( uSunDirView ) ) * 0.45 + 0.65, 0.25, 1.0 );
float rimBand = smoothstep( 0.50, 0.66, rimFresnel ) * rimSunBias;
outgoingLight += uRimColor * ( rimBand * uRimIntensity * uRimWeight );
#include <opaque_fragment>`,
        );
    }
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Applies Time-of-Day dynamic anime rim lighting to a MeshToonMaterial.
 */
export function applyAnimeRimShader<T extends THREE.Material>(
  material: T,
  rimWeight = 0.9,
): T {
  return applyAnimeCelShader(material, { rimWeight });
}

/**
 * Procedural step-based anime wind vertex shader + Time-of-Day rim lighting via onBeforeCompile.
 * Quantizes time to discrete animation steps (~7 fps) for classic hand-drawn cel ticking.
 */
export function applyStepWindShader<T extends THREE.Material>(
  material: T,
  windTimeUniform: { value: number },
  amplitude = 0.085,
  stepFps = 7.0,
  rimWeight = 0.68,
): T {
  return applyAnimeCelShader(material, {
    windTimeUniform,
    windAmp: amplitude,
    stepFps,
    rimWeight,
  });
}

