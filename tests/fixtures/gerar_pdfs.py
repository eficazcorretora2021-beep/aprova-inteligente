"""Gera PDFs de teste (fictícios): válido, escaneado (só imagem), protegido e inválido."""
import sys
import textwrap
from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter

destino = Path(sys.argv[1])
destino.mkdir(parents=True, exist_ok=True)
texto = Path(sys.argv[2]).read_text(encoding="utf-8").splitlines()

def pdf_texto(caminho):
    c = canvas.Canvas(str(caminho), pagesize=A4)
    y = 800
    for linha in texto:
        for parte in textwrap.wrap(linha, 95) or [""]:  # quebra em fim de palavra, como um PDF real
            c.drawString(40, y, parte)
            y -= 14
            if y < 40:
                c.showPage(); y = 800
    c.save()

pdf_texto(destino / "edital-valido.pdf")

# "Escaneado": só um retângulo desenhado, sem texto
c = canvas.Canvas(str(destino / "edital-escaneado.pdf"), pagesize=A4)
for _ in range(3):
    c.rect(50, 50, 400, 700, fill=1); c.showPage()
c.save()

# Protegido por senha
w = PdfWriter(clone_from=PdfReader(destino / "edital-valido.pdf"))
w.encrypt(user_password="segredo", owner_password="dono")
w.write(destino / "edital-protegido.pdf")

(destino / "nao-e-pdf.pdf").write_bytes(b"<html>isto nao e um pdf</html>")
