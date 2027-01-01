// Original enamel badge. An orthographic ray through the unit sphere is
// reflected into a virtual studio of long softboxes and coloured strip lights.
export function enamel(canvas, size = 800) {
  const g = canvas.getContext('2d'),
    n = size / 2;
  canvas.width = canvas.height = size;
  const data = g.createImageData(size, size),
    pix = data.data;
  const mix = (a, b, t) => a + (b - a) * t,
    sat = (x) => Math.min(1, Math.max(0, x));
  const step = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const band = (a, b, x, k) => step(a - k, a + k, x) * step(b + k, b - k, x);
  const light = (r, g, b) => [r, g, b];
  const frost = light(212, 244, 255),
    ice = light(35, 192, 255),
    fire = light(255, 79, 19),
    gold = light(255, 184, 94);
  let seed = 3003;
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / n - 1,
      y = (Math.floor(i / size) + 0.5) / n - 1;
    let rr = x * x + y * y;
    if (rr >= 1) continue;
    const z = Math.sqrt(1 - rr),
      u = 2 * x * z,
      v = 2 * y * z,
      w = 2 * z * z - 1;
    const a = Math.atan2(u, w),
      h = Math.asin(v);
    const rgb = [5 + 9 * (1 - z), 10 + 16 * (1 - z), 17 + 27 * (1 - z)];
    function add(c, t) {
      for (let j = 0; j < 3; j++) rgb[j] += c[j] * t;
    }
    const ny = y - 0.23 * x;
    add([42, 65, 85], step(0.35, -0.65, ny) * (0.78 + 0.22 * Math.cos(6 * x)));
    add([53, 71, 88], step(-0.48, -1, ny));
    add([2, 17, 26], step(0.15, 0.8, y));
    // Slight perspective on the round inset and the numeral's counterforms.
    const dx = x * 0.989 - z * 0.148,
      dy = y * 0.98 + (z * 0.989 + x * 0.148) * 0.199;
    const X = (dx * 0.951 + dy * 0.309) / 0.503,
      Y = (dy * 0.951 - dx * 0.309) / 0.503;
    if (X * X + Y * Y < 1) {
      const ellipse = (cx, cy, rx, ry) => ((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2;
      const outer = Math.min(ellipse(0, -0.298, 0.421, 0.392), ellipse(0, 0.275, 0.466, 0.416));
      const inner = Math.min(ellipse(0, -0.283, 0.156, 0.151), ellipse(0, 0.27, 0.18, 0.17));
      const ink = outer < 1 && inner > 1;
      if (!ink) {
        let val = 235 - 23 * Y + 9 * X - 12 * (X * X + Y * Y) ** 3;
        rgb.splice(0, 3, val, val - 3, val - 14);
      } else {
        rgb.splice(0, 3, 8, 15, 22);
      }
    }
    const f = 1 - z,
      fr = f * f;
    // Rim bounce, two banks of overhead fluorescent strips, and the rails.
    add(ice, (0.85 * fr + 0.18 * fr * fr) * sat(-2 * x - y * 0.6));
    add(fire, (1.8 * fr + 0.14 * f) * sat(x * 2 + y * 0.5));
    add(frost, fr * fr * 0.74);
    add(fire, 0.78 * band(1.55, 2.74, a, 0.065) * band(-0.98, -0.83, h - 0.25 * w, 0.025));
    add(gold, 0.8 * band(1.56, 2.69, a, 0.055) * band(-0.98, -0.945, h - 0.25 * w, 0.014));
    add(fire, 0.92 * band(1.5, 2.65, a, 0.1) * band(-0.78, -0.75, h - 0.25 * w, 0.012));
    const box = h + 0.2 * u + 0.05 * w;
    add(frost, 0.74 * band(-2.42, -0.83, a, 0.18) * band(-1.08, -0.67, box, 0.05));
    add(frost, 0.95 * band(-2.42, -0.8, a, 0.12) * band(-0.625, -0.59, box, 0.017));
    add(frost, 0.5 * band(-0.57, 0.68, a, 0.09) * band(-1.03, -0.96, box, 0.015));
    add(frost, 0.25 * Math.exp(-((u + 0.52) ** 2 + (v + 0.65) ** 2) * 14) * step(-0.4, 0.2, w));
    add(frost, 0.26 * band(-1.44, -0.74, a, 0.07) * band(-0.87, -0.53, box, 0.07));
    const ll = a - 0.32 * h;
    add(ice, 0.8 * band(-2.7, -2.46, ll, 0.05) * band(-0.94, 0.7, h, 0.12));
    add(frost, 0.68 * band(-2.2, -2.14, ll, 0.018) * band(-0.5, 1.12, h, 0.11));
    add(ice, 0.52 * band(-2.1, -2, ll, 0.018) * band(-0.6, 0.85, h, 0.09));
    add(fire, 1.15 * band(2.1, 2.38, ll, 0.08) * band(-0.58, 0.69, h, 0.14));
    add(gold, 0.92 * band(2.03, 2.09, ll, 0.016) * band(-0.62, 0.49, h, 0.08));
    add(frost, 0.7 * band(1.84, 1.91, ll, 0.014) * band(-0.8, 0.04, h, 0.07));
    add(fire, 0.65 * band(1.54, 1.64, ll, 0.04) * band(0.18, 0.61, h, 0.024));
    add(fire, 0.38 * band(0.5, 2.93, a, 0.24) * band(0.82, 0.95, h + 0.2 * u, 0.04));
    add(ice, 0.48 * band(-2.71, -0.56, a, 0.18) * band(0.75, 0.95, h - 0.24 * u, 0.09));
    add(frost, 0.29 * band(-2.36, 0.31, a, 0.16) * band(1.03, 1.056, h - 0.24 * u, 0.015));
    add(frost, 1.6 * Math.exp(-((x + 0.47) ** 2 + (y + 0.46) ** 2) * 480));
    seed = (seed * 16807) % 2147483647;
    let grain = (seed / 2147483647 - 0.5) * 5;
    for (let j = 0; j < 3; j++) pix[i * 4 + j] = mix(rgb[j] + grain, 249, step(0.991, 1, rr));
    pix[i * 4 + 3] = 255 * sat((1 - rr) * n);
  }
  g.putImageData(data, 0, 0);
}
export function stars(canvas) {
  let seed = 98;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  canvas.width = 944;
  canvas.height = 1800;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 430; i++) {
    const x = r() * 944,
      y = r() * 1510,
      d = r() ** 5 * 2 + 0.7;
    ctx.fillStyle = r() > 0.18 ? '#ecfbff' : '#ffa47a';
    ctx.globalAlpha = r() * 0.8 + 0.2;
    ctx.beginPath();
    ctx.arc(x, y, d, 0, Math.PI * 2);
    ctx.fill();
  }
  // Print texture is deliberately subtle on the dark sky.
  for (let i = 0; i < 66000; i++) {
    ctx.fillStyle = '#8abdd3';
    ctx.globalAlpha = r() * 0.16;
    ctx.fillRect(r() * 944, r() * 1510, 1, 1);
  }
}
