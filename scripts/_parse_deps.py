# -*- coding: utf-8 -*-
"""Evaluate Chromium DEPS and dump the dependency list for a Windows checkout."""
import json
import os
import sys

DEPS_PATH = sys.argv[1] if len(sys.argv) > 1 else r'D:\chromium_work\src\DEPS'
OUT = sys.argv[2] if len(sys.argv) > 2 else r'D:\chromium_work\cache\deps-win.json'


class V(object):
    def __init__(self, name):
        self.name = name

    def __str__(self):
        return '${%s}' % self.name

    def __radd__(self, other):
        return str(other) + str(self)

    def __add__(self, other):
        return str(self) + str(other)


def Var(name):
    return V(name)


def Str(s):
    return s


g = {
    'Var': Var,
    'Str': Str,
    'True': True,
    'False': False,
    '__file__': DEPS_PATH,
    'File': lambda path, *a, **k: '',
    'From': lambda *a, **k: '',
    'To': lambda *a, **k: '',
    'Checkout': lambda *a, **k: '',
}

src = open(DEPS_PATH, 'r', encoding='utf-8').read()
exec(compile(src, DEPS_PATH, 'exec'), g)

vars_map = g.get('vars', {})
# Normalise all values to plain strings.
vars_plain = {}
for k, v in vars_map.items():
    vars_plain[k] = str(v)


def resolve(value):
    if not isinstance(value, str):
        return value
    for _ in range(8):
        before = value
        for k, v in vars_plain.items():
            value = value.replace('${%s}' % k, v)
        if value == before:
            break
    return value


def is_true(cond):
    if cond is None:
        return True
    s = resolve(str(cond)).strip()
    return s.lower() in ('true', '1')


results = []


def collect(deps, os_name):
    for path, spec in deps.items():
        if isinstance(spec, dict):
            cond = spec.get('condition')
            if not is_true(cond):
                continue
            dep_type = spec.get('dep_type', 'git')
            if dep_type != 'git':
                continue
            url = resolve(str(spec.get('url', '')))
        else:
            url = resolve(str(spec))
            dep_type = 'git'
        if not url:
            continue
        if '@' in url:
            repo, rev = url.rsplit('@', 1)
        else:
            repo, rev = url, ''
        results.append({
            'path': resolve(path),
            'os': os_name,
            'repo': repo,
            'rev': rev,
        })


collect(g.get('deps', {}), 'all')
for os_name, deps in (g.get('deps_os', {}) or {}).items():
    if isinstance(deps, dict):
        collect(deps, os_name)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(results, f, ensure_ascii=False, indent=1)
print('total deps:', len(results))
for r in results:
    if r['os'] in ('all', 'win'):
        print(r['os'], r['path'], r['repo'], r['rev'])
