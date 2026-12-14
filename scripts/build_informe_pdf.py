#!/usr/bin/env python3
"""Genera el PDF del informe técnico de la Cuarta Entrega.
Markdown -> HTML (con el SVG de arquitectura incrustado) -> PDF (Playwright)."""
import pathlib, subprocess, markdown

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
MD = DOCS / "INFORME_TECNICO_EVAL4.md"
SVG = DOCS / "diagrama_arquitectura.svg"
OUT_HTML = DOCS / "_informe.html"
OUT_PDF = DOCS / "Informe_Tecnico_Eval4.pdf"

md = markdown.Markdown(extensions=["fenced_code", "tables", "toc", "sane_lists"])
body = md.convert(MD.read_text(encoding="utf-8"))

# Incrustar el SVG en lugar de la etiqueta <img ...diagrama_arquitectura.svg...>
svg = SVG.read_text(encoding="utf-8")
import re
body = re.sub(r'<img[^>]*diagrama_arquitectura\.svg[^>]*>',
              '<div class="diagram">' + svg + '</div>', body)

CSS = """
@page { size: A4; margin: 16mm 15mm 18mm 15mm; }
*{box-sizing:border-box}
body{font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:10.5pt;line-height:1.5;color:#1a1a1a}
h1{font-size:19pt;color:#0b2e4f;border-bottom:3px solid #e5308a;padding-bottom:6px;margin-top:22px}
h2{font-size:13.5pt;color:#0b2e4f;border-bottom:1px solid #d0d7de;padding-bottom:3px;margin-top:20px;page-break-after:avoid}
h3{font-size:11.5pt;color:#333;margin-top:14px;page-break-after:avoid}
p,li{text-align:justify}
code{font-family:'SFMono-Regular',Consolas,monospace;font-size:9pt;background:#f3f4f6;padding:1px 4px;border-radius:3px}
pre{background:#0b2e4f;color:#eaf2f8;padding:9px 11px;border-radius:6px;overflow-x:auto;font-size:8.3pt;line-height:1.4;page-break-inside:avoid}
pre code{background:transparent;color:inherit;padding:0;font-size:8.3pt}
table{border-collapse:collapse;width:100%;margin:10px 0;font-size:8.8pt;page-break-inside:avoid}
th,td{border:1px solid #c9d1d9;padding:5px 7px;text-align:left;vertical-align:top}
th{background:#0b2e4f;color:#fff}
tr:nth-child(even) td{background:#f6f8fa}
.diagram{text-align:center;margin:12px 0;page-break-inside:avoid}
.diagram svg{max-width:100%;height:auto;border:1px solid #e2e8f0;border-radius:8px}
a{color:#0b66c3;text-decoration:none}
"""

html = f"""<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>Informe Tecnico Eval4</title><style>{CSS}</style></head><body>{body}</body></html>"""
OUT_HTML.write_text(html, encoding="utf-8")

render = f"""
const {{ chromium }} = require('playwright');
(async () => {{
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto('file://{OUT_HTML}', {{ waitUntil: 'networkidle' }});
  await p.pdf({{ path: '{OUT_PDF}', format: 'A4', printBackground: true,
    margin: {{ top:'0', bottom:'0', left:'0', right:'0' }},
    displayHeaderFooter: true, headerTemplate: '<div></div>',
    footerTemplate: '<div style="width:100%;font-size:8px;color:#888;padding:0 15mm;text-align:right;">PNK Carta Digital · Cuarta Entrega — Pág. <span class="pageNumber"></span>/<span class="totalPages"></span></div>' }});
  await b.close();
}})();
"""
js = ROOT / "scripts" / "_render_informe.js"
js.write_text(render, encoding="utf-8")
subprocess.run(["node", str(js)], check=True)
js.unlink(missing_ok=True); OUT_HTML.unlink(missing_ok=True)
print("PDF:", OUT_PDF, OUT_PDF.stat().st_size, "bytes")
