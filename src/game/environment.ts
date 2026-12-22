import * as THREE from "three";
import { BlockBuilder, pieSlice } from "./builder";
import { crossFrames, sliceOutline, SLICES } from "./layout";

const SKY_TOP = new THREE.Color("#2f9be8");
const SKY_LOW = new THREE.Color("#d5f1ff");
const FOG_NEAR = 130;
const FOG_FAR = 460;

/** Tileable web of thin lines, scrolled twice to suggest moving water. */
function rippleTexture(): THREE.Texture {
  const size = 256;
  const cells = 7;
  const points: [number, number][] = [];
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < cells * cells; i++) points.push([next(), next()]);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const image = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells;
      const v = (y / size) * cells;
      let first = 9;
      let second = 9;
      for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) {
        for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
          const [px, py] = points[((j + cells) % cells) * cells + ((i + cells) % cells)];
          const d = Math.hypot(i + px - u, j + py - v);
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) second = d;
        }
      }
      const line = 255 * Math.max(0, 1 - (second - first) * 5.5);
      image.data.set([line, line, line, 255], (y * size + x) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function liquidMaterial(map: THREE.Texture, colors: { deep: string; light: string }, speed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: map },
      time: { value: 0 },
      speed: { value: speed },
      deep: { value: new THREE.Color(colors.deep) },
      light: { value: new THREE.Color(colors.light) },
      fogColor: { value: SKY_LOW },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform sampler2D map;
      uniform float time, speed;
      uniform vec3 deep, light, fogColor;
      varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz * 0.028;
        float t = time * speed;
        float a = texture2D(map, p + vec2(t, t * 0.7)).r;
        float b = texture2D(map, p * 1.6 + vec2(-t * 0.8, t * 0.5)).r;
        float far = distance(vWorld, cameraPosition);
        float ripple = smoothstep(0.25, 1.15, a + b * 0.75) * (1.0 - smoothstep(60.0, 260.0, far));
        vec3 color = mix(deep, light, ripple * 0.75);
        color = mix(color, fogColor, smoothstep(${FOG_NEAR.toFixed(1)}, ${FOG_FAR.toFixed(1)}, far));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export class Environment {
  readonly sun = new THREE.DirectionalLight(0xfff4de, 2.35);
  private water: THREE.ShaderMaterial;
  private lava: THREE.ShaderMaterial;
  private clouds = new THREE.Group();
  private foam: THREE.MeshBasicMaterial;

  constructor(private scene: THREE.Scene) {
    scene.fog = new THREE.Fog(SKY_LOW, FOG_NEAR, FOG_FAR);
    scene.background = SKY_LOW;

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(600, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { high: { value: SKY_TOP }, low: { value: SKY_LOW } },
        vertexShader: "varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform vec3 high, low; varying float h; void main() { gl_FragColor = vec4(mix(low, high, smoothstep(0.02, 0.55, h)), 1.0);\n#include <colorspace_fragment>\n}",
      }),
    );
    sky.renderOrder = -1;
    scene.add(sky);

    scene.add(new THREE.HemisphereLight(0xeaf6ff, 0xd9cdbb, 2.05));
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 220;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    const area = this.sun.shadow.camera;
    area.left = area.bottom = -42;
    area.right = area.top = 42;
    scene.add(this.sun, this.sun.target);

    const ripples = rippleTexture();
    this.water = liquidMaterial(ripples, { deep: "#1597cf", light: "#7fe0f5" }, 0.012);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), this.water);
    scene.add(sea);

    // The last channel is filled with lava instead of water.
    this.lava = liquidMaterial(ripples, { deep: "#e8431a", light: "#ffd04a" }, 0.02);
    const channel = new THREE.Mesh(new THREE.PlaneGeometry(33, 124).rotateX(-Math.PI / 2), this.lava);
    const f = crossFrames[4];
    const shift = 96 - 108;
    channel.position.set(f.x + f.bx * shift, 0.5, f.z + f.bz * shift);
    channel.rotation.y = f.yaw;
    scene.add(channel);

    this.foam = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false });
    for (let i = 0; i < SLICES; i++) {
      const outer = sliceOutline(i, 1.5);
      const inner = sliceOutline(i, -0.4);
      const points: number[] = [];
      outer.forEach(([x, z], n) => {
        const next = (n + 1) % outer.length;
        const corner = ([px, pz]: [number, number]) => [px, 0.06, pz];
        points.push(...corner([x, z]), ...corner(inner[n]), ...corner(outer[next]));
        points.push(...corner(outer[next]), ...corner(inner[n]), ...corner(inner[next]));
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      const ring = new THREE.Mesh(geometry, this.foam);
      ring.material.side = THREE.DoubleSide;
      scene.add(ring);
    }

    this.addClouds();
  }

  private addClouds() {
    const builder = new BlockBuilder();
    let seed = 99;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26; i++) {
      const angle = (i / 26) * Math.PI * 2 + next() * 0.2;
      const r = 120 + next() * 210;
      const y = 58 + next() * 34;
      const size = 7 + next() * 9;
      const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
      builder.box(x, y, z, size * 2.1, size * 0.42, size, 0xffffff);
      builder.box(x + size * 0.2, y + size * 0.3, z, size * 1.1, size * 0.42, size * 0.8, 0xffffff);
      builder.box(x - size * 0.6, y + size * 0.14, z + size * 0.35, size * 0.8, size * 0.36, size * 0.7, 0xffffff);
    }
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x9fc4dc, emissiveIntensity: 0.55, fog: false });
    this.clouds.add(builder.mesh(material, false));
    this.scene.add(this.clouds);
  }

  setShadows(size: number) {
    this.sun.castShadow = size > 0;
    if (size > 0 && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  draw(time: number, focus: THREE.Vector3) {
    this.water.uniforms.time.value = time;
    this.lava.uniforms.time.value = time;
    this.foam.opacity = 0.5 + Math.sin(time * 1.6) * 0.14;
    this.clouds.rotation.y = time * 0.004;
    // Snap to whole shadow texels, otherwise edges shimmer while walking.
    const texel = 84 / this.sun.shadow.mapSize.x;
    const x = Math.round(focus.x / texel) * texel;
    const z = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(x, focus.y, z);
    this.sun.position.set(x + 48, focus.y + 78, z + 52);
  }
}

/**
 * The giant pizza above the tower is a scoreboard: every correct answer puts
 * one slice back, visible from anywhere on the map.
 */
export class ScorePie {
  readonly group = new THREE.Group();
  private slices: THREE.Mesh[] = [];
  private ghosts: THREE.Mesh[] = [];
  private grow: number[] = [];
  private ghostMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false });

  constructor(private brick: THREE.Material) {
    this.group.position.set(0, 47, 0);
    this.setTotal(10);
  }

  setTotal(total: number) {
    for (const mesh of [...this.slices, ...this.ghosts]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.slices = [];
    this.ghosts = [];
    this.grow = [];
    const step = (Math.PI * 2) / total;
    for (let i = 0; i < total; i++) {
      const from = -Math.PI / 2 + i * step;
      const middle = from + step / 2;
      const upright = { pitch: Math.PI / 2 };
      const builder = new BlockBuilder();
      const gap = Math.min(0.02, step * 0.05);
      builder.put(pieSlice(14, 1.6, from + gap, from + step - gap), 0, 0, -0.8, [1, 1, 1], 0xc87a2a, upright);
      builder.put(pieSlice(12, 0.3, from + gap, from + step - gap), 0, 0, 0.7, [1, 1, 1], 0xffc845, upright);
      const room = Math.min(1.7, 9 * Math.sin(Math.min(step, 3) / 2) * 0.6);
      builder.tube(Math.cos(middle) * 9, -Math.sin(middle) * 9, 0.95, room, room, 0.2, 0xcf3a2c, { ...upright, sides: 18 });
      if (step > 0.4) builder.tube(Math.cos(middle) * 5, -Math.sin(middle) * 5, 0.95, room * 0.6, room * 0.6, 0.2, 0xcf3a2c, { ...upright, sides: 18 });
      const slice = builder.mesh(this.brick, false);
      slice.visible = false;
      const ghost = new THREE.Mesh(pieSlice(13.6, 0.3, from + gap * 2, from + step - gap * 2).rotateX(Math.PI / 2), this.ghostMaterial);
      this.group.add(slice, ghost);
      this.slices.push(slice);
      this.ghosts.push(ghost);
      this.grow.push(0);
    }
  }

  /** Slices appear in the order they are earned, like the pie in the corner of the screen. */
  setScore(correct: number) {
    this.slices.forEach((slice, i) => {
      slice.visible = i < correct;
      this.ghosts[i].visible = i >= correct;
      if (!slice.visible) this.grow[i] = 0;
    });
  }

  draw(time: number, dt: number, viewer: THREE.Vector3) {
    this.group.lookAt(viewer.x, 47, viewer.z);
    this.group.rotateZ(Math.sin(time * 0.6) * 0.05);
    this.group.position.y = 47 + Math.sin(time * 0.8) * 0.6;
    this.slices.forEach((slice, i) => {
      if (!slice.visible || this.grow[i] >= 1) return;
      this.grow[i] = Math.min(1, this.grow[i] + dt * 1.8);
      const k = this.grow[i];
      slice.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.35);
    });
  }
}
