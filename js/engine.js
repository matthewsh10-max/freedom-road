// 自由之路：規則引擎（純函式，房間狀態是一個 JSON 物件）
import * as D from './data.js?v=202612201517';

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
  let days = ((m && m.days) || []).filter(d => d && d.moves).map(d => ({
    date: clean(d.date), moves: Object.fromEntries(Object.keys(D.MARKET_ASSETS).map(k => [k, +d.moves[k] || 0])),
    news: (d.news || []).slice(0, 3).map(n => ({ title: clean(n.title), src: clean(n.src).slice(0, 20), link: /^https:\/\//.test(n.link || '') ? String(n.link).slice(0, 600) : '' })),
  }));
  const real = days.length > 0;
  if (!real) {
    days = Array.from({ length: 20 }, (_, i) => ({
      date: '', news: [],
      moves: Object.fromEntries(Object.entries(D.MARKET_VOL).map(([k, v]) => [k, Math.round(gauss(s) * v * 100) / 100])),
    }));
  }
  const rest = shuffle(s, days.map((_, i) => i).slice(0, -1));
  const live = !!(m && m.assets && Object.values(m.assets).some(x => x && x.live));
  return { assets, days, order: [days.length - 1, ...rest], ptr: 0, last: null, real, live, updated: (m && m.updated) || null };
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
  m.last = { date: d.date, news: d.news, moves };
  refreshDiv(s);
  const top = Object.keys(moves).sort((a, b) => Math.abs(moves[b]) - Math.abs(moves[a])).slice(0, 3)
    .map(k => `${m.assets[k].name} ${moves[k] > 0 ? '+' : ''}${moves[k]}%`).join('、');
  log(s, `市場快報${d.date ? '（' + d.date.slice(5).replace('-', '/') + ' 真實行情）' : ''}：${top}`);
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
export const childExp = p => p.children * p.childCost;
export function baseExp(p) { const e = p.exp; return e.tax + e.housing + e.car + e.card + e.student + e.living; }
export const totalExp = p => baseExp(p) + childExp(p) + bankPay(p);
export const salaryNow = p => (p.jobless > 0 ? 0 : p.salary);
export const totalIncome = p => salaryNow(p) + passive(p);
export const cashflow = p => totalIncome(p) - totalExp(p);
const workCF = p => p.salary + passive(p) - totalExp(p); // 不管有沒有失業，正常上班時的現金流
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
    settings: { theme: 'tw', turnSec: 60, maxMin: 0, rankEvery: 6 },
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

function setupPlayer(s, p, prof) {
  Object.assign(p, {
    prof: prof.id, profName: prof.name, salary: prof.salary, rent: prof.rent,
    exp: { ...prof.exp }, debts: { ...prof.debts }, childCost: prof.childCost,
    children: 0, cash: prof.savings, bankLoan: 0, assets: [], inv: {}, mdiv: 0,
    ring: 'inner', pos: 0, skip: 0, jobless: 0, charity: 0, ocharity: 0, intel: false,
    dream: null, dreamMarks: 0, freeIncome: 0, freeStart: 0, freeGoal: 0, out: false, turns: 0,
  });
}

function startGame(s, now, market) {
  if (s.seats.length < 2) throw new Error('至少要 2 位玩家（可以加電腦玩家）');
  const profs = shuffle(s, D.PROFESSIONS);
  s.seats.forEach((id, i) => setupPlayer(s, s.players[id], profs[i % profs.length]));
  const t = theme(s);
  s.decks = {
    small: shuffle(s, t.small.map(c => c.id)), big: shuffle(s, t.big.map(c => c.id)),
    news: shuffle(s, t.news.map(c => c.id)), splurge: shuffle(s, t.splurge.map(c => c.id)),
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
            card: null, options: null, dice: null, square: null, note: s.turn.payNote ?? null,
            startAt: now, lastAt: now, deadline: now + s.settings.turnSec * 1000,
          };
          return;
        }
      }
    }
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
  if (p.ring === 'outer') {
    p.cash += p.freeIncome;
    s.turn.payNote = `${p.name} 領自由收入 +${fmt(p.freeIncome)}`;
    return;
  }
  const grew = teamGrowth(s, p);
  const cf = cashflow(p);
  p.cash += cf;
  s.turn.payNote = `${p.name} 領這個月的現金流 ${cf >= 0 ? '+' : ''}${fmt(cf)}${p.jobless > 0 ? '（失業中沒有薪水）' : ''}${grew ? `，健康事業團隊成長，每月收入 +${fmt(grew)}` : ''}`;
  const wasJobless = p.jobless > 0;
  if (p.jobless > 0) p.jobless--;
  if (p.cash < 0) {
    if (wasJobless) forcedPay(s, p, 0, '失業期間的支出');
    else bankrupt(s, p);
  }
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
    case 'FAMILY':
      if (p.children < D.MAX_CHILDREN) { p.children++; log(s, `${p.name} 家裡多了一個小寶貝，每月支出 +${fmt(p.childCost)}`); }
      else log(s, `${p.name} 已經有 ${D.MAX_CHILDREN} 個小孩，家裡熱鬧但支出不變`);
      T.phase = 'post'; break;
    case 'LAYOFF':
      p.jobless = 2; p.skip = 2;
      log(s, `${p.name} 公司裁員！接下來 2 個月沒有薪水，也要跳過 2 回合`);
      T.phase = 'post'; break;
    case 'LEARN': T.amount = D.LEARN_FEE; T.phase = 'learn'; break;
    case 'BONUS': {
      const b = salaryNow(p);
      p.cash += b;
      log(s, b ? `${p.name} 領到獎金 +${fmt(b)}` : `${p.name} 失業中，沒有獎金`);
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

// ---------- 動作 ----------
const TURN_ACTIONS = new Set(['mbuy', 'msell', 'roll', 'dream', 'chooseDeal', 'pick', 'buy', 'pass', 'charity', 'learn', 'borrow', 'repay', 'end', 'obuy', 'odream', 'ocharity']);

export function apply(state, actor, a, now) {
  const s = JSON.parse(JSON.stringify(state));
  const fn = () => {
    if (a.type === 'join') {
      if (s.status !== 'lobby') { if (!s.players[actor]) throw new Error('遊戲已經開始，只能觀戰'); return; }
      return addPlayer(s, actor, a.name, false);
    }
    if (['addBot', 'kick', 'settings', 'start', 'restart'].includes(a.type)) {
      if (actor !== s.host && actor !== '__local') throw new Error('只有房主可以這樣做');
      if (a.type === 'restart') {
        s.status = 'lobby'; s.turn = null; s.winner = null; s.reason = null; s.log = [];
        for (const id of s.seats) { const p = s.players[id]; s.players[id] = { id, name: p.name, bot: p.bot, color: p.color }; }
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
        if ([30, 45, 60, 90, 120].includes(a.turnSec)) st.turnSec = a.turnSec;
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
      const ok = p.bot || now >= s.turn.deadline || (a.reason === 'offline' && now >= s.turn.lastAt + 6000);
      if (!ok) throw new Error('還沒輪到代打');
      const n0 = s.turn.n;
      for (let i = 0; i < (a.all ? 30 : 1) && s.status === 'playing' && s.turn.n === n0; i++) {
        const x = safeAi(s, p);
        if (x.type === 'sell') doSell(s, p, x.aid, x.qty); else turnAction(s, p, x, now);
      }
      if (!p.bot && s.turn.n !== n0) log(s, a.reason === 'offline' ? `${p.name} 離線中，由 AI 代打` : `${p.name} 超過時間，由 AI 代打`);
      if (s.status === 'playing' && s.turn.n === n0) s.turn.lastAt = now;
      return;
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
    case 'post': {
      const sell = aiSell(s, p);
      if (sell) return sell;
      if (p.ring === 'inner') {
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
    learn: { type: 'learn', yes: false }, obiz: { type: 'obuy', yes: false }, odream: { type: 'odream', yes: false },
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
  if (p.bot) return now >= s.turn.lastAt + 650 ? { type: 'auto' } : null;
  if (now >= s.turn.deadline) return { type: 'auto', all: true };
  if (onlineIds && !onlineIds.has(p.id) && now >= s.turn.lastAt + 6000) return { type: 'auto', all: true, reason: 'offline' };
  return null;
}
