import { cloudFieldShader } from "./cloud-field-shader";

export const cloudShadowMapFragmentShader = /* glsl */ `
precision highp float;

uniform vec3 u_beerMapOrigin;
uniform vec3 u_beerMapRight;
uniform vec3 u_beerMapUp;
uniform vec3 u_beerRayDirection;
uniform float u_beerMapExtent;
uniform float u_beerRayLength;
uniform float u_shadowDetailStrength;
uniform float u_shadowDetailFrequency;

in vec2 v_textureCoordinates;

${cloudFieldShader}

const float BSM_EXTINCTION_SCALE = 0.00065;
const float BSM_MAX_MEAN_EXTINCTION = 0.002;
const float BSM_MAX_OPTICAL_DEPTH = 12.0;

void intersectLightAlignedPlanes(
  vec3 rayOrigin,
  vec3 rayDirection,
  float samplePeriod,
  out float stepOffset,
  out float stepSize
) {
  stepSize = samplePeriod;
  stepOffset = -mod(dot(rayOrigin, rayDirection), samplePeriod);
  if (stepOffset < 0.0) {
    stepOffset += stepSize;
  }
}

float shadowColumnDetail(vec3 worldPosition) {
  vec3 scaledNormal = normalize(worldPosition * u_invEarthRadii);
  vec3 east = vec3(-scaledNormal.y, scaledNormal.x, 0.0);
  float eastLength = length(east);
  east = eastLength > 0.0001 ? east / eastLength : vec3(0.0, 1.0, 0.0);
  vec3 north = normalize(cross(scaledNormal, east));
  vec3 windDirection = normalize(east * 0.82 + north * 0.57);
  vec3 detailDomain = scaledNormal * u_cloudScale;
  detailDomain += windDirection * u_windOffset;

  float evolution = cloudEvolutionPhase();
  vec3 evolvingOffset = vec3(0.17, -0.11, 0.13) * evolution;
  float broadDetail = valueNoise(
    detailDomain * u_shadowDetailFrequency +
    vec3(37.1, 11.7, 53.9) +
    evolvingOffset
  );
  float fineDetail = valueNoise(
    detailDomain * (u_shadowDetailFrequency * 3.43) +
    vec3(7.3, 61.9, 19.1) -
    evolvingOffset * 1.7
  );
  float detail = smoothstep(
    0.18,
    0.48,
    broadDetail * fineDetail
  );
  return mix(0.02, 1.65, detail);
}

void main(void) {
  vec2 localOffset =
    (v_textureCoordinates * 2.0 - 1.0) * u_beerMapExtent;
  vec3 rayOrigin = u_beerMapOrigin;
  rayOrigin += u_beerMapRight * localOffset.x;
  rayOrigin += u_beerMapUp * localOffset.y;

  float segmentStart;
  float segmentEnd;
  if (
    !nearestCloudSegment(
      rayOrigin,
      u_beerRayDirection,
      segmentStart,
      segmentEnd
    ) ||
    segmentStart >= u_beerRayLength
  ) {
    out_FragColor = vec4(1.0, 0.0, 0.0, 0.0);
    return;
  }

  segmentEnd = min(segmentEnd, u_beerRayLength);
  float segmentLength = segmentEnd - segmentStart;
  float rayDistance;
  float stepSize;
  intersectLightAlignedPlanes(
    rayOrigin,
    u_beerRayDirection,
    max(segmentLength / 30.0, 350.0),
    rayDistance,
    stepSize
  );
  rayDistance += ceil(
    max(segmentStart - rayDistance, 0.0) / stepSize
  ) * stepSize;
  float maxOpticalDepth = 0.0;
  float frontDepth = u_beerRayLength;
  float lastMediaDepth = 0.0;
  int mediaSampleCount = 0;

  for (int i = 0; i < 30; i++) {
    if (rayDistance > segmentEnd) {
      break;
    }
    vec3 samplePosition = rayOrigin + u_beerRayDirection * rayDistance;
    float extinction = sampleCloudDensity(samplePosition) * BSM_EXTINCTION_SCALE;
    if (extinction > 0.000001) {
      if (mediaSampleCount == 0) {
        frontDepth = rayDistance;
      }
      lastMediaDepth = rayDistance;
      maxOpticalDepth += extinction * stepSize;
      mediaSampleCount++;
    }
    rayDistance += stepSize;
  }

  if (mediaSampleCount == 0) {
    out_FragColor = vec4(1.0, 0.0, 0.0, 0.0);
    return;
  }

  float representedMediaLength = max(
    lastMediaDepth - frontDepth + stepSize,
    stepSize
  );
  float meanExtinction = maxOpticalDepth / representedMediaLength;
  float detailMultiplier = 1.0;
  if (u_shadowDetailStrength > 0.001) {
    detailMultiplier = mix(
      1.0,
      shadowColumnDetail(
        rayOrigin +
        u_beerRayDirection * (frontDepth + representedMediaLength * 0.5)
      ),
      u_shadowDetailStrength
    );
  }
  meanExtinction *= detailMultiplier;
  maxOpticalDepth *= detailMultiplier;
  out_FragColor = vec4(
    frontDepth / u_beerRayLength,
    clamp(meanExtinction / BSM_MAX_MEAN_EXTINCTION, 0.0, 1.0),
    clamp(maxOpticalDepth / BSM_MAX_OPTICAL_DEPTH, 0.0, 1.0),
    1.0
  );
}
`;
