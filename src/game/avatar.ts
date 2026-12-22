import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { PANTS, SHIRTS, SKINS } from "@/lib/avatar";
import type { AvatarConfig } from "@/lib/types";
import { BlockBuilder } from "./builder";
import { INK } from "./labels";

export const ANIM = { stand: 0, run: 1, air: 2, wave: 3, dance: 4, cheer: 5 } as const;

export interface Motion {
  speed: number;
  air: boolean;
  action: number;
}

const HAIR = "#2a1c17";
const material = new THREE.MeshLambertMaterial({ vertexColors: true });
const identity = new THREE.Matrix4();

const rounded = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);
const shapes = {
  head: rounded(0.58, 0.54, 0.54, 0.12),
  torso: rounded(0.82, 0.74, 0.44, 0.06),
  sleeve: rounded(0.29, 0.34, 0.36, 0.05).translate(0, -0.13, 0),
  arm: rounded(0.25, 0.5, 0.3, 0.06).translate(0, -0.42, 0),
  leg: rounded(0.38, 0.6, 0.4, 0.05).translate(0, -0.26, 0),
  shoe: rounded(0.4, 0.17, 0.5, 0.05).translate(0, -0.555, 0.04),
};

function part(build: (b: BlockBuilder) => void): THREE.Mesh {
  const builder = new BlockBuilder();
  build(builder);
  return builder.mesh(material);
}

function faceTexture(kind: number): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.fillStyle = g.strokeStyle = INK;
  g.lineCap = "round";
  g.lineWidth = 7;
  const eye = (x: number) => {
    g.beginPath();
    g.ellipse(x, 50, 8, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(x + 3, 45, 3, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  const arc = (x: number, y: number, r: number, from: number, to: number) => {
    g.beginPath();
    g.arc(x, y, r, from, to);
    g.stroke();
  };
  eye(38);
  if (kind === 3) arc(90, 56, 11, Math.PI * 1.15, Math.PI * 1.85);
  else eye(90);
  if (kind === 1) {
    g.beginPath();
    g.moveTo(40, 78);
    g.quadraticCurveTo(64, 116, 88, 78);
    g.closePath();
    g.fill();
    g.fillStyle = "#e4574a";
    g.beginPath();
    g.ellipse(64, 92, 12, 6, 0, 0, Math.PI * 2);
    g.fill();
  } else arc(64, 70, 20, Math.PI * 0.18, Math.PI * 0.82);
  if (kind === 2) {
    g.lineWidth = 6;
    arc(38, 50, 21, 0, Math.PI * 2);
    arc(90, 50, 21, 0, Math.PI * 2);
    g.beginPath();
    g.moveTo(59, 48);
    g.lineTo(69, 48);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const faces = new Map<number, THREE.MeshLambertMaterial>();
function faceMaterial(kind: number) {
  let result = faces.get(kind);
  if (!result) {
    result = new THREE.MeshLambertMaterial({ map: faceTexture(kind), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
    faces.set(kind, result);
  }
  return result;
}

/** Headwear, drawn around a head whose centre is the origin. */
function buildHeadwear(b: BlockBuilder, kind: number) {
  switch (kind) {
    case 0:
      b.box(0, 0.16, -0.02, 0.64, 0.18, 0.62, HAIR);
      b.box(0, -0.08, -0.25, 0.64, 0.26, 0.14, HAIR);
      b.box(-0.14, 0.12, 0.27, 0.34, 0.12, 0.08, HAIR);
      break;
    case 1:
      b.box(0, 0.16, -0.02, 0.66, 0.18, 0.64, HAIR);
      b.box(0, -0.52, -0.27, 0.66, 0.72, 0.16, HAIR);
      b.box(-0.31, -0.34, -0.06, 0.09, 0.54, 0.4, HAIR);
      b.box(0.31, -0.34, -0.06, 0.09, 0.54, 0.4, HAIR);
      b.ball(0.24, 0.36, 0.05, 0.1, 0.07, 0.07, "#e13b2b");
      b.ball(0.38, 0.36, 0.05, 0.1, 0.07, 0.07, "#e13b2b");
      break;
    case 2: {
      const cloth = "#f3f5f7";
      b.box(0, 0.17, -0.02, 0.68, 0.17, 0.64, cloth);
      b.box(0, -0.3, -0.25, 0.68, 0.5, 0.16, cloth);
      b.box(-0.31, -0.3, 0, 0.09, 0.5, 0.54, cloth);
      b.box(0.31, -0.3, 0, 0.09, 0.5, 0.54, cloth);
      b.box(0, -0.36, 0.05, 0.66, 0.13, 0.54, cloth);
      b.box(0, -0.62, 0.02, 0.88, 0.28, 0.56, cloth);
      break;
    }
    case 3:
      b.box(0, 0.16, -0.02, 0.64, 0.24, 0.62, "#c2261c");
      b.box(0, 0.16, 0.4, 0.56, 0.06, 0.3, "#c2261c");
      b.box(0, 0.22, 0.29, 0.18, 0.14, 0.04, "#ffc81f");
      break;
    case 4:
      b.tube(0, 0.15, 0, 0.31, 0.34, 0.27, "#1b1d25", { sides: 20 });
      break;
    case 5:
      b.tube(0, 0.16, 0, 0.03, 0.74, 0.4, "#e2b45c", { sides: 20 });
      b.tube(0, 0.14, 0, 0.75, 0.75, 0.04, "#c08f3a", { sides: 20 });
      break;
    case 6:
      b.tube(0, 0.15, 0, 0.33, 0.33, 0.22, "#ffffff", { sides: 20 });
      b.ball(0, 0.48, 0, 0.42, 0.2, 0.42, "#ffffff");
      b.ball(0.16, 0.58, 0.08, 0.22, 0.16, 0.22, "#f1f4f7");
      break;
    default:
      b.tube(0, 0.2, 0, 0.34, 0.33, 0.16, "#ffc81f", { sides: 20 });
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + Math.PI / 2;
        b.tube(Math.cos(angle) * 0.29, 0.35, Math.sin(angle) * 0.29, 0, 0.09, 0.2, "#ffc81f", { sides: 6 });
      }
      b.ball(0, 0.29, 0.33, 0.06, 0.06, 0.04, "#e13b2b");
  }
}

/** A blocky six-piece character. The root sits between the feet and looks along +Z. */
export class Avatar {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly limbs = { armL: new THREE.Group(), armR: new THREE.Group(), legL: new THREE.Group(), legR: new THREE.Group() };
  private parts: THREE.Mesh[] = [];
  private stride = 0;
  private clock = Math.random() * 10;
  colors: string[] = [];

  constructor(config: AvatarConfig) {
    this.root.add(this.body);
    this.head.position.y = 1.62;
    this.limbs.armL.position.set(0.55, 1.3, 0);
    this.limbs.armR.position.set(-0.55, 1.3, 0);
    this.limbs.legL.position.set(0.205, 0.64, 0);
    this.limbs.legR.position.set(-0.205, 0.64, 0);
    this.body.add(this.head, ...Object.values(this.limbs));
    this.setConfig(config);
  }

  setConfig(config: AvatarConfig) {
    for (const mesh of this.parts) {
      mesh.removeFromParent();
      if (mesh.material === material) mesh.geometry.dispose();
    }
    const skin = SKINS[config.skin].hex;
    const shirt = SHIRTS[config.shirt].hex;
    const pants = PANTS[config.pants].hex;
    this.colors = [skin, shirt, shirt, pants, pants, skin];

    const head = part((b) => {
      b.add(shapes.head, identity, skin);
      buildHeadwear(b, config.head);
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), faceMaterial(config.face));
    face.position.set(0, -0.01, 0.275);
    this.head.add(head, face);

    const torso = part((b) => {
      b.add(shapes.torso, identity.clone().setPosition(0, 1, 0), shirt);
      b.box(0, 0.62, 0, 0.84, 0.1, 0.46, "#2a2f3a");
      if (config.shirt === 0) {
        // Red school tie for the white uniform shirt.
        b.box(0, 1.24, 0.225, 0.14, 0.09, 0.05, "#c2261c");
        b.box(0, 0.92, 0.22, 0.12, 0.34, 0.03, "#c2261c");
      }
    });
    this.body.add(torso);

    const arm = () =>
      part((b) => {
        b.add(shapes.arm, identity, skin);
        b.add(shapes.sleeve, identity, shirt);
      });
    const leg = () =>
      part((b) => {
        b.add(shapes.leg, identity, pants);
        b.add(shapes.shoe, identity, "#23262f");
      });
    const limbs = [arm(), arm(), leg(), leg()];
    Object.values(this.limbs).forEach((group, i) => group.add(limbs[i]));
    this.parts = [head, face, torso, ...limbs];
  }

  animate(dt: number, motion: Motion) {
    this.clock += dt;
    this.stride += motion.speed * dt * 1.35;
    const pace = Math.min(1, motion.speed / 5);
    const swing = Math.sin(this.stride) * pace * 0.95;
    const t = this.clock;

    let armL = -swing;
    let armR = swing;
    let legL = swing;
    let legR = -swing;
    let sideL = 0.04 + Math.sin(t * 2) * 0.025;
    let sideR = -sideL;
    let lift = Math.abs(Math.cos(this.stride)) * pace * 0.07;
    let turn = 0;
    let tilt = pace * 0.06;

    if (motion.air) {
      armL = armR = -2.7;
      legL = 0.45;
      legR = -0.35;
      lift = 0;
    } else if (motion.action === ANIM.wave) {
      armR = -2.75;
      sideR = Math.sin(t * 9) * 0.35 - 0.2;
    } else if (motion.action === ANIM.dance) {
      const beat = t * 7;
      armL = -1.4 + Math.sin(beat) * 1.1;
      armR = -1.4 - Math.sin(beat) * 1.1;
      legL = Math.max(0, Math.sin(beat)) * -0.5;
      legR = Math.max(0, -Math.sin(beat)) * -0.5;
      turn = Math.sin(beat / 2) * 0.55;
      lift = Math.abs(Math.sin(beat)) * 0.12;
    } else if (motion.action === ANIM.cheer) {
      armL = armR = -2.8 + Math.sin(t * 12) * 0.25;
      sideL = 0.25;
      sideR = -0.25;
      lift = Math.abs(Math.sin(t * 6)) * 0.35;
    } else tilt += Math.sin(t * 1.7) * 0.012;

    const blend = 1 - Math.exp(-dt * 16);
    const ease = (group: THREE.Group, x: number, z = 0) => {
      group.rotation.x += (x - group.rotation.x) * blend;
      group.rotation.z += (z - group.rotation.z) * blend;
    };
    ease(this.limbs.armL, armL, sideL);
    ease(this.limbs.armR, armR, sideR);
    ease(this.limbs.legL, legL);
    ease(this.limbs.legR, legR);
    ease(this.body, tilt);
    this.body.rotation.y += (turn - this.body.rotation.y) * blend;
    this.body.position.y += (lift - this.body.position.y) * blend;
    this.head.rotation.x = -tilt * 0.8;
  }

  setShadows(on: boolean) {
    for (const mesh of this.parts) if (mesh.material === material) mesh.castShadow = on;
  }

  dispose() {
    this.root.removeFromParent();
    for (const mesh of this.parts) if (mesh.material === material) mesh.geometry.dispose();
  }
}
