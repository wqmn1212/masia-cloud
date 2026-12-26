// 부품함 그림: 부품 메시를 작은 화면에 한 번 그려 이미지로 쓴다
import * as THREE from 'three';
import { STD_PARTS } from '@/lib/cad/stdParts';

/** @param list [{ key, mesh: { V, F, N }, color, lie }] → { [key]: PNG 주소 } */
function draw(list, size) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), out = {};
  renderer.setSize(size, size, false);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.1, 5000);
  cam.up.set(0, 0, 1);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(0.6, -1, 1.2); scene.add(sun);
  for (const { key, mesh: m, color, lie } of list) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(m.V, 3));
    geo.setIndex(new THREE.BufferAttribute(m.F, 1));
    if (m.N) geo.setAttribute('normal', new THREE.BufferAttribute(m.N, 3)); else geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.15 }), mesh = new THREE.Mesh(geo, mat);
    if (lie) mesh.rotation.x = Math.PI / 2;
    scene.add(mesh);
    const b = new THREE.Box3().setFromObject(mesh), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length();
    cam.near = r / 50; cam.updateProjectionMatrix();
    cam.position.copy(c).add(new THREE.Vector3(0.75, -1.2, 0.85).normalize().multiplyScalar(r * 2.05)); cam.lookAt(c);
    renderer.render(scene, cam);
    out[key] = renderer.domElement.toDataURL('image/png');
    scene.remove(mesh); geo.dispose(); mat.dispose();
  }
  renderer.dispose(); renderer.forceContextLoss();
  return out;
}

const cache = {};
export function drawThumbs(store, keys, size = 112) {
  const todo = keys.filter((k) => !cache[k] && store.get(`std:${k}`));
  if (todo.length) Object.assign(cache, draw(todo.map((k) => ({ key: k, mesh: store.get(`std:${k}`), color: STD_PARTS[k].color, lie: /^cell_/.test(k) })), size)); // 긴 전지는 눕혀서
  return { ...cache };
}
/** 팀 부품 카드 그림 한 장 (부품과 함께 저장한다) */
export const thumbOf = (mesh, color, size = 112) => draw([{ key: 'one', mesh, color }], size).one;
