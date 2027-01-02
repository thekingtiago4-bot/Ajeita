"""Writes kit/index.html: a local gallery of every piece (open it in any browser)."""
import os, html
KIT = os.path.join(os.path.dirname(__file__), '..', 'kit')
SECTIONS = [('posts', 'Posts para o feed (4:5)'), ('carrossel-como-funciona', 'Carrossel "Como funciona"'),
            ('stories', 'Stories e status'), ('cartoes-whatsapp', 'Cartões para WhatsApp (1:1)'), ('perfil', 'Foto de perfil'),
            ('capas', 'Capas'), ('videos', 'Vídeos'), ('musica', 'Música'), ('impressos', 'Impressos (PDF)'), ('textos', 'Textos')]
out = ['<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
       '<title>Kit de pré-lançamento — Ajeita</title><style>body{font-family:system-ui,sans-serif;background:#FBFAF8;color:#221F1B;margin:0;padding:32px}',
       'h1{color:#0E5A47;margin:0 0 4px}h2{margin:40px 0 12px;color:#0E5A47}.g{display:flex;flex-wrap:wrap;gap:16px}',
       '.i{background:#fff;border:1px solid #EAE6DF;border-radius:14px;padding:10px;width:260px}.i img,.i video{width:100%;border-radius:8px;display:block}',
       '.i a{display:block;margin-top:8px;font-size:13px;color:#0E5A47;word-break:break-all}.wide{width:540px}</style></head><body>',
       '<h1>Kit de pré-lançamento — Ajeita</h1><p>Clique no nome do arquivo para abrir ou baixar. Leia o <a href="LEIA-ME.md">LEIA-ME</a> antes de divulgar.</p>']
for folder, title in SECTIONS:
    d = os.path.join(KIT, folder)
    if not os.path.isdir(d): continue
    out.append(f'<h2>{html.escape(title)}</h2><div class="g">')
    for f in sorted(os.listdir(d)):
        rel = f'{folder}/{f}'; ext = f.rsplit('.', 1)[-1].lower()
        if ext == 'wav': continue
        wide = ' wide' if folder == 'capas' or 'horizontal' in f else ''
        if ext == 'png': media = f'<img src="{rel}" loading="lazy">'
        elif ext == 'mp4': media = f'<video src="{rel}" controls preload="metadata"></video>'
        elif ext == 'mp3': media = f'<audio src="{rel}" controls style="width:100%"></audio>'
        else: media = ''
        out.append(f'<div class="i{wide}">{media}<a href="{rel}" download>{html.escape(f)}</a></div>')
    out.append('</div>')
out.append('</body></html>')
open(os.path.join(KIT, 'index.html'), 'w').write('\n'.join(out))
print('ok')
