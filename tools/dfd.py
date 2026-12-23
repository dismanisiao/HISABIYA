"""Generate the three logical DFDs. Run from any directory with Python 3."""
from html import escape
from pathlib import Path

folder = Path(__file__).resolve().parents[1]/'docs/architecture/accounting/figures'
ink, teal = '#143049', '#056c65'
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
    add(f'<rect x="{x-104}" y="{y-53}" width="208" height="106" fill="#f1f5fa" stroke="{ink}" stroke-width="3"/>')
    label(x,y,'Business user',22,True)


def process(x,y,num,name,r=88):
    add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#e6f6f2" stroke="{teal}" stroke-width="3"/>')
    label(x,y-39,num,20,True,teal)
    label(x,y+13,name,20,True)


def store(x,y,num,name):
    for dy in [-39,39]:
        line([(x-156,y+dy),(x+156,y+dy)])
    label(x,y-13,num,18,True,teal)
    label(x,y+13,name,19,True)


def page(n,name,h):
    parts.clear()
    add(f'<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="{h}" viewBox="0 0 1320 {h}" font-family="DejaVu Sans,sans-serif"><title>Hisabiya • {escape(name)}</title>')
    add('<defs><marker id="tip" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0 0 L10 4 L0 8 Z" fill="#143049"/></marker></defs><rect width="100%" height="100%" fill="white"/>')
    label(660,43,f'HISABIYA     /     DFD {n}',19,True,teal)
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
add('<rect x="125" y="637" width="90" height="54" fill="#f1f5fa" stroke="#143049" stroke-width="2.5"/>')
add('<circle cx="481" cy="664" r="33" fill="#e6f6f2" stroke="#056c65" stroke-width="2.5"/>')
for y in [643,685]:
    line([(742,y),(864,y)])
line([(1065,664),(1185,664)],True)
for x,caption in zip([170,481,803,1125],['External entity','Process','Data store','Data flow']):
    label(x,729,caption,20,True)
save(0)

page(1,'Business processes and data stores',1490)
for y,num,name in [(267,'1.0','Maintain|records'),(520,'2.0','Record trade|documents'),(773,'4.0','Post journal|entries'),(1026,'3.0','Apply|payments'),(1279,'5.0','Prepare|reports')]:
    actor(145,y)
    process(635,y,num,name)
for y,num,name in [(267,'D1','Business records'),(457,'D1','Business records'),(583,'D2','Trade and stock records'),(710,'D1','Business records'),(836,'D4','Journal'),(963,'D2','Trade and stock records'),(1089,'D3','Payment allocations'),(1179,'D2','Trade and stock records'),(1279,'D3','Payment allocations'),(1379,'D4','Journal')]:
    store(1110,y,num,name)
for y,s in [(267,'Account, contact|and product details'),(520,'Invoices and bills'),(1026,'Receipts and payments')]:
    flow([(249,y),(546,y)],397,y-38,s)
flow([(724,267),(953,267)],837,245,'Updated records')
flow([(954,457),(780,457),(780,487),(717,487)],865,437,'Products and contacts')
flow([(717,553),(750,553),(750,583),(953,583)],863,562,'Items and amounts')
flow([(635,609),(635,684)],780,646,'Trade entries')
flow([(635,937),(635,862)],780,898,'Settlement entries')
flow([(249,747),(550,747)],400,726,'Journal and expense details')
flow([(550,799),(249,799)],400,832,'Voucher or validation error')
flow([(954,710),(782,710),(782,742),(718,742)],864,690,'Account rules')
flow([(718,804),(750,804),(750,836),(953,836)],861,816,'Balanced postings')
flow([(954,963),(780,963),(780,995),(718,995)],863,941,'Credit documents')
flow([(718,1057),(750,1057),(750,1089),(953,1089)],865,1068,'Applied amounts')
flow([(249,1253),(550,1253)],400,1231,'Report requests')
flow([(550,1305),(249,1305)],400,1352,'Stock levels, outstanding|balances and trial balance')
flow([(954,1179),(765,1179),(765,1230),(709,1230)],856,1158,'Stock and invoices')
flow([(954,1279),(724,1279)],838,1258,'Settlements')
flow([(954,1379),(744,1379),(744,1328),(709,1328)],855,1358,'Account totals')
label(660,1460,'Repeated symbols with the same name or ID refer to the same entity or store.',17,False,teal)
save(1)

page(2,'Process 4.0  /  Post journal entries',1160)
process(170,278,'2.0','Record trade|documents')
process(170,830,'3.0','Apply|payments')
actor(170,554)
process(657,554,'4.1','Validate|entry details')
store(1107,271,'D1','Business records')
flow([(259,278),(525,278),(525,452),(596,452),(596,490)],393,255,'Trade entries')
flow([(259,830),(460,830),(460,656),(596,656),(596,618)],363,808,'Settlement entries')
flow([(274,534),(571,534)],405,489,'Journal and|expense details')
flow([(571,574),(274,574)],396,604,'Validation error')
flow([(951,271),(657,271),(657,465)],801,248,'Account rules')
process(1107,554,'4.2','Balance|debits and|credits',106)
flow([(746,554),(1000,554)],867,532,'Validated entries')
process(1107,850,'4.3','Record|voucher')
flow([(1107,661),(1107,761)],982,710,'Balanced lines')
store(657,850,'D4','Journal')
flow([(1018,850),(814,850)],912,827,'Balanced postings')
flow([(1107,939),(1107,1026),(40,1026),(40,554),(65,554)],602,1002,'Voucher')
label(660,1100,'Processes 2.0 and 3.0 supply entries from the Level 1 diagram.',18,False,teal)
save(2)
