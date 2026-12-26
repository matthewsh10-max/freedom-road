// 自由之路：規則引擎（純函式，房間狀態是一個 JSON 物件）
import * as D from './data.js?v=202612262019';
import * as L from './life-data.js?v=202612262019';

const U = D.BANK_UNIT;

// ---------- 工具 ----------
export function fmt(n) {
  n = Math.round(n || 0);
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a >= 100000) {
    const w = a / 10000;
    return sign + (w >= 1000 ? Math.round(w).toLocaleString('zh-TW') : (Math.round(w * 10) / 10).toLocaleString('zh-TW')) + ' 萬';
  }
  return sign + a.toLocaleString('zh-TW');
}

export function rand(s) { // mulberry32，存在狀態裡，同一狀態算出同一結果
  let t = (s.rng = (s.rng + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const die = s => 1 + Math.floor(rand(s) * 6);
function shuffle(s, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function log(s, m) { s.logN = (s.logN || 0) + 1; s.log.push(m); if (s.log.length > 60) s.log.splice(0, s.log.length - 60); }

export const theme = s => D.THEMES[s.settings.theme] || D.THEMES.tw;
export const cur = s => s.players[s.turn.pid];

// ---------- 財務 ----------
export const stockDiv = a => a.div * a.shares;
export function passive(p) { return p.assets.reduce((t, a) => t + (a.type === 'stock' ? stockDiv(a) : a.cf), 0) + Math.round(p.mdiv || 0); }

// ---------- 交易所 ----------
export function mValue(s, p) {
  if (!s.market || !p.inv) return 0;
  let v = 0;
  for (const k in p.inv) v += p.inv[k] * s.market.assets[k].price;
  return Math.round(v);
}
function refreshDiv(s) {
  for (const id of s.seats) {
    const p = s.players[id];
    if (!p.inv) continue;
    let d = 0;
    for (const k in p.inv) { const a = s.market.assets[k]; d += p.inv[k] * a.price * a.yield / 12; }
    p.mdiv = Math.round(d);
  }
}
function gauss(s) { let u = 0; for (let i = 0; i < 6; i++) u += rand(s); return (u - 3) / 0.7071; }
function buildMarket(s, m) {
  const assets = {};
  for (const [k, base] of Object.entries(D.MARKET_ASSETS)) {
    const src = m && m.assets && m.assets[k];
    const price = src && +src.price > 0 ? +src.price : base.price;
    assets[k] = { name: base.name, unit: base.unit, price, yield: src && src.yield != null ? +src.yield : base.yield, last: 0, start: price };
  }
  const clean = t => String(t || '').slice(0, 90);
  // 十年歷史行情（有新聞說明的日子）加上最近的行情，隨機抽一部分放進這一局，播放順序打亂、不顯示日期
  const pool = [...((m && m.history) || []), ...((m && m.days) || [])].filter(d => d && d.moves);
  let days = shuffle(s, pool).slice(0, D.MARKET_DAYS).map(d => ({
    moves: Object.fromEntries(Object.keys(D.MARKET_ASSETS).map(k => [k, +d.moves[k] || 0])),
    news: (d.news || []).slice(0, 2).map(n => ({ title: clean(n.title), src: clean(n.src).slice(0, 20), link: /^https:\/\//.test(n.link || '') ? String(n.link).slice(0, 600) : '' })),
  }));
  const real = days.length > 0;
  if (!real) {
    days = Array.from({ length: 20 }, (_, i) => ({
      news: [],
      moves: Object.fromEntries(Object.entries(D.MARKET_VOL).map(([k, v]) => [k, Math.round(gauss(s) * v * 100) / 100])),
    }));
  }
  const rest = days.map((_, i) => i);
  const live = !!(m && m.assets && Object.values(m.assets).some(x => x && x.live));
  return { assets, days, order: rest, ptr: 0, last: null, real, live, updated: (m && m.updated) || null };
}
function tickMarket(s) {
  const m = s.market;
  if (!m) return;
  const d = m.days[m.order[m.ptr % m.order.length]];
  m.ptr++;
  const moves = {};
  for (const k in m.assets) {
    const a = m.assets[k];
    const cap = D.MARKET_CAP[k] || 15;
    const mv = Math.max(-cap, Math.min(cap, Math.round((d.moves[k] || 0) * D.MARKET_AMP * 10) / 10));
    a.price = Math.max(a.price * (1 + mv / 100), a.start * 0.05);
    a.last = mv; moves[k] = mv;
  }
  m.last = { news: d.news, moves };
  if (m.ptr % m.order.length === 0) m.order = shuffle(s, m.order); // 播完一輪重新打亂
  refreshDiv(s);
  const top = Object.keys(moves).sort((a, b) => Math.abs(moves[b]) - Math.abs(moves[a])).slice(0, 3)
    .map(k => `${m.assets[k].name} ${moves[k] > 0 ? '+' : ''}${moves[k]}%`).join('、');
  log(s, `市場快報：${top}`);
}
function mTrade(s, p, k, amt, sell) {
  const a = s.market && s.market.assets[k];
  if (!a) throw new Error('沒有這個投資標的');
  p.inv = p.inv || {};
  if (sell) {
    const have = (p.inv[k] || 0) * a.price;
    if (have <= 0) throw new Error('你沒有持有');
    const v = amt === 'all' || amt >= have - 1 ? have : Math.max(1000, +amt || 0);
    if (v > have + 1) throw new Error('持有不夠');
    p.inv[k] -= v / a.price;
    if (p.inv[k] * a.price < 1) delete p.inv[k];
    p.cash += Math.round(v);
    log(s, `${p.name} 賣出${a.name} ${fmt(v)}`);
  } else {
    amt = Math.round(+amt || 0);
    if (amt < 1000) throw new Error('至少買 1,000 元');
    if (amt > p.cash) throw new Error('現金不夠');
    p.cash -= amt;
    p.inv[k] = (p.inv[k] || 0) + amt / a.price;
    log(s, `${p.name} 買進${a.name} ${fmt(amt)}`);
  }
  refreshDiv(s);
}
export const bankPay = p => p.bankLoan / U * D.BANK_RATE;
export const childExp = p => (p.kids || []).reduce((t, am) => t + kidCost(p, am), 0);
export function baseExp(p) { const e = p.exp; return e.tax + e.housing + e.car + e.card + e.student + e.living; }
export const totalExp = p => baseExp(p) + childExp(p) + bankPay(p) + lifeExp(p);
export const salaryNow = p => wage(p);
export const totalIncome = p => salaryNow(p) + lifeIncome(p) + passive(p);
export const cashflow = p => totalIncome(p) - totalExp(p) - selfRetAmt(p);
const workCF = p => (p.retired ? 0 : p.salary) + lifeIncome(p) + passive(p) - totalExp(p); // 不管有沒有失業，正常上班時的現金流
export function progress(p) {
  if (p.ring === 'outer') return 1 + Math.max(0, (p.freeIncome - p.freeStart) / (p.freeGoal - p.freeStart));
  const e = totalExp(p);
  return e > 0 ? Math.min(1, passive(p) / e) : 1;
}
export function dreamCost(s, p) {
  const d = theme(s).dreams[p.dream];
  return d ? Math.round(d.cost * (1 + D.DREAM_MARK * p.dreamMarks)) : 0;
}
export function ranking(s) {
  return s.seats.map(id => s.players[id]).filter(Boolean)
    .sort((a, b) => (s.winner === b.id) - (s.winner === a.id) || (a.out - b.out) || progress(b) - progress(a));
}

// ---------- 房間 ----------
export function newRoom(code, hostId, hostName, now) {
  let seed = now >>> 0;
  for (const c of code) seed = Math.imul(seed ^ c.charCodeAt(0), 2654435761) >>> 0;
  const s = {
    v: 0, code, status: 'lobby', host: hostId, createdAt: now,
    settings: { theme: 'tw', turnSec: 0, maxMin: 0, rankEvery: 6 },
    seats: [], players: {}, rng: seed, log: [], nextId: 1,
    turn: null, winner: null, reason: null,
  };
  addPlayer(s, hostId, hostName, false);
  return s;
}

function addPlayer(s, id, name, bot) {
  if (s.players[id]) { s.players[id].name = name; return; }
  if (s.seats.length >= 6) throw new Error('房間已滿（最多 6 人）');
  const used = s.seats.map(x => s.players[x].color);
  s.players[id] = { id, name: (name || '玩家').slice(0, 10), bot, color: D.COLORS.find(c => !used.includes(c)) || D.COLORS[0] };
  s.seats.push(id);
}

function setupPlayer(s, p, prof, age) {
  Object.assign(p, {
    prof: prof.id, profName: prof.name, salary: prof.salary, rent: prof.rent,
    exp: { ...prof.exp }, debts: { ...prof.debts }, childCost: prof.childCost,
    children: 0, cash: prof.savings, bankLoan: 0, assets: [], inv: {}, mdiv: 0,
    ring: 'inner', pos: 0, skip: 0, jobless: 0, charity: 0, ocharity: 0, intel: false,
    dream: null, dreamMarks: 0, freeIncome: 0, freeStart: 0, freeGoal: 0, out: false, turns: 0,
  });
  setupLife(s, p, prof, age);
}

function startGame(s, now, market) {
  if (s.seats.length < 2) throw new Error('至少要 2 位玩家（可以加電腦玩家）');
  // 自己選職業與年齡的玩家照選的；其他人抽籤（不跟別人重複職業，年齡在這個職業常見的範圍內）
  const profs = shuffle(s, D.PROFESSIONS);
  const used = new Set(s.seats.map(id => s.players[id].pick && s.players[id].pick.prof).filter(Boolean));
  s.seats.forEach((id, i) => {
    const p = s.players[id], pk = p.pick || {};
    let prof = pk.prof === 'custom' ? customProf(pk.name, pk.salary) : D.PROFESSIONS.find(x => x.id === pk.prof);
    if (!prof) { prof = profs.find(x => !used.has(x.id)) || profs[i % profs.length]; used.add(prof.id); }
    const r = (L.PROF_LIFE[prof.id] || L.PROF_LIFE.custom).age;
    const age = pk.age ? Math.max(L.AGE_MIN, Math.min(L.AGE_MAX, pk.age | 0)) : r[0] + Math.floor(rand(s) * (r[1] - r[0] + 1));
    setupPlayer(s, p, prof, age);
  });
  s.startMonth = new Date(now + 8 * 3600000).getUTCMonth() + 1;
  const t = theme(s);
  s.decks = {
    small: shuffle(s, t.small.map(c => c.id)), big: shuffle(s, t.big.map(c => c.id)),
    news: shuffle(s, t.news.map(c => c.id)), splurge: shuffle(s, t.splurge.map(c => c.id)),
    life: shuffle(s, lifeCards(s).map(c => c.id)), career: shuffle(s, L.CAREER_CARDS.map(c => c.id)),
  };
  s.outerOwner = {};
  s.market = buildMarket(s, market);
  s.status = 'playing'; s.startedAt = now; s.winner = null; s.reason = null; s.log = [];
  s.turn = { pid: s.seats[0], n: 0 };
  log(s, `遊戲開始（${t.name}），每回合代表一個月`);
  beginTurn(s, now);
}

function drawCard(s, deck) {
  const t = theme(s);
  if (!s.decks[deck].length) s.decks[deck] = shuffle(s, t[deck].map(c => c.id));
  const id = s.decks[deck].shift();
  return { ...t[deck].find(c => c.id === id) };
}

// ---------- 回合 ----------
function alive(s) { return s.seats.filter(id => !s.players[id].out); }
function nextPid(s) {
  const i = s.seats.indexOf(s.turn.pid);
  for (let k = 1; k <= s.seats.length; k++) {
    const id = s.seats[(i + k) % s.seats.length];
    if (!s.players[id].out) return id;
  }
  return s.turn.pid;
}

function finish(s, winner, reason) {
  s.status = 'over'; s.winner = winner; s.reason = reason;
  if (s.turn) s.turn.phase = 'over';
}

function beginTurn(s, now) {
  for (let guard = 0; guard < 40; guard++) {
    if (s.status !== 'playing') return;
    if (s.settings.maxMin && now - s.startedAt >= s.settings.maxMin * 60000) {
      const top = ranking(s)[0];
      log(s, `時間到！由財務進度最高的 ${top.name} 獲勝`);
      return finish(s, top.id, 'time');
    }
    const al = alive(s);
    if (al.length === 1 && s.seats.length > 1) {
      log(s, `其他玩家都破產出局，${s.players[al[0]].name} 獲勝`);
      return finish(s, al[0], 'last');
    }
    if (!al.length) return finish(s, null, 'none');
    const p = cur(s);
    if (!p.out) {
      p.turns++;
      tickMarket(s);
      collectPay(s, p);
      if (!p.out) {
        periodReport(s, p, al);
        if (p.skip > 0) {
          p.skip--;
          log(s, `${p.name} 失業中，這個月跳過`);
        } else {
          checkExit(s, p);
          s.turn = {
            pid: p.id, n: (s.turn.n || 0) + 1, phase: p.dream == null ? 'dream' : 'roll',
            card: null, options: null, dice: null, square: null, note: s.turn.payNote ?? null, events: s.turn.events || null,
            startAt: now, lastAt: now, deadline: now + turnMs(s), logN0: s.logN || 0,
          };
          return;
        }
      }
    }
    s.turn.events = null;
    s.turn.pid = nextPid(s);
  }
}

// 每隔幾個月公布一次進度排行（不結束遊戲）：座位最前面的玩家開始新的一個月時，代表大家都走完了一輪
function periodReport(s, p, al) {
  const every = s.settings.rankEvery ?? 6;
  if (!every || p.id !== al[0] || p.turns <= 1 || (p.turns - 1) % every) return;
  const month = p.turns - 1;
  const list = ranking(s).map(x => ({
    id: x.id, name: x.name, color: x.color, ring: x.ring, out: !!x.out, pr: progress(x),
    passive: passive(x), exp: totalExp(x), cash: x.cash,
    free: x.ring === 'outer' ? x.freeIncome - x.freeStart : 0, freeNeed: x.ring === 'outer' ? x.freeGoal - x.freeStart : 0,
  }));
  s.report = { k: ((s.report && s.report.k) || 0) + 1, month, list };
  log(s, `第 ${month} 個月進度排行：` + list.filter(x => !x.out).map((x, i) => `${i + 1}. ${x.name}`).join('　'));
}

// 健康事業的團隊會長大：依 D.HEALTH_GROWTH，定期讓每一筆健康事業的每月收入增加買進時的一個比例，有上限
function teamGrowth(s, p) {
  const G = D.HEALTH_GROWTH;
  if (p.turns <= 1 || (p.turns - 1) % G.every !== 0) return 0;
  let add = 0;
  for (const a of p.assets) {
    if (a.kind !== '健康事業') continue;
    const base = a.base || (a.base = a.cf);
    const step = Math.max(100, Math.round(base * G.pct / 100) * 100);
    const inc = Math.min(step, base * G.max - a.cf);
    if (inc > 0) { a.cf += inc; add += inc; }
  }
  if (add) log(s, `${p.name} 的健康事業團隊成長了，每月收入 +${fmt(add)}`);
  return add;
}

function collectPay(s, p) {
  p.am = (p.am || 0) + 1;
  s.turn.events = null;
  if (p.ring === 'outer') {
    const ded = Math.min(p.oldDebt || 0, p.freeIncome);
    p.cash += p.freeIncome - ded;
    if (ded) p.oldDebt -= ded;
    s.turn.payNote = `${p.name} 領自由收入 +${fmt(p.freeIncome)}${ded ? `，扣掉還舊債 ${fmt(ded)}${p.oldDebt ? `（還差 ${fmt(p.oldDebt)}）` : '（舊債還清了）'}` : ''}`;
    return;
  }
  const ev = [];
  checkRetire(s, p, ev);
  const grew = teamGrowth(s, p);
  const cf = cashflow(p);
  p.cash += cf;
  const why = p.retired ? '（退休了，領年金）' : p.jobless > 0 ? (p.ub ? `（沒有薪水，領${p.ub.why}）` : '（沒有薪水）') : p.parental > 0 ? '（育嬰留停，領 8 成薪）' : '';
  s.turn.payNote = `${p.name} ${ageOf(p)} 歲，領這個月的現金流 ${cf >= 0 ? '+' : ''}${fmt(cf)}${why}${grew ? `，健康事業團隊成長，每月收入 +${fmt(grew)}` : ''}`;
  const wasJobless = p.jobless > 0 || p.retired;
  bookMonth(s, p);
  if (p.cash < 0) {
    if (wasJobless) forcedPay(s, p, 0, '這個月的支出');
    else bankrupt(s, p);
  }
  if (!p.out) { calendar(s, p, ev); randomLife(s, p, ev); }
  s.turn.events = ev.length ? ev : null;
}

function forcedPay(s, p, amt, why) {
  p.cash -= amt;
  if (p.cash < 0 && p.ring === 'inner') {
    const need = Math.ceil(-p.cash / U) * U;
    p.bankLoan += need; p.cash += need;
    log(s, `${p.name} 現金不夠付${why || ''}，被迫向銀行借 ${fmt(need)}`);
  }
  if (p.cash < 0) p.cash = 0;
}

function bankrupt(s, p) {
  log(s, `${p.name} 付不出這個月的支出，進入破產程序：資產用頭期款的一半賣給銀行`);
  let got = 0;
  for (const a of p.assets) got += a.type === 'stock' ? Math.floor(a.cost * a.shares / 2) : Math.floor(a.down / 2);
  const mv = mValue(s, p);
  if (mv) { got += mv; p.inv = {}; refreshDiv(s); }
  p.assets = []; p.cash += got;
  const pay = Math.min(p.bankLoan, Math.floor(Math.max(0, p.cash) / U) * U);
  p.bankLoan -= pay; p.cash -= pay;
  if (workCF(p) < 0) {
    p.exp.car = Math.round(p.exp.car / 2); p.debts.car = Math.round(p.debts.car / 2);
    p.exp.card = Math.round(p.exp.card / 2); p.debts.card = Math.round(p.debts.card / 2);
    log(s, `${p.name} 的車貸、卡債砍半`);
  }
  if (p.cash < 0) { const need = Math.ceil(-p.cash / U) * U; p.bankLoan += need; p.cash += need; }
  if (workCF(p) < 0) {
    p.out = true;
    log(s, `${p.name} 每月現金流還是負的，破產出局`);
  } else {
    p.skip = 2;
    log(s, `${p.name} 重新開始，停 2 回合`);
  }
}

function checkExit(s, p) {
  if (p.ring !== 'inner' || passive(p) <= totalExp(p)) return;
  const pv = passive(p);
  p.ring = 'outer'; p.pos = 0;
  p.cash += pv * D.OUT_START_MULT;
  p.freeIncome = pv * D.OUT_INCOME_MULT; p.freeStart = p.freeIncome; p.freeGoal = p.freeIncome + D.OUT_GOAL;
  p.charity = 0;
  log(s, `${p.name} 被動收入 ${fmt(pv)} 超過總支出，跳出打卡圈，進入自由大道！一次領 ${fmt(pv * D.OUT_START_MULT)}`);
  // 舊債結清：銀行借款、車貸、卡債、學貸先用現金還，不夠的從之後每回合的自由收入扣（自住房貸跟著房子走）
  const owe = (p.bankLoan || 0) + ['car', 'card', 'student'].reduce((t, k) => t + (p.debts[k] || 0), 0);
  if (owe > 0) {
    const pay = Math.min(owe, Math.max(0, p.cash));
    p.cash -= pay; p.oldDebt = owe - pay; p.bankLoan = 0;
    for (const k of ['car', 'card', 'student']) { p.debts[k] = 0; p.exp[k] = 0; }
    log(s, `${p.name} 結清舊債 ${fmt(owe)}（銀行借款、車貸、卡債、學貸）：現金先還 ${fmt(pay)}${p.oldDebt ? `，還差 ${fmt(p.oldDebt)} 從之後的自由收入扣` : '，全部還清'}`);
  }
}

function endTurn(s, now) {
  s.turn.pid = nextPid(s);
  beginTurn(s, now);
}

function dieOptions(p) {
  if (p.ring === 'outer') return p.ocharity > 0 ? [1, 2, 3] : [2];
  return p.charity > 0 ? [1, 2] : [1];
}
export { dieOptions };

function roll(s, p, n, now) {
  const opts = dieOptions(p);
  if (!opts.includes(n)) n = opts[opts.length - 1];
  if (p.ring === 'inner' && p.charity > 0) p.charity--;
  if (p.ring === 'outer' && p.ocharity > 0) p.ocharity--;
  const dice = Array.from({ length: n }, () => die(s));
  const sum = dice.reduce((a, b) => a + b, 0);
  s.turn.dice = dice;
  const n0 = s.logN || 0;
  if (p.ring === 'inner') { p.pos = (p.pos + sum) % D.INNER.length; resolveInner(s, p, now); }
  else { p.pos = (p.pos + sum) % D.OUTER.length; resolveOuter(s, p, now); }
  // 這一格發生了什麼事，留給畫面顯示（例如家人格多一個小孩、支出增加多少）
  const k = Math.min((s.logN || 0) - n0, s.log.length);
  s.turn.result = k > 0 ? s.log.slice(-k) : null;
}

function resolveInner(s, p) {
  const sq = D.INNER[p.pos];
  const T = s.turn;
  T.square = sq;
  switch (sq) {
    case 'DEAL': T.phase = 'chooseDeal'; break;
    case 'NEWS': {
      const c = drawCard(s, 'news');
      T.card = { ...c, deck: 'news' };
      applyNews(s, p, c);
      T.phase = 'post';
      botResponses(s);
      break;
    }
    case 'SPLURGE': {
      const c = drawCard(s, 'splurge');
      T.card = { ...c, deck: 'splurge' };
      if (c.kids && !p.children) { log(s, `${p.name} 抽到「${c.desc}」，沒有小孩不用付`); }
      else { forcedPay(s, p, c.amount, `「${c.desc}」`); log(s, `${p.name} 花錢：${c.desc} -${fmt(c.amount)}`); }
      T.phase = 'post';
      break;
    }
    case 'CHARITY': T.amount = Math.round(totalIncome(p) * 0.1 / 100) * 100; T.phase = 'charity'; break;
    case 'FAMILY': familySquare(s, p); break;
    case 'LIFE': lifeSquare(s, p, 'life'); break;
    case 'CAREER': lifeSquare(s, p, 'career'); break;
    case 'LAYOFF':
      if (p.retired) log(s, `${p.name} 已經退休，公司裁員跟你無關`);
      else if (p.jobless > 0) log(s, `${p.name} 正在找工作，這格沒有影響`);
      else { layoff(s, p, [], '公司裁員'); p.skip = 1; }
      T.phase = 'post'; break;
    case 'LEARN': T.amount = D.LEARN_FEE; T.phase = 'learn'; break;
    case 'BONUS': {
      const b = p.retired || p.jobless > 0 || p.parental > 0 ? 0 : Math.round(p.salary / 2 / 100) * 100;
      p.cash += b; p.yInc = (p.yInc || 0) + b;
      log(s, b ? `${p.name} 專案做得好，領績效獎金半個月 +${fmt(b)}` : `${p.name} ${p.retired ? '已經退休' : '沒有在上班'}，沒有獎金`);
      T.phase = 'post'; break;
    }
  }
}

function resolveOuter(s, p) {
  const sq = D.OUTER[p.pos];
  const T = s.turn;
  T.square = sq.t;
  const th = theme(s);
  switch (sq.t) {
    case 'BOOM': p.cash += p.freeIncome; log(s, `${p.name} 景氣大好，多領自由收入 +${fmt(p.freeIncome)}`); T.phase = 'post'; break;
    case 'BIZ': {
      T.biz = sq.b;
      const owner = s.outerOwner[sq.b];
      if (owner) { log(s, `${th.outerBiz[sq.b].name} 已經是 ${s.players[owner].name} 的事業`); T.phase = 'post'; }
      else T.phase = 'obiz';
      break;
    }
    case 'DREAM': {
      T.dreamIdx = sq.d;
      if (p.dream === sq.d) { T.phase = 'odream'; break; }
      const hit = s.seats.map(id => s.players[id]).filter(o => o.id !== p.id && o.dream === sq.d && !o.out);
      hit.forEach(o => o.dreamMarks++);
      if (hit.length) log(s, `${p.name} 踩到 ${hit.map(o => o.name).join('、')} 的夢想「${th.dreams[sq.d].name}」，他們的夢想價格提高了`);
      T.phase = 'post'; break;
    }
    case 'TAX': { const a = Math.floor(p.cash * 0.3); p.cash -= a; log(s, `${p.name} 遇到稅務查核，付出 ${fmt(a)}`); T.phase = 'post'; break; }
    case 'SCAM': { const a = Math.floor(p.cash * 0.5); p.cash -= a; log(s, `${p.name} 誤信高報酬投資詐騙，損失 ${fmt(a)}`); T.phase = 'post'; break; }
    case 'OCHARITY': T.amount = Math.round(p.freeIncome * 0.5 / 1000) * 1000; T.phase = 'ocharity'; break;
  }
}

function applyNews(s, p, c) {
  const all = s.seats.map(id => s.players[id]).filter(o => !o.out);
  switch (c.type) {
    case 'offer': log(s, `市場消息：${c.desc}（持有的人都可以賣）`); break;
    case 'repair': {
      const n = p.assets.filter(a => a.type === 're').length;
      if (n) forcedPay(s, p, n * c.amount, '修繕費');
      log(s, n ? `${p.name} 付修繕費 ${n} 筆，共 -${fmt(n * c.amount)}` : `${p.name} 沒有房地產，不用付修繕費`);
      break;
    }
    case 'vacancy': {
      const has = p.assets.some(a => a.type === 're');
      if (has) forcedPay(s, p, c.amount, '空租損失');
      log(s, has ? `${p.name} 房客跑了，損失 ${fmt(c.amount)}` : `${p.name} 沒有房地產，沒有影響`);
      break;
    }
    case 'boom': {
      let n = 0;
      for (const o of all) for (const a of o.assets) if (c.kinds.includes(a.kind)) { a.cf = Math.max(0, a.cf + c.delta); n++; }
      log(s, `市場消息：${c.desc}${n ? '' : '（目前沒有人持有）'}`);
      break;
    }
    case 'rent': {
      for (const o of all) for (const a of o.assets) if (a.kind === '套房' || a.kind === '公寓') a.cf += c.delta;
      log(s, `市場消息：${c.desc}`);
      break;
    }
    case 'rate': {
      for (const o of all) {
        if (!o.rent && o.debts.mortgage > 0) o.exp.housing = Math.round(o.exp.housing * (1 + c.pct / 100) / 100) * 100;
        for (const a of o.assets) if (a.type === 're' && a.mortgage > 0) a.cf = Math.max(0, a.cf - Math.sign(c.pct) * 300);
      }
      log(s, `市場消息：${c.desc}`);
      break;
    }
    case 'inflation':
      for (const o of all) o.exp.living = Math.round(o.exp.living * (1 + c.pct / 100) / 100) * 100;
      log(s, `市場消息：${c.desc}`);
      break;
    case 'raise':
      p.salary = Math.round(p.salary * (1 + c.pct / 100) / 100) * 100;
      log(s, `${p.name}：${c.desc}，月薪變成 ${fmt(p.salary)}`);
      break;
    case 'bonusKind': {
      for (const o of all) {
        const n = o.assets.filter(a => c.kinds.includes(a.kind)).length;
        if (n) { o.cash += n * c.amount; log(s, `${o.name} 領表揚獎金 +${fmt(n * c.amount)}`); }
      }
      log(s, `市場消息：${c.desc}`);
      break;
    }
  }
}

function afterCard(s, p, c) {
  s.turn.card = c;
  if (c.type === 'split') {
    let n = 0;
    for (const id of s.seats) for (const a of s.players[id].assets) if (a.type === 'stock' && a.sym === c.sym) {
      a.shares = c.ratio > 1 ? a.shares * 2 : Math.floor(a.shares / 2);
      a.cost = c.ratio > 1 ? a.cost / 2 : a.cost * 2; n++;
    }
    for (const id of s.seats) s.players[id].assets = s.players[id].assets.filter(a => a.type !== 'stock' || a.shares > 0);
    log(s, `${c.desc}${n ? '' : '（目前沒有人持有）'}`);
    s.turn.phase = 'post';
  } else {
    s.turn.phase = 'deal';
    if (c.type === 'stock') log(s, `${p.name} 抽到股票：${D.STOCKS[c.sym].name} 每股 ${c.price} 元（持有的人都可以用這個價格賣）`);
    else if (c.type === 'dip') log(s, `${p.name} 抽到機會：${c.desc}`);
    else log(s, `${p.name} 抽到投資：${c.name}，頭期款 ${fmt(c.down)}，每月現金流 +${fmt(c.cf)}`);
  }
  botResponses(s);
}

// 可賣出的資產（對某位玩家）
export function sellable(s, p) {
  const c = s.turn && s.turn.card;
  if (!c || s.status !== 'playing' || p.out) return [];
  if (c.type === 'stock') return p.assets.filter(a => a.type === 'stock' && a.sym === c.sym);
  if (c.type === 'offer') return p.assets.filter(a => c.kinds.includes(a.kind));
  return [];
}
export function salePrice(c, a) {
  return c.type === 'stock' ? c.price * D.SHARE_LOT : c.price - a.mortgage;
}

function doSell(s, p, aid, qty) {
  const c = s.turn.card;
  const a = sellable(s, p).find(x => x.aid === aid);
  if (!a) throw new Error('這筆資產現在不能賣');
  if (c.type === 'stock') {
    qty = Math.max(1, Math.min(a.shares, qty | 0 || a.shares));
    const got = qty * c.price * D.SHARE_LOT;
    p.cash += got; a.shares -= qty;
    if (!a.shares) p.assets = p.assets.filter(x => x !== a);
    log(s, `${p.name} 賣出 ${D.STOCKS[a.sym].name} ${qty} 張，拿回 ${fmt(got)}`);
  } else {
    const got = c.price - a.mortgage;
    p.assets = p.assets.filter(x => x !== a);
    if (got >= 0) p.cash += got; else forcedPay(s, p, -got, '賣屋差額');
    log(s, `${p.name} 賣掉「${a.name}」，扣掉貸款後拿回 ${fmt(got)}`);
  }
}

function doBuy(s, p, qty) {
  const c = s.turn.card;
  if (c.type === 'dip') {
    const a = s.market.assets[c.k];
    const amt = Math.round(+qty || 0);
    if (amt < 1000) throw new Error('至少買 1,000 元');
    if (amt > p.cash) throw new Error('現金不夠');
    p.cash -= amt;
    p.inv[c.k] = (p.inv[c.k] || 0) + amt / (a.price * (1 - c.disc));
    refreshDiv(s);
    log(s, `${p.name} 用 ${Math.round((1 - c.disc) * 100)} 折撿便宜，買進${a.name} ${fmt(amt)}`);
    s.turn.phase = 'post';
    return;
  }
  if (c.type === 'scam') {
    if (c.down > p.cash) throw new Error('現金不夠付頭期款，可以先向銀行借錢');
    p.cash -= c.down;
    log(s, `${p.name} 投入 ${fmt(c.down)} 到「${c.name}」…一個月後群組解散、人找不到，這是詐騙！錢全部拿不回來`);
    s.turn.phase = 'post';
    return;
  }
  if (c.type === 'stock') {
    qty = qty | 0;
    if (qty < 1) throw new Error('至少買 1 張');
    const cost = qty * c.price * D.SHARE_LOT;
    if (cost > p.cash) throw new Error('現金不夠');
    p.cash -= cost;
    const old = p.assets.find(a => a.type === 'stock' && a.sym === c.sym);
    if (old) { old.cost = (old.cost * old.shares + cost) / (old.shares + qty); old.shares += qty; old.div = Math.max(old.div, c.div); }
    else p.assets.push({ aid: s.nextId++, type: 'stock', sym: c.sym, name: D.STOCKS[c.sym].name, shares: qty, cost: c.price * D.SHARE_LOT, div: c.div, kind: 'stock' });
    log(s, `${p.name} 買進 ${D.STOCKS[c.sym].name} ${qty} 張，花了 ${fmt(cost)}`);
  } else {
    if (c.down > p.cash) throw new Error('現金不夠付頭期款，可以先向銀行借錢');
    p.cash -= c.down;
    p.assets.push({ aid: s.nextId++, type: c.type, kind: c.kind, name: c.name, cost: c.cost, down: c.down, mortgage: c.cost - c.down, cf: c.cf, ...(c.kind === '健康事業' ? { base: c.cf } : {}) });
    log(s, `${p.name} 買下「${c.name}」，每月被動收入 +${fmt(c.cf)}`);
  }
  s.turn.phase = 'post';
}

function checkWin(s, p) {
  if (p.ring === 'outer' && p.freeIncome >= p.freeGoal) {
    log(s, `${p.name} 的自由收入達到 ${fmt(p.freeIncome)}，財務自由獲勝！`);
    finish(s, p.id, 'income');
  }
}


// ---------- 人生：年齡、社會保險、家庭、職場 ----------
export const ageOf = p => Math.floor((p.am || 0) / 12);
export function monthOf(s, p) { return (((s.startMonth || 1) - 1 + Math.max(0, (p.turns || 1) - 1)) % 12) + 1; }
export const insured = p => Math.min(L.LAW.laborCap, Math.max(L.LAW.laborMin, p.salary));
const onJob = p => !p.retired && !(p.jobless > 0) && !(p.parental > 0);
export const props = p => (p.rent ? 0 : 1) + p.assets.filter(a => a.type === 're').length;
export function laborPrem(p) { return onJob(p) ? Math.round(insured(p) * L.LAW.laborRate * L.LAW.laborWorker) : 0; }
export function nhiPrem(p) {
  const n = 1 + Math.min(L.LAW.nhiDepMax, (p.kids || []).length);
  if (onJob(p) || p.parental > 0) return Math.round(Math.min(p.salary, 219500) * L.LAW.nhiRate * L.LAW.nhiWorker) * n;
  return 826 * n; // 沒有工作：以第六類地區人口投保
}
export const npsPrem = p => (!p.retired && p.jobless > 0 && ageOf(p) < 65 ? L.LAW.npsPremium : 0);
export const selfRetAmt = p => (p.selfRet && onJob(p) ? Math.round(Math.min(p.salary, L.LAW.retCap) * L.LAW.selfRetMax) : 0);
export const employerRet = p => (onJob(p) ? Math.round(Math.min(p.salary, L.LAW.retCap) * L.LAW.employerRet) : 0);
export function kidCost(p, am) { const t = L.KID_COST.find(k => am / 12 < k.to); return t ? p.childCost + t.add : 0; }
export function allowance(p) {
  return (p.kids || []).slice().sort((a, b) => b - a)
    .reduce((t, am, i) => t + (am / 12 < L.LAW.childAllowanceAge ? L.LAW.childAllowance[Math.min(i, 2)] : 0), 0);
}
export function insPrem(p, k) {
  const I = L.INSURANCE;
  const one = { med: () => I.med.premium(ageOf(p)), home: () => I.home.premium(Math.max(1, props(p))), car: () => I.car.premium(p.vehicle) };
  if (k) return one[k]();
  return Object.keys(one).reduce((t, x) => t + (p.ins && p.ins[x] ? one[x]() : 0), 0);
}
export const careCost = p => (p.care > 0 ? L.COST.care : 0);
// 所得稅每月預扣：用現在的月薪和年終推一年所得，五月報稅時多退少補
export const taxMonthly = p => (onJob(p) ? Math.round(incomeTax(p, p.salary * (12 + (p.bonusM || 0))) / 12 / 100) * 100 : 0);
export const lifeExp = p => laborPrem(p) + nhiPrem(p) + npsPrem(p) + taxMonthly(p) + insPrem(p) + careCost(p);
export const extraPay = p => (p.extra || []).reduce((t, e) => t + e.amt, 0);
export function wage(p) {
  if (p.retired || p.jobless > 0) return 0;
  if (p.parental > 0) return Math.round(insured(p) * L.LAW.parentalRate);
  return p.salary + extraPay(p);
}
export const lifeIncome = p => (p.retired ? (p.pension || 0) + (p.annuity || 0) : 0) + (p.ub ? p.ub.amt : 0) + allowance(p) + (p.spouse || 0);
export function laborPension(p, yrs) {
  const ins = insured(p);
  return yrs >= L.LAW.pensionMinYears ? Math.round(Math.max(ins * yrs * 0.00775 + 3000, ins * yrs * 0.0155)) : 0;
}
export const laborYears = p => Math.max(0, ageOf(p) - p.work0 - Math.floor((p.gapM || 0) / 12));

export function incomeTax(p, annual) {
  const T = L.LAW.tax, kids = p.kids || [];
  let net = annual - T.exempt * (1 + kids.length) - T.std * (p.married ? 2 : 1) - Math.min(T.salaryDed, annual)
    - kids.filter(a => a < 72).reduce((t, _, i) => t + T.preschool[i ? 1 : 0], 0) - (p.care > 0 ? T.ltc : 0);
  if (net <= 0) return 0;
  const b = T.brackets.find(x => net <= x[0]);
  return Math.max(0, Math.round((net * b[1] - b[2]) / 100) * 100);
}

function say(s, ev, text) { log(s, text); ev.push(text); }
function syncKids(p) { p.children = p.kids.length; }
function marry(p) { p.married = true; p.exp.living += 8000; p.spouse = 10000; }

function customProf(name, salary) {
  const r = x => Math.round(x / 500) * 500;
  return { id: 'custom', name: String(name || '自訂職業').slice(0, 8), salary, rent: true,
    exp: { tax: 0, housing: r(salary * 0.27), car: r(salary * 0.05), card: r(salary * 0.04), student: 0, living: r(salary * 0.3) },
    debts: { mortgage: 0, car: r(salary * 0.05) * 20, card: r(salary * 0.04) * 20, student: 0 },
    childCost: r(salary * 0.12), savings: r(salary * 0.4) };
}

// 開局時把年齡帶進來：年紀越大，存款與勞退帳戶越多，學貸已還完，可能已經結婚有小孩
function setupLife(s, p, prof, age) {
  const life = L.PROF_LIFE[prof.id] || L.PROF_LIFE.custom;
  const yrs = Math.max(0, age - life.start);
  p.exp.tax = 0;
  p.cash = prof.savings + Math.round(Math.min(prof.salary, 80000) * 0.1 * Math.max(0, yrs - 2) / 1000) * 1000;
  if (yrs >= 10) { p.exp.student = 0; p.debts.student = 0; }
  if (!prof.rent) p.debts.mortgage = Math.round(p.debts.mortgage * Math.max(0.3, 1 - yrs / 30) / 10000) * 10000;
  Object.assign(p, {
    am: age * 12 + Math.floor(rand(s) * 12), work0: life.start, bonusM: life.bonus, vehicle: life.vehicle, risky: !!life.risky,
    retired: false, pension: 0, annuity: 0, selfRet: false, gapM: 0,
    retAcct: Math.round(Math.min(prof.salary, L.LAW.retCap) * 0.06 * 12 * yrs * 1.25 / 1000) * 1000,
    married: false, spouse: 0, kids: [], care: 0, careN: 0, ins: { med: false, home: false, car: false }, insAt: {},
    extra: [], parental: 0, ub: null, later: [], guar: false, checkup: 0, aiRisk: 0,
    companyM: 12 + Math.floor(rand(s) * Math.min(yrs, 20) * 12), yInc: 0, yN: 0, reSal: 0, newCo: false,
  });
  if (age >= 30 && rand(s) < 0.55) marry(p);
  // 已婚的人可能已經有小孩：在 28～42 歲之間生的，滿 22 歲的已經畢業工作，不用再養
  if (p.married && age >= 29) {
    const n = Math.floor(rand(s) * 3);
    for (let i = 0; i < n; i++) {
      const kidM = Math.round((age - 28 - rand(s) * 14) * 12);
      if (kidM >= 0 && kidM < 22 * 12) p.kids.push(kidM);
    }
  }
  syncKids(p);
}

function checkRetire(s, p, ev) {
  if (p.retired || ageOf(p) < L.LAW.retireAge) return;
  const yrs = laborYears(p);
  p.pension = laborPension(p, yrs);
  p.annuity = Math.round(p.retAcct / 240);
  const lump = p.pension ? 0 : insured(p) * yrs;
  if (lump) p.cash += lump;
  p.retired = true; p.jobless = 0; p.ub = null; p.extra = []; p.parental = 0; p.aiRisk = 0; p.selfRet = false;
  const hb = healthOf(p).reduce((t, a) => t + a.cf, 0);
  say(s, ev, `${p.name} 滿 65 歲退休了！${hb ? `薪水停了，但健康事業每月 +${fmt(hb)} 照常進來；` : '薪水停了，'}${p.pension ? `改領勞保老年年金每月 ${fmt(p.pension)}（年資 ${yrs} 年）` : `勞保年資不到 15 年，一次領 ${fmt(lump)}`}，勞退帳戶 ${fmt(p.retAcct)} 改成每月領 ${fmt(p.annuity)}`);
  p.retAcct = 0;
}

function backToWork(s, p) {
  if (p.reSal) p.salary = p.reSal;
  if (p.newCo) p.companyM = 0;
  p.reSal = 0; p.newCo = false; p.ub = null;
  log(s, `${p.name} 回到職場上班了，月薪 ${fmt(p.salary)}`);
}

// 每個月的帳：勞退帳戶、報稅用的所得、卡債循環利息、各種倒數
function bookMonth(s, p) {
  const w = wage(p), self = selfRetAmt(p);
  if (onJob(p)) p.companyM = (p.companyM || 0) + 1;
  if (!p.retired) {
    p.retAcct = Math.round((p.retAcct + employerRet(p) + self) * (1 + L.LAW.retReturn / 12));
    p.yInc = (p.yInc || 0) + Math.max(0, w - self - (p.parental > 0 ? w : 0));
    p.yN = (p.yN || 0) + 1;
    p.yWith = (p.yWith || 0) + taxMonthly(p);
  }
  if (p.debts.card > 0 && p.exp.card > 0) {
    p.debts.card = Math.max(0, Math.round(p.debts.card * (1 + 0.15 / 12) - p.exp.card));
    if (!p.debts.card) { p.exp.card = 0; log(s, `${p.name} 的卡債繳完了，每月支出減少`); }
  }
  if (p.ub && --p.ub.m <= 0) p.ub = null;
  if (p.parental > 0 && --p.parental === 0) log(s, `${p.name} 育嬰留停結束，回公司上班`);
  p.extra = (p.extra || []).filter(e => --e.m > 0);
  if (p.care > 0 && --p.care === 0) log(s, `${p.name} 照顧長輩的這段日子告一段落`);
  if (p.checkup > 0) p.checkup--;
  if (p.healthy > 0) p.healthy--;
  if (p.jobless > 0) { p.gapM = (p.gapM || 0) + 1; if (--p.jobless === 0) backToWork(s, p); }
  p.kids = (p.kids || []).map(a => a + 1);
  const grown = p.kids.filter(a => a >= 22 * 12).length;
  if (grown) { p.kids = p.kids.filter(a => a < 22 * 12); log(s, `${p.name} 的孩子大學畢業開始工作，不用再負擔他的花費了`); }
  syncKids(p);
}

// 照真實月份發生的事：農曆年（2 月）年終與紅包、5 月報稅、各種稅費、單數月對發票
function calendar(s, p, ev) {
  const m = monthOf(s, p);
  if (m === 2) {
    if (onJob(p) && p.bonusM) { const b = Math.round(p.salary * p.bonusM / 100) * 100; p.cash += b; p.yInc += b; say(s, ev, `${p.name} 過年領年終獎金 ${p.bonusM} 個月 +${fmt(b)}`); }
    const red = (ageOf(p) < 65 ? L.COST.newYearParents : 0) + L.COST.newYearKid * (p.kids.length + 2);
    forcedPay(s, p, red, '過年紅包'); say(s, ev, `${p.name} 過年包紅包給${ageOf(p) < 65 ? '爸媽和' : ''}小朋友 -${fmt(red)}`);
  }
  if (m === 5 && p.yN > 0) {
    const annual = Math.round(p.yInc * 12 / p.yN);
    const tax = incomeTax(p, annual), paid = Math.round((p.yWith || 0) * 12 / p.yN / 100) * 100, diff = tax - paid;
    if (diff > 0) forcedPay(s, p, diff, '補稅'); else p.cash -= diff;
    say(s, ev, `五月報稅：${p.name} 一年所得約 ${fmt(annual)}，應繳所得稅 ${fmt(tax)}，每月已預扣 ${fmt(paid)}，${diff > 0 ? `要補繳 -${fmt(diff)}` : diff < 0 ? `退稅 +${fmt(-diff)}` : '剛好不用補也不用退'}`);
    p.yInc = 0; p.yN = 0; p.yWith = 0;
  }
  const bill = L.YEARLY_BILLS[m];
  if (bill) {
    const V = L.VEHICLE[p.vehicle] || L.VEHICLE.scooter, re = p.assets.filter(a => a.type === 're').length;
    const amt = { plate: V.plate, fuel: V.fuel, house: (p.rent ? 0 : 3000) + re * 6000, land: (p.rent ? 0 : 1500) + re * 3000 }[bill.key];
    if (amt > 0) { forcedPay(s, p, amt, bill.name); say(s, ev, `${p.name} 繳${bill.name} -${fmt(amt)}`); }
  }
  if (m % 2 === 1) {
    let r = rand(s), t = 0;
    for (const x of L.INVOICE) { t += x.p; if (r < t) { p.cash += x.amt; say(s, ev, `統一發票開獎：${p.name} 中了${x.name} +${fmt(x.amt)}`); break; } }
  }
}

function pickW(s, tbl) { const r = rand(s); let t = 0; for (const x of tbl) { t += x.p; if (r < t) return x; } return tbl[tbl.length - 1]; }
const insOK = (p, k) => p.ins && p.ins[k] && (p.insAt[k] ?? 0) < p.turns;
function covered(s, p, k, cost, why) {
  const cov = insOK(p, k) ? Math.round(cost * L.INSURANCE[k].cover) : 0;
  forcedPay(s, p, cost - cov, why);
  return cov ? `（${L.INSURANCE[k].name}理賠 ${fmt(cov)}，自付 ${fmt(cost - cov)}）` : `（沒有${L.INSURANCE[k].name}，全部自付）`;
}

function layoff(s, p, ev, why) {
  const yrs = Math.floor((p.companyM || 0) / 12);
  const sev = Math.round(Math.min(L.LAW.severanceMax, yrs * L.LAW.severancePerYear) * p.salary / 100) * 100;
  const ub = Math.round(insured(p) * L.LAW.unempRate / 100) * 100, maxM = ageOf(p) >= 45 ? 9 : 6;
  p.cash += sev;
  p.jobless = 3; p.ub = { amt: ub, m: 3, why: '失業給付' };
  p.reSal = Math.round(p.salary * (0.9 + rand(s) * 0.25) / 100) * 100; p.newCo = true;
  p.extra = []; p.aiRisk = 0; p.parental = 0;
  say(s, ev, `${why}：${p.name} 被資遣。資遣費 +${fmt(sev)}（年資 ${yrs} 年 × 0.5 個月薪水，最多 6 個月）；接下來 3 個月找工作，每月領失業給付 ${fmt(ub)}（投保薪資 6 成，最多可領 ${maxM} 個月）`);
}

// 每個月隨機發生的事（機率依年齡）
function randomLife(s, p, ev) {
  const age = ageOf(p), R = L.RISK, C = L.COST;
  if (rand(s) < R.red(age)) { const x = pickW(s, L.RED); forcedPay(s, p, x.amt, '紅包'); say(s, ev, `${p.name} 收到喜帖：${x.who}，包紅包 -${fmt(x.amt)}`); }
  if (rand(s) < R.white(age)) { const x = pickW(s, L.WHITE); forcedPay(s, p, x.amt, '白包'); say(s, ev, `${p.name}：${x.who} -${fmt(x.amt)}`); }
  const hk = p.healthy > 0 ? 0.7 : 1;
  if (rand(s) < R.sick(age) * hk) say(s, ev, `${p.name} 急病住院 5 天，病房差額和自費項目共 ${fmt(C.sick)}` + covered(s, p, 'med', C.sick, '住院費'));
  if (rand(s) < R.major(age) * hk / (p.checkup > 0 ? 2 : 1)) {
    const cost = p.checkup > 0 ? C.major / 2 : C.major;
    let t = `${p.name} 檢查出重大疾病${p.checkup > 0 ? '（有做健檢，比較早發現，花費減半）' : ''}，自費藥物和手術共 ${fmt(cost)}` + covered(s, p, 'med', cost, '醫療費');
    if (onJob(p)) { p.jobless = C.majorJobless; p.reSal = p.salary; t += `，要請假治療 ${C.majorJobless} 個月沒有薪水`; }
    say(s, ev, t);
  }
  if (rand(s) < R.crash()) {
    const V = L.VEHICLE[p.vehicle] || L.VEHICLE.scooter, third = rand(s) < 0.3, cost = V.fix + (third ? C.crashThird : 0);
    say(s, ev, `${p.name} 騎車開車出了車禍，修車 ${fmt(V.fix)}${third ? `，還撞傷別人要賠 ${fmt(C.crashThird)}` : ''}` + covered(s, p, 'car', cost, '車禍'));
  }
  if (onJob(p) && rand(s) < R.injury(p.risky)) {
    p.jobless = 2; p.reSal = p.salary; p.ub = { amt: insured(p), m: 2, why: '職災傷病給付' };
    say(s, ev, `${p.name} 上班時受傷（職災），要休養 2 個月。醫療費由勞保職災保險支付，休養期間每月領職災傷病給付 ${fmt(insured(p))}`);
  }
  const n = props(p);
  if (n && rand(s) < R.quake()) say(s, ev, `大地震！${p.name} 名下 ${n} 間房子牆面龜裂要修 ${fmt(n * C.quake)}` + covered(s, p, 'home', n * C.quake, '地震修繕'));
  if (n && rand(s) < R.typhoon(monthOf(s, p))) say(s, ev, `颱風來襲！${p.name} 名下 ${n} 間房子漏水淹水要修 ${fmt(n * C.typhoon)}` + covered(s, p, 'home', n * C.typhoon, '颱風修繕'));
  if (!p.care && (p.careN || 0) < 2 && rand(s) < R.care(age)) {
    p.care = C.careMonths; p.careN = (p.careN || 0) + 1;
    say(s, ev, `${p.name} 的爸媽中風需要長期照顧。申請長照 2.0 補助後，每月還要自付 ${fmt(C.care)}，大約 ${C.careMonths} 個月（報稅可以扣長照特別扣除額）`);
  }
  if (p.aiRisk > 0) { p.aiRisk--; if (onJob(p) && rand(s) < 0.11) layoff(s, p, ev, '公司導入 AI 縮編'); }
  if (p.guar && rand(s) < 0.01) { p.guar = false; forcedPay(s, p, 300000, '代償'); say(s, ev, `${p.name} 幫忙作保的親戚繳不出房貸，銀行找保證人代償 -${fmt(300000)}`); }
  p.later = (p.later || []).filter(x => {
    if (x.t > p.turns) return true;
    if (rand(s) < x.p) { if (x.amt > 0) p.cash += x.amt; else forcedPay(s, p, -x.amt, x.why); say(s, ev, x.hit); }
    else if (x.miss) say(s, ev, x.miss);
    return false;
  });
}

// 人生與職場卡（泰瑞版多了健康事業相關的人生卡）
const lifeCards = s => (s.settings.theme === 'tgi' ? [...L.LIFE_CARDS, ...L.TGI_LIFE_CARDS] : L.LIFE_CARDS);
const healthOf = p => p.assets.filter(a => a.kind === '健康事業');
function grantHealth(s, p, id) {
  const c = theme(s).small.find(x => x.id === id);
  p.assets.push({ aid: s.nextId++, type: c.type, kind: c.kind, name: c.name, cost: c.cost, down: c.down, mortgage: c.cost - c.down, cf: c.cf, base: c.cf });
  return c;
}
function drawLife(s, p, deck) {
  const all = deck === 'career' ? L.CAREER_CARDS : lifeCards(s);
  for (let k = 0; k < all.length * 2; k++) {
    if (!s.decks[deck] || !s.decks[deck].length) s.decks[deck] = shuffle(s, all.map(c => c.id));
    const id = s.decks[deck].shift();
    const c = all.find(x => x.id === id);
    if (!c) continue;
    if (!c.when || c.when(p)) return c;
  }
  return null;
}
const homePrice = p => Math.min(20000000, Math.max(6000000, Math.round(p.salary * 12 * 10 / 100000) * 100000));
const mortgagePay = loan => Math.round(loan * (0.022 / 12) / (1 - Math.pow(1 + 0.022 / 12, -360)) / 100) * 100;

// 把一張卡變成畫面要顯示的選擇（數字照這位玩家算好）
function lifeChoice(s, p, c) {
  const L1 = { id: c.id, title: c.title, desc: c.desc, opts: c.opts.slice(), cost: c.opts.map(() => 0) };
  const H = p.exp.housing;
  switch (c.id) {
    case 'L1': L1.desc = `房東說下個月起房租漲 10%（${fmt(H)} → ${fmt(Math.round(H * 1.1 / 100) * 100)}）。搬家要花 2.5 萬搬家費，但可以找到原價的房子。`; break;
    case 'L2': L1.desc = `房東要賣房子，你一定要搬。搬家費 2.5 萬，新房子房租多 8%（${fmt(H)} → ${fmt(Math.round(H * 1.08 / 100) * 100)}）。`; break;
    case 'L3': {
      const price = homePrice(p), down = Math.round(price * 0.2), pay = mortgagePay(price - down);
      L1.desc = `總價 ${fmt(price)} 的房子，頭期款 2 成 ${fmt(down)}，其餘跟銀行貸 30 年、利率 2.2%，每月房貸 ${fmt(pay)}（現在房租 ${fmt(H)}）。買了以後不用付房租，但每年要繳房屋稅、地價稅，地震颱風也要自己修。`;
      L1.cost[0] = down; L1.price = price; break;
    }
    case 'L4': L1.cost[0] = 100000; break;
    case 'L8': L1.cost[0] = 500; break;
    case 'L9': L1.cost[0] = 80000; break;
    case 'L10': L1.cost[0] = 12000; break;
    case 'L11': L1.cost[0] = 40000; break;
    case 'C1': L1.desc = `新公司月薪多 15%（${fmt(p.salary)} → ${fmt(Math.round(p.salary * 1.15 / 100) * 100)}），但年資重新算，將來被資遣時資遣費會變少（你現在的年資 ${Math.floor((p.companyM || 0) / 12)} 年）。`; break;
    case 'C2': L1.desc = `表現被看見，升遷並加薪 8%（${fmt(p.salary)} → ${fmt(Math.round(p.salary * 1.08 / 100) * 100)}）。`; break;
    case 'C4': L1.cost[0] = 20000; break;
    case 'C5': L1.cost[0] = 25000; break;
    case 'G1': {
      const hb = healthOf(p).reduce((t, a) => t + a.cf, 0);
      L1.desc = `爸媽住院要開刀，出院後要有人照顧 1 個月。上班族請假就沒有薪水，請看護一天約 2,800 元。` +
        (hb ? `你的健康事業收入每月 ${fmt(hb)} 不用打卡，請假陪爸媽的時候照常進來。` : '如果有一份不用打卡的收入，就能安心請假陪爸媽。');
      L1.cost[1] = 84000; break;
    }
    case 'G3': case 'G4': L1.cost[0] = 8000; break;
    case 'G6': L1.cost[0] = 15000; break;
    case 'G7': L1.cost[0] = 2000; break;
    case 'C6': L1.desc = `接下來 3 個月可以加班，每月多領加班費 ${fmt(Math.round(p.salary * 0.15 / 100) * 100)}。但連續加班，有 2 成機率累到掛急診。`; break;
  }
  return L1;
}

function lifeSquare(s, p, deck) {
  const T = s.turn;
  if (deck === 'career' && p.retired) deck = 'life';
  if (deck === 'career' && !onJob(p)) { log(s, `${p.name} ${p.parental > 0 ? '正在育嬰留停' : '正在休養或找工作'}，職場的事這次跟你無關`); T.phase = 'post'; return; }
  const c = drawLife(s, p, deck);
  if (!c) { T.phase = 'post'; return; }
  T.life = lifeChoice(s, p, c);
  T.phase = 'life';
}

function familySquare(s, p) {
  const T = s.turn, age = ageOf(p);
  if (!p.married && age < 50) {
    T.life = { id: 'MARRY', title: '遇到想共度一生的人', desc: '結婚要辦婚宴、拍婚紗、買金飾，扣掉親友包的紅包，自己大約要出 15 萬。婚後兩個人一起生活，生活費每月 +8,000，配偶也會分擔家用每月 +1 萬。',
      opts: ['結婚（15 萬）', '先不要'], cost: [150000, 0] };
    T.phase = 'life'; return;
  }
  if (p.married && age < 46 && p.kids.length < D.MAX_CHILDREN) {
    const birth = L.LAW.birthGrant + (onJob(p) ? insured(p) * L.LAW.laborBirthMonths : 0);
    T.life = { id: 'BABY', title: '家裡多了一個小寶貝',
      desc: `政府生育補助加上勞保生育給付，一共可以領 ${fmt(birth)}。小孩 5 歲以前每月有育兒津貼（第 1 名 5,000、第 2 名 6,000、第 3 名起 7,000）；之後安親班、補習、大學學費，花費會越來越多。要不要請育嬰留職停薪 6 個月在家帶小孩？期間領投保薪資的 8 成（${fmt(Math.round(insured(p) * L.LAW.parentalRate))}）。`,
      opts: ['照常上班', '育嬰留停 6 個月'], cost: [0, 0], birth };
    T.phase = 'life'; return;
  }
  log(s, age >= 46 ? `${p.name} 帶爸媽去健康檢查，全家平安` : `${p.name} 全家出遊，家裡熱鬧但支出不變`);
  T.phase = 'post';
}

function doLife(s, p, i) {
  const T = s.turn, c = T.life;
  i = (i | 0) < 0 ? c.cost.indexOf(Math.min(...c.cost)) : Math.max(0, Math.min(c.opts.length - 1, i | 0));
  if (c.cost[i] > p.cash) throw new Error('現金不夠，可以先向銀行借錢');
  const ev = [];
  const r100 = x => Math.round(x / 100) * 100;
  const say1 = t => say(s, ev, `${p.name}：${t}`);
  const id = c.id;
  if (id === 'MARRY') { if (!i) { p.cash -= 150000; marry(p); say1('結婚了！婚宴自付 15 萬，之後生活費 +8,000、配偶分擔家用 +1 萬'); } else say1('先專心拚事業'); }
  else if (id === 'BABY') {
    p.kids.push(0); syncKids(p); p.cash += c.birth;
    if (i) { p.parental = L.LAW.parentalMonths; p.extra = []; }
    say1(`迎接新生兒，領生育補助與生育給付 +${fmt(c.birth)}${i ? `，請育嬰留停 6 個月，每月領 ${fmt(Math.round(insured(p) * L.LAW.parentalRate))}` : ''}`);
  }
  else if (id === 'L1') { if (!i) { p.exp.housing = r100(p.exp.housing * 1.1); say1(`接受漲租，房租變成 ${fmt(p.exp.housing)}`); } else { forcedPay(s, p, 25000, '搬家費'); say1('搬家，付搬家費 -2.5 萬，房租維持不變'); } }
  else if (id === 'L2') { forcedPay(s, p, 25000, '搬家費'); p.exp.housing = r100(p.exp.housing * 1.08); say1(`搬家 -2.5 萬，新房租 ${fmt(p.exp.housing)}`); }
  else if (id === 'L3') {
    if (!i) {
      const down = c.cost[0], loan = c.price - down;
      p.cash -= down; p.rent = false; p.exp.housing = mortgagePay(loan); p.debts.mortgage = loan; p.home = c.price;
      say1(`買下自住房，付頭期款 -${fmt(down)}，每月房貸 ${fmt(p.exp.housing)}，不用再付房租`);
    } else say1('繼續租房子，保留現金');
  }
  else if (id === 'L4') {
    if (!i) { p.cash -= 100000; p.later.push({ t: p.turns + 6, p: 0.5, amt: 100000, why: '', hit: `${p.name} 的朋友把 10 萬還來了`, miss: `${p.name} 借出去的 10 萬，朋友一直沒還，聯絡不上了` }); say1('借給朋友 10 萬，約好半年後還'); }
    else say1('婉拒借錢');
  }
  else if (id === 'L5') { if (!i) { p.guar = true; say1('答應當保證人。之後每個月都有可能被銀行找去代償'); } else say1('婉拒當保證人'); }
  else if (id === 'L6') {
    if (!i) { p.cash += 580000; say1('老家賣掉，扣仲介費後拿到 +58 萬'); }
    else { p.assets.push({ aid: s.nextId++, type: 're', kind: '老家', name: '繼承的老家（出租）', cost: 600000, down: 0, mortgage: 0, cf: 3000 }); say1('留下老家出租，每月租金 +3,000'); }
  }
  else if (id === 'L7') { if (!i) { p.cash += 200000; say1('繼承遺產，50 萬存款還掉 30 萬欠款，拿到 +20 萬'); } else say1('向法院拋棄繼承，存款和欠款都跟你無關'); }
  else if (id === 'L8') {
    if (!i) { p.cash -= 500; let w = 0; for (let k = 0; k < 10; k++) if (rand(s) < 1 / 32) w += 400; p.cash += w; say1(`合買大樂透花 500 元，${w ? `中了普獎拿回 ${fmt(w)}` : '一個號碼都沒對中'}。長期來看，買彩券平均只拿回一小部分`); }
    else say1('不買樂透，把錢留下來');
  }
  else if (id === 'L9') {
    if (!i) { p.cash -= 80000; say1('植牙 -8 萬'); }
    else { p.later.push({ t: p.turns + 6, p: 0.5, amt: -120000, why: '植牙', hit: `${p.name} 拖太久，旁邊的牙也壞了，要植兩顆 -12 萬`, miss: '' }); say1('先不植牙'); }
  }
  else if (id === 'L10') { if (!i) { p.cash -= 12000; p.checkup = 12; say1('做自費健檢 -1.2 萬，一年內重大疾病機率與花費減半'); } else say1('這次不做健檢'); }
  else if (id === 'L11') { if (!i) { p.cash -= 40000; p.exp.living = Math.max(0, p.exp.living - 600); say1('做近視雷射 -4 萬，以後每月少花 600 買眼鏡和隱形眼鏡'); } else say1('繼續戴眼鏡'); }
  else if (id === 'L12') { if (!i) { const a = Math.floor(p.cash * 0.5); p.cash -= a; say1(`照著轉帳，被騙走 ${fmt(a)}！公務機關不會打電話要你轉帳`); } else say1('掛掉電話打 165 查證，是詐騙'); }
  else if (id === 'G1') {
    const hb = healthOf(p).reduce((t, a) => t + a.cf, 0);
    if (!i) {
      if (onJob(p)) { p.extra.push({ amt: -p.salary, m: 1, why: '請假照顧爸媽（無薪）' }); say1(`請假 1 個月照顧爸媽，下個月沒有薪水${hb ? `，但健康事業每月 +${fmt(hb)} 照常進來` : ''}`); }
      else say1('時間比較彈性，自己照顧爸媽');
    } else { p.cash -= 84000; say1('請看護照顧爸媽 1 個月 -8.4 萬'); }
  }
  else if (id === 'G2') { if (!i) { p.tgiTip = true; say1('去聽健康事業說明會，下次抽小投資會抽到健康事業卡'); } else say1('沒去聽說明會'); }
  else if (id === 'G3' || id === 'G4') {
    if (!i) { p.cash -= 8000; const c = grantHealth(s, p, 't1'); say1(`開始經營健康事業「${c.name}」-8,000，每月被動收入 +${fmt(c.cf)}，之後團隊還會成長`); }
    else say1('先繼續觀望');
  }
  else if (id === 'G5') { const hs = healthOf(p); hs.forEach(a => { a.cf += 300; }); say1(`老朋友持續回購，${hs.length} 筆健康事業每月各 +300`); }
  else if (id === 'G6') { if (!i) { p.cash -= 15000; p.healthy = 12; say1('全家一起運動、吃得均衡 -1.5 萬，接下來 12 個月生病機率降低 3 成'); } else say1('以後再說'); }
  else if (id === 'G7') {
    if (!i) {
      p.cash -= 2000;
      const a = healthOf(p).sort((x, y) => (x.cf / (x.base || x.cf)) - (y.cf / (y.base || y.cf)))[0];
      const inc = a ? Math.max(0, Math.min(500, (a.base || a.cf) * D.HEALTH_GROWTH.max - a.cf)) : 0;
      if (a) a.cf += inc;
      say1(`陪新夥伴辦分享會 -2,000，夥伴留下來了${inc ? `，「${a.name}」每月收入 +${fmt(inc)}` : ''}`);
    } else say1('這次沒空');
  }
  else if (id === 'C1') { if (!i) { p.salary = r100(p.salary * 1.15); p.companyM = 0; say1(`跳槽成功，月薪 ${fmt(p.salary)}，年資重新算`); } else say1('留在原公司，年資繼續累積'); }
  else if (id === 'C2') { p.salary = r100(p.salary * 1.08); say1(`升遷，月薪變成 ${fmt(p.salary)}`); }
  else if (id === 'C3') {
    if (!i) { p.salary = r100(p.salary * 0.9); say1(`接受減薪，月薪 ${fmt(p.salary)}`); }
    else { p.reSal = p.salary; p.newCo = true; p.jobless = 2; say1('自願離職，沒有資遣費、也不能領失業給付，找工作 2 個月'); }
  }
  else if (id === 'C4') {
    if (!i) { p.cash -= 20000; p.salary = r100(p.salary * 1.05); say1(`參加 AI 轉職培訓 -2 萬，學會新技能，月薪 +5%（${fmt(p.salary)}）`); }
    else { p.aiRisk = 6; say1('不理會。接下來半年，每個月都有可能被資遣'); }
  }
  else if (id === 'C5') {
    if (!i) { p.cash -= 25000; const d = die(s); T.dice = [d]; if (d >= 3) { p.salary += 6000; say1(`擲出 ${d} 點，考上證照！月薪 +6,000`); } else say1(`擲出 ${d} 點，這次沒考上，報名費和補習費 2.5 萬白花了`); }
    else say1('這次不考');
  }
  else if (id === 'C6') {
    if (!i) { p.extra.push({ amt: r100(p.salary * 0.15), m: 3, why: '加班費' }); p.later.push({ t: p.turns + 2, p: 0.2, amt: -L.COST.sick, why: '急診', hit: `${p.name} 連續加班累倒掛急診 -${fmt(L.COST.sick)}`, miss: '' }); say1('接下來 3 個月加班，每月多領加班費'); }
    else say1('準時下班，顧好身體');
  }
  else if (id === 'C7') {
    if (!i) { p.extra.push({ amt: 8000, m: 6, why: '兼差' }); p.later.push({ t: p.turns + 3, p: 0.15, amt: -20000, why: '兼差意外', hit: `${p.name} 兼差跑外送擦撞受傷，醫藥費和修車 -2 萬`, miss: '' }); say1('開始下班兼差，接下來 6 個月每月 +8,000'); }
    else say1('不兼差，下班好好休息');
  }
  else if (id === 'C8') {
    if (!i) { p.exp.living += 3000; say1('跟著公司搬，每月通勤費 +3,000'); }
    else { p.reSal = p.salary; p.newCo = true; p.jobless = 2; say1('自願離職，沒有資遣費、也不能領失業給付，找工作 2 個月'); }
  }
  T.result = ev;
  T.life = null;
  T.phase = 'post';
}

// 每回合時間：0 代表不限時、不自動代打（用很遠的期限表示）
const turnMs = s => (s.settings.turnSec ? s.settings.turnSec * 1000 : 3650 * 86400000);
const humans = s => s.seats.filter(id => !s.players[id].bot && !s.players[id].out);

// ---------- 動作 ----------
const TURN_ACTIONS = new Set(['life', 'opt', 'mbuy', 'msell', 'roll', 'dream', 'chooseDeal', 'pick', 'buy', 'pass', 'charity', 'learn', 'borrow', 'repay', 'end', 'obuy', 'odream', 'ocharity']);

export function apply(state, actor, a, now) {
  const s = JSON.parse(JSON.stringify(state));
  const fn = () => {
    if (a.type === 'pickChar') {
      if (s.status !== 'lobby') throw new Error('遊戲已經開始');
      const p = s.players[actor];
      if (!p) throw new Error('你不是玩家');
      const k = a.pick;
      if (!k) { delete p.pick; return; }
      const age = k.age ? k.age | 0 : 0;
      if (age && (age < L.AGE_MIN || age > L.AGE_MAX)) throw new Error(`年齡要在 ${L.AGE_MIN}～${L.AGE_MAX} 歲之間`);
      if (k.prof === 'custom') {
        const sal = Math.round((+k.salary || 0) / 100) * 100;
        if (sal < 29500 || sal > 500000) throw new Error('月薪要在 29,500～500,000 之間（最低是基本工資）');
        p.pick = { prof: 'custom', name: String(k.name || '自訂職業').trim().slice(0, 8) || '自訂職業', salary: sal, age };
      } else p.pick = { prof: D.PROFESSIONS.some(x => x.id === k.prof) ? k.prof : '', age };
      return;
    }
    if (a.type === 'join') {
      if (s.status !== 'lobby') { if (!s.players[actor]) throw new Error('遊戲已經開始，只能觀戰'); return; }
      return addPlayer(s, actor, a.name, false);
    }
    if (['addBot', 'kick', 'settings', 'start', 'restart'].includes(a.type)) {
      if (actor !== s.host && actor !== '__local') throw new Error('只有房主可以這樣做');
      if (a.type === 'restart') {
        s.status = 'lobby'; s.turn = null; s.winner = null; s.reason = null; s.log = [];
        for (const id of s.seats) { const p = s.players[id]; s.players[id] = { id, name: p.name, bot: p.bot, color: p.color, ...(p.pick ? { pick: p.pick } : {}) }; }
        return;
      }
      if (s.status === 'playing' && a.type === 'settings' && [0, 60, 120, 180, 300, 600].includes(a.turnSec)) {
        s.settings.turnSec = a.turnSec; s.turn.deadline = now + turnMs(s);
        log(s, a.turnSec ? `房主改成：超過 ${a.turnSec / 60} 分鐘由 AI 代打` : '房主改成：不自動代打，慢慢想');
        return;
      }
      if (s.status !== 'lobby') throw new Error('遊戲進行中不能改');
      if (a.type === 'addBot') {
        const used = s.seats.map(id => s.players[id].name);
        const name = D.BOT_NAMES.find(n => !used.includes(n + '（電腦）')) || '電腦';
        return addPlayer(s, 'bot' + s.nextId++, name + '（電腦）', true);
      }
      if (a.type === 'kick') {
        if (a.pid === s.host) throw new Error('不能踢掉房主');
        delete s.players[a.pid]; s.seats = s.seats.filter(x => x !== a.pid); return;
      }
      if (a.type === 'settings') {
        const st = s.settings;
        if (a.theme && D.THEMES[a.theme]) st.theme = a.theme;
        if ([0, 60, 120, 180, 300, 600].includes(a.turnSec)) st.turnSec = a.turnSec;
        if ([0, 20, 30, 45, 60, 90].includes(a.maxMin)) st.maxMin = a.maxMin;
        if ([0, 3, 6, 12].includes(a.rankEvery)) st.rankEvery = a.rankEvery;
        return;
      }
      return startGame(s, now, a.market);
    }
    if (a.type === 'leave') {
      if (s.status !== 'lobby' || actor === s.host) return;
      delete s.players[actor]; s.seats = s.seats.filter(x => x !== actor); return;
    }
    if (s.status !== 'playing') throw new Error('遊戲沒有在進行');
    if (a.type === 'sell') {
      const p = s.players[actor];
      if (!p) throw new Error('你不是玩家');
      return doSell(s, p, a.aid, a.qty);
    }
    if (a.type === 'auto') {
      const p = cur(s);
      // 其他真人可以手動請 AI 代打：這位玩家 30 秒沒動作（離線、手機睡著、忘了按）
      const manual = a.reason === 'manual' && s.players[actor] && !s.players[actor].bot && actor !== p.id && now >= s.turn.lastAt + 30000;
      const ok = p.bot || manual || now >= s.turn.deadline || (a.reason === 'offline' && s.settings.turnSec && now >= s.turn.lastAt + 6000);
      if (!ok) throw new Error('還沒輪到代打');
      const n0 = s.turn.n;
      // 電腦玩家做完決定後先停下來，等真人按「確認」才換下一位（太久沒人按就自動繼續）
      if (p.bot && s.turn.botWait) {
        if (now < s.turn.deadline) throw new Error('等真人確認');
        return endTurn(s, now);
      }
      for (let i = 0; i < (a.all ? 30 : 1) && s.status === 'playing' && s.turn.n === n0; i++) {
        const x = safeAi(s, p);
        if (p.bot && x.type === 'end' && humans(s).length) {
          s.turn.botWait = true; s.turn.deadline = now + turnMs(s); s.turn.lastAt = now;
          return;
        }
        if (x.type === 'sell') doSell(s, p, x.aid, x.qty); else turnAction(s, p, x, now);
      }
      if (!p.bot && s.turn.n !== n0) log(s, a.reason === 'manual' ? `${s.players[actor].name} 請 AI 幫 ${p.name} 走完這回合` : a.reason === 'offline' ? `${p.name} 離線中，由 AI 代打` : `${p.name} 超過時間，由 AI 代打`);
      if (s.status === 'playing' && s.turn.n === n0) s.turn.lastAt = now;
      return;
    }
    if (a.type === 'botNext') {
      if (!s.turn.botWait) return;
      const q = s.players[actor];
      if (actor !== '__local' && (!q || q.bot)) throw new Error('只有玩家可以按確認');
      return endTurn(s, now);
    }
    if (!TURN_ACTIONS.has(a.type)) throw new Error('不明的動作');
    if (actor !== s.turn.pid && actor !== '__local') throw new Error('還沒輪到你');
    turnAction(s, cur(s), a, now);
    if (s.status === 'playing' && s.turn.pid === actor) { s.turn.lastAt = now; s.turn.deadline = Math.max(s.turn.deadline, now + 20000); }
  };
  fn();
  s.v = (state.v || 0) + 1;
  return s;
}

function need(s, ...phases) { if (!phases.includes(s.turn.phase)) throw new Error('現在不能這樣做'); }

function turnAction(s, p, a, now) {
  const T = s.turn;
  const th = theme(s);
  switch (a.type) {
    case 'dream':
      need(s, 'dream');
      if (!th.dreams[a.d]) throw new Error('沒有這個夢想');
      p.dream = a.d; T.phase = 'roll';
      log(s, `${p.name} 的夢想是「${th.dreams[a.d].name}」`);
      return;
    case 'roll': need(s, 'roll'); return roll(s, p, a.n | 0, now);
    case 'chooseDeal': {
      need(s, 'chooseDeal');
      const deck = a.size === 'big' ? 'big' : 'small';
      if (p.tgiTip && deck === 'small') {
        p.tgiTip = false;
        const hs = theme(s).small.filter(c => c.kind === '健康事業');
        return afterCard(s, p, { ...hs[Math.floor(rand(s) * hs.length)] });
      }
      if (p.intel) {
        p.intel = false;
        T.options = [drawCard(s, deck), drawCard(s, deck)];
        T.phase = 'pick';
        return;
      }
      return afterCard(s, p, drawCard(s, deck));
    }
    case 'pick': need(s, 'pick'); { const c = T.options[a.i ? 1 : 0]; T.options = null; return afterCard(s, p, c); }
    case 'buy': need(s, 'deal'); return doBuy(s, p, a.qty);
    case 'pass': need(s, 'deal'); T.phase = 'post'; return;
    case 'charity':
      need(s, 'charity');
      if (a.yes) {
        if (T.amount > p.cash) throw new Error('現金不夠');
        p.cash -= T.amount; p.charity = 3;
        log(s, `${p.name} 捐出 ${fmt(T.amount)} 做公益，接下來 3 回合可以擲 2 顆骰子`);
      }
      T.phase = 'post'; return;
    case 'learn':
      need(s, 'learn');
      if (a.yes) {
        if (T.amount > p.cash) throw new Error('現金不夠');
        p.cash -= T.amount; p.intel = true;
        log(s, `${p.name} 報名${th.learnName}，下次抽投資可以看 2 張選 1 張`);
      }
      T.phase = 'post'; return;
    case 'borrow': {
      if (p.ring !== 'inner') throw new Error('自由大道不能向銀行借錢');
      const amt = Math.round((a.amt | 0) / U) * U;
      if (amt < U || amt > 5000000) throw new Error('借款要以 1 萬為單位');
      p.bankLoan += amt; p.cash += amt;
      log(s, `${p.name} 向銀行借 ${fmt(amt)}，每月利息 +${fmt(amt / U * D.BANK_RATE)}`);
      return;
    }
    case 'repay': {
      if (p.ring !== 'inner') throw new Error('自由大道不用還舊債');
      if (a.kind === 'bank') {
        const amt = Math.round((a.amt | 0) / U) * U;
        if (amt < U || amt > p.bankLoan) throw new Error('還款金額不對');
        if (amt > p.cash) throw new Error('現金不夠');
        p.cash -= amt; p.bankLoan -= amt;
        log(s, `${p.name} 還銀行 ${fmt(amt)}`);
        return;
      }
      const k = a.kind;
      if (!['car', 'card', 'student', 'mortgage'].includes(k) || !p.debts[k]) throw new Error('沒有這筆債');
      if (p.debts[k] > p.cash) throw new Error('現金不夠一次還清');
      p.cash -= p.debts[k]; p.debts[k] = 0;
      if (k === 'mortgage') p.exp.housing = 0; else p.exp[k] = 0;
      log(s, `${p.name} 還清${D.DEBT_LABELS[k]}，每月支出減少`);
      return;
    }
    case 'end': need(s, 'post'); return endTurn(s, now);
    case 'life': need(s, 'life'); return doLife(s, p, a.i);
    case 'opt': {
      if (T.phase === 'dream') throw new Error('先選好夢想');
      if (p.ring !== 'inner') throw new Error('自由大道不用再管這些');
      if (a.k === 'selfRet') {
        if (p.retired) throw new Error('已經退休了');
        p.selfRet = !!a.on;
        log(s, `${p.name} ${a.on ? `開始勞退自提 6%，每月從薪水存 ${fmt(selfRetAmt(p))} 到退休帳戶` : '停止勞退自提'}`);
        return;
      }
      if (!L.INSURANCE[a.k]) throw new Error('沒有這種保險');
      p.ins[a.k] = !!a.on; if (a.on) p.insAt[a.k] = p.turns;
      log(s, `${p.name} ${a.on ? '投保' : '退保'}${L.INSURANCE[a.k].name}${a.on ? `，每月保費 ${fmt(insPrem(p, a.k))}` : ''}`);
      return;
    }
    case 'mbuy': case 'msell':
      if (T.phase === 'dream') throw new Error('先選好夢想');
      return mTrade(s, p, a.k, a.amt, a.type === 'msell');
    case 'obuy': {
      need(s, 'obiz');
      const b = th.outerBiz[T.biz];
      if (!a.yes) { T.phase = 'post'; return; }
      if (b.down > p.cash) throw new Error('現金不夠');
      p.cash -= b.down;
      if (b.roll) {
        const r = die(s); T.dice = [r];
        if (r < b.roll) { log(s, `${p.name} 投資「${b.name}」擲出 ${r} 點，失敗，賠掉 ${fmt(b.down)}`); T.phase = 'post'; return; }
        log(s, `${p.name} 投資「${b.name}」擲出 ${r} 點，成功！`);
      }
      s.outerOwner[T.biz] = p.id;
      p.freeIncome += b.cf;
      log(s, `${p.name} 買下「${b.name}」，自由收入 +${fmt(b.cf)}`);
      T.phase = 'post';
      return checkWin(s, p);
    }
    case 'odream': {
      need(s, 'odream');
      if (!a.yes) { T.phase = 'post'; return; }
      const c = dreamCost(s, p);
      if (c > p.cash) throw new Error('現金不夠');
      p.cash -= c;
      log(s, `${p.name} 花 ${fmt(c)} 實現夢想「${th.dreams[p.dream].name}」，獲勝！`);
      return finish(s, p.id, 'dream');
    }
    case 'ocharity':
      need(s, 'ocharity');
      if (a.yes) {
        if (T.amount > p.cash) throw new Error('現金不夠');
        p.cash -= T.amount; p.ocharity = 3;
        log(s, `${p.name} 成立公益基金 ${fmt(T.amount)}，接下來 3 回合可以擲 1–3 顆骰子`);
      }
      T.phase = 'post'; return;
  }
}

// ---------- 電腦玩家 ----------
function buffer(p) { return Math.max(20000, totalExp(p)); }

function scoreDeal(p, c) {
  if (!c) return -1;
  if (c.type === 'split') return 0;
  if (c.type === 'stock') { const st = D.STOCKS[c.sym]; return (st.hi - c.price) / (st.hi - st.lo); }
  return c.down > 0 ? (c.cf * 12) / c.down : 0;
}

export function aiAction(s, p) {
  const T = s.turn;
  const th = theme(s);
  switch (T.phase) {
    case 'dream': {
      let best = 0;
      th.dreams.forEach((d, i) => { if (d.cost < th.dreams[best].cost) best = i; });
      return { type: 'dream', d: rand({ rng: (s.rng ^ p.turns) >>> 0 }) < 0.5 ? best : (p.turns + s.seats.indexOf(p.id)) % th.dreams.length };
    }
    case 'roll': { const o = dieOptions(p); return { type: 'roll', n: o.includes(2) ? 2 : o[0] }; }
    case 'chooseDeal': return { type: 'chooseDeal', size: p.cash > 300000 ? 'big' : 'small' };
    case 'pick': return { type: 'pick', i: scoreDeal(p, T.options[1]) > scoreDeal(p, T.options[0]) ? 1 : 0 };
    case 'deal': {
      const c = T.card;
      const sell = aiSell(s, p);
      if (sell) return sell;
      if (c.type === 'scam') return { type: 'pass' };
      if (c.type === 'dip') {
        const amt = Math.floor((p.cash - buffer(p) * 2) * 0.4 / 1000) * 1000;
        return amt >= 5000 ? { type: 'buy', qty: amt } : { type: 'pass' };
      }
      if (c.type === 'stock') {
        const st = D.STOCKS[c.sym];
        const cheap = c.price <= st.lo + (st.hi - st.lo) * 0.3;
        const qty = Math.min(30, Math.floor((p.cash - buffer(p)) / (c.price * D.SHARE_LOT)));
        if ((cheap || c.div) && qty >= 1) return { type: 'buy', qty };
        return { type: 'pass' };
      }
      if (c.cf <= 0) return c.down <= p.cash - buffer(p) && c.down <= 60000 ? { type: 'buy' } : { type: 'pass' };
      if (c.down <= p.cash - buffer(p) * 0.5) return { type: 'buy' };
      // 先賣掉投資湊頭期款，不夠再借錢（投資報酬要高於利息，借了以後現金流還是正的）
      const short = c.down - Math.max(0, p.cash - buffer(p) * 0.5);
      const held = Object.keys(p.inv || {}).sort((x, y) => s.market.assets[y].last - s.market.assets[x].last)[0];
      if (held && (c.cf * 12) / c.down > 0.3) return { type: 'msell', k: held, amt: 'all' };
      const loan = Math.ceil(short / U) * U;
      const pay = loan / U * D.BANK_RATE;
      if (c.cf > pay * 3 && cashflow(p) - pay > 5000) return { type: 'borrow', amt: loan };
      return { type: 'pass' };
    }
    case 'charity': return { type: 'charity', yes: T.amount <= p.cash - buffer(p) };
    case 'learn': return { type: 'learn', yes: T.amount <= p.cash - buffer(p) };
    case 'life': {
      const c = T.life, card = [...L.LIFE_CARDS, ...L.TGI_LIFE_CARDS, ...L.CAREER_CARDS].find(x => x.id === c.id);
      let i = c.id === 'MARRY' ? (p.cash > 300000 ? 0 : 1) : c.id === 'BABY' ? 0 : card && card.ai ? card.ai(s, p, c) : 0;
      if (c.cost[i] > p.cash - buffer(p)) i = c.cost.indexOf(Math.min(...c.cost));
      return { type: 'life', i };
    }
    case 'post': {
      const sell = aiSell(s, p);
      if (sell) return sell;
      if (p.ring === 'inner') {
        const want = { med: ageOf(p) >= 30, home: props(p) > 0, car: p.vehicle === 'car' };
        for (const k in want) if (!!p.ins[k] !== want[k]) return { type: 'opt', k, on: want[k] };
        const sr = !p.retired && ageOf(p) >= 40 && cashflow(p) + selfRetAmt(p) > 20000;
        if (!p.retired && !!p.selfRet !== sr) return { type: 'opt', k: 'selfRet', on: sr };
        const spare = p.cash - buffer(p) * 3;
        if (p.bankLoan > 0 && spare >= U) return { type: 'repay', kind: 'bank', amt: Math.min(p.bankLoan, Math.floor(spare / U) * U) };
        for (const k of ['card', 'car', 'student']) if (p.debts[k] && p.debts[k] <= spare && p.debts[k] <= p.exp[k] * 40) return { type: 'repay', kind: k };
        // 閒錢放進交易所：高股息、美股、黃金、一點比特幣
        if (!T.mdone && p.cash - buffer(p) * 3 > 30000) {
          T.mdone = true;
          const pick = ['E56', 'E50', 'SPX', 'BOND', 'GOLD', 'BTC'][(p.turns + s.seats.indexOf(p.id)) % 6];
          return { type: 'mbuy', k: pick, amt: Math.floor((p.cash - buffer(p) * 2) * 0.5 / 1000) * 1000 };
        }
      }
      return { type: 'end' };
    }
    case 'obiz': { const b = th.outerBiz[T.biz]; return { type: 'obuy', yes: b.down <= p.cash && (!b.roll || p.cash >= b.down * 1.5) }; }
    case 'odream': return { type: 'odream', yes: dreamCost(s, p) <= p.cash };
    case 'ocharity': return { type: 'ocharity', yes: T.amount * 3 <= p.cash };
  }
  return { type: 'end' };
}

function aiSell(s, p) {
  const c = s.turn.card;
  for (const a of sellable(s, p)) {
    if (c.type === 'stock') {
      const st = D.STOCKS[c.sym];
      if (c.price * D.SHARE_LOT >= a.cost * 1.6 || c.price >= st.lo + (st.hi - st.lo) * 0.75) return { type: 'sell', aid: a.aid, qty: a.shares };
    } else {
      const got = c.price - a.mortgage;
      if (got >= a.down * 3 && got > 0) return { type: 'sell', aid: a.aid };
    }
  }
  return null;
}

function safeAi(s, p) {
  const a = aiAction(s, p);
  try { const t = JSON.parse(JSON.stringify(s)); turnActionChecked(t, t.players[p.id], a); return a; }
  catch { return fallback(s.turn.phase); }
}
function turnActionChecked(s, p, a) { if (a.type === 'sell') doSell(s, p, a.aid, a.qty); else turnAction(s, p, a, 0); }
function fallback(phase) {
  return ({
    dream: { type: 'dream', d: 0 }, roll: { type: 'roll', n: 1 }, chooseDeal: { type: 'chooseDeal', size: 'small' },
    pick: { type: 'pick', i: 0 }, deal: { type: 'pass' }, charity: { type: 'charity', yes: false },
    learn: { type: 'learn', yes: false }, life: { type: 'life', i: -1 }, obiz: { type: 'obuy', yes: false }, odream: { type: 'odream', yes: false },
    ocharity: { type: 'ocharity', yes: false },
  })[phase] || { type: 'end' };
}

// 卡片翻開時，電腦玩家（非當前玩家）決定要不要賣
function botResponses(s) {
  for (const id of s.seats) {
    const p = s.players[id];
    if (!p.bot || p.out || id === s.turn.pid) continue;
    for (let k = 0; k < 5; k++) { const a = aiSell(s, p); if (!a) break; doSell(s, p, a.aid, a.qty); }
  }
}

// 現在需不需要有人代打（電腦玩家或超時）
export function needsDriver(s, now, onlineIds) {
  if (!s || s.status !== 'playing') return null;
  const p = cur(s);
  if (p.bot && s.turn.botWait) return now >= s.turn.deadline ? { type: 'auto' } : null;
  if (p.bot) return now >= s.turn.lastAt + 650 ? { type: 'auto' } : null;
  if (now >= s.turn.deadline) return { type: 'auto', all: true };
  if (s.settings.turnSec && onlineIds && !onlineIds.has(p.id) && now >= s.turn.lastAt + 6000) return { type: 'auto', all: true, reason: 'offline' };
  return null;
}
