import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createLilyGenome, type LilyGenome } from './genome';
import { generateLilyParticles } from './geometry';
import {
  BACKDROP_FRAGMENT_SHADER,
  BACKDROP_VERTEX_SHADER,
  LILY_FRAGMENT_SHADER,
  LILY_VERTEX_SHADER,
} from './shaders';

const FORMATION_DURATION_SEC = 5.1;
const DISSOLVE_DURATION_SEC = 0.45;

export interface LilyStageCallbacks {
  onDragStateChange?: (dragging: boolean) => void;
}

/**
 * Self-contained Three.js generative particle stage with selective UnrealBloom,
 * smooth drag-to-rotate OrbitControls, gentle continuous orbit, and animated
 * seed-to-seed metamorphosis.
 */
export class LilyStage {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;

  private readonly backdropMaterial: THREE.ShaderMaterial;
  private readonly backdropMesh: THREE.Mesh;

  private currentPoints: THREE.Points | null = null;
  private currentMaterial: THREE.ShaderMaterial | null = null;
  private currentGeometry: THREE.BufferGeometry | null = null;

  private dissolvingPoints: THREE.Points | null = null;
  private dissolvingMaterial: THREE.ShaderMaterial | null = null;
  private dissolvingGeometry: THREE.BufferGeometry | null = null;
  private dissolveElapsed = 0;

  private targetBgCenter = new THREE.Color('#0b151a');
  private targetBgEdge = new THREE.Color('#04080a');
  private targetAura = new THREE.Color('#8ec5b5');

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private formationElapsed = 0;
  private currentBoundingRadius = 3.2;
  private reducedMotion = false;
  private disposed = false;

  private readonly handleResizeBound: () => void;
  private readonly handleControlsStartBound: () => void;
  private readonly handleControlsEndBound: () => void;
  private readonly mediaQuery: MediaQueryList | null;
  private readonly handleMotionChangeBound: (event: MediaQueryListEvent) => void;
  private readonly callbacks: LilyStageCallbacks;

  constructor(container: HTMLElement, initialSeed: number, callbacks: LilyStageCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    this.reducedMotion = this.mediaQuery?.matches ?? false;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(37, width / height, 0.1, 100);
    this.camera.position.set(0.3, 1.35, 8.8);

    // Atmospheric radial backdrop quad rendered behind all 3D particles
    this.backdropMaterial = new THREE.ShaderMaterial({
      vertexShader: BACKDROP_VERTEX_SHADER,
      fragmentShader: BACKDROP_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uColorCenter: { value: this.targetBgCenter.clone() },
        uColorEdge: { value: this.targetBgEdge.clone() },
        uAuraColor: { value: this.targetAura.clone() },
        uBloomProgress: { value: 0 },
        uAspect: { value: width / height },
      },
    });
    const backdropGeo = new THREE.PlaneGeometry(2, 2);
    this.backdropMesh = new THREE.Mesh(backdropGeo, this.backdropMaterial);
    this.backdropMesh.frustumCulled = false;
    this.backdropMesh.renderOrder = -1000;
    this.scene.add(this.backdropMesh);

    // Smooth interactive drag-to-rotate + continuous slow orbital camera
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.enableZoom = true;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.65;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 14.5;
    this.controls.minPolarAngle = 0.18;
    this.controls.maxPolarAngle = Math.PI - 0.25;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.45;
    this.controls.target.set(0, 0.12, 0);

    // HDR HalfFloat post-processing pipeline with selective UnrealBloom
    const renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * dpr)),
      Math.max(1, Math.floor(height * dpr)),
      {
        type: THREE.HalfFloatType,
      },
    );
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.85, 0.65, 0.22);
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    // Event bindings
    this.handleResizeBound = this.handleResize.bind(this);
    this.handleControlsStartBound = () => this.callbacks.onDragStateChange?.(true);
    this.handleControlsEndBound = () => this.callbacks.onDragStateChange?.(false);
    this.handleMotionChangeBound = (event: MediaQueryListEvent) => {
      this.reducedMotion = event.matches;
      this.controls.autoRotate = !this.reducedMotion;
      if (this.currentMaterial) {
        this.currentMaterial.uniforms.uReducedMotion.value = this.reducedMotion ? 1 : 0;
        if (this.reducedMotion) {
          this.formationElapsed = FORMATION_DURATION_SEC;
          this.currentMaterial.uniforms.uProgress.value = 1;
        }
      }
    };

    window.addEventListener('resize', this.handleResizeBound);
    this.controls.addEventListener('start', this.handleControlsStartBound);
    this.controls.addEventListener('end', this.handleControlsEndBound);
    this.mediaQuery?.addEventListener('change', this.handleMotionChangeBound);

    // Generate the initial seeded lily
    this.loadSeed(initialSeed, true);
    this.animate(performance.now());
  }

  public loadSeed(seed: number, isInitial = false): LilyGenome {
    const genome = createLilyGenome(seed);
    const cloud = generateLilyParticles(genome);

    // Move existing lily into dissolving layer for graceful particle transition
    if (this.currentPoints && this.currentMaterial && this.currentGeometry) {
      this.disposeDissolving();
      this.dissolvingPoints = this.currentPoints;
      this.dissolvingMaterial = this.currentMaterial;
      this.dissolvingGeometry = this.currentGeometry;
      this.dissolveElapsed = 0;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const initialProgress = this.reducedMotion ? 1.0 : 0.0;

    const material = new THREE.ShaderMaterial({
      vertexShader: LILY_VERTEX_SHADER,
      fragmentShader: LILY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: this.elapsedTime },
        uProgress: { value: initialProgress },
        uDissolve: { value: 0.0 },
        uPixelRatio: { value: dpr },
        uDrift: { value: genome.driftIntensity },
        uReducedMotion: { value: this.reducedMotion ? 1.0 : 0.0 },
      },
    });

    const points = new THREE.Points(cloud.geometry, material);
    points.frustumCulled = false;
    this.scene.add(points);

    this.currentPoints = points;
    this.currentMaterial = material;
    this.currentGeometry = cloud.geometry;
    this.formationElapsed = this.reducedMotion ? FORMATION_DURATION_SEC : 0;
    this.currentBoundingRadius = cloud.boundingRadius;

    // Apply seed-randomized selective bloom & gentle orbit dynamics
    this.bloomPass.strength = genome.bloomStrength;
    this.bloomPass.radius = genome.bloomRadius;
    this.bloomPass.threshold = genome.bloomThreshold;
    this.controls.autoRotateSpeed = genome.orbitSpeed;
    this.controls.target.set(0, cloud.visualCenterY, 0);

    // Update backdrop target atmosphere
    this.targetBgCenter.set(genome.palette.backdropCenter);
    this.targetBgEdge.set(genome.palette.backdropEdge);
    this.targetAura.copy(genome.palette.aura);

    if (isInitial) {
      this.backdropMaterial.uniforms.uColorCenter.value.copy(this.targetBgCenter);
      this.backdropMaterial.uniforms.uColorEdge.value.copy(this.targetBgEdge);
      this.backdropMaterial.uniforms.uAuraColor.value.copy(this.targetAura);
      this.frameCameraForSpecimen(genome);
    } else {
      // Gently adjust distance for new specimen size while preserving user's current viewing angle
      this.adjustCameraDistance();
    }

    return genome;
  }

  private computeIdealDistance(): number {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);
    const limitingFov = Math.min(vFov, hFov);
    const dist = (this.currentBoundingRadius * 1.18) / Math.sin(limitingFov * 0.5);
    return THREE.MathUtils.clamp(dist, 6.2, 12.2);
  }

  private frameCameraForSpecimen(genome: LilyGenome): void {
    const idealDist = this.computeIdealDistance();
    // Start at a flattering three-quarter botanical angle looking slightly into the blossom face
    const viewAzimuth = genome.headAzimuth + 0.55;
    const elevation = genome.headTilt < 0.55 ? 0.34 : 0.16;
    const horiz = Math.cos(elevation) * idealDist;

    this.camera.position.set(
      Math.cos(viewAzimuth) * horiz,
      this.controls.target.y + Math.sin(elevation) * idealDist,
      Math.sin(viewAzimuth) * horiz,
    );
    this.controls.update();
  }

  private adjustCameraDistance(): void {
    const idealDist = this.computeIdealDistance();
    const offset = this.camera.position.clone().sub(this.controls.target);
    const currentDist = offset.length();
    if (currentDist > 0.01) {
      const nextDist = THREE.MathUtils.lerp(currentDist, idealDist, 0.55);
      offset.setLength(nextDist);
      this.camera.position.copy(this.controls.target).add(offset);
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);

    this.backdropMaterial.uniforms.uAspect.value = width / height;
    if (this.currentMaterial) {
      this.currentMaterial.uniforms.uPixelRatio.value = dpr;
    }
    if (this.dissolvingMaterial) {
      this.dissolvingMaterial.uniforms.uPixelRatio.value = dpr;
    }
  }

  private disposeDissolving(): void {
    if (this.dissolvingPoints) {
      this.scene.remove(this.dissolvingPoints);
      this.dissolvingPoints = null;
    }
    if (this.dissolvingGeometry) {
      this.dissolvingGeometry.dispose();
      this.dissolvingGeometry = null;
    }
    if (this.dissolvingMaterial) {
      this.dissolvingMaterial.dispose();
      this.dissolvingMaterial = null;
    }
  }

  private animate(now: number): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((ts) => this.animate(ts));

    const dt = this.lastTimestamp === 0 ? 0.016 : Math.min(0.05, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    this.elapsedTime += dt;

    // Advance current lily formation progress
    if (!this.reducedMotion && this.formationElapsed < FORMATION_DURATION_SEC) {
      this.formationElapsed = Math.min(FORMATION_DURATION_SEC, this.formationElapsed + dt);
    }
    const progress = this.reducedMotion ? 1.0 : this.formationElapsed / FORMATION_DURATION_SEC;

    if (this.currentMaterial) {
      this.currentMaterial.uniforms.uTime.value = this.elapsedTime;
      this.currentMaterial.uniforms.uProgress.value = progress;
    }

    // Advance dissolving previous lily if active
    if (this.dissolvingMaterial) {
      this.dissolveElapsed += dt;
      const dissolveT = Math.min(1, this.dissolveElapsed / DISSOLVE_DURATION_SEC);
      this.dissolvingMaterial.uniforms.uTime.value = this.elapsedTime;
      this.dissolvingMaterial.uniforms.uDissolve.value = dissolveT;
      if (dissolveT >= 1) {
        this.disposeDissolving();
      }
    }

    // Smoothly transition twilight backdrop atmosphere to match current seed
    const bgLerp = 1 - Math.exp(-dt * 2.6);
    (this.backdropMaterial.uniforms.uColorCenter.value as THREE.Color).lerp(
      this.targetBgCenter,
      bgLerp,
    );
    (this.backdropMaterial.uniforms.uColorEdge.value as THREE.Color).lerp(
      this.targetBgEdge,
      bgLerp,
    );
    (this.backdropMaterial.uniforms.uAuraColor.value as THREE.Color).lerp(this.targetAura, bgLerp);
    this.backdropMaterial.uniforms.uBloomProgress.value = THREE.MathUtils.smoothstep(
      progress,
      0.18,
      0.92,
    );

    this.controls.update();
    this.composer.render();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener('resize', this.handleResizeBound);
    this.controls.removeEventListener('start', this.handleControlsStartBound);
    this.controls.removeEventListener('end', this.handleControlsEndBound);
    this.mediaQuery?.removeEventListener('change', this.handleMotionChangeBound);

    this.disposeDissolving();

    if (this.currentPoints) {
      this.scene.remove(this.currentPoints);
      this.currentPoints = null;
    }
    if (this.currentGeometry) {
      this.currentGeometry.dispose();
      this.currentGeometry = null;
    }
    if (this.currentMaterial) {
      this.currentMaterial.dispose();
      this.currentMaterial = null;
    }

    this.scene.remove(this.backdropMesh);
    this.backdropMesh.geometry.dispose();
    this.backdropMaterial.dispose();

    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
