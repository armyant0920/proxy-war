import os
d='src'; page=open(f'{d}/page.html',encoding='utf-8').read()
def get(n, stub=''):
    p=f'{d}/{n}'; return open(p,encoding='utf-8').read() if os.path.exists(p) else stub
page=page.replace('/*SCENE*/',get('scene.js')).replace('/*VECTOR*/',get('vector.js'))
page=page.replace('/*PIXELDATA*/',get('pixeldata.js')).replace('/*PIXEL*/',get('pixel.js','const PIX={draw(){}};'))
page=page.replace('/*GPU*/',get('gpu.js','const GPU3D={init(){throw new Error("stub")}};')).replace('/*EDITORJS*/',get('editor.js'))
page=page.replace('/*APP*/',get('app.js')).replace('<!--EDITOR-->',get('editor.html'))
os.makedirs('out',exist_ok=True); open('out/index.html','w',encoding='utf-8').write(page); print(len(page))
