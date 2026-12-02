import type { Pose } from './ascii-model';

type Point = [x: number, y: number];
type Vertex = [x: number, y: number, z: number];
type Material = 'body' | 'lip' | 'recess' | 'optic';
type Face = {
  a: number; b: number; c: number;
  nx: number; ny: number; nz: number;
  material: Material;
};

const vertices: Vertex[] = [];
const jaws: number[] = [];
const faces: Face[] = [];

function face(indices: number[], material: Material) {
  const [a, b, c] = indices.map((index) => vertices[index]);
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz);
  for (let index = 1; index + 1 < indices.length; index++) {
    faces.push({
      a: indices[0], b: indices[index], c: indices[index + 1],
      nx: nx / length, ny: ny / length, nz: nz / length, material,
    });
  }
}

function outline(width: number, height: number, cut: number): Point[] {
  return [
    [-width + cut, -height], [width - cut, -height], [width, -height + cut],
    [width, height - cut], [width - cut, height], [-width + cut, height],
    [-width, height - cut], [-width, -height + cut],
  ];
}

// The two halves of the front casting are separate solids, with real walls inside the slit.
function jawOutline(width: number, height: number, cut: number, jaw: number): Point[] {
  const points: Point[] = [
    [-width, 0.19], [width, 0.19], [width, height - cut],
    [width - cut, height], [-width + cut, height], [-width, height - cut],
  ];
  return jaw > 0 ? points : points.map(([x, y]): Point => [x, -y]).reverse();
}

type Section = [z: number, halfWidth: number, halfHeight: number, chamfer: number];
function shell(sections: Section[], wall: Material, cap: Material = wall, jaw = 0) {
  const rings = sections.map(([z, w, h, cut]) => {
    const points = jaw ? jawOutline(w, h, cut, jaw) : outline(w, h, cut);
    return points.map(([x, y]) => {
      vertices.push([x, y, z]);
      jaws.push(jaw);
      return vertices.length - 1;
    });
  });

  face(rings[0].slice().reverse(), cap);
  face(rings[rings.length - 1], cap);
  for (let section = 0; section + 1 < rings.length; section++) {
    const back = rings[section], front = rings[section + 1];
    const bevel = section === 0 || section === rings.length - 2;
    for (let i = 0; i < back.length; i++) {
      const next = (i + 1) % back.length;
      const insideSlit = jaw > 0 ? i === 0 : jaw < 0 && i === back.length - 2;
      face([back[i], back[next], front[next], front[i]], insideSlit ? 'recess' : bevel && wall === 'body' ? 'lip' : wall);
    }
  }
}

// Rear housing, wider heat collar, then a split optical head. Narrow necks join the castings.
shell([[-1.12, 1.04, 0.63, 0.20], [-0.94, 1.23, 0.79, 0.24], [-0.59, 1.23, 0.79, 0.24], [-0.52, 1.14, 0.70, 0.21]], 'body');
shell([[-0.65, 1.09, 0.66, 0.19], [-0.36, 1.09, 0.66, 0.19]], 'recess');
shell([[-0.44, 1.31, 0.813, 0.24], [-0.29, 1.49, 0.96, 0.29], [0.18, 1.49, 0.96, 0.29], [0.28, 1.37, 0.86, 0.26]], 'body');
shell([[0.19, 1.30, 0.79, 0.21], [0.50, 1.30, 0.79, 0.21]], 'recess');

for (const jaw of [-1, 1]) {
  shell([[0.38, 1.48, 0.92, 0.25], [0.53, 1.72, 1.13, 0.32], [0.94, 1.72, 1.13, 0.32], [1.13, 1.52, 0.96, 0.27]], 'body', 'body', jaw);
}
shell([[0.49, 1.30, 0.089, 0.028], [0.76, 1.36, 0.089, 0.028], [0.83, 1.29, 0.064, 0.024]], 'optic');

const materialLight: Record<Material, number> = { body: 0.85, lip: 1, recess: 0.27, optic: 0.85 };

export function createRaster(columns: number, rows: number, cellAspect = 0.62) {
  const depth = new Float32Array(columns * rows);
  const light = new Float32Array(depth.length);
  const optics = new Uint8Array(depth.length);
  const px = new Float64Array(vertices.length);
  const py = new Float64Array(vertices.length);
  const pz = new Float64Array(vertices.length);

  function render(pose: Pose) {
    const cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw);
    const cx = Math.cos(pose.pitch), sx = Math.sin(pose.pitch);
    const cr = Math.cos(pose.roll), sr = Math.sin(pose.roll);
    const scale = Math.min(columns / 4.65, rows / (4.1 * cellAspect));
    depth.fill(0);

    for (let index = 0; index < vertices.length; index++) {
      const [x, baseY, z] = vertices[index];
      const y = baseY + jaws[index] * pose.aperture;
      const xx = cy * x + sy * z;
      const zz = cy * z - sy * x;
      const yy = cx * y - sx * zz;
      const inverseDepth = 1 / (10.5 - (sx * y + cx * zz));
      const zoom = 10.5 * inverseDepth;
      px[index] = columns / 2 + scale * zoom * (cr * xx - sr * yy);
      py[index] = rows * 0.48 - cellAspect * scale * zoom * (sr * xx + cr * yy);
      pz[index] = inverseDepth;
    }

    for (const { a, b, c, nx, ny, nz, material } of faces) {
      const ax = px[a], ay = py[a], bx = px[b], by = py[b], dx = px[c], dy = py[c];
      const area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
      if (area > -0.00001) continue; // Screen Y is inverted. Cull backs and edge-on faces.

      const left = Math.max(0, Math.ceil(Math.min(ax, bx, dx) - 0.5));
      const right = Math.min(columns - 1, Math.floor(Math.max(ax, bx, dx) - 0.5));
      const top = Math.max(0, Math.ceil(Math.min(ay, by, dy) - 0.5));
      const bottom = Math.min(rows - 1, Math.floor(Math.max(ay, by, dy) - 0.5));

      // One directional light from above left, plus a low fill. The slit has its own optical insert.
      const xx = cy * nx + sy * nz, zz = cy * nz - sy * nx;
      const yy = cx * ny - sx * zz, normalZ = sx * ny + cx * zz;
      const diffuse = Math.max(0, -0.45 * (cr * xx - sr * yy) + 0.68 * (sr * xx + cr * yy) + 0.57 * normalZ);
      const optic = material === 'optic';
      const brightness = optic ? 0.72 + pose.light : (0.33 + 0.62 * diffuse + pose.light) * materialLight[material];
      const ux = (dy - ay) / area, uy = -(dx - ax) / area;
      const vx = -(by - ay) / area, vy = (bx - ax) / area;

      const za = pz[a], du = pz[b] - za, dv = pz[c] - za;
      for (let row = top; row <= bottom; row++) {
        const y = row + 0.5 - ay;
        const x = left + 0.5 - ax;
        let u = ux * x + uy * y;
        let v = vx * x + vy * y;
        let cell = row * columns + left;
        for (let column = left; column <= right; column++, cell++, u += ux, v += vx) {
          if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
          const z = za + u * du + v * dv;
          if (z <= depth[cell]) continue;
          depth[cell] = z;
          light[cell] = Math.min(1, brightness * (0.85 + 0.14 * z * 10.5));
          optics[cell] = Number(optic);
        }
      }
    }
  }

  return { columns, rows, depth, light, optics, render };
}
