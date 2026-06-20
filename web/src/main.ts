import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import "./style.css";

type Vec3 = {
  x: number;
  y: number;
  z: number;
};

type Quat = {
  w: number;
  x: number;
  y: number;
  z: number;
};

type Frame = {
  timeS: number;
  position: Vec3;
  velocity: Vec3;
  orientation: Quat;
  eulerRad: Vec3;
  angularVelocity: Vec3;
  motorThrottles: [number, number, number, number];
  batteryWh: number;
  target: Vec3;
  wind: Vec3;
  errorMeters: number;
  event?: string;
};

type Report = {
  scenarioId: string;
  description: string;
  generatedAt: string;
  stable: boolean;
  durationS: number;
  frameCount: number;
  maxTiltRad: number;
  maxSpeedMps: number;
  maxAltitudeM: number;
  finalErrorMeters: number;
  energyUsedWh: number;
  events: string[] | null;
  frames: Frame[];
};

type ScenarioChoice = {
  id: string;
  label: string;
  file: string;
  camera: THREE.Vector3;
  target: THREE.Vector3;
};

type SceneKit = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  drone: THREE.Group;
  rotors: THREE.Mesh[];
  plumes: THREE.Mesh[];
  trailLine: THREE.Line;
  targetLine: THREE.Line;
  eventGroup: THREE.Group;
  windGroup: THREE.Group;
  terrainGroup: THREE.Group;
};

type Sample = {
  frame: Frame;
  speed: number;
  tiltDeg: number;
};

declare global {
  interface Window {
    __ROTORFORGE_READY__?: boolean;
  }
}

const choices: ScenarioChoice[] = [
	{
		id: "storm-rescue",
		label: "Storm rescue",
		file: "storm-rescue.json",
    camera: new THREE.Vector3(9, 7, 12),
    target: new THREE.Vector3(3, 2.5, -1.5),
  },
	{
		id: "motor-loss",
		label: "Motor loss",
		file: "motor-loss.json",
    camera: new THREE.Vector3(9, 6, 9),
    target: new THREE.Vector3(4, 2.5, -2),
  },
	{
		id: "hover",
		label: "Precision hover",
		file: "hover.json",
    camera: new THREE.Vector3(5, 4, 7),
    target: new THREE.Vector3(0, 2, 0),
  },
];

const params = new URLSearchParams(window.location.search);
let currentChoice = choices.find((choice) => choice.id === params.get("scenario")) ?? choices[0];
let report: Report | null = null;
let playhead = Number(params.get("t") ?? 0);
let playing = params.get("still") !== "1";
let lastNow = performance.now();
let frameSearchHint = 0;

const canvas = element<HTMLCanvasElement>("scene");
const graph = element<HTMLCanvasElement>("graph");
const scenarioTitle = element("scenario-title");
const scenarioTabs = element("scenario-tabs");
const metricTime = element("metric-time");
const metricSpeed = element("metric-speed");
const metricAltitude = element("metric-altitude");
const metricTilt = element("metric-tilt");
const metricBattery = element("metric-battery");
const metricError = element("metric-error");
const statusOutput = element("scenario-status");
const eventList = element<HTMLOListElement>("event-list");
const playToggle = element<HTMLButtonElement>("play-toggle");
const timeSlider = element<HTMLInputElement>("time-slider");

const kit = createScene();
buildScenarioTabs();
wireControls();
void loadScenario(currentChoice);
requestAnimationFrame(animate);

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) {
    throw new Error(`Missing element #${id}`);
  }
  return node as T;
}

function createScene(): SceneKit {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x101314, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x101314, 14, 42);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 160);
  camera.position.copy(currentChoice.camera);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.copy(currentChoice.target);
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 3.5;
  controls.maxDistance = 34;

  const hemi = new THREE.HemisphereLight(0xa8d7ff, 0x30413d, 1.4);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1c7, 3.8);
  sun.position.set(7, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 34;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  scene.add(sun);

  const terrainGroup = createTerrain();
  const drone = createDroneModel();
  const trailLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x54e6bd, linewidth: 2 })
  );
  const targetLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xffc857, linewidth: 2, transparent: true, opacity: 0.85 })
  );
  const eventGroup = new THREE.Group();
  const windGroup = createWindField();

  scene.add(terrainGroup, trailLine, targetLine, eventGroup, windGroup, drone);

  const rotors = drone.children.filter((child) => child.userData.kind === "rotor") as THREE.Mesh[];
  const plumes = drone.children.filter((child) => child.userData.kind === "plume") as THREE.Mesh[];

	window.addEventListener("resize", () => resizeScene(renderer, camera));
	resizeScene(renderer, camera);

  return { renderer, scene, camera, controls, drone, rotors, plumes, trailLine, targetLine, eventGroup, windGroup, terrainGroup };
}

function createTerrain(): THREE.Group {
  const group = new THREE.Group();
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x1b201d, roughness: 0.92, metalness: 0.02 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(36, 28, 1, 1), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(2.5, -0.02, -1);
  ground.receiveShadow = true;
  group.add(ground);

  const grid = new THREE.GridHelper(36, 36, 0x58736b, 0x26322f);
  grid.position.set(2.5, 0.003, -1);
  group.add(grid);

  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.25, 1.25, 0.04, 96),
    new THREE.MeshStandardMaterial({ color: 0x243c37, roughness: 0.6, metalness: 0.05 })
  );
  pad.position.set(0, 0.02, 0);
  pad.receiveShadow = true;
  group.add(pad);

  const padRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.28, 0.025, 8, 96),
    new THREE.MeshStandardMaterial({ color: 0x53e4b4, emissive: 0x154438, emissiveIntensity: 0.7 })
  );
  padRing.rotation.x = Math.PI / 2;
  padRing.position.set(0, 0.07, 0);
  group.add(padRing);

  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2e3732, roughness: 0.72, metalness: 0.05 });
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x46534d, roughness: 0.65, metalness: 0.08 });
  [
    { x: 6.3, z: -2.4, w: 3.8, d: 2.4, h: 0.7 },
    { x: 3.1, z: -6.2, w: 2.4, d: 3.4, h: 1.1 },
    { x: -3.4, z: 3.4, w: 3.2, d: 2.2, h: 0.9 },
    { x: 8.4, z: 3.2, w: 2.2, d: 2.8, h: 1.6 },
  ].forEach((b) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), roofMat);
    mesh.position.set(b.x, b.h / 2, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  [
    { x: 6.4, z: -2.4, h: 2.2 },
    { x: 3.1, z: -6.1, h: 2.7 },
    { x: -2.8, z: 3.1, h: 2.1 },
  ].forEach((mast) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, mast.h, 12), towerMat);
    pole.position.set(mast.x, mast.h / 2 + 0.7, mast.z);
    pole.castShadow = true;
    group.add(pole);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xff745f, emissive: 0x8f1b15, emissiveIntensity: 1.2 })
    );
    beacon.position.set(mast.x, mast.h + 0.82, mast.z);
    group.add(beacon);
  });

  return group;
}

function createDroneModel(): THREE.Group {
  const group = new THREE.Group();
  const carbon = new THREE.MeshStandardMaterial({ color: 0x141717, roughness: 0.38, metalness: 0.55 });
  const shell = new THREE.MeshStandardMaterial({ color: 0xd9f0e8, roughness: 0.36, metalness: 0.18 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x45d7ad, emissive: 0x0c4a3a, emissiveIntensity: 0.4 });
  const hot = new THREE.MeshStandardMaterial({ color: 0xff6f59, emissive: 0x8d1b11, emissiveIntensity: 0.7 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x111313, roughness: 0.5, metalness: 0.3 });
  const blurMat = new THREE.MeshBasicMaterial({ color: 0xa9fff1, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
  const plumeMat = new THREE.MeshBasicMaterial({ color: 0x5fe7c0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.22, 0.46), shell);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.22), accent);
  nose.position.set(0.43, 0.005, 0);
  group.add(nose);

  const camera = new THREE.Mesh(new THREE.SphereGeometry(0.08, 18, 12), hot);
  camera.position.set(0.42, -0.09, 0);
  group.add(camera);

  const armX = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.48, 14), carbon);
  armX.rotation.z = Math.PI / 2;
  armX.castShadow = true;
  group.add(armX);
  const armZ = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.48, 14), carbon);
  armZ.rotation.x = Math.PI / 2;
  armZ.castShadow = true;
  group.add(armZ);

  const motorPositions = [
    new THREE.Vector3(0.74, 0, 0),
    new THREE.Vector3(0, 0, -0.74),
    new THREE.Vector3(-0.74, 0, 0),
    new THREE.Vector3(0, 0, 0.74),
  ];

  motorPositions.forEach((pos, i) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.11, 24), carbon);
    pod.position.copy(pos);
    pod.castShadow = true;
    group.add(pod);

    const rotor = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.014, 8, 48), rotorMat);
    rotor.rotation.x = Math.PI / 2;
    rotor.position.copy(pos).add(new THREE.Vector3(0, 0.08, 0));
    rotor.userData.kind = "rotor";
    rotor.userData.index = i;
    group.add(rotor);

    const disk = new THREE.Mesh(new THREE.CircleGeometry(0.29, 64), blurMat.clone());
    disk.rotation.x = -Math.PI / 2;
    disk.position.copy(pos).add(new THREE.Vector3(0, 0.085, 0));
    disk.userData.kind = "rotor";
    disk.userData.index = i;
    group.add(disk);

    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 28, 1, true), plumeMat.clone());
    plume.position.copy(pos).add(new THREE.Vector3(0, -0.45, 0));
    plume.rotation.x = Math.PI;
    plume.userData.kind = "plume";
    plume.userData.index = i;
    group.add(plume);
  });

  group.scale.setScalar(1.05);
  return group;
}

function createWindField(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: 0x8ad9ff, transparent: true, opacity: 0.42 });
  const positions = [
    [-5.4, 1.4, -6.0],
    [-2.5, 2.2, -4.4],
    [0.2, 1.5, -6.8],
    [2.7, 3.1, -4.6],
    [5.3, 1.8, -7.1],
    [7.6, 3.4, -4.0],
    [-4.4, 3.0, 0.2],
    [-1.1, 1.8, 1.6],
    [2.0, 3.5, 0.6],
    [5.5, 2.0, 1.9],
    [8.4, 3.2, 0.7],
    [-3.2, 1.3, 5.0],
    [0.6, 3.2, 4.2],
    [4.0, 1.9, 5.4],
    [7.2, 3.5, 4.6],
  ];

  positions.forEach((position, index) => {
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.32, 0, 0),
      new THREE.Vector3(0.32, 0, 0),
    ]);
    const line = new THREE.Line(geometry, mat.clone());
    line.position.set(position[0], position[1], position[2]);
    line.rotation.z = (index % 5) * 0.08;
    line.userData.baseX = position[0];
    line.userData.phase = index * 0.7;
    group.add(line);
  });
  return group;
}

function buildScenarioTabs(): void {
  scenarioTabs.replaceChildren();
  choices.forEach((choice) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = choice.label;
    button.dataset.scenario = choice.id;
    button.addEventListener("click", () => {
      if (choice.id === currentChoice.id) {
        return;
      }
      currentChoice = choice;
      playing = true;
      playhead = 0;
      frameSearchHint = 0;
      void loadScenario(choice);
    });
    scenarioTabs.append(button);
  });
  updateTabs();
}

function wireControls(): void {
  playToggle.addEventListener("click", () => {
    playing = !playing;
    playToggle.textContent = playing ? "Pause" : "Play";
  });
  timeSlider.addEventListener("input", () => {
    if (!report) {
      return;
    }
    playing = false;
    playToggle.textContent = "Play";
    playhead = (Number(timeSlider.value) / 1000) * report.durationS;
    updateFromPlayhead();
  });
}

async function loadScenario(choice: ScenarioChoice): Promise<void> {
  window.__ROTORFORGE_READY__ = false;
  scenarioTitle.textContent = "Loading simulation";
  statusOutput.textContent = "Loading telemetry";
  const next = await fetch(choice.file).then((response) => {
    if (!response.ok) {
      throw new Error(`Failed to load ${choice.file}`);
    }
    return response.json() as Promise<Report>;
  });

  report = next;
  playhead = Math.min(Math.max(playhead, 0), report.durationS);
  frameSearchHint = 0;
  scenarioTitle.textContent = report.scenarioId.replaceAll("-", " ");
  statusOutput.textContent = report.stable ? "Stable replay" : "Unstable replay";
  playToggle.textContent = playing ? "Pause" : "Play";
  updateTabs();
  rebuildTelemetryGeometry(report);
  rebuildEvents(report);
  kit.camera.position.copy(choice.camera);
  kit.controls.target.copy(choice.target);
  kit.controls.update();
  updateFromPlayhead();
}

function updateTabs(): void {
  [...scenarioTabs.querySelectorAll("button")].forEach((button) => {
    button.classList.toggle("active", button.getAttribute("data-scenario") === currentChoice.id);
  });
}

function rebuildTelemetryGeometry(next: Report): void {
  const pathPoints = next.frames.map((frame) => mapVec(frame.position));
  kit.trailLine.geometry.dispose();
  kit.trailLine.geometry = new THREE.BufferGeometry().setFromPoints(pathPoints);

  const targetPoints: THREE.Vector3[] = [];
  next.frames.forEach((frame) => {
    const mapped = mapVec(frame.target);
    const last = targetPoints[targetPoints.length - 1];
    if (!last || last.distanceTo(mapped) > 0.05) {
      targetPoints.push(mapped);
    }
  });
  kit.targetLine.geometry.dispose();
  kit.targetLine.geometry = new THREE.BufferGeometry().setFromPoints(targetPoints);

  kit.eventGroup.clear();
  const eventMat = new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  next.frames
    .filter((frame) => frame.event)
    .forEach((frame, index) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42 + index * 0.03, 0.018, 8, 96), eventMat.clone());
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(mapVec(frame.position)).add(new THREE.Vector3(0, 0.05, 0));
      kit.eventGroup.add(ring);
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.01, 1.1, 8),
        new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.55 })
      );
      mast.position.copy(mapVec(frame.position)).add(new THREE.Vector3(0, 0.55, 0));
      kit.eventGroup.add(mast);
    });
}

function rebuildEvents(next: Report): void {
  eventList.replaceChildren();
  const events = next.events ?? [];
  if (events.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No external disturbances";
    eventList.append(item);
    return;
  }
  events.forEach((event) => {
    const item = document.createElement("li");
    const time = event.match(/^([\d.]+)s/);
    item.textContent = event;
    if (time) {
      item.tabIndex = 0;
      item.addEventListener("click", () => jumpTo(Number(time[1])));
      item.addEventListener("keydown", (keyboardEvent) => {
        if (keyboardEvent.key === "Enter" || keyboardEvent.key === " ") {
          keyboardEvent.preventDefault();
          jumpTo(Number(time[1]));
        }
      });
    }
    eventList.append(item);
  });
}

function jumpTo(timeS: number): void {
  if (!report) {
    return;
  }
  playing = false;
  playToggle.textContent = "Play";
  playhead = Math.min(Math.max(timeS, 0), report.durationS);
  updateFromPlayhead();
}

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastNow) / 1000, 0.08);
  lastNow = now;

  if (report && playing) {
    playhead += dt;
    if (playhead > report.durationS) {
      playhead = 0;
      frameSearchHint = 0;
    }
  }

  updateFromPlayhead();
  kit.controls.update();
  kit.renderer.render(kit.scene, kit.camera);
  if (report) {
    window.__ROTORFORGE_READY__ = true;
  }
}

function updateFromPlayhead(): void {
  if (!report) {
    return;
  }
  const sample = sampleAt(report, playhead);
  updateDrone(sample.frame);
  updateHud(sample);
  updateWind(sample.frame, playhead);
  drawGraph(report, playhead);
  timeSlider.value = String(Math.round((playhead / report.durationS) * 1000));
}

function sampleAt(next: Report, timeS: number): Sample {
  const frames = next.frames;
  if (frames.length === 0) {
    throw new Error("Report has no frames");
  }
  if (timeS <= frames[0].timeS) {
    return buildSample(frames[0]);
  }
  while (frameSearchHint < frames.length - 2 && frames[frameSearchHint + 1].timeS < timeS) {
    frameSearchHint += 1;
  }
  while (frameSearchHint > 0 && frames[frameSearchHint].timeS > timeS) {
    frameSearchHint -= 1;
  }
  const a = frames[frameSearchHint];
  const b = frames[Math.min(frameSearchHint + 1, frames.length - 1)];
  const span = Math.max(b.timeS - a.timeS, 0.001);
  const alpha = Math.min(Math.max((timeS - a.timeS) / span, 0), 1);
  return buildSample({
    ...a,
    timeS,
    position: lerpVec(a.position, b.position, alpha),
    velocity: lerpVec(a.velocity, b.velocity, alpha),
    orientation: slerpQuat(a.orientation, b.orientation, alpha),
    eulerRad: lerpVec(a.eulerRad, b.eulerRad, alpha),
    angularVelocity: lerpVec(a.angularVelocity, b.angularVelocity, alpha),
    motorThrottles: [
      lerp(a.motorThrottles[0], b.motorThrottles[0], alpha),
      lerp(a.motorThrottles[1], b.motorThrottles[1], alpha),
      lerp(a.motorThrottles[2], b.motorThrottles[2], alpha),
      lerp(a.motorThrottles[3], b.motorThrottles[3], alpha),
    ],
    batteryWh: lerp(a.batteryWh, b.batteryWh, alpha),
    target: lerpVec(a.target, b.target, alpha),
    wind: lerpVec(a.wind, b.wind, alpha),
    errorMeters: lerp(a.errorMeters, b.errorMeters, alpha),
    event: alpha < 0.5 ? a.event : b.event,
  });
}

function buildSample(frame: Frame): Sample {
	const speed = length(frame.velocity);
	const up = new THREE.Vector3(0, 1, 0).applyQuaternion(toThreeQuat(frame.orientation));
	return {
		frame,
		speed,
		tiltDeg: radiansToDegrees(Math.acos(clamp(up.y, -1, 1))),
	};
}

function updateDrone(frame: Frame): void {
  kit.drone.position.copy(mapVec(frame.position));
  kit.drone.quaternion.copy(toThreeQuat(frame.orientation));
  kit.rotors.forEach((rotor, index) => {
    rotor.rotation.z += 0.42 + frame.motorThrottles[index % 4] * 0.75;
    const material = rotor.material as THREE.Material & { opacity?: number };
    if ("opacity" in material) {
      material.opacity = 0.12 + frame.motorThrottles[index % 4] * 0.18;
    }
  });
  kit.plumes.forEach((plume, index) => {
    const throttle = frame.motorThrottles[index] ?? 0;
    plume.scale.set(0.55 + throttle * 0.9, 0.4 + throttle * 1.45, 0.55 + throttle * 0.9);
    const material = plume.material as THREE.MeshBasicMaterial;
    material.opacity = 0.07 + throttle * 0.28;
    material.color.set(index === 2 && currentChoice.id === "motor-loss" && frame.timeS > 8.2 ? 0xff8a5c : 0x5fe7c0);
  });
}

function updateHud(sample: Sample): void {
  const frame = sample.frame;
  metricTime.textContent = `${frame.timeS.toFixed(1)}s`;
  metricSpeed.textContent = `${sample.speed.toFixed(2)} m/s`;
  metricAltitude.textContent = `${frame.position.z.toFixed(2)} m`;
  metricTilt.textContent = `${sample.tiltDeg.toFixed(1)} deg`;
  metricBattery.textContent = `${frame.batteryWh.toFixed(1)} Wh`;
  metricError.textContent = `${frame.errorMeters.toFixed(2)} m`;
}

function updateWind(frame: Frame, timeS: number): void {
  const wind = mapDirection(frame.wind);
  const windLength = Math.max(wind.length(), 0.05);
  kit.windGroup.children.forEach((child, index) => {
    child.position.x = child.userData.baseX + Math.sin(timeS * 1.4 + child.userData.phase) * 0.18;
    child.rotation.y = Math.atan2(wind.x, wind.z) + Math.PI / 2;
    child.scale.x = 0.75 + windLength * 0.35 + Math.sin(timeS * 2.1 + index) * 0.08;
  });
}

function drawGraph(next: Report, timeS: number): void {
  const ctx = graph.getContext("2d");
  if (!ctx) {
    return;
  }
  const dpr = Math.min(window.devicePixelRatio, 2);
  const rect = graph.getBoundingClientRect();
  const width = Math.max(280, Math.floor(rect.width * dpr));
  const height = Math.max(110, Math.floor(rect.height * dpr));
  if (graph.width !== width || graph.height !== height) {
    graph.width = width;
    graph.height = height;
  }
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "rgba(11, 15, 15, 0.72)";
  ctx.fillRect(0, 0, width, height);

  const margin = 18 * dpr;
  const plotW = width - margin * 2;
  const plotH = height - margin * 2;
  const data = next.frames;
  const series = [
    { label: "altitude", color: "#55e2b6", max: Math.max(next.maxAltitudeM, 1), value: (f: Frame) => f.position.z },
    { label: "speed", color: "#8ad9ff", max: Math.max(next.maxSpeedMps, 1), value: (f: Frame) => length(f.velocity) },
    { label: "error", color: "#ffc857", max: Math.max(...data.map((f) => f.errorMeters), 1), value: (f: Frame) => f.errorMeters },
  ];

  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1 * dpr;
  for (let i = 0; i <= 3; i += 1) {
    const y = margin + (plotH / 3) * i;
    ctx.beginPath();
    ctx.moveTo(margin, y);
    ctx.lineTo(width - margin, y);
    ctx.stroke();
  }

  series.forEach((line) => {
    ctx.strokeStyle = line.color;
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    data.forEach((frame, index) => {
      const x = margin + (frame.timeS / next.durationS) * plotW;
      const normalized = clamp(line.value(frame) / line.max, 0, 1);
      const y = margin + plotH - normalized * plotH;
      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();
  });

  const markerX = margin + (timeS / next.durationS) * plotW;
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 1.5 * dpr;
  ctx.beginPath();
  ctx.moveTo(markerX, margin);
  ctx.lineTo(markerX, height - margin);
  ctx.stroke();

  ctx.font = `${12 * dpr}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = "top";
  series.forEach((line, index) => {
    ctx.fillStyle = line.color;
    ctx.fillText(line.label, margin + index * 82 * dpr, 6 * dpr);
  });
}

function resizeScene(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
	const width = window.innerWidth;
	const height = window.innerHeight;
	renderer.setSize(width, height, false);
	camera.aspect = width / height;
	camera.updateProjectionMatrix();
}

function mapVec(v: Vec3): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.z, -v.y);
}

function mapDirection(v: Vec3): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.z, -v.y);
}

const basis = new THREE.Matrix4().set(
  1, 0, 0, 0,
  0, 0, 1, 0,
  0, -1, 0, 0,
  0, 0, 0, 1
);
const inverseBasis = basis.clone().invert();
const simRotation = new THREE.Matrix4();
const mappedRotation = new THREE.Matrix4();

function toThreeQuat(q: Quat): THREE.Quaternion {
  const simQuat = new THREE.Quaternion(q.x, q.y, q.z, q.w).normalize();
  simRotation.makeRotationFromQuaternion(simQuat);
  mappedRotation.copy(basis).multiply(simRotation).multiply(inverseBasis);
  return new THREE.Quaternion().setFromRotationMatrix(mappedRotation);
}

function slerpQuat(a: Quat, b: Quat, alpha: number): Quat {
  const qa = new THREE.Quaternion(a.x, a.y, a.z, a.w).normalize();
  const qb = new THREE.Quaternion(b.x, b.y, b.z, b.w).normalize();
  const q = new THREE.Quaternion().slerpQuaternions(qa, qb, alpha).normalize();
  return { w: q.w, x: q.x, y: q.y, z: q.z };
}

function lerpVec(a: Vec3, b: Vec3, alpha: number): Vec3 {
  return {
    x: lerp(a.x, b.x, alpha),
    y: lerp(a.y, b.y, alpha),
    z: lerp(a.z, b.z, alpha),
  };
}

function lerp(a: number, b: number, alpha: number): number {
  return a + (b - a) * alpha;
}

function length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function radiansToDegrees(value: number): number {
  return value * 57.295779513;
}
