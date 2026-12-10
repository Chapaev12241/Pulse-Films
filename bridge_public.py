# -*- coding: utf-8 -*-
"""Run Pulse Bridge on this Mac and reconnect its protected HTTPS tunnel."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import getpass
import json
import os
import re
import subprocess
import threading
import time
import urllib.request
from pulse_bridge import BridgeHandler, ROOT

SITE = 'https://pulse-films-mb-20261207.desyatnichenkoiosyf2.chatgpt.site'

def get_token():
    value = os.environ.get('PULSE_API_TOKEN')
    if value:
        return value
    result = subprocess.run(['/usr/bin/security', 'find-generic-password', '-a', 'PulseFilms', '-s', 'PulseFilmsBridgeToken', '-w'], capture_output=True)
    if result.returncode == 0 and result.stdout.strip():
        return result.stdout.decode().strip()
    return getpass.getpass('Pulse Bridge token: ')

def register(origin, token):
    request = urllib.request.Request(SITE + '/api/bridge/register', data=json.dumps({'origin': origin}).encode(), headers={'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token, 'X-Pulse-Bridge-Key': token})
    with urllib.request.urlopen(request, timeout=30) as response:
        data = json.load(response)
    if not data.get('ok'):
        raise RuntimeError('Site did not accept the connection')

REGIONAL = 'https://pulse-films-arisha-ftrr-ekzj.onreza.app'
regional_origin = ''

def regional_register(origin):
    keyfile = ROOT / '.regional-key'
    if not keyfile.exists():
        return
    request = urllib.request.Request(REGIONAL + '/internal/relay', data=json.dumps({'origin': origin}).encode(), headers={'Content-Type': 'application/json', 'X-Pulse-Relay-Key': keyfile.read_text().strip(), 'User-Agent': 'PulseFilmsBridge/1.0'})
    with urllib.request.urlopen(request, timeout=20) as response:
        if response.status != 200:
            raise RuntimeError('Regional registration failed')

def regional_heartbeat():
    while True:
        if regional_origin:
            try:
                regional_register(regional_origin)
            except Exception:
                pass
        time.sleep(45)


def main():
    global regional_origin
    threading.Thread(target=regional_heartbeat, daemon=True).start()
    token = get_token()
    os.environ['PULSE_API_TOKEN'] = token
    server = ThreadingHTTPServer(('127.0.0.1', 8767), partial(BridgeHandler, directory=str(ROOT / 'web')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    known_hosts = str(ROOT / '.bridge-known-hosts')
    command = ['ssh', '-T', '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'UserKnownHostsFile=' + known_hosts, '-o', 'IdentityAgent=none', '-o', 'IdentitiesOnly=yes', '-i', '/dev/null', '-p', '443', '-R', '0:127.0.0.1:8767', 'free.pinggy.io']
    child = None
    try:
        while True:
            print('Connecting Pulse Films to this Mac...', flush=True)
            child = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
            previous = ''
            for line in child.stdout:
                match = re.search(r'https://([a-z0-9.-]+\.run\.pinggy-free\.link)', line)
                if not match:
                    continue
                origin = match.group(0)
                if origin == previous:
                    continue
                previous = origin
                for attempt in range(3):
                    try:
                        register(origin, token)
                        regional_origin = origin
                        try:
                            regional_register(origin)
                        except Exception:
                            pass
                        (ROOT / '.bridge-origin').write_text(origin)
                        print('Pulse Bridge online. Keep this window open while watching.', flush=True)
                        print(SITE, flush=True)
                        print('Bridge endpoint: ' + origin, flush=True)
                        break
                    except Exception as error:
                        print('Registration status: '+str(getattr(error,'code',type(error).__name__)),flush=True)
                        if attempt == 2:
                            print('Connection could not be registered. Reconnecting...', flush=True)
                            child.terminate()
                        else:
                            time.sleep(3)
            child.wait()
            time.sleep(3)
    except KeyboardInterrupt:
        print('\nPulse Bridge stopped.', flush=True)
    finally:
        if child and child.poll() is None:
            child.terminate()
        server.shutdown()

if __name__ == '__main__':
    main()
