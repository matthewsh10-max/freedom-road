#!/usr/bin/env python3
"""建立十年的市場快報資料庫 market/history.json（只需偶爾重跑，不用每天跑）。

做法：Yahoo 抓 8 種標的近 10 年每日收盤，算出每天漲跌；
Google 新聞按月份搜尋財經頭條（after:/before:），歸到對應交易日；
只留下「當天漲跌最大的標的有新聞可以說明」的日子，遊戲開局時從中隨機抽。
"""
import json
import os
import random
import sys
import time
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta
from email.utils import parsedate_to_datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from update_market import ASSETS, NEWS_QUERIES, TW, get  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'market', 'history.json')
CACHE = os.path.join(ROOT, 'market', '.news_cache.json')
YEARS = 10
KEEP = 700


def closes5y(sym):
    q = f'/v8/finance/chart/{urllib.parse.quote(sym)}?range={YEARS}y&interval=1d'
    try:
        raw = get('https://query1.finance.yahoo.com' + q)
    except Exception:  # noqa: BLE001
        raw = get('https://query2.finance.yahoo.com' + q)
    d = json.loads(raw)['chart']['result'][0]
    return {datetime.fromtimestamp(ts, TW).strftime('%Y-%m-%d'): c
            for ts, c in zip(d['timestamp'], d['indicators']['quote'][0]['close']) if c is not None}


def month_news(q, start, end, cache):
    key = f'{q}|{start}'
    if key in cache:
        return cache[key]
    url = 'https://news.google.com/rss/search?' + urllib.parse.urlencode(
        {'q': f'{q} after:{start} before:{end}', 'hl': 'zh-TW', 'gl': 'TW', 'ceid': 'TW:zh-Hant'})
    items = []
    try:
        root = ET.fromstring(get(url))
    except Exception as e:  # noqa: BLE001
        print('news fail', q, start, e, file=sys.stderr)
        return []
    for it in root.iter('item'):
        title = (it.findtext('title') or '').strip()
        src = (it.findtext('source') or '').strip()
        if src and title.endswith(' - ' + src):
            title = title[: -len(src) - 3]
        try:
            day = parsedate_to_datetime(it.findtext('pubDate')).astimezone(TW).strftime('%Y-%m-%d')
        except Exception:  # noqa: BLE001
            continue
        tags = [k for k, a in ASSETS.items() if any(w.lower() in title.lower() for w in a[4])]
        if title and tags:
            items.append({'day': day, 'title': title[:80], 'src': src[:20], 'link': it.findtext('link') or '', 'tags': tags})
    cache[key] = items
    return items


def main():
    data = {}
    for k, a in ASSETS.items():
        data[k] = closes5y(a[0])
        print('price', k, len(data[k]), flush=True)
        time.sleep(1)
    days = sorted(data['TSMC'])

    def at(series, day):
        keys = [d for d in series if d <= day]
        return series[max(keys)] if keys else None

    rows = {}
    for prev, day in zip(days, days[1:]):
        mv = {}
        for k in ASSETS:
            a, b = at(data[k], prev), at(data[k], day)
            if a and b:
                mv[k] = round((b / a - 1) * 100, 2)
        rows[day] = mv

    cache = json.load(open(CACHE, encoding='utf-8')) if os.path.exists(CACHE) else {}
    first = date.fromisoformat(days[0]).replace(day=1)
    today = date.today()
    news = []
    m = first
    while m <= today:
        nxt = (m.replace(day=28) + timedelta(days=4)).replace(day=1)
        for q in NEWS_QUERIES:
            hit = f'{q}|{m}' in cache
            news += month_news(q, m.isoformat(), nxt.isoformat(), cache)
            if not hit:
                time.sleep(1.2)
        json.dump(cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False)
        print('news', m, len(news), flush=True)
        m = nxt

    trade = sorted(rows)
    pool = {}
    seen = set()
    for n in news:
        if n['title'] in seen:
            continue
        seen.add(n['title'])
        d = next((t for t in trade if t >= n['day']), None)
        if d:
            pool.setdefault(d, []).append(n)

    out = []
    for d in trade:
        mv = rows[d]
        if d not in pool or len(mv) < 6:
            continue
        order = sorted(mv, key=lambda k: -abs(mv[k]))
        pick = []
        for k in order[:3]:
            for n in pool[d]:
                if k in n['tags'] and n not in pick:
                    pick.append(n)
                    break
        if not pick or order[0] not in pick[0]['tags']:
            continue
        score = max(abs(mv[k]) for k in pick[0]['tags'] if k in mv)
        out.append({'date': d, 'score': score, 'moves': mv,
                    'news': [{'title': n['title'], 'src': n['src'], 'link': n['link']} for n in pick[:2]]})
    # 每年平均分配：大漲大跌的日子一定留，其他隨機抽
    by_year = {}
    for r in out:
        by_year.setdefault(r['date'][:4], []).append(r)
    per = KEEP // max(1, len(by_year))
    keep = []
    for y, lst in by_year.items():
        lst = sorted(lst, key=lambda r: -r['score'])
        rest = lst[15:]
        random.Random(int(y)).shuffle(rest)  # 每年最大的 15 天一定留，其餘隨機抽，漲跌幅才不會全是極端值
        keep += (lst[:15] + rest)[:per]
    keep.sort(key=lambda r: r['date'])
    for r in keep:
        r.pop('score')
    json.dump({'built': datetime.now(TW).strftime('%Y-%m-%d'), 'from': trade[0], 'to': trade[-1], 'days': keep},
              open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('ok', len(keep), 'days', {y: min(per, len(l)) for y, l in by_year.items()})


if __name__ == '__main__':
    main()
