import * as THREE from 'three';

export interface RenderContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Separate scene for the first-person weapon, drawn on top with its own depth. */
  viewScene: THREE.Scene;
  viewCamera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  resize: () => void;
  dispose: () => void;
}

const SKY_TOP = new THREE.Color(0x4d7fb5);
const HORIZON = new THREE.Color(0xbcc8cf);
const SUN_DIRECTION = new THREE.Vector3(-0.45, 0.72, 0.35).normalize();

/** Gradient sky dome, generated at runtime so no image asset or licence is needed. */
function createSkyDome(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: SKY_TOP },
      horizonColor: { value: HORIZON },
      offset: { value: 12 },
      exponent: { value: 0.7 },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPosition = world.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform float offset;
      uniform float exponent;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
        float t = pow(max(h, 0.0), exponent);
        gl_FragColor = vec4(mix(horizonColor, topColor, t), 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), material);
  dome.name = 'sky';
  dome.frustumCulled = false;
  return dome;
}

export function createRenderer(canvas: HTMLCanvasElement): RenderContext {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.autoClear = true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HORIZON.getHex(), 90, 320);
  scene.add(createSkyDome());

  const hemi = new THREE.HemisphereLight(SKY_TOP.getHex(), 0x53504a, 0.85);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2dc, 2.1);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(80);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.camera.left = -55;
  sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 55;
  sun.shadow.camera.bottom = -55;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.05, 900);
  camera.rotation.order = 'YXZ';

  // The viewmodel needs a short near plane and a narrower fov so the gun is not stretched.
  const viewScene = new THREE.Scene();
  const viewCamera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.01, 12);
  viewScene.add(new THREE.HemisphereLight(0xffffff, 0x4a4a4a, 1.5));
  const viewLight = new THREE.DirectionalLight(0xffffff, 1.6);
  viewLight.position.set(-0.6, 1.2, 0.8);
  viewScene.add(viewLight);

  const resize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    viewCamera.aspect = width / height;
    viewCamera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);

  return {
    renderer,
    scene,
    camera,
    viewScene,
    viewCamera,
    sun,
    resize,
    dispose: () => {
      window.removeEventListener('resize', resize);
      renderer.dispose();
    },
  };
}

/** Keeps the shadow frustum centred on a moving character. */
export function followWithSun(sun: THREE.DirectionalLight, target: THREE.Vector3): void {
  sun.position.copy(SUN_DIRECTION).multiplyScalar(80).add(target);
  sun.target.position.copy(target);
  sun.target.updateMatrixWorld();
}
