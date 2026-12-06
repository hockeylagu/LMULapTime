/**
 * Raindrops on car paint, as the game's paint reads its run-time drop map (`DORAINEFFECTS`): a drop normal and amount `a` at the
 * livery UV (`frac(uv0)`, here `vCarMapUv`), on a 4096-texel map. Its normal is stored 0..1 and used as is (no ×2 − 1, y flipped),
 * so drops tilt one way only: the game's look. Per texel: n = (x, −y)·saturate(a − 0.1), z = √(1 − |n|²), and the wet amount
 * w = saturate(8a − 0.4) moves the clear coat toward roughness 0.1, full strength and index 1.33, and tilts the coat's normal by n
 * (whiteout). The base layer under a drop keeps saturate(1.1 − 0.25·a·n.z) of its light. Between drops the paint is dry.
 *
 * The game draws drops at random while it runs, at a rate of √(rain / 255), and fades its map 10 % a second. A fixed set of drops
 * stands in, timed by the rain's last 30 s (`surface_paintDrops`, ReplayDaylightClock.paintDrops, so a seek shows the same drops):
 * round drops of 2–6 texels across (13.6 texels mean area), one at most per 6-texel cell (about 270,000 on the map), covering 22 % of
 * the map all shown: the game's steady full rain (1 − e^−0.246) from 10,000 drops a second of ~14 texels each over their 30 s (its
 * captured map holds specks of up to ~7 texels, ~16 texels each above 5 %). Each
 * drop has an age rank u in [0, 1); it shows while u < `surface_paintDrops`, at 30·u / share seconds old, faded by e^(−0.1 · age).
 * Steady rain 47 shows 10 %, rain 5 3.4 %. A drop smaller than the pixel is averaged into it, as the game's mipmapped,
 * anisotropically filtered map does: spread over the pixel's area, its amount and tilt diluted by the area ratio (a drop at least a
 * pixel in area stays whole), so it stays wet
 * (w > 0) to about 9.6 texels a pixel and faint to about 18 (27 and 50 m at the game's chase view; game frame 152110,
 * Le Mans R1 53 at 250 s, holds specks at 5 m where a cut at the pixel size showed none). Not carried: the game's no-rain zones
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
      vec2 texel = vCarMapUv * 4096.0, cell0 = floor(texel / 6.0);
      float sideX = length(dFdx(texel)), sideY = length(dFdy(texel));
      float footprint = max(max(min(sideX, sideY), max(sideX, sideY) / 16.0), 1e-4);
      // The game's mipmapped, filtered map keeps a drop at least a pixel in area whole and averages a smaller one into the pixel:
      // spread over the pixel's area (radius f / √π, reach = max(r, spread)), its amount and tilt both diluted by (r / reach)².
      float spread = 0.5642 * footprint;
      if (surface_paintDrops > 0.0) {
        float total = 0.0, best = 0.0, bestDilution = 0.0; vec2 bestOffset = vec2(0.0);
        // The pixel's cell and its neighbours: a spread drop reaches past its own cell.
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 cell = cell0 + vec2(float(i), float(j));
          // 0.58 of cells hold a drop, of radius 1–3 texels (mean area 13.6 of the cell's 36): 22 % of the map. Its age
          // rank u is the cell's hash over 0.58; it shows while u < the share and fades by e^(−0.1 · 30 · u / share).
          float rank = paintDropHash(cell, 0.0) / 0.58;
          if (rank >= surface_paintDrops) continue;
          float radius = 1.0 + 2.0 * paintDropHash(cell, 1.0), reach = max(radius, spread);
          vec2 centre = cell * 6.0 + radius + (6.0 - 2.0 * radius) * vec2(paintDropHash(cell, 2.0), paintDropHash(cell, 3.0));
          vec2 offset = (texel - centre) / reach;
          float dilution = pow2(radius / reach), a = saturate(1.0 - dot(offset, offset)) * exp(-3.0 * rank / surface_paintDrops) * dilution;
          total += a;
          if (a > best) { best = a; bestOffset = offset; bestDilution = dilution; }
        }
        if (total > 0.0) {
          float a = min(total, 1.0);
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
