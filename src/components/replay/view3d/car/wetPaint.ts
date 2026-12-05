/**
 * Raindrops on car paint, as the game's paint reads its run-time drop map (`DORAINEFFECTS`): a drop normal and amount `a` at the
 * livery UV (`frac(uv0)`, here `vCarMapUv`), on a 4096-texel map. Its normal is stored 0..1 and used as is (no ×2 − 1, y flipped),
 * so drops tilt one way only: the game's look. Per texel: n = (x, −y)·saturate(a − 0.1), z = √(1 − |n|²), and the wet amount
 * w = saturate(8a − 0.4) moves the clear coat toward roughness 0.1, full strength and index 1.33, and tilts the coat's normal by n
 * (whiteout). The base layer under a drop keeps saturate(1.1 − 0.25·a·n.z) of its light. Between drops the paint is dry.
 *
 * The game draws drops and fades them while it runs; a still map stands in: round drops of 4–10 texels, one at most per 16-texel
 * cell, as many as the rain (`surface_wetRain`, √(rain / 255)) calls for: 2.2 % of texels at the Le Mans frame's 0.43, none when
 * dry. A drop smaller than about a pixel fades out (the game's map has mips). Not carried: the albedo lookup's 0.001 UV shift
 * under a drop (the livery under it is read before the paint's layers), and the base coat's Fresnel against the wet coat's index.
 */
export const WET_PAINT = {
  declarations: `
    // The drop at this pixel: its normal (the stored 0..1 xy, y flipped, times saturate(a − 0.1)) and its amount (a, wet amount).
    vec2 paintDropNormal = vec2(0.0); float paintDropAmount = 0.0, paintDropWet = 0.0;
    float paintDropHash(vec2 cell, float salt) { return fract(sin(dot(cell, vec2(127.1, 311.7)) + salt) * 43758.5453); }`,
  /** On the paint's layers once they are read: the drop at the pixel, and the clear coat it wets. */
  coat: `
    if (surface_wetRain > 0.0) {
      vec2 texel = vCarMapUv * 4096.0, cell = floor(texel / 16.0);
      // Drops per cell by the rain: 0.32 · 0.43 of cells hold one, of radius 2–5 texels (mean area 41 of the cell's 256).
      if (paintDropHash(cell, 0.0) < 0.32 * surface_wetRain) {
        float radius = 2.0 + 3.0 * paintDropHash(cell, 1.0);
        vec2 centre = cell * 16.0 + radius + (16.0 - 2.0 * radius) * vec2(paintDropHash(cell, 2.0), paintDropHash(cell, 3.0));
        vec2 offset = (texel - centre) / radius;
        float footprint = max(length(fwidth(texel)), 1e-4), d2 = dot(offset, offset);
        float a = saturate(1.0 - d2) * saturate(radius / footprint - 0.5);
        if (a > 0.0) {
          paintDropAmount = a; paintDropWet = saturate(8.0 * a - 0.4);
          vec2 stored = saturate(0.25 + 0.25 * offset);
          paintDropNormal = vec2(stored.x, -stored.y) * saturate(a - 0.1);
          paintCoat = saturate(paintCoat + paintDropWet);
          paintCoatRoughness = mix(paintCoatRoughness, 0.1, paintDropWet);
          paintCoatIndex = mix(paintCoatIndex, 1.33, paintDropWet); paintCoatF0 = pow2((paintCoatIndex - 1.0) / (paintCoatIndex + 1.0));
        }
      }
    }`,
  /** The clear coat's normal tilted by the drop's (whiteout on the flat coat: the drop normal in the livery's tangent frame). */
  normal: `
    if (paintDropAmount > 0.0) {
      vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition), across1 = cross(clearcoatNormal, dp1), across2 = cross(dp2, clearcoatNormal);
      vec2 duv1 = dFdx(vCarMapUv), duv2 = dFdy(vCarMapUv);
      vec3 t = across2 * duv1.x + across1 * duv2.x, b = across2 * duv1.y + across1 * duv2.y;
      float scale = inversesqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
      float z = sqrt(saturate(1.0 - dot(paintDropNormal, paintDropNormal)));
      clearcoatNormal = normalize(t * scale * paintDropNormal.x + b * scale * paintDropNormal.y + clearcoatNormal * z);
    }`,
  /** What the base layer under a drop keeps of its light. */
  base: 'saturate(1.1 - 0.25 * paintDropAmount * sqrt(saturate(1.0 - dot(paintDropNormal, paintDropNormal))))',
};
