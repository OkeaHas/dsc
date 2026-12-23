# -*- coding: utf-8 -*-
"""Render preview PDF dari DOCX LPJ memakai Edge headless.
Membaca DOCX yang sudah jadi (sumber kebenaran tunggal), mengubahnya ke HTML,
lalu mencetak ke PDF. Dipakai hanya untuk pemeriksaan sebelum ditandatangani."""
import base64, html, os, subprocess, sys
from docx import Document
from docx.oxml.ns import qn

SRC = r"D:/Project/GitHub/dsc/lpj/LPJ_Pengadaan_Infrastruktur_Server_DSC_2026.docx"
OUT_HTML = r"D:/Project/GitHub/dsc/lpj/_preview.html"
OUT_PDF = r"D:/Project/GitHub/dsc/lpj/LPJ_Pengadaan_Infrastruktur_Server_DSC_2026.pdf"
EDGE = r"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"

doc = Document(SRC)
body = doc.element.body
rels = doc.part.rels


def img_src(blip_embed):
    part = rels[blip_embed].target_part
    ext = part.partname.ext
    b64 = base64.b64encode(part.blob).decode()
    return "data:image/%s;base64,%s" % ('png' if ext == 'png' else 'jpeg', b64)


def para_html(p):
    txt = ''.join(t.text or '' for t in p.iter(qn('w:t')))
    has_img = list(p.findall('.//' + qn('w:drawing')))
    if has_img:
        out, seen = [], set()
        for dr in has_img:
            blip = dr.find('.//' + '{http://schemas.openxmlformats.org/drawingml/2006/main}blip')
            if blip is None:
                continue
            rid = blip.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed')
            if rid and rid not in seen:
                seen.add(rid)
                out.append('<img src="%s">' % img_src(rid))
        if out:
            if 'Hormat Kami' in txt:
                import re as _re
                lines = _re.split(r'(?=Sekretaris|Pembina|Ketua|Nayla|Ariya|Nasruddin|NIM:|NIDN|NIP)', txt)
                lines = [l.strip() for l in lines if l.strip()]
                cells = ''.join('<div>%s</div>' % html.escape(l) for l in lines)
                return '<div class="sigtext">%s</div>' % cells
            return '<div class="img">%s</div>' % ''.join(out)
        if not txt.strip():
            return ''
    if txt.strip() == '':
        brs = [b for b in p.iter(qn('w:br')) if b.get(qn('w:type')) == 'page']
        if brs:
            return '<div class="pb"></div>'
        return '<p class="sp">&nbsp;</p>'
    r = p.find(qn('w:r'))
    bold = bool(p.find('.//' + qn('w:b')))
    italic = bool(p.find('.//' + qn('w:i')))
    jc = p.find(qn('w:pPr') + '/' + qn('w:jc'))
    align = jc.get(qn('w:val')) if jc is not None else 'both'
    style = 'text-align:%s;' % {'both': 'justify', 'center': 'center',
                                'left': 'left', 'right': 'right'}.get(align, 'justify')
    if bold:
        style += 'font-weight:bold;'
    if italic:
        style += 'font-style:italic;'
    ind = p.find(qn('w:pPr') + '/' + qn('w:ind'))
    if ind is not None and ind.get(qn('w:firstLine')):
        style += 'text-indent:%.1fpt;' % (int(ind.get(qn('w:firstLine'))) / 20.0)
    safe = html.escape(txt).replace('\n', '<br>')
    return '<p style="%s">%s</p>' % (style, safe)


def table_html(tbl):
    rows = tbl.findall(qn('w:tr'))
    out = ['<table>']
    for i, tr in enumerate(rows):
        cells = tr.findall(qn('w:tc'))
        out.append('<tr>')
        for tc in cells:
            span = tc.find(qn('w:tcPr') + '/' + qn('w:gridSpan'))
            cs = int(span.get(qn('w:val'))) if span is not None else 1
            txt = ' '.join(''.join(t.text or '' for t in p.iter(qn('w:t')))
                           for p in tc.findall(qn('w:p'))).strip()
            shd = tc.find(qn('w:tcPr') + '/' + qn('w:shd'))
            fill = shd.get(qn('w:fill')) if shd is not None else None
            cls = 'hdr' if (i == 0 and fill and fill.lower() == '9fc5e8') else ''
            style = 'background:%s;' % ('#' + fill) if (i == 0 and fill) else ''
            _jc = tc.find(qn('w:p') + '/' + qn('w:pPr') + '/' + qn('w:jc'))
            if tc.find('.//' + qn('w:b')) is not None:
                style += 'font-weight:bold;'
            if _jc is not None:
                style += 'text-align:%s;' % {'right': 'right', 'center': 'center',
                                             'left': 'left'}.get(_jc.get(qn('w:val')), 'left')
            out.append('<td%s%s>%s</td>' % (' colspan="%d"' % cs if cs > 1 else '',
                                            ' class="%s" style="%s"' % (cls, style) if (cls or style) else '',
                                            html.escape(txt)))
        out.append('</tr>')
    out.append('</table>')
    return ''.join(out)


parts = []
pending = [False]
for ch in body:
    h = ''
    if ch.tag == qn('w:p'):
        h = para_html(ch)
        if h == '<div class="pb"></div>':
            pending[0] = True
            continue
    elif ch.tag == qn('w:tbl'):
        h = table_html(ch)
    if not h:
        continue
    if pending[0]:
        h = h.replace('<p ', '<p class="pbnext" ', 1) if h.startswith('<p ') else \
            h.replace('<table>', '<table class="pbnext">', 1) if h.startswith('<table') else \
            h.replace('<div', '<div class="pbnext"', 1)
        pending[0] = False
    parts.append(h)

CSS = """
@page { size: A4; margin: 2.9cm 2.54cm 2.2cm 2.54cm; }
body { font-family: "Times New Roman", serif; font-size: 12pt; line-height: 1.15; color:#000; }
p { margin: 0 0 5pt 0; }
.pbnext { page-break-before: always; }
table { border-collapse: collapse; width: 100%; margin: 4pt 0 10pt 0; font-size: 10.5pt; }
td { border: 1px solid #000; padding: 3pt 4pt; vertical-align: top; }
td.hdr { font-weight: bold; text-align: center; background: #9fc5e8; }
.img { text-align: center; margin: 4pt 0 8pt 0; }
.img img { max-width: 100%; }
.sigtext { display:grid; grid-template-columns:1fr 1fr; gap:0 18pt; text-align:center; margin-top:4pt; line-height:1.2; font-size:10pt; }
.kop { display:flex; align-items:center; gap:14px; border-bottom:3px double #000;
       padding-bottom:5px; margin-bottom:9px; }
.kop img { height: 62px; }
.kop div { font-family: "JetBrains Mono", monospace; font-weight:bold; font-size:15pt; }
.kop small { font-weight: normal; font-size:10pt; display:block; }
"""

# kop dari header template (logo)
kop = ''
try:
    hdr = doc.sections[0].header
    hx = hdr._element
    blips = hx.findall('.//' + '{http://schemas.openxmlformats.org/drawingml/2006/main}blip')
    rid = blips[0].get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed')
    kop = ('<div class="kop"><img src="%s"><div>Developer Student Clubs'
           '<small>Universitas Mulia</small></div></div>') % img_src(rid)
except Exception as e:
    print('kop skip:', e)

doc_html = """<!doctype html><html><head><meta charset="utf-8">
<title>LPJ Pengadaan Infrastruktur Server UKM DSC</title><style>%s</style></head>
<body>%s%s</body></html>""" % (CSS, kop, ''.join(parts))

with open(OUT_HTML, 'w', encoding='utf-8') as f:
    f.write(doc_html)
print("HTML", OUT_HTML, len(doc_html))

if os.path.exists(OUT_PDF):
    os.remove(OUT_PDF)
cmd = [EDGE, '--headless=new', '--disable-gpu', '--no-pdf-header-footer',
       '--print-to-pdf=' + OUT_PDF, 'file:///' + OUT_HTML.replace('\\', '/')]
r = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
print("edge rc", r.returncode, r.stderr[-500:] if r.stderr else '')
print("PDF exists", os.path.exists(OUT_PDF), os.path.getsize(OUT_PDF) if os.path.exists(OUT_PDF) else 0)