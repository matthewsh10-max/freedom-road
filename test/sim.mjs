import * as E from '../js/engine.js';
import fs from 'fs'; const MK = JSON.parse(fs.readFileSync(new URL('../market/days.json', import.meta.url)));
try { MK.history = JSON.parse(fs.readFileSync(new URL('../market/history.json', import.meta.url))).days; } catch {}
import * as D from '../js/data.js';
const N = +process.argv[2] || 200, players = +process.argv[3] || 4, th = process.argv[4] || 'tw';
const stats = { reasons: {}, rounds: [], exitTurns: {}, outs: 0, errors: 0, stuck: 0, winProf: {}, hShare: [], hOwn: 0, exits: 0, life: {} };
const LIFE_RE = { 紅包: /包紅包/, 白包: /白包/, 住院: /住院/, 重大疾病: /重大疾病/, 車禍: /車禍/, 職災: /職災/, 地震: /大地震/, 颱風: /颱風來襲/, 長照: /長期照顧/, 資遣: /被資遣/, 退休: /退休了/, 結婚: /結婚了/, 生小孩: /新生兒/, 報稅: /五月報稅/, 發票: /統一發票/, 卡債還清: /卡債繳完/, 買自住房: /買下自住房/, 詐騙: /被騙走/ };
for (let g = 0; g < N; g++) {
  let now = 1e12 + g * 7919;
  let s = E.newRoom('G' + g, 'h', '房主', now);
  s = E.apply(s, 'h', { type: 'settings', theme: th }, now);
  for (let i = 1; i < players; i++) s = E.apply(s, 'h', { type: 'addBot' }, now);
  s.players.h.bot = true;
  s = E.apply(s, 'h', { type: 'start', market: MK }, now);
  let steps = 0;
  const exited = {};
  while (s.status === 'playing' && steps < 20000) {
    now += 1000;
    const a = E.needsDriver(s, now, null);
    if (!a) continue;
    const n0 = s.logN || 0;
    try { s = E.apply(s, 'x', a, now); for (const m of s.log.slice(-Math.min(60, (s.logN || 0) - n0) || s.log.length)) if ((s.logN || 0) > n0) for (const [k, re] of Object.entries(LIFE_RE)) if (re.test(m)) stats.life[k] = (stats.life[k] || 0) + 1; } catch (e) { stats.errors++; if (stats.errors < 5) console.log('ERR', e.message, s.turn.phase); now += 100000; }
    for (const id of s.seats) { const p = s.players[id]; if (p.ring === 'outer' && !exited[id]) { exited[id] = p.turns; stats.exits++;
      const pas = E.passive(p) || 1, h = p.assets.filter(a => a.kind === '健康事業').reduce((t, a) => t + a.cf, 0); stats.hShare.push(h / pas); if (h) stats.hOwn++; (stats.exitTurns[p.profName] ||= []).push(p.turns); } }
    steps++;
  }
  if (s.status === 'playing') { stats.stuck++; continue; }
  stats.reasons[s.reason] = (stats.reasons[s.reason] || 0) + 1;
  const w = s.players[s.winner];
  if (w) { stats.rounds.push(w.turns); stats.winProf[w.profName] = (stats.winProf[w.profName] || 0) + 1; }
  stats.outs += s.seats.filter(id => s.players[id].out).length;
}
const med = a => { a = a.slice().sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
console.log('games', N, 'players', players, 'theme', th);
console.log('reasons', stats.reasons, 'stuck', stats.stuck, 'errors', stats.errors, 'bankrupt outs', stats.outs);
console.log('winner turns median', med(stats.rounds), 'p10', stats.rounds.sort((a,b)=>a-b)[Math.floor(stats.rounds.length*.1)], 'p90', stats.rounds[Math.floor(stats.rounds.length*.9)]);
for (const [k, v] of Object.entries(stats.exitTurns)) console.log('exit', k, 'n', v.length, 'median', med(v));
console.log('wins by prof', stats.winProf);
console.log('跳出打卡圈時：有健康事業的人', stats.hOwn + '/' + stats.exits, '健康事業佔被動收入中位數', Math.round(med(stats.hShare) * 100) + '%', '平均', Math.round(stats.hShare.reduce((a, b) => a + b, 0) / (stats.hShare.length || 1) * 100) + '%');
console.log('人生事件（每局平均）', Object.fromEntries(Object.entries(stats.life).map(([k, v]) => [k, Math.round(v / N * 10) / 10])));
