import * as THREE from "three";

interface Bit {
  life: number;
  span: number;
  size: number;
  gravity: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  rotation: THREE.Euler;
}

const LIMIT = 320;
const PARTY = ["#e13b2b", "#ffc81f", "#23a455", "#0f73d4", "#f07f13", "#ff7aa8"];
const spread = (size: number) => (Math.random() - 0.5) * size;

/** One pool of little blocks used for confetti, splashes, dust and falling apart. */
export class Effects {
  private mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), LIMIT);
  private bits: Bit[] = [];
  private next = 0;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.mesh.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < LIMIT; i++) {
      this.bits.push({
        life: 0,
        span: 1,
        size: 0,
        gravity: 0,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        rotation: new THREE.Euler(),
      });
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.color.set("#ffffff"));
    }
    scene.add(this.mesh);
  }

  private emit(x: number, y: number, z: number, velocity: [number, number, number], size: number, color: string, span: number, gravity = 18) {
    const index = this.next;
    this.next = (index + 1) % LIMIT;
    const bit = this.bits[index];
    bit.life = bit.span = span;
    bit.size = size;
    bit.gravity = gravity;
    bit.position.set(x, y, z);
    bit.velocity.set(...velocity);
    bit.spin.set(spread(14), spread(14), spread(14));
    bit.rotation.set(spread(6), spread(6), spread(6));
    this.mesh.setColorAt(index, this.color.set(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  confetti(x: number, y: number, z: number, count = 60) {
    for (let i = 0; i < count; i++) {
      this.emit(x + spread(2), y + 1, z + spread(2), [spread(11), 8 + Math.random() * 8, spread(11)], 0.12 + Math.random() * 0.14, PARTY[i % PARTY.length], 1.6 + Math.random(), 14);
    }
  }

  splash(x: number, y: number, z: number, hot: boolean) {
    for (let i = 0; i < 26; i++) {
      const color = hot ? (i % 2 ? "#ff7a26" : "#ffd04a") : i % 3 ? "#c9f3ff" : "#ffffff";
      this.emit(x + spread(1), y + 0.2, z + spread(1), [spread(7), 5 + Math.random() * 6, spread(7)], 0.12 + Math.random() * 0.2, color, 0.8 + Math.random() * 0.4, 22);
    }
  }

  dust(x: number, y: number, z: number, count = 7) {
    for (let i = 0; i < count; i++) {
      this.emit(x + spread(0.6), y + 0.1, z + spread(0.6), [spread(4), 0.6 + Math.random() * 1.4, spread(4)], 0.1 + Math.random() * 0.1, "#ffffff", 0.4, 3);
    }
  }

  /** The character comes apart into its own blocks. */
  shatter(x: number, y: number, z: number, colors: string[]) {
    colors.forEach((color, i) => {
      this.emit(x + spread(0.5), y + 0.4 + i * 0.25, z + spread(0.5), [spread(9), 6 + Math.random() * 5, spread(9)], 0.42, color, 1.2, 24);
    });
  }

  draw(dt: number) {
    for (let i = 0; i < LIMIT; i++) {
      const bit = this.bits[i];
      if (bit.life <= 0) continue;
      bit.life -= dt;
      bit.velocity.y -= bit.gravity * dt;
      bit.position.addScaledVector(bit.velocity, dt);
      bit.rotation.x += bit.spin.x * dt;
      bit.rotation.y += bit.spin.y * dt;
      bit.rotation.z += bit.spin.z * dt;
      this.dummy.position.copy(bit.position);
      this.dummy.rotation.copy(bit.rotation);
      this.dummy.scale.setScalar(bit.life > 0 ? bit.size * Math.min(1, (bit.life / bit.span) * 2.5) : 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
