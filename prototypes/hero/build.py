import os
d='src'; page=open(f'{d}/page.html',encoding='utf-8').read()
g=lambda n: open(f'{d}/{n}',encoding='utf-8').read()
page=page.replace('/*COMMON*/',g('common.js')).replace('/*PIXEL*/',g('pixel.js')).replace('/*GPU*/',g('gpu.js')).replace('/*APP*/',g('app.js'))
os.makedirs('out',exist_ok=True); open('out/index.html','w',encoding='utf-8').write(page); print(len(page))
