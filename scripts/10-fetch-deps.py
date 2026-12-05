# -*- coding: utf-8 -*-
"""
Lume dependency fetcher.

Chromium's gclient uses the git wire protocol, which is blocked on this network.
This script instead pulls each DEPS entry as a tarball:
  * GitHub-mirrored repos -> https://hk.gh-proxy.com/https://github.com/<repo>/archive/<sha>.tar.gz
  * everything else        -> https://<host>/<path>/+archive/<sha>.tar.gz (gitiles)

Usage:
  python 10-fetch-deps.py                # fetch everything not already present
  python 10-fetch-deps.py --only icu     # only deps whose path contains "icu"
  python 10-fetch-deps.py --workers 8
"""
import argparse
import json
import os
import shutil
import ssl
import sys
import tarfile
import threading
import time
import urllib.error
import urllib.request

ROOT = r'D:\chromium_work'
SRC = os.path.join(ROOT, 'src')
CACHE = os.path.join(ROOT, 'cache', 'tarballs')
LOG = os.path.join(ROOT, 'cache', 'fetch-deps.log')
DEPS_JSON = os.path.join(ROOT, 'cache', 'deps-win.json')
PROXY = 'https://hk.gh-proxy.com/'

# Non-GitHub-origin repos that do have a working GitHub mirror (verified by probe).
EXPLICIT_GH = {
    'https://chromium.googlesource.com/angle/angle.git': 'google/angle',
    'https://skia.googlesource.com/skia.git': 'google/skia',
    'https://quiche.googlesource.com/quiche.git': 'google/quiche',
    'https://dawn.googlesource.com/dawn.git': 'google/dawn',
    'https://boringssl.googlesource.com/boringssl.git': 'google/boringssl',
    'https://pdfium.googlesource.com/pdfium.git': 'chromium/pdfium',
    'https://swiftshader.googlesource.com/SwiftShader.git': 'google/swiftshader',
    'https://chromium.googlesource.com/external/leveldb.git': 'google/leveldb',
    'https://chromium.googlesource.com/external/libaddressinput.git': 'google/libaddressinput',
    'https://chromium.googlesource.com/external/libphonenumber.git': 'google/libphonenumber',
    'https://chromium.googlesource.com/external/khronosgroup/webgl.git': 'KhronosGroup/WebGL',
    'https://chromium.googlesource.com/external/colorama.git': 'tartley/colorama',
    'https://chromium.googlesource.com/openscreen': 'chromium/openscreen',
    'https://chromium.googlesource.com/breakpad/breakpad.git': 'google/breakpad',
    'https://chromium.googlesource.com/devtools/devtools-frontend': 'ChromeDevTools/devtools-frontend',
    'https://chromium.googlesource.com/v8/v8.git': 'v8/v8',
    'https://chromium.googlesource.com/chromium/tools/depot_tools.git': 'chromium/depot_tools',
}

# Not needed for a Windows release build, or not fetchable through the mirrors.
SKIP = (
    'src/docs/website',
    'src/agents/shared',
    'src/third_party/crossbench',
    'src/chrome/test/data/perf/',
    'src/testing/libfuzzer',
    'src/third_party/libFuzzer',
    'src/third_party/compiler-rt',
    'src/third_party/libc++/',
    'src/third_party/libc++abi',
    'src/third_party/libunwind',
    'src/third_party/llvm-libc',
    'src/third_party/clang-format',
    'src/third_party/cros-components',
    'src/third_party/libva-fake-driver',
    'src/third_party/cast_core',
    'src/third_party/dav2d',
    'src/third_party/libpfm4',
    'src/third_party/openh264rs',
    'src/third_party/fuzztest',
    'src/third_party/libprotobuf-mutator',
    'src/third_party/domato',
    'src/third_party/oak',
    'src/third_party/tflite',
    'src/third_party/litert',
    'src/third_party/ml_drift',
    'src/third_party/federated_compute',
    'src/third_party/gemmlowp',
    'src/third_party/ruy',
    'src/third_party/XNNPACK',
    'src/third_party/cpuinfo',
    'src/third_party/pthreadpool',
    'src/third_party/fp16',
    'src/third_party/fxdiv',
    'src/third_party/neon_2_sse',
    'src/third_party/highway',
    'src/third_party/vulkan',
    'src/third_party/depot_tools',
    'src/media/cdm/api',
    'src/third_party/search_engines_data',
    'src/third_party/webrtc',
    'src/third_party/catapult',
)

CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

_lock = threading.Lock()


def log(msg):
    line = '[%s] %s' % (time.strftime('%H:%M:%S'), msg)
    with _lock:
        print(line, flush=True)
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(line + '\n')


def github_repo(repo):
    if repo in EXPLICIT_GH:
        return EXPLICIT_GH[repo]
    prefix = 'https://chromium.googlesource.com/external/github.com/'
    if repo.startswith(prefix):
        rest = repo[len(prefix):].rstrip('/')
        if rest.endswith('.git'):
            rest = rest[:-4]
        # Sub-directory "repos" of llvm-project are not real standalone mirrors.
        if rest.startswith('llvm/llvm-project/'):
            return None
        return rest
    return None


def already(path):
    return os.path.isdir(path) and any(os.scandir(path))


def download(url, dest, timeout=90):
    part = dest + '.part'
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'curl/8.5.0'})
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r, open(part, 'wb') as f:
                while True:
                    chunk = r.read(1024 * 256)
                    if not chunk:
                        break
                    f.write(chunk)
            if os.path.getsize(part) == 0:
                raise IOError('empty response')
            os.replace(part, dest)
            return
        except Exception:
            try:
                os.remove(part)
            except OSError:
                pass
            if attempt == 2:
                raise
            time.sleep(3)


def extract(tgz, target, strip):
    os.makedirs(target, exist_ok=True)
    with tarfile.open(tgz, 'r:gz') as tf:
        members = []
        for m in tf.getmembers():
            parts = m.name.split('/', 1)
            if strip and len(parts) < 2:
                continue
            if strip:
                m.name = parts[1]
            members.append(m)
        tf.extractall(target, members=members, filter='data')


def safe_name(path):
    return path.replace('/', '_').replace('\\', '_')


def fetch_one(dep):
    path = dep['path']
    target = os.path.join(SRC, path.replace('src/', '', 1))
    if already(target):
        return ('skip', path, 0)
    repo = dep['repo'].replace('{chromium_git}', 'https://chromium.googlesource.com')
    rev = dep['rev']
    if not rev:
        return ('fail', path + ' (no revision)', 0)

    gh = github_repo(repo)
    t0 = time.time()
    name = safe_name(path)
    if gh:
        url = PROXY + 'https://github.com/%s/archive/%s.tar.gz' % (gh, rev)
        strip = 1
        tgz = os.path.join(CACHE, name + '.github.tgz')
    else:
        url = '%s/+archive/%s.tar.gz' % (repo.rstrip('/'), rev)
        strip = 0
        tgz = os.path.join(CACHE, name + '.gitiles.tgz')

    if not os.path.exists(tgz) or os.path.getsize(tgz) == 0:
        try:
            download(url, tgz)
        except Exception as e:
            if gh:
                # GitHub mirror does not have this commit: fall back to gitiles.
                url = '%s/+archive/%s.tar.gz' % (repo.rstrip('/'), rev)
                strip = 0
                tgz = os.path.join(CACHE, name + '.gitiles.tgz')
                try:
                    download(url, tgz)
                except Exception as e2:
                    return ('fail', '%s (%s: %s | %s)' % (path, url, e, e2), 0)
            else:
                return ('fail', '%s (%s: %s)' % (path, url, e), 0)
    try:
        extract(tgz, target, strip)
    except Exception as e:
        return ('fail', '%s (extract: %s)' % (path, e), 0)
    dt = time.time() - t0
    mb = os.path.getsize(tgz) / 1024.0 / 1024.0
    return ('ok', '%s [%.1fMB in %.0fs]' % (path, mb, dt), mb)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default=None)
    ap.add_argument('--workers', type=int, default=8)
    ap.add_argument('--include-skipped', action='store_true')
    args = ap.parse_args()

    os.makedirs(CACHE, exist_ok=True)
    deps = json.load(open(DEPS_JSON, encoding='utf-8'))
    tasks = []
    for d in deps:
        if d['os'] not in ('all', 'win'):
            continue
        if args.only and args.only not in d['path']:
            continue
        if not args.include_skipped and any(s in d['path'] for s in SKIP):
            continue
        tasks.append(d)

    log('tasks: %d (workers=%d)' % (len(tasks), args.workers))
    from concurrent.futures import ThreadPoolExecutor, as_completed
    ok = fail = skip = 0
    fails = []
    total_mb = 0.0
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(fetch_one, t): t for t in tasks}
        for fut in as_completed(futs):
            status, info, mb = fut.result()
            if status == 'ok':
                ok += 1
                total_mb += mb
                log('OK   ' + info)
            elif status == 'skip':
                skip += 1
            else:
                fail += 1
                fails.append(info)
                log('FAIL ' + info)
    log('done: ok=%d skip=%d fail=%d total=%.1fMB' % (ok, skip, fail, total_mb))
    if fails:
        log('--- failures ---')
        for f in fails:
            log('  ' + f)
    return 0 if not fails else 1


if __name__ == '__main__':
    sys.exit(main())
