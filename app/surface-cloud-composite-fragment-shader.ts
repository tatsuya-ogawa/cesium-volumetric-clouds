import { beerShadowSamplingShader } from "./beer-shadow-sampling-shader";

export const surfaceCloudCompositeFragmentShader = /* glsl */ `
precision highp float;

uniform sampler2D colorTexture;
uniform sampler2D depthTexture;
uniform sampler2D u_cloudVolumeTexture;

uniform float u_shadowDebug;
uniform float u_useManualSun;
uniform vec3 u_manualSunDirection;
uniform vec3 u_cameraPosition;
uniform vec3 u_cameraDirection;
uniform vec3 u_cameraRight;
uniform vec3 u_cameraUp;

in vec2 v_textureCoordinates;

${beerShadowSamplingShader}

vec3 cloudSunDirection() {
  return normalize(mix(
    czm_sunDirectionWC,
    u_manualSunDirection,
    step(0.5, u_useManualSun)
  ));
}

vec3 reconstructSceneEyePosition(vec2 uv, float rawDepth) {
  vec2 windowCoordinate = czm_viewport.xy + uv * czm_viewport.zw;
  vec4 eye = czm_windowToEyeCoordinates(windowCoordinate, rawDepth);
  return eye.xyz / eye.w;
}

vec3 eyeToWorld(vec3 eyePosition) {
  return u_cameraPosition +
    u_cameraRight * eyePosition.x +
    u_cameraUp * eyePosition.y -
    u_cameraDirection * eyePosition.z;
}

vec4 sampleCloudVolumeBilinear(vec2 uv) {
  ivec2 textureDimensions = textureSize(u_cloudVolumeTexture, 0);
  vec2 texelPosition = uv * vec2(textureDimensions) - 0.5;
  ivec2 baseTexel = ivec2(floor(texelPosition));
  ivec2 maximumTexel = textureDimensions - ivec2(1);
  ivec2 texel00 = clamp(baseTexel, ivec2(0), maximumTexel);
  ivec2 texel10 = clamp(baseTexel + ivec2(1, 0), ivec2(0), maximumTexel);
  ivec2 texel01 = clamp(baseTexel + ivec2(0, 1), ivec2(0), maximumTexel);
  ivec2 texel11 = clamp(baseTexel + ivec2(1, 1), ivec2(0), maximumTexel);
  vec2 blend = fract(texelPosition);
  vec4 row0 = mix(
    texelFetch(u_cloudVolumeTexture, texel00, 0),
    texelFetch(u_cloudVolumeTexture, texel10, 0),
    blend.x
  );
  vec4 row1 = mix(
    texelFetch(u_cloudVolumeTexture, texel01, 0),
    texelFetch(u_cloudVolumeTexture, texel11, 0),
    blend.x
  );
  return mix(row0, row1, blend.y);
}

float applyNearSurfaceLighting(
  float shadow,
  vec3 sceneEye,
  vec3 positionDx,
  vec3 positionDy,
  vec3 sunDirection,
  float receiverDistance
) {
  float closeWeight = 1.0 - smoothstep(1800.0, 9000.0, receiverDistance);
  closeWeight *= u_nearShadowDetail;
  if (closeWeight <= 0.001) {
    return shadow;
  }

  vec3 normalVector = cross(positionDx, positionDy);
  float normalLength = length(normalVector);
  if (normalLength <= 0.0001) {
    return shadow;
  }

  vec3 receiverNormal = normalVector / normalLength;
  vec3 toCamera = -sceneEye;
  if (dot(receiverNormal, toCamera) < 0.0) {
    receiverNormal = -receiverNormal;
  }

  vec3 sunDirectionEye = normalize(vec3(
    dot(sunDirection, u_cameraRight),
    dot(sunDirection, u_cameraUp),
    -dot(sunDirection, u_cameraDirection)
  ));

  float footprint = max(length(positionDx), length(positionDy));
  float continuity = 1.0 - smoothstep(
    max(2.0, receiverDistance * 0.01),
    max(8.0, receiverDistance * 0.04),
    footprint
  );
  float sunFacing = smoothstep(
    -0.08,
    0.58,
    dot(receiverNormal, sunDirectionEye)
  );
  float estimatedDirectShare = mix(0.16, 0.82, sunFacing);
  estimatedDirectShare = mix(1.0, estimatedDirectShare, continuity);
  float directOnlyShadow = mix(1.0, shadow, estimatedDirectShare);
  return mix(shadow, directOnlyShadow, closeWeight);
}

void main(void) {
  vec4 sceneColor = texture(colorTexture, v_textureCoordinates);
  vec4 cloudVolume = sampleCloudVolumeBilinear(v_textureCoordinates);
  float rawDepth = texture(depthTexture, v_textureCoordinates).r;
  bool hasSceneGeometry = rawDepth < 0.9999999;
  vec3 sceneEye = reconstructSceneEyePosition(
    v_textureCoordinates,
    min(rawDepth, 0.9999999)
  );
  vec3 positionDx = dFdx(sceneEye);
  vec3 positionDy = dFdy(sceneEye);

  float groundShadow = 1.0;
  float cloudShadowMask = 1.0;
  if (hasSceneGeometry) {
    vec3 scenePosition = eyeToWorld(sceneEye);
    float receiverDistance = length(sceneEye);
    vec3 sunDirection = cloudSunDirection();
    cloudShadowMask = sampleBeerShadowMaps(
      scenePosition,
      sunDirection,
      receiverDistance
    );
    groundShadow = applyNearSurfaceLighting(
      cloudShadowMask,
      sceneEye,
      positionDx,
      positionDy,
      sunDirection,
      receiverDistance
    );
  }

  if (u_shadowDebug > 0.5) {
    float mask = hasSceneGeometry ? cloudShadowMask : 0.0;
    out_FragColor = vec4(vec3(mask), 1.0);
    return;
  }

  vec3 background = sceneColor.rgb * groundShadow;
  vec3 composed = cloudVolume.rgb + background * cloudVolume.a;
  out_FragColor = vec4(composed, sceneColor.a);
}
`;
