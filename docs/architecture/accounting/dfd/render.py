"""Generate the three logical DFDs. Run from any directory with Python 3."""
from html import escape
from pathlib import Path

folder = Path(__file__).resolve().parent / 'figures'
ink = 'black'
parts = []
add = parts.append


def label(x,y,s,size=20,bold=False,color=ink):
    lines = s.split('|')
    for i,line in enumerate(lines):
        cy = y+(i-(len(lines)-1)/2)*(size+6)+size*.34
        add(f'<text x="{x}" y="{cy}" text-anchor="middle" font-size="{size}" font-weight="{700 if bold else 400}" fill="{color}">{escape(line)}</text>')


def line(points,arrow=False):
    marker = ' marker-end="url(#tip)"' if arrow else ''
    add(f'<polyline points="{" ".join(f"{x},{y}" for x,y in points)}" fill="none" stroke="{ink}" stroke-width="2.5"{marker}/>')


def flow(points,x,y,text):
    line(points,True)
    label(x,y,text,19)


def actor(x,y):
    add(f'<rect x="{x-104}" y="{y-53}" width="208" height="106" fill="white" stroke="{ink}" stroke-width="3"/>')
    label(x,y,'Business user',22,True)


def process(x,y,num,name,r=88):
    add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="white" stroke="{ink}" stroke-width="3"/>')
    label(x,y-39,num,20,True,ink)
    label(x,y+13,name,20,True)


def store(x,y,num,name):
    for dy in [-39,39]:
        line([(x-156,y+dy),(x+156,y+dy)])
    label(x,y-13,num,18,True,ink)
    label(x,y+13,name,19,True)


def page(n,name,h):
    parts.clear()
    add(f'<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="{h}" viewBox="0 0 1320 {h}" font-family="DejaVu Sans,sans-serif"><title>Hisabiya • {escape(name)}</title>')
    add('<defs><marker id="tip" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0 0 L10 4 L0 8 Z" fill="black"/></marker></defs><rect width="100%" height="100%" fill="white"/>')
    label(660,43,f'HISABIYA     /     DFD {n}',19,True,ink)
    label(660,93,name,34,True)
    line([(45,136),(1275,136)])


def save(n):
    (folder/f'dfd-{n+1:02}.svg').write_text('\n'.join(parts+['</svg>','']))


page(0,'System context',770)
actor(172,374)
process(1080,374,'0','Hisabiya|accounting system',158)
flow([(276,340),(925,340)],602,262,'Account, contact and product details • Invoices and bills|Receipts and payments • Journal and expense details|Report requests')
flow([(925,408),(276,408)],602,474,'Vouchers or validation errors|Stock levels, outstanding balances and trial balance')
line([(45,599),(1275,599)])
add('<rect x="125" y="637" width="90" height="54" fill="white" stroke="black" stroke-width="2.5"/>')
add('<circle cx="481" cy="664" r="33" fill="white" stroke="black" stroke-width="2.5"/>')
for y in [643,685]:
    line([(742,y),(864,y)])
line([(1065,664),(1185,664)],True)
for x,caption in zip([170,481,803,1125],['External entity','Process','Data store','Data flow']):
    label(x,729,caption,20,True)
save(0)

def landscape(n, title):
    page(n, title, 1150)
    parts[0] = parts[0].replace('1320', '1680')
    parts[2:] = []
    label(840,45,f'HISABIYA     /     DFD {n}',20,True)
    label(840,94,title,34,True)
    line([(45,136),(1635,136)])


def connect(a,b,x,y,text):
    """Clip each arrow to the boundaries of the two symbols."""
    from math import hypot
    def edge(p,q):
        cx,cy,r = p
        dx,dy = q[0]-cx,q[1]-cy
        f = r/hypot(dx,dy) if r else 1/max(abs(dx)/104,abs(dy)/53)
        return cx+dx*f,cy+dy*f
    flow([edge(a,b),edge(b,a)],x,y,text)


landscape(1,'Business processes and data stores')
user = (166,610,0)
actor(*user[:2])
records = (493,255,93)
trade = (575,455,96)
payments = (565,875,96)
journal = (1075,605,106)
reports = (1415,915,103)
for (x,y,r),num,name in [
    (records,'1.0','Maintain|records'),(trade,'2.0','Record sales|and purchases'),
    (payments,'3.0','Apply|payments'),(journal,'4.0','Post journal|entries'),
    (reports,'5.0','Prepare|reports')]:
    process(x,y,num,name,r)
store(1060,236,'D1','Business records')
store(1430,405,'D2','Trade and stock records')
store(984,933,'D3','Payment allocations')
store(1440,690,'D4','Journal')
connect(user,records,191,380,'Account, contact|and product details')
connect(user,trade,377,459,'Invoices|and bills')
connect(user,payments,283,799,'Receipts and|payments')
flow([(270,591),(969,591)],556,572,'Journal and expense details')
flow([(969,629),(270,629)],557,652,'Voucher or validation error')
flow([(137,663),(137,1031),(1252,1031),(1327,969)],755,1010,'Report requests')
flow([(1415,1018),(1415,1095),(67,1095),(67,663)],810,1073,'Stock levels, outstanding balances and trial balance')
flow([(586,248),(904,248)],747,226,'Updated records')
flow([(951,275),(656,403)],712,307,'Products and contacts')
flow([(1075,275),(1075,498)],1157,375,'Account rules')
flow([(671,445),(1274,405)],891,405,'Items and amounts')
connect(trade,journal,762,554,'Trade entries')
connect(payments,journal,882,791,'Settlement entries')
flow([(660,891),(828,928)],761,866,'Applied amounts')
flow([(1140,928),(1312,918)],1227,896,'Settlements')
flow([(1177,634),(1284,666)],1245,612,'Balanced|postings')
flow([(1440,729),(1431,813)],1524,770,'Movements')
flow([(1586,405),(1625,405),(1625,915),(1519,915)],1550,827,'Stock and|invoices')
# Break the crossing line where account rules pass over the document flow.
add('<path d="M1075 406 V428" stroke="white" stroke-width="10"/>')
line([(1075,405),(1075,429)])
# A second reference to D2 keeps the credit-document lookup local to payments.
store(575,708,'D2','Trade and stock records')
flow([(565,747),(565,779)],666,766,'Credit documents')
save(1)

landscape(2,'Process 4.0  /  Post journal entries')
actor(166,610)
process(490,300,'2.0','Record sales|and purchases',96)
process(490,888,'3.0','Apply|payments',96)
process(801,610,'4.1','Validate|entry details',109)
process(1190,365,'4.2','Balance debits|and credits',112)
process(1440,715,'4.3','Record|voucher',103)
store(823,226,'D1','Business records')
store(1039,904,'D4','Journal')
flow([(270,586),(694,586)],485,560,'Journal and expense details')
flow([(694,634),(270,634)],485,660,'Validation error')
flow([(801,265),(801,500)],884,370,'Account rules')
connect((490,300,96),(801,610,109),570,471,'Trade entries')
connect((490,888,96),(801,610,109),756,789,'Settlement entries')
connect((801,610,109),(1190,365,112),941,432,'Validated entries')
connect((1190,365,112),(1440,715,103),1428,527,'Balanced lines')
flow([(1354,772),(1120,865)],1185,771,'Balanced postings')
flow([(1440,818),(1440,1055),(166,1055),(166,663)],798,1031,'Voucher')
save(2)

# Print one landscape A4 page per level when requested.
if __name__ == '__main__':
    import sys
    if '--pdf' in sys.argv:
        from subprocess import run
        from tempfile import TemporaryDirectory
        with TemporaryDirectory() as tmp:
            pages = []
            for level, top in enumerate([24, 11, 11], 1):
                pages.append(f'{tmp}/{level}.pdf')
                run(['rsvg-convert', '-f', 'pdf', '--page-width=297mm',
                     '--page-height=210mm', '-w', '275mm', f'--top={top}mm',
                     '--left=11mm', folder/f'dfd-{level:02}.svg', '-o', pages[-1]], check=True)
            run(['pdfunite', *pages, f'{tmp}/all.pdf'], check=True)
            (folder.parent/'Hisabiya-DFD.pdf').write_bytes(Path(tmp,'all.pdf').read_bytes())
