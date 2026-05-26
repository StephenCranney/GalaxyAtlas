import * as THREE from "../vendor/three.module.js";
import { OrbitControls } from "../vendor/OrbitControls.js";
import { galaxies, metadata } from "./galaxy-data.js";

const canvas = document.querySelector("#atlas");
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x030508, 0.012);

const camera = new THREE.PerspectiveCamera(55, 1, 0.0005, 500);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x030508, 1);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.minDistance = 0.01;
controls.maxDistance = 90;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2(-10, -10);
const galaxyGroup = new THREE.Group();
const labelGroup = new THREE.Group();
const ringGroup = new THREE.Group();
const selectable = [];
const distanceRings = [];
const axisLines = [];
const axisLabels = [];

const maxRadiusMpc = Math.ceil(metadata.maxDistanceMpc);
const radiusSteps = [0.02, 0.03, 0.05, 0.1, 0.25, 0.5, ...Array.from({ length: maxRadiusMpc }, (_, index) => index + 1)];
const defaultRadiusMpc = 0.03;
let activeRadiusMpc = defaultRadiusMpc;
let activeFamily = null;
let hoveredGalaxy = null;
let selectedGalaxy = null;

const familyColors = {
  elliptical: "#f2d083",
  lenticular: "#c9d6e7",
  spiral: "#8ed2ff",
  dwarf: "#b99bff",
  irregular: "#f28ab7",
  early: "#f0b47d",
  late: "#9ee0bf",
  unknown: "#c4c8d0",
};

const textures = Object.fromEntries(
  Object.keys(familyColors).map((family) => [family, makeGalaxyThumbnailTexture(family, familyColors[family])]),
);

const details = {
  rank: document.querySelector("#rankLabel"),
  name: document.querySelector("#galaxyName"),
  distance: document.querySelector("#distance"),
  category: document.querySelector("#category"),
  hubble: document.querySelector("#hubble"),
  mass: document.querySelector("#mass"),
  sky: document.querySelector("#sky"),
  coords: document.querySelector("#coords"),
};

const hoverLabel = document.querySelector("#hoverLabel");
const searchInput = document.querySelector("#searchInput");
const galaxyNames = document.querySelector("#galaxyNames");
const radiusSelect = document.querySelector("#radiusSelect");
const resetView = document.querySelector("#resetView");
const legendButtons = [...document.querySelectorAll(".legend button")];
const filterStatus = document.querySelector("#filterStatus");

for (const radius of radiusSteps) {
  const option = document.createElement("option");
  option.value = String(radius);
  option.textContent = formatRadius(radius);
  if (radius === defaultRadiusMpc) option.selected = true;
  radiusSelect.append(option);
}

galaxies.forEach((galaxy) => {
  const option = document.createElement("option");
  option.value = galaxy.name;
  galaxyNames.append(option);
});

scene.add(new THREE.AmbientLight(0xaeb8c8, 0.55));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
keyLight.position.set(18, 24, 16);
scene.add(keyLight, galaxyGroup, labelGroup, ringGroup);

createBackground();
createDistanceRings();
createAxes();
createGalaxies();
selectGalaxy(referenceGalaxy(), false);
applyFilter();
frameRadius(activeRadiusMpc);

function createGalaxies() {
  const geometry = new THREE.PlaneGeometry(1, 1);

  galaxies.forEach((galaxy) => {
    const material = new THREE.MeshBasicMaterial({
      map: textures[visualFamily(galaxy)] ?? textures.unknown,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(toScenePosition(galaxy));
    const size = markerSize(galaxy);
    galaxy.baseSize = size;
    mesh.scale.set(size, size, 1);
    mesh.rotation.z = ((galaxy.ra + galaxy.dec) * Math.PI) / 180;
    mesh.userData.galaxy = galaxy;
    galaxy.mesh = mesh;
    galaxyGroup.add(mesh);
    selectable.push(mesh);

  });
}

function markerSize(galaxy) {
  const mass = galaxy.logMass ?? 8.6;
  const base = visualFamily(galaxy) === "dwarf" ? 0.012 : 0.016;
  return THREE.MathUtils.clamp(base + (mass - 6.5) * 0.008, 0.012, 0.064);
}

function visualFamily(galaxy) {
  if (isDwarfGalaxy(galaxy)) return "dwarf";
  return galaxy.family;
}

function isDwarfGalaxy(galaxy) {
  const name = galaxy.name.toLowerCase();
  if (galaxy.category.toLowerCase().includes("dwarf")) return true;
  if (name.includes("dwarf") || /\bdw\b/.test(name)) return true;
  if (galaxy.distanceMpc <= 0.5 && (galaxy.family === "lenticular" || galaxy.hubbleType === "E/S0" || galaxy.hubbleType === "S0")) return true;
  if (galaxy.logMass !== null && galaxy.logMass <= 8.25) return true;
  return false;
}

function makeGalaxyThumbnailTexture(family, color) {
  const canvasTexture = document.createElement("canvas");
  canvasTexture.width = 256;
  canvasTexture.height = 256;
  const ctx = canvasTexture.getContext("2d");
  ctx.translate(128, 128);
  ctx.rotate(family === "spiral" || family === "late" ? -0.38 : family === "lenticular" ? 0.08 : 0);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (family === "elliptical") {
    drawElliptical(ctx, color);
  } else if (family === "lenticular" || family === "early") {
    drawLenticular(ctx, color);
  } else if (family === "spiral" || family === "late") {
    drawSpiral(ctx, color, family === "late");
  } else if (family === "dwarf") {
    drawDwarf(ctx, color);
  } else if (family === "irregular") {
    drawIrregular(ctx, color);
  } else {
    drawUnknown(ctx, color);
  }

  const texture = new THREE.CanvasTexture(canvasTexture);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function drawElliptical(ctx, color) {
  paintGalaxyPhoto(ctx, { family: "elliptical", color, axis: 0.72, arms: 0, dust: 0.05, clumps: 0.12, core: 1.05 });
}

function drawLenticular(ctx, color) {
  paintGalaxyPhoto(ctx, { family: "lenticular", color, axis: 0.34, arms: 0, dust: 0.34, clumps: 0.08, core: 1 });
}

function drawSpiral(ctx, color, loose) {
  paintGalaxyPhoto(ctx, {
    family: "spiral",
    color,
    axis: loose ? 0.72 : 0.58,
    arms: loose ? 1.25 : 1,
    dust: loose ? 0.3 : 0.42,
    clumps: loose ? 0.58 : 0.48,
    core: loose ? 0.74 : 0.86,
  });
}

function drawArm(ctx, color, offset, maxT, spread, width) {
  ctx.strokeStyle = hexToRgba(color, 0.86);
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let t = 0.25; t < maxT; t += 0.06) {
    const angle = t + offset;
    const r = t * spread + 8;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r * 0.62;
    if (t === 0.25) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(245,248,255,0.55)";
  ctx.lineWidth = Math.max(width * 0.34, 2);
  ctx.stroke();
}

function drawIrregular(ctx, color) {
  paintGalaxyPhoto(ctx, { family: "irregular", color, axis: 0.68, arms: 0, dust: 0.16, clumps: 0.96, core: 0.35 });
}

function drawDwarf(ctx, color) {
  paintGalaxyPhoto(ctx, { family: "dwarf", color, axis: 0.76, arms: 0, dust: 0.07, clumps: 0.72, core: 0.24 });
}

function drawUnknown(ctx, color) {
  paintGalaxyPhoto(ctx, { family: "unknown", color, axis: 0.82, arms: 0, dust: 0.08, clumps: 0.28, core: 0.6 });
}

function paintGalaxyPhoto(ctx, options) {
  const { family, color, axis, arms, dust, clumps, core } = options;
  const rgb = hexToRgb(color);
  const image = ctx.createImageData(256, 256);
  const data = image.data;

  for (let py = 0; py < 256; py += 1) {
    for (let px = 0; px < 256; px += 1) {
      const x = (px - 128) / 92;
      const y = (py - 128) / 92;
      const ey = y / axis;
      const r = Math.sqrt(x * x + ey * ey);
      const theta = Math.atan2(ey, x);
      const falloff = Math.exp(-Math.pow(r * 2.05, family === "elliptical" ? 1.52 : 1.28));
      const coreLight = Math.exp(-Math.pow(r * 5.2, 2)) * core;
      const edge = smoothstep(1.18, 0.48, r);
      const mottled = 0.72 + 0.28 * valueNoise(px * 0.08, py * 0.08, family.length * 19);

      let armLight = 0;
      if (arms > 0) {
        const spiralA = Math.sin(theta * 2 - r * (family === "spiral" ? 8.8 : 6.8));
        const spiralB = Math.sin(theta * 2 - r * 7.2 + Math.PI * 0.18);
        armLight = Math.pow(Math.max(spiralA, spiralB, 0), 5) * Math.exp(-r * 1.15) * arms;
      }

      let clumpLight = 0;
      if (clumps > 0) {
        const n = valueNoise(px * 0.045 + 12, py * 0.045 - 9, 41);
        const n2 = valueNoise(px * 0.12 - 7, py * 0.12 + 3, 73);
        clumpLight = Math.pow(Math.max(n * 0.72 + n2 * 0.28 - 0.46, 0), 2.4) * clumps * edge;
      }

      let dustAbsorb = 0;
      if (dust > 0) {
        const lane = Math.exp(-Math.pow((ey + Math.sin(x * 4.4) * 0.035) * 8.5, 2)) * Math.exp(-Math.abs(x) * 1.25);
        const patch = valueNoise(px * 0.06 + 90, py * 0.06, 11);
        dustAbsorb = lane * dust * (0.62 + patch * 0.55);
      }

      if (family === "dwarf") {
        clumpLight *= 1.55;
        dustAbsorb *= 0.18;
      }

      const light = Math.max((falloff * mottled + coreLight + armLight + clumpLight) * edge, 0);
      const alpha = Math.min(light * 250, 242);
      const i = (py * 256 + px) * 4;
      if (alpha < 1) continue;

      const blueKnot = clumpLight > 0.05 && (family === "spiral" || family === "irregular" || family === "dwarf");
      const warm = family === "elliptical" || family === "lenticular";
      const dustShade = 1 - Math.min(dustAbsorb, 0.72);
      const whiteMix = Math.min(coreLight * 0.85 + clumpLight * 1.3, 0.95);

      let red = rgb.r * (warm ? 1.08 : 0.9);
      let green = rgb.g * (warm ? 1.02 : 1);
      let blue = rgb.b * (blueKnot ? 1.35 : 1.05);
      red = mix(red, 255, whiteMix) * dustShade;
      green = mix(green, 252, whiteMix) * dustShade;
      blue = mix(blue, blueKnot ? 255 : 242, whiteMix) * dustShade;

      data[i] = Math.min(red, 255);
      data[i + 1] = Math.min(green, 255);
      data[i + 2] = Math.min(blue, 255);
      data[i + 3] = alpha;
    }
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.putImageData(image, 0, 0);
  addFineStars(ctx, family, color);
  ctx.restore();
}

function addFineStars(ctx, family, color) {
  const count = family === "dwarf" ? 28 : family === "irregular" ? 34 : family === "spiral" ? 42 : 18;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < count; i += 1) {
    const angle = (i * 2.399963) % (Math.PI * 2);
    const radius = Math.sqrt(((i * 53) % 100) / 100) * (family === "dwarf" ? 54 : 82);
    const x = 128 + Math.cos(angle) * radius;
    const y = 128 + Math.sin(angle * 1.31) * radius * 0.62;
    const size = 0.55 + (i % 4) * 0.28;
    ctx.fillStyle = i % 3 === 0 ? hexToRgba(color, 0.65) : "rgba(255,255,255,0.72)";
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function valueNoise(x, y, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  return mix(mix(a, b, sx), mix(c, d, sx), sy);
}

function hash2(x, y, seed) {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 17.13) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothstep(edge0, edge1, value) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a * (1 - t) + b * t;
}

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function drawPhotoGlow(ctx, color, radius, alpha) {
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, radius);
  glow.addColorStop(0, hexToRgba(color, alpha));
  glow.addColorStop(1, hexToRgba(color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawDustSpecks(ctx, count, radius, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i += 1) {
    const angle = (i * 2.399963) % (Math.PI * 2);
    const r = radius * Math.sqrt(((i * 37) % 100) / 100);
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * r, Math.sin(angle) * r * 0.66, 1.2 + (i % 3) * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function hexToRgba(hex, alpha) {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

function createDistanceRings() {
  const material = new THREE.LineBasicMaterial({ color: 0x5c6678, transparent: true, opacity: 0.35 });
  for (const radius of radiusSteps) {
    const points = [];
    for (let i = 0; i <= 192; i += 1) {
      const angle = (i / 192) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
    }
    const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
    ringGroup.add(ring);
    const label = makeTextSprite(formatRadius(radius), "#aeb8ca", 56);
    label.position.set(radius + 0.08, 0, 0);
    label.scale.set(1.25, 0.34, 1);
    labelGroup.add(label);
    distanceRings.push({ radius, ring, label });
  }
}

function createAxes() {
  const material = new THREE.LineBasicMaterial({ color: 0x94a1b8, transparent: true, opacity: 0.52 });
  ["x", "z", "y"].forEach((axis) => {
    const line = new THREE.Line(new THREE.BufferGeometry(), material);
    line.userData.axis = axis;
    scene.add(line);
    axisLines.push(line);
  });
  [
    ["x", "+X"],
    ["z", "+Z"],
    ["z-", "-Z"],
    ["y", "+Y"],
  ].forEach(([axis, text]) => {
    const label = makeTextSprite(text, "#d6dfec", 60);
    label.scale.set(0.9, 0.28, 1);
    labelGroup.add(label);
    axisLabels.push({ axis, label });
  });
  updateScaleMarkers();
}

function createBackground() {
  const count = 1000;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const radius = 70 + Math.random() * 60;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.randFloatSpread(2));
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  scene.add(new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0x6f7888, size: 0.14, transparent: true, opacity: 0.34 })));
}

function makeTextSprite(text, color, fontSize) {
  const canvasTexture = document.createElement("canvas");
  canvasTexture.width = 512;
  canvasTexture.height = 128;
  const ctx = canvasTexture.getContext("2d");
  ctx.font = `800 ${fontSize}px Inter, Arial, sans-serif`;
  ctx.fillStyle = color;
  ctx.shadowColor = "rgba(0,0,0,0.85)";
  ctx.shadowBlur = 10;
  ctx.fillText(text, 18, 78);
  const texture = new THREE.CanvasTexture(canvasTexture);
  texture.minFilter = THREE.LinearFilter;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
}

function toScenePosition(galaxy) {
  return new THREE.Vector3(galaxy.xMpc, galaxy.zMpc, -galaxy.yMpc);
}

function selectGalaxy(galaxy, moveCamera = true) {
  selectedGalaxy = galaxy;
  details.rank.textContent = galaxy.rank ? `Nearest-rank ${galaxy.rank}` : "Reference point";
  details.name.textContent = galaxy.name;
  details.distance.textContent = `${formatNumber(galaxy.distanceMpc)} Mpc · ${formatNumber(galaxy.distanceMly)} Mly`;
  details.category.textContent = displayCategory(galaxy);
  details.hubble.textContent = galaxy.hubbleType;
  details.mass.textContent = galaxy.logMass === null ? "unknown" : `10^${galaxy.logMass.toFixed(2)} Msun`;
  details.sky.textContent = `RA ${galaxy.ra.toFixed(2)} deg · Dec ${galaxy.dec.toFixed(2)} deg`;
  details.coords.textContent = `${galaxy.xMpc.toFixed(2)}, ${galaxy.yMpc.toFixed(2)}, ${galaxy.zMpc.toFixed(2)} Mpc`;

  selectable.forEach((mesh) => {
    mesh.material.opacity = mesh.userData.galaxy === galaxy ? 1 : 0.9;
  });

  if (moveCamera) {
    const target = toScenePosition(galaxy);
    controls.target.copy(target);
    const direction = camera.position.clone().sub(target).normalize();
    const distance = THREE.MathUtils.clamp(activeRadiusMpc * 2.8, 0.1, 18);
    camera.position.copy(target.clone().add(direction.multiplyScalar(distance)));
  }
}

function referenceGalaxy() {
  return {
    name: "Milky Way reference",
    rank: 0,
    distanceMpc: 0,
    distanceMly: 0,
    category: "barred spiral galaxy",
    hubbleType: "SBbc",
    logMass: null,
    ra: 0,
    dec: 0,
    xMpc: 0,
    yMpc: 0,
    zMpc: 0,
  };
}

function applyFilter() {
  let visibleCount = 0;
  galaxies.forEach((galaxy) => {
    const familyMatch = !activeFamily || (activeFamily === "dwarf" ? isDwarfGalaxy(galaxy) : galaxy.family === activeFamily);
    const visible = galaxy.distanceMpc <= activeRadiusMpc && familyMatch;
    if (visible) visibleCount += 1;
    const displaySize = displayedMarkerSize(galaxy);
    galaxy.mesh.scale.set(displaySize, displaySize, 1);
    galaxy.mesh.visible = visible;
    if (galaxy.anchor) galaxy.anchor.visible = visible;
    if (!visible && selectedGalaxy === galaxy) selectGalaxy(referenceGalaxy(), false);
  });
  legendButtons.forEach((button) => {
    const active = button.dataset.family === activeFamily;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  updateScaleMarkers();
  filterStatus.textContent = activeFamily
    ? `Showing ${visibleCount.toLocaleString()} ${activeFamily} galaxies within ${formatRadius(activeRadiusMpc)}`
    : `Showing ${visibleCount.toLocaleString()} galaxies within ${formatRadius(activeRadiusMpc)}`;
}

function updateScaleMarkers() {
  distanceRings.forEach(({ radius, ring, label }) => {
    const visible = radius <= activeRadiusMpc;
    ring.visible = visible;
    label.visible = visible && radius === activeRadiusMpc;
    setTextSpriteScale(label, scaleLabelSize(0.18));
  });
  axisLines.forEach((line) => {
    line.geometry.setFromPoints(axisPoints(line.userData.axis, activeRadiusMpc));
  });
  axisLabels.forEach(({ axis, label }) => {
    if (axis === "z-") label.position.copy(axisPoints("z", activeRadiusMpc)[0]);
    else label.position.copy(axisPoints(axis, activeRadiusMpc)[1]);
    label.visible = activeRadiusMpc >= 0.1;
    setTextSpriteScale(label, scaleLabelSize(0.16));
  });
}

function displayedMarkerSize(galaxy) {
  const maxScale = activeFamily ? 5.2 : 2.35;
  const radiusScale = THREE.MathUtils.clamp(Math.sqrt(activeRadiusMpc / 0.05), 1, maxScale);
  return galaxy.baseSize * radiusScale;
}

function axisPoints(axis, radius) {
  if (axis === "x") return [new THREE.Vector3(-radius, 0, 0), new THREE.Vector3(radius, 0, 0)];
  if (axis === "z") return [new THREE.Vector3(0, -radius, 0), new THREE.Vector3(0, radius, 0)];
  return [new THREE.Vector3(0, 0, -radius), new THREE.Vector3(0, 0, radius)];
}

function updateHover(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(selectable.filter((mesh) => mesh.visible), false)[0];
  hoveredGalaxy = hit?.object?.userData?.galaxy ?? null;

  if (hoveredGalaxy) {
    hoverLabel.hidden = false;
    hoverLabel.style.left = `${event.clientX}px`;
    hoverLabel.style.top = `${event.clientY}px`;
    hoverLabel.textContent = `${hoveredGalaxy.name} · ${formatNumber(hoveredGalaxy.distanceMpc)} Mpc · ${displayCategory(hoveredGalaxy)}`;
  } else {
    hoverLabel.hidden = true;
  }
}

function commitSearch() {
  const query = searchInput.value.trim().toLowerCase();
  if (!query) return;
  const match =
    galaxies.find((galaxy) => galaxy.name.toLowerCase() === query) ??
    galaxies.find((galaxy) => galaxy.name.toLowerCase().includes(query) || displayCategory(galaxy).toLowerCase().includes(query));
  if (match) {
    activeRadiusMpc = radiusSteps.find((radius) => radius >= match.distanceMpc) ?? maxRadiusMpc;
    radiusSelect.value = String(activeRadiusMpc);
    applyFilter();
    selectGalaxy(match);
  }
}

function formatRadius(radiusMpc) {
  if (radiusMpc < 1) {
    const kly = Math.round(radiusMpc * 3261.563777);
    return `${kly.toLocaleString()} kly`;
  }
  return `${radiusMpc} Mpc`;
}

function displayCategory(galaxy) {
  if (isDwarfGalaxy(galaxy) && galaxy.family === "lenticular") return "dwarf spheroidal galaxy";
  if (isDwarfGalaxy(galaxy)) return "dwarf galaxy";
  return galaxy.category;
}

function frameRadius(radiusMpc) {
  const distance = Math.max(radiusMpc * 3.8, 0.12);
  camera.position.set(distance * 0.62, distance * 0.5, distance);
  controls.target.set(0, 0, 0);
  controls.minDistance = Math.max(radiusMpc * 0.12, 0.004);
  controls.maxDistance = Math.max(radiusMpc * 8, 2);
  camera.near = Math.max(radiusMpc / 800, 0.0001);
  camera.far = Math.max(radiusMpc * 80, 20);
  camera.updateProjectionMatrix();
  updateScaleMarkers();
}

function scaleLabelSize(base) {
  return THREE.MathUtils.clamp(activeRadiusMpc * base, 0.012, 0.24);
}

function setTextSpriteScale(sprite, height) {
  sprite.scale.set(height * 4, height, 1);
}

function formatNumber(value) {
  if (value === null || value === undefined) return "unknown";
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

renderer.domElement.addEventListener("pointermove", updateHover);
renderer.domElement.addEventListener("pointerleave", () => {
  hoveredGalaxy = null;
  hoverLabel.hidden = true;
});
renderer.domElement.addEventListener("click", () => {
  if (hoveredGalaxy) selectGalaxy(hoveredGalaxy);
});

searchInput.addEventListener("change", commitSearch);
searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    commitSearch();
    searchInput.blur();
  }
});

radiusSelect.addEventListener("change", () => {
  activeRadiusMpc = Number(radiusSelect.value);
  applyFilter();
  frameRadius(activeRadiusMpc);
});

legendButtons.forEach((button) => {
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => {
    activeFamily = activeFamily === button.dataset.family ? null : button.dataset.family;
    applyFilter();
  });
});

resetView.addEventListener("click", () => {
  activeRadiusMpc = defaultRadiusMpc;
  activeFamily = null;
  radiusSelect.value = String(defaultRadiusMpc);
  frameRadius(activeRadiusMpc);
  selectGalaxy(referenceGalaxy(), false);
  applyFilter();
});

window.addEventListener("resize", resize);
resize();

function animate() {
  controls.update();
  galaxyGroup.children.forEach((mesh) => mesh.quaternion.copy(camera.quaternion));
  labelGroup.children.forEach((label) => label.quaternion.copy(camera.quaternion));
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

animate();
