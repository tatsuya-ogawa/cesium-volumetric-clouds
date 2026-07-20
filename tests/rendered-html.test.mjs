import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const templateRoot = new URL("../", import.meta.url);

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the cloud lab application shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>Cesium Volumetric Cloud Lab<\/title>/i);
  assert.match(html, /Volumetric Cloud Lab/);
  assert.match(html, /Cesium depth-aware atmosphere study/);
  assert.match(html, /Cesium \+ OSM/);
  assert.match(html, /Google 3D Tiles/);
  assert.match(html, /Cloud layer/);
  assert.match(html, /Simulation clock/);
  assert.match(html, /2026-07-14 12:00:00 JST/);
  assert.match(html, /Shape evolution/);
  assert.match(html, /Time scale/);
  assert.match(html, /Follow clock/);
  assert.match(html, /Wind advection/);
  assert.match(html, /Sun position/);
  assert.match(html, /Pause/);
  assert.match(html, /Reset/);
  assert.match(html, /Near shadow detail/);
  assert.match(html, /Self-shadow strength/);
  assert.match(html, /Light diffusion/);
  assert.match(html, /Cloud quality/);
  assert.match(html, /48 view \/ 5 light/);
  assert.match(html, /Horizon/);
  assert.match(html, /Camera state/);
  assert.match(html, /Copy debug state/);
  assert.match(html, /Preparing volumetric renderer/);
  assert.match(html, /Stabilizing cloud and shadow passes/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Codex is working/);
});

test("keeps the Cesium depth integration and runtime asset preparation explicit", async () => {
  const [
    page,
    component,
    shader,
    fieldShader,
    shadowMapShader,
    shadowSamplingShader,
    surfaceCompositeShader,
    layout,
    styles,
    packageJson,
    envExample,
    ciWorkflow,
  ] = await Promise.all([
      readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
      readFile(new URL("../app/CesiumCloudLab.tsx", import.meta.url), "utf8"),
      readFile(new URL("../app/cloud-fragment-shader.ts", import.meta.url), "utf8"),
      readFile(new URL("../app/cloud-field-shader.ts", import.meta.url), "utf8"),
      readFile(
        new URL("../app/cloud-shadow-map-fragment-shader.ts", import.meta.url),
        "utf8",
      ),
      readFile(
        new URL("../app/beer-shadow-sampling-shader.ts", import.meta.url),
        "utf8",
      ),
      readFile(
        new URL(
          "../app/surface-cloud-composite-fragment-shader.ts",
          import.meta.url,
        ),
        "utf8",
      ),
      readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
      readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
      readFile(new URL("../package.json", import.meta.url), "utf8"),
      readFile(new URL("../.env.example", import.meta.url), "utf8"),
      readFile(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8"),
    ]);

  assert.match(page, /<CesiumCloudLab \/>/);
  assert.match(component, /new Cesium\.PostProcessStage/);
  assert.match(component, /new Cesium\.PostProcessStageComposite/);
  assert.match(component, /textureScale: 0\.4/);
  assert.match(component, /textureScale: 0\.45/);
  assert.match(component, /textureScale: 0\.36/);
  assert.match(component, /textureScale: 0\.18/);
  assert.match(component, /textureScale: 1\.0/);
  assert.doesNotMatch(component, /textureScale: 0\.09/);
  assert.match(component, /forcePowerOfTwo: true/);
  assert.match(component, /inputPreviousStageTexture: false/);
  assert.match(component, /meanEarthRadius \/ \(settingsRef\.current\.cloudScaleKm \* 1000\)/);
  assert.match(component, /settingsRef\.current\.baseAltitude -/);
  assert.match(component, /Math\.min\(600, settingsRef\.current\.thickness \* 0\.15\)/);
  assert.match(component, /createGooglePhotorealistic3DTileset/);
  assert.match(component, /createOsmBuildingsAsync/);
  assert.match(component, /u_windOffset/);
  assert.match(component, /windDistanceMeters \+=/);
  assert.match(component, /settingsRef\.current\.windMode === "clock"/);
  assert.match(component, /u_shapeEvolution/);
  assert.match(component, /timeScale: 1/);
  assert.match(component, /timePaused: false/);
  assert.match(component, /selfShadowSteps: 5/);
  assert.match(component, /selfShadowStrength: 0\.75/);
  assert.match(component, /multipleScattering: 0\.35/);
  assert.match(component, /u_selfShadowSteps/);
  assert.match(component, /u_selfShadowStrength/);
  assert.match(component, /u_multipleScattering/);
  assert.match(component, /simulationTime \+= simulationFrameSeconds/);
  assert.match(component, /simulationTimestampMs \+= simulationFrameSeconds \* 1000/);
  assert.match(component, /u_nearBeerShadowMap: nearBeerShadowStage\.name/);
  assert.match(component, /u_localBeerShadowMap: localBeerShadowStage\.name/);
  assert.match(component, /u_globalBeerShadowMap: globalBeerShadowStage\.name/);
  assert.match(component, /u_cloudVolumeTexture: cloudVolumeStage\.name/);
  assert.match(component, /nearBeerMapExtent = 6_000/);
  assert.match(component, /globalBeerMapExtent = 220_000/);
  assert.match(component, /localBeerMapExtent = 32_000/);
  assert.match(component, /beerRayLength = 720_000/);
  assert.match(component, /const updateShadowCoverage/);
  assert.match(component, /const horizonLod = 1 - smoothElevation/);
  assert.match(component, /420_000/);
  assert.match(component, /PixelDatatype\.FLOAT/);
  assert.match(component, /PixelDatatype\.HALF_FLOAT/);
  assert.match(component, /coverage: 0\.82/);
  assert.match(component, /shadowStrength: 0\.34/);
  assert.match(component, /nearShadowDetail: 0\.85/);
  assert.match(component, /sunMode: "fixed"/);
  assert.match(component, /sunAzimuth: 210/);
  assert.match(component, /sunElevation: 50/);
  assert.match(component, /useState<BackgroundMode>\("google"\)/);
  assert.match(component, /fromDegrees\(139\.7398, 35\.6548, 720\)/);
  assert.match(component, /new Cesium\.SunLight/);
  assert.match(component, /new Cesium\.DirectionalLight/);
  assert.match(component, /DynamicAtmosphereLightingType\.SCENE_LIGHT/);
  assert.match(component, /Sun azimuth/);
  assert.match(component, /Sun elevation/);
  assert.match(component, /Simulation clock/);
  assert.match(component, /Follow clock/);
  assert.match(component, /readCameraStatus/);
  assert.match(component, /normalizeSignedDegrees/);
  assert.match(component, /viewer\.camera\.moveEnd\.addEventListener/);
  assert.match(component, /debug-state@1/);
  assert.match(component, /positionEcefMeters/);
  assert.match(component, /windDistanceMeters/);
  assert.match(component, /Copy debug state/);
  assert.match(component, /credentialsDialogRef/);
  assert.match(component, /viewer\.scene\.postRender\.addEventListener/);
  assert.match(component, /renderedFrames < stableFrameTarget/);
  assert.match(component, /minimumPreparationMs = 600/);
  assert.match(component, /renderer-preparation/);
  assert.match(component, /credentialsInitialFocusRef\.current\?\.focus\(\)/);
  assert.match(component, /event\.key === "Escape"/);
  assert.match(component, /event\.key !== "Tab"/);
  assert.match(component, /aria-describedby="credentials-description credentials-security-hint"/);
  assert.match(component, /never use a private-scope token/);
  assert.match(component, /Math\.min\(/);
  assert.match(shader, /uniform sampler2D depthTexture/);
  assert.match(shader, /uniform vec3 u_cameraPosition/);
  assert.match(shader, /uniform vec3 u_cameraDirection/);
  assert.match(shader, /vec3\(gl_FragCoord\.xy, 17\.0\)/);
  assert.match(shader, /texture\(depthTexture, v_textureCoordinates\)\.r/);
  assert.match(shader, /czm_windowToEyeCoordinates/);
  assert.match(shader, /czm_viewport\.xy \+ uv \* czm_viewport\.zw/);
  assert.match(shader, /reconstructEyeRay/);
  assert.match(shader, /rawDepth < 0\.9999999/);
  assert.match(shader, /sceneDistance = max\(dot\(toScene, rayDirection\), 0\.0\)/);
  assert.match(shader, /out_FragColor = vec4\(radiance, transmittance\)/);
  assert.doesNotMatch(shader, /sampleBeerShadowMaps/);
  assert.doesNotMatch(shader, /u_useShadowMap/);
  assert.match(shader, /vec3 compressCloudHighlights/);
  assert.match(shader, /uniform int u_selfShadowSteps/);
  assert.match(shader, /const int MAX_SELF_SHADOW_STEPS = 8/);
  assert.match(shader, /float integrateSunOpticalDepth/);
  assert.match(shader, /density \* lightStepLength \* CLOUD_EXTINCTION_SCALE/);
  assert.match(shader, /lightStep >= u_selfShadowSteps/);
  assert.match(shader, /u_selfShadowStrength/);
  assert.match(shader, /u_multipleScattering/);
  assert.match(shader, /float aerialLightingControl = smoothstep/);
  assert.match(shader, /float phaseRatio = aerialForwardPhase \/ isotropicPhase/);
  assert.match(shader, /groundForwardPhase \* 4\.0/);
  assert.doesNotMatch(shader, /float towardSun/);
  assert.match(shader, /compressCloudHighlights\(radiance\),/);
  assert.match(shader, /float warpRayRatio/);
  assert.match(shader, /float warpedStart = warpRayRatio/);
  assert.doesNotMatch(shader, /float stepGrowth/);
  assert.doesNotMatch(shader, /u_shadowDebug/);
  assert.match(fieldShader, /cloudEvolutionPhase/);
  assert.match(fieldShader, /uniform float u_windOffset/);
  assert.match(fieldShader, /windDirection \* u_windOffset/);
  assert.doesNotMatch(fieldShader, /cloudSunDirection/);
  assert.doesNotMatch(fieldShader, /u_manualSunDirection/);
  assert.match(fieldShader, /vec3 windDirection/);
  assert.match(fieldShader, /prepareCloudSample/);
  assert.match(fieldShader, /float localBottom/);
  assert.match(fieldShader, /float localTop/);
  assert.match(fieldShader, /directionScale/);
  assert.match(fieldShader, /bool hasInnerHit/);
  assert.match(fieldShader, /nearestCloudSegment/);
  assert.doesNotMatch(fieldShader, /surfaceCloudShadow/);
  assert.match(shadowSamplingShader, /sampleBeerShadowMaps/);
  assert.match(shadowSamplingShader, /uniform sampler2D u_nearBeerShadowMap/);
  assert.match(shadowSamplingShader, /uniform sampler2D u_localBeerShadowMap/);
  assert.match(shadowSamplingShader, /uniform sampler2D u_globalBeerShadowMap/);
  assert.match(shadowSamplingShader, /textureSize\(shadowMap, 0\)/);
  assert.match(shadowSamplingShader, /texelFetch\(shadowMap/);
  assert.match(shadowSamplingShader, /float evaluateBeerShadow/);
  assert.match(shadowSamplingShader, /float readBeerShadowBilinear/);
  assert.match(shadowSamplingShader, /float useFullOpticalDepth/);
  assert.match(shadowSamplingShader, /meanExtinction \* distanceBehindFront/);
  assert.match(shadowSamplingShader, /float perspectiveSoftness = receiverDistance/);
  assert.match(shadowSamplingShader, /nearWeight = max\(edgeLod, distanceLod\)/);
  assert.match(shadowSamplingShader, /smoothstep\(0\.76, 0\.98, globalRadius\)/);
  assert.match(surfaceCompositeShader, /u_cloudVolumeTexture/);
  assert.match(surfaceCompositeShader, /sampleCloudVolumeBilinear/);
  assert.match(surfaceCompositeShader, /texelFetch\(u_cloudVolumeTexture/);
  assert.match(surfaceCompositeShader, /u_shadowDebug/);
  assert.match(surfaceCompositeShader, /sampleBeerShadowMaps/);
  assert.match(surfaceCompositeShader, /applyNearSurfaceLighting/);
  assert.match(surfaceCompositeShader, /dFdx\(sceneEye\)/);
  assert.match(surfaceCompositeShader, /background \* cloudVolume\.a/);
  assert.match(shadowMapShader, /float shadowColumnDetail/);
  assert.match(shadowMapShader, /float frontDepth = u_beerRayLength/);
  assert.match(shadowMapShader, /representedMediaLength/);
  assert.match(shadowMapShader, /BSM_MAX_MEAN_EXTINCTION/);
  assert.match(shadowMapShader, /BSM_MAX_OPTICAL_DEPTH/);
  assert.match(shadowMapShader, /intersectLightAlignedPlanes/);
  assert.doesNotMatch(shadowMapShader, /getStructureNormal/);
  assert.match(shadowMapShader, /for \(int i = 0; i < 30; i\+\+\)/);
  assert.match(layout, /const title = "Cesium Volumetric Cloud Lab"/);
  assert.match(layout, /og\.png/);
  assert.match(styles, /\.cesium-viewer-bottom\s*{[^}]*z-index:\s*2/s);
  assert.match(styles, /\.cesium-widget-credits\s*{[^}]*opacity:\s*1/s);
  assert.match(packageJson, /"prepare:cesium"/);
  assert.match(packageJson, /"test:browser"/);
  assert.match(packageJson, /"node":\s*">=24\.0\.0"/);
  assert.doesNotMatch(packageJson, /check-node-version|"check:node"/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.match(envExample, /VITE_CESIUM_ION_TOKEN=/);
  assert.match(envExample, /VITE_GOOGLE_MAPS_API_KEY=/);
  assert.match(ciWorkflow, /node-version:\s*24/);
  assert.match(ciWorkflow, /npm ci/);
  assert.match(ciWorkflow, /playwright install --with-deps chromium/);
  assert.match(ciWorkflow, /npm test/);
  assert.match(ciWorkflow, /npm run test:browser/);

  await assert.rejects(
    access(new URL("app/_sites-preview/SkeletonPreview.tsx", templateRoot)),
  );
  await assert.rejects(access(new URL("app/_sites-preview/preview.css", templateRoot)));
});
