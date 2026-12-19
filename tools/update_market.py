#!/usr/bin/env python3
"""每天更新遊戲的市場資料：真實收盤漲跌＋當天財經頭條。

只用標準函式庫，GitHub Actions 與本機都能跑。
輸出 market/days.json；抓失敗時保留舊檔，不覆蓋。
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'market', 'days.json')
TW = timezone(timedelta(hours=8))
UA = {'User-Agent': 'Mozilla/5.0'}

# 遊戲代號：Yahoo 代號、名稱、計價、年配息率、新聞關鍵字
ASSETS = {
    'TSMC': ('2330.TW', '台積電', 'TWD', 0.012, ['台積電', '半導體']),
    'E50': ('0050.TW', '台灣50 ETF', 'TWD', 0.025, ['台股', '加權指數']),
    'E56': ('0056.TW', '高股息 ETF', 'TWD', 0.07, ['高股息', '0056', '存股']),
    'SPX': ('VOO', '美股大盤 ETF', 'USD', 0.013, ['美股', '標普', '道瓊', '那斯達克']),
    'BTC': ('BTC-USD', '比特幣', 'USD', 0.0, ['比特幣', '加密貨幣', '虛擬貨幣']),
    'ETH': ('ETH-USD', '以太幣', 'USD', 0.0, ['以太幣', '以太坊']),
    'GOLD': ('GC=F', '黃金', 'USD', 0.0, ['黃金', '金價']),
    'BOND': ('TLT', '美國長天期公債 ETF', 'USD', 0.042, ['美債', '公債', '降息', '升息', '聯準會', 'Fed']),
}
NEWS_QUERIES = ['台股', '台積電', '美股', '比特幣', '黃金 價格', '美債 聯準會', '高股息 ETF', '以太幣']


def get(url, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (i + 1))
    raise last


def closes(sym):
    q = f'/v8/finance/chart/{urllib.parse.quote(sym)}?range=2mo&interval=1d'
    try:
        raw = get('https://query1.finance.yahoo.com' + q)
    except Exception:  # noqa: BLE001
        raw = get('https://query2.finance.yahoo.com' + q)
    d = json.loads(raw)['chart']['result'][0]
    out = {}
    for ts, c in zip(d['timestamp'], d['indicators']['quote'][0]['close']):
        if c is None:
            continue
        day = datetime.fromtimestamp(ts, TW).strftime('%Y-%m-%d')
        out[day] = c
    return out


def news():
    items = []
    seen = set()
    for q in NEWS_QUERIES:
        url = 'https://news.google.com/rss/search?' + urllib.parse.urlencode(
            {'q': q + ' when:30d', 'hl': 'zh-TW', 'gl': 'TW', 'ceid': 'TW:zh-Hant'})
        try:
            root = ET.fromstring(get(url))
        except Exception as e:  # noqa: BLE001
            print('news fail', q, e, file=sys.stderr)
            continue
        for it in root.iter('item'):
            title = (it.findtext('title') or '').strip()
            src = (it.findtext('source') or '').strip()
            if src and title.endswith(' - ' + src):
                title = title[: -len(src) - 3]
            if not title or title in seen:
                continue
            seen.add(title)
            try:
                day = parsedate_to_datetime(it.findtext('pubDate')).astimezone(TW).strftime('%Y-%m-%d')
            except Exception:  # noqa: BLE001
                continue
            link = it.findtext('link') or ''
            tags = [k for k, a in ASSETS.items() if any(w.lower() in title.lower() for w in a[4])]
            if tags:
                items.append({'day': day, 'title': title[:80], 'src': src[:20], 'link': link, 'tags': tags})
        time.sleep(1)
    return items


def main():
    data = {}
    for k, a in ASSETS.items():
        data[k] = closes(a[0])
        time.sleep(1)
    fx = closes('TWD=X')
    fx_now = fx[max(fx)]
    days = sorted(data['TSMC'])  # 以台股交易日為準
    days = days[-31:]

    def at(series, day):  # 取該日或之前最近一筆
        keys = [d for d in series if d <= day]
        return series[max(keys)] if keys else None

    rows = []
    for prev, day in zip(days, days[1:]):
        mv = {}
        for k in ASSETS:
            a, b = at(data[k], prev), at(data[k], day)
            if a and b:
                mv[k] = round((b / a - 1) * 100, 2)
        rows.append({'date': day, 'moves': mv, 'news': []})

    by_day = {}
    for n in news():
        by_day.setdefault(n['day'], []).append(n)
    trade_days = [r['date'] for r in rows]
    for r in rows:
        # 新聞日落在非交易日（週末）時，歸到下一個交易日
        pool = []
        for d, lst in by_day.items():
            nxt = next((t for t in trade_days if t >= d), None)
            if nxt == r['date']:
                pool += lst
        # 優先挑當天漲跌最大的資產相關新聞
        order = sorted(r['moves'], key=lambda k: -abs(r['moves'][k]))
        pick = []
        for k in order:
            for n in pool:
                if k in n['tags'] and n not in pick:
                    pick.append(n)
                    break
            if len(pick) >= 3:
                break
        r['news'] = [{'title': n['title'], 'src': n['src'], 'link': n['link'], 'tags': n['tags']} for n in pick]

    assets = {}
    for k, a in ASSETS.items():
        last = data[k][max(data[k])]
        price = last * (fx_now if a[2] == 'USD' else 1)
        assets[k] = {'name': a[1], 'yahoo': a[0], 'price': round(price, 2), 'yield': a[3]}

    out = {
        'updated': datetime.now(TW).strftime('%Y-%m-%d %H:%M'),
        'fx': round(fx_now, 3),
        'assets': assets,
        'days': rows[-20:],
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    os.replace(tmp, OUT)
    print('ok', out['updated'], len(out['days']), 'days', sum(len(r['news']) for r in out['days']), 'headlines')


if __name__ == '__main__':
    main()
