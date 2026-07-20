"use client";

import { useEffect, useRef, useState } from "react";
import { cloudFragmentShader } from "./cloud-fragment-shader";
import { cloudShadowMapFragmentShader } from "./cloud-shadow-map-fragment-shader";
import { surfaceCloudCompositeFragmentShader } from "./surface-cloud-composite-fragment-shader";

type CesiumModule = typeof import("cesium");
type BackgroundMode = "cesium" | "google";
type CameraPreset = "near" | "tokyo" | "horizon" | "shadow" | "orbit";
type ClockLinkMode = "clock" | "fixed";

type CloudSettings = {
  enabled: boolean;
  coverage: number;
  density: number;
  baseAltitude: number;
  thickness: number;
  cloudScaleKm: number;
  windSpeed: number;
  windMode: ClockLinkMode;
  shapeEvolution: number;
  timeScale: number;
  timePaused: boolean;
  shadowStrength: number;
  shadowContrast: number;
  nearShadowDetail: number;
  sunMode: ClockLinkMode;
  sunAzimuth: number;
  sunElevation: number;
  shadowDebug: boolean;
  raySteps: number;
  selfShadowSteps: number;
  selfShadowStrength: number;
  multipleScattering: number;
};

type RuntimeState = {
  kind: "idle" | "loading" | "ready" | "warning" | "error";
  message: string;
};

type CameraStatus = {
  longitudeDegrees: number;
  latitudeDegrees: number;
  heightMeters: number;
  headingDegrees: number;
  pitchDegrees: number;
  rollDegrees: number;
  verticalFovDegrees: number | null;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
};

type CopyFeedback = "idle" | "copied" | "error";

const STORAGE_KEY = "cesium-volumetric-clouds.credentials.v1";
const ENV_ION_TOKEN = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim() ?? "";
const ENV_GOOGLE_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? "";
const SIMULATION_EPOCH_MS = Date.UTC(2026, 6, 14, 3, 0, 0);
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

type Credentials = {
  ionToken: string;
  googleKey: string;
};

function readInitialCredentials(): Credentials {
  const fallback = { ionToken: ENV_ION_TOKEN, googleKey: ENV_GOOGLE_KEY };
  if (typeof window === "undefined") {
    return fallback;
  }

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      return fallback;
    }
    const parsed = JSON.parse(saved) as Partial<Credentials>;
    return {
      ionToken: ENV_ION_TOKEN || parsed.ionToken?.trim() || "",
      googleKey: ENV_GOOGLE_KEY || parsed.googleKey?.trim() || "",
    };
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return fallback;
  }
}

const DEFAULT_SETTINGS: CloudSettings = {
  enabled: true,
  coverage: 0.82,
  density: 1.12,
  baseAltitude: 1400,
  thickness: 6800,
  cloudScaleKm: 45,
  windSpeed: 28,
  windMode: "clock",
  shapeEvolution: 0.6,
  timeScale: 1,
  timePaused: false,
  shadowStrength: 0.34,
  shadowContrast: 0.8,
  nearShadowDetail: 0.85,
  sunMode: "fixed",
  sunAzimuth: 210,
  sunElevation: 50,
  shadowDebug: false,
  raySteps: 48,
  selfShadowSteps: 5,
  selfShadowStrength: 0.75,
  multipleScattering: 0.35,
};

const QUALITY_OPTIONS = [
  { value: 24, selfShadowSteps: 2, label: "Low · 24 view / 2 light" },
  { value: 48, selfShadowSteps: 5, label: "Balanced · 48 view / 5 light" },
  { value: 72, selfShadowSteps: 8, label: "High · 72 view / 8 light" },
];

function formatAltitude(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)} km` : `${value} m`;
}

function formatSimulationTimestamp(timestampMs: number) {
  const date = new Date(timestampMs + JST_OFFSET_MS);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const seconds = String(date.getUTCSeconds()).padStart(2, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds} JST`;
}

function roundForDebug(value: number, fractionDigits: number) {
  const factor = 10 ** fractionDigits;
  return Math.round(value * factor) / factor;
}

function normalizeHeadingDegrees(value: number) {
  const normalized = ((value % 360) + 360) % 360;
  return Math.abs(normalized - 360) < 0.000001 || normalized < 0.000001
    ? 0
    : normalized;
}

function normalizeSignedDegrees(value: number) {
  const normalized = ((value + 180) % 360 + 360) % 360 - 180;
  return Math.abs(normalized) < 0.000001 ? 0 : normalized;
}

function readCameraStatus(
  viewer: import("cesium").Viewer,
  Cesium: CesiumModule,
): CameraStatus {
  const position = viewer.camera.positionCartographic;
  const frustum = viewer.camera.frustum as typeof viewer.camera.frustum & {
    fov?: number;
  };
  return {
    longitudeDegrees: Cesium.Math.toDegrees(position.longitude),
    latitudeDegrees: Cesium.Math.toDegrees(position.latitude),
    heightMeters: position.height,
    headingDegrees: normalizeHeadingDegrees(
      Cesium.Math.toDegrees(viewer.camera.heading),
    ),
    pitchDegrees: normalizeSignedDegrees(
      Cesium.Math.toDegrees(viewer.camera.pitch),
    ),
    rollDegrees: normalizeSignedDegrees(
      Cesium.Math.toDegrees(viewer.camera.roll),
    ),
    verticalFovDegrees:
      typeof frustum.fov === "number"
        ? Cesium.Math.toDegrees(frustum.fov)
        : null,
    viewportWidth: viewer.canvas.clientWidth,
    viewportHeight: viewer.canvas.clientHeight,
    devicePixelRatio: window.devicePixelRatio,
  };
}

async function writeClipboardText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textArea = document.createElement("textarea");
  textArea.value = text;
  textArea.style.position = "fixed";
  textArea.style.opacity = "0";
  document.body.appendChild(textArea);
  textArea.select();
  const copied = document.execCommand("copy");
  textArea.remove();
  if (!copied) {
    throw new Error("Clipboard copy failed");
  }
}

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="range-control">
      <span className="range-control__heading">
        <span>{label}</span>
        <output>{displayValue}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

export function CesiumCloudLab() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<import("cesium").Viewer | null>(null);
  const cesiumRef = useRef<CesiumModule | null>(null);
  const simulationClockRef = useRef<HTMLTimeElement>(null);
  const credentialsDialogRef = useRef<HTMLElement>(null);
  const credentialsTriggerRef = useRef<HTMLButtonElement>(null);
  const credentialsInitialFocusRef = useRef<HTMLInputElement>(null);
  const credentialsPreviousFocusRef = useRef<HTMLElement | null>(null);
  const resetSimulationRef = useRef<() => void>(() => {});
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const simulationRuntimeRef = useRef({
    elapsedSeconds: 0,
    timestampMs: SIMULATION_EPOCH_MS,
    windDistanceMeters: 0,
  });
  const settingsRef = useRef(DEFAULT_SETTINGS);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback>("idle");
  const [backgroundMode, setBackgroundMode] = useState<BackgroundMode>("google");
  const [credentials, setCredentials] = useState(readInitialCredentials);
  const [draftCredentials, setDraftCredentials] = useState(readInitialCredentials);
  const [credentialsOpen, setCredentialsOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [runtime, setRuntime] = useState<RuntimeState>({
    kind: "idle",
    message: "Preparing renderer",
  });
  const [rendererPrepared, setRendererPrepared] = useState(false);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(
    () => () => {
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!credentialsOpen) {
      return;
    }

    const dialog = credentialsDialogRef.current;
    if (!dialog) {
      return;
    }

    const activeElement = document.activeElement;
    const fallbackFocus = credentialsTriggerRef.current;
    credentialsPreviousFocusRef.current =
      activeElement instanceof HTMLElement && activeElement !== document.body
        ? activeElement
        : fallbackFocus;

    const getFocusableElements = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (element) =>
          !element.hasAttribute("hidden") &&
          element.getAttribute("aria-hidden") !== "true",
      );

    const focusFrame = window.requestAnimationFrame(() => {
      credentialsInitialFocusRef.current?.focus();
    });

    const handleDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setCredentialsOpen(false);
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const focusableElements = getFocusableElements();
      if (focusableElements.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const currentIndex = focusableElements.indexOf(
        document.activeElement as HTMLElement,
      );
      const lastIndex = focusableElements.length - 1;
      if (event.shiftKey && currentIndex <= 0) {
        event.preventDefault();
        focusableElements[lastIndex].focus();
      } else if (!event.shiftKey && (currentIndex < 0 || currentIndex === lastIndex)) {
        event.preventDefault();
        focusableElements[0].focus();
      }
    };

    document.addEventListener("keydown", handleDialogKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleDialogKeyDown);
      const previousFocus = credentialsPreviousFocusRef.current;
      credentialsPreviousFocusRef.current = null;
      if (previousFocus?.isConnected) {
        previousFocus.focus();
      } else {
        fallbackFocus?.focus();
      }
    };
  }, [credentialsOpen]);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    let cancelled = false;
    let localViewer: import("cesium").Viewer | null = null;
    let removeCameraMoveEndListener: (() => void) | null = null;
    let removePreparationPostRenderListener: (() => void) | null = null;
    let preparationRevealTimer: number | null = null;
    let cameraStatusUpdater: (() => void) | null = null;
    const preparationStartedAt = performance.now();
    let simulationTime = 0;
    let simulationTimestampMs = SIMULATION_EPOCH_MS;
    let windDistanceMeters = 0;
    let previousFrameTime = performance.now();
    let displayedSimulationSecond = Number.NaN;

    const syncSimulationRuntime = () => {
      simulationRuntimeRef.current.elapsedSeconds = simulationTime;
      simulationRuntimeRef.current.timestampMs = simulationTimestampMs;
      simulationRuntimeRef.current.windDistanceMeters = windDistanceMeters;
    };
    syncSimulationRuntime();

    const updateSimulationClockDisplay = () => {
      const simulationSecond = Math.floor(simulationTimestampMs / 1000);
      if (simulationSecond === displayedSimulationSecond) {
        return;
      }
      const clock = simulationClockRef.current;
      if (!clock) {
        return;
      }
      displayedSimulationSecond = simulationSecond;
      clock.dateTime = new Date(simulationTimestampMs).toISOString();
      clock.textContent = formatSimulationTimestamp(simulationTimestampMs);
    };

    const resetSimulation = () => {
      simulationTime = 0;
      simulationTimestampMs = SIMULATION_EPOCH_MS;
      windDistanceMeters = 0;
      previousFrameTime = performance.now();
      syncSimulationRuntime();
      updateSimulationClockDisplay();
      setCopyFeedback("idle");
    };
    resetSimulationRef.current = resetSimulation;

    const revealAfterStableFrames = (viewer: import("cesium").Viewer) => {
      const stableFrameTarget = 4;
      const minimumPreparationMs = 600;
      let renderedFrames = 0;

      removePreparationPostRenderListener?.();
      removePreparationPostRenderListener = viewer.scene.postRender.addEventListener(
        () => {
          if (cancelled || viewer.isDestroyed()) {
            return;
          }
          renderedFrames += 1;
          if (renderedFrames < stableFrameTarget) {
            return;
          }

          removePreparationPostRenderListener?.();
          removePreparationPostRenderListener = null;
          const remainingPreparationMs = Math.max(
            0,
            minimumPreparationMs - (performance.now() - preparationStartedAt),
          );
          preparationRevealTimer = window.setTimeout(() => {
            preparationRevealTimer = null;
            if (!cancelled && !viewer.isDestroyed()) {
              setRendererPrepared(true);
            }
          }, remainingPreparationMs);
        },
      );
      viewer.scene.requestRender();
    };

    async function initialize() {
      try {
        setRendererPrepared(false);
        setRuntime({ kind: "loading", message: "Loading Cesium scene" });
        window.CESIUM_BASE_URL = "/cesium/";
        const Cesium = await import("cesium");
        if (cancelled || !containerRef.current) {
          return;
        }

        cesiumRef.current = Cesium;
        if (credentials.ionToken) {
          Cesium.Ion.defaultAccessToken = credentials.ionToken;
        }

        const viewer = new Cesium.Viewer(containerRef.current, {
          animation: false,
          baseLayer: false,
          baseLayerPicker: false,
          fullscreenButton: false,
          geocoder:
            backgroundMode === "google" && credentials.ionToken
              ? Cesium.IonGeocodeProviderType.GOOGLE
              : false,
          homeButton: false,
          infoBox: false,
          navigationHelpButton: false,
          sceneModePicker: false,
          selectionIndicator: false,
          timeline: false,
          terrainProvider: new Cesium.EllipsoidTerrainProvider(),
        });
        localViewer = viewer;
        viewerRef.current = viewer;

        viewer.scene.globe.depthTestAgainstTerrain = true;
        viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#09131a");
        viewer.scene.highDynamicRange = true;
        viewer.scene.postProcessStages.fxaa.enabled = true;
        viewer.scene.screenSpaceCameraController.minimumZoomDistance = 40;
        viewer.scene.screenSpaceCameraController.maximumZoomDistance = 9_000_000;
        if (viewer.scene.skyAtmosphere) {
          viewer.scene.skyAtmosphere.atmosphereLightIntensity = 18;
        }
        viewer.scene.atmosphere.dynamicLighting =
          Cesium.DynamicAtmosphereLightingType.SUNLIGHT;
        viewer.clock.currentTime = Cesium.JulianDate.fromIso8601(
          "2026-07-14T03:00:00Z",
        );
        viewer.clock.shouldAnimate = false;

        const earthEllipsoid = Cesium.Ellipsoid.WGS84;
        const earthRadii = earthEllipsoid.radii;
        const meanEarthRadius =
          (earthRadii.x + earthRadii.y + earthRadii.z) / 3;
        const inverseEarthRadii = new Cesium.Cartesian3(
          1 / earthRadii.x,
          1 / earthRadii.y,
          1 / earthRadii.z,
        );
        const inverseInnerRadii = new Cesium.Cartesian3();
        const inverseOuterRadii = new Cesium.Cartesian3();
        const shadowMapOrigin = new Cesium.Cartesian3();
        const shadowMapEast = new Cesium.Cartesian3();
        const shadowMapNorth = new Cesium.Cartesian3();
        const shadowMapUp = new Cesium.Cartesian3();
        const shadowMapCartographic = new Cesium.Cartographic();
        const nearBeerMapExtent = 6_000;
        let localBeerMapExtent = 32_000;
        let globalBeerMapExtent = 220_000;
        const beerRayLength = 720_000;
        const beerMapOrigin = new Cesium.Cartesian3();
        const beerMapRight = new Cesium.Cartesian3();
        const beerMapUp = new Cesium.Cartesian3();
        const beerRayDirection = new Cesium.Cartesian3();
        const activeSunDirection = new Cesium.Cartesian3(0, 0, 1);
        const inertialSunPosition = new Cesium.Cartesian3();
        const sunFixedMatrix = new Cesium.Matrix3();
        const beerBasisScratch = new Cesium.Cartesian3();
        const manualSunDirection = new Cesium.Cartesian3(0, 0, 1);
        const manualLightDirection = new Cesium.Cartesian3(0, 0, -1);
        const sunDirectionScratch = new Cesium.Cartesian3();
        const sunLight = new Cesium.SunLight({ intensity: 2 });
        const manualLight = new Cesium.DirectionalLight({
          direction: manualLightDirection,
          intensity: 2,
        });
        let appliedSunMode: ClockLinkMode | null = null;

        const updateInverseRadii = (
          result: import("cesium").Cartesian3,
          altitude: number,
        ) => {
          result.x = 1 / (earthRadii.x + altitude);
          result.y = 1 / (earthRadii.y + altitude);
          result.z = 1 / (earthRadii.z + altitude);
          return result;
        };

        const updateShadowMapFrame = () => {
          const cartographic = earthEllipsoid.cartesianToCartographic(
            viewer.camera.positionWC,
            shadowMapCartographic,
          );
          if (!cartographic) {
            return;
          }

          Cesium.Cartesian3.fromRadians(
            cartographic.longitude,
            cartographic.latitude,
            0,
            earthEllipsoid,
            shadowMapOrigin,
          );
          earthEllipsoid.geodeticSurfaceNormalCartographic(
            cartographic,
            shadowMapUp,
          );
          shadowMapEast.x = -Math.sin(cartographic.longitude);
          shadowMapEast.y = Math.cos(cartographic.longitude);
          shadowMapEast.z = 0;
          Cesium.Cartesian3.cross(shadowMapUp, shadowMapEast, shadowMapNorth);
          Cesium.Cartesian3.normalize(shadowMapNorth, shadowMapNorth);
        };

        const updateSunLighting = () => {
          const { sunMode, sunAzimuth, sunElevation } = settingsRef.current;
          if (sunMode === "clock") {
            Cesium.JulianDate.fromDate(
              new Date(simulationTimestampMs),
              viewer.clock.currentTime,
            );
            if (appliedSunMode !== "clock") {
              viewer.scene.light = sunLight;
              viewer.scene.atmosphere.dynamicLighting =
                Cesium.DynamicAtmosphereLightingType.SUNLIGHT;
              if (viewer.scene.sun) {
                viewer.scene.sun.show = true;
              }
              if (viewer.scene.moon) {
                viewer.scene.moon.show = true;
              }
            }
            Cesium.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(
              viewer.clock.currentTime,
              inertialSunPosition,
            );
            const inertialToFixed =
              Cesium.Transforms.computeIcrfToCentralBodyFixedMatrix(
                viewer.clock.currentTime,
                sunFixedMatrix,
              );
            if (inertialToFixed) {
              Cesium.Matrix3.multiplyByVector(
                inertialToFixed,
                inertialSunPosition,
                activeSunDirection,
              );
              Cesium.Cartesian3.normalize(
                activeSunDirection,
                activeSunDirection,
              );
            }
          } else {
            const azimuth = Cesium.Math.toRadians(sunAzimuth);
            const elevation = Cesium.Math.toRadians(sunElevation);
            const horizontalScale = Math.cos(elevation);
            Cesium.Cartesian3.multiplyByScalar(
              shadowMapEast,
              Math.sin(azimuth) * horizontalScale,
              manualSunDirection,
            );
            Cesium.Cartesian3.multiplyByScalar(
              shadowMapNorth,
              Math.cos(azimuth) * horizontalScale,
              sunDirectionScratch,
            );
            Cesium.Cartesian3.add(
              manualSunDirection,
              sunDirectionScratch,
              manualSunDirection,
            );
            Cesium.Cartesian3.multiplyByScalar(
              shadowMapUp,
              Math.sin(elevation),
              sunDirectionScratch,
            );
            Cesium.Cartesian3.add(
              manualSunDirection,
              sunDirectionScratch,
              manualSunDirection,
            );
            Cesium.Cartesian3.normalize(
              manualSunDirection,
              manualSunDirection,
            );
            Cesium.Cartesian3.clone(
              manualSunDirection,
              activeSunDirection,
            );
            Cesium.Cartesian3.negate(
              manualSunDirection,
              manualLight.direction,
            );
            viewer.scene.light = manualLight;
            viewer.scene.atmosphere.dynamicLighting =
              Cesium.DynamicAtmosphereLightingType.SCENE_LIGHT;
            if (viewer.scene.sun) {
              viewer.scene.sun.show = false;
            }
            if (viewer.scene.moon) {
              viewer.scene.moon.show = false;
            }
          }
          appliedSunMode = sunMode;
        };

        const updateBeerShadowMapFrame = () => {
          Cesium.Cartesian3.negate(
            activeSunDirection,
            beerRayDirection,
          );
          Cesium.Cartesian3.cross(
            activeSunDirection,
            shadowMapUp,
            beerMapRight,
          );
          if (Cesium.Cartesian3.magnitudeSquared(beerMapRight) < 0.000001) {
            Cesium.Cartesian3.clone(shadowMapEast, beerMapRight);
          } else {
            Cesium.Cartesian3.normalize(beerMapRight, beerMapRight);
          }
          Cesium.Cartesian3.cross(
            activeSunDirection,
            beerMapRight,
            beerMapUp,
          );
          Cesium.Cartesian3.normalize(beerMapUp, beerMapUp);
          Cesium.Cartesian3.multiplyByScalar(
            activeSunDirection,
            beerRayLength,
            beerBasisScratch,
          );
          Cesium.Cartesian3.add(
            shadowMapOrigin,
            beerBasisScratch,
            beerMapOrigin,
          );
        };

        const updateShadowCoverage = (frameSeconds: number) => {
          const verticalLook = Math.abs(
            Cesium.Cartesian3.dot(viewer.camera.directionWC, shadowMapUp),
          );
          const normalizedElevation = Cesium.Math.clamp(
            (verticalLook - 0.08) / 0.54,
            0,
            1,
          );
          const smoothElevation =
            normalizedElevation *
            normalizedElevation *
            (3 - 2 * normalizedElevation);
          const horizonLod = 1 - smoothElevation;
          const cameraHeight = Math.max(shadowMapCartographic.height, 0);
          const heightLod = Cesium.Math.clamp(
            Math.sqrt(cameraHeight / 120_000),
            0,
            1,
          );
          const coverageLod = Math.max(horizonLod, heightLod * 0.8);
          const targetLocalExtent = Cesium.Math.lerp(
            24_000,
            72_000,
            coverageLod,
          );
          const targetGlobalExtent = Cesium.Math.lerp(
            180_000,
            420_000,
            coverageLod,
          );
          const smoothing = 1 - Math.exp(-frameSeconds * 3.5);
          localBeerMapExtent +=
            (targetLocalExtent - localBeerMapExtent) * smoothing;
          globalBeerMapExtent +=
            (targetGlobalExtent - globalBeerMapExtent) * smoothing;
        };

        const cloudFieldUniforms = {
          u_time: () => simulationTime,
          u_coverage: () => settingsRef.current.coverage,
          u_density: () => settingsRef.current.density,
          u_baseAltitude: () => settingsRef.current.baseAltitude,
          u_thickness: () => settingsRef.current.thickness,
          u_cloudScale: () =>
            meanEarthRadius / (settingsRef.current.cloudScaleKm * 1000),
          u_windOffset: () =>
            windDistanceMeters /
            (settingsRef.current.cloudScaleKm * 1000),
          u_shapeEvolution: () => settingsRef.current.shapeEvolution,
          u_invEarthRadii: inverseEarthRadii,
          u_invInnerRadii: () =>
            updateInverseRadii(
              inverseInnerRadii,
              settingsRef.current.baseAltitude,
            ),
          u_invOuterRadii: () =>
            updateInverseRadii(
              inverseOuterRadii,
              settingsRef.current.baseAltitude + settingsRef.current.thickness,
            ),
          u_meanEarthRadius: meanEarthRadius,
        };

        const sceneContext = (
          viewer.scene as typeof viewer.scene & {
            context: {
              colorBufferFloat: boolean;
              colorBufferHalfFloat: boolean;
              floatingPointTexture: boolean;
              halfFloatingPointTexture: boolean;
            };
          }
        ).context;
        const beerMapPixelDatatype =
          sceneContext.colorBufferFloat && sceneContext.floatingPointTexture
            ? Cesium.PixelDatatype.FLOAT
            : sceneContext.colorBufferHalfFloat &&
                sceneContext.halfFloatingPointTexture
              ? Cesium.PixelDatatype.HALF_FLOAT
              : Cesium.PixelDatatype.UNSIGNED_BYTE;
        const beerMapUniforms = {
          ...cloudFieldUniforms,
          u_beerMapOrigin: beerMapOrigin,
          u_beerMapRight: beerMapRight,
          u_beerMapUp: beerMapUp,
          u_beerRayDirection: beerRayDirection,
          u_beerRayLength: beerRayLength,
          u_shadowDetailFrequency: () =>
            settingsRef.current.cloudScaleKm / 1.2,
        };

        const globalBeerShadowStage = new Cesium.PostProcessStage({
          name: "cesium-volumetric-clouds-global-beer-shadow-map",
          fragmentShader: cloudShadowMapFragmentShader,
          textureScale: 0.18,
          forcePowerOfTwo: true,
          sampleMode: Cesium.PostProcessStageSampleMode.LINEAR,
          pixelDatatype: beerMapPixelDatatype,
          uniforms: {
            ...beerMapUniforms,
            u_beerMapExtent: () => globalBeerMapExtent,
            u_shadowDetailStrength: 0,
          },
        });

        const localBeerShadowStage = new Cesium.PostProcessStage({
          name: "cesium-volumetric-clouds-local-beer-shadow-map",
          fragmentShader: cloudShadowMapFragmentShader,
          textureScale: 0.36,
          forcePowerOfTwo: true,
          sampleMode: Cesium.PostProcessStageSampleMode.LINEAR,
          pixelDatatype: beerMapPixelDatatype,
          uniforms: {
            ...beerMapUniforms,
            u_beerMapExtent: () => localBeerMapExtent,
            u_shadowDetailStrength: 0,
          },
        });

        const nearBeerShadowStage = new Cesium.PostProcessStage({
          name: "cesium-volumetric-clouds-near-beer-shadow-map",
          fragmentShader: cloudShadowMapFragmentShader,
          textureScale: 0.45,
          forcePowerOfTwo: true,
          sampleMode: Cesium.PostProcessStageSampleMode.LINEAR,
          pixelDatatype: beerMapPixelDatatype,
          uniforms: {
            ...beerMapUniforms,
            u_beerMapExtent: nearBeerMapExtent,
            u_shadowDetailStrength: () =>
              settingsRef.current.nearShadowDetail,
          },
        });

        const cloudVolumeStage = new Cesium.PostProcessStage({
          name: "cesium-volumetric-clouds-volume",
          fragmentShader: cloudFragmentShader,
          textureScale: 0.4,
          sampleMode: Cesium.PostProcessStageSampleMode.LINEAR,
          uniforms: {
            ...cloudFieldUniforms,
            u_useManualSun: () =>
              settingsRef.current.sunMode === "fixed" ? 1 : 0,
            u_manualSunDirection: manualSunDirection,
            u_stepCount: () => settingsRef.current.raySteps,
            u_selfShadowSteps: () => settingsRef.current.selfShadowSteps,
            u_selfShadowStrength: () =>
              settingsRef.current.selfShadowStrength,
            u_multipleScattering: () =>
              settingsRef.current.multipleScattering,
            u_cameraPosition: () => viewer.camera.positionWC,
            u_cameraDirection: () => viewer.camera.directionWC,
            u_cameraRight: () => viewer.camera.rightWC,
            u_cameraUp: () => viewer.camera.upWC,
          },
        });

        const surfaceCloudCompositeStage = new Cesium.PostProcessStage({
          name: "cesium-volumetric-clouds-surface-composite",
          fragmentShader: surfaceCloudCompositeFragmentShader,
          textureScale: 1.0,
          sampleMode: Cesium.PostProcessStageSampleMode.LINEAR,
          uniforms: {
            u_cloudVolumeTexture: cloudVolumeStage.name,
            u_nearBeerShadowMap: nearBeerShadowStage.name,
            u_localBeerShadowMap: localBeerShadowStage.name,
            u_globalBeerShadowMap: globalBeerShadowStage.name,
            u_shadowStrength: () => settingsRef.current.shadowStrength,
            u_shadowContrast: () => settingsRef.current.shadowContrast,
            u_nearShadowDetail: () =>
              settingsRef.current.nearShadowDetail,
            u_baseAltitude: () => settingsRef.current.baseAltitude,
            u_meanEarthRadius: meanEarthRadius,
            u_shadowDebug: () => (settingsRef.current.shadowDebug ? 1 : 0),
            u_useManualSun: () =>
              settingsRef.current.sunMode === "fixed" ? 1 : 0,
            u_manualSunDirection: manualSunDirection,
            u_invEarthRadii: inverseEarthRadii,
            u_beerMapOrigin: beerMapOrigin,
            u_beerMapRight: beerMapRight,
            u_beerMapUp: beerMapUp,
            u_beerRayDirection: beerRayDirection,
            u_beerRayLength: beerRayLength,
            u_nearBeerMapExtent: nearBeerMapExtent,
            u_localBeerMapExtent: () => localBeerMapExtent,
            u_globalBeerMapExtent: () => globalBeerMapExtent,
            u_cameraPosition: () => viewer.camera.positionWC,
            u_cameraDirection: () => viewer.camera.directionWC,
            u_cameraRight: () => viewer.camera.rightWC,
            u_cameraUp: () => viewer.camera.upWC,
          },
        });
        const cloudComposite = new Cesium.PostProcessStageComposite({
          name: "cesium-volumetric-clouds-with-beer-shadow-maps",
          stages: [
            globalBeerShadowStage,
            localBeerShadowStage,
            nearBeerShadowStage,
            cloudVolumeStage,
            surfaceCloudCompositeStage,
          ],
          inputPreviousStageTexture: false,
        });
        cloudComposite.enabled = settingsRef.current.enabled;
        viewer.scene.postProcessStages.add(cloudComposite);
        viewer.scene.preRender.addEventListener(() => {
          const frameTime = performance.now();
          const frameSeconds = Math.min(
            Math.max((frameTime - previousFrameTime) / 1000, 0),
            0.1,
          );
          const simulationFrameSeconds = settingsRef.current.timePaused
            ? 0
            : frameSeconds * settingsRef.current.timeScale;
          simulationTime += simulationFrameSeconds;
          simulationTimestampMs += simulationFrameSeconds * 1000;
          if (settingsRef.current.windMode === "clock") {
            windDistanceMeters +=
              settingsRef.current.windSpeed * simulationFrameSeconds;
          }
          syncSimulationRuntime();
          previousFrameTime = frameTime;
          updateSimulationClockDisplay();
          updateShadowMapFrame();
          updateSunLighting();
          updateShadowCoverage(frameSeconds);
          updateBeerShadowMapFrame();
          cloudComposite.enabled = settingsRef.current.enabled;
        });

        viewer.camera.setView({
          destination: Cesium.Cartesian3.fromDegrees(139.7398, 35.6548, 720),
          orientation: {
            heading: Cesium.Math.toRadians(52),
            pitch: Cesium.Math.toRadians(-24),
            roll: 0,
          },
        });
        cameraStatusUpdater = () => {
          if (cancelled || viewer.isDestroyed()) {
            return;
          }
          setCameraStatus(readCameraStatus(viewer, Cesium));
          setCopyFeedback("idle");
        };
        removeCameraMoveEndListener = viewer.camera.moveEnd.addEventListener(
          cameraStatusUpdater,
        );
        window.addEventListener("resize", cameraStatusUpdater);
        cameraStatusUpdater();

        if (!credentials.ionToken) {
          setRuntime({
            kind: "warning",
            message: "Add a Cesium ion token to load terrain and buildings",
          });
          setCredentialsOpen(true);
          revealAfterStableFrames(viewer);
          return;
        }

        if (backgroundMode === "cesium") {
          viewer.scene.globe.show = true;
          const [terrain, imagery, buildings] = await Promise.all([
            Cesium.createWorldTerrainAsync(),
            Cesium.createWorldImageryAsync({
              style: Cesium.IonWorldImageryStyle.AERIAL_WITH_LABELS,
            }),
            Cesium.createOsmBuildingsAsync(),
          ]);
          if (cancelled || viewer.isDestroyed()) {
            buildings.destroy();
            return;
          }
          viewer.terrainProvider = terrain;
          viewer.imageryLayers.addImageryProvider(imagery);
          viewer.scene.primitives.add(buildings);
        } else {
          viewer.scene.globe.show = false;
          const googleOptions = credentials.googleKey
            ? {
                key: credentials.googleKey,
                onlyUsingWithGoogleGeocoder: true as const,
              }
            : { onlyUsingWithGoogleGeocoder: true as const };
          const tileset = await Cesium.createGooglePhotorealistic3DTileset(
            googleOptions,
            {
              cacheBytes: 512 * 1024 * 1024,
              maximumCacheOverflowBytes: 256 * 1024 * 1024,
              maximumScreenSpaceError: 12,
              showCreditsOnScreen: true,
            },
          );
          if (cancelled || viewer.isDestroyed()) {
            tileset.destroy();
            return;
          }
          viewer.scene.primitives.add(tileset);
        }

        if (!cancelled) {
          setRuntime({
            kind: "ready",
            message:
              backgroundMode === "cesium"
                ? "World Terrain + OSM Buildings · depth active"
                : "Google 3D Tiles · depth active",
          });
          revealAfterStableFrames(viewer);
        }
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : String(error);
          setRuntime({ kind: "error", message });
          setRendererPrepared(true);
        }
      }
    }

    void initialize();
    return () => {
      cancelled = true;
      if (resetSimulationRef.current === resetSimulation) {
        resetSimulationRef.current = () => {};
      }
      removeCameraMoveEndListener?.();
      removePreparationPostRenderListener?.();
      if (preparationRevealTimer !== null) {
        window.clearTimeout(preparationRevealTimer);
      }
      if (cameraStatusUpdater) {
        window.removeEventListener("resize", cameraStatusUpdater);
      }
      if (localViewer && !localViewer.isDestroyed()) {
        localViewer.destroy();
      }
      if (viewerRef.current === localViewer) {
        viewerRef.current = null;
      }
    };
  }, [backgroundMode, credentials]);

  const updateSetting = <Key extends keyof CloudSettings>(
    key: Key,
    value: CloudSettings[Key],
  ) => {
    setCopyFeedback("idle");
    setSettings((current) => {
      const next = { ...current, [key]: value };
      settingsRef.current = next;
      return next;
    });
  };

  const updateQuality = (raySteps: number) => {
    const option = QUALITY_OPTIONS.find((candidate) => candidate.value === raySteps);
    if (!option) {
      return;
    }
    setCopyFeedback("idle");
    setSettings((current) => {
      const next = {
        ...current,
        raySteps: option.value,
        selfShadowSteps: option.selfShadowSteps,
      };
      settingsRef.current = next;
      return next;
    });
  };

  const copyDebugState = async () => {
    const viewer = viewerRef.current;
    const Cesium = cesiumRef.current;
    if (!viewer || !Cesium || viewer.isDestroyed()) {
      setCopyFeedback("error");
      return;
    }

    const currentCamera = readCameraStatus(viewer, Cesium);
    const simulationRuntime = simulationRuntimeRef.current;
    setCameraStatus(currentCamera);

    const debugState = {
      schema: "cesium-volumetric-cloud-lab/debug-state@1",
      sceneSource: backgroundMode,
      camera: {
        destinationDegrees: {
          longitude: roundForDebug(currentCamera.longitudeDegrees, 8),
          latitude: roundForDebug(currentCamera.latitudeDegrees, 8),
          heightMeters: roundForDebug(currentCamera.heightMeters, 2),
        },
        orientationDegrees: {
          heading: roundForDebug(currentCamera.headingDegrees, 3),
          pitch: roundForDebug(currentCamera.pitchDegrees, 3),
          roll: roundForDebug(currentCamera.rollDegrees, 3),
        },
        verticalFovDegrees:
          currentCamera.verticalFovDegrees === null
            ? null
            : roundForDebug(currentCamera.verticalFovDegrees, 3),
        positionEcefMeters: {
          x: roundForDebug(viewer.camera.positionWC.x, 3),
          y: roundForDebug(viewer.camera.positionWC.y, 3),
          z: roundForDebug(viewer.camera.positionWC.z, 3),
        },
        directionWorld: {
          x: roundForDebug(viewer.camera.directionWC.x, 8),
          y: roundForDebug(viewer.camera.directionWC.y, 8),
          z: roundForDebug(viewer.camera.directionWC.z, 8),
        },
        upWorld: {
          x: roundForDebug(viewer.camera.upWC.x, 8),
          y: roundForDebug(viewer.camera.upWC.y, 8),
          z: roundForDebug(viewer.camera.upWC.z, 8),
        },
      },
      viewport: {
        width: currentCamera.viewportWidth,
        height: currentCamera.viewportHeight,
        devicePixelRatio: roundForDebug(currentCamera.devicePixelRatio, 2),
      },
      simulation: {
        timestampUtc: new Date(simulationRuntime.timestampMs).toISOString(),
        timestampJst: formatSimulationTimestamp(simulationRuntime.timestampMs),
        elapsedSeconds: roundForDebug(simulationRuntime.elapsedSeconds, 3),
        windDistanceMeters: roundForDebug(
          simulationRuntime.windDistanceMeters,
          3,
        ),
      },
      settings: settingsRef.current,
    };

    try {
      await writeClipboardText(JSON.stringify(debugState, null, 2));
      setCopyFeedback("copied");
    } catch {
      setCopyFeedback("error");
    }
    if (copyFeedbackTimerRef.current !== null) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }
    copyFeedbackTimerRef.current = window.setTimeout(() => {
      setCopyFeedback("idle");
      copyFeedbackTimerRef.current = null;
    }, 1800);
  };

  const saveCredentials = () => {
    const nextIonToken = draftCredentials.ionToken.trim();
    const nextGoogleKey = draftCredentials.googleKey.trim();
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ionToken: nextIonToken, googleKey: nextGoogleKey }),
    );
    setRendererPrepared(false);
    setCredentials({ ionToken: nextIonToken, googleKey: nextGoogleKey });
    setCredentialsOpen(false);
  };

  const clearSavedCredentials = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    const fallback = { ionToken: ENV_ION_TOKEN, googleKey: ENV_GOOGLE_KEY };
    setDraftCredentials(fallback);
    setRendererPrepared(false);
    setCredentials(fallback);
  };

  const selectBackgroundMode = (mode: BackgroundMode) => {
    if (mode === backgroundMode) {
      return;
    }
    setRendererPrepared(false);
    setBackgroundMode(mode);
  };

  const flyTo = (preset: CameraPreset) => {
    const viewer = viewerRef.current;
    const Cesium = cesiumRef.current;
    if (!viewer || !Cesium || viewer.isDestroyed()) {
      return;
    }

    const presets = {
      near: {
        destination: Cesium.Cartesian3.fromDegrees(139.7398, 35.6548, 720),
        heading: 52,
        pitch: -24,
      },
      tokyo: {
        destination: Cesium.Cartesian3.fromDegrees(139.7454, 35.6586, 28_000),
        heading: 24,
        pitch: -48,
      },
      horizon: {
        destination: Cesium.Cartesian3.fromDegrees(
          139.72,
          35.66,
          Math.max(
            100,
            settingsRef.current.baseAltitude -
              Math.min(600, settingsRef.current.thickness * 0.15),
          ),
        ),
        heading: 135,
        pitch: 2,
      },
      shadow: {
        destination: Cesium.Cartesian3.fromDegrees(139.7454, 35.6586, 52_000),
        heading: 24,
        pitch: -72,
      },
      orbit: {
        destination: Cesium.Cartesian3.fromDegrees(139.75, 35.68, 850_000),
        heading: 0,
        pitch: -90,
      },
    } satisfies Record<
      CameraPreset,
      { destination: import("cesium").Cartesian3; heading: number; pitch: number }
    >;
    const target = presets[preset];
    viewer.camera.flyTo({
      destination: target.destination,
      orientation: {
        heading: Cesium.Math.toRadians(target.heading),
        pitch: Cesium.Math.toRadians(target.pitch),
        roll: 0,
      },
      duration: 1.3,
    });
  };

  return (
    <main className="cloud-lab" aria-busy={!rendererPrepared}>
      <div ref={containerRef} className="cesium-viewport" aria-label="Cesium globe" />
      <div className="viewport-vignette" aria-hidden="true" />
      <div
        className={`renderer-preparation${rendererPrepared ? " is-complete" : ""}`}
        role="status"
        aria-live="polite"
        aria-hidden={rendererPrepared}
      >
        <div className="renderer-preparation__content">
          <span className="renderer-preparation__kicker">ATMOS / PREP</span>
          <span className="renderer-preparation__spinner" aria-hidden="true" />
          <strong>Preparing volumetric renderer</strong>
          <small>Stabilizing cloud and shadow passes</small>
        </div>
      </div>

      <header className="app-header">
        <div className="brand-lockup">
          <span className="brand-index">ATMOS / 01</span>
          <div>
            <h1>Volumetric Cloud Lab</h1>
            <p>Cesium depth-aware atmosphere study</p>
          </div>
        </div>
        <div className="header-actions">
          <button
            ref={credentialsTriggerRef}
            type="button"
            className="quiet-button"
            onClick={() => setCredentialsOpen(true)}
          >
            API settings
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={controlsOpen ? "Hide cloud controls" : "Show cloud controls"}
            aria-expanded={controlsOpen}
            onClick={() => setControlsOpen((open) => !open)}
          >
            {controlsOpen ? "×" : "☰"}
          </button>
        </div>
      </header>

      {controlsOpen && (
        <aside className="control-panel" aria-label="Cloud controls">
          <div className="panel-section panel-section--mode">
            <span className="section-kicker">Scene source</span>
            <div className="segmented-control" role="group" aria-label="Scene source">
              <button
                type="button"
                className={backgroundMode === "cesium" ? "is-active" : ""}
                aria-pressed={backgroundMode === "cesium"}
                onClick={() => selectBackgroundMode("cesium")}
              >
                Cesium + OSM
              </button>
              <button
                type="button"
                className={backgroundMode === "google" ? "is-active" : ""}
                aria-pressed={backgroundMode === "google"}
                onClick={() => selectBackgroundMode("google")}
              >
                Google 3D Tiles
              </button>
            </div>
          </div>

          <div className="panel-section panel-section--simulation">
            <div className="simulation-clock-header">
              <div>
                <span className="section-kicker">Simulation clock</span>
                <time
                  ref={simulationClockRef}
                  className="simulation-clock-time"
                  dateTime={new Date(SIMULATION_EPOCH_MS).toISOString()}
                >
                  {formatSimulationTimestamp(SIMULATION_EPOCH_MS)}
                </time>
              </div>
              <div className="simulation-clock-actions">
                <button
                  type="button"
                  className={settings.timePaused ? "is-active" : ""}
                  aria-pressed={settings.timePaused}
                  onClick={() => updateSetting("timePaused", !settings.timePaused)}
                >
                  {settings.timePaused ? "Resume" : "Pause"}
                </button>
                <button type="button" onClick={() => resetSimulationRef.current()}>
                  Reset
                </button>
              </div>
            </div>

            <RangeControl
              label="Time scale"
              value={settings.timeScale}
              min={1}
              max={30}
              step={1}
              displayValue={`${settings.timeScale}×${settings.timePaused ? " · paused" : ""}`}
              onChange={(value) => updateSetting("timeScale", value)}
            />

            <div className="simulation-track">
              <div className="simulation-track-heading">
                <span>Wind advection</span>
                <small>{settings.windMode === "clock" ? "Moving" : "Frozen"}</small>
              </div>
              <div
                className="segmented-control"
                role="group"
                aria-label="Wind clock behavior"
              >
                <button
                  type="button"
                  className={settings.windMode === "clock" ? "is-active" : ""}
                  aria-pressed={settings.windMode === "clock"}
                  onClick={() => updateSetting("windMode", "clock")}
                >
                  Follow clock
                </button>
                <button
                  type="button"
                  className={settings.windMode === "fixed" ? "is-active" : ""}
                  aria-pressed={settings.windMode === "fixed"}
                  onClick={() => updateSetting("windMode", "fixed")}
                >
                  Fixed
                </button>
              </div>
              <RangeControl
                label="Wind speed"
                value={settings.windSpeed}
                min={0}
                max={60}
                step={1}
                displayValue={`${settings.windSpeed} m/s`}
                onChange={(value) => updateSetting("windSpeed", value)}
              />
              <RangeControl
                label="Shape evolution"
                value={settings.shapeEvolution}
                min={0}
                max={2}
                step={0.01}
                displayValue={`${Math.round(settings.shapeEvolution * 100)}%`}
                onChange={(value) => updateSetting("shapeEvolution", value)}
              />
            </div>

            <div className="simulation-track">
              <div className="simulation-track-heading">
                <span>Sun position</span>
                <small>{settings.sunMode === "clock" ? "Astronomical" : "Fixed angles"}</small>
              </div>
              <div
                className="segmented-control"
                role="group"
                aria-label="Sun clock behavior"
              >
                <button
                  type="button"
                  className={settings.sunMode === "clock" ? "is-active" : ""}
                  aria-pressed={settings.sunMode === "clock"}
                  onClick={() => updateSetting("sunMode", "clock")}
                >
                  Follow clock
                </button>
                <button
                  type="button"
                  className={settings.sunMode === "fixed" ? "is-active" : ""}
                  aria-pressed={settings.sunMode === "fixed"}
                  onClick={() => updateSetting("sunMode", "fixed")}
                >
                  Fixed
                </button>
              </div>
              {settings.sunMode === "fixed" && (
                <>
                  <RangeControl
                    label="Sun azimuth"
                    value={settings.sunAzimuth}
                    min={0}
                    max={360}
                    step={1}
                    displayValue={`${settings.sunAzimuth}°`}
                    onChange={(value) => updateSetting("sunAzimuth", value)}
                  />
                  <RangeControl
                    label="Sun elevation"
                    value={settings.sunElevation}
                    min={5}
                    max={90}
                    step={1}
                    displayValue={`${settings.sunElevation}°`}
                    onChange={(value) => updateSetting("sunElevation", value)}
                  />
                </>
              )}
            </div>
          </div>

          <div className="panel-section">
            <div className="toggle-row">
              <div>
                <span className="section-kicker">Volume pass</span>
                <strong>Cloud layer</strong>
              </div>
              <button
                type="button"
                className={`switch ${settings.enabled ? "is-on" : ""}`}
                role="switch"
                aria-checked={settings.enabled}
                onClick={() => updateSetting("enabled", !settings.enabled)}
              >
                <span />
              </button>
            </div>

            <RangeControl
              label="Coverage"
              value={settings.coverage}
              min={0.18}
              max={0.9}
              step={0.01}
              displayValue={`${Math.round(settings.coverage * 100)}%`}
              onChange={(value) => updateSetting("coverage", value)}
            />
            <RangeControl
              label="Density"
              value={settings.density}
              min={0.35}
              max={2}
              step={0.01}
              displayValue={settings.density.toFixed(2)}
              onChange={(value) => updateSetting("density", value)}
            />
            <RangeControl
              label="Cloud base"
              value={settings.baseAltitude}
              min={500}
              max={5000}
              step={100}
              displayValue={formatAltitude(settings.baseAltitude)}
              onChange={(value) => updateSetting("baseAltitude", value)}
            />
            <RangeControl
              label="Layer depth"
              value={settings.thickness}
              min={1800}
              max={12_000}
              step={200}
              displayValue={formatAltitude(settings.thickness)}
              onChange={(value) => updateSetting("thickness", value)}
            />
            <RangeControl
              label="Formation scale"
              value={settings.cloudScaleKm}
              min={35}
              max={220}
              step={1}
              displayValue={`${settings.cloudScaleKm} km`}
              onChange={(value) => updateSetting("cloudScaleKm", value)}
            />
            <RangeControl
              label="Self-shadow strength"
              value={settings.selfShadowStrength}
              min={0}
              max={1.5}
              step={0.01}
              displayValue={`${Math.round(settings.selfShadowStrength * 100)}%`}
              onChange={(value) => updateSetting("selfShadowStrength", value)}
            />
            <RangeControl
              label="Light diffusion"
              value={settings.multipleScattering}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(settings.multipleScattering * 100)}%`}
              onChange={(value) => updateSetting("multipleScattering", value)}
            />
            <RangeControl
              label="Ground shadow"
              value={settings.shadowStrength}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(settings.shadowStrength * 100)}%`}
              onChange={(value) => updateSetting("shadowStrength", value)}
            />
            <RangeControl
              label="Shadow contrast"
              value={settings.shadowContrast}
              min={0.5}
              max={3}
              step={0.05}
              displayValue={`${settings.shadowContrast.toFixed(2)}×`}
              onChange={(value) => updateSetting("shadowContrast", value)}
            />
            <RangeControl
              label="Near shadow detail"
              value={settings.nearShadowDetail}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(settings.nearShadowDetail * 100)}%`}
              onChange={(value) => updateSetting("nearShadowDetail", value)}
            />
            <button
              type="button"
              className={`mask-button ${settings.shadowDebug ? "is-active" : ""}`}
              aria-pressed={settings.shadowDebug}
              onClick={() => updateSetting("shadowDebug", !settings.shadowDebug)}
            >
              {settings.shadowDebug ? "Exit shadow mask" : "Inspect shadow mask"}
            </button>
          </div>

          <div className="panel-section panel-grid">
            <label className="select-control">
              <span className="section-kicker">Cloud quality</span>
              <select
                value={settings.raySteps}
                onChange={(event) => updateQuality(Number(event.target.value))}
              >
                {QUALITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <span className="section-kicker">Camera</span>
              <div className="preset-row">
                <button type="button" onClick={() => flyTo("near")}>Near</button>
                <button type="button" onClick={() => flyTo("tokyo")}>City</button>
                <button type="button" onClick={() => flyTo("horizon")}>Horizon</button>
                <button type="button" onClick={() => flyTo("shadow")}>Shadow</button>
                <button type="button" onClick={() => flyTo("orbit")}>Orbit</button>
              </div>
              <div className="camera-state" aria-label="Current camera state">
                <div className="camera-state__heading">
                  <span>Camera state</span>
                  <small>AI-ready</small>
                </div>
                {cameraStatus ? (
                  <dl>
                    <div>
                      <dt>Lon / Lat</dt>
                      <dd>
                        {cameraStatus.longitudeDegrees.toFixed(6)}° /{" "}
                        {cameraStatus.latitudeDegrees.toFixed(6)}°
                      </dd>
                    </div>
                    <div>
                      <dt>Height</dt>
                      <dd>{cameraStatus.heightMeters.toFixed(1)} m</dd>
                    </div>
                    <div>
                      <dt>H / P / R</dt>
                      <dd>
                        {cameraStatus.headingDegrees.toFixed(2)}° /{" "}
                        {cameraStatus.pitchDegrees.toFixed(2)}° /{" "}
                        {cameraStatus.rollDegrees.toFixed(2)}°
                      </dd>
                    </div>
                    <div>
                      <dt>FOV / View</dt>
                      <dd>
                        {cameraStatus.verticalFovDegrees === null
                          ? "Orthographic"
                          : `${cameraStatus.verticalFovDegrees.toFixed(2)}°`}
                        {` · ${cameraStatus.viewportWidth}×${cameraStatus.viewportHeight} @${cameraStatus.devicePixelRatio.toFixed(1)}×`}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p>Initializing camera…</p>
                )}
                <button
                  type="button"
                  className={`camera-state__copy camera-state__copy--${copyFeedback}`}
                  disabled={!cameraStatus}
                  onClick={() => void copyDebugState()}
                  aria-live="polite"
                >
                  {copyFeedback === "copied"
                    ? "Copied to clipboard"
                    : copyFeedback === "error"
                      ? "Copy failed"
                      : "Copy debug state"}
                </button>
              </div>
            </div>
          </div>

          <div className="depth-note">
            <span className="depth-note__mark" />
            <p>
              Clouds stop at Cesium&apos;s opaque depth. Terrain and opaque 3D Tiles
              can occlude the volume; the same depth reconstructs approximate cloud
              shadows on visible surfaces.
            </p>
          </div>
        </aside>
      )}

      <div className={`runtime-status runtime-status--${runtime.kind}`} aria-live="polite">
        <span />
        {runtime.message}
      </div>

      <footer className="app-footer">
        <span>40% cloud volume · full-resolution shadow LOD · WGS84 shell</span>
        <a
          href="https://github.com/leoawen/volumetric_cloud_atmosphere_scattering"
          target="_blank"
          rel="noreferrer"
        >
          Inspired by leoawen&apos;s MIT cloud engine
        </a>
      </footer>

      {credentialsOpen && (
        <div className="modal-backdrop" role="presentation">
          <section
            ref={credentialsDialogRef}
            className="credentials-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="credentials-title"
            aria-describedby="credentials-description credentials-security-hint"
            tabIndex={-1}
          >
            <button
              type="button"
              className="dialog-close"
              aria-label="Close API settings"
              onClick={() => setCredentialsOpen(false)}
            >
              ×
            </button>
            <span className="dialog-eyebrow">Local browser configuration</span>
            <h2 id="credentials-title">Connect map services</h2>
            <p id="credentials-description">
              Add a Cesium ion token to load terrain, imagery, OSM Buildings, and
              the ion-hosted Google tiles endpoint. Values are stored only in this
              browser.
            </p>
            <label>
              <span>Cesium ion access token</span>
              <input
                ref={credentialsInitialFocusRef}
                type="password"
                autoComplete="off"
                value={draftCredentials.ionToken}
                placeholder="eyJhbGciOi..."
                onChange={(event) =>
                  setDraftCredentials((current) => ({
                    ...current,
                    ionToken: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              <span>Google Map Tiles API key <em>optional</em></span>
              <input
                type="password"
                autoComplete="off"
                value={draftCredentials.googleKey}
                placeholder="AIza..."
                onChange={(event) =>
                  setDraftCredentials((current) => ({
                    ...current,
                    googleKey: event.target.value,
                  }))
                }
              />
            </label>
            <p id="credentials-security-hint" className="credential-hint">
              These values are visible to this browser. For production, use an
              app-specific Cesium token limited to the required public scopes,
              assets, and allowed URLs; never use a private-scope token. Restrict a
              Google key by website, API, and quota. Local values override empty
              environment variables; non-empty environment values remain the
              initial defaults.
            </p>
            <div className="dialog-actions">
              <button type="button" className="secondary-button" onClick={clearSavedCredentials}>
                Clear saved values
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={saveCredentials}
                disabled={!draftCredentials.ionToken.trim()}
              >
                Apply and reload scene
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
