// 自由之路：畫面與操作
import * as E from './engine.js?v=202612262019';
import * as D from './data.js?v=202612262019';
import * as L from './life-data.js?v=202612262019';
import { LocalRoom, FirebaseRoom, createRoom, hasFirebase } from './net.js?v=202612262019';

const $ = id => document.getElementById(id);
const app = $('app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = E.fmt;
const pct = n => (n > 0 ? '+' : '') + (Math.round(n * 10) / 10).toFixed(1) + '%';
const LS = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

let room = null, st = null, tab = 'me', ringView = null, busy = false, market = null;
const params = new URLSearchParams(location.search);

fetch('market/days.json', { cache: 'no-cache' }).then(r => r.json()).then(m => { market = { ...m, history: (market && market.history) || [] }; if (!room) render(); }).catch(() => {});
// 十年歷史行情：開局時隨機抽來播放
fetch('market/history.json').then(r => r.json()).then(h => { if (market) market.history = h.days || []; else market = { history: h.days || [] }; }).catch(() => {});

// 開局時現查比特幣、以太幣即時價（CoinGecko 允許網頁直接讀取）；查不到就用每日檔的收盤價
async function liveMarket() {
  if (!market) return null;
  const m = JSON.parse(JSON.stringify(market));
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 4000);
    const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=twd', { signal: ctl.signal });
    const j = await r.json();
    const set = (k, v) => { if (m.assets[k] && +v > 0) { m.assets[k].price = +v; m.assets[k].live = true; } };
    set('BTC', j.bitcoin && j.bitcoin.twd); set('ETH', j.ethereum && j.ethereum.twd);
  } catch {}
  return m;
}

// ---------- 共用 ----------
function toast(m) {
  const t = $('toast'); t.textContent = m; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600);
}
async function act(...list) {
  if (busy || !room) return;
  busy = true;
  try { for (const a of list) await room.act(a); } catch (e) { toast(e.message || '動作失敗'); } finally { busy = false; }
}
function modal(html) { const m = $('modal'); m.innerHTML = `<div class="box">${html}</div>`; m.hidden = false; }
function closeModal() { $('modal').hidden = true; $('modal').innerHTML = ''; }
const me = () => room && room.me;
const meP = () => st && st.players[me()];
const th = () => E.theme(st);

// ---------- 主畫面切換 ----------
function render() {
  const keep = {}, focus = document.activeElement && document.activeElement.id;
  document.querySelectorAll('#app input[id]').forEach(i => { keep[i.id] = i.value; });
  if (!room || !st) app.innerHTML = homeHTML();
  else if (st.status === 'lobby') app.innerHTML = lobbyHTML();
  else app.innerHTML = gameHTML();
  for (const [id, v] of Object.entries(keep)) { const i = $(id); if (i && v !== '') i.value = v; }
  if (focus && $(focus)) $(focus).focus();
  if (st && st.status === 'lobby') drawQR();
  if (st && st.status === 'over') overModal(); else if (overShown) { overShown = false; closeModal(); }
  tick();
}

let seenReport = null;
function onState(s) {
  const first = st === null;
  st = s; render();
  // 定期進度排行：剛進房間時不補跳舊的，之後有新的才跳出來
  const k = s.report ? s.report.k : 0;
  if (first) { seenReport = k; return; }
  if (s.status === 'playing' && k && k !== seenReport) { seenReport = k; reportModal(s.report); }
}
let reportTimer = null;
function reportModal(r) {
  const rows = r.list.map((x, i) => {
    const pct = Math.round((x.ring === 'outer' ? 100 + (x.freeNeed ? x.free / x.freeNeed * 100 : 0) : x.pr * 100));
    const detail = x.out ? '已出局'
      : x.ring === 'outer' ? `自由大道・自由收入多了 ${fmt(x.free)}／目標 ${fmt(x.freeNeed)}`
      : `被動收入 ${fmt(x.passive)}／支出 ${fmt(x.exp)}（${pct}%）`;
    const bar = x.ring === 'outer' ? Math.min(1, x.freeNeed ? x.free / x.freeNeed : 0) : x.pr;
    return `<div style="display:grid;gap:4px" class="${x.out ? 'off' : ''}">
      <div class="row" style="flex-wrap:nowrap"><b style="flex:none;width:1.6em">${x.out ? '－' : i + 1}</b><span class="dot" style="background:${x.color};flex:none"></span>
        <b style="flex:1">${esc(x.name)}${x.id === me() ? '（你）' : ''}</b><span class="small" style="flex:none">現金 ${fmt(x.cash)}</span></div>
      <div class="prog" style="height:10px"><i style="width:${bar * 100}%;${x.ring === 'outer' ? 'background:#ff6fb5' : ''}"></i></div>
      <span class="small" style="color:var(--muted)">${detail}</span></div>`;
  }).join('');
  modal(`<div class="win"><p class="small" style="margin:0;color:var(--muted)">進度排行・遊戲繼續</p><div class="big">第 ${r.month} 個月</div>
    <p style="margin:4px 0 0">打卡圈看被動收入追上支出幾成，進了自由大道的人排在前面</p></div>
    <div class="sheet">${rows}</div><div class="btns"><button class="pri" data-a="close">繼續玩</button></div>`);
  clearTimeout(reportTimer);
  reportTimer = setTimeout(() => { if ($('modal').innerHTML.includes('進度排行・遊戲繼續')) closeModal(); }, 12000);
}

async function enterRoom(r) {
  if (room) room.close();
  room = r; st = null; tab = 'me'; ringView = null; seenReport = null;
  r.subscribe(onState);
}

// ---------- 首頁 ----------
function boardArt() {
  const sq = (x, y, c) => `<rect x="${x}" y="${y}" width="34" height="34" rx="6" fill="${c}"/>`;
  const cols = ['#f2b705', '#2bb673', '#ef476f', '#3fa7f5', '#2bb673', '#14b8a6', '#9b5de5', '#ff8c42'];
  let s = '';
  for (let i = 0; i < 7; i++) { s += sq(40 + i * 38, 40, cols[i % 8]) + sq(40 + i * 38, 268, cols[(i + 3) % 8]); }
  for (let i = 1; i < 6; i++) { s += sq(40, 40 + i * 38, cols[(i + 5) % 8]) + sq(268, 40 + i * 38, cols[(i + 1) % 8]); }
  return `<svg viewBox="0 0 342 342" role="img" aria-label="自由之路棋盤示意圖">
  <rect x="6" y="6" width="330" height="330" rx="26" fill="#24275a" stroke="#ff6fb5" stroke-width="4" stroke-dasharray="14 10"/>
  ${s}
  <rect x="84" y="84" width="174" height="174" rx="16" fill="#1b1d3f"/>
  <text x="171" y="150" text-anchor="middle" fill="#ffc53d" font-size="30" font-weight="900" font-family="Noto Sans TC">被動收入</text>
  <text x="171" y="186" text-anchor="middle" fill="#f4f1ff" font-size="22" font-family="Noto Sans TC">＞ 總支出</text>
  <text x="171" y="222" text-anchor="middle" fill="#b9b6e0" font-size="15" font-family="Noto Sans TC">就能跳出打卡圈</text>
  <circle cx="57" cy="57" r="9" fill="#fff" stroke="#ef476f" stroke-width="5"/><circle cx="285" cy="171" r="9" fill="#fff" stroke="#3fa7f5" stroke-width="5"/>
  </svg>`;
}

function homeHTML() {
  const name = LS.get('fr_name', '');
  const code = (params.get('room') || '').toUpperCase().slice(0, 4);
  const fb = hasFirebase();
  return `<main class="home">
  <section>
    <h1>自由之路</h1>
    <p class="lead">跳出打卡圈的理財桌遊。每回合是一個月：領薪水、買房收租、經營副業、投資台積電和比特幣，讓被動收入超過支出，再去實現夢想。</p>
    <div class="panel">
      ${savedHTML()}
      <label>你的暱稱<input id="nm" maxlength="10" value="${esc(name)}" placeholder="例如：小明" autocomplete="nickname"></label>
      ${fb ? `<button class="pri" data-a="create">建立連線房間</button>
      <div class="row"><input id="code" maxlength="4" value="${esc(code)}" placeholder="房間代碼" autocapitalize="characters" style="flex:1 1 120px"><button data-a="join" style="flex:0 0 auto">加入房間</button></div>`
      : `<p class="note">連線功能還沒設定好（需要 Firebase），現在可以先玩單機版。</p>`}
      <button class="${fb ? '' : 'pri'}" data-a="solo">單機練習（對電腦）</button>
      <button class="ghost" data-a="rules" style="color:var(--ink);border-color:#d6d0c0">怎麼玩？</button>
      <p class="note">行情資料：${market ? `真實收盤價與財經頭條，更新於 ${esc(market.updated)}` : '讀取中…（讀不到時使用模擬行情）'}</p>
    </div>
  </section>
  <section class="art">${boardArt()}</section>
  </main>`;
}

function rulesHTML() {
  return `<h2>怎麼玩</h2>
  <p><b>目標：</b>讓「被動收入」超過「總支出」，跳出內圈「打卡圈」；進入外圈「自由大道」後，先讓自由收入再多 ${fmt(D.OUT_GOAL)}，或買下自己的夢想，就贏了。</p>
  <p><b>怎麼贏：</b>進自由大道後買下夢想，或自由收入再多 ${fmt(D.OUT_GOAL)}，誰先做到誰贏。跳出打卡圈時，銀行借款、車貸、卡債、學貸要先結清：用現金還，不夠的從之後的自由收入扣；也可以設整場時間，時間到看進度。其他人都破產出局也算贏。每隔幾個月（大廳可設定）會公布一次進度排行，遊戲照樣繼續。</p>
  <p><b>每回合 = 一個月：</b>開始時自動領這個月的現金流（薪水＋被動收入－支出），再擲骰前進。</p>
  <p><b>打卡圈格子：</b>機會（抽小投資或大投資）、市場（有人收購你的資產、通膨、升息降息）、花錢（衝動消費一定要付）、公益（捐 10% 收入，3 回合可擲 2 顆骰）、家人（結婚、生小孩）、職場（升遷、跳槽、減薪、AI 轉型、考證照、加班兼差）、人生（房東漲租、買房、借錢、作保、繼承、自費醫療、詐騙電話）、裁員（資遣費＋失業給付）、進修（下次抽投資看 2 張選 1）、獎金。</p>
  <p><b>真實人生：</b>每個角色有年齡，每回合長大一個月，滿 65 歲退休、薪水停止。遊戲月份跟現在的真實月份一樣：2 月過年領年終、包紅包，5 月報稅，4 月牌照稅、5 月房屋稅、7 月燃料費、11 月地價稅，單數月對統一發票。每個月也可能遇到紅白包、生病住院、車禍、地震颱風、爸媽需要長照。開局可以抽籤，也可以自己選職業（或自己填職業和月薪）和年齡。</p>
  <ul class="glist">${Object.values(L.LIFE_GUIDE).map(g => `<li><b>${esc(g.title)}</b>：${esc(g.text)}</li>`).join('')}</ul>
  <p class="small" style="color:var(--muted)">數字依據 2026 年（民國 115 年）規定：${L.SOURCES.map(esc).join('；')}。保費、醫療費、事件機率等是遊戲估算。</p>
  <p><b>先懂幾個名詞：</b></p>
  <ul class="glist">${D.GLOSSARY.map(([k, v]) => `<li><b>${esc(k)}</b>：${esc(v)}</li>`).join('')}</ul>
  <p><b>收入來源有哪幾種：</b></p>
  <ul class="glist">${Object.values(D.INCOME_GUIDE).map(g => `<li><b>${esc(g.title)}</b>：${esc(g.what)}${esc(g.earn)}${esc(g.growth || '')}${esc(g.market || '')}</li>`).join('')}</ul>
  <p><b>交易所：</b>輪到你時可以買賣台積電、0050、0056、美股、比特幣、以太幣、黃金、美債。每回合從過去十年（包含 2020 年疫情股災、2022 年升息、AI 熱潮）的真實行情裡隨機抽一天播放（漲跌放大 2.5 倍代表一個月），頭條新聞就是當天漲跌的原因。有配息的標的，配息算被動收入。台股習慣：漲是紅色、跌是綠色。</p>
  <p><b>小心詐騙：</b>「保證獲利」「穩賺不賠」的投資卡是詐騙，買了錢就拿不回來。</p>
  <p><b>借錢：</b>銀行借款以 1 萬為單位，每月利息 ${D.BANK_RATE} 元。付不出每月支出會破產：資產半價賣給銀行、停 2 回合，還是付不出就出局。</p>
  <p><b>限時：</b>每回合有時間限制，超過時間或斷線，由 AI 幫你走完這回合。</p>
  <button class="pri" data-a="close">知道了</button>`;
}

// ---------- 大廳 ----------
function shareURL() { return `${location.origin}${location.pathname}?room=${st.code}`; }
function lobbyHTML() {
  const isHost = me() === st.host;
  const S = st.settings;
  const local = room.local;
  const plist = st.seats.map(id => {
    const p = st.players[id];
    const on = p.bot || room.online.has(id);
    const pk = p.pick, pkTxt = !pk ? '抽籤' : `${pk.prof === 'custom' ? esc(pk.name) : pk.prof ? esc(D.PROFESSIONS.find(x => x.id === pk.prof).name) : '職業抽籤'}・${pk.age ? pk.age + ' 歲' : '年齡抽籤'}`;
    return `<div class="pitem ${on ? '' : 'off'}"><span class="dot" style="background:${p.color}"></span><span class="nm">${esc(p.name)}<br><span class="small" style="color:var(--muted)">${pkTxt}</span></span>
      ${id === st.host ? '<span class="tag">房主</span>' : ''}${id === me() ? '<span class="tag">你</span>' : ''}${!on ? '<span class="tag">離線</span>' : ''}
      ${isHost && id !== st.host ? `<button class="bad" data-a="kick" data-id="${esc(id)}" style="min-height:34px;padding:2px 10px">移除</button>` : ''}</div>`;
  }).join('');
  const sel = (id, opts, val) => isHost
    ? `<select id="${id}" data-a="set">${opts.map(([v, t]) => `<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${t}</option>`).join('')}</select>`
    : `<b>${esc((opts.find(o => String(o[0]) === String(val)) || [, ''])[1])}</b>`;
  return `<main class="lobby">
  <div class="row"><b style="color:var(--gold);font-size:22px;font-weight:900;flex:1">自由之路</b><button class="ghost" data-a="leave" style="flex:0 0 auto">離開</button></div>
  ${local ? '' : `<div class="panel">
    <div class="row" style="align-items:flex-start">
      <div style="flex:1 1 200px;display:grid;gap:8px"><span class="note">房間代碼</span><div class="code">${esc(st.code)}</div>
      <p class="note">朋友用手機打開連結，或掃 QR Code 就能加入。</p>
      <button data-a="copy">複製邀請連結</button></div>
      <div class="qr" id="qr" style="flex:0 0 auto"></div>
    </div></div>`}
  <div class="panel"><h2>玩家（${st.seats.length}/6）</h2><div class="plist">${plist}</div>
    ${isHost ? `<button data-a="addBot" ${st.seats.length >= 6 ? 'disabled' : ''}>加入電腦玩家</button>` : ''}</div>
  ${pickHTML()}
  <div class="panel"><h2>遊戲設定</h2>
    <label>版本 ${sel('sTheme', Object.entries(D.THEMES).map(([k, t]) => [k, t.name]), S.theme)}</label>
    <label>超時 AI 代打 ${sel('sTurn', [[0, '不代打（不限時間，慢慢想）'], [60, '超過 1 分鐘由 AI 代打'], [120, '超過 2 分鐘由 AI 代打'], [180, '超過 3 分鐘由 AI 代打'], [300, '超過 5 分鐘由 AI 代打'], [600, '超過 10 分鐘由 AI 代打']], S.turnSec)}</label>
    <p class="note">選「不代打」時，有人離線或太久沒動作，其他玩家可以按「請 AI 幫他走這回合」。</p>
    <label>整場遊戲時間 ${sel('sMax', [[0, '不限，玩到有人贏'], [20, '20 分鐘'], [30, '30 分鐘'], [45, '45 分鐘'], [60, '60 分鐘'], [90, '90 分鐘']], S.maxMin)}</label>
    <label>進度排行 ${sel('sRank', [[0, '不公布'], [3, '每 3 個月公布一次'], [6, '每 6 個月公布一次'], [12, '每 12 個月（一年）公布一次']], S.rankEvery ?? 6)}</label>
    ${D.THEMES[S.theme].disclaimer ? `<p class="note">${esc(D.THEMES[S.theme].disclaimer)}</p>` : ''}
    ${isHost ? `<button class="pri" data-a="start" ${st.seats.length < 2 ? 'disabled' : ''}>開始遊戲</button>` : '<p class="note">等房主開始遊戲…</p>'}
  </div></main>`;
}
// 開局角色：抽籤，或自己選職業（可自填職業與月薪）和年齡
function pickHTML() {
  const p = meP();
  if (!p) return '';
  const pk = p.pick || null, mode = pk ? 'self' : 'draw';
  const profOpts = [['', '職業抽籤'], ...D.PROFESSIONS.map(x => [x.id, `${x.name}（月薪 ${fmt(x.salary)}）`]), ['custom', '自己填職業和月薪']];
  return `<div class="panel"><h2>你的角色</h2>
    <div class="ringsw" style="margin:0"><button class="${mode === 'draw' ? 'on' : ''}" data-a="pickMode" data-m="draw">抽籤</button><button class="${mode === 'self' ? 'on' : ''}" data-a="pickMode" data-m="self">自己選</button></div>
    ${mode === 'draw' ? '<p class="note">開始時隨機抽一個職業，年齡在這個職業常見的範圍內（20 多歲到 60 多歲都有可能）。</p>' : `
    <label>職業 <select id="pkProf" data-a="pickSet">${profOpts.map(([v, t]) => `<option value="${v}" ${(pk.prof || '') === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
    ${pk.prof === 'custom' ? `<label>職業名稱 <input id="pkName" maxlength="8" value="${esc(pk.name || '')}" placeholder="例如：水電師傅"></label>
    <label>每月薪水 <input id="pkSal" inputmode="numeric" value="${pk.salary || ''}" placeholder="例如 52000（最低 29,500）"></label>` : ''}
    <label>年齡 <input id="pkAge" inputmode="numeric" value="${pk.age || ''}" placeholder="20～64，空白就抽籤"></label>
    <button data-a="pickSave">確定</button>
    <p class="note">年紀越大，存款和勞退帳戶越多、學貸已經還完，也可能已經結婚有小孩；但離 65 歲退休、薪水停掉的日子也越近。</p>`}
  </div>`;
}
function drawQR() {
  const el = $('qr');
  if (!el || !window.qrcode) return;
  try { const q = window.qrcode(0, 'M'); q.addData(shareURL()); q.make(); el.innerHTML = q.createImgTag(4, 0); } catch {}
}

// ---------- 棋盤 ----------
function perimeter(W, H) {
  const a = [];
  for (let c = 0; c < W; c++) a.push([0, c]);
  for (let r = 1; r < H - 1; r++) a.push([r, W - 1]);
  for (let c = W - 1; c >= 0; c--) a.push([H - 1, c]);
  for (let r = H - 2; r >= 1; r--) a.push([r, 0]);
  return a;
}
function boardHTML(ring) {
  const inner = ring === 'inner';
  const W = inner ? 7 : 6, H = inner ? 7 : 5;
  const pos = perimeter(W, H);
  const T = st.turn, cp = E.cur(st);
  const t = th();
  const cells = (inner ? D.INNER.map(x => ({ t: x })) : D.OUTER).map((sq, i) => {
    const info = D.SQUARE_INFO[sq.t];
    let lb = info.name, extra = '', cls = '';
    if (sq.t === 'BIZ') { lb = t.outerBiz[sq.b].name; const o = st.outerOwner && st.outerOwner[sq.b]; if (o && st.players[o]) { cls = ' owned'; extra = `--own:${st.players[o].color};`; } }
    if (sq.t === 'DREAM') lb = t.dreams[sq.d].name;
    const toks = st.seats.map(id => st.players[id]).filter(p => !p.out && p.ring === ring && p.pos === i)
      .map(p => `<span class="tok" style="background:${p.color}" title="${esc(p.name)}">${esc(p.name.slice(0, 1))}</span>`).join('');
    const here = cp.ring === ring && cp.pos === i ? ' here' : '';
    return `<div class="cell${cls}${here}" style="grid-row:${pos[i][0] + 1};grid-column:${pos[i][1] + 1};background:${info.color};${extra}" title="${esc(info.tip)}"><span class="lb">${esc(lb)}</span><span class="toks">${toks}</span></div>`;
  }).join('');
  const dice = (T.dice || []).map(d => `<span class="die">${d}</span>`).join('');
  const sqName = T.square ? D.SQUARE_INFO[T.square].name : '';
  const center = `<div class="center" style="grid-row:2/${H};grid-column:2/${W}">
    <div class="who"><span class="dot" style="background:${cp.color};display:inline-block;vertical-align:-1px"></span> ${esc(cp.name)}${!cp.bot && !room.online.has(cp.id) ? '（離線）' : ''}</div>
    <div class="small muted">第 ${cp.turns} 個月（${E.monthOf(st, cp)} 月）・${E.ageOf(cp)} 歲・${cp.ring === 'inner' ? '打卡圈' : '自由大道'}</div>
    ${dice ? `<div class="dice">${dice}</div>` : ''}
    ${sqName ? `<div class="sq">走到「${esc(sqName)}」</div>` : ''}
    ${T.note && inner ? `<div class="small muted">${esc(T.note)}</div>` : ''}
  </div>`;
  return `<div class="board ${inner ? 'inner' : 'outer'}" style="grid-template-columns:repeat(${W},minmax(0,1fr))">${cells}${center}</div>`;
}

// ---------- 卡片 ----------
// 新手說明框：預設打開，玩家收起後記住（熟手不用每次看）
function guideHTML(g, c) {
  if (!g) return '';
  const open = localStorage.getItem('fr_guide') !== '0';
  let ex = '';
  // 用這張卡上的數字再講一次，新手比較好懂
  if (c && (c.type === 're' || c.type === 'biz') && c.cf > 0) {
    const loan = c.cost - c.down;
    ex = `你自己先拿出 ${fmt(c.down)}${loan > 0 ? `，其餘 ${fmt(loan)}跟銀行借（下面的每月收入已經扣掉要還的房貸）` : ''}，之後每個月多 ${fmt(c.cf)} 收入，大約 ${Math.ceil(c.down / c.cf)} 個月回本。`;
  } else if (c && c.type === 'dip') {
    const up = Math.round(c.disc / (1 - c.disc) * 100);
    ex = `現在打 ${Math.round((1 - c.disc) * 100)} 折賣你，價格只要漲回原價，你就賺大約 ${up}%。`;
  }
  return `<details class="guide" ${open ? 'open' : ''}><summary>新手說明：${esc(g.title)}</summary>
    <p><b>是什麼</b>${esc(g.what)}</p><p><b>怎麼賺</b>${esc(g.earn)}</p>${g.growth ? `<p><b>會長大</b>${esc(g.growth)}</p>` : ''}${g.market ? `<p><b>市場多大</b>${esc(g.market)}</p>` : ''}${ex ? `<p><b>這張卡</b>${esc(ex)}</p>` : ''}<p><b>要注意</b>${esc(g.watch)}</p></details>`;
}
document.addEventListener('toggle', e => {
  if (e.target.classList && e.target.classList.contains('guide')) localStorage.setItem('fr_guide', e.target.open ? '1' : '0');
}, true);
function cardHTML(c) {
  if (!c) return '';
  return cardBodyHTML(c) + guideHTML(D.guideFor(c), c);
}
function cardBodyHTML(c) {
  const T = st.turn;
  if (c.type === 're' || c.type === 'biz' || c.type === 'scam') {
    const col = c.type === 're' ? '#2bb673' : c.type === 'biz' ? '#14b8a6' : '#e0a000';
    return `<div class="dcard" style="--c:${col}"><div class="hd"><span>${c.type === 're' ? '房地產' : '事業'}・${esc(c.kind === '詐騙' ? '投資機會' : c.kind)}</span><span>${(T && T.card === c) || true ? '' : ''}</span></div>
      <div class="bd"><div class="nm">${esc(c.name)}</div><div class="ds">${esc(c.desc || '')}</div>
      <div class="kv"><div><small>總價</small><b>${fmt(c.cost)}</b></div><div><small>頭期款</small><b>${fmt(c.down)}</b></div>
      ${c.cost > c.down ? `<div><small>貸款</small><b>${fmt(c.cost - c.down)}</b></div>` : ''}
      <div><small>每月現金流</small><b class="${c.cf > 0 ? 'up' : ''}">+${fmt(c.cf)}</b></div><div><small>回本時間</small><b>${c.cf > 0 ? `約 ${Math.ceil(c.down / c.cf)} 個月` : '－'}</b></div></div></div></div>`;
  }
  if (c.type === 'dip') {
    const a = st.market.assets[c.k];
    return `<div class="dcard" style="--c:#3fa7f5"><div class="hd"><span>撿便宜</span><span>${Math.round((1 - c.disc) * 100)} 折</span></div>
      <div class="bd"><div class="nm">${esc(a.name)}</div><div class="ds">${esc(c.desc)}</div>
      <div class="kv"><div><small>現價（每${esc(a.unit)}）</small><b>${fmt(a.price)}</b></div><div><small>折扣價</small><b class="up">${fmt(a.price * (1 - c.disc))}</b></div></div></div></div>`;
  }
  const deckName = { news: '市場消息', splurge: '花錢' }[c.deck] || '消息';
  const col = { news: '#3fa7f5', splurge: '#ef476f' }[c.deck] || '#9b5de5';
  return `<div class="dcard" style="--c:${col}"><div class="hd"><span>${deckName}</span>${c.amount && c.deck === 'splurge' ? `<span>-${fmt(c.amount)}</span>` : ''}</div>
    <div class="bd"><div class="nm" style="font-size:17px">${esc(c.desc || c.name)}</div></div></div>`;
}
function bizCardHTML(b, idx) {
  const owner = st.outerOwner[idx];
  return `<div class="dcard" style="--c:#2bb673"><div class="hd"><span>自由大道・大事業</span>${owner ? `<span>${esc(st.players[owner].name)} 的</span>` : ''}</div>
    <div class="bd"><div class="nm">${esc(b.name)}</div>${b.desc ? `<div class="ds">${esc(b.desc)}</div>` : ''}
    <div class="kv"><div><small>投資金額</small><b>${fmt(b.down)}</b></div><div><small>自由收入</small><b class="up">+${fmt(b.cf)}</b></div></div></div></div>`;
}

// ---------- 行動區 ----------
// 落格結果（家人、裁員、獎金、稅務查核…），卡片上已經寫的消息不重複
function resultHTML(T) {
  const lines = (T.result || []).filter(l => !/^市場消息：|花錢：/.test(l));
  return lines.length ? `<div class="result">${lines.map(l => `<p style="margin:0">${esc(l)}</p>`).join('')}</div>` : '';
}

// 這個月一開始發生的事（年終、報稅、紅白包、生病、退休…）
function eventsHTML(T) {
  return T.events && T.events.length ? `<div class="result" style="background:#eef7ff;border-left-color:#1b6fb3;color:#1d3550"><b style="font-size:13px">這個月發生的事</b>${T.events.map(l => `<p style="margin:0">${esc(l)}</p>`).join('')}</div>` : '';
}
function lifeCardHTML(c, cash, mine) {
  const career = /^C/.test(c.id);
  const tgi = /^G/.test(c.id);
  const head = c.id === 'MARRY' || c.id === 'BABY' ? '家人' : career ? '職場' : tgi ? '人生・健康事業' : '人生';
  const col = c.id === 'MARRY' || c.id === 'BABY' ? '#ff8c42' : career ? '#0ea5e9' : tgi ? '#0f8a6a' : '#b7791f';
  return `<div class="dcard" style="--c:${col}"><div class="hd"><span>${head}</span></div><div class="bd"><div class="nm">${esc(c.title)}</div><div class="ds">${esc(c.desc)}</div></div></div>` +
    (mine ? `<div class="btns">${c.opts.map((o, i) => `<button class="${i ? 'bad' : 'pri'}" data-a="life" data-i="${i}" ${c.cost[i] > cash ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>` +
      (c.cost.some(x => x > cash) ? '<p class="small" style="margin:0;color:var(--muted)">現金不夠的選項要先到「我的財報」向銀行借錢。</p>' : '') : '');
}

function actHTML() {
  const T = st.turn, cp = E.cur(st), p = meP();
  const mine = p && T.pid === me() && st.status === 'playing';
  const t = th();
  let h = '';
  if (st.status === 'over') return `<div class="act"><h3>遊戲結束</h3><div class="btns"><button class="pri" data-a="result">看結果</button></div></div>`;
  if (!mine) {
    const cpOff = !cp.bot && !room.online.has(cp.id);
    h += `<h3>${esc(cp.name)} 的回合${cpOff ? ' <span class="tag offtag">離線</span>' : ''}</h3>`;
    if (T.card && T.phase !== 'pick') h += cardHTML(T.card);
    if (T.phase === 'post') h += resultHTML(T);
    if (T.phase === 'obiz') h += bizCardHTML(t.outerBiz[T.biz], T.biz);
    if (T.phase === 'life' && T.life) h += lifeCardHTML(T.life, 0, false);
    if (T.phase === 'roll') h += eventsHTML(T);
    if (T.botWait) {
      // 電腦這回合做了什麼，看完由房主（房主離線時任何玩家）按確認
      const n = Math.min(st.log.length, (st.logN || 0) - (T.logN0 || 0));
      const lines = (n > 0 ? st.log.slice(-n) : []).filter(l => !/^市場快報/.test(l));
      const canOk = p && !p.bot && (me() === st.host || !room.online.has(st.host));
      h += `<div class="result" style="background:#eef7ff;border-left-color:#1b6fb3;color:#1d3550"><b style="font-size:13px">${esc(cp.name)} 這回合做了什麼</b>${lines.map(l => `<p style="margin:0">${esc(l)}</p>`).join('') || '<p style="margin:0">沒有特別的事</p>'}</div>` +
        (canOk ? `<div class="btns"><button class="pri" data-a="botNext">確認，換下一位</button></div>` : `<p class="small" style="margin:0;color:var(--muted)">等房主按確認…</p>`);
      return `<div class="act">${h}</div>`;
    }
    const idle = !cp.bot && p && !p.bot && room.now() >= T.lastAt + 30000;
    h += `<p class="muted" style="color:var(--muted);margin:0">${cp.bot ? '電腦思考中…' : cpOff ? (st.settings.turnSec ? '對方離線中，幾秒後由 AI 代打…' : '對方離線中…') : '等待對方操作…'}</p>`;
    if (idle) h += `<div class="btns"><button class="bad" data-a="helpAi">請 AI 幫 ${esc(cp.name)} 走這回合</button></div>`;
  } else {
    const cash = p.cash;
    switch (T.phase) {
      case 'dream':
        h += `<h3>先選一個你的夢想</h3><p class="small" style="margin:0;color:var(--muted)">到了自由大道，走到自己的夢想格、付得起就能買下獲勝。</p><div class="btns">` +
          t.dreams.map((d, i) => `<button data-a="dream" data-i="${i}">${esc(d.name)}<br><span class="small">${fmt(d.cost)}</span></button>`).join('') + '</div>';
        break;
      case 'roll': {
        const o = E.dieOptions(p);
        h += `<h3>輪到你了</h3>${T.note ? `<p style="margin:0">${esc(T.note)}</p>` : ''}${eventsHTML(T)}<div class="btns">` +
          o.map(n => `<button class="pri" data-a="roll" data-n="${n}">擲 ${n} 顆骰子</button>`).join('') + '</div>';
        if (p.ring === 'inner' && E.passive(p) > E.totalExp(p)) h += '<p class="small" style="margin:0;color:var(--muted)">被動收入已經超過支出，下回合開始就會進入自由大道。</p>';
        break;
      }
      case 'chooseDeal':
        h += `<h3>投資機會</h3><p style="margin:0">要看小投資還是大投資？${p.intel ? '（你有進修情報：可以看 2 張選 1）' : ''}</p>
          <div class="btns"><button class="ok" data-a="deal" data-s="small">小投資<br><span class="small">副業、車位、套房、撿便宜</span></button>
          <button class="pri" data-a="deal" data-s="big">大投資<br><span class="small">頭期款 15 萬以上</span></button></div>`;
        break;
      case 'pick':
        h += `<h3>選一張投資卡</h3><div class="pick2">${T.options.map((c, i) => `<div style="display:grid;gap:6px">${cardHTML(c)}<button class="pri" data-a="pick" data-i="${i}">選這張</button></div>`).join('')}</div>`;
        break;
      case 'deal': {
        const c = T.card;
        h += cardHTML(c);
        if (c.type === 'dip') {
          const def = Math.max(0, Math.min(Math.floor(cash * 0.3 / 1000) * 1000, 100000));
          h += `<label class="small" style="color:var(--muted)">要投入多少錢（現金 ${fmt(cash)}）<input id="dipAmt" inputmode="numeric" value="${def}"></label>
            <div class="btns"><button class="pri" data-a="dipBuy">買進</button><button class="bad" data-a="pass">不買</button></div>`;
        } else if (c.type === 'stock') {
          h += `<div class="btns"><button class="bad" data-a="pass">不買</button></div>`;
        } else {
          const short = c.down - cash;
          const loan = Math.ceil(Math.max(0, short) / D.BANK_UNIT) * D.BANK_UNIT;
          h += `<p class="small" style="margin:0;color:var(--muted)">你的現金 ${fmt(cash)}・每月現金流 ${fmt(E.cashflow(p))}</p><div class="btns">` +
            (short <= 0 ? `<button class="pri" data-a="buy">買下（付 ${fmt(c.down)}）</button>`
              : p.ring === 'inner' ? `<button class="pri" data-a="loanBuy" data-l="${loan}">借 ${fmt(loan)} 再買<br><span class="small">每月利息 +${fmt(loan / D.BANK_UNIT * D.BANK_RATE)}</span></button>` : '') +
            `<button class="bad" data-a="pass">不買</button></div>`;
        }
        break;
      }
      case 'life': h += lifeCardHTML(T.life, cash, true); break;
      case 'charity':
        h += `<h3>公益</h3><p style="margin:0">捐出總收入的 10%（${fmt(T.amount)}），接下來 3 回合可以選擇擲 2 顆骰子，走得更快。</p>
          <div class="btns"><button class="pri" data-a="yes" data-t="charity" ${T.amount > cash ? 'disabled' : ''}>捐 ${fmt(T.amount)}</button><button class="bad" data-a="no" data-t="charity">這次不要</button></div>`;
        break;
      case 'learn':
        h += `<h3>${esc(t.learnName)}</h3><p style="margin:0">付 ${fmt(T.amount)} 學費，下次抽投資卡可以看 2 張選 1 張。</p>
          <div class="btns"><button class="pri" data-a="yes" data-t="learn" ${T.amount > cash ? 'disabled' : ''}>報名</button><button class="bad" data-a="no" data-t="learn">不用</button></div>`;
        break;
      case 'obiz': {
        const b = t.outerBiz[T.biz];
        h += bizCardHTML(b, T.biz) + `<div class="btns"><button class="pri" data-a="yes" data-t="obuy" ${b.down > cash ? 'disabled' : ''}>${b.roll ? '投資並擲骰' : '買下'}（${fmt(b.down)}）</button><button class="bad" data-a="no" data-t="obuy">不買</button></div>`;
        break;
      }
      case 'odream': {
        const cost = E.dreamCost(st, p);
        h += `<h3>你的夢想：${esc(t.dreams[p.dream].name)}</h3><p style="margin:0">現在要 ${fmt(cost)}，你有 ${fmt(cash)}。</p>
          <div class="btns"><button class="pri" data-a="yes" data-t="odream" ${cost > cash ? 'disabled' : ''}>買下夢想，獲勝！</button><button class="bad" data-a="no" data-t="odream">還不要</button></div>`;
        break;
      }
      case 'ocharity':
        h += `<h3>公益基金</h3><p style="margin:0">捐出 ${fmt(T.amount)} 成立基金，接下來 3 回合可以擲 1–3 顆骰子，自己決定速度。</p>
          <div class="btns"><button class="pri" data-a="yes" data-t="ocharity" ${T.amount > cash ? 'disabled' : ''}>成立基金</button><button class="bad" data-a="no" data-t="ocharity">不要</button></div>`;
        break;
      case 'post':
        if (T.card) h += cardHTML(T.card);
        h += resultHTML(T);
        if (T.biz != null && T.square === 'BIZ') h += bizCardHTML(t.outerBiz[T.biz], T.biz);
        h += `<p class="small" style="margin:0;color:var(--muted)">結束前可以到「交易所」買賣投資，或在「我的財報」借錢、還債。</p>
          <div class="btns"><button class="pri" data-a="end">結束這回合</button></div>`;
        break;
    }
  }
  // 任何人：持有的資產可以賣給這張卡
  if (p && !p.out) {
    const list = E.sellable(st, p);
    if (list.length) {
      h += `<div class="sellbox"><b>你可以賣出</b>` + list.map(a => {
        const v = E.salePrice(T.card, a);
        return `<div class="sellrow"><span>${esc(a.name)}<br><span class="small" style="color:var(--muted)">扣掉貸款拿回 ${fmt(v)}（當初頭期款 ${fmt(a.down)}）</span></span><button class="ok" data-a="sell" data-id="${a.aid}" style="flex:0 0 auto">賣出</button></div>`;
      }).join('') + '</div>';
    }
  }
  return `<div class="act">${h}</div>`;
}

// ---------- 右側分頁 ----------
function meHTML() {
  const p = meP();
  if (!p) return '<div class="sheet"><p>你在觀戰。</p></div>';
  const mine = st.turn.pid === me() && st.status === 'playing' && st.turn.phase !== 'dream';
  const t = th();
  if (p.ring === 'outer') {
    const pr = Math.max(0, Math.min(1, (p.freeIncome - p.freeStart) / (p.freeGoal - p.freeStart)));
    const dc = p.dream != null ? E.dreamCost(st, p) : 0;
    const dpr = dc ? Math.min(1, p.cash / dc) : 0;
    const biz = Object.entries(st.outerOwner || {}).filter(([, id]) => id === p.id).map(([i]) => t.outerBiz[i]).filter(Boolean);
    const rows = [[`跳出打卡圈時的被動收入 × ${D.OUT_INCOME_MULT}`, '+' + fmt(p.freeStart)], ...biz.map(b => [esc(b.name), '+' + fmt(b.cf)])];
    return `<div class="sheet">
      <p class="small" style="margin:0;color:var(--muted)">你已經跳出打卡圈：不用再上班，生活費由被動收入支付。進來時銀行借款、車貸、卡債、學貸已經結清（現金不夠的部分從自由收入慢慢扣）。在自由大道每回合直接領「自由收入」，先做到下面任一項就贏。</p>
      <div class="kv"><div><small>現金</small><b>${fmt(p.cash)}</b></div><div><small>每回合自由收入</small><b class="up">+${fmt(p.freeIncome)}</b></div>
      <div><small>投資市值</small><b>${fmt(E.mValue(st, p))}</b></div><div><small>年齡</small><b>${E.ageOf(p)} 歲</b></div></div>
      <div><h4>贏法一：買下夢想</h4>${p.dream != null ? `<div class="prog"><i style="width:${dpr * 100}%"></i></div>
        <p class="small" style="margin:4px 0 0"><b>${esc(t.dreams[p.dream].name)}</b>：現在要 ${fmt(dc)}${p.dreamMarks ? `（被踩了 ${p.dreamMarks} 次，變貴了）` : ''}；你有 ${fmt(p.cash)}，${p.cash >= dc ? '<b class="up">已經付得起，走到夢想格就能買下</b>' : `還差 ${fmt(dc - p.cash)}`}</p>` : '<p class="small" style="margin:0">還沒選夢想</p>'}</div>
      <div><h4>贏法二：自由收入再多 ${fmt(D.OUT_GOAL)}</h4><div class="prog"><i style="width:${pr * 100}%"></i></div>
        <p class="small" style="margin:4px 0 0">已經多了 ${fmt(Math.max(0, p.freeIncome - p.freeStart))}，還差 ${fmt(Math.max(0, p.freeGoal - p.freeIncome))}（目標 ${fmt(p.freeGoal)}）。走到「大事業」格買下事業，自由收入就會增加。</p></div>
      <div><h4>自由收入從哪來</h4><table>${rows.map(([k, v]) => `<tr><td>${k}</td><td class="r">${v}</td></tr>`).join('')}<tr><td><b>每回合合計</b></td><td class="r"><b>${fmt(p.freeIncome)}</b></td></tr>
        ${p.oldDebt ? `<tr><td>還舊債（每回合從自由收入扣，還差 ${fmt(p.oldDebt)}）</td><td class="r down">-${fmt(Math.min(p.oldDebt, p.freeIncome))}</td></tr>` : ''}</table></div>
      <p class="small" style="margin:0;color:var(--muted)">交易所的股票、比特幣還在，可以到「交易所」繼續買賣。</p>
    </div>`;
  }
  const pv = E.passive(p), te = E.totalExp(p), cf = E.cashflow(p);
  const rows = (arr) => arr.filter(r => r).map(([k, v, x]) => `<tr><td>${k}</td><td class="r">${v}</td>${x !== undefined ? `<td class="r">${x}</td>` : ''}</tr>`).join('');
  // 健康事業標出團隊成長：原本多少、長到幾倍，新手才看得出收入是長出來的
  const assetRows = p.assets.map(a => [esc(a.name) + (a.base && a.cf > a.base
    ? `<br><span class="small" style="color:#0f8a6a">團隊成長中：原本 ${fmt(a.base)}，已長到 ${Math.round(a.cf / a.base * 10) / 10} 倍</span>`
    : a.base ? `<br><span class="small" style="color:#0f8a6a">每 ${D.HEALTH_GROWTH.every} 個月團隊成長一次</span>` : ''), `+${fmt(a.cf)}`]);
  if (p.mdiv) assetRows.push(['交易所配息', `+${fmt(p.mdiv)}`]);
  const debtRows = Object.entries(p.debts).filter(([, v]) => v > 0).map(([k, v]) => [
    D.DEBT_LABELS[k], fmt(v), mine ? `<button data-a="repay" data-k="${k}" ${v > p.cash ? 'disabled' : ''}>還清</button>` : '']);
  return `<div class="sheet">
    <div><h4>跳出打卡圈的進度</h4><div class="prog"><i style="width:${Math.min(100, pv / te * 100)}%"></i></div>
    <p class="small" style="margin:4px 0 0">被動收入 <b>${fmt(pv)}</b> ／ 總支出 <b>${fmt(te)}</b>：被動收入超過支出就能進入自由大道</p></div>
    <div class="kv"><div><small>現金</small><b>${fmt(p.cash)}</b></div><div><small>每月現金流</small><b class="${cf >= 0 ? 'up' : 'down'}">${cf >= 0 ? '+' : ''}${fmt(cf)}</b></div>
    <div><small>職業</small><b>${esc(p.profName)}</b></div><div><small>投資市值</small><b>${fmt(E.mValue(st, p))}</b></div>
    <div><small>年齡</small><b>${E.ageOf(p)} 歲</b></div><div><small>${p.retired ? '狀態' : '離退休'}</small><b>${p.retired ? '已退休' : `${Math.max(0, 65 - E.ageOf(p))} 年`}</b></div></div>
    ${p.jobless ? `<p style="margin:0;color:#b0003a">沒有在上班，還要 ${p.jobless} 個月才回到職場</p>` : ''}
    ${p.parental ? `<p style="margin:0;color:#1b6fb3">育嬰留停中，還有 ${p.parental} 個月</p>` : ''}
    <div><h4>收入</h4><table>${rows([[p.retired ? '薪水（已退休）' : p.parental ? '育嬰留停津貼（8 成）' : '薪水', fmt(E.salaryNow(p) - (p.parental ? 0 : E.extraPay(p)))],
      ...(p.extra || []).map(e => [`${esc(e.why)}（還有 ${e.m} 個月）`, `${e.amt >= 0 ? '+' : ''}${fmt(e.amt)}`]),
      p.retired && p.pension ? ['勞保老年年金', `+${fmt(p.pension)}`] : null, p.retired && p.annuity ? ['勞退月退休金', `+${fmt(p.annuity)}`] : null,
      p.ub ? [`${esc(p.ub.why)}（還有 ${p.ub.m} 個月）`, `+${fmt(p.ub.amt)}`] : null,
      E.allowance(p) ? ['育兒津貼', `+${fmt(E.allowance(p))}`] : null, p.spouse ? ['配偶分擔家用', `+${fmt(p.spouse)}`] : null, ...assetRows])}<tr><td><b>總收入</b></td><td class="r"><b>${fmt(E.totalIncome(p))}</b></td></tr></table></div>
    <div><h4>支出</h4><table>${rows([
      ...Object.entries(p.exp).filter(([, v]) => v > 0).map(([k, v]) => [k === 'housing' ? (p.rent ? '房租' : '房貸') : D.EXP_LABELS[k], fmt(v)]),
      ...(p.kids || []).map(am => [`小孩 ${Math.floor(am / 12)} 歲（${(L.KID_COST.find(k => am / 12 < k.to) || {}).label || ''}）`, fmt(E.kidCost(p, am))]),
      E.laborPrem(p) ? ['勞保（自付 2 成）', fmt(E.laborPrem(p))] : null,
      ['健保' + (p.kids && p.kids.length ? `（含眷屬 ${Math.min(3, p.kids.length)} 人）` : ''), fmt(E.nhiPrem(p))],
      E.npsPrem(p) ? ['國民年金（沒工作期間）', fmt(E.npsPrem(p))] : null,
      E.taxMonthly(p) ? ['所得稅（每月預扣）', fmt(E.taxMonthly(p))] : null,
      E.insPrem(p) ? ['商業保險', fmt(E.insPrem(p))] : null,
      E.careCost(p) ? [`爸媽長照（還有 ${p.care} 個月）`, fmt(E.careCost(p))] : null,
      p.bankLoan ? ['銀行利息', fmt(E.bankPay(p))] : null])}<tr><td><b>總支出</b></td><td class="r"><b>${fmt(te)}</b></td></tr></table></div>
    <div><h4>負債</h4><table>${rows(debtRows) || '<tr><td>沒有負債</td></tr>'}
      ${p.bankLoan ? `<tr><td>銀行借款</td><td class="r">${fmt(p.bankLoan)}</td><td></td></tr>` : ''}</table></div>
    ${lifePanelHTML(p, mine)}
    ${mine ? `<div><h4>銀行（1 萬為單位，每月利息 ${D.BANK_RATE} 元）</h4><div class="row"><input id="loanAmt" inputmode="numeric" placeholder="金額，例如 50000" style="flex:1 1 140px">
      <button data-a="borrow" style="flex:0 0 auto">借錢</button><button data-a="repayBank" style="flex:0 0 auto" ${p.bankLoan ? '' : 'disabled'}>還款</button></div></div>` : ''}
  </div>`;
}

// 財報下方：退休準備、保險（輪到自己時可以開關）＋白話說明
function lifePanelHTML(p, mine) {
  const G = L.LIFE_GUIDE, I = L.INSURANCE;
  const tip = g => `<details class="guide" style="margin-top:4px"><summary>${esc(g.title)}是什麼？</summary><p>${esc(g.text)}</p></details>`;
  const sw = (k, on, label, sub) => `<div class="sellrow"><span>${label}<br><span class="small" style="color:var(--muted)">${sub}</span></span>${mine ? `<button class="${on ? 'bad' : 'ok'}" data-a="opt" data-k="${k}" data-on="${on ? 0 : 1}" style="flex:0 0 auto">${on ? '停掉' : '開始'}</button>` : `<b>${on ? '有' : '沒有'}</b>`}</div>`;
  const yrs = E.laborYears(p);
  let h = '<div><h4>退休準備</h4>';
  if (p.retired) h += `<p class="small" style="margin:0">已經退休，每月領勞保老年年金 ${fmt(p.pension)}、勞退月退休金 ${fmt(p.annuity)}。</p>`;
  else {
    const est = E.laborPension(p, yrs + Math.max(0, 65 - E.ageOf(p)));
    h += `<p class="small" style="margin:0">勞保年資 ${yrs} 年，做到 65 歲預估每月可領勞保年金 ${fmt(est)}；勞退帳戶 ${fmt(p.retAcct)}（公司每月幫你存 ${fmt(E.employerRet(p))}）。</p>`;
    h += sw('selfRet', p.selfRet, `勞退自提 6%${p.selfRet ? `（每月 ${fmt(E.selfRetAmt(p))}）` : ''}`, '薪水少拿一點存進退休帳戶，這部分免繳所得稅');
  }
  h += tip(G.ret) + tip(G.pension) + '</div><div><h4>保險</h4>';
  h += sw('med', p.ins && p.ins.med, `${I.med.name}（每月 ${fmt(E.insPrem(p, 'med'))}）`, esc(I.med.tip));
  h += sw('home', p.ins && p.ins.home, `${I.home.name}（每月 ${fmt(E.insPrem(p, 'home'))}）`, esc(I.home.tip) + (E.props(p) ? '' : '（你現在沒有房子）'));
  h += sw('car', p.ins && p.ins.car, `${I.car.name}（每月 ${fmt(E.insPrem(p, 'car'))}）`, esc(I.car.tip) + `（你開的是${L.VEHICLE[p.vehicle] ? L.VEHICLE[p.vehicle].name : '機車'}）`);
  h += tip(G.ins) + tip(G.labor) + tip(G.nhi) + tip(G.tax) + '</div>';
  return h;
}

function marketHTML() {
  const m = st.market;
  if (!m) return '<div class="sheet">沒有行情資料</div>';
  const p = meP();
  const mine = p && st.turn.pid === me() && st.status === 'playing' && st.turn.phase !== 'dream';
  const L = m.last;
  const news = L && L.news && L.news.length ? L.news.map(n => n.link
    ? `<a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}<br><small>${esc(n.src)}</small></a>`
    : `<a>${esc(n.title)}</a>`).join('') : '<p class="small" style="margin:0;color:var(--muted)">這天沒有抓到相關頭條。</p>';
  const rows = Object.entries(m.assets).map(([k, a]) => {
    const held = p && p.inv && p.inv[k] ? p.inv[k] * a.price : 0;
    const g = D.guideFor(k);
    return `<tr><td>${esc(a.name)}<br><span class="small" style="color:var(--muted)">${g ? esc(g.short) : ''}${a.yield ? `・每年配息 ${Math.round(a.yield * 1000) / 10}%` : ''}</span></td>
      <td class="r">${fmt(a.price)}<br><span class="small ${a.last > 0 ? 'up' : a.last < 0 ? 'down' : ''}">${pct(a.last)}</span></td>
      <td class="r">${held ? fmt(held) : '－'}</td>
      ${mine ? `<td class="r"><button data-a="mbuy" data-k="${k}">買</button> <button class="bad" data-a="msell" data-k="${k}" ${held ? '' : 'disabled'}>賣</button></td>` : ''}</tr>`;
  }).join('');
  return `<div class="sheet">
    <div><h4>市場快報 ${m.real ? '・真實新聞' : '・模擬行情'}</h4><div class="news">${L ? news : '<p class="small" style="margin:0">遊戲開始後每回合播放一則市場快報。</p>'}</div></div>
    ${mine ? `<div class="row"><input id="mAmt" inputmode="numeric" placeholder="金額" value="10000" style="flex:1 1 120px">
      <button class="bad" data-a="mamt" data-v="10000" style="flex:0 0 auto">1 萬</button><button class="bad" data-a="mamt" data-v="50000" style="flex:0 0 auto">5 萬</button><button class="bad" data-a="mamt" data-v="all" style="flex:0 0 auto">全部</button></div>
      <p class="small" style="margin:0;color:var(--muted)">現金 ${fmt(p.cash)}。按「賣」會賣出上面填的金額；填「全部」就整筆賣掉。</p>`
      : '<p class="small" style="margin:0;color:var(--muted)">輪到你的回合才能買賣。</p>'}
    <table class="mk"><tr><th>標的</th><th class="r">價格／漲跌</th><th class="r">我的持有</th>${mine ? '<th></th>' : ''}</tr>${rows}</table>
    <details class="guide"><summary>這些投資是什麼？（新手看這裡）</summary>
      ${['stock', 'crypto', 'gold', 'bond'].map(k => { const g = D.INCOME_GUIDE[k]; return `<p style="margin-top:8px"><b>${esc(g.title)}</b>${esc(g.what)}${esc(g.earn)}${esc(g.watch)}</p>`; }).join('')}
    </details>
    <p class="small" style="margin:0;color:var(--muted)">起始價格是現在的真實收盤價${m.live ? '（比特幣、以太幣是開局時的即時價）' : ''}，之後每回合從過去十年隨機抽一天的真實漲跌 × ${D.MARKET_AMP} 變動（一回合代表一個月）。價格更新：${esc(m.updated || '－')}。新聞連結開在新分頁。</p>
  </div>`;
}

function playersHTML() {
  return `<div class="sheet">${E.ranking(st).map(p => {
    const on = p.bot || room.online.has(p.id);
    const pr = p.ring === 'outer' ? Math.min(1, (p.freeIncome - p.freeStart) / (p.freeGoal - p.freeStart)) : E.progress(p);
    return `<div style="display:grid;gap:4px" class="${on ? '' : 'off'}">
      <div class="row" style="flex-wrap:nowrap"><span class="dot" style="background:${p.color};flex:none"></span><b style="flex:1">${esc(p.name)}${p.id === me() ? '（你）' : ''}</b>
      <span class="tag" style="flex:none">${p.out ? '出局' : p.ring === 'outer' ? '自由大道' : esc(p.profName || '') + '・' + E.ageOf(p) + ' 歲' + (p.retired ? '・退休' : '')}</span></div>
      <div class="prog" style="height:10px"><i style="width:${pr * 100}%;${p.ring === 'outer' ? 'background:#ff6fb5' : ''}"></i></div>
      <span class="small" style="color:var(--muted)">現金 ${fmt(p.cash)}・${p.ring === 'outer' ? `自由收入 ${fmt(p.freeIncome)}／${fmt(p.freeGoal)}` : `被動收入 ${fmt(E.passive(p))}／支出 ${fmt(E.totalExp(p))}`}${on ? '' : '・離線（AI 代打）'}</span></div>`;
  }).join('')}</div>`;
}
function logHTML() { return `<div class="sheet"><div class="logl">${st.log.slice().reverse().map(m => `<div>${esc(m)}</div>`).join('')}</div></div>`; }

function gameHTML() {
  const p = meP();
  if (!ringView) ringView = p ? p.ring : E.cur(st).ring;
  const anyOuter = st.seats.some(id => st.players[id].ring === 'outer');
  const L = st.market && st.market.last;
  const head = L && L.news && L.news[0] ? L.news[0].title : L ? Object.entries(L.moves).slice(0, 3).map(([k, v]) => `${st.market.assets[k].name} ${pct(v)}`).join('、') : '等待第一回合開盤';
  const tabs = [['me', '我的財報'], ['mk', '交易所'], ['pl', '玩家'], ['log', '紀錄']];
  const body = { me: meHTML, mk: marketHTML, pl: playersHTML, log: logHTML }[tab]();
  return `<div class="top"><div class="topin"><b>自由之路</b><span class="small muted">${room.local ? '單機' : '房間 ' + esc(st.code)}</span><span class="sp"></span>
    <span class="timer" id="timer"></span><button class="ghost" data-a="menu" style="min-height:36px;padding:4px 12px">選單</button></div><div class="tbar" id="tbar" style="width:0"></div></div>
  <div class="ticker" data-a="tabmk"><span class="lab">快報</span><span class="hd">${esc(head)}</span></div>
  <div class="gmain"><section>
    ${anyOuter ? `<div class="ringsw"><button class="${ringView === 'inner' ? 'on' : ''}" data-a="ring" data-r="inner">打卡圈</button><button class="${ringView === 'outer' ? 'on' : ''}" data-a="ring" data-r="outer">自由大道</button></div>` : ''}
    ${boardHTML(ringView)}${actHTML()}</section>
    <section class="side"><div class="tabs">${tabs.map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-a="tab" data-t="${k}">${n}</button>`).join('')}</div>${body}</section></div>`;
}

let overShown = false;
function overModal() {
  if (overShown) return;
  overShown = true;
  const w = st.players[st.winner];
  const why = { dream: '買下了自己的夢想', income: '自由收入達標，財務自由', time: '時間到，財務進度最高', last: '撐到最後' }[st.reason] || '';
  modal(`<div class="win"><p class="small" style="margin:0;color:var(--muted)">遊戲結束</p><div class="big">${w ? esc(w.name) + ' 獲勝' : '平手'}</div><p style="margin:4px 0 0">${why}</p></div>
    ${playersHTML()}
    <div class="cta"><b>想了解真實的健康事業？</b><span>遊戲裡的健康事業會跟著團隊成長。現實中怎麼開始、怎麼帶團隊，歡迎加入泰瑞健康事業 LINE 社群聊聊。</span>
      <a class="pri" href="${D.LINE_URL}" target="_blank" rel="noopener">加入泰瑞健康事業 LINE 社群</a></div>
    <div class="btns row">${me() === st.host ? '<button class="pri" data-a="restart">再玩一局</button>' : ''}<button data-a="home">回首頁</button><button class="bad" data-a="close">看棋盤</button></div>`);
}

// ---------- 單機存檔 ----------
function savedGame() {
  try { const s = JSON.parse(localStorage.getItem('fr_local') || 'null'); return s && s.status === 'playing' && s.players && s.players.me ? s : null; } catch { return null; }
}
function savedHTML() {
  const s = savedGame();
  if (!s) return '';
  const p = s.players.me, t = s.savedAt ? new Date(s.savedAt) : null;
  const when = t ? `${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '';
  return `<div class="saved"><b>有一局單機遊戲存檔</b><span class="small">${esc(p.name)}・第 ${p.turns || 0} 個月・${E.ageOf(p)} 歲${when ? '・存於 ' + when : ''}</span>
    <div class="row"><button class="pri" data-a="soloLoad" style="flex:1">繼續上次的遊戲</button><button class="bad" data-a="soloDel" style="flex:0 0 auto">刪除存檔</button></div></div>`;
}
function pauseModal() {
  modal(`<h2>遊戲暫停中</h2><p>電腦玩家和倒數都停住了。存檔一直都在，關掉網頁下次也能從首頁繼續。</p>
    <button class="pri" data-a="resume">繼續遊戲</button><button data-a="saveQuit">存檔並回首頁</button>`);
}

// ---------- 計時 ----------
function tick() {
  const el = $('timer'), bar = $('tbar');
  if (!el || !st || st.status !== 'playing' || !room) return;
  const total = st.settings.turnSec;
  const mine = st.turn.pid === me();
  if (room.paused) { el.textContent = '暫停中'; return; }
  // 對方 30 秒沒動作時，畫面要重畫才會出現「請 AI 幫他走」的按鈕
  const cp = E.cur(st), p = meP();
  if (!mine && !cp.bot && p && !p.bot && room.now() >= st.turn.lastAt + 30000 && !document.querySelector('[data-a=helpAi]')) render();
  if (!total) { el.textContent = mine ? '輪到你' : ''; bar.style.width = '0'; return; }
  const left = Math.max(0, Math.ceil((st.turn.deadline - room.now()) / 1000));
  el.textContent = (mine ? '你剩 ' : '') + (left >= 60 ? `${Math.floor(left / 60)} 分 ${left % 60} 秒` : left + ' 秒');
  bar.style.width = Math.min(100, left / total * 100) + '%';
  bar.classList.toggle('warn', left <= 10);
}
setInterval(tick, 250);

// ---------- 事件 ----------
const amount = (id, fallback) => { const v = ($(id) && $(id).value || '').replace(/[,\s]/g, ''); return v === 'all' || v === '全部' ? 'all' : (+v || fallback || 0); };

const handlers = {
  async create() {
    const name = $('nm').value.trim(); if (!name) return toast('先輸入暱稱');
    LS.set('fr_name', name);
    try { const code = await createRoom(name, await liveMarket()); history.replaceState(null, '', `?room=${code}`); await enterRoom(await FirebaseRoom.open(code, name)); }
    catch (e) { toast(e.message || '建立失敗'); }
  },
  async join() {
    const name = $('nm').value.trim(); if (!name) return toast('先輸入暱稱');
    const code = $('code').value.trim().toUpperCase(); if (code.length !== 4) return toast('房間代碼是 4 碼');
    LS.set('fr_name', name);
    try { history.replaceState(null, '', `?room=${code}`); await enterRoom(await FirebaseRoom.open(code, name)); }
    catch (e) { toast(e.message || '加入失敗'); }
  },
  solo() {
    if (savedGame() && !confirm('開新的一局會蓋掉目前的單機存檔，確定嗎？')) return;
    const name = ($('nm').value.trim() || '我').slice(0, 10);
    LS.set('fr_name', name);
    enterRoom(new LocalRoom('me', name, null));
  },
  soloLoad() {
    const s = savedGame(); if (!s) return render();
    localStorage.removeItem('fr_local_parked');
    enterRoom(new LocalRoom('me', s.players.me.name, s));
  },
  soloDel() { if (!confirm('刪除後這局就沒了，確定嗎？')) return; localStorage.removeItem('fr_local'); localStorage.removeItem('fr_local_parked'); render(); },
  pause() { room.pause(); pauseModal(); },
  resume() { closeModal(); room.resume(); },
  saveQuit() { room.close(true); room = null; st = null; closeModal(); overShown = false; history.replaceState(null, '', location.pathname); render(); toast('已存檔，下次從首頁按「繼續上次的遊戲」'); },
  quitAsk() { if (confirm('不存檔離開，這局會消失。確定嗎？')) handlers.home(); },
  rules() { modal(rulesHTML()); },
  close() { closeModal(); },
  copy() { navigator.clipboard.writeText(shareURL()).then(() => toast('已複製邀請連結'), () => toast(shareURL())); },
  addBot() { act({ type: 'addBot' }); },
  pickMode(el) { act({ type: 'pickChar', pick: el.dataset.m === 'draw' ? null : { prof: (meP().pick && meP().pick.prof) || '', age: (meP().pick && meP().pick.age) || 0 } }); },
  pickSet() { const pk = meP().pick || {}; act({ type: 'pickChar', pick: { ...pk, prof: $('pkProf').value, ...($('pkProf').value === 'custom' ? { salary: pk.salary || 40000, name: pk.name || '' } : {}) } }); },
  pickSave() {
    const prof = $('pkProf').value, age = +($('pkAge').value || 0);
    const pick = { prof, age };
    if (prof === 'custom') { pick.name = $('pkName').value.trim(); pick.salary = +String($('pkSal').value).replace(/[,\s]/g, ''); }
    act({ type: 'pickChar', pick });
  },
  life(el) { act({ type: 'life', i: +el.dataset.i }); },
  botNext() { act({ type: 'botNext' }); },
  helpAi() { act({ type: 'auto', all: true, reason: 'manual' }); },
  opt(el) { act({ type: 'opt', k: el.dataset.k, on: el.dataset.on === '1' }); },
  kick(el) { act({ type: 'kick', pid: el.dataset.id }); },
  set() { act({ type: 'settings', theme: $('sTheme').value, turnSec: +$('sTurn').value, maxMin: +$('sMax').value, rankEvery: +$('sRank').value }); },
  async start() { act({ type: 'start', market: room.local ? await liveMarket() : undefined }); },
  leave() { handlers.home(); },
  home() {
    if (room) { try { if (st && st.status === 'lobby') room.act({ type: 'leave' }).catch(() => {}); } catch {} room.close(); }
    room = null; st = null; closeModal(); overShown = false; history.replaceState(null, '', location.pathname); render();
  },
  result() { overShown = false; overModal(); },
  restart() { closeModal(); overShown = false; act({ type: 'restart' }); },
  menu() {
    const opts = [[0, '不代打（慢慢想）'], [60, '超過 1 分鐘代打'], [120, '超過 2 分鐘代打'], [180, '超過 3 分鐘代打'], [300, '超過 5 分鐘代打'], [600, '超過 10 分鐘代打']];
    const tsel = me() === st.host && st.status === 'playing' ? `<label>超時 AI 代打 <select id="gTurn" data-a="setTurn">${opts.map(([v, t]) => `<option value="${v}" ${v === st.settings.turnSec ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : '';
    modal(`<h2>選單</h2>${tsel}<button data-a="rules">怎麼玩</button>${room.local
      ? (st.status === 'playing' ? '<button data-a="pause">暫停</button><button data-a="saveQuit">存檔並回首頁</button><button class="bad" data-a="quitAsk">不存檔離開</button>' : '<button class="bad" data-a="home">離開遊戲</button>')
      : '<button data-a="copy">複製邀請連結</button><button class="bad" data-a="home">離開遊戲</button>'}<button class="pri" data-a="close">回到遊戲</button>`);
  },
  tab(el) { tab = el.dataset.t; render(); },
  tabmk() { tab = 'mk'; render(); },
  ring(el) { ringView = el.dataset.r; render(); },
  dream(el) { act({ type: 'dream', d: +el.dataset.i }); },
  roll(el) { act({ type: 'roll', n: +el.dataset.n }); },
  deal(el) { act({ type: 'chooseDeal', size: el.dataset.s }); },
  pick(el) { act({ type: 'pick', i: +el.dataset.i }); },
  buy() { act({ type: 'buy' }); },
  loanBuy(el) { act({ type: 'borrow', amt: +el.dataset.l }, { type: 'buy' }); },
  dipBuy() { act({ type: 'buy', qty: amount('dipAmt') }); },
  pass() { act({ type: 'pass' }); },
  yes(el) { act({ type: el.dataset.t === 'obuy' ? 'obuy' : el.dataset.t, yes: true }); },
  no(el) { act({ type: el.dataset.t === 'obuy' ? 'obuy' : el.dataset.t, yes: false }); },
  end() { act({ type: 'end' }); },
  sell(el) { act({ type: 'sell', aid: +el.dataset.id }); },
  repay(el) { act({ type: 'repay', kind: el.dataset.k }); },
  borrow() { const v = amount('loanAmt'); if (!v || v === 'all') return toast('輸入要借的金額'); act({ type: 'borrow', amt: v }); },
  repayBank() { let v = amount('loanAmt'); const p = meP(); if (v === 'all' || !v) v = Math.min(p.bankLoan, Math.floor(p.cash / D.BANK_UNIT) * D.BANK_UNIT); act({ type: 'repay', kind: 'bank', amt: v }); },
  mamt(el) { $('mAmt').value = el.dataset.v === 'all' ? '全部' : el.dataset.v; },
  mbuy(el) { let v = amount('mAmt', 10000); if (v === 'all') v = Math.floor(meP().cash); act({ type: 'mbuy', k: el.dataset.k, amt: v }); },
  msell(el) { act({ type: 'msell', k: el.dataset.k, amt: amount('mAmt', 'all') }); },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || el.tagName === 'SELECT') return;
  if (el.tagName === 'A') return;
  const h = handlers[el.dataset.a];
  if (h) { e.preventDefault(); h(el); }
});
document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.a === 'setTurn') { act({ type: 'settings', turnSec: +e.target.value }); toast('已更改代打設定'); } if (e.target.dataset && e.target.dataset.a === 'set') handlers.set(); if (e.target.dataset && e.target.dataset.a === 'pickSet') handlers.pickSet(); });
$('modal').addEventListener('click', e => { if (e.target.id === 'modal' && !(room && room.paused)) closeModal(); });

// ---------- 啟動 ----------
(async function boot() {
  const saved = (() => { try { return JSON.parse(localStorage.getItem('fr_local') || 'null'); } catch { return null; } })();
  const code = params.get('room');
  if (code && hasFirebase() && LS.get('fr_name', '')) {
    // 重新整理後自動回房間；網路或登入一時沒準備好就再試兩次
    let err = null;
    for (let i = 0; i < 3; i++) {
      try { await enterRoom(await FirebaseRoom.open(code, LS.get('fr_name', ''))); return; }
      catch (e) { err = e; if (/找不到/.test(e.message)) break; await new Promise(r => setTimeout(r, 1500)); }
    }
    toast('回不到房間：' + err.message + '，請按「加入房間」再試一次');
  } else if (!code && saved && saved.status === 'playing' && !localStorage.getItem('fr_local_parked')) {
    enterRoom(new LocalRoom('me', saved.players.me ? saved.players.me.name : '我', saved));
    return;
  }
  render();
})();
