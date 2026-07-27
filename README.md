# Cesium Volumetric Cloud Lab

A standalone CesiumJS proof of concept for procedural volumetric clouds that
respect Cesium's opaque scene depth. The same reconstructed depth is also used
to cast an approximate cloud shadow onto visible terrain and 3D Tiles.

This repository does not modify CesiumJS source code. It uses a 40%-resolution
cloud-volume pass, a full-resolution surface composite, and Cesium's GLSL
built-ins.

<p align="center">
  <a href="docs/cesium-cloud.mp4?raw=1">
    <img
      src="docs/cesium-cloud-preview.webp"
      alt="Play the Cesium Volumetric Cloud Lab demo"
      width="840"
    >
  </a>
</p>

<p align="center">
  <a href="docs/cesium-cloud.mp4?raw=1"><strong>▶ Play the 11-second demo</strong></a>
</p>

## What is included

- WGS84 ellipsoidal cloud shell with adjustable base and thickness
- Procedural three-octave 3D noise with locally varying cloud tops
- Coverage, density, formation scale, wind, and shape-evolution controls
- Earth-tangent cloud advection with independently evolving noise octaves
- Shared JST simulation clock with pause/reset and an adjustable 1×–30× time scale
- Front-to-back raymarch with variable-step sun optical-depth integration
- Adjustable volumetric self-shadow strength and multiple-scattering fill
- Altitude-aware forward scattering with a soft aerial-view highlight shoulder
- Depth occlusion against Cesium World Terrain, OSM Buildings, and opaque Google
  Photorealistic 3D Tiles
- Camera-following near/local/global Beer Shadow Maps using the shared density
  field
- Automatic high-resolution near-shadow LOD for terrain and 3D Tiles close to
  the camera
- World-anchored 1.2 km/350 m near-shadow breakup without shrinking the
  large-scale cloud formations
- Receiver-normal weighting that avoids treating baked Google tile color as
  entirely direct sunlight at street scale
- Perspective-aware shadow filtering, seamless cascade blending, and a soft
  distant-shadow fade
- Clock-following or fixed wind advection and Sun position controls
- Horizon-aware shadow coverage for street- and building-scale viewpoints
- Shadow opacity/contrast controls and a grayscale shadow-mask inspection mode
- Cesium + OSM Buildings / Google Photorealistic 3D Tiles scene switching
- Coupled low, balanced, and high view/light raymarch quality presets
- Live camera telemetry with an AI-ready debug-state clipboard export
- API credentials from `.env` or a browser-local settings dialog
- Automatic preparation of Cesium Workers, Assets, Widgets, and third-party files

## Quick start

Requirements: Node.js 24 LTS or newer.

```bash
nvm install 24
nvm use 24
npm install
cp .env.example .env
npm run dev
```

Set at least `VITE_CESIUM_ION_TOKEN` in `.env`. You can leave it empty and enter
the token in **API settings** instead; browser-entered values stay in local
storage on that device.

```dotenv
VITE_CESIUM_ION_TOKEN=your_cesium_ion_token
VITE_GOOGLE_MAPS_API_KEY=optional_direct_google_map_tiles_key
```

The Google key is optional. Without it, Cesium's ion-hosted Google
Photorealistic 3D Tiles asset is used. The Cesium ion token is still required by
this demo because Google mode is configured with the Google geocoder, as
required for this CesiumJS integration.

All `VITE_*` values and values entered in **API settings** are sent to the
browser and must be treated as public credentials. For a production deployment:

- Create a dedicated Cesium ion token for this application; do not use the
  account's default token.
- Enable only the required public scopes (`assets:read` and `geocode`), restrict
  the token to the assets this demo uses, and configure its allowed URLs.
- Restrict the Google key by website/referrer and API, and apply suitable quotas.
- Never enter a Cesium token with private scopes such as `assets:write`,
  `tokens:read`, or `tokens:write` in this client.

## How the depth path works

The cloud pass samples Cesium's raw logarithmic `depthTexture` and reconstructs
eye/world position with `czm_windowToEyeCoordinates` plus the explicit Cesium
camera basis. The distance to that opaque surface clips the cloud raymarch, so
clouds behind terrain or opaque 3D Tiles do not bleed through.

Before the cloud pass, three post-process stages render camera-following Beer
Shadow Maps from the light direction. A high-resolution near cascade keeps a
6 km half-extent, while the local/global half-extents expand smoothly from
24/180 km up to 72/420 km as the view approaches the horizon (and also expand
with camera altitude). They store normalized front depth, mean extinction, and
maximum optical depth for each light-space ray. Reconstructed terrain and 3D
Tiles positions use those coefficients to evaluate Beer-Lambert transmission.
The cascades cross-fade by receiver distance and light-space edge distance; the
outer part of the global cascade fades smoothly to fully lit at the coverage
edge.

The near cascade adds two world-anchored column-detail bands after integrating
the shared macro density. Close receivers retain those variations while the
uniform low-frequency component is reduced, so a building-scale view reads as
moving cloud shadow instead of a full-screen exposure switch. The correction
fades out before the local cascade takes over. Surface-position derivatives
also estimate the receiver normal at close range, limiting the shadow to the
likely direct-light share of baked 3D Tiles color.

The **Simulation clock** starts at noon on July 14, 2026 in Japan Standard
Time. Its pause/reset controls and time scale drive shape evolution plus every
system set to **Follow clock**. Wind advection accumulates physical travel
distance, so freezing it or changing speed does not teleport the cloud field.
The clock-following Sun uses the displayed timestamp; fixed mode defines
azimuth clockwise from north and elevation above the local horizon at the
camera position. Both modes drive the cloud lighting, Beer Shadow Maps, Cesium
scene light, and dynamic atmosphere from the same direction. The physical Sun
and Moon discs are hidden in fixed mode to avoid showing a contradictory light
position.

The Beer maps use up to 30 light-space samples on shared light-aligned planes. At
a typical 1080p viewport, the power-of-two targets are 512²/512²/256² for the
near/local/global cascades. The near cascade concentrates its pixels into the
12 km-wide footprint, giving roughly 23 m sampling before filtering. Sharing
the planes keeps the cascades in agreement
through their overlap. A distance-aware PCF-style world-space filter evaluates
the Beer coefficients before applying the shadow, while a soft daylight
transition avoids a hard switch around the solar horizon.
Cesium post-process outputs use nearest texture sampling internally, so the
near receiver path evaluates Beer transmission at four neighboring texels and
bilinearly blends the results before applying a compact cross filter. The
coarser cascades retain the lower-cost filtered path. Float targets are
preferred, with half-float used before the final RGBA8 fallback. Receivers below
the cloud base use the stored total optical depth directly, avoiding unnecessary
front-depth and mean-extinction quantization at street level.

The initial Google scene and **Near** camera preset look across central Tokyo
from 720 m with 1× simulation time, a 50-degree manual Sun, and restrained
shadow strength. Use **Inspect shadow mask** to isolate the result. White areas
are directly lit, gray/black areas are cloud shadow, and black outside scene
geometry indicates that no opaque Cesium depth was available. The **Shadow**
preset remains useful for checking the large-scale mask from above.

The **Horizon** preset follows the current base/depth settings and places the
camera up to 600 m below the cloud layer with a two-degree upward pitch. This
avoids the tangent-ray gap that occurs when a camera above the cloud top looks
exactly parallel to the local horizon, while keeping enough distance to see the
volume instead of starting inside opaque cloud.

The renderer raymarches the cloud volume at 40% resolution, but applies Beer
shadows and composites the result onto Cesium at full viewport resolution.
The cloud-quality presets use 24/48/72 view steps and 2/5/8 light steps. Light
steps integrate density with their physical step length, so changing quality
primarily changes sampling accuracy instead of systematically darkening the
cloud. Self-shadow strength and light diffusion remain independent appearance
controls and do not change the number of density evaluations.
Scene switching destroys the current Cesium `Viewer` before loading the
replacement source, so the demo does not retain both large tilesets in GPU
memory.

## Important limitations

- This is a visual proof of concept, not a meteorological simulation.
- Noise is evaluated procedurally in GLSL. The reference project uses generated
  3D noise textures, temporal accumulation, atmosphere/fog composition, and god
  rays; those passes are intentionally not included yet.
- The Beer Shadow Map cascades follow the camera and are not global persistent
  textures. Local/global coverage changes with view angle and altitude; shadows
  are deliberately faded out beyond the global cascade.
- Near-shadow breakup is an art-directed shadow LOD. It preserves the shared
  macro cloud silhouette but is intentionally finer than the cloud-volume pass,
  which avoids subpixel shimmer in the distant 40%-resolution volume.
- Only data that contributes to Cesium's opaque depth can occlude the clouds.
  Translucent objects and Gaussian splats that do not write depth require a
  separate depth prepass.
- The pass can be expensive on integrated/mobile GPUs. Start with **Low**
  quality and reduce coverage if the GPU is thermally constrained.
- WGS84 altitude inside the density function is an efficient scaled-ellipsoid
  approximation; shell intersections themselves use inflated WGS84 radii.

## Google and map-data attribution

Google mode enables the Google geocoder and creates the tileset with
`showCreditsOnScreen: true`. Do not remove, hide, crop, or cover Cesium's credit
display. Google Photorealistic 3D Tiles, Cesium ion content, and OSM-derived
content remain governed by their respective service/data terms and are not
licensed by this repository.

Review the current policies before publishing a deployment:

- [Google Map Tiles API policies](https://developers.google.com/maps/documentation/tile/policies)
- [Cesium ion terms of service](https://cesium.com/legal/terms-of-service/)
- [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright)

## Reference and attribution

The overall rendering-pass decomposition was informed by Leonardo Soares
Gonçalves' MIT-licensed
[`volumetric_cloud_atmosphere_scattering`](https://github.com/leoawen/volumetric_cloud_atmosphere_scattering)
Three.js demo. This repository contains a clean Cesium-specific implementation;
it does not vendor the reference project's source or assets.

The light-space optical-depth pass was informed by the MIT-licensed
[`lightest/clouds`](https://github.com/lightest/clouds) implementation and the
front-depth/mean-extinction/max-optical-depth Beer Shadow Map representation in
MIT-licensed
[`takram-design-engineering/three-geospatial`](https://github.com/takram-design-engineering/three-geospatial).
No reference source or assets are vendored.

The original copyright and MIT permission notices for all three references are
preserved in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

CesiumJS is an npm dependency licensed under Apache-2.0. `npm run dev` and
`npm run build` copy Cesium's complete license/notice file to
`/cesium/LICENSE.md` in the generated public assets. See
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for details.

## Commands

```bash
npm run dev       # start the local development server
npm run build     # create a production build
npm test          # build and verify the rendered application shell
npm run test:browser # launch the built app and verify WebGL plus dialog behavior
npm run lint      # run ESLint
npm run typecheck # run the TypeScript checker
```

The browser test expects a production build and a locally installed Playwright
browser. Run `npm run build` and `npx playwright install chromium` before using
`npm run test:browser`; CI installs the browser automatically.

## License

The original code in this repository is released under the [MIT License](LICENSE).
