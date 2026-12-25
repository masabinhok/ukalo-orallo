import * as THREE from 'three';

const NEXT = new THREE.Color(0xd9952f), LATER = new THREE.Color(0xf0e6d2), START = new THREE.Color(0x8c2f1e);

/** Bamboo poles with a cloth banner over the road. Only the next two gates are shown. */
export class GateMarkers {
  constructor(env, terrain, gates) {
    this.group = new THREE.Group();
    const bamboo = env.patch(new THREE.MeshStandardMaterial({ color: 0xa98b52, roughness: 0.7 }));
    const pole = new THREE.CylinderGeometry(0.055, 0.075, 6, 10).translate(0, 2.4, 0);
    this.items = gates.map((g) => {
      const root = new THREE.Group();
      root.position.set(g.x, 0, g.z);
      root.rotation.y = g.yaw;
      const half = g.width / 2, tops = [];
      for (const s of [-1, 1]) {
        const m = new THREE.Mesh(pole, bamboo);
        const wx = g.x + Math.cos(g.yaw) * half * s, wz = g.z - Math.sin(g.yaw) * half * s;
        m.position.set(half * s, terrain.heightAt(wx, wz), 0);
        m.castShadow = true;
        tops.push(m.position.y + 5.2);
        root.add(m);
      }
      // Slightly sagging banner between the poles.
      const cloth = new THREE.PlaneGeometry(g.width, 0.85, 24, 2);
      const p = cloth.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = p.getX(i) / half;
        p.setY(i, p.getY(i) + tops[0] + ((tops[1] - tops[0]) * (t + 1)) / 2 - 0.45 * (1 - t * t));
        p.setZ(i, Math.sin(t * 7) * 0.09);
      }
      cloth.computeVertexNormals();
      const material = env.patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }));
      const banner = new THREE.Mesh(cloth, material);
      banner.castShadow = true;
      root.add(banner);
      this.group.add(root);
      return { root, material };
    });
  }

  show(race) {
    this.items.forEach((g, i) => {
      if (!race) { g.root.visible = false; return; }
      const starting = race.state === 'countdown';
      const isNext = starting ? i === 0 : i === race.nextIndex;
      const after = starting ? i === 1 : i === (race.nextIndex + 1) % race.gates.length && race.passed + 1 < race.total;
      g.root.visible = race.state !== 'finished' && (isNext || after);
      g.material.color.copy(i === 0 ? START : isNext ? NEXT : LATER);
      g.material.emissive.copy(g.material.color).multiplyScalar(isNext ? 0.35 : 0);
    });
  }
}
