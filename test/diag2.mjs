import * as E from '../js/engine.js';
let now = 1e12; let s = E.newRoom('D1', 'h', 'h', now);
for (let i = 1; i < 4; i++) s = E.apply(s, 'h', { type: 'addBot' }, now);
s.players.h.bot = true; s = E.apply(s, 'h', { type: 'start' }, now);
const cnt = {}; let steps = 0, iters = 0;
while (s.status === 'playing' && steps < 300) { iters++; now += 1000; const a = E.needsDriver(s, now, null); if (!a) continue;
  const p = E.cur(s); const ai = E.aiAction(s, p); const k = s.turn.phase + ':' + ai.type; cnt[k] = (cnt[k] || 0) + 1;
  s = E.apply(s, 'x', a, now); steps++; }
console.log(cnt, 'iters', iters, 'turn n', s.turn.n);
