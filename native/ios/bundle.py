from pathlib import Path
import base64,re
web=Path('../../web')
html=(web/'index.html').read_text()
css=(web/'app.css').read_text().replace('./fonts/soledago.ttf','data:font/ttf;base64,'+base64.b64encode((web/'fonts/soledago.ttf').read_bytes()).decode())
html=html.replace('<link rel="stylesheet" href="./app.css">','<style>'+css+'</style>')
html=re.sub(r'<script[^>]+src="\./(?:vendor/hls.min|app|account)\.js"[^>]*></script>','',html)
scripts=[]
for name in ['vendor/hls.min.js','app.js','account.js']:
    js=(web/name).read_text().replace('</script','<\\/script')
    scripts.append('<script>\n'+js+'\n</script>')
html=html.replace('</body>',''.join(scripts)+'</body>')
assert html.count('<script>')==3
Path('build/Payload/PulseFilms.app/shell.html').write_text(html)
