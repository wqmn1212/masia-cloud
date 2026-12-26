// 조립 검사 워커: 형상에서 면·구멍을 찾아 돌려주고(shape), 겹침·틈을 검사한다(check). 끄는 동안의 빠른 검사(near)가 전체 검사보다 먼저다.
import { analyzeMesh } from './features.js';
import { createFit } from './fit.js';

const fit = createFit();
let latest = 0;
const rest = () => new Promise((r) => { setTimeout(r, 0); });

self.onmessage = async (event) => {
  const { id, cmd, ...d } = event.data || {};
  try {
    if (cmd === 'shape') {
      fit.add(d.key, d.V, d.F);
      const a = analyzeMesh(d.V, d.F);
      self.postMessage({ id, done: true, result: a }, [a.V.buffer, a.F.buffer, a.reg.buffer, a.bvh.nb.buffer, a.bvh.left.buffer, a.bvh.right.buffer, a.bvh.start.buffer, a.bvh.cnt.buffer, a.bvh.order.buffer]);
      return;
    }
    if (cmd === 'add') { fit.add(d.key, d.V, d.F); self.postMessage({ id, done: true }); return; } // 핀까지 넣은 전체 (면 찾기는 본체로만 한다)
    if (cmd === 'drop') { fit.drop(d.key); self.postMessage({ id, done: true }); return; }
    if (cmd === 'near') { self.postMessage({ id, done: true, result: fit.run(d.list, { moving: new Set(d.moving), gaps: false }) }); return; }
    if (cmd === 'free') { self.postMessage({ id, done: true, result: fit.free(d.list, d.item, d.poses, d.ms) }); return; }
    if (cmd === 'check') {
      const turn = ++latest, g = fit.walk(d.list, { withBase: d.withBase });
      let t = Date.now(), s = g.next();
      while (!s.done) {
        if (Date.now() - t > 40) {
          self.postMessage({ id, progress: s.value });
          await rest();
          if (turn !== latest) { self.postMessage({ id, done: true, result: null }); return; }
          t = Date.now();
        }
        s = g.next();
      }
      self.postMessage({ id, done: true, result: s.value });
    }
  } catch (e) { self.postMessage({ id, error: e?.message || String(e) }); }
};
