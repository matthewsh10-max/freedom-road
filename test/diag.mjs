import * as E from '../js/engine.js';
let now = 1e12; let s = E.newRoom('D1', 'h', 'h', now);
for (let i = 1; i < 4; i++) s = E.apply(s, 'h', { type: 'addBot' }, now);
s.players.h.bot = true; s = E.apply(s, 'h', { type: 'start' }, now);
let steps = 0;
while (s.status === 'playing' && steps < 6000) { now += 1000; const a = E.needsDriver(s, now, null); if (!a) continue; s = E.apply(s, 'x', a, now); steps++; }
for (const id of s.seats) { const p = s.players[id];
  console.log(p.name, p.profName, 'turns', p.turns, 'ring', p.ring, 'cash', p.cash, 'passive', E.passive(p), 'exp', E.totalExp(p), 'loan', p.bankLoan, 'kids', p.children, 'assets', p.assets.length, 'free', p.freeIncome, p.freeGoal, 'dream', p.dream, 'cost', E.dreamCost(s,p)); }
console.log(s.log.slice(-25).join('\n'));
