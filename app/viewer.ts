/* eslint-disable */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

// --- Configuration ---
const CONFIG = {
  tileSize: 4,
  bgColor: 0x87ceeb,
};

// --- State ---
let scene: THREE.Scene;
let camera: THREE.OrthographicCamera;
let renderer: THREE.WebGLRenderer;
let controls: OrbitControls;
let currentModel: THREE.Group | null = null;
let floorGroup: THREE.Group | null = null;
let shadowPlane: THREE.Mesh | null = null;
let floorMatTop: THREE.Material | null = null;
let floorMatSide: THREE.Material | null = null;
let gradientMap: THREE.DataTexture | null = null;
let isSpinning = false;

let gridWidth = 3;
let gridDepth = 3;
let cellSteps = 12;
let currentShaderMode = "plastic";

const orientations = ["south", "west", "north", "east"];
let currentOrientationIndex = 0;

let targetTilePixelWidth = 32;

let ambientLight: THREE.AmbientLight;
let hemiLight: THREE.HemisphereLight;
let dirLight: THREE.DirectionalLight;
let rimLight: THREE.DirectionalLight;
let fillLight: THREE.DirectionalLight;

let container: HTMLElement;
let assetMap: Record<string, string> = {};

/** RAF id for animate(); cancelled on dispose (React Strict Mode / navigation). */
let rafId = 0;
/** Removes all UI listeners from the previous init. */
let uiAbort: AbortController | null = null;

const loadingManager = new THREE.LoadingManager();
loadingManager.setURLModifier((url) => {
  const fileName = url.split("/").pop() || "";
  if (assetMap[fileName]) {
    return assetMap[fileName];
  }
  return url;
});

const gltfLoader = new GLTFLoader(loadingManager);
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.6/");
gltfLoader.setDRACOLoader(dracoLoader);

export function disposeViewer() {
  try {
    uiAbort?.abort();
  } catch {
    /* ignore */
  }
  uiAbort = null;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  try {
    window.removeEventListener("resize", onWindowResize);
  } catch {
    /* ignore */
  }
  try {
    controls?.dispose();
  } catch {
    /* ignore */
  }
  try {
    renderer?.dispose();
    renderer?.domElement?.remove();
  } catch {
    /* ignore */
  }
}

// --- Initialization ---
export function initViewer() {
  disposeViewer();

  try {
    container = document.getElementById("canvas-container")!;

    // 1. Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.bgColor);

    // 2. Camera (Orthographic)
    const aspect = container.clientWidth / container.clientHeight;
    const frustumSize = 10;
    camera = new THREE.OrthographicCamera(
      (frustumSize * aspect) / -2,
      (frustumSize * aspect) / 2,
      frustumSize / 2,
      frustumSize / -2,
      1,
      1000
    );

    camera.position.set(20, 20, 20);
    camera.lookAt(0, 0, 0);

    // 3. Renderer
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      preserveDrawingBuffer: true,
    });

    renderer.localClippingEnabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;

    container.appendChild(renderer.domElement);

    // 4. Lighting - Default to SC4 setup
    ambientLight = new THREE.AmbientLight(0x9999bc, 0.7);
    scene.add(ambientLight);

    hemiLight = new THREE.HemisphereLight(0xfffee0, 0x202030, 0.5);
    scene.add(hemiLight);

    dirLight = new THREE.DirectionalLight(0xfff8dd, 1.6);
    dirLight.position.set(20, 30, 15);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 4096;
    dirLight.shadow.mapSize.height = 4096;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.camera.left = -60;
    dirLight.shadow.camera.right = 60;
    dirLight.shadow.camera.top = 60;
    dirLight.shadow.camera.bottom = -60;
    dirLight.shadow.camera.updateProjectionMatrix();

    scene.add(dirLight);

    rimLight = new THREE.DirectionalLight(0xadc3d6, 0.4);
    rimLight.position.set(-10, 10, -10);
    rimLight.castShadow = false;
    scene.add(rimLight);

    fillLight = new THREE.DirectionalLight(0xffffff, 0.5);
    fillLight.position.set(-15, 20, 15);
    fillLight.castShadow = false;
    scene.add(fillLight);

    // 5. Shadow Plane
    const shadowGeo = new THREE.PlaneGeometry(2000, 2000);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.4, color: 0x000000 });
    shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0;
    shadowPlane.receiveShadow = true;
    shadowPlane.visible = false;
    scene.add(shadowPlane);

    // 6. Materials & Floor
    gradientMap = createGradientTexture(cellSteps);
    createFloorMaterials();
    createFloor(gridWidth, gridDepth);

    // 7. Controls
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minZoom = 0.1;
    controls.maxZoom = 20;

    // 8. Event Listeners
    window.addEventListener("resize", onWindowResize);
    uiAbort = new AbortController();
    const signal = uiAbort.signal;
    setupUI(signal);
    setupDragDrop(signal);

    // 9. Start Loop
    snapToIso();

    // Initialize with 90s Bright defaults
    const lightAngleSlider = document.getElementById("light-angle-slider") as HTMLInputElement;
    if (lightAngleSlider) lightAngleSlider.value = "0.5";

    const lightIntSlider = document.getElementById("light-int-slider") as HTMLInputElement;
    if (lightIntSlider) lightIntSlider.value = "1.8";

    const shadowSlider = document.getElementById("shadow-int-slider") as HTMLInputElement;
    if (shadowSlider) shadowSlider.value = "0.8";

    const cellSlider = document.getElementById("cell-steps-slider") as HTMLInputElement;
    const cellVal = document.getElementById("cell-steps-val");
    if (cellSlider) cellSlider.value = "3";
    if (cellVal) cellVal.innerText = "3";

    const fillSlider = document.getElementById("fill-int-slider") as HTMLInputElement;
    if (fillSlider) fillSlider.value = "0.3";

    // Apply 90s lighting preset
    updateLighting("90s");

    animate();
  } catch (e) {
    console.error("Initialization Error:", e);
    alert("Error initializing 3D Scene. Check console for details.");
  }
}

// --- Core Functions ---

function createGradientTexture(steps: number): THREE.DataTexture {
  const c1 = { r: 150, g: 150, b: 170 };
  const c2 = { r: 255, g: 255, b: 255 };

  const colors = new Uint8Array(steps * 4);

  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const r = Math.floor(c1.r + (c2.r - c1.r) * t);
    const g = Math.floor(c1.g + (c2.g - c1.g) * t);
    const b = Math.floor(c1.b + (c2.b - c1.b) * t);

    const idx = i * 4;
    colors[idx] = r;
    colors[idx + 1] = g;
    colors[idx + 2] = b;
    colors[idx + 3] = 255;
  }

  const texture = new THREE.DataTexture(colors, steps, 1, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

interface MaterialParams {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  alphaTest?: number;
  emissive?: THREE.Color;
  emissiveMap?: THREE.Texture | null;
  emissiveIntensity?: number;
}

function getMaterialForMode(params: MaterialParams): THREE.Material {
  const baseParams = {
    color: params.color || 0xffffff,
    map: params.map || null,
    side: params.side || THREE.FrontSide,
    transparent: params.transparent || false,
    opacity: params.opacity !== undefined ? params.opacity : 1.0,
    alphaTest: params.alphaTest || 0,
    emissive: params.emissive || new THREE.Color(0x000000),
    emissiveMap: params.emissiveMap || null,
    emissiveIntensity: params.emissiveIntensity || 1.0,
  };

  if (baseParams.map) {
    baseParams.map.minFilter = THREE.NearestFilter;
    baseParams.map.magFilter = THREE.NearestFilter;
    baseParams.map.colorSpace = THREE.SRGBColorSpace;
  }
  if (baseParams.emissiveMap) {
    baseParams.emissiveMap.minFilter = THREE.NearestFilter;
    baseParams.emissiveMap.magFilter = THREE.NearestFilter;
  }

  if (currentShaderMode === "toon") {
    return new THREE.MeshToonMaterial({
      ...baseParams,
      gradientMap: gradientMap!,
    });
  } else if (currentShaderMode === "plastic") {
    return new THREE.MeshPhongMaterial({
      ...baseParams,
      shininess: 40,
      specular: new THREE.Color(0x555555),
      flatShading: false,
    });
  } else if (currentShaderMode === "standard") {
    return new THREE.MeshStandardMaterial({
      ...baseParams,
      roughness: 0.4,
      metalness: 0.1,
    });
  }
  return new THREE.MeshToonMaterial(baseParams);
}

function updateModelMaterials() {
  if (currentModel) {
    currentModel.traverse((c) => {
      if ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).material) {
        const mesh = c as THREE.Mesh;

        const processOne = (oldMat: THREE.Material) => {
          const m = oldMat as THREE.MeshStandardMaterial;
          const newMat = getMaterialForMode({
            color: m.color ?? new THREE.Color(0xffffff),
            map: m.map ?? null,
            side: m.side ?? THREE.FrontSide,
            transparent: m.transparent ?? false,
            opacity: m.opacity ?? 1,
            alphaTest: m.alphaTest ?? 0,
            emissive: m.emissive ?? new THREE.Color(0x000000),
            emissiveMap: m.emissiveMap ?? null,
            emissiveIntensity: m.emissiveIntensity ?? 1,
          });
          if ((oldMat as any).clippingPlanes) {
            (newMat as any).clippingPlanes = (oldMat as any).clippingPlanes;
          }
          return newMat;
        };

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((mat) => processOne(mat));
        } else {
          mesh.material = processOne(mesh.material);
        }
      }
    });
  }

  createFloorMaterials();
  createFloor(gridWidth, gridDepth);
}

function updateCellShading() {
  if (currentShaderMode !== "toon") return;

  const newMap = createGradientTexture(cellSteps);
  if (gradientMap) gradientMap.dispose();
  gradientMap = newMap;

  if (floorMatTop && (floorMatTop as THREE.MeshToonMaterial).type === "MeshToonMaterial") {
    (floorMatTop as THREE.MeshToonMaterial).gradientMap = gradientMap;
    floorMatTop.needsUpdate = true;
  }
  if (floorMatSide && (floorMatSide as THREE.MeshToonMaterial).type === "MeshToonMaterial") {
    (floorMatSide as THREE.MeshToonMaterial).gradientMap = gradientMap;
    floorMatSide.needsUpdate = true;
  }

  if (currentModel) {
    currentModel.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const mat = (c as THREE.Mesh).material as THREE.MeshToonMaterial;
        if (mat.type === "MeshToonMaterial") {
          mat.gradientMap = gradientMap;
          mat.needsUpdate = true;
        }
      }
    });
  }
}

function createFloorMaterials() {
  const colorVal = (document.getElementById("tile-color") as HTMLInputElement)?.value || "#4caf50";
  const topColor = new THREE.Color(colorVal);
  const sideColor = new THREE.Color(colorVal).multiplyScalar(0.7);

  floorMatTop = getMaterialForMode({ color: topColor });
  floorMatSide = getMaterialForMode({ color: sideColor });
}

function createFloor(w: number, d: number) {
  if (floorGroup) scene.remove(floorGroup);
  floorGroup = new THREE.Group();
  scene.add(floorGroup);

  const geometry = new THREE.BoxGeometry(CONFIG.tileSize, 0.5, CONFIG.tileSize);
  const materials = [floorMatSide!, floorMatSide!, floorMatTop!, floorMatSide!, floorMatSide!, floorMatSide!];

  const offsetX = (w - 1) / 2;
  const offsetZ = (d - 1) / 2;

  for (let x = 0; x < w; x++) {
    for (let z = 0; z < d; z++) {
      const mesh = new THREE.Mesh(geometry, materials);
      mesh.position.set((x - offsetX) * CONFIG.tileSize, -0.25, (z - offsetZ) * CONFIG.tileSize);
      mesh.receiveShadow = true;
      floorGroup.add(mesh);
      const edges = new THREE.EdgesGeometry(geometry);
      const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000, opacity: 0.3, transparent: true }));
      mesh.add(line);
    }
  }
}

function updateLighting(preset: string) {
  const angleSlider = document.getElementById("light-angle-slider") as HTMLInputElement;
  const sunIntSlider = document.getElementById("light-int-slider") as HTMLInputElement;
  const shadowIntSlider = document.getElementById("shadow-int-slider") as HTMLInputElement;
  const fillIntSlider = document.getElementById("fill-int-slider") as HTMLInputElement;
  const cellSlider = document.getElementById("cell-steps-slider") as HTMLInputElement;
  const cellVal = document.getElementById("cell-steps-val");

  if (preset === "90s") {
    scene.background = new THREE.Color(0x87ceeb);
    ambientLight.color.setHex(0xffffff);
    hemiLight.color.setHex(0xffeeb1);
    hemiLight.groundColor.setHex(0x080820);
    dirLight.color.setHex(0xffffff);
    rimLight.color.setHex(0xffffff);

    angleSlider.value = "0.5";
    sunIntSlider.value = "1.8";
    shadowIntSlider.value = "0.8";
    fillIntSlider.value = "0.3";
    cellSlider.value = "3";
  } else if (preset === "sc4") {
    scene.background = new THREE.Color(0x738294);
    ambientLight.color.setHex(0x9999bc);
    hemiLight.color.setHex(0xfffee0);
    hemiLight.groundColor.setHex(0x202030);
    dirLight.color.setHex(0xfff8dd);
    rimLight.color.setHex(0xadc3d6);

    angleSlider.value = "0.8";
    sunIntSlider.value = "1.6";
    shadowIntSlider.value = "1.1";
    fillIntSlider.value = "0.5";
    cellSlider.value = "12";
  } else if (preset === "neutral") {
    scene.background = new THREE.Color(0xeeeeee);
    ambientLight.color.setHex(0xffffff);
    hemiLight.color.setHex(0xffffff);
    hemiLight.groundColor.setHex(0xffffff);
    dirLight.color.setHex(0xffffff);

    angleSlider.value = "0.5";
    sunIntSlider.value = "1.2";
    shadowIntSlider.value = "1.0";
    fillIntSlider.value = "0.7";
    cellSlider.value = "16";
  } else if (preset === "sunset") {
    scene.background = new THREE.Color(0xffaa55);
    ambientLight.color.setHex(0x884488);
    hemiLight.color.setHex(0xffaa00);
    hemiLight.groundColor.setHex(0x5500aa);
    dirLight.color.setHex(0xffaa88);
    rimLight.color.setHex(0xff00ff);

    angleSlider.value = "0.2";
    sunIntSlider.value = "2.0";
    shadowIntSlider.value = "0.7";
    fillIntSlider.value = "0.5";
    cellSlider.value = "4";
  } else if (preset === "night") {
    scene.background = new THREE.Color(0x000033);
    ambientLight.color.setHex(0x2222aa);
    hemiLight.color.setHex(0x0000ff);
    hemiLight.groundColor.setHex(0x000000);
    dirLight.color.setHex(0x8888ff);
    rimLight.color.setHex(0x00ffff);

    angleSlider.value = "3.5";
    sunIntSlider.value = "1.2";
    shadowIntSlider.value = "0.5";
    fillIntSlider.value = "0.2";
    cellSlider.value = "8";
  }

  cellSteps = parseInt(cellSlider.value);
  if (cellVal) cellVal.innerText = String(cellSteps);
  updateLightingParams();
  updateCellShading();
}

function updateLightingParams() {
  const angleSlider = document.getElementById("light-angle-slider") as HTMLInputElement;
  const sunIntSlider = document.getElementById("light-int-slider") as HTMLInputElement;
  const shadowIntSlider = document.getElementById("shadow-int-slider") as HTMLInputElement;
  const fillIntSlider = document.getElementById("fill-int-slider") as HTMLInputElement;

  if (!angleSlider || !sunIntSlider || !shadowIntSlider) return;

  const angle = parseFloat(angleSlider.value);
  const sunInt = parseFloat(sunIntSlider.value);
  const shadowInt = parseFloat(shadowIntSlider.value);
  const fillInt = fillIntSlider ? parseFloat(fillIntSlider.value) : 0.5;

  const radius = 40;
  const yHeight = 50;
  dirLight.position.x = Math.sin(angle) * radius;
  dirLight.position.z = Math.cos(angle) * radius;
  dirLight.position.y = yHeight;
  dirLight.intensity = sunInt;

  dirLight.shadow.camera.left = -60;
  dirLight.shadow.camera.right = 60;
  dirLight.shadow.camera.top = 60;
  dirLight.shadow.camera.bottom = -60;
  dirLight.shadow.camera.updateProjectionMatrix();

  ambientLight.intensity = shadowInt * 0.6;
  hemiLight.intensity = shadowInt * 0.4;

  if (fillLight) {
    fillLight.intensity = fillInt;
    fillLight.position.x = Math.sin(angle - 2.5) * 20;
    fillLight.position.z = Math.cos(angle - 2.5) * 20;
  }

  if (shadowPlane) {
    const op = Math.max(0.05, 0.8 - shadowInt * 0.35);
    (shadowPlane.material as THREE.ShadowMaterial).opacity = op;
  }
}

// --- Loading Logic ---

function handleFiles(files: FileList) {
  if (files.length === 0) return;
  const loadingEl = document.getElementById("loading")!;
  loadingEl.style.display = "block";
  loadingEl.innerText = "LOADING...";
  Object.values(assetMap).forEach((url) => URL.revokeObjectURL(url));
  assetMap = {};
  const gltfCandidates: { name: string; ext: string }[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const blobUrl = URL.createObjectURL(file);
    assetMap[file.name] = blobUrl;
    if (ext === "gltf" || ext === "glb") {
      gltfCandidates.push({ name: file.name, ext });
    }
  }
  if (gltfCandidates.length === 0) {
    loadingEl.style.display = "none";
    alert("No .gltf or .glb file found in selection.");
    return;
  }
  // Prefer .glb when multiple mesh files are present (e.g. textures + gltf + glb).
  const preferred = gltfCandidates.find((c) => c.ext === "glb") ?? gltfCandidates[0];
  loadModel(assetMap[preferred.name]);
}

function replaceMeshMaterial(mesh: THREE.Mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const applyOne = (oldMat: THREE.Material) => {
    const m = oldMat as THREE.MeshStandardMaterial;
    const newMat = getMaterialForMode({
      color: m.color ?? new THREE.Color(0xffffff),
      map: m.map ?? null,
      side: m.side ?? THREE.FrontSide,
      transparent: m.transparent ?? false,
      opacity: m.opacity ?? 1,
      alphaTest: m.alphaTest ?? 0,
      emissive: m.emissive ?? new THREE.Color(0x000000),
      emissiveMap: m.emissiveMap ?? null,
      emissiveIntensity: m.emissiveIntensity ?? 1,
    });
    const oldSide = m.side ?? THREE.FrontSide;
    if (newMat.alphaTest > 0 || oldSide === THREE.DoubleSide) {
      newMat.side = THREE.DoubleSide;
    }
    return newMat;
  };

  if (Array.isArray(mesh.material)) {
    mesh.material = mesh.material.map((mat) => applyOne(mat));
  } else {
    mesh.material = applyOne(mesh.material);
  }

  if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
}

/** Keep DOM controls in sync with the new scene graph (fixes stale scale/rotation after swapping GLBs). */
function syncUiAfterModelLoad() {
  isSpinning = false;
  if (!currentModel) return;

  const sx = currentModel.scale.x;
  const scaleSlider = document.getElementById("scale-slider") as HTMLInputElement;
  const scaleInput = document.getElementById("scale-input") as HTMLInputElement;
  if (scaleSlider) scaleSlider.value = String(sx);
  if (scaleInput) scaleInput.value = sx.toFixed(2);

  const rotSlider = document.getElementById("rotate-slider") as HTMLInputElement;
  if (rotSlider) rotSlider.value = String(currentModel.rotation.y);

  updatePositionUI();

  const startSel = document.getElementById("start-orientation") as HTMLSelectElement;
  if (startSel) {
    currentOrientationIndex = parseInt(startSel.value, 10);
    const label = document.getElementById("orientation-label");
    if (label) {
      const o = orientations[currentOrientationIndex];
      label.innerText = o.charAt(0).toUpperCase() + o.slice(1);
    }
  }
}

function loadModel(url: string) {
  if (currentModel) {
    scene.remove(currentModel);
    currentModel = null;
  }
  gltfLoader.load(
    url,
    (gltf) => {
      const root = gltf.scene;
      root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          replaceMeshMaterial(child as THREE.Mesh);
        }
      });
      currentModel = new THREE.Group();
      currentModel.add(root);
      scene.add(currentModel);
      recenterContent();
      updateFootprint();
      document.getElementById("loading")!.style.display = "none";
      const box = new THREE.Box3().setFromObject(currentModel);
      const size = box.getSize(new THREE.Vector3());
      if (size.y > 10 || size.y < 0.5) fitToFloor();
      syncUiAfterModelLoad();
    },
    undefined,
    (error) => {
      console.error(error);
      const loadingEl = document.getElementById("loading")!;
      loadingEl.innerText = "ERROR";
      loadingEl.style.display = "block";
    }
  );
}

function recenterContent() {
  if (!currentModel) return;
  const meshes = currentModel.children.filter((c) => !(c as any).userData.isHelper);
  if (!meshes.length) return;
  const box = new THREE.Box3();
  meshes.forEach((m) => box.expandByObject(m));
  const center = box.getCenter(new THREE.Vector3());
  const shiftX = -center.x;
  const shiftY = -box.min.y;
  const shiftZ = -center.z;
  meshes.forEach((m) => {
    m.position.x += shiftX;
    m.position.y += shiftY;
    m.position.z += shiftZ;
  });
}

function updateFootprint() {
  if (!currentModel) return;
  const oldHelper = currentModel.children.find((c) => (c as any).userData.isHelper);
  if (oldHelper) currentModel.remove(oldHelper);
  const meshes = currentModel.children.filter((c) => !(c as any).userData.isHelper);
  if (!meshes.length) return;
  const box = new THREE.Box3();
  meshes.forEach((m) => box.expandByObject(m));
  const size = box.getSize(new THREE.Vector3());
  const hx = size.x / 2;
  const hz = size.z / 2;
  const footprintGeo = new THREE.BufferGeometry();
  const vertices = new Float32Array([-hx, 0.02, -hz, hx, 0.02, -hz, hx, 0.02, hz, -hx, 0.02, hz]);
  footprintGeo.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  const footprint = new THREE.LineLoop(footprintGeo, new THREE.LineBasicMaterial({ color: 0xffff00, depthTest: false, opacity: 0.7, transparent: true }));
  (footprint as any).userData.isHelper = true;
  currentModel.add(footprint);
}

function fitToFloor() {
  if (!currentModel) return;
  const box = new THREE.Box3().setFromObject(currentModel);
  const size = box.getSize(new THREE.Vector3());
  if (size.x === 0 || size.z === 0) return;
  const targetW = gridWidth * CONFIG.tileSize;
  const targetD = gridDepth * CONFIG.tileSize;
  const scaleX = targetW / size.x;
  const scaleZ = targetD / size.z;
  const scaleFactor = Math.min(scaleX, scaleZ);
  currentModel.scale.setScalar(scaleFactor);
  (document.getElementById("scale-slider") as HTMLInputElement).value = String(currentModel.scale.x);
  (document.getElementById("scale-input") as HTMLInputElement).value = currentModel.scale.x.toFixed(2);
}

// --- Model Manipulation Functions ---

function doubleModel() {
  if (!currentModel) return;
  const meshes = currentModel.children.filter((c) => !(c as any).userData.isHelper);
  if (!meshes.length) return;
  const box = new THREE.Box3();
  meshes.forEach((m) => box.expandByObject(m));
  const width = box.max.x - box.min.x;
  meshes.forEach((m) => {
    const clone = m.clone();
    clone.position.x += width + 0.01;
    currentModel!.add(clone);
  });
  recenterContent();
  updateFootprint();
}

function doubleModelDepth() {
  if (!currentModel) return;
  const meshes = currentModel.children.filter((c) => !(c as any).userData.isHelper);
  if (!meshes.length) return;
  const box = new THREE.Box3();
  meshes.forEach((m) => box.expandByObject(m));
  const depth = box.max.z - box.min.z;
  meshes.forEach((m) => {
    const clone = m.clone();
    clone.position.z += depth + 0.01;
    currentModel!.add(clone);
  });
  recenterContent();
  updateFootprint();
}

function centerModel() {
  if (!currentModel) return;
  currentModel.position.set(0, 0, 0);
  updatePositionUI();
}

function alignToFront() {
  if (!currentModel) return;
  currentModel.position.set(0, 0, 0);
  currentModel.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(currentModel);
  const targetX = (gridWidth * CONFIG.tileSize) / 2;
  const targetZ = (gridDepth * CONFIG.tileSize) / 2;
  const offsetX = targetX - box.max.x;
  const offsetZ = targetZ - box.max.z;
  currentModel.position.set(offsetX, 0, offsetZ);
  updatePositionUI();
}

function updatePositionUI() {
  if (currentModel) {
    const inputX = document.getElementById("pos-x-input") as HTMLInputElement;
    const inputZ = document.getElementById("pos-z-input") as HTMLInputElement;
    const inputY = document.getElementById("pos-y-input") as HTMLInputElement;
    if (inputX) inputX.value = currentModel.position.x.toFixed(2);
    if (inputZ) inputZ.value = currentModel.position.z.toFixed(2);
    if (inputY) inputY.value = currentModel.position.y.toFixed(2);
  }
}

function snapToIso() {
  const distance = 40;
  const isoAngleX = 30 * (Math.PI / 180);
  const isoAngleY = 45 * (Math.PI / 180);
  const y = distance * Math.sin(isoAngleX);
  const r = distance * Math.cos(isoAngleX);
  const x = r * Math.sin(isoAngleY);
  const z = r * Math.cos(isoAngleY);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  controls.update();
  if (currentModel) {
    currentModel.rotation.y = 0;
    const slider = document.getElementById("rotate-slider") as HTMLInputElement;
    if (slider) slider.value = "0";
  }
}

function updateResolution() {
  const tileWorldWidth = CONFIG.tileSize * Math.sqrt(2);
  const PPU = targetTilePixelWidth / tileWorldWidth;
  const frustumWidth = (camera.right - camera.left) / camera.zoom;
  const frustumHeight = (camera.top - camera.bottom) / camera.zoom;
  const renderWidth = Math.ceil(frustumWidth * PPU);
  const renderHeight = Math.ceil(frustumHeight * PPU);
  if (renderWidth > 0 && renderHeight > 0) {
    const currentSize = new THREE.Vector2();
    renderer.getSize(currentSize);
    if (currentSize.x !== renderWidth || currentSize.y !== renderHeight) {
      renderer.setSize(renderWidth, renderHeight, false);
    }
  }
}

function trimCanvas(c: HTMLCanvasElement) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.canvas.width = c.width;
  ctx.canvas.height = c.height;
  ctx.drawImage(c, 0, 0);
  const imgData = ctx.getImageData(0, 0, c.width, c.height);
  const data = imgData.data;
  let minX = c.width,
    minY = c.height,
    maxX = 0,
    maxY = 0;
  let found = false;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const alpha = data[(y * c.width + x) * 4 + 3];
      if (alpha > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  if (!found) return null;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const cut = document.createElement("canvas");
  cut.width = w;
  cut.height = h;
  cut.getContext("2d")!.drawImage(ctx.canvas, minX, minY, w, h, 0, 0, w, h);
  return {
    dataUrl: cut.toDataURL("image/png"),
    width: w,
    height: h,
    canvas: cut,
  };
}

// --- Export Functions ---

function getExportFilename(suffix: string) {
  const nameEl = document.getElementById("export-name") as HTMLInputElement;
  const name = nameEl ? nameEl.value || "building" : "building";
  const orient = orientations[currentOrientationIndex];
  return `${name}_${orient}${gridWidth}x${gridDepth}${suffix}`;
}

function exportImage() {
  if (!currentModel) {
    alert("Load a .glb or .gltf model first.");
    return;
  }

  const originalBackground = scene.background;
  const originalCamPos = camera.position.clone();
  const originalZoom = camera.zoom;

  scene.background = null;
  if (floorGroup) floorGroup.visible = false;
  let footprint: THREE.Object3D | null = null;
  if (currentModel) {
    currentModel.traverse((child) => {
      if ((child as any).userData.isHelper) {
        footprint = child;
        child.visible = false;
      }
    });
  }
  if (shadowPlane) {
    shadowPlane.visible = false;
  }

  const anchorX = (gridWidth * CONFIG.tileSize) / 2;
  const anchorZ = (gridDepth * CONFIG.tileSize) / 2;

  const isoAngleX = 30 * (Math.PI / 180);
  const isoAngleY = 45 * (Math.PI / 180);
  const distance = 40;

  const cy = distance * Math.sin(isoAngleX);
  const cr = distance * Math.cos(isoAngleX);
  const cx = cr * Math.sin(isoAngleY);
  const cz = cr * Math.cos(isoAngleY);

  camera.position.set(anchorX + cx, cy, anchorZ + cz);
  camera.lookAt(anchorX, 0, anchorZ);

  const tileWorldWidth = CONFIG.tileSize * Math.sqrt(2);
  const PPU = targetTilePixelWidth / tileWorldWidth;

  const bufferSize = 1024;
  renderer.setSize(bufferSize, bufferSize, false);

  const frustumSize = 10;
  camera.left = -frustumSize / 2;
  camera.right = frustumSize / 2;
  camera.top = frustumSize / 2;
  camera.bottom = -frustumSize / 2;

  camera.zoom = (frustumSize * PPU) / bufferSize;
  camera.updateProjectionMatrix();

  renderer.render(scene, camera);

  const srcX = 256;
  const srcY = 0;
  const srcW = 512;
  const srcH = 512;

  const finalCanvas = document.createElement("canvas");
  finalCanvas.width = 512;
  finalCanvas.height = 512;
  finalCanvas.getContext("2d")!.drawImage(renderer.domElement, srcX, srcY, srcW, srcH, 0, 0, 512, 512);

  const link = document.createElement("a");
  link.download = getExportFilename(".png");
  link.href = finalCanvas.toDataURL("image/png");
  link.click();

  scene.background = originalBackground;
  if (floorGroup) floorGroup.visible = true;
  if (footprint) (footprint as THREE.Object3D).visible = true;
  if (shadowPlane) shadowPlane.visible = false;

  camera.position.copy(originalCamPos);
  camera.zoom = originalZoom;
  onWindowResize();
}

// --- Slice & Batch Export ---
async function sliceAndExport() {
  if (!currentModel) {
    alert("Load a .glb or .gltf model first.");
    return;
  }

  const sliceSizeEl = document.getElementById("slice-size-select") as HTMLSelectElement;
  const chunkSize = sliceSizeEl ? parseInt(sliceSizeEl.value, 10) : 1;

  const originalBackground = scene.background;
  let footprint: THREE.Object3D | null = null;

  try {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();

    scene.background = null;
    if (floorGroup) floorGroup.visible = false;
    currentModel.traverse((child) => {
      if ((child as any).userData.isHelper) {
        footprint = child;
        child.visible = false;
      }
    });
    if (shadowPlane) {
      shadowPlane.visible = false;
    }

    const offsetX = (gridWidth - 1) / 2;
    const offsetZ = (gridDepth - 1) / 2;

    const filePrefix = getExportFilename("");

    for (let x = 0; x < gridWidth; x += chunkSize) {
      for (let z = 0; z < gridDepth; z += chunkSize) {
        const currentChunkW = Math.min(chunkSize, gridWidth - x);
        const currentChunkD = Math.min(chunkSize, gridDepth - z);

        const leftEdgeIndex = x;
        const rightEdgeIndex = x + currentChunkW - 1;
        const backEdgeIndex = z;
        const frontEdgeIndex = z + currentChunkD - 1;

        const xMin = (leftEdgeIndex - offsetX) * CONFIG.tileSize - CONFIG.tileSize / 2;
        const xMax = (rightEdgeIndex - offsetX) * CONFIG.tileSize + CONFIG.tileSize / 2;
        const zMin = (backEdgeIndex - offsetZ) * CONFIG.tileSize - CONFIG.tileSize / 2;
        const zMax = (frontEdgeIndex - offsetZ) * CONFIG.tileSize + CONFIG.tileSize / 2;

        const planes = [
          new THREE.Plane(new THREE.Vector3(1, 0, 0), -xMin),
          new THREE.Plane(new THREE.Vector3(-1, 0, 0), xMax),
          new THREE.Plane(new THREE.Vector3(0, 0, 1), -zMin),
          new THREE.Plane(new THREE.Vector3(0, 0, -1), zMax),
        ];

        currentModel.traverse((c) => {
          if ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).material) {
            const mat = (c as THREE.Mesh).material as THREE.Material;
            (mat as any).clippingPlanes = planes;
            mat.needsUpdate = true;
          }
        });

        if (shadowPlane) {
          (shadowPlane.material as any).clippingPlanes = planes;
          (shadowPlane.material as any).needsUpdate = true;
        }

        renderer.render(scene, camera);

        const trimmed = trimCanvas(renderer.domElement);

        if (trimmed && trimmed.width > 1 && trimmed.height > 1) {
          const expectedWidth = targetTilePixelWidth * currentChunkW;
          const exportWidth = Math.max(expectedWidth, trimmed.width);
          const exportHeight = trimmed.height;

          const finalCanvas = document.createElement("canvas");
          finalCanvas.width = exportWidth;
          finalCanvas.height = exportHeight;
          const finalCtx = finalCanvas.getContext("2d")!;

          const dstX = Math.round((exportWidth - trimmed.width) / 2);
          finalCtx.drawImage(trimmed.canvas, dstX, 0);

          const blob = await new Promise<Blob>((resolve, reject) => {
            finalCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))));
          });
          zip.file(`${filePrefix}_tile_${x}_${z}.png`, blob);
        }
      }
    }

    const content = await zip.generateAsync({ type: "blob" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(content);
    link.download = getExportFilename("_tiles.zip");
    link.click();
    URL.revokeObjectURL(link.href);
  } catch (err) {
    console.error(err);
    alert("Slice export failed. Check the console for details.");
  } finally {
    currentModel.traverse((c) => {
      if ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).material) {
        const mat = (c as THREE.Mesh).material as THREE.Material;
        (mat as any).clippingPlanes = null;
        mat.needsUpdate = true;
      }
    });
    if (shadowPlane) {
      (shadowPlane.material as any).clippingPlanes = null;
      (shadowPlane.material as any).needsUpdate = true;
    }
    scene.background = originalBackground;
    if (floorGroup) floorGroup.visible = true;
    if (footprint) (footprint as THREE.Object3D).visible = true;
    if (shadowPlane) shadowPlane.visible = false;
    onWindowResize();
  }
}

function rotateModelOnly(direction: number) {
  if (!currentModel) return;

  currentModel.rotation.y += direction * (Math.PI / 2);
  currentModel.rotation.y = Math.round(currentModel.rotation.y / (Math.PI / 2)) * (Math.PI / 2);
  const newVal = currentModel.rotation.y % (Math.PI * 2);
  const slider = document.getElementById("rotate-slider") as HTMLInputElement;
  if (slider) slider.value = String(newVal >= 0 ? newVal : newVal + Math.PI * 2);
}

function rotate90(direction: number) {
  if (!currentModel) return;
  isSpinning = false;

  if (direction < 0) {
    currentOrientationIndex = (currentOrientationIndex + 1) % 4;
  } else {
    currentOrientationIndex = (currentOrientationIndex - 1 + 4) % 4;
  }

  const label = document.getElementById("orientation-label");
  if (label) {
    label.innerText = orientations[currentOrientationIndex].charAt(0).toUpperCase() + orientations[currentOrientationIndex].slice(1);
  }

  currentModel.rotation.y += direction * (Math.PI / 2);
  currentModel.rotation.y = Math.round(currentModel.rotation.y / (Math.PI / 2)) * (Math.PI / 2);
  const newVal = currentModel.rotation.y % (Math.PI * 2);
  const slider = document.getElementById("rotate-slider") as HTMLInputElement;
  if (slider) slider.value = String(newVal >= 0 ? newVal : newVal + Math.PI * 2);

  const oldX = currentModel.position.x;
  const oldZ = currentModel.position.z;
  let newX: number, newZ: number;

  if (direction > 0) {
    newX = oldZ;
    newZ = -oldX;
  } else {
    newX = -oldZ;
    newZ = oldX;
  }

  currentModel.position.set(newX, currentModel.position.y, newZ);
  updatePositionUI();

  const temp = gridWidth;
  gridWidth = gridDepth;
  gridDepth = temp;

  const sliderW = document.getElementById("grid-w-slider") as HTMLInputElement;
  const sliderD = document.getElementById("grid-d-slider") as HTMLInputElement;
  if (sliderW) sliderW.value = String(gridWidth);
  if (sliderD) sliderD.value = String(gridDepth);

  const valLabel = document.getElementById("grid-val");
  if (valLabel) valLabel.innerText = `${gridWidth}x${gridDepth}`;

  createFloor(gridWidth, gridDepth);
}

function onWindowResize() {
  const aspect = container.clientWidth / container.clientHeight;
  const frustumSize = 10;

  camera.left = (-frustumSize * aspect) / 2;
  camera.right = (frustumSize * aspect) / 2;
  camera.top = frustumSize / 2;
  camera.bottom = -frustumSize / 2;
  camera.updateProjectionMatrix();
}

function animate() {
  rafId = requestAnimationFrame(animate);
  controls.update();

  if (currentModel && isSpinning) {
    currentModel.rotation.y += 0.01;
    const slider = document.getElementById("rotate-slider") as HTMLInputElement;
    if (slider) slider.value = String(currentModel.rotation.y % 6.28);
  }

  updateResolution();
  renderer.render(scene, camera);
}

// --- Drag and Drop Logic ---
function setupDragDrop(signal: AbortSignal) {
  const dropZone = document.body;
  const overlay = document.getElementById("drop-overlay")!;

  function preventDefaults(e: Event) {
    e.preventDefault();
    e.stopPropagation();
  }

  ["dragenter", "dragover", "dragleave", "drop"].forEach((eventName) => {
    dropZone.addEventListener(eventName, preventDefaults, { signal });
  });

  dropZone.addEventListener("dragenter", () => (overlay.style.display = "flex"), { signal });
  dropZone.addEventListener("dragover", () => (overlay.style.display = "flex"), { signal });

  dropZone.addEventListener(
    "dragleave",
    (e: MouseEvent) => {
      if (!e.relatedTarget || e.relatedTarget === null) {
        overlay.style.display = "none";
      }
    },
    { signal }
  );

  function handleDrop(e: DragEvent) {
    overlay.style.display = "none";
    const dt = e.dataTransfer;
    if (dt) {
      const files = dt.files;
      handleFiles(files);
    }
  }

  dropZone.addEventListener("drop", handleDrop, { signal });
}

// --- UI Logic ---
function setupUI(signal: AbortSignal) {
  function safelyAddEventListener(id: string, event: string, handler: EventListener) {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener(event, handler, { signal });
    } else {
      console.warn(`Element with ID '${id}' not found. Skipping event listener.`);
    }
  }

  safelyAddEventListener("file-input", "change", (e) => {
    handleFiles((e.target as HTMLInputElement).files!);
  });

  safelyAddEventListener("scale-slider", "input", (e) => {
    const s = parseFloat((e.target as HTMLInputElement).value);
    if (currentModel) {
      currentModel.scale.setScalar(s);
    }
    const input = document.getElementById("scale-input") as HTMLInputElement;
    if (input) input.value = s.toFixed(2);
  });

  safelyAddEventListener("scale-input", "input", (e) => {
    const s = parseFloat((e.target as HTMLInputElement).value);
    if (!isNaN(s)) {
      if (currentModel) {
        currentModel.scale.setScalar(s);
      }
      const slider = document.getElementById("scale-slider") as HTMLInputElement;
      if (slider) slider.value = String(s);
    }
  });

  safelyAddEventListener("scale-dec", "click", () => {
    let s = parseFloat((document.getElementById("scale-input") as HTMLInputElement).value);
    s = Math.max(0.01, s - 0.1);
    if (currentModel) currentModel.scale.setScalar(s);
    (document.getElementById("scale-slider") as HTMLInputElement).value = String(s);
    (document.getElementById("scale-input") as HTMLInputElement).value = s.toFixed(2);
  });

  safelyAddEventListener("scale-inc", "click", () => {
    let s = parseFloat((document.getElementById("scale-input") as HTMLInputElement).value);
    s = Math.min(100.0, s + 0.1);
    if (currentModel) currentModel.scale.setScalar(s);
    (document.getElementById("scale-slider") as HTMLInputElement).value = String(s);
    (document.getElementById("scale-input") as HTMLInputElement).value = s.toFixed(2);
  });

  safelyAddEventListener("fit-btn", "click", fitToFloor);
  safelyAddEventListener("double-btn", "click", doubleModel);
  safelyAddEventListener("double-depth-btn", "click", doubleModelDepth);
  safelyAddEventListener("align-front-btn", "click", alignToFront);
  safelyAddEventListener("center-btn", "click", centerModel);

  safelyAddEventListener("rot-model-ccw-btn", "click", () => rotateModelOnly(-1));
  safelyAddEventListener("rot-model-cw-btn", "click", () => rotateModelOnly(1));

  safelyAddEventListener("pos-x-input", "input", (e) => {
    if (currentModel) currentModel.position.x = parseFloat((e.target as HTMLInputElement).value);
  });
  safelyAddEventListener("pos-z-input", "input", (e) => {
    if (currentModel) currentModel.position.z = parseFloat((e.target as HTMLInputElement).value);
  });
  safelyAddEventListener("pos-y-input", "input", (e) => {
    if (currentModel) currentModel.position.y = parseFloat((e.target as HTMLInputElement).value);
  });

  safelyAddEventListener("pos-x-dec", "click", () => {
    if (currentModel) {
      currentModel.position.x -= 0.1;
      updatePositionUI();
    }
  });
  safelyAddEventListener("pos-x-inc", "click", () => {
    if (currentModel) {
      currentModel.position.x += 0.1;
      updatePositionUI();
    }
  });
  safelyAddEventListener("pos-z-dec", "click", () => {
    if (currentModel) {
      currentModel.position.z -= 0.1;
      updatePositionUI();
    }
  });
  safelyAddEventListener("pos-z-inc", "click", () => {
    if (currentModel) {
      currentModel.position.z += 0.1;
      updatePositionUI();
    }
  });
  safelyAddEventListener("pos-y-dec", "click", () => {
    if (currentModel) {
      currentModel.position.y -= 0.1;
      updatePositionUI();
    }
  });
  safelyAddEventListener("pos-y-inc", "click", () => {
    if (currentModel) {
      currentModel.position.y += 0.1;
      updatePositionUI();
    }
  });

  safelyAddEventListener("snap-iso-btn", "click", snapToIso);

  const updateGrid = () => {
    const w = parseInt((document.getElementById("grid-w-slider") as HTMLInputElement).value);
    const d = parseInt((document.getElementById("grid-d-slider") as HTMLInputElement).value);
    gridWidth = w;
    gridDepth = d;
    document.getElementById("grid-val")!.innerText = `${w}x${d}`;
    createFloor(w, d);
  };

  safelyAddEventListener("grid-w-slider", "input", updateGrid);
  safelyAddEventListener("grid-d-slider", "input", updateGrid);

  document.querySelectorAll(".res-btn").forEach((btn) => {
    btn.addEventListener(
      "click",
      (e) => {
        document.querySelectorAll(".res-btn").forEach((b) => b.classList.remove("active"));
        (e.target as HTMLElement).classList.add("active");
        targetTilePixelWidth = parseInt((e.target as HTMLElement).dataset.res!, 10);
      },
      { signal }
    );
  });

  safelyAddEventListener("light-angle-slider", "input", updateLightingParams);
  safelyAddEventListener("light-int-slider", "input", updateLightingParams);
  safelyAddEventListener("shadow-int-slider", "input", updateLightingParams);
  safelyAddEventListener("fill-int-slider", "input", updateLightingParams);

  safelyAddEventListener("cell-steps-slider", "input", (e) => {
    cellSteps = parseInt((e.target as HTMLInputElement).value);
    const label = document.getElementById("cell-steps-val");
    if (label) label.innerText = String(cellSteps);
    updateCellShading();
  });

  safelyAddEventListener("shader-select", "change", (e) => {
    currentShaderMode = (e.target as HTMLSelectElement).value;
    const cellCtrl = document.getElementById("cell-steps-control");
    if (cellCtrl) {
      cellCtrl.style.display = currentShaderMode === "toon" ? "block" : "none";
    }
    updateModelMaterials();
  });

  safelyAddEventListener("lighting-select", "change", (e) => {
    updateLighting((e.target as HTMLSelectElement).value);
  });

  safelyAddEventListener("start-orientation", "change", (e) => {
    currentOrientationIndex = parseInt((e.target as HTMLSelectElement).value);
    const label = document.getElementById("orientation-label");
    if (label) {
      label.innerText = orientations[currentOrientationIndex].charAt(0).toUpperCase() + orientations[currentOrientationIndex].slice(1);
    }
  });

  safelyAddEventListener("rotate-slider", "input", (e) => {
    if (currentModel) {
      isSpinning = false;
      currentModel.rotation.y = parseFloat((e.target as HTMLInputElement).value);
    }
  });

  safelyAddEventListener("rot-ccw-btn", "click", () => rotate90(-1));
  safelyAddEventListener("rot-cw-btn", "click", () => rotate90(1));

  safelyAddEventListener("tile-color", "input", (e) => {
    if (floorMatTop && floorMatSide) {
      const val = (e.target as HTMLInputElement).value;
      const top = floorMatTop as THREE.MeshStandardMaterial;
      const side = floorMatSide as THREE.MeshStandardMaterial;
      top.color.set(val);
      const c = new THREE.Color(val);
      c.multiplyScalar(0.7);
      side.color.set(c);
    }
  });

  safelyAddEventListener("anim-btn", "click", () => {
    isSpinning = !isSpinning;
  });

  safelyAddEventListener("export-btn", "click", exportImage);
  safelyAddEventListener("slice-btn", "click", sliceAndExport);
}
