// 自由之路：遊戲資料（全部為原創虛構數字，新台幣計價）

export const BANK_UNIT = 10000;       // 銀行借款單位
export const BANK_RATE = 150;         // 每借 1 萬，每月利息
export const LEARN_FEE = 5000;        // 進修費
export const SHARE_LOT = 1000;        // 1 張 = 1000 股
export const OUT_START_MULT = 6;      // 進入自由大道：一次領被動收入 × 6
export const OUT_INCOME_MULT = 2;     // 自由大道每回合收入 = 進入時被動收入 × 2
export const OUT_GOAL = 300000;       // 自由收入再多 30 萬即獲勝
export const DREAM_MARK = 0.5;        // 別人踩到你的夢想，價格加原價 50%
export const MAX_CHILDREN = 3;

export const COLORS = ['#ef476f', '#f2b705', '#2bb673', '#3fa7f5', '#9b5de5', '#ff8c42'];

// 職業：每月數字
export const PROFESSIONS = [
  { id: 'clerk', name: '超商店長', salary: 42000, rent: true,
    exp: { tax: 3000, housing: 12000, car: 2000, card: 2000, student: 2000, living: 13000 },
    debts: { mortgage: 0, car: 40000, card: 40000, student: 120000 }, childCost: 5000, savings: 15000 },
  { id: 'nurse', name: '護理師', salary: 55000, rent: true,
    exp: { tax: 4500, housing: 15000, car: 4000, card: 2500, student: 3000, living: 15000 },
    debts: { mortgage: 0, car: 80000, card: 50000, student: 200000 }, childCost: 6000, savings: 20000 },
  { id: 'teacher', name: '國小老師', salary: 58000, rent: false,
    exp: { tax: 4000, housing: 16000, car: 6000, card: 2000, student: 0, living: 18000 },
    debts: { mortgage: 3200000, car: 300000, card: 40000, student: 0 }, childCost: 7000, savings: 30000 },
  { id: 'engineer', name: '軟體工程師', salary: 85000, rent: false,
    exp: { tax: 9000, housing: 28000, car: 10000, card: 4000, student: 0, living: 22000 },
    debts: { mortgage: 6000000, car: 500000, card: 80000, student: 0 }, childCost: 9000, savings: 50000 },
  { id: 'sales', name: '業務專員', salary: 50000, rent: true,
    exp: { tax: 3500, housing: 13000, car: 5000, card: 4500, student: 2000, living: 16000 },
    debts: { mortgage: 0, car: 150000, card: 90000, student: 100000 }, childCost: 6000, savings: 10000 },
  { id: 'driver', name: '公車司機', salary: 48000, rent: true,
    exp: { tax: 3000, housing: 12000, car: 2500, card: 1500, student: 0, living: 17000 },
    debts: { mortgage: 0, car: 50000, card: 30000, student: 0 }, childCost: 5000, savings: 25000 },
  { id: 'doctor', name: '醫師', salary: 200000, rent: false,
    exp: { tax: 35000, housing: 60000, car: 25000, card: 8000, student: 10000, living: 40000 },
    debts: { mortgage: 15000000, car: 1200000, card: 160000, student: 1000000 }, childCost: 15000, savings: 80000 },
  { id: 'chef', name: '餐廳主廚', salary: 45000, rent: true,
    exp: { tax: 2500, housing: 11000, car: 2500, card: 3000, student: 1500, living: 15000 },
    debts: { mortgage: 0, car: 50000, card: 60000, student: 80000 }, childCost: 5000, savings: 12000 },
];

export const EXP_LABELS = { tax: '稅與健保', housing: '房租', car: '車貸', card: '卡債', student: '學貸', living: '生活費' };
export const DEBT_LABELS = { mortgage: '房貸', car: '車貸', card: '卡債', student: '學貸' };

// 內圈「打卡圈」：24 格，每回合開始先領一個月薪水
export const INNER = ['BONUS', 'DEAL', 'SPLURGE', 'DEAL', 'LEARN', 'DEAL', 'NEWS', 'DEAL', 'DEAL', 'FAMILY', 'DEAL', 'SPLURGE',
  'BONUS', 'DEAL', 'NEWS', 'DEAL', 'CHARITY', 'DEAL', 'LAYOFF', 'DEAL', 'LEARN', 'SPLURGE', 'DEAL', 'NEWS'];

// 外圈「自由大道」：18 格
export const OUTER = [
  { t: 'BOOM' }, { t: 'BIZ', b: 0 }, { t: 'DREAM', d: 0 }, { t: 'BIZ', b: 1 }, { t: 'TAX' }, { t: 'BIZ', b: 2 },
  { t: 'DREAM', d: 1 }, { t: 'BIZ', b: 3 }, { t: 'OCHARITY' }, { t: 'BOOM' }, { t: 'BIZ', b: 4 }, { t: 'DREAM', d: 2 },
  { t: 'BIZ', b: 5 }, { t: 'SCAM' }, { t: 'BIZ', b: 6 }, { t: 'DREAM', d: 3 }, { t: 'BIZ', b: 7 }, { t: 'DREAM', d: 4 },
];

export const SQUARE_INFO = {
  BONUS: { name: '獎金', color: '#f2b705', tip: '多領一個月薪水' },
  DEAL: { name: '機會', color: '#2bb673', tip: '抽小投資或大投資' },
  NEWS: { name: '市場', color: '#3fa7f5', tip: '市場消息：有人收購、景氣變化' },
  SPLURGE: { name: '花錢', color: '#ef476f', tip: '衝動消費，一定要付' },
  CHARITY: { name: '公益', color: '#9b5de5', tip: '捐 10% 收入，之後 3 回合可擲 2 顆骰' },
  FAMILY: { name: '家人', color: '#ff8c42', tip: '家裡多一位小孩，每月支出增加' },
  LAYOFF: { name: '裁員', color: '#5c6378', tip: '失業 2 個月：跳過 2 回合，這段期間沒有薪水' },
  LEARN: { name: '進修', color: '#14b8a6', tip: '付學費，下次抽投資可以看 2 張選 1 張' },
  BOOM: { name: '景氣', color: '#f2b705', tip: '景氣大好，多領一次自由收入' },
  BIZ: { name: '事業', color: '#2bb673', tip: '買下大事業，增加自由收入' },
  DREAM: { name: '夢想', color: '#ff6fb5', tip: '買下自己的夢想就獲勝' },
  TAX: { name: '查稅', color: '#5c6378', tip: '稅務查核：付出 30% 現金' },
  SCAM: { name: '詐騙', color: '#ef476f', tip: '遇到投資詐騙：損失一半現金' },
  OCHARITY: { name: '基金', color: '#9b5de5', tip: '成立公益基金，之後 3 回合可擲 1–3 顆骰' },
};

export const STOCKS = {};

// 交易所：真實投資標的（價格與每日漲跌由 market/days.json 提供，這裡是抓不到資料時的備用值）
export const MARKET_AMP = 2.5;   // 每回合是一個月，把一天的真實漲跌放大 2.5 倍
export const MARKET_ASSETS = {
  TSMC: { name: '台積電', price: 2125, yield: 0.012, unit: '股' },
  E50: { name: '台灣50 ETF', price: 90, yield: 0.025, unit: '股' },
  E56: { name: '高股息 ETF', price: 45, yield: 0.07, unit: '股' },
  SPX: { name: '美股大盤 ETF', price: 22180, yield: 0.013, unit: '股' },
  BTC: { name: '比特幣', price: 1566900, yield: 0, unit: '顆' },
  ETH: { name: '以太幣', price: 51740, yield: 0, unit: '顆' },
  GOLD: { name: '黃金', price: 121630, yield: 0, unit: '盎司' },
  BOND: { name: '美國長天期公債 ETF', price: 2657, yield: 0.042, unit: '股' },
};
// 每回合單一標的最大漲跌（避免除息、分割這類非新聞因素造成誇張跳動）
export const MARKET_CAP = { TSMC: 20, E50: 12, E56: 10, SPX: 12, BTC: 35, ETH: 40, GOLD: 12, BOND: 10 };
export const MARKET_VOL = { TSMC: 2.2, E50: 1.5, E56: 1.2, SPX: 1.1, BTC: 3.5, ETH: 4.5, GOLD: 1.2, BOND: 0.8 };

const stock = (id, sym, price, div = 0) => ({ id, type: 'stock', sym, price, div });
export const CF_BOOST = 1.8; // 遊戲節奏：投資現金流倍率
const boost = cf => Math.round(cf * CF_BOOST / 100) * 100;
const re = (id, kind, name, cost, down, cf, desc) => ({ id, type: 're', kind, name, cost, down, cf: boost(cf), desc });
const biz = (id, kind, name, cost, down, cf, desc) => ({ id, type: 'biz', kind, name, cost, down, cf: boost(cf), desc });

const SMALL_TW = [
  { id: 'd1', type: 'dip', k: 'BTC', disc: 0.2, desc: '比特幣閃崩，交易所出現 8 折的大額賣單' },
  { id: 'd2', type: 'dip', k: 'TSMC', disc: 0.1, desc: '外資砍台積電，你掛的低價零股單成交了（9 折）' },
  { id: 'd3', type: 'dip', k: 'GOLD', disc: 0.1, desc: '銀樓週年慶，黃金存摺 9 折' },
  { id: 'd4', type: 'dip', k: 'E56', disc: 0.08, desc: '高股息 ETF 除息後被錯殺（92 折）' },
  { id: 'd5', type: 'dip', k: 'ETH', disc: 0.2, desc: '以太幣被大戶倒貨，8 折撿便宜' },
  { id: 'd6', type: 'dip', k: 'SPX', disc: 0.1, desc: '美股急跌，美股大盤 ETF 9 折' },
  { id: 'x1', type: 'scam', kind: '詐騙', name: '投資群組「老師」帶單', cost: 50000, down: 50000, cf: 5000, desc: 'LINE 群組老師保證每月獲利 10%，名額有限' },
  { id: 'x2', type: 'scam', kind: '詐騙', name: '虛擬幣挖礦機代操', cost: 40000, down: 40000, cf: 4000, desc: '朋友說保證半年回本，穩賺不賠' },
  biz('s31', '副業', 'YouTube 理財頻道', 20000, 20000, 1200, '買麥克風和剪輯軟體，每週更新兩支'),
  biz('s32', '副業', 'Airbnb 代管一間套房', 30000, 30000, 1800, '幫屋主打掃與接待旅客'),
  biz('s33', '副業', 'AI 繪圖接案工作室', 15000, 15000, 1000, '用 AI 工具幫小店做海報'),
  biz('s34', '副業', '社區團購小幫手', 10000, 10000, 700, '在社區 LINE 群組開團'),
  re('s21', '車位', '中古機械車位出租', 450000, 30000, 1500, '捷運站旁的老車位，月租穩定'),
  re('s22', '車位', '平面車位出租', 520000, 40000, 2000, '社區平面車位，租給附近上班族'),
  re('s23', '套房', '學區老套房', 1800000, 50000, 2500, '大學附近的老套房，屋主急售'),
  re('s24', '套房', '火車站旁小套房', 2100000, 60000, 3000, '通勤族最愛，空租率低'),
  re('s25', '套房', '法拍小套房', 1500000, 45000, 2200, '法拍撿到的便宜套房，要自己整理'),
  re('s26', '土地', '山坡畸零地', 50000, 50000, 0, '沒有租金收入，但未來可能有人想收購'),
  biz('s27', '娃娃機', '夾娃娃機台一台', 35000, 35000, 2000, '放在夜市旁的娃娃機店'),
  biz('s28', '販賣機', '自動販賣機', 25000, 25000, 1400, '放在辦公大樓一樓'),
  biz('s29', '網店', '二手書網路小店', 15000, 15000, 900, '下班後經營的小網店'),
  biz('s30', '充電站', '共享行動電源站 5 點', 40000, 40000, 2300, '商圈店家合作的充電站'),
];

const BIG_TW = [
  re('b1', '公寓', '老公寓整層分租', 5200000, 260000, 13000, '隔成 4 間套房分租'),
  re('b2', '公寓', '電梯大樓兩房', 7800000, 400000, 18000, '租給小家庭，穩定長租'),
  re('b3', '透天', '海線透天民宿', 9000000, 500000, 26000, '假日客滿，平日要找客源'),
  re('b4', '透天', '老透天出租', 6500000, 300000, 14000, '整棟租給小家庭'),
  re('b5', '店面', '巷口一樓店面', 12000000, 600000, 32000, '租給連鎖藥局'),
  re('b6', '店面', '小型商辦一層', 15000000, 800000, 40000, '租給新創團隊'),
  re('b7', '整棟', '六戶小公寓整棟', 18000000, 900000, 48000, '一次收六戶租金'),
  biz('b8', '餐飲', '早午餐店頂讓', 800000, 200000, 10000, '老闆要移民，連設備一起頂讓'),
  biz('b9', '洗衣', '自助洗衣店', 1200000, 300000, 15000, '24 小時無人經營'),
  biz('b10', '寵物', '寵物美容店', 900000, 250000, 12000, '附近養狗的人很多'),
  biz('b11', '洗車', '自助洗車場', 2000000, 450000, 22000, '假日洗車排隊'),
  biz('b12', '餐飲', '連鎖便當店', 1500000, 350000, 17000, '學區旁的便當店'),
];

const NEWS_TW = [
  { id: 'n1', type: 'offer', kinds: ['套房'], price: 2600000, desc: '外地上班族想買套房，出價 260 萬' },
  { id: 'n2', type: 'offer', kinds: ['套房'], price: 3000000, desc: '投資客大量收購套房，每間出價 300 萬' },
  { id: 'n3', type: 'offer', kinds: ['公寓'], price: 8500000, desc: '建商整合都更，公寓每間出價 850 萬' },
  { id: 'n4', type: 'offer', kinds: ['透天'], price: 11000000, desc: '有人想買透天開民宿，出價 1,100 萬' },
  { id: 'n5', type: 'offer', kinds: ['車位'], price: 900000, desc: '新大樓缺車位，每個車位出價 90 萬' },
  { id: 'n6', type: 'offer', kinds: ['土地'], price: 400000, desc: '重劃區擴大，畸零地出價 40 萬' },
  { id: 'n7', type: 'offer', kinds: ['店面', '整棟'], price: 22000000, desc: '連鎖品牌搶店面，店面或整棟出價 2,200 萬' },
  { id: 'n8', type: 'offer', kinds: ['娃娃機', '販賣機', '充電站'], price: 90000, desc: '連鎖業者收購小機台事業，每個出價 9 萬' },
  { id: 'n9', type: 'offer', kinds: ['餐飲', '寵物', '洗衣', '洗車'], price: 1500000, desc: '創投收購小店，每家出價 150 萬' },
  { id: 'n10', type: 'repair', amount: 15000, desc: '颱風季：你名下每一筆房地產要付修繕費 15,000' },
  { id: 'n11', type: 'boom', kinds: ['娃娃機', '販賣機', '網店', '充電站'], delta: 500, desc: '景氣回溫：所有人的小機台事業，每月現金流 +500' },
  { id: 'n12', type: 'rent', delta: 1000, desc: '租屋需求大增：所有人的套房與公寓，每月租金 +1,000' },
  { id: 'n13', type: 'vacancy', amount: 20000, desc: '房客半夜搬走：你名下如果有房地產，損失一個月租金 20,000' },
  { id: 'n14', type: 'inflation', pct: 5, desc: '物價上漲：所有人的生活費 +5%' },
  { id: 'n15', type: 'raise', pct: 5, desc: '你的表現被看見，薪水調升 5%' },
  { id: 'n16', type: 'inflation', pct: 3, desc: '電價、房租一起漲：所有人的生活費 +3%' },
];

const SPLURGE_TW = [
  { id: 'p1', amount: 1500, desc: '手搖飲集點卡儲值' },
  { id: 'p2', amount: 6800, desc: '搶到演唱會門票' },
  { id: 'p3', amount: 32000, desc: '換一支新手機' },
  { id: 'p4', amount: 38000, desc: '說走就走的日本自由行' },
  { id: 'p5', amount: 18000, desc: '健身房年費（去了三次）' },
  { id: 'p6', amount: 42000, desc: '週年慶買名牌包' },
  { id: 'p7', amount: 22000, desc: '換一台更大的電視' },
  { id: 'p8', amount: 3600, desc: '朋友婚禮紅包' },
  { id: 'p9', amount: 4500, desc: '機車大保養' },
  { id: 'p10', amount: 9000, desc: '毛小孩看醫生' },
  { id: 'p11', amount: 2200, desc: '吃到飽聚餐' },
  { id: 'p12', amount: 5500, desc: '網購 3C 小物' },
  { id: 'p13', amount: 4000, desc: '手遊課金' },
  { id: 'p14', amount: 15000, desc: '停車擦撞，自己修車' },
  { id: 'p15', amount: 12000, kids: true, desc: '孩子的補習費（有小孩才要付）' },
];

const OUTER_BIZ_TW = [
  { name: '連鎖手搖飲品牌', down: 1500000, cf: 120000 },
  { name: '太陽能電廠', down: 4000000, cf: 300000 },
  { name: '物流倉儲中心', down: 2500000, cf: 190000 },
  { name: '新創天使投資', down: 800000, cf: 350000, roll: 4, desc: '擲骰 4 點以上成功，失敗就賠掉投資' },
  { name: '溫泉觀光飯店', down: 6000000, cf: 450000 },
  { name: '連鎖補習班', down: 2000000, cf: 150000 },
  { name: '電商平台股權', down: 3000000, cf: 230000 },
  { name: '生技公司股權', down: 1200000, cf: 500000, roll: 5, desc: '擲骰 5 點以上成功，失敗就賠掉投資' },
];

const DREAMS_TW = [
  { name: '開露營車環島一年', cost: 3000000 },
  { name: '全家旅居北海道一年', cost: 5000000 },
  { name: '開一間書店咖啡館', cost: 4000000 },
  { name: '海邊的度假小屋', cost: 7000000 },
  { name: '成立弱勢孩童獎學金', cost: 6000000 },
];

// 泰瑞健康事業版：把部分卡片換成健康事業題材（數字為遊戲虛構，不代表實際收入）
const TGI_SMALL = [
  biz('t1', '健康事業', '開始分享健康食品', 8000, 8000, 700, '先自己用，再分享給家人朋友'),
  biz('t2', '健康事業', '在家辦一場健康分享會', 12000, 12000, 1200, '準備場地、點心和試吃品'),
  biz('t3', '健康事業', '陪新夥伴跑第一場說明會', 6000, 6000, 600, '花時間陪伴，夥伴才會留下來'),
  biz('t4', '健康事業', '經營 LINE 健康社群', 10000, 10000, 1000, '每天分享健康新知，慢慢累積信任'),
];
const TGI_BIG = [
  biz('t5', '健康事業', '建立健康事業團隊', 300000, 150000, 9000, '需要長時間經營，收入看團隊努力'),
  biz('t6', '健康事業', '開設健康體驗工作室', 900000, 350000, 16000, '有固定據點，辦活動更方便'),
];
const TGI_NEWS = [
  { id: 't7', type: 'bonusKind', kinds: ['健康事業'], amount: 8000, desc: '年度表揚大會：每個健康事業資產領獎金 8,000' },
  { id: 't8', type: 'boom', kinds: ['健康事業'], delta: -300, desc: '有夥伴轉換跑道：所有人的健康事業資產，每月現金流 -300' },
  { id: 't9', type: 'boom', kinds: ['健康事業'], delta: 600, desc: '團隊複製成功：所有人的健康事業資產，每月現金流 +600' },
];
const TGI_SPLURGE = [
  { id: 't10', amount: 8000, desc: '團隊聚餐，你請客' },
];
const TGI_OUTER_BIZ = [
  { name: '跨縣市健康事業團隊', down: 2500000, cf: 200000 },
  { name: '健康講座巡迴', down: 900000, cf: 330000, roll: 4, desc: '擲骰 4 點以上成功，失敗就賠掉投資' },
];
const TGI_DREAMS = [{ name: '帶團隊出國表揚旅遊', cost: 4000000 }];

export const THEMES = {
  tw: {
    name: '台灣在地版', learnName: '進修課程',
    // 健康事業也是一種被動收入來源：在地版放入 2 張小投資、1 張大投資，以及會影響它的市場消息
    small: [...SMALL_TW, ...TGI_SMALL.filter(c => ['t1', 't4'].includes(c.id))],
    big: [...BIG_TW, TGI_BIG[0]],
    news: [...NEWS_TW, ...TGI_NEWS.filter(c => ['t8', 't9'].includes(c.id))],
    splurge: SPLURGE_TW, outerBiz: OUTER_BIZ_TW, dreams: DREAMS_TW,
    disclaimer: '遊戲中的投資與健康事業數字都是虛構的，只用來練習理財觀念，不代表實際收入。',
  },
  tgi: {
    name: '泰瑞健康事業版', learnName: '體系培訓課',
    small: [...SMALL_TW.filter(c => !['s29', 's25', 's33', 'd6'].includes(c.id)), ...TGI_SMALL],
    big: [...BIG_TW.filter(c => !['b10', 'b6'].includes(c.id)), ...TGI_BIG],
    news: [...NEWS_TW.filter(c => c.id !== 'n13'), ...TGI_NEWS],
    splurge: [...SPLURGE_TW.filter(c => c.id !== 'p6'), ...TGI_SPLURGE],
    outerBiz: [TGI_OUTER_BIZ[0], ...OUTER_BIZ_TW.slice(1, 3), TGI_OUTER_BIZ[1], ...OUTER_BIZ_TW.slice(4)],
    dreams: [DREAMS_TW[0], TGI_DREAMS[0], ...DREAMS_TW.slice(2)],
    disclaimer: '遊戲中的健康事業數字都是虛構的，只用來練習理財觀念，不代表實際收入。',
  },
};

export const BOT_NAMES = ['阿財', '小資', '存錢筒', '包租婆', '股海仔', '斜槓哥'];
