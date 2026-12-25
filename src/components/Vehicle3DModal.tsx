import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Grid3X3,
  Image as ImageIcon,
  Lightbulb,
  Play,
  Square,
  X,
} from 'lucide-react';
import { get3DDefaultPaint, get3DModelBuilder } from '../three/registry';
import {
  createContactShadowTexture,
  createStudioFloorTexture,
} from '../three/materials';
import {
  type BuiltVehicle,
  type CameraPresetKey,
  DEFAULT_CAMERA_PRESETS,
  type VehicleStats,
} from '../three/types';
import { type VehicleItem, toPersianDigits } from '../utils/vehicles';

interface Vehicle3DModalProps {
  item: VehicleItem | null;
  onClose: () => void;
}

const BASE_PAINT_SWATCHES = [
  { hex: '#3ba4e6', label: 'آبی' },
  { hex: '#8cc248', label: 'سبز لیمویی' },
  { hex: '#35c4b8', label: 'فیروزه‌ای' },
  { hex: '#f28c38', label: 'نارنجی' },
  { hex: '#e63946', label: 'قرمز رالی' },
  { hex: '#f2b705', label: 'زرد دریفت' },
  { hex: '#e85f9d', label: 'صورتی' },
  { hex: '#eaecef', label: 'سفید' },
];

function getSwatchesForVehicle(defaultHex: string) {
  const lower = defaultHex.toLowerCase();
  const primary = BASE_PAINT_SWATCHES.find((s) => s.hex.toLowerCase() === lower);
  const rest = BASE_PAINT_SWATCHES.filter((s) => s.hex.toLowerCase() !== lower);
  return [
    { hex: defaultHex, label: primary ? `${primary.label} (اصلی)` : 'رنگ اصلی' },
    ...rest,
  ];
}

// Reusable module-scoped helpers to avoid per-frame allocations
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function createHeadlightGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(size / 2, size * 0.22, 6, size / 2, size * 0.42, size * 0.48);
    grad.addColorStop(0.0, 'rgba(255, 200, 92, 0.44)');
    grad.addColorStop(0.42, 'rgba(255, 178, 68, 0.16)');
    grad.addColorStop(1.0, 'rgba(255, 160, 50, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function detectSoftwareGl(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) {
    return true;
  }
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export function Vehicle3DModal({ item, onClose }: Vehicle3DModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPresetKey>('hero');
  const [explode, setExplode] = useState(0);
  const [lightsOn, setLightsOn] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [driftMode, setDriftMode] = useState(false);
  const [showRef, setShowRef] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [paintHex, setPaintHex] = useState('#3ba4e6');
  const [stats, setStats] = useState<VehicleStats | null>(null);
  const [exporting, setExporting] = useState(false);

  // Refs bridging React controls into persistent WebGL scene without remounting
  const stateRef = useRef({
    explodeTarget: 0,
    explodeCurrent: 0,
    lightsOn: true,
    wireframe: false,
    driftMode: false,
    paintHex: '#3ba4e6',
    camTransitionActive: false,
    presetPos: new THREE.Vector3(...DEFAULT_CAMERA_PRESETS[0].position),
    presetTarget: new THREE.Vector3(...DEFAULT_CAMERA_PRESETS[0].target),
  });

  const apiRef = useRef<{
    requestRender: () => void;
    ensureLoop: () => void;
    applyLights: (on: boolean) => void;
    applyWireframe: (on: boolean) => void;
    applyPaint: (hex: string) => void;
    setCameraPreset: (key: CameraPresetKey) => void;
    exportGlb: () => void;
  } | null>(null);

  useEffect(() => {
    if (!item) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key.toLowerCase() === 'h') {
        setDockOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [item, onClose]);

  // Mount Three.js scene once per open vehicle ID
  useEffect(() => {
    if (!item || !mountRef.current) {
      return;
    }
    const builder = get3DModelBuilder(item.id);
    if (!builder) {
      return;
    }

    const defaultPaint = get3DDefaultPaint(item.id);
    setActivePreset('hero');
    setExplode(0);
    setLightsOn(true);
    setWireframe(false);
    setDriftMode(false);
    setShowRef(false);
    setPaintHex(defaultPaint);
    stateRef.current.explodeTarget = 0;
    stateRef.current.explodeCurrent = 0;
    stateRef.current.lightsOn = true;
    stateRef.current.wireframe = false;
    stateRef.current.driftMode = false;
    stateRef.current.paintHex = defaultPaint;
    stateRef.current.camTransitionActive = false;
    stateRef.current.presetPos.set(...DEFAULT_CAMERA_PRESETS[0].position);
    stateRef.current.presetTarget.set(...DEFAULT_CAMERA_PRESETS[0].target);

    const container = mountRef.current;
    const isSoftwareGl = detectSoftwareGl();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.90;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = 0x323f51;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(0x2b3646, 11, 26);

    // Studio reflection environment (always created on every device, balanced intensity)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.45;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.set(...DEFAULT_CAMERA_PRESETS[0].position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...DEFAULT_CAMERA_PRESETS[0].target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.14;
    controls.rotateSpeed = 0.9;
    controls.panSpeed = 1.1;
    controls.screenSpacePanning = true;
    controls.minDistance = 2.0;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.update();

    // Lightweight warm/cool 3-point studio lighting (zero per-pixel RectAreaLight cost)
    const hemiLight = new THREE.HemisphereLight(0xb2d0f5, 0x252e3c, 0.68);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe9c2, 1.55);
    keyLight.position.set(5.2, 6.8, 4.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    const sd = 3.0;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9bc4ff, 0.78);
    rimLight.position.set(-4.5, 3.8, -5.0);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xc2d8f5, 0.34);
    fillLight.position.set(-5.0, 2.2, 3.6);
    scene.add(fillLight);

    // Studio slate floor matching the photo's cool-slate glossy sweep
    const floorTex = createStudioFloorTexture();
    const floorGeo = new THREE.CircleGeometry(16, 32);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.44,
      metalness: 0.24,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Contact shadow grounding plane directly under the vehicle
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(3.2, 4.3);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = 0.004;
    scene.add(shadowPlane);

    // Headlight warm floor pools (matches reference photo soft glow reflection!)
    const glowTex = createHeadlightGlowTexture();
    const glowGeo = new THREE.PlaneGeometry(0.95, 1.35);
    glowGeo.rotateX(-Math.PI / 2);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.9,
    });
    const glowZ =
      item.id === 'pink-lowrider'
        ? 2.32
        : item.id === 'short-school-bus' || item.id === 'mini-firetruck'
          ? 2.24
          : item.id === 'taxi-sedan' ||
              item.id === 'police-sedan' ||
              item.id === 'pizza-pickup' ||
              item.id === 'taco-van' ||
              item.id === 'ice-cream-truck' ||
              item.id === 'mini-ambulance'
            ? 2.16
            : item.id === 'surfer-van'
              ? 2.08
              : item.id === 'street-kart' || item.id === 'mini-tractor'
                ? 1.76
                : item.id === 'beach-buggy'
                  ? 1.78
                  : item.id === 'micro-kei'
                    ? 1.84
                    : item.id === 'rally-coupe'
                      ? 1.98
                      : 2.02;
    const glowX =
      item.id === 'short-school-bus'
        ? 0.59
        : item.id === 'pink-lowrider'
          ? 0.56
          : item.id === 'mini-firetruck'
            ? 0.52
            : item.id === 'mini-tractor'
              ? 0.21
              : item.id === 'street-kart'
                ? 0.42
                : item.id === 'beach-buggy'
                  ? 0.41
                  : item.id === 'ice-cream-truck'
                    ? 0.48
                    : item.id === 'mini-ambulance'
                      ? 0.49
                      : item.id === 'rally-coupe' ||
                          item.id === 'taxi-sedan' ||
                          item.id === 'police-sedan' ||
                          item.id === 'pizza-pickup' ||
                          item.id === 'surfer-van' ||
                          item.id === 'taco-van'
                        ? 0.5
                        : 0.51;
    const glowLeft = new THREE.Mesh(glowGeo, glowMat);
    glowLeft.position.set(glowX, 0.008, glowZ);
    const glowRight = new THREE.Mesh(glowGeo, glowMat);
    glowRight.position.set(-glowX, 0.008, glowZ);
    scene.add(glowLeft, glowRight);

    // Build procedural vehicle model
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const vehicle: BuiltVehicle = builder({
      maxAnisotropy: maxAniso,
      paintHex: defaultPaint,
    });
    scene.add(vehicle.root);
    setStats(vehicle.stats);

    // Apply initial toggles
    vehicle.setLightsEnabled(stateRef.current.lightsOn);
    glowLeft.visible = stateRef.current.lightsOn;
    glowRight.visible = stateRef.current.lightsOn;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let loopRunning = false;
    let inControlsUpdate = false;
    let lastTime = performance.now();
    let driftPhase = 0;
    let steerAngle = 0;
    let rollAngle = 0;
    let wheelSpin = 0;

    function afterDraw(cb: () => void) {
      if (disposed) {
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function applyExplode(amount: number) {
      for (const part of vehicle.explodeParts) {
        const base = part.userData.basePosition as THREE.Vector3 | undefined;
        const offset = part.userData.explodeOffset as THREE.Vector3 | undefined;
        if (base && offset) {
          part.position.set(
            base.x + offset.x * amount,
            base.y + offset.y * amount,
            base.z + offset.z * amount
          );
        }
      }
    }

    function stepSimulation(dt: number): boolean {
      const s = stateRef.current;
      let active = false;

      // Smooth explode transition
      if (Math.abs(s.explodeCurrent - s.explodeTarget) > 0.002) {
        s.explodeCurrent = THREE.MathUtils.damp(
          s.explodeCurrent,
          s.explodeTarget,
          8,
          dt
        );
        applyExplode(s.explodeCurrent);
        active = true;
      } else if (s.explodeCurrent !== s.explodeTarget) {
        s.explodeCurrent = s.explodeTarget;
        applyExplode(s.explodeCurrent);
      }

      // Smooth camera preset transition
      if (s.camTransitionActive) {
        _targetPos.copy(s.presetPos);
        _targetLook.copy(s.presetTarget);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 7, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 7, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 7, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 7, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 7, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 7, dt);

        if (
          camera.position.distanceTo(_targetPos) < 0.015 &&
          controls.target.distanceTo(_targetLook) < 0.01
        ) {
          camera.position.copy(_targetPos);
          controls.target.copy(_targetLook);
          s.camTransitionActive = false;
        } else {
          active = true;
        }
      }

      // Wheel spin, counter-steer & drift body-roll animation preview
      if (s.driftMode) {
        driftPhase += dt * 1.4;
        wheelSpin += dt * 10.5;
        const targetSteer = Math.sin(driftPhase) * 0.42;
        const targetRoll = -Math.sin(driftPhase) * 0.085;
        const targetBounce = Math.abs(Math.sin(driftPhase * 2.2)) * 0.012;
        steerAngle = THREE.MathUtils.damp(steerAngle, targetSteer, 8, dt);
        rollAngle = THREE.MathUtils.damp(rollAngle, targetRoll, 8, dt);
        vehicle.bodyTiltGroup.rotation.z = rollAngle;
        vehicle.bodyTiltGroup.position.y = targetBounce;
        for (const fw of vehicle.frontWheels) {
          fw.rotation.y = steerAngle;
        }
        for (const wg of vehicle.allWheelSpinGroups) {
          wg.rotation.x = wheelSpin;
        }
        active = true;
      } else {
        if (Math.abs(steerAngle) > 0.002 || Math.abs(rollAngle) > 0.002) {
          steerAngle = THREE.MathUtils.damp(steerAngle, 0, 9, dt);
          rollAngle = THREE.MathUtils.damp(rollAngle, 0, 9, dt);
          vehicle.bodyTiltGroup.rotation.z = rollAngle;
          vehicle.bodyTiltGroup.position.y = THREE.MathUtils.damp(
            vehicle.bodyTiltGroup.position.y,
            0,
            9,
            dt
          );
          for (const fw of vehicle.frontWheels) {
            fw.rotation.y = steerAngle;
          }
          active = true;
        } else if (steerAngle !== 0 || rollAngle !== 0) {
          steerAngle = 0;
          rollAngle = 0;
          vehicle.bodyTiltGroup.rotation.z = 0;
          vehicle.bodyTiltGroup.position.y = 0;
          for (const fw of vehicle.frontWheels) {
            fw.rotation.y = 0;
          }
        }
      }

      return active;
    }

    function requestRender() {
      if (disposed || loopRunning) {
        return;
      }
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) {
          return;
        }
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        const needsMore = stepSimulation(dt);
        if (needsMore) {
          renderer.shadowMap.needsUpdate = true;
        }
        inControlsUpdate = true;
        const controlsMoved = controls.update();
        inControlsUpdate = false;
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) {
            return;
          }
          if (needsMore || controlsMoved || renderDirty) {
            requestRender();
          }
        };
        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    function tick(now: number) {
      if (disposed) {
        loopRunning = false;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const needsMore = stepSimulation(dt);
      if (needsMore) {
        renderer.shadowMap.needsUpdate = true;
      }
      inControlsUpdate = true;
      const controlsMoved = controls.update();
      inControlsUpdate = false;
      renderer.render(scene, camera);
      if (!needsMore && !controlsMoved) {
        loopRunning = false;
        return;
      }
      if (isSoftwareGl) {
        afterDraw(() => tick(performance.now()));
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    function ensureLoop() {
      if (disposed) {
        return;
      }
      if (!loopRunning && !isSoftwareGl) {
        loopRunning = true;
        lastTime = performance.now();
        frameId = requestAnimationFrame(tick);
      } else {
        requestRender();
      }
    }

    const onControlStart = () => {
      stateRef.current.camTransitionActive = false;
    };
    const onControlChange = () => {
      if (!inControlsUpdate) {
        requestRender();
      }
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      const w = Math.max(entry.contentRect.width, 1);
      const h = Math.max(entry.contentRect.height, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    // Expose live control API to React UI
    apiRef.current = {
      requestRender,
      ensureLoop,
      applyLights: (on: boolean) => {
        vehicle.setLightsEnabled(on);
        glowLeft.visible = on;
        glowRight.visible = on;
        requestRender();
      },
      applyWireframe: (on: boolean) => {
        vehicle.root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if ('wireframe' in m) {
                (m as THREE.MeshStandardMaterial).wireframe = on;
              }
            }
          }
        });
        requestRender();
      },
      applyPaint: (hex: string) => {
        vehicle.setPaintColor(hex);
        requestRender();
      },
      setCameraPreset: (key: CameraPresetKey) => {
        const preset =
          DEFAULT_CAMERA_PRESETS.find((p) => p.key === key) ?? DEFAULT_CAMERA_PRESETS[0];
        stateRef.current.presetPos.set(...preset.position);
        stateRef.current.presetTarget.set(...preset.target);
        if (isSoftwareGl) {
          camera.position.copy(stateRef.current.presetPos);
          controls.target.copy(stateRef.current.presetTarget);
          stateRef.current.camTransitionActive = false;
          controls.update();
          requestRender();
        } else {
          stateRef.current.camTransitionActive = true;
          ensureLoop();
        }
      },
      exportGlb: () => {
        setExporting(true);
        const exporter = new GLTFExporter();
        exporter.parse(
          vehicle.root,
          (result) => {
            try {
              const buffer =
                result instanceof ArrayBuffer
                  ? result
                  : new TextEncoder().encode(JSON.stringify(result)).buffer;
              const blob = new Blob([buffer], { type: 'model/gltf-binary' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `${item.id}.glb`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
            } finally {
              setExporting(false);
            }
          },
          () => {
            setExporting(false);
          },
          { binary: true }
        );
      },
    };

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      apiRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      vehicle.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorTex.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      glowGeo.dispose();
      glowMat.dispose();
      glowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [item]);

  const handlePresetClick = useCallback((key: CameraPresetKey) => {
    setActivePreset(key);
    apiRef.current?.setCameraPreset(key);
  }, []);

  const handleExplodeChange = useCallback((val: number) => {
    setExplode(val);
    stateRef.current.explodeTarget = val;
    apiRef.current?.ensureLoop();
  }, []);

  const handleLightsToggle = useCallback(() => {
    setLightsOn((prev) => {
      const next = !prev;
      stateRef.current.lightsOn = next;
      apiRef.current?.applyLights(next);
      return next;
    });
  }, []);

  const handleWireframeToggle = useCallback(() => {
    setWireframe((prev) => {
      const next = !prev;
      stateRef.current.wireframe = next;
      apiRef.current?.applyWireframe(next);
      return next;
    });
  }, []);

  const handleDriftToggle = useCallback(() => {
    setDriftMode((prev) => {
      const next = !prev;
      stateRef.current.driftMode = next;
      apiRef.current?.ensureLoop();
      return next;
    });
  }, []);

  const handlePaintChange = useCallback((hex: string) => {
    setPaintHex(hex);
    stateRef.current.paintHex = hex;
    apiRef.current?.applyPaint(hex);
  }, []);

  if (!item) {
    return null;
  }

  const swatches = getSwatchesForVehicle(get3DDefaultPaint(item.id));

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-[#3a4657]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="viewer-3d-title"
    >
      {/* Dedicated isolated WebGL canvas container (zero sibling clutter!) */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Minimal Top Bar: Title/Spec Badge (top-right in RTL) & Close button (top-left) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-start justify-between p-4 sm:p-5">
        <div
          className="pointer-events-auto rounded-xl border border-[#ffffff1a] px-4 py-2.5 shadow-lg"
          style={{ backgroundColor: 'rgba(15, 21, 32, 0.88)' }}
        >
          <div className="flex items-center gap-2.5">
            <h2
              id="viewer-3d-title"
              className="text-sm font-bold text-[#eef2f7] sm:text-base"
            >
              {item.titleFa}
            </h2>
            <span className="rounded bg-[#f2b705]/20 px-1.5 py-0.5 text-[11px] font-semibold text-[#f2b705]">
              3D
            </span>
          </div>
          {stats && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[#9fb0c7] tabular-nums">
              <span>{toPersianDigits(stats.triangles)} مثلث</span>
              <span aria-hidden="true" className="text-[#4a5a73]">
                ·
              </span>
              <span>{toPersianDigits(stats.meshes)} قطعه</span>
              <span aria-hidden="true" className="text-[#4a5a73]">
                ·
              </span>
              <span dir="ltr" style={{ fontFamily: 'var(--font-latin)' }}>
                هدف: {item.estimatedTris} tris
              </span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRef((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg transition-colors ${
              showRef
                ? 'border-[#f2b705] bg-[#f2b705] text-[#11151d]'
                : 'border-[#ffffff1a] text-[#eef2f7] hover:border-[#f2b705]'
            }`}
            style={showRef ? undefined : { backgroundColor: 'rgba(15, 21, 32, 0.88)' }}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>عکس مرجع</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن نمایشگر سه‌بعدی"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#ffffff1a] text-[#eef2f7] shadow-lg transition-colors hover:border-[#f2b705] hover:text-[#f2b705]"
            style={{ backgroundColor: 'rgba(15, 21, 32, 0.88)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Optional Reference Photo Comparison Pip (only shown when user toggles it on!) */}
      {showRef && (
        <div
          className="fixed right-4 top-24 z-10 w-60 overflow-hidden rounded-xl border border-[#ffffff24] shadow-2xl sm:w-72"
          style={{ backgroundColor: 'rgba(15, 21, 32, 0.94)' }}
        >
          <div className="flex items-center justify-between border-b border-[#ffffff14] px-3 py-1.5 text-[11px] font-medium text-[#b8c6da]">
            <span>رندر مرجع</span>
            <button
              type="button"
              onClick={() => setShowRef(false)}
              className="text-[#8a9ab3] hover:text-[#eef2f7]"
              aria-label="بستن عکس مرجع"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <img
            src={item.src}
            alt={item.titleFa}
            className="aspect-[4/3] w-full object-cover"
          />
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock (centered with inline transform, zero class conflict!) */}
      <div
        className="fixed bottom-4 z-20 flex flex-col items-center transition-transform duration-300"
        style={{
          left: '50%',
          width: 'min(1160px, 96vw)',
          transform: dockOpen ? 'translate(-50%, 0)' : 'translate(-50%, calc(100% - 34px))',
        }}
      >
        <button
          type="button"
          onClick={() => setDockOpen((prev) => !prev)}
          aria-expanded={dockOpen}
          className="mb-1.5 inline-flex items-center gap-1.5 rounded-t-xl border border-b-0 border-[#ffffff1f] px-3.5 py-1 text-[11px] font-medium text-[#d8e2f0] transition-colors hover:text-[#f2b705]"
          style={{ backgroundColor: 'rgba(15, 21, 32, 0.92)' }}
        >
          {dockOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>بستن کنترل‌ها</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>نمایش کنترل‌ها</span>
            </>
          )}
        </button>

        <div
          className="flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2.5 rounded-2xl border border-[#ffffff1f] px-4 py-2.5 shadow-2xl"
          style={{ backgroundColor: 'rgba(15, 21, 32, 0.94)' }}
        >
          {/* Camera presets */}
          <div className="flex flex-wrap items-center gap-1">
            {DEFAULT_CAMERA_PRESETS.map((preset) => {
              const active = activePreset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handlePresetClick(preset.key)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[#f2b705] text-[#11151d]'
                      : 'bg-[#1c2536] text-[#c7d3e3] hover:bg-[#273349] hover:text-[#eef2f7]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Exploded View Slider */}
          <div className="flex items-center gap-2">
            <label
              htmlFor="explode-slider"
              className="whitespace-nowrap text-[11px] text-[#9fb0c7]"
            >
              تفکیک قطعات
            </label>
            <input
              id="explode-slider"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={explode}
              onChange={(e) => handleExplodeChange(parseFloat(e.target.value))}
              className="h-1.5 w-24 cursor-pointer accent-[#f2b705]"
            />
          </div>

          {/* Paint Swatches */}
          <div className="flex items-center gap-1" role="group" aria-label="رنگ بدنه">
            {swatches.map((swatch) => {
              const selected = paintHex.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.label}
                  aria-label={swatch.label}
                  onClick={() => handlePaintChange(swatch.hex)}
                  className={`h-5 w-5 rounded-full border-2 transition-transform ${
                    selected
                      ? 'scale-110 border-[#eef2f7] ring-1 ring-[#f2b705]'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}
          </div>

          {/* Action Toggles & GLB Export */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleDriftToggle}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                driftMode
                  ? 'bg-[#f2b705] text-[#11151d]'
                  : 'bg-[#1c2536] text-[#c7d3e3] hover:bg-[#273349]'
              }`}
            >
              {driftMode ? (
                <Square className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Play className="h-3 w-3" aria-hidden="true" />
              )}
              <span>دریفت</span>
            </button>

            <button
              type="button"
              onClick={handleLightsToggle}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                lightsOn
                  ? 'bg-[#f2b705]/20 text-[#f2b705]'
                  : 'bg-[#1c2536] text-[#9fb0c7] hover:bg-[#273349]'
              }`}
            >
              <Lightbulb className="h-3 w-3" aria-hidden="true" />
              <span>چراغ</span>
            </button>

            <button
              type="button"
              onClick={handleWireframeToggle}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                wireframe
                  ? 'bg-[#f2b705]/20 text-[#f2b705]'
                  : 'bg-[#1c2536] text-[#9fb0c7] hover:bg-[#273349]'
              }`}
            >
              <Grid3X3 className="h-3 w-3" aria-hidden="true" />
              <span>مش</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => apiRef.current?.exportGlb()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#f2b705] px-3 py-1.5 text-[11px] font-semibold text-[#11151d] transition-colors hover:bg-[#ffca28] disabled:opacity-60"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              <span dir="ltr" style={{ fontFamily: 'var(--font-latin)' }}>
                {exporting ? '...' : '.GLB'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
