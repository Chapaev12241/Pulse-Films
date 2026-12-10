"""Pulse Bridge: optional local yt-dlp resolver and same-origin streaming proxy."""
import argparse
from collections import OrderedDict
import concurrent.futures
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import platform
import re
import secrets
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from functools import partial
from http.server import ThreadingHTTPServer
from local_http import MediaHandler

ROOT = Path(__file__).resolve().parent
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
STREAMS = {}
LOCK = threading.Lock()
RESOLVE_SLOTS = threading.BoundedSemaphore(2)
DNS = {}
RESOLVED = OrderedDict()
RESOLVING = {}
STREAM_KEYS = {}


def public_url(value):
    p = urllib.parse.urlsplit(value)
    if p.scheme not in ('http', 'https') or not p.hostname or p.username or p.password or p.port not in (None, 80, 443):
        raise ValueError('Нужна обычная HTTP/HTTPS-ссылка.')
    cached = DNS.get(p.hostname)
    if not cached or cached[0] < time.time() - 60:
        addresses = [x[4][0] for x in socket.getaddrinfo(p.hostname, p.port or 443, type=socket.SOCK_STREAM)]
        if not addresses or any(not ipaddress.ip_address(a).is_global for a in addresses):
            raise ValueError('Локальные и служебные адреса не разрешены.')
        DNS[p.hostname] = (time.time(), addresses)
    return value


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        public_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = urllib.request.build_opener(SafeRedirect())


def ensure_extractor():
    configured = os.environ.get('PULSE_YTDLP')
    if configured:
        return configured
    system = platform.system()
    name = 'yt-dlp.exe' if system == 'Windows' else 'yt-dlp_macos' if system == 'Darwin' else 'yt-dlp_linux'
    target = ROOT / 'bin' / name
    if target.is_file():
        return str(target)
    target.parent.mkdir(exist_ok=True)
    print('Installing official yt-dlp release (verified SHA-256)...', flush=True)
    base = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/'
    sums = urllib.request.urlopen(base + 'SHA2-256SUMS', timeout=60).read().decode()
    expected = next((line.split()[0] for line in sums.splitlines() if line.split()[-1].lstrip('*') == name), None)
    if not expected:
        raise RuntimeError('Official checksum is missing for ' + name)
    data = urllib.request.urlopen(base + name, timeout=180).read()
    if hashlib.sha256(data).hexdigest() != expected:
        raise RuntimeError('yt-dlp checksum mismatch; installation stopped')
    temp = target.with_suffix('.download')
    temp.write_bytes(data)
    temp.chmod(0o755)
    temp.replace(target)
    return str(target)


def stream_url(url, headers):
    # Tokens only reference extractor-provided URLs, never arbitrary client input.
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ('http', 'https') or not parsed.hostname:
        raise ValueError('Источник вернул неподдерживаемый URL.')
    now = time.time()
    cache_key = (url, tuple(sorted(headers.items())))
    with LOCK:
        previous = STREAM_KEYS.get(cache_key)
        if previous and STREAMS.get(previous, {}).get('expires', 0) > now + 300:
            return '/api/stream?t=' + previous
        token = secrets.token_urlsafe(24)
        if len(STREAMS) > 40000:
            for k, v in list(STREAMS.items()):
                if v['expires'] < now:
                    STREAMS.pop(k, None)
        if len(STREAMS) > 50000:
            raise ValueError('Слишком много открытых потоков. Перезапусти Pulse Bridge.')
        STREAMS[token] = {'url': url, 'headers': headers, 'expires': now + 8 * 3600}
        STREAM_KEYS[cache_key] = token
        if len(STREAM_KEYS) > 50000:
            STREAM_KEYS.clear()
    return '/api/stream?t=' + token


def rutube_search(query, page=1):
    url = 'https://rutube.ru/api/search/video/?' + urllib.parse.urlencode({'query': str(query)[:200], 'page': str(page), 'limit': '100'})
    for attempt in range(3):
        try:
            with OPENER.open(urllib.request.Request(url, headers={'User-Agent': UA, 'Referer': 'https://rutube.ru/', 'Accept': 'application/json'}), timeout=8) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code not in (408, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524) or attempt == 2:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(.25 * (attempt + 1))


def resolve(url):
    # Reuse extraction and collapse concurrent requests for the same title.
    public_url(url)
    with LOCK:
        cached = RESOLVED.get(url)
        if cached and cached[0] > time.time():
            RESOLVED.move_to_end(url)
            return dict(cached[1])
        pending = RESOLVING.get(url)
        owner = pending is None
        if owner:
            pending = concurrent.futures.Future()
            RESOLVING[url] = pending
    if not owner:
        return dict(pending.result(timeout=105))
    try:
        result = resolve_uncached(url)
        with LOCK:
            RESOLVED[url] = (time.time() + 300, dict(result))
            while len(RESOLVED) > 100:
                RESOLVED.popitem(last=False)
        pending.set_result(result)
        return dict(result)
    except Exception as error:
        pending.set_exception(error)
        raise
    finally:
        with LOCK:
            RESOLVING.pop(url, None)


def resolve_known_source(url):
    parsed = urllib.parse.urlsplit(url)
    host = parsed.hostname.lower()
    headers = {'User-Agent': UA}
    if host in ('rutube.ru', 'www.rutube.ru'):
        match = re.search(r'/(?:video|shorts|play/embed)/([a-f0-9]{32})', parsed.path, re.I)
        if not match:
            return None
        headers['Referer'] = 'https://rutube.ru/'
        request = urllib.request.Request('https://rutube.ru/api/play/options/' + match[1] + '/?format=json&no_404=true', headers=headers)
        with OPENER.open(request, timeout=8) as response:
            info = json.load(response)
        if info.get('drm_token'):
            return None
        media = next((v for v in info.get('video_balancer', {}).values() if isinstance(v, str) and '.m3u8' in v), None)
        if not media:
            return None
        result = {'title': info.get('title', 'Видео'), 'thumbnail': info.get('thumbnail_url'), 'duration': (info.get('duration') or 0) / 1000, 'provider': 'rutube'}
    elif host in ('vkvideo.ru', 'www.vkvideo.ru', 'vk.com', 'www.vk.com', 'vk.ru', 'www.vk.ru', 'm.vk.com'):
        match = re.search(r'video(-?\d+_\d+)', parsed.path + '?' + urllib.parse.unquote(parsed.query))
        if not match:
            return None
        headers.update({'Referer': 'https://vk.com/', 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded'})
        request = urllib.request.Request('https://vk.com/al_video.php', data=urllib.parse.urlencode({'act': 'show', 'video': match[1], 'al': '1'}).encode(), headers=headers)
        with OPENER.open(request, timeout=8) as response:
            info = json.loads(response.read(6000000).decode(response.headers.get_content_charset() or 'utf-8', 'replace').removeprefix('<!>'))
        if info.get('payload', [1])[0] != 0:
            return None
        data = info['payload'][1][-1]
        video = data['player']['params'][0]
        if video.get('drm') or video.get('drm_key'):
            return None
        media = video.get('hls_streams') or video.get('hls_fmp4') or video.get('hls')
        if not media:
            return None
        result = {'title': data.get('mvData', {}).get('title') or video.get('md_title') or 'Видео', 'thumbnail': video.get('jpg') or video.get('jpg_big'), 'duration': video.get('duration'), 'provider': 'vk'}
        headers = {'User-Agent': UA, 'Referer': 'https://vk.com/'}
    else:
        return None
    public_url(media)
    with OPENER.open(urllib.request.Request(media, headers=headers), timeout=8) as response:
        playlist = response.read(2500000).decode('utf-8-sig')
    if not playlist.lstrip().startswith('#EXTM3U'):
        return None
    qualities = sorted({int(x) for x in re.findall(r'RESOLUTION=\d+x(\d+)', playlist)}, reverse=True)
    audios = []
    for line in playlist.splitlines():
        if line.startswith('#EXT-X-MEDIA:') and 'TYPE=AUDIO' in line:
            name = re.search(r'NAME="([^"]+)"', line)
            if name and name[1] not in audios:
                audios.append(name[1])
    return {**result, 'qualities': qualities, 'audioTracks': audios or ['Основная'], 'bridgeResolved': True, 'kind': 'hls', 'url': stream_url(media, headers), 'proxied': True}


def resolve_uncached(url):
    public_url(url)
    try:
        quick = resolve_known_source(url)
        if quick:
            return quick
    except (ValueError, KeyError, IndexError, TypeError, OSError):
        pass
    if not RESOLVE_SLOTS.acquire(blocking=False):
        raise ValueError('Уже разбираются две ссылки. Подожди немного.')
    try:
        command = [ensure_extractor(), '--ignore-config', '--no-playlist', '--no-warnings', '--skip-download', '--dump-single-json', '--socket-timeout', '15', '--retries', '1', '--', url]
        process = subprocess.run(command, capture_output=True, timeout=100, check=False)
        if process.returncode:
            error = process.stderr.decode('utf-8', 'replace').strip()
            raise ValueError(error[-700:] or 'yt-dlp не смог разобрать эту ссылку.')
        if len(process.stdout) > 30 * 1024 * 1024:
            raise ValueError('Ответ источника слишком большой.')
        info = json.loads(process.stdout)
        formats = [f for f in info.get('formats', []) if f.get('url') and not f.get('has_drm') and f.get('vcodec') != 'none' and f.get('acodec') != 'none' and f.get('protocol', '').startswith(('http', 'm3u8'))]
        if not formats and info.get('url') and not info.get('has_drm'):
            formats = [info]
        if not formats:
            raise ValueError('Нет совместимого потока со звуком без DRM. Этот формат пока не поддерживается.')
        def score(f):
            return (int('m3u8' in f.get('protocol', '')), int(f.get('ext') == 'mp4'), int((f.get('height') or 0) <= 2160), f.get('height') or 0, f.get('tbr') or 0)
        selected = max(formats, key=score)
        is_hls = 'm3u8' in selected.get('protocol', '') or '.m3u8' in selected['url']
        media = selected.get('manifest_url') if is_hls else None
        media = next((f.get('manifest_url') for f in info.get('formats', []) if 'hls_streams' in f.get('format_id', '') and f.get('manifest_url') and not f.get('has_drm')), None) or media or selected['url']
        headers = {'User-Agent': UA, **info.get('http_headers', {}), **selected.get('http_headers', {})}
        public_url(media)
        qualities = sorted({int(f.get('height') or 0) for f in info.get('formats', []) if f.get('vcodec') != 'none' and f.get('height')}, reverse=True)
        audio_tracks = []
        if is_hls:
            try:
                playlist = OPENER.open(urllib.request.Request(media, headers=headers), timeout=20).read(2500000).decode('utf-8-sig')
                for line in playlist.splitlines():
                    if line.startswith('#EXT-X-MEDIA:') and 'TYPE=AUDIO' in line:
                        name = re.search(r'NAME="([^"]+)"', line)
                        if name and name.group(1) not in audio_tracks:
                            audio_tracks.append(name.group(1))
            except Exception:
                pass
        return {'qualities': qualities, 'audioTracks': audio_tracks or ['Основная'], 'bridgeResolved': True, 'title': info.get('title', 'Видео'), 'description': (info.get('description') or '')[:1500], 'thumbnail': info.get('thumbnail'), 'duration': info.get('duration'), 'provider': info.get('extractor_key') or info.get('extractor', 'yt-dlp'), 'kind': 'hls' if is_hls else 'direct', 'url': stream_url(media, headers), 'proxied': True}
    finally:
        RESOLVE_SLOTS.release()


class BridgeHandler(MediaHandler):
    def proxy_regional_site(self):
        if not self.path.startswith('/pulse-site/'):
            return False
        import http.client
        connection = http.client.HTTPConnection('127.0.0.1', 18882, timeout=60)
        forwarded = {k: v for k, v in self.headers.items() if k.lower() in {'accept', 'accept-language', 'content-type', 'cookie', 'authorization', 'range', 'if-range', 'origin'}}
        count = int(self.headers.get('Content-Length', '0'))
        if count > 1000000:
            self.send_error(413)
            return True
        body = self.rfile.read(count) if count else None
        try:
            connection.request(self.command, self.path[len('/pulse-site'):], body=body, headers=forwarded)
            response = connection.getresponse()
            self.send_response(response.status)
            for k, v in response.getheaders():
                if k.lower() not in {'connection', 'transfer-encoding', 'server', 'date'}:
                    self.send_header(k, v)
            self.send_header('Connection', 'close')
            self.end_headers()
            self.close_connection = True
            if self.command != 'HEAD':
                while True:
                    chunk = response.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            connection.close()
        return True

    protocol_version = 'HTTP/1.1'

    def authorize_api(self):
        host = self.headers.get('Host', '').split(':')[0]
        remote = host not in ('127.0.0.1', 'localhost') or bool(self.headers.get('CF-Ray'))
        if remote:
            token = os.environ.get('PULSE_API_TOKEN', '')
            if not token or not secrets.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + token):
                self.send_error(403, 'Access denied')
                return False
        return True

    def cors(self):
        origin = self.headers.get('Origin', '')
        own = 'http://' + self.headers.get('Host', '')
        allowed = {own, 'http://127.0.0.1:8765', 'http://localhost:8765', 'https://pulse-films-mb-20261207.desyatnichenkoiosyf2.chatgpt.site', os.environ.get('PULSE_ALLOWED_ORIGIN', '')}
        if origin and origin not in allowed:
            raise ValueError('Этот сайт не может использовать локальный Pulse Bridge.')
        return {'Access-Control-Allow-Origin': origin or own, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Range, Authorization', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges'}

    def json_response(self, value, status=200):
        data = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        for k, v in self.cors().items():
            self.send_header(k, v)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        try:
            headers = self.cors()
        except ValueError:
            self.send_error(403)
            return
        self.send_response(204)
        for k, v in headers.items():
            self.send_header(k, v)
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_HEAD(self):
        if self.proxy_regional_site():
            return
        super().do_HEAD()

    def do_POST(self):
        if self.proxy_regional_site():
            return
        if not self.authorize_api():
            return
        try:
            self.cors()
            if urllib.parse.urlsplit(self.path).path != '/api/resolve':
                self.json_response({'error': 'Неизвестный метод.'}, 404)
                return
            count = int(self.headers.get('Content-Length', 0))
            if not 0 < count <= 8000:
                raise ValueError('Неверный размер запроса.')
            value = json.loads(self.rfile.read(count))
            self.json_response(resolve(str(value.get('url', ''))))
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as error:
            try:
                self.json_response({'error': str(error)}, 422)
            except ValueError:
                self.send_error(403)

    def do_GET(self):
        if self.proxy_regional_site():
            return
        p = urllib.parse.urlsplit(self.path)
        if p.path.startswith('/api/') and not self.authorize_api():
            return
        if p.path == '/api/source-search':
            try:
                query = urllib.parse.parse_qs(p.query)
                self.json_response(rutube_search(query.get('q', [''])[0], min(10, max(1, int(query.get('page', ['1'])[0])))))
            except Exception as error:
                self.json_response({'error': str(error)}, 422)
            return
        if p.path == '/api/health':
            self.json_response({'ok': True, 'engine': 'Pulse Bridge / yt-dlp'})
            return
        if p.path != '/api/stream':
            super().do_GET()
            return
        started = False
        try:
            headers = self.cors()
            token = urllib.parse.parse_qs(p.query).get('t', [''])[0]
            with LOCK:
                source = STREAMS.get(token)
            if not source or source['expires'] < time.time():
                raise ValueError('Ссылка потока истекла. Открой видео заново.')
            url = public_url(source['url'])
            request_headers = dict(source['headers'])
            if self.headers.get('Range'):
                request_headers['Range'] = self.headers['Range']
            response = OPENER.open(urllib.request.Request(url, headers=request_headers), timeout=30)
            content_type = response.headers.get('Content-Type', '')
            if 'mpegurl' in content_type or '.m3u8' in urllib.parse.urlsplit(url).path:
                body = response.read(2500001)
                if len(body) > 2500000:
                    raise ValueError('Плейлист слишком большой.')
                playlist = body.decode('utf-8-sig')
                quality = urllib.parse.parse_qs(p.query).get('quality', [''])[0]
                if quality.isdigit() and '#EXT-X-STREAM-INF:' in playlist:
                    original_lines = playlist.splitlines()
                    filtered = []
                    i = 0
                    while i < len(original_lines):
                        line = original_lines[i]
                        if line.startswith('#EXT-X-STREAM-INF:'):
                            height = re.search(r'RESOLUTION=\d+x(\d+)', line)
                            pair = [line]
                            i += 1
                            while i < len(original_lines):
                                pair.append(original_lines[i])
                                if original_lines[i] and not original_lines[i].startswith('#'):
                                    break
                                i += 1
                            if height and height.group(1) == quality:
                                filtered.extend(pair)
                        else:
                            filtered.append(line)
                        i += 1
                    playlist = '\n'.join(filtered)
                if not playlist.lstrip().startswith('#EXTM3U'):
                    raise ValueError('Источник не вернул HLS-плейлист.')
                def wrap(value):
                    return stream_url(urllib.parse.urljoin(response.url, value), source['headers'])
                lines = []
                for line in playlist.splitlines():
                    if line and not line.startswith('#'):
                        line = wrap(line.strip())
                    else:
                        line = re.sub(r'URI="([^"]+)"', lambda m: 'URI="' + wrap(m[1]) + '"', line)
                    lines.append(line)
                body = '\n'.join(lines).encode()
                self.send_response(200)
                started = True
                self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                self.send_header('Content-Length', str(len(body)))
                for k, v in headers.items():
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_response(response.status)
                started = True
                self.send_header('Content-Type', content_type or 'application/octet-stream')
                for k in ('Content-Length', 'Content-Range', 'Accept-Ranges'):
                    if response.headers.get(k):
                        self.send_header(k, response.headers[k])
                for k, v in headers.items():
                    self.send_header(k, v)
                if not response.headers.get('Content-Length'):
                    self.send_header('Connection', 'close')
                    self.close_connection = True
                self.end_headers()
                while True:
                    data = response.read(65536)
                    if not data:
                        break
                    self.wfile.write(data)
            response.close()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as error:
            if started:
                self.close_connection = True
                return
            try:
                self.json_response({'error': str(error)}, 422)
            except (OSError, ValueError):
                self.close_connection = True


def run():
    parser = argparse.ArgumentParser(description='Pulse Films + Pulse Bridge')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), partial(BridgeHandler, directory=str(ROOT / 'web')))
    url = f'http://127.0.0.1:{args.port}/'
    print('Pulse Films / Bridge: ' + url, flush=True)
    print('Metadata and streams are resolved when a link is opened. Ctrl+C to stop.', flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == '__main__':
    run()
