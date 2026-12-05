# -*- coding: utf-8 -*-
"""Probe whether Chromium deps (that lack an obvious GitHub origin) exist on GitHub
mirrors, via the hk.gh-proxy accelerator. Prints a mapping decision per dep."""
import json
import ssl
import urllib.request

PROXY = 'https://hk.gh-proxy.com/'

# dep path -> candidate GitHub repo + subdir (None = whole repo)
CANDIDATES = {
    'src/third_party/icu': [('unicode-org/icu', None), ('chromium/icu', None)],
    'src/third_party/ffmpeg': [('FFmpeg/FFmpeg', None), ('chromium/ffmpeg', None)],
    'src/third_party/libjpeg_turbo': [('libjpeg-turbo/libjpeg-turbo', None), ('chromium/libjpeg_turbo', None)],
    'src/third_party/flac': [('xiph/flac', None), ('chromium/flac', None)],
    'src/third_party/libsrtp': [('cisco/libsrtp', None), ('chromium/libsrtp', None)],
    'src/third_party/nasm': [('netwide-assembler/nasm', None), ('chromium/nasm', None)],
    'src/third_party/sqlite/src': [('sqlite/sqlite', None), ('chromium/sqlite', None)],
    'src/third_party/hunspell_dictionaries': [('hunspell/hunspell-dictionaries', None), ('chromium/hunspell_dictionaries', None)],
    'src/third_party/libgav1/src': [('videolan/libgav1', None), ('chromium/libgav1', None)],
    'src/third_party/libaom/source/libaom': [('AOMediaCodec/libaom', None), ('chromium/libaom', None)],
    'src/third_party/swiftshader': [('google/swiftshader', None)],
    'src/third_party/leveldatabase/src': [('google/leveldb', None)],
    'src/third_party/libaddressinput/src': [('google/libaddressinput', None)],
    'src/third_party/libphonenumber/src': [('google/libphonenumber', None)],
    'src/third_party/smhasher/src': [('rurban/smhasher', None), ('chromium/smhasher', None)],
    'src/third_party/webgl/src': [('KhronosGroup/WebGL', None)],
    'src/third_party/colorama/src': [('tartley/colorama', None)],
    'src/media/cdm/api': [('chromium/cdm', None), ('google/cdm', None)],
    'src/third_party/openscreen/src': [('chromium/openscreen', None), ('google/openscreen', None)],
    'src/third_party/cast_core/public/src': [('chromium/cast_core', None), ('google/cast_core', None)],
    'src/third_party/search_engines_data/resources': [('chromium/search_engines_data', None)],
    'src/third_party/libwebm/source': [('webmproject/libwebm', None)],
    'src/third_party/libvpx/source/libvpx': [('webmproject/libvpx', None)],
    'src/third_party/libwebp/src': [('webmproject/libwebp', None)],
    'src/third_party/libyuv': [('libyuv/libyuv', None)],
    'src/third_party/wuffs/src': [('google/wuffs', None)],
    'src/third_party/webrtc': [('webrtc-sdk/webrtc', None), ('webrtc-mirror/webrtc', None)],
    'src/third_party/perfetto': [('google/perfetto', None)],
    'src/third_party/breakpad/breakpad': [('google/breakpad', None)],
    'src/third_party/catapult': [('catapult-project/catapult', None)],
    'src/third_party/devtools-frontend/src': [('ChromeDevTools/devtools-frontend', None)],
    'src/third_party/freetype/src': [('freetype/freetype', None)],
    'src/third_party/harfbuzz/src': [('harfbuzz/harfbuzz', None)],
    'src/third_party/zstd/src': [('facebook/zstd', None)],
    'src/third_party/snappy/src': [('google/snappy', None)],
    'src/third_party/re2/src': [('google/re2', None)],
    'src/third_party/googletest/src': [('google/googletest', None)],
    'src/third_party/jsoncpp/src': [('open-source-parsers/jsoncpp', None)],
    'src/third_party/nlohmann_json/src': [('nlohmann/json', None)],
    'src/third_party/expat/src': [('libexpat/libexpat', None)],
    'src/third_party/openscreen/src': [('chromium/openscreen', None)],
    'src/third_party/openh264/src': [('cisco/openh264', None)],
    'src/third_party/ots/src': [('khaledhosny/ots', None)],
    'src/third_party/webgpu-cts/src': [('gpuweb/cts', None)],
    'src/v8': [('v8/v8', None)],
}

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE


def probe(url):
    req = urllib.request.Request(url, headers={'Range': 'bytes=0-0', 'User-Agent': 'curl/8'})
    try:
        with urllib.request.urlopen(req, timeout=20, context=ctx) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception as e:
        return 'ERR:%s' % type(e).__name__


deps = {x['path']: x for x in json.load(open(r'D:\chromium_work\cache\deps-win.json', encoding='utf-8'))}
for path, cands in CANDIDATES.items():
    dep = deps.get(path)
    if not dep:
        print('MISSING-DEP %s' % path)
        continue
    sha = dep['rev']
    result = None
    for repo, sub in cands:
        url = PROXY + 'https://github.com/%s/archive/%s.tar.gz' % (repo, sha)
        code = probe(url)
        print('%-45s %-40s -> %s' % (path, repo, code))
        if code == 200:
            result = repo
            break
    print('  DECISION %s => %s' % (path, result))
