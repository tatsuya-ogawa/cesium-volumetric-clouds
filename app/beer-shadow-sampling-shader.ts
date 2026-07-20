export const beerShadowSamplingShader = /* glsl */ `
uniform sampler2D u_nearBeerShadowMap;
uniform sampler2D u_localBeerShadowMap;
uniform sampler2D u_globalBeerShadowMap;

uniform float u_shadowStrength;
uniform float u_shadowContrast;
uniform float u_nearShadowDetail;
uniform float u_baseAltitude;
uniform float u_meanEarthRadius;
uniform vec3 u_invEarthRadii;
uniform vec3 u_beerMapOrigin;
uniform vec3 u_beerMapRight;
uniform vec3 u_beerMapUp;
uniform vec3 u_beerRayDirection;
uniform float u_beerRayLength;
uniform float u_nearBeerMapExtent;
uniform float u_localBeerMapExtent;
uniform float u_globalBeerMapExtent;

const float BSM_MAX_MEAN_EXTINCTION = 0.002;
const float BSM_MAX_OPTICAL_DEPTH = 12.0;

vec2 getBeerShadowUv(vec3 scenePosition, float mapExtent) {
  vec3 localPosition = scenePosition - u_beerMapOrigin;
  return vec2(
    dot(localPosition, u_beerMapRight),
    dot(localPosition, u_beerMapUp)
  ) / (2.0 * mapExtent) + 0.5;
}

float evaluateBeerShadow(
  vec4 beerData,
  float rayDepth,
  float daylight
) {
  float frontDepth = beerData.r * u_beerRayLength;
  float meanExtinction = beerData.g * BSM_MAX_MEAN_EXTINCTION;
  float maxOpticalDepth = beerData.b * BSM_MAX_OPTICAL_DEPTH;
  float distanceBehindFront = max(0.0, rayDepth - frontDepth);
  float partialOpticalDepth = min(
    maxOpticalDepth,
    meanExtinction * distanceBehindFront
  );
  float useFullOpticalDepth = step(u_beerRayLength, rayDepth);
  float opticalDepth = mix(
    partialOpticalDepth,
    maxOpticalDepth,
    useFullOpticalDepth
  );
  float compressedOpticalDepth = log(1.0 + opticalDepth * 0.85) / 0.85;
  float beerTransmission = exp(
    -compressedOpticalDepth * u_shadowContrast
  );
  float cloudTransmission = mix(0.16, 1.0, beerTransmission);
  float shadowed = mix(1.0, cloudTransmission, u_shadowStrength);
  return mix(1.0, shadowed, daylight);
}

float readBeerShadowBilinear(
  sampler2D shadowMap,
  vec2 shadowUv,
  float rayDepth,
  float daylight
) {
  ivec2 textureDimensions = textureSize(shadowMap, 0);
  vec2 texelPosition = shadowUv * vec2(textureDimensions) - 0.5;
  ivec2 baseTexel = ivec2(floor(texelPosition));
  ivec2 maximumTexel = textureDimensions - ivec2(1);
  ivec2 texel00 = clamp(baseTexel, ivec2(0), maximumTexel);
  ivec2 texel10 = clamp(baseTexel + ivec2(1, 0), ivec2(0), maximumTexel);
  ivec2 texel01 = clamp(baseTexel + ivec2(0, 1), ivec2(0), maximumTexel);
  ivec2 texel11 = clamp(baseTexel + ivec2(1, 1), ivec2(0), maximumTexel);
  vec2 blend = fract(texelPosition);

  float shadow00 = evaluateBeerShadow(
    texelFetch(shadowMap, texel00, 0),
    rayDepth,
    daylight
  );
  float shadow10 = evaluateBeerShadow(
    texelFetch(shadowMap, texel10, 0),
    rayDepth,
    daylight
  );
  float shadow01 = evaluateBeerShadow(
    texelFetch(shadowMap, texel01, 0),
    rayDepth,
    daylight
  );
  float shadow11 = evaluateBeerShadow(
    texelFetch(shadowMap, texel11, 0),
    rayDepth,
    daylight
  );
  return mix(
    mix(shadow00, shadow10, blend.x),
    mix(shadow01, shadow11, blend.x),
    blend.y
  );
}

float readBeerShadow(
  sampler2D shadowMap,
  vec2 shadowUv,
  float rayDepth,
  float daylight,
  float interpolate
) {
  if (interpolate < 0.5) {
    return evaluateBeerShadow(
      texture(shadowMap, shadowUv),
      rayDepth,
      daylight
    );
  }
  return readBeerShadowBilinear(
    shadowMap,
    shadowUv,
    rayDepth,
    daylight
  );
}

float filterBeerShadow(
  sampler2D shadowMap,
  vec2 shadowUv,
  float mapExtent,
  float rayDepth,
  float daylight,
  float receiverDistance,
  float cascadeLod,
  float interpolate
) {
  vec2 texelSize = 1.0 / vec2(textureSize(shadowMap, 0));
  float baseSoftness = mapExtent * mix(0.0025, 0.01, cascadeLod);
  float perspectiveSoftness = receiverDistance * mix(0.0015, 0.012, cascadeLod);
  float minimumSoftness = mix(24.0, 350.0, cascadeLod);
  float maximumSoftness = mix(700.0, 6000.0, cascadeLod);
  float softnessMeters = clamp(
    max(baseSoftness, perspectiveSoftness),
    minimumSoftness,
    maximumSoftness
  );
  vec2 worldSoftness = vec2(softnessMeters / (2.0 * mapExtent));
  vec2 filterOffset = max(texelSize, worldSoftness);
  float filteredShadow = readBeerShadow(
    shadowMap,
    shadowUv,
    rayDepth,
    daylight,
    interpolate
  ) * 4.0;
  filteredShadow += readBeerShadow(
    shadowMap,
    shadowUv + vec2(filterOffset.x, 0.0),
    rayDepth,
    daylight,
    interpolate
  );
  filteredShadow += readBeerShadow(
    shadowMap,
    shadowUv - vec2(filterOffset.x, 0.0),
    rayDepth,
    daylight,
    interpolate
  );
  filteredShadow += readBeerShadow(
    shadowMap,
    shadowUv + vec2(0.0, filterOffset.y),
    rayDepth,
    daylight,
    interpolate
  );
  filteredShadow += readBeerShadow(
    shadowMap,
    shadowUv - vec2(0.0, filterOffset.y),
    rayDepth,
    daylight,
    interpolate
  );
  return filteredShadow / 8.0;
}

float cascadeRadius(vec2 uv) {
  return max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0;
}

bool insideBeerMap(vec2 uv) {
  return
    uv.x >= 0.0 && uv.x <= 1.0 &&
    uv.y >= 0.0 && uv.y <= 1.0;
}

float focusNearShadow(
  float nearShadow,
  float coarseShadow,
  float receiverDistance
) {
  float closeWeight = 1.0 - smoothstep(
    u_nearBeerMapExtent * 0.3,
    u_nearBeerMapExtent * 1.15,
    receiverDistance
  );
  closeWeight *= u_nearShadowDetail;

  float retainedCoarseShadow = 1.0 - (1.0 - coarseShadow) * 0.6;
  float detailDifference = (nearShadow - coarseShadow) * 1.8;
  float focusedShadow = clamp(
    retainedCoarseShadow + detailDifference,
    0.16,
    1.0
  );
  return mix(nearShadow, focusedShadow, closeWeight);
}

float sampleBeerShadowMaps(
  vec3 scenePosition,
  vec3 sunDirection,
  float receiverDistance
) {
  vec3 inverseRadiiSquared = u_invEarthRadii * u_invEarthRadii;
  vec3 surfaceNormal = normalize(scenePosition * inverseRadiiSquared);
  float daylight = smoothstep(-0.015, 0.035, dot(surfaceNormal, sunDirection));
  if (daylight <= 0.001 || u_shadowStrength <= 0.001) {
    return 1.0;
  }

  vec3 relativePosition = scenePosition - u_beerMapOrigin;
  float rayDepth = dot(relativePosition, u_beerRayDirection);
  float receiverAltitude = (
    length(scenePosition * u_invEarthRadii) - 1.0
  ) * u_meanEarthRadius;
  if (receiverAltitude < u_baseAltitude - 25.0) {
    rayDepth = u_beerRayLength * 2.0;
  }
  vec2 nearUv = getBeerShadowUv(scenePosition, u_nearBeerMapExtent);
  vec2 localUv = getBeerShadowUv(scenePosition, u_localBeerMapExtent);
  vec2 globalUv = getBeerShadowUv(scenePosition, u_globalBeerMapExtent);
  float nearRadius = cascadeRadius(nearUv);
  float localRadius = cascadeRadius(localUv);
  float globalRadius = cascadeRadius(globalUv);
  bool insideNear = insideBeerMap(nearUv);
  bool insideLocal = insideBeerMap(localUv);
  bool insideGlobal = insideBeerMap(globalUv);

  float nearShadow = 1.0;
  float nearWeight = 1.0;
  if (insideNear) {
    nearShadow = filterBeerShadow(
      u_nearBeerShadowMap,
      nearUv,
      u_nearBeerMapExtent,
      rayDepth,
      daylight,
      receiverDistance,
      0.0,
      1.0
    );
    float edgeLod = smoothstep(0.54, 0.9, nearRadius);
    float distanceLod = smoothstep(
      u_nearBeerMapExtent * 0.5,
      u_nearBeerMapExtent * 1.25,
      receiverDistance
    );
    nearWeight = max(edgeLod, distanceLod);
  }

  float localShadow = 1.0;
  float localWeight = 1.0;
  if (insideLocal) {
    float edgeLod = smoothstep(0.58, 0.9, localRadius);
    float distanceLod = smoothstep(
      u_localBeerMapExtent * 0.45,
      u_localBeerMapExtent * 1.15,
      receiverDistance
    );
    localWeight = max(edgeLod, distanceLod);
    if (insideNear && nearWeight <= 0.001) {
      localShadow = readBeerShadow(
        u_localBeerShadowMap,
        localUv,
        rayDepth,
        daylight,
        1.0
      );
    } else {
      localShadow = filterBeerShadow(
        u_localBeerShadowMap,
        localUv,
        u_localBeerMapExtent,
        rayDepth,
        daylight,
        receiverDistance,
        0.55,
        0.0
      );
    }
  }

  if (insideNear && insideLocal) {
    nearShadow = focusNearShadow(
      nearShadow,
      localShadow,
      receiverDistance
    );
  }

  if (insideNear && nearWeight <= 0.001) {
    return nearShadow;
  }

  if (insideLocal && localWeight <= 0.001) {
    return insideNear
      ? mix(nearShadow, localShadow, nearWeight)
      : localShadow;
  }

  float shadowResult = 1.0;
  float globalShadow = 1.0;
  if (insideGlobal) {
    globalShadow = filterBeerShadow(
      u_globalBeerShadowMap,
      globalUv,
      u_globalBeerMapExtent,
      rayDepth,
      daylight,
      receiverDistance,
      1.0,
      0.0
    );
    shadowResult = mix(
      globalShadow,
      1.0,
      smoothstep(0.76, 0.98, globalRadius)
    );
  }

  if (insideLocal) {
    float nextShadow = insideGlobal ? globalShadow : 1.0;
    shadowResult = mix(localShadow, nextShadow, localWeight);
    float coverageFade = insideGlobal
      ? smoothstep(0.76, 0.98, globalRadius)
      : smoothstep(0.72, 0.98, localRadius);
    shadowResult = mix(shadowResult, 1.0, coverageFade);
  }

  if (insideNear) {
    return mix(nearShadow, shadowResult, nearWeight);
  }

  return shadowResult;
}
`;
