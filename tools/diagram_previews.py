"""Build standalone SVG summaries of the Markdown diagrams with Python 3."""
from pathlib import Path
from html import escape
import re

root = Path(__file__).resolve().parents[1] / 'docs/architecture/accounting'
images = root / 'figures'
images.mkdir(exist_ok=True)


def render(title, source, path, number):
    er = source.startswith('erDiagram')
    rows = []
    if er:
        for parent, left, link, right, child, key in re.findall(
                r'    (\w+) (\S{2})([-.]{2})(\S{2}) (\w+) : "([^"]+)"', source):
            rows.append((parent, key, child, '1' if left == '||' else '0..1',
                         '0..1' if right == 'o|' else '0..*'))
    else:
        nodes = {}
        for line in source.splitlines():
            if '-->' in line:
                start, label, end = line.split('|')
                rows.append((re.match(r'\w+',start.strip())[0], label, re.match(r'\w+',end.strip())[0], '', ''))
        for start, label in re.findall(r'\b(\w+)\(?\[\(?([^\]\n]+?)\)?\]', source, re.M):
            nodes[start] = label
        rows = [(nodes[a],b,nodes[c],d,e) for a,b,c,d,e in rows]
    assert rows
    height = 158+82*len(rows)
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="{height}" viewBox="0 0 1280 {height}" font-family="DejaVu Sans,sans-serif">',
           f'<title>{escape(title)}</title>', '<rect width="100%" height="100%" fill="#f4f8fb"/>']

    def text(x,y,value,size,color='#16364b',weight=400,anchor='middle'):
        svg.append(f'<text x="{x}" y="{y}" text-anchor="{anchor}" fill="{color}" font-size="{size}" font-weight="{weight}">{escape(value)}</text>')

    text(32,36,'HISABIYA     /     '+('RELATIONSHIPS' if er else 'DATA FLOW')+f'     /     {number:02}',16,'#087565',700,'start')
    text(32,78,title,30,weight=700,anchor='start')
    labels = ('PARENT TABLE','FOREIGN KEY IN CHILD','CHILD TABLE') if er else ('FROM','DATA','TO')
    for x,value in zip((191,640,1089),labels):
        text(x,119,value,15,'#50677c',700)
    for i,(a,b,c,d,e) in enumerate(rows):
        y = 172+i*82
        for x,name,color,ink in [(26,a,'#14364e','white'),(924,c,'#d4efe9','#085b52')]:
            svg.append(f'<rect x="{x}" y="{y-32}" width="330" height="64" rx="10" fill="{color}"/>')
            text(x+165,y+6,name,min(19,480//len(name)),ink,700)
        text(640,y-7,b,min(19,835//len(b)))
        svg.append(f'<path d="M356 {y+10} H923" stroke="#18877b" stroke-width="2"/>')
        if er:
            text(384,y-4,d,15,'#087565',700)
            text(896,y-4,e,15,'#087565',700)
        else:
            svg.append(f'<path d="M923 {y+10} l-14 -7 v14 Z" fill="#18877b"/>')
    path.write_text('\n'.join(svg+['</svg>','']))


for stem in ['dfd','schema-erd']:
    doc = root / (stem+'.md')
    source = doc.read_text()
    blocks = list(re.finditer(r'```mermaid\n(.*?)\n```',source,re.S))
    for i,block in reversed(list(enumerate(blocks,1))):
        title = re.findall('^## (.*)$',source[:block.start()],re.M)[-1]
        image = images / f'{stem}-{i:02}.svg'
        render(title,block[1],image,i)
        ref = f'![{title}](figures/{image.name})'
        if ref not in source:
            replacement = ref+'\n\n<details>\n<summary>Full Mermaid diagram</summary>\n\n'+block[0]+'\n\n</details>'
            source = source[:block.start()]+replacement+source[block.end():]
    doc.write_text(source)
