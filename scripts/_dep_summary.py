# -*- coding: utf-8 -*-
import json
import collections
import urllib.parse

d = json.load(open(r'D:\chromium_work\cache\deps-win.json', encoding='utf-8'))
win = [x for x in d if x['os'] in ('all', 'win')]
print('total win deps:', len(win))
c = collections.Counter(urllib.parse.urlparse(x['repo']).netloc for x in win)
for k, v in c.most_common():
    print('%3d  %s' % (v, k))
print('---- repos ----')
for x in sorted(win, key=lambda y: y['path']):
    print('%-55s %s  %s' % (x['path'], x['repo'], x['rev'][:12]))
