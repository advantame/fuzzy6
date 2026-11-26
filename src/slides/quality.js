export const scales = [1, 0.84, 0.7, 0.58];

export function resolutionControl() {
  let level = 0, average = 0, heavy = 0, light = 0;
  const returns = scales.map(() => 0);
  return {
    get scale() { return scales[level]; },
    sample(dt, hidden, crossing) {
      if (hidden || dt <= 0 || dt > 0.2) { heavy = light = average = 0; return false; }
      average = average ? average + (dt - average) * (1 - Math.exp(-dt / 0.25)) : dt;
      heavy = average > 0.021 ? heavy + dt : 0;
      light = !crossing && average < 0.0185 ? light + dt : 0;
      if (heavy >= 1.2 && level + 1 < scales.length) level++;
      else if (light >= 5 && level > 0 && returns[level - 1] < 3) returns[--level]++;
      else return false;
      heavy = light = average = 0;
      return true;
    },
  };
}
