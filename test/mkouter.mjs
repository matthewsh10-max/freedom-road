import fs from 'fs';
import * as E from '../js/engine.js';
const MK = JSON.parse(fs.readFileSync(new URL('../market/days.json', import.meta.url)));
for (let g = 0; g < 200; g++) {
  let now = 1e12 + g * 977; let s = E.newRoom('LOCAL', 'me', '我', now);
  for (let i = 0; i < 3; i++) s = E.apply(s, 'me', { type: 'addBot' }, now);
  s = E.apply(s, 'me', { type: 'settings', theme: 'tgi' }, now);
  s = E.apply(s, 'me', { type: 'start', market: MK }, now);
  s.players.me.bot = true;
  let k = 0;
  while (s.status === 'playing' && k++ < 5000) {
    now += 1000; const a = E.needsDriver(s, now, null); if (!a) continue; s = E.apply(s, 'x', a, now);
    if (s.players.me.ring === 'outer' && s.turn.pid === 'me' && s.turn.phase === 'roll') {
      s.players.me.bot = false; s.turn.deadline = Date.now() + 600000; s.turn.lastAt = Date.now(); s.startedAt = Date.now();
      fs.writeFileSync('test/outer_state.json', JSON.stringify(s)); console.log('saved game', g, 'turn', s.players.me.turns); process.exit(0);
    }
  }
}
