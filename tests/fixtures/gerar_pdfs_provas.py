"""Gera PDFs de teste (fictícios) de provas e gabaritos a partir dos .txt em tests/fixtures/provas."""
import sys
import textwrap
from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

origem = Path(sys.argv[1])
destino = Path(sys.argv[2])
destino.mkdir(parents=True, exist_ok=True)

for txt in sorted(origem.glob("*.txt")):
    c = canvas.Canvas(str(destino / (txt.stem + ".pdf")), pagesize=A4)
    y = 800
    for linha in txt.read_text(encoding="utf-8").splitlines():
        for parte in textwrap.wrap(linha, 95) or [""]:
            c.drawString(40, y, parte)
            y -= 14
            if y < 40:
                c.showPage(); y = 800
    c.save()
