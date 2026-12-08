/**
 * Raindrops on car paint, as the game's paint reads its run-time drop map (`DORAINEFFECTS`): a drop normal and amount `a` at the
 * livery UV (`frac(uv0)`, here `vCarMapUv`), on a 4096-texel map. Its normal is stored 0..1 and used as is (no ×2 − 1, y flipped),
 * so drops tilt one way only: the game's look. Per texel: n = (x, −y)·saturate(a − 0.1), z = √(1 − |n|²), and the wet amount
 * w = saturate(8a − 0.4) moves the clear coat toward roughness 0.1, full strength and index 1.33, and tilts the coat's normal by n
 * (whiteout). The base layer under a drop keeps saturate(1.1 − 0.25·a·n.z) of its light. Between drops the paint is dry.
 *
 * The game draws drops at random while it runs, at a rate of √(rain / 255), and they stay, fully wet, until it wipes its map (its
 * fade rounds to nothing). A fixed set of drops stands in, as many shown as the map's covered share (`surface_paintDrops`,
 * ReplayDaylightClock.paintDrops, so a seek shows the same drops): three overlapping layers of round drops, 3.3–8 texels across
 * (26 texels mean area), one per 8-texel cell of each layer, each layer covering 41 % of the map all shown, so up to 79 % together.
 * Their size matches the game's captured map at 36 % covered (Road Atlanta R1 7, game frame 37447): the covered texels' correlation
 * falls to 0.5 at 2 texels and 0.3 at 3, as the game's merged stamps do.
 * A drop shows while its rank u < s, with s the layers' share for the covered share c: 1 − (1 − 0.409·s)³ = c. Every shown drop
 * holds the game's stalled amount, a = 0.35 (its captured map piles up at 0.25–0.39): fully wet, tilted by saturate(a − 0.1) (its
 * captured map holds specks of up to ~7 texels). A drop smaller than the pixel is averaged into it, as the game's mipmapped,
 * anisotropically filtered map does: spread over the pixel's area, its amount and tilt diluted by the area ratio (a drop at least a
 * pixel in area stays whole), so it stays wet (w > 0) while it covers at least a seventh of the pixel. Not carried: the game's no-rain zones
 * (no drops land there), the albedo lookup's 0.001 UV shift under a drop (the livery under it is read before the paint's layers),
 * and the base coat's Fresnel against the wet coat's index.
 */
export const WET_PAINT = {
  declarations: `
    // The drop at this pixel: its normal (the stored 0..1 xy, y flipped, times saturate(a − 0.1)) and its amount (a, wet amount).
    vec2 paintDropNormal = vec2(0.0); float paintDropAmount = 0.0, paintDropWet = 0.0;
    float paintDropHash(vec2 cell, float salt) { return fract(sin(dot(cell, vec2(127.1, 311.7)) + salt) * 43758.5453); }`,
  /** On the paint's layers once they are read: the drop at the pixel, and the clear coat it wets. */
  coat: `
    {
      // The pixel's footprint on the map, taken outside any branch: anisotropic filtering samples along the pixel's long axis, so
      // its blur is the short axis (texels), up to the 16:1 limit; a panel seen at a grazing angle keeps its drops.
      vec2 texel = vCarMapUv * 4096.0;
      float sideX = length(dFdx(texel)), sideY = length(dFdy(texel));
      float footprint = max(max(min(sideX, sideY), max(sideX, sideY) / 16.0), 1e-4);
      // The game's mipmapped, filtered map keeps a drop at least a pixel in area whole and averages a smaller one into the pixel:
      // spread over the pixel's area (radius f / √π, reach = max(r, spread)), its amount and tilt both diluted by (r / reach)².
      float spread = 0.5642 * footprint;
      if (surface_paintDrops > 0.0) {
        // Each layer's share of its drops shown, for the covered share: 1 − (1 − 0.409·s)³ = c.
        float shown = (1.0 - pow(1.0 - min(surface_paintDrops, 0.99), 1.0 / 3.0)) / 0.409;
        float best = 0.0, bestDilution = 0.0; vec2 bestOffset = vec2(0.0);
        for (int layer = 0; layer < 3; layer++) {
          // Each layer's grid is shifted, so its drops fall between the others'.
          float salt = 4.0 * float(layer);
          vec2 shifted = texel + float(layer) * vec2(8.0 / 3.0, 16.0 / 3.0), cell0 = floor(shifted / 8.0);
          // The pixel's cell and its neighbours: a spread drop reaches past its own cell.
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 cell = cell0 + vec2(float(i), float(j));
            // Every cell holds a drop of radius 5/3–4 texels, shown while its rank u < the layer's share.
            if (paintDropHash(cell, salt) >= shown) continue;
            float radius = 5.0 / 3.0 + 7.0 / 3.0 * paintDropHash(cell, salt + 1.0), reach = max(radius, spread);
            vec2 centre = cell * 8.0 + radius + (8.0 - 2.0 * radius) * vec2(paintDropHash(cell, salt + 2.0), paintDropHash(cell, salt + 3.0));
            vec2 offset = (shifted - centre) / reach;
            // The game's stalled amount, flat to the drop's edge.
            float dilution = pow2(radius / reach), a = 0.35 * saturate(8.0 * (1.0 - dot(offset, offset))) * dilution;
            if (a > best) { best = a; bestOffset = offset; bestDilution = dilution; }
          }
        }
        if (best > 0.0) {
          float a = best;
          paintDropAmount = a; paintDropWet = saturate(8.0 * a - 0.4);
          // The stored 0..1 tilt, averaged by the filter with the amount: diluted alike.
          vec2 stored = saturate(0.25 + 0.25 * bestOffset) * bestDilution;
          paintDropNormal = vec2(stored.x, -stored.y) * saturate(a - 0.1);
          // The game's order: the coat's own (squared) index toward water's, then the strength blend at the wetted strength; the
          // base's Fresnel against the coat follows the coat's new index.
          paintCoat = saturate(paintCoat + paintDropWet);
          paintCoatRoughness = mix(paintCoatRoughness, 0.1, paintDropWet);
          paintCoatIndex = mix(1.0, mix(paintCoatIndexBare, 1.33, paintDropWet), paintCoat); paintCoatF0 = pow2((paintCoatIndex - 1.0) / (paintCoatIndex + 1.0));
          paintBaseF0 = pow2((paintBaseIndex - paintCoatIndex) / (paintBaseIndex + paintCoatIndex));
        }
      }
    }`,
  /** The clear coat's normal tilted by the drop's (whiteout on the flat coat: the drop normal in the livery's tangent frame). */
  normal: `
    // The livery's tangent frame from derivatives, taken outside the branch (derivatives need every pixel of the quad).
    vec3 paintDp1 = dFdx(-vViewPosition), paintDp2 = dFdy(-vViewPosition);
    vec2 paintDuv1 = dFdx(vCarMapUv), paintDuv2 = dFdy(vCarMapUv);
    if (paintDropAmount > 0.0) {
      vec3 dp1 = paintDp1, dp2 = paintDp2, across1 = cross(clearcoatNormal, dp1), across2 = cross(dp2, clearcoatNormal);
      vec2 duv1 = paintDuv1, duv2 = paintDuv2;
      vec3 t = across2 * duv1.x + across1 * duv2.x, b = across2 * duv1.y + across1 * duv2.y;
      float scale = inversesqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
      float z = sqrt(saturate(1.0 - dot(paintDropNormal, paintDropNormal)));
      clearcoatNormal = normalize(t * scale * paintDropNormal.x + b * scale * paintDropNormal.y + clearcoatNormal * z);
    }`,
  /** What the base layer under a drop keeps of its light. */
  base: 'saturate(1.1 - 0.25 * paintDropAmount * sqrt(saturate(1.0 - dot(paintDropNormal, paintDropNormal))))',
};
