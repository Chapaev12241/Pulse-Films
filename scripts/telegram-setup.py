import getpass
import json
import urllib.request
config = json.loads(getpass.getpass('Telegram setup JSON (hidden): '))
token = config['token']
def call(method, body):
    request = urllib.request.Request('https://api.telegram.org/bot' + token + '/' + method, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=30) as response:
        data = json.load(response)
    if not data.get('ok'):
        raise SystemExit('Telegram request failed: ' + data.get('description', 'unknown error'))
    return data['result']
me = call('getMe', {})
if config.get('webhook'):
    call('setWebhook', {'url': config['webhook'], 'secret_token': config['secret'], 'allowed_updates': ['message', 'callback_query'], 'drop_pending_updates': False})
    info = call('getWebhookInfo', {})
    print(json.dumps({'username': me['username'], 'id': me['id'], 'webhook': info.get('url'), 'pending': info.get('pending_update_count'), 'last_error': info.get('last_error_message')}, ensure_ascii=False))
else:
    print(json.dumps({'username': me['username'], 'id': me['id']}, ensure_ascii=False))
