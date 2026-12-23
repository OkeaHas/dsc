# -*- coding: utf-8 -*-
"""Build LPJ Pengadaan Infrastruktur Server UKM DSC Universitas Mulia (v3, deterministic order)."""
import os
from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

TPL = r"D:/downloads/Copy of Surat Laporan Pertanggung Jawaban (LPJ) Dana Pengadaan Atribut Organisasi.docx"
OUT_DIR = r"D:/Project/GitHub/dsc/lpj"
OUT_DOCX = os.path.join(OUT_DIR, "LPJ_Pengadaan_Infrastruktur_Server_DSC_2026.docx")
IMG = r"C:/Users/AXIOO/AppData/Local/hermes/cache/scratch/lpj"
os.makedirs(OUT_DIR, exist_ok=True)

doc = Document(TPL)
body = doc.element.body
BLOCKS = []

# ---------------------------------------------------------------- primitives
def clear_runs(p):
    for child in list(p._p):
        if child.tag == qn('w:r'):
            if child.find(qn('w:drawing')) is not None:
                continue
            if child.find('{http://schemas.openxmlformats.org/markup-compatibility/2006}AlternateContent') is not None:
                continue
            p._p.remove(child)
        elif child.tag in (qn('w:hyperlink'), qn('w:bookmarkStart'), qn('w:bookmarkEnd')):
            p._p.remove(child)

def style_run(run, size=12, bold=False, italic=False):
    run.font.name = 'Times New Roman'
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    rPr = run._r.get_or_add_rPr()
    rf = rPr.find(qn('w:rFonts'))
    if rf is None:
        rf = OxmlElement('w:rFonts')
        rPr.insert(0, rf)
    for a in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'):
        rf.set(qn(a), 'Times New Roman')

def set_text(p, text, size=12, bold=False, italic=False, align=None):
    clear_runs(p)
    if text:
        style_run(p.add_run(text), size, bold, italic)
    if align is not None:
        p.alignment = align
    return p

def fmt(p, after=6, before=0, line=240, first_line=None, align=AL.JUSTIFY, keep=False):
    pf = p.paragraph_format
    pf.space_after = Pt(after)
    pf.space_before = Pt(before)
    pf.line_spacing = line / 240.0
    if first_line is not None:
        pf.first_line_indent = Pt(first_line)
    if align is not None:
        p.alignment = align
    if keep:
        pf.keep_with_next = True
    return p

def P(text="", size=12, bold=False, italic=False, align=AL.JUSTIFY,
      after=6, before=0, first_line=None, keep=False):
    p = doc.add_paragraph()
    if text:
        style_run(p.add_run(text), size, bold, italic)
    fmt(p, after, before, 240, first_line, align, keep)
    BLOCKS.append({"t": "p", "text": text, "size": size, "bold": bold,
                   "italic": italic, "align": str(align), "after": after,
                   "before": before, "indent": bool(first_line)})
    return p

def PB():
    p = doc.add_paragraph()
    run = p.add_run()
    br = OxmlElement('w:br')
    br.set(qn('w:type'), 'page')
    run._r.append(br)
    fmt(p, after=0)
    BLOCKS.append({"t": "pb"})
    return p

def shade(cell, hexcolor):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), hexcolor)
    tcPr.append(shd)

def borders(table):
    b = OxmlElement('w:tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        e = OxmlElement('w:' + edge)
        e.set(qn('w:val'), 'single')
        e.set(qn('w:sz'), '8')
        e.set(qn('w:space'), '0')
        e.set(qn('w:color'), '000000')
        b.append(e)
    table._tbl.tblPr.append(b)

def cellp(cell, text, bold=False, size=11, align=AL.LEFT):
    p = cell.paragraphs[0]
    for r in list(p._p.findall(qn('w:r'))):
        p._p.remove(r)
    style_run(p.add_run(text), size, bold)
    p.alignment = align
    pf = p.paragraph_format
    pf.space_after = Pt(0)
    pf.space_before = Pt(0)
    pf.line_spacing = 1.0

def TBL(header, rows, widths, total_row=None, header_fill='9fc5e8',
        size=10.5, aligns=None, bold_last_col=True):
    ncols = len(header)
    table = doc.add_table(rows=1 + len(rows) + (1 if total_row else 0), cols=ncols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    borders(table)
    for i, w in enumerate(widths):
        table.columns[i].width = Inches(w)
    aligns = aligns or [AL.LEFT] * ncols
    for j, h in enumerate(header):
        c = table.cell(0, j)
        cellp(c, h, bold=True, size=size, align=AL.CENTER)
        shade(c, header_fill)
        c.width = Inches(widths[j])
    for i, row in enumerate(rows, start=1):
        for j, v in enumerate(row):
            c = table.cell(i, j)
            cellp(c, v, bold=(bold_last_col and j == ncols - 1), size=size, align=aligns[j])
            c.width = Inches(widths[j])
    if total_row:
        i = len(rows) + 1
        a = table.cell(i, 0).merge(table.cell(i, ncols - 2))
        cellp(a, total_row[0], bold=True, size=size, align=AL.CENTER)
        cellp(table.cell(i, ncols - 1), total_row[1], bold=True, size=size, align=aligns[-1])
        (shade(a, 'f3f3f3'), shade(table.cell(i, ncols - 1), 'f3f3f3'))
    return table

def rp(n):
    return "Rp\u00A0{:,.0f}".format(n).replace(",", ".") + ",-"

def image(path, width_in=6.4, after=4, max_h=7.0):
    from PIL import Image as _I
    with _I.open(path) as im:
        w, h = im.size
    wi = min(width_in, max_h * w / h)
    p = doc.add_paragraph()
    p.alignment = AL.CENTER
    p.add_run().add_picture(path, width=Inches(wi))
    fmt(p, after=after, align=AL.CENTER)
    return p

# ---------------------------------------------------------------- 1. SURAT PENGANTAR
Ps = doc.paragraphs
set_text(Ps[0], "Nomor        : 04.02/X/2026 \t\t\t\t       Balikpapan, ...... Desember 2026")
set_text(Ps[1], "Lampiran    : 1 (Satu) Berkas")
set_text(Ps[2], "Hal            : Laporan Pertanggungjawaban (LPJ) Penggunaan Dana Pengadaan Infrastruktur Server", bold=True)

set_text(Ps[10], "Sehubungan dengan telah dilaksanakannya pengadaan infrastruktur server UKM Developer Student Clubs (DSC) Universitas Mulia periode 2026/2027 berupa layanan VPS, IP Dedicated, serta kredit layanan cloud container, bersama surat ini kami selaku Pengurus UKM DSC menyampaikan Dokumen Laporan Pertanggungjawaban (LPJ) Penggunaan Dana Pengadaan Infrastruktur Server.")
fmt(Ps[10], after=4, first_line=28)

set_text(Ps[11], "Adapun total dana yang kami terima dari Universitas Mulia adalah sebesar Rp 3.504.000,- (Tiga juta lima ratus empat ribu rupiah). Dana tersebut telah tersalur seluruhnya dari rekening penampung dan telah digunakan sesuai peruntukannya, dengan rincian realisasi anggaran terlampir.")
fmt(Ps[11], after=4, first_line=28)

para = [
    "Terdapat penyesuaian penyedia dari rencana awal VPS Advin Servers menjadi Website.co.id dan NexusCloud, karena estimasi biaya tahunan Advin Servers (USD 192 x kurs Rp 18.438,9918) mencapai Rp 3.540.286,- atau melebihi pagu anggaran. Penyesuaian ini telah dikonsultasikan kepada Dosen Pembina UKM DSC dan diuraikan pada bagian E.",
    "Secara transparan kami sampaikan bahwa Rp 2.543.290,- dari dana tersebut disalurkan ke NexusCloud sebagai pengisian saldo (kredit), bukan pembelian layanan langsung. Dari kredit itu Rp 222.000,- telah terpakai untuk layanan aktif, sedangkan sisa Rp 2.325.290,- masih tersimpan sebagai kredit akun dan belum digunakan, bukan dana hilang atau habis. Rincian disajikan pada bagian B, C, dan D.",
    "Demikian laporan ini kami sampaikan sebagai bentuk akuntabilitas dan transparansi pengelolaan dana kemahasiswaan. Atas perhatian dan dukungannya, kami ucapkan terima kasih.",
]
import copy as _copy
set_text(Ps[12], para[0]); fmt(Ps[12], after=4, first_line=28)
# sisipkan dua paragraf tambahan tepat setelah Ps[12], sebelum "Wassalamu'alaikum..."
_anchor = Ps[12]
for _txt in (para[1], para[2]):
    _p = _copy.deepcopy(Ps[12]._p)
    for _r in _p.findall(qn('w:r')):
        _p.remove(_r)
    _anchor._p.addnext(_p)
    _par = doc.paragraphs[0].__class__(_p, _anchor._parent)
    set_text(_par, _txt)
    fmt(_par, after=4, first_line=28)
    _anchor = _par

# remove everything after the signature paragraph so we can rebuild in order
sig_idx = None
for i, ch in enumerate(list(body)):
    if ch.tag == qn('w:p'):
        txt = ''.join(t.text or '' for t in ch.iter(qn('w:t')))
        if txt.startswith('Hormat Kami,'):
            sig_idx = i
            break
if sig_idx is None:
    raise SystemExit("signature paragraph not found")

children = list(body)
for ch in children[sig_idx + 1:]:
    if ch.tag != qn('w:sectPr'):
        body.remove(ch)

# spacer after signature block
for _ in range(0):
    P("", after=0)

# ============================================================ 2. REALISASI
PB()
P("LAPORAN REALISASI ANGGARAN PENGADAAN INFRASTRUKTUR SERVER", bold=True, align=AL.CENTER, after=0, before=0)
P("UKM DEVELOPER STUDENT CLUBS PERIODE 2026/2027", bold=True, align=AL.CENTER, after=12, before=0)
P("A.  PEMASUKAN", bold=True, align=AL.LEFT, after=4, keep=True)
TBL(["No", "Keterangan", "Jumlah"],
    [["1.", "Dana Kemahasiswaan Universitas Mulia (T.A. 2026/2027)", rp(3504000)]],
    [0.45, 3.55, 1.75],
    total_row=["TOTAL PEMASUKAN", rp(3504000)],
    aligns=[AL.CENTER, AL.LEFT, AL.RIGHT])

P("B.  PENGELUARAN (REALISASI)", bold=True, align=AL.LEFT, after=4, before=14, keep=True)
TBL(["No", "Rincian Realisasi", "Jumlah", "Harga Satuan", "Total Harga"],
    [["1.", "VPS Website.co.id - paket 2 vCPU / 4 GB RAM / 40 GB Disk, 12 bulan, Indonesia (Jakarta) - INV-000937",
      "1 paket", rp(778071), rp(778071)],
     ["2.", "IP Dedicated Website.co.id - 1 IPv4 dedicated, prorata 365 hari - INV-000938",
      "1 item", rp(182639), rp(182639)],
     ["3.", "Kredit saldo NexusCloud (top-up wallet) - ORD-14049837-242",
      "1 transaksi", rp(2540290), rp(2540290)],
     ["4.", "Biaya administrasi transfer bank atas top-up NexusCloud",
      "1 transaksi", rp(3000), rp(3000)]],
    [0.35, 2.4, 0.9, 1.1, 1.25],
    size=9.5,
    total_row=["TOTAL PENGELUARAN", rp(3504000)],
    aligns=[AL.CENTER, AL.LEFT, AL.CENTER, AL.RIGHT, AL.RIGHT])

P("Subtotal layanan Website.co.id: Rp 778.071,- + Rp 182.639,- = Rp 960.710,-. Subtotal NexusCloud: Rp 2.540.290,- + Rp 3.000,- = Rp 2.543.290,-.",
  size=10, italic=True, after=4, before=6, first_line=0, align=AL.LEFT)
P("C.  REKAPITULASI", bold=True, align=AL.LEFT, after=4, before=10, keep=True)
P("Total Pemasukan : Rp 3.504.000,-", after=2, align=AL.LEFT, first_line=0)
P("Total Pengeluaran : Rp 3.504.000,-", after=2, align=AL.LEFT, first_line=0)
P("Sisa Saldo Kas : Rp 0,-", bold=True, after=10, align=AL.LEFT, first_line=0)
P("Catatan: Seluruh dana sebesar Rp 3.504.000,- telah tersalur keluar dari rekening penampung (sisa kas Rp 0,-). Namun sebagian dana masih berwujud kredit saldo layanan NexusCloud sebesar Rp 2.325.290,- yang belum digunakan. Rincian status pemanfaatan saldo disajikan pada bagian D.",
  size=10, italic=True, after=6, first_line=0)

# ============================================================ 3. STATUS SALDO
PB()
P("D.  STATUS PEMANFAATAN KREDIT SALDO NEXUSCLOUD", bold=True, align=AL.LEFT, after=6)
P("Pengisian saldo (top-up) pada NexusCloud merupakan pembayaran tunai yang sudah keluar dari rekening. Pembelian layanan dari saldo tersebut bukan merupakan pengeluaran kas baru, karena nilainya telah dipotong dari kredit yang sudah dibayar. Karena itu, transaksi top-up dan pembelian layanan tidak dihitung sebagai dua pembayaran tunai yang terpisah.", first_line=28)
P("Rekonsiliasi kredit saldo NexusCloud per 22 Desember 2026:", after=6, first_line=0)
TBL(["Uraian", "Nominal"],
    [["Kredit wallet dari dana UKM (top-up ORD-14049837-242)", rp(2540290)],
     ["Bonus giveaway NexusCloud (bukan dana UKM)", rp(7000)],
     ["Total kredit wallet pada akun", rp(2547290)],
     ["Pemakaian: layanan 12 GB RAM - ORD-24984484-212 (22 Des 2026 s.d. 22 Jan 2027)", "(-)\u00A0" + rp(222000)]],
    [3.55, 1.95],
    total_row=["SISA SALDO WALLET (belum digunakan)", rp(2325290)],
    aligns=[AL.LEFT, AL.RIGHT])
P("Saldo wallet sebesar Rp 2.325.290,- yang tampil pada dashboard NexusCloud tidak dapat diperlakukan sebagai layanan yang telah dikonsumsi. Saldo tersebut masih utuh sebagai kredit yang dapat digunakan untuk pembelian atau perpanjangan layanan server UKM DSC pada periode berikutnya, dan baru menjadi biaya riil pada saat benar-benar dibelanjakan.", after=8, before=8, first_line=28)
P("Bonus giveaway sebesar Rp 7.000,- diberikan oleh pengelola NexusCloud dan tidak berasal dari dana Universitas Mulia. Bonus tersebut tidak dicatat sebagai pemasukan maupun pengeluaran organisasi; keberadaannya hanya dijelaskan agar angka saldo pada dashboard dapat direkonsiliasi secara utuh. Bonus ini tidak memiliki bukti riwayat transaksi tersendiri pada menu Riwayat akun.", after=8, first_line=28)
P("Pada menu Riwayat akun juga terdapat transaksi top-up sebesar Rp 2.543.290,- dengan status DIBATALKAN (ORD-13611683-910). Transaksi tersebut bukan transaksi berhasil, tidak menambah saldo, dan tidak dihitung sebagai pengeluaran dalam laporan ini. Transaksi yang berhasil dan menjadi dasar pencatatan adalah ORD-14049837-242 sebesar Rp 2.540.290,-.", after=8, first_line=28)

# ============================================================ 4. DASAR PENYESUAIAN
PB()
P("E.  DASAR PENYESUAIAN PENYEDIA LAYANAN", bold=True, align=AL.LEFT, after=6)
P("Pada perencanaan awal (proposal 11 November 2026), pengadaan infrastruktur server direncanakan menggunakan layanan VPS Advin Servers paket KVM Standard 2. Berdasarkan halaman harga penyedia dan kurs USD/IDR pada saat pemeriksaan, biaya tahunan paket tersebut diperkirakan melebihi anggaran yang tersedia.", first_line=28)
P("Estimasi biaya Advin Servers:", after=6, first_line=0)
TBL(["Komponen", "Nilai"],
    [["Paket", "KVM Standard 2 - 4 vCPU / 16 GB RAM / 128 GB / 4 TB"],
     ["Harga maksimum per bulan", "USD 16 / bulan"],
     ["Durasi rencana", "12 bulan"],
     ["Total estimasi", "USD 192"],
     ["Kurs USD/IDR acuan (22 Des 2026)", "Rp 18.438,9918 / USD"],
     ["Estimasi biaya setahun", "USD 192 x Rp 18.438,9918 = Rp 3.540.286,-"],
     ["Pagu anggaran tersedia", rp(3504000)]],
    [2.05, 3.45],
    aligns=[AL.LEFT, AL.LEFT], bold_last_col=False, size=10)
P("Estimasi tersebut sekitar Rp 36.286,- lebih tinggi daripada pagu anggaran Rp 3.504.000,-. Angka USD 16 merupakan harga maksimum yang tercantum pada halaman penyedia, bukan invoice final atau penawaran resmi, sehingga nilai tersebut disajikan sebagai estimasi alasan penyesuaian, bukan sebagai biaya pembelian aktual. Bukti pendukung berupa tangkapan layar halaman harga Advin Servers, kurs USD/IDR, dan kalkulator konversi dilampirkan pada laporan ini.", after=8, before=8, first_line=28)
P("Berdasarkan kondisi tersebut, dilakukan penyesuaian penyedia menjadi Website.co.id (VPS dan IP Dedicated) serta NexusCloud (layanan cloud container berbasis kredit). Penyesuaian ini telah dikonsultasikan kepada Dosen Pembina UKM DSC dan memperoleh arahan bahwa perubahan penyedia dapat dilaksanakan sepanjang penggunaan dana Rp 3,5 juta terlaporkan dengan jelas. Sesuai arahan tersebut, laporan ini disusun dengan menonjolkan kejelasan penggunaan dana, tanpa mengubah prosedur administrasi kampus yang berlaku.", after=8, first_line=28)
P("Perlu dicatat bahwa proposal awal mencantumkan spesifikasi 8 vCPU / 16 GB RAM, sedangkan halaman harga Advin Servers pada saat pemeriksaan menampilkan paket KVM Standard 2 dengan 4 vCPU / 16 GB RAM / 128 GB / 4 TB. Perbedaan angka ini dicatat secara terbuka agar dapat diverifikasi terhadap dokumen proposal asli sebelum dokumen ini ditandatangani.", after=8, first_line=28, italic=True, size=11)

# ============================================================ 5. DAFTAR LAMPIRAN
PB()
P("F.  DAFTAR LAMPIRAN BUKTI", bold=True, align=AL.LEFT, after=6)
P("Lampiran disusun berurutan sesuai kode bukti di bawah ini.", after=6, first_line=0)
TBL(["No", "Jenis Bukti", "Uraian", "Kode"],
    [["1", "Invoice", "Website.co.id - INV-000937, VPS 2 vCPU / 4 GB / 40 GB, 12 bulan, Rp 778.071,- (Lunas)", "L-1"],
     ["2", "Invoice", "Website.co.id - INV-000938, IP Dedicated, prorata 365 hari, Rp 182.639,- (Lunas)", "L-1"],
     ["3", "Invoice", "NexusCloud - ORD-14049837-242, Credit Top Up Rp 2.540.290,- (PAID)", "L-2"],
     ["4", "Bukti riwayat", "Riwayat transaksi NexusCloud Desember 2026 (top-up berhasil, transaksi dibatalkan, pembelian layanan)", "L-2"],
     ["5", "Invoice", "NexusCloud - ORD-24984484-212, 12 GB RAM monthly, Rp 222.000,- (PAID via kredit)", "L-2"],
     ["6", "Dokumentasi", "Dashboard NexusCloud - saldo wallet Rp 2.325.290,- dan status server aktif", "L-3"],
     ["7", "Dokumentasi", "Panel NexusCloud - pilihan software server (Node.js, Python, Rust, C#, WebHost, Redis-7)", "L-3"],
     ["8", "Dokumentasi", "Website.co.id - daftar layanan aktif (VPS dasc, 2 vCPU / 4 GB / 40 GB, aktif s.d. 11 Des 2027)", "L-3"],
     ["9", "Dokumen", "Proposal dan RAB awal pengadaan (11 November 2026)", "L-4"],
     ["10", "Screenshot", "Halaman harga paket Advin Servers KVM Standard 2", "L-4"],
     ["11", "Screenshot", "Kurs USD/IDR 22 Desember 2026", "L-4"],
     ["12", "Screenshot", "Kalkulator konversi USD ke IDR", "L-4"],
     ["13", "Korespondensi", "Arahan Dosen Pembina terkait penyesuaian penyedia", "L-4"]],
    [0.35, 0.95, 3.55, 0.55],
    aligns=[AL.CENTER, AL.LEFT, AL.LEFT, AL.CENTER], bold_last_col=False, size=9.5)

# ============================================================ 5b. CATATAN
PB()
P("G.  CATATAN SEBELUM PENANDATANGANAN", bold=True, align=AL.LEFT, after=6)
P("Dokumen ini disusun hanya berdasarkan bukti yang tersedia. Hal-hal berikut perlu dikonfirmasi atau dilengkapi sebelum ditandatangani dan diserahkan:", after=8, first_line=0)
notes = [
 "Nomor surat masih mengikuti template (04.02/X/2026). Sesuaikan dengan penomoran resmi UKM/kemahasiswaan yang berlaku.",
 "Tanggal surat pada halaman 1 masih berupa titik-titik (...... Desember 2026). Isi dengan tanggal penyerahan laporan.",
 "Bukti transfer bank sebesar Rp 2.543.290,- (debit rekening, termasuk biaya admin Rp 3.000,-) belum dilampirkan dalam dokumen ini. Yang tersedia baru invoice top-up NexusCloud dan tangkapan layar riwayat wallet. Lampirkan mutasi rekening penampung sebagai bukti kas keluar.",
 "Tangkapan layar percakapan arahan Dosen Pembina (Bapak Nasruddin) belum dilampirkan. Lampirkan sesuai daftar lampiran nomor 13.",
 "Proposal dan RAB awal tanggal 11 November 2026 belum dilampirkan. Lampirkan sebagai lampiran nomor 9.",
 "Proposal awal mencantumkan spesifikasi 8 vCPU, sedangkan halaman harga Advin Servers yang dilampirkan menampilkan 4 vCPU untuk paket KVM Standard 2. Perbedaan ini perlu diverifikasi terhadap dokumen proposal asli agar tidak menjadi pertanyaan pada saat pemeriksaan.",
 "Angka USD 16/bulan adalah harga maksimum yang tercantum pada halaman penyedia, bukan penawaran resmi. Nilainya dipakai hanya sebagai dasar estimasi alasan penyesuaian penyedia, bukan sebagai nilai transaksi.",
 "Bonus giveaway NexusCloud Rp 7.000,- tidak memiliki bukti riwayat transaksi tersendiri. Penjelasannya bersumber dari keterangan pengelola akun dan hanya berfungsi merekonsiliasi angka saldo dashboard.",
 "Saldo wallet NexusCloud Rp 2.325.290,- adalah kredit yang belum digunakan dan berstatus sebagai dana UKM yang masih melekat pada akun layanan. Perlu kebijakan internal mengenai penggunaannya pada periode berikutnya agar tidak dianggap dana hilang.",
 "Blok tanda tangan pada template masih memuat nama pengurus (Ketua, Sekretaris, dan Pembina). Sesuaikan bila terjadi pergantian pengurus sebelum penandatanganan.",
]
for i, n in enumerate(notes, start=1):
    P(f"{i}.  {n}", after=4, first_line=0, size=11, align=AL.LEFT)

# ============================================================ 6. LAMPIRAN BUKTI
def evidence(code, caption, path, max_w=6.2, max_h=7.1):
    PB()
    P(code, bold=True, align=AL.LEFT, after=6)
    P(caption, size=10.5, after=6, first_line=0, align=AL.CENTER)
    image(path, max_w, after=4, max_h=max_h)

L1 = "L-1.  BUKTI TRANSAKSI WEBSITE.CO.ID"
evidence(L1, "Invoice INV-000937 - VPS 2 vCPU / 4 GB RAM / 40 GB Disk, 12 bulan, Indonesia (Jakarta) - Rp 778.071,- (Lunas)",
         f"{IMG}/webvps.png", 5.0, 6.3)
evidence("L-1 (lanjutan)", "Invoice INV-000938 - IP Dedicated, 1 IPv4 sendiri, prorata 365 hari - Rp 182.639,- (Lunas)",
         f"{IMG}/webip.png", 5.0, 6.3)

L2 = "L-2.  BUKTI TRANSAKSI NEXUSCLOUD"
evidence(L2, "Invoice ORD-14049837-242 - Credit Top Up Rp 2.540.290,- (PAID, metode BNI)",
         f"{IMG}/topup.png", 5.0, 6.3)
evidence("L-2 (lanjutan)", "Riwayat transaksi NexusCloud Desember 2026 - top-up berhasil ORD-14049837-242 (Rp 2.540.290,-), top-up dibatalkan ORD-13611683-910 (Rp 2.543.290,-), pembelian layanan ORD-24984484-212 (Rp 222.000,-)",
         f"{IMG}/riwayat.png", 6.2, 6.2)
evidence("L-2 (lanjutan)", "Invoice ORD-24984484-212 - 12 GB RAM monthly subscription, Rp 222.000,- (PAID via CREDIT)",
         f"{IMG}/service.png", 5.0, 6.3)

L3 = "L-3.  DOKUMENTASI LAYANAN"
evidence(L3, "Dashboard NexusCloud - saldo wallet Rp 2.325.290,- dan server 12 GB RAM berstatus Aktif (22 Des 2026 s.d. 22 Jan 2027)",
         f"{IMG}/dashboard.png", 6.2, 6.2)
evidence("L-3 (lanjutan)", "Panel NexusCloud - pilihan software server: Node.js Generic, Python Generic, Rust Generic, C# Generic, WebHost, Redis-7",
         f"{IMG}/panel.png", 6.2, 6.2)
evidence("L-3 (lanjutan)", "Website.co.id - layanan VPS dasc aktif, 2 vCPU / 4 GB / 40 GB, jatuh tempo 11 Des 2027",
         f"{IMG}/layanan.png", 6.2, 6.2)

L4 = "L-4.  BUKTI PENDUKUNG PENYESUAIAN PENYEDIA"
evidence(L4, "Halaman harga Advin Servers - paket KVM Standard 2, harga maksimum USD 16/bulan",
         f"{IMG}/advin.png", 5.8, 3.0)
evidence("L-4 (lanjutan)", "Kurs USD/IDR per 22 Desember 2026 - Rp 18.438,9918/USD",
         f"{IMG}/kurs.png", 6.0, 5.0)
evidence("L-4 (lanjutan)", "Kalkulator konversi - USD 192 setara Rp 3.540.096,- (kurs Rp 18.438,00)",
         f"{IMG}/konversi.png", 6.0, 5.0)

doc.save(OUT_DOCX)
print("SAVED", OUT_DOCX, os.path.getsize(OUT_DOCX))
