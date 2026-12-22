import * as THREE from "three";

export interface BlockOptions {
  yaw?: number;
  pitch?: number;
  roll?: number;
  /** Round studs on faces that point straight up. */
  studs?: boolean;
}

const matrix = new THREE.Matrix4();
const normalMatrix = new THREE.Matrix3();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const vertex = new THREE.Vector3();
const normal = new THREE.Vector3();
const tint = new THREE.Color();

const CUBE = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const BALL = new THREE.IcosahedronGeometry(1, 2);
const tubes = new Map<string, THREE.BufferGeometry>();

/** A closed slice of a round pie lying flat, from angle a0 to a1, bottom at y = 0. */
export function pieSlice(radius: number, height: number, a0: number, a1: number): THREE.BufferGeometry {
  const steps = Math.max(2, Math.ceil((a1 - a0) / 0.16));
  const points: number[] = [];
  const triangle = (...corners: number[][]) => corners.forEach((corner) => points.push(...corner));
  const rim = (i: number, y: number) => {
    const angle = a0 + ((a1 - a0) * i) / steps;
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  };
  for (let i = 0; i < steps; i++) {
    triangle([0, height, 0], rim(i + 1, height), rim(i, height));
    triangle([0, 0, 0], rim(i, 0), rim(i + 1, 0));
    triangle(rim(i, 0), rim(i, height), rim(i + 1, height));
    triangle(rim(i, 0), rim(i + 1, height), rim(i + 1, 0));
  }
  triangle([0, 0, 0], [0, height, 0], rim(0, height));
  triangle([0, 0, 0], rim(0, height), rim(0, 0));
  triangle([0, 0, 0], rim(steps, height), [0, height, 0]);
  triangle([0, 0, 0], rim(steps, 0), rim(steps, height));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A house roof: ridge along X, unit size, bottom at y = 0. */
const ROOF = (() => {
  const [a, b, c, d] = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]];
  const [l, r] = [[-0.5, 1, 0], [0.5, 1, 0]];
  const faces = [a, b, r, a, r, l, c, d, l, c, l, r, b, c, r, d, a, l, a, d, c, a, c, b];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(faces.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
})();

/**
 * Collects thousands of coloured blocks into one mesh, so a whole island costs
 * a single draw call.
 */
export class BlockBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  add(geometry: THREE.BufferGeometry, transform: THREE.Matrix4, color: THREE.ColorRepresentation, studs = false) {
    const p = geometry.getAttribute("position");
    const n = geometry.getAttribute("normal");
    const base = this.positions.length / 3;
    normalMatrix.getNormalMatrix(transform);
    tint.set(color);
    for (let i = 0; i < p.count; i++) {
      vertex.fromBufferAttribute(p, i).applyMatrix4(transform);
      normal.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize();
      this.positions.push(vertex.x, vertex.y, vertex.z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.colors.push(tint.r, tint.g, tint.b);
      // The texture corner is blank, so faces mapped to (0, 0) stay smooth.
      if (studs && normal.y > 0.99) this.uvs.push(vertex.x, vertex.z);
      else this.uvs.push(0, 0);
    }
    if (geometry.index) for (let i = 0; i < geometry.index.count; i++) this.indices.push(base + geometry.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.indices.push(base + i);
  }

  /** Places geometry with its origin at (x, y, z). */
  put(geometry: THREE.BufferGeometry, x: number, y: number, z: number, size: [number, number, number], color: THREE.ColorRepresentation, o: BlockOptions = {}) {
    rotation.setFromEuler(euler.set(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0));
    matrix.compose(position.set(x, y, z), rotation, scale.set(...size));
    this.add(geometry, matrix, color, o.studs);
  }

  /** y is the bottom of the block. */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation, o?: BlockOptions) {
    this.put(CUBE, x, y, z, [sx, sy, sz], color, o);
  }

  roof(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation, o?: BlockOptions) {
    this.put(ROOF, x, y, z, [sx, sy, sz], color, o);
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: THREE.ColorRepresentation) {
    this.put(BALL, x, y, z, [rx, ry, rz], color);
  }

  /** Cylinder or cone; y is the bottom. */
  tube(x: number, y: number, z: number, top: number, bottom: number, height: number, color: THREE.ColorRepresentation, o: BlockOptions & { sides?: number } = {}) {
    const wide = Math.max(top, bottom);
    const key = `${(top / wide).toFixed(3)}|${(bottom / wide).toFixed(3)}|${o.sides ?? 16}`;
    let geometry = tubes.get(key);
    if (!geometry) {
      geometry = new THREE.CylinderGeometry(top / wide, bottom / wide, 1, o.sides ?? 16).translate(0, 0.5, 0);
      tubes.set(key, geometry);
    }
    this.put(geometry, x, y, z, [wide, height, wide], color, o);
  }

  /** Flat polygon with straight walls below it, coloured in layers like a cake. */
  slab(outline: [number, number][], top: number, layers: { depth: number; color: number }[], color: THREE.ColorRepresentation) {
    const contour = outline.map(([x, z]) => new THREE.Vector2(x, z));
    const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
    const base = this.positions.length / 3;
    const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, studs: boolean) => {
      this.positions.push(x, y, z);
      this.normals.push(nx, ny, nz);
      this.colors.push(tint.r, tint.g, tint.b);
      this.uvs.push(studs ? x : 0, studs ? z : 0);
    };
    tint.set(color);
    for (const [x, z] of outline) push(x, top, z, 0, 1, 0, true);
    for (const [a, b, c] of triangles) {
      const cross = (contour[b].y - contour[a].y) * (contour[c].x - contour[a].x) - (contour[b].x - contour[a].x) * (contour[c].y - contour[a].y);
      if (cross > 0) this.indices.push(base + a, base + b, base + c);
      else this.indices.push(base + a, base + c, base + b);
    }
    const area = THREE.ShapeUtils.area(contour);
    let y = top;
    for (const layer of layers) {
      tint.set(layer.color);
      for (let i = 0; i < outline.length; i++) {
        const [x0, z0] = outline[i];
        const [x1, z1] = outline[(i + 1) % outline.length];
        const length = Math.hypot(x1 - x0, z1 - z0) || 1;
        const side = area > 0 ? 1 : -1;
        const nx = ((z1 - z0) / length) * side;
        const nz = (-(x1 - x0) / length) * side;
        const at = this.positions.length / 3;
        push(x0, y, z0, nx, 0, nz, false);
        push(x1, y, z1, nx, 0, nz, false);
        push(x1, y - layer.depth, z1, nx, 0, nz, false);
        push(x0, y - layer.depth, z0, nx, 0, nz, false);
        if (area > 0) this.indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
        else this.indices.push(at, at + 2, at + 1, at, at + 3, at + 2);
      }
      y -= layer.depth;
    }
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    return geometry;
  }

  mesh(material: THREE.Material, shadows = true): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geometry(), material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    return mesh;
  }
}

function studTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  const disc = (x: number, y: number, r: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  g.fillStyle = "#f4f4f4";
  g.fillRect(0, 0, 128, 128);
  disc(69, 71, 36, "#cfcfcf");
  disc(64, 64, 34, "#ffffff");
  disc(65, 66, 30, "#f1f1f1");
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The plastic-brick look shared by everything solid in the world. */
export function createBrickMaterial(): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ vertexColors: true, map: studTexture() });
}
