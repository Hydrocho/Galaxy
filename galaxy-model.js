/* Illustrative density-field galaxy, informed by ESA/Gaia's 2025 reconstruction.
   This is not a fit to Gaia data or a map of measured arm positions. */
(function (root) {
  'use strict';
  function angleAt(r) {
    return 2.8 * Math.log(Math.max(18, r) / 18);
  }
  function angleDistance(a, b) {
    return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  }
  function hash(x, y) {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return v - Math.floor(v);
  }
  function noise(x, y) {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    let u = x - ix,
      v = y - iy;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    return (
      (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) +
      (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v
    );
  }
  function smooth(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function armField(x, z) {
    const r = Math.hypot(x, z),
      a = Math.atan2(z, x),
      phase = angleAt(r) + 0.08 * (noise(x * 0.09, z * 0.09) - 0.5);
    let density = 0;
    for (let k = 0; k < 4; k++) {
      const wobble = 0.11 * Math.sin(r * 0.095 + k * 1.9) + 0.06 * Math.sin(r * 0.24 - k);
      const center = phase + (k * Math.PI) / 2 + wobble + 0.19 * Math.sin(k * 5 + r * 0.051);
      const width = 0.19 + 0.08 * (0.5 + 0.5 * Math.sin(r * 0.12 + k * 2));
      const gap = 0.53 + 0.47 * noise(r * 0.1 + k * 17, k * 3.1);
      const d = angleDistance(a, center);
      const fork = angleDistance(a, center + 0.42 * Math.sin(r * 0.064 + k));
      density +=
        0.44 * Math.exp(-Math.pow(fork / 0.105, 2)) * noise(x * 0.08, z * 0.08) +
        Math.exp(-Math.pow(d / width, 2)) * (k % 2 ? 0.68 : 1) * gap;
    }
    return density * smooth(14, 33, r) * (1 - smooth(70, 98, r));
  }
  function dustTransmission(x, z) {
    const r = Math.hypot(x, z);
    if (r < 15 || r > 96) return 1;
    const patches = smooth(0.42, 0.76, noise(x * 0.15 + 9, z * 0.15 - 7));
    const filaments = 0.35 + 0.65 * noise(x * 0.65, z * 0.65);
    const cloud = armField(x * 0.98 - z * 0.07, z * 0.98 + x * 0.07);
    return 1 - 0.6 * Math.min(1, cloud * 1.5) * patches * filaments;
  }
  function surfaceAt(x, z) {
    const r = Math.hypot(x, z);
    if (r >= 100) return [0, 0, 0, 0];
    const edge = 1 - smooth(65, 100, r);
    const coarse = noise(x * 0.065, z * 0.065),
      medium = noise(x * 0.23, z * 0.23),
      fine = noise(x * 0.9, z * 0.9);
    const mottling = 0.5 + 0.22 * coarse + 0.18 * medium + 0.1 * fine;
    // Continuous stellar disc first; broad spiral overdensities second.
    const disc = 0.29 * Math.exp((-r * r) / 7200) * edge * mottling;
    const arms = armField(x, z) * (0.15 + 0.18 * medium + 0.08 * fine);
    const bar = 0.45 * Math.exp((-x * x) / 440 - (z * z) / 30);
    const bulge = 0.16 * Math.exp((-x * x) / 125 - (z * z) / 85);
    const inner = 0.16 * Math.exp((-r * r) / 1000);
    const warm = bar + bulge + inner,
      light = (disc + arms) * dustTransmission(x, z),
      sum = warm + light;
    const warmth = warm / Math.max(0.001, sum);
    return [
      (0.76 + 0.24 * warmth) * 255,
      (0.79 + 0.07 * warmth) * 255,
      (0.85 - 0.24 * warmth) * 255,
      Math.min(230, sum * 330),
    ];
  }
  function generateGalaxy(seed = 81, scale = 4) {
    // Cache the arm probability for nearby rejection samples.
    const lookup = new Float32Array(256 * 256).fill(-1);
    function probability(x, z) {
      const i = Math.floor(x * 1.28 + 128),
        j = Math.floor(z * 1.28 + 128),
        idx = i + j * 256;
      if (lookup[idx] < 0) lookup[idx] = armField((i - 127.5) / 1.28, (j - 127.5) / 1.28);
      return lookup[idx];
    }
    function random() {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function normal() {
      return Math.max(
        -3,
        Math.min(3, Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random())),
      );
    }
    const positions = [],
      colors = [],
      sizes = [],
      groups = {};

    const tones = [
      [1, 0.65, 0.41],
      [1, 0.85, 0.68],
      [0.98, 0.96, 1],
      [0.65, 0.81, 1],
      [0.44, 0.66, 1],
    ];
    function add(x, y, z, color) {
      positions.push(x, y, z);
      const tone = tones[Math.floor(random() * tones.length)];
      const bright = Math.pow(random(), 10);
      const b = 0.18 + 0.35 * random() + 0.47 * bright;
      for (let j = 0; j < 3; j++) colors.push(b * (0.68 * color[j] + 0.32 * tone[j]));
      sizes.push(0.55 + random() * 0.6 + bright * 1.75 + (random() < 0.001 ? 4 : 0));
    }
    function group(name, fn) {
      const start = positions.length / 3;
      fn();
      groups[name] = { start, count: positions.length / 3 - start };
    }
    // Gaussian populations avoid pointed, hard-edged bar ends and a detached core.
    group('bar', () => {
      for (let i = 0; i < 6500 * scale; i++)
        add(normal() * 11.5, normal() * 1.6, normal() * 2.8, [0.65, 0.53, 0.39]);
    });
    group('bulge', () => {
      for (let i = 0; i < 5000 * scale; i++)
        add(normal() * 5.7, normal() * 3.2, normal() * 4.8, [0.57, 0.49, 0.39]);
    });
    function sampleDisc() {
      const r = Math.sqrt(random()) * 96,
        a = random() * 2 * Math.PI;
      return [r * Math.cos(a), r * Math.sin(a), r];
    }
    group('disk', () => {
      for (let i = 0; i < 35000 * scale;) {
        const [x, z, r] = sampleDisc();
        if (random() > Math.exp((-r * r) / 6500) * (1 - smooth(68, 96, r))) continue;
        add(x, normal() * 1.15, z, [0.43, 0.44, 0.48]);
        i++;
      }
    });
    // Rejection sampling fills broad irregular regions, rather than tracing curves.
    group('arms', () => {
      for (let i = 0; i < 25000 * scale;) {
        const [x, z, r] = sampleDisc();
        if (random() > probability(x, z) / 1.5) continue;
        add(x, normal() * (0.7 + r * 0.006), z, [0.49, 0.72, 1]);
        i++;
      }
    });
    group('regions', () => {
      for (let c = 0; c < 130 * scale;) {
        const [x, z] = sampleDisc();
        if (random() > probability(x, z) * 0.7) continue;
        for (let n = 0; n < 10; n++)
          add(x + normal() * 0.7, normal() * 0.5, z + normal() * 0.7, [0.83, 0.36, 0.45]);
        c++;
      }
    });
    group('thick', () => {
      for (let i = 0; i < 6500 * scale; i++) {
        const r = Math.sqrt(random()) * 80,
          a = random() * Math.PI * 2;
        add(r * Math.cos(a), normal() * 4.2, r * Math.sin(a), [0.54, 0.43, 0.34]);
      }
    });
    group('halo', () => {
      for (let i = 0; i < 1700 * scale; i++) {
        const r = 10 + random() * 86,
          a = random() * Math.PI * 2,
          v = random() * 2 - 1,
          d = r * Math.sqrt(1 - v * v);
        add(d * Math.cos(a), r * v * 0.77, d * Math.sin(a), [0.68, 0.61, 0.55]);
      }
    });
    group('clusters', () => {
      for (let i = 0; i < 36; i++) {
        const a = random() * Math.PI * 2,
          r = 22 + random() * 53,
          h = (random() - 0.5) * 80;
        for (let j = 0; j < 28 * scale; j++) {
          const w = 0.15 + random() ** 3 * 0.8;
          add(
            r * Math.cos(a) + normal() * w,
            h + normal() * w,
            r * Math.sin(a) + normal() * w,
            [0.94, 0.82, 0.64],
          );
        }
      }
    });
    return {
      sizes: new Float32Array(sizes),
      positions: new Float32Array(positions),
      colors: new Float32Array(colors),
      groups,
      sun: { x: 44.2 * Math.cos(0.72), y: 0.35, z: 44.2 * Math.sin(0.72) },
    };
  }
  function densityMap(n) {
    const bytes = new Uint8Array(n * n * 4);
    const arms = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++)
      arms[k] = armField((((k % n) + 0.5) / n - 0.5) * 200, ((Math.floor(k / n) + 0.5) / n - 0.5) * 200);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * 200,
          z = ((j + 0.5) / n - 0.5) * 200,
          r = Math.hypot(x, z);
        const k = 4 * (j * n + i),
          a = arms[k / 4];
        const cloud =
          noise(x * 0.14, z * 0.14) * 0.55 + noise(x * 0.46, z * 0.46) * 0.3 + noise(x * 1.1, z * 1.1) * 0.15;
        const disk = Math.exp(-r / 53) * (1 - smooth(62, 99, r));
        const lane =
          r < 98
            ? arms[
                Math.round(((z + x * 0.09) * n) / 200 + (n - 1) / 2) * n +
                  Math.round(((x - z * 0.09) * n) / 200 + (n - 1) / 2)
              ]
            : 0;
        bytes[k] = 255 * disk * (0.55 + 0.45 * cloud);
        bytes[k + 1] = 255 * Math.min(1, a * (0.19 + 2.9 * cloud ** 3));
        bytes[k + 2] = 255 * Math.min(1, (0.34 * disk + lane) * (0.09 + 4.6 * cloud ** 3));
        bytes[k + 3] = 255 * Math.min(1, a * smooth(0.64, 0.87, cloud) * 1.7);
      }
    return bytes;
  }
  const api = { densityMap, generateGalaxy, angleAt, armField, dustTransmission, surfaceAt };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
