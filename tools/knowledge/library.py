"""Local, review-gated chapter packages. Never read the application export."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import zipfile
from collections import Counter

VERSION = 1
EXTRACTOR = 2
FOLDERS = 'PDFs Markdown Figures Tables Metadata Index Exports Reports'.split()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2).encode()


def write(path, data):
    temp = path.with_suffix(path.suffix + '.part')
    temp.write_bytes(data)
    temp.replace(path)


def read(path, default=None):
    return json.loads(path.read_bytes()) if path.exists() else default


def reading_order(blocks, width):
    # Only split when both columns have independent blocks. Full-width
    # headings, tables and captions separate the horizontal bands.
    ordered, band = [], []
    def flush():
        for side in (0, 1):
            ordered.extend(b for b in band if int(b[0] >= width * .48) == side)
        band.clear()
    for b in sorted(blocks, key=lambda x: (x[1], x[0])):
        if b[0] < width * .42 and b[2] > width * .58:
            flush()
            ordered.append(b)
        else:
            band.append(b)
    flush()
    return ordered


def layout_text(page, pdf, warnings):
    # Use line spans to preserve raised PDF numerals where the font marks
    # them as superscript. Many PDFs lack this flag. Preserve all other
    # characters verbatim and require visual review of the rendered page.
    blocks=[]
    for b in page.get_text('dict', flags=pdf.TEXTFLAGS_DICT & ~pdf.TEXT_PRESERVE_IMAGES)['blocks']:
        lines=[]
        for line in b.get('lines', []):
            spans=[]
            for span in line['spans']:
                raw=span['text']
                if span['flags'] & 1:
                    warnings.append('verify raised text')
                    raw=raw.translate(str.maketrans('0123456789+-','⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'))
                spans.append(raw)
            lines.append(''.join(spans))
        if lines:
            blocks.append((*b['bbox'], '\n'.join(lines)))
    return blocks


def pdf_pages(path, root, key, ocr):
    import pymupdf as pdf
    pages, edges = [], Counter()
    with pdf.open(path) as doc:
        if doc.needs_pass or not len(doc):
            raise ValueError('unreadable')
        for page in doc:
            num = page.number + 1
            warnings = ['verify reading order, formatting and page completeness']
            checkpoint=root/'Index'/f'{key}-{num}.page'
            if checkpoint.exists():
                saved=read(checkpoint)
                for text,marginal in saved['blocks']:
                    if marginal and text:
                        edges[text]+=1
                pages.append(saved)
                continue
            blocks = layout_text(page,pdf,warnings)
            if sum(len(b[4]) for b in blocks) < 40:
                warnings.append('sparse text or scan')
                if ocr:
                    tp = page.get_textpage_ocr(full=True, dpi=300)
                    blocks = page.get_text('blocks', textpage=tp)
                    warnings.append('OCR: verify every symbol and number')
            table_ids = []
            for i, table in enumerate(page.find_tables().tables):
                rows = table.extract()
                if not rows or len(set(map(len, rows))) != 1 or any(None in r for r in rows):
                    warnings.append('irregular or merged table cells')
                name = f'{key}-{num}-{i}.json'
                write(root/'Tables'/name, encode(rows))
                table_ids.append(name)
                warnings.append('compare table cells, units and footnotes with page')
            figures = []
            for i, img in enumerate(page.get_image_info()):
                box = pdf.Rect(img['bbox']) & page.rect
                if box.is_empty or min(box.width, box.height) < 36:
                    continue
                name = f'{key}-{num}-{i}.png'
                pix = page.get_pixmap(clip=box, matrix=pdf.Matrix(1.5, 1.5))
                write(root/'Figures'/name, pix.tobytes('png'))
                captions = [b for b in blocks if re.match(r'\s*fig(?:ure)?[. ]', b[4], re.I)]
                near = min(captions, key=lambda b: abs(b[1]-box.y1), default=None)
                figures.append(dict(file=name, caption=' '.join(near[4].splitlines()).strip() if near else ''))
                warnings.append('verify image boundaries and caption match')
            content = []
            for b in reading_order(blocks, page.rect.width):
                text = b[4].strip()
                marginal = b[3] < page.rect.height*.08 or b[1] > page.rect.height*.92
                if marginal and text:
                    edges[text] += 1
                content.append((text, marginal))
            pages.append(dict(pdfPage=num, printedPage=None, figures=figures, tables=table_ids,
                              warnings=sorted(set(warnings)), blocks=content))
            write(checkpoint,encode(pages[-1]))
    for page in pages:
        kept, removed = [], []
        for text, marginal in page.pop('blocks'):
            if marginal and edges[text] >= max(3, len(pages)*.6):
                removed.append(text)
            else:
                kept.append(text)
        page['removedMargins'] = removed
        def heading(text):
            if len(text)<120 and '\n' not in text:
                if re.match(r'^chapter\s+\d+',text,re.I):
                    return '# '+text
                if re.match(r'^\d+\.\d+\s+\D',text) or (text.isupper() and len(text.split())>=2):
                    return '## '+text
            return text
        page['text'] = '\n\n'.join(heading(t) for t in kept)
    return pages


def extract(root, path, ocr):
    key = digest(path.relative_to(root).as_posix().encode())[:20]
    h = hashlib.sha256()
    with path.open('rb') as f:
        for buf in iter(lambda: f.read(1 << 20), b''):
            h.update(buf)
    version = h.hexdigest()
    stem = f'{key}-{version[:16]}-v{EXTRACTOR}' + ('-ocr' if ocr else '')
    draft = root/'Reports'/(stem+'.json')
    meta = root/'Metadata'/(key+'.json')
    if not draft.exists():
        if path.suffix.lower() == '.pdf':
            pages = pdf_pages(path, root, stem, ocr)
        else:
            pages = [dict(pdfPage=None, printedPage=None, text=path.read_text(encoding='utf-8-sig'),
                          tables=[], figures=[], warnings=[])]
        for page in pages:
            if not page['text'].strip() or re.search(r'\ufffd|\x00|\(cid:\d+\)', page['text']):
                page['warnings'].append('missing or damaged text')
        write(draft, encode(dict(sourceId=key, sourceVersion=version, pages=pages)))
    if not meta.exists():
        write(meta, encode(dict(title=path.stem, sourceType='note' if path.suffix.lower()!='.pdf' else 'textbook',
                                edition='', publicationYear=None, chapter='', topic='', subtopic='',
                                abbreviations=[], keywords=[], allowProvider=False)))
    # An older approved package must never silently represent changed input.
    index=root/'Index'/(key+'.json')
    if read(index,{}).get('draft')!=draft.name:
        write(index,encode(dict(draft=draft.name, version=version, count=len(read(draft)['pages']),
                                pdf=path.suffix.lower()=='.pdf')))
    return key


def chunks(text, target=1600):
    hierarchy, buf, fenced = [], [], False
    for paragraph in re.split(r'\n\s*\n|\n(?=#{1,6} )', text.strip()):
        heading = re.match(r'^(#{1,6})\s+([^\n]+)(?:\n|$)', paragraph) if not fenced else None
        if heading:
            if buf:
                yield hierarchy, '\n\n'.join(buf)
            hierarchy = hierarchy[:len(heading[1])-1]+[heading[2].strip()]
            paragraph, buf = paragraph[heading.end():], []
        qualifier = re.match(r'(except|unless|however|avoid|contraindicat|caution|limitations?|evidence|but\b)', paragraph, re.I)
        if buf and not fenced and not qualifier and sum(map(len, buf))+len(paragraph)>target:
            yield hierarchy, '\n\n'.join(buf)
            buf = []
        if paragraph.strip():
            buf.append(paragraph.strip())
        if paragraph.count('```') % 2:
            fenced = not fenced
    if buf:
        yield hierarchy, '\n\n'.join(buf)


def prepare(root, key, span=None):
    index = read(root/'Index'/(key+'.json'))
    draft = read(root/'Reports'/index['draft'])
    meta = read(root/'Metadata'/(key+'.json'))
    if draft['sourceId'] != key or draft['sourceVersion'] != index['version']:
        raise ValueError('source changed')
    def line(s):
        return isinstance(s,str) and len(s)<500 and not re.search(r'[\r\n]',s)
    if (not line(meta['title']) or not meta['title'].strip() or not line(meta['edition']) or
            type(meta['allowProvider']) is not bool or not isinstance(meta['keywords'],list) or
            not all(map(line,meta['keywords'])) or type(meta['publicationYear']) not in (type(None),int)):
        raise ValueError('metadata')
    if meta['sourceType'] not in ('textbook','trial','guideline','review','note','question-bank'):
        raise ValueError('source type')
    if meta['sourceType']=='question-bank':
        raise ValueError('use the existing licensed bank importer')
    if len(draft['pages'])!=index['count']:
        raise ValueError('page missing')
    low,high=1,index['count']
    package_id=key
    if span:
        low,high=map(int,span.split('-'))
        if not 1<=low<=high<=index['count']:
            raise ValueError('PDF range')
        package_id=digest(f'{key}:{low}:{high}'.encode())[:20]
        meta['title']+=f' (PDF {low}–{high})'
    records, assets = [], {}
    for n, page in enumerate(draft['pages'], 1):
        if not low<=n<=high:
            continue
        if page['pdfPage'] != (n if index['pdf'] else None) or re.search(r'\ufffd|\x00|\(cid:\d+\)',page['text']):
            raise ValueError('page numbering or text damage')
        printed = page['printedPage']
        if printed is not None and (page.get('printedVerified') is not True or not (
                type(printed) is int and printed>0 or isinstance(printed,str) and
                re.fullmatch(r'[ivxlcdm]+',printed,re.I))):
            raise ValueError('unverified printed page')
        links = []
        for item in page['figures']:
            name = item['file']
            if Path(name).name != name or not name.startswith(key+'-') or not item['caption'] or not line(item['caption']):
                raise ValueError('figure')
            assets[name] = (root/'Figures'/name).read_bytes()
            links.append(dict(file=name, caption=item['caption'], sha256=digest(assets[name])))
        tables = []
        for name in page['tables']:
            if Path(name).name != name or not name.startswith(key+'-'):
                raise ValueError('table')
            rows = read(root/'Tables'/name)
            if not rows or len(set(map(len,rows)))!=1 or any(not isinstance(c,str) for row in rows for c in row):
                raise ValueError('table needs correction')
            tables.append(rows)
        parts = list(chunks(page['text']))
        if not parts:
            raise ValueError('empty page')
        for i, (section, body) in enumerate(parts):
            if len(body)>50000 or not all(map(line,section)) or 'refimg://' in body.lower():
                raise ValueError('check passage formatting')
            content = digest(body.encode())
            records.append(dict(id=f'{package_id}:{n}:{i}', parentId=f'{package_id}:{n}', body=body,
                section=section, pdfPage=page['pdfPage'], printedPage=page['printedPage'],
                printedVerified=printed is not None, contentHash=content, figures=links, tables=tables if i==0 else [],
                extractionConfidence=None, reviewStatus='reviewed'))
    for i,r in enumerate(records):
        r['adjacent']=[records[j]['id'] for j in (i-1,i+1) if 0<=j<len(records)]
    payload = encode(dict(schemaVersion=VERSION, sourceId=package_id, originalSourceId=key, sourceVersion=index['version'],
                          metadata=meta, records=records))
    return payload, assets


def run(root, command, key=None, ocr=False, span=None):
    if root.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError('use a private directory outside the checkout')
    for folder in FOLDERS:
        (root/folder).mkdir(parents=True,exist_ok=True)
    if command=='init':
        return
    if command=='scan':
        seen = set()
        failed = 0
        for folder in ('PDFs','Markdown'):
            for path in sorted((root/folder).iterdir()):
                if path.is_symlink() or path.suffix.lower() not in ('.pdf','.md','.txt'):
                    continue
                try:
                    source = extract(root,path,ocr)
                    version = read(root/'Index'/(source+'.json'))['version']
                    print(source, 'duplicate' if version in seen else 'draft')
                    seen.add(version)
                except Exception as err:
                    failed += 1
                    print('Review required:', type(err).__name__)
        if failed:
            raise ValueError('incomplete scan')
        return
    if not re.fullmatch('[0-9a-f]{20}',key or ''):
        raise ValueError('source ID')
    payload, assets = prepare(root,key,span)
    fingerprint = digest(payload)
    if command=='validate':
        print('Review fingerprint',fingerprint)
        return
    if command!=fingerprint:
        raise ValueError('review fingerprint does not match')
    if (len(assets)>510 or len(payload)+sum(map(len,assets.values()))>16*1024*1024 or
            len(json.loads(payload)['records'])>5000):
        raise ValueError('export smaller chapters')
    out = root/'Exports'/f'{key}-{fingerprint[:16]}.systole.zip'
    temp = out.with_suffix('.part')
    with zipfile.ZipFile(temp,'w',compression=zipfile.ZIP_STORED) as z:
        z.writestr('knowledge.v1',payload)
        z.writestr('review.sha256',fingerprint)
        for name, data in assets.items():
            z.writestr(name,data)
    temp.replace(out)
    print('Exported',key)


if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root',type=Path)
    parser.add_argument('command',choices=['init','scan','validate','export'])
    parser.add_argument('source',nargs='?')
    parser.add_argument('--reviewed',help='exact fingerprint after reviewing content and permissions')
    parser.add_argument('--pages',help='inclusive PDF range such as 20-45')
    parser.add_argument('--ocr',action='store_true')
    args=parser.parse_args()
    if args.command=='export' and not re.fullmatch('[0-9a-f]{64}',args.reviewed or ''):
        parser.error('export requires the reviewed fingerprint')
    try:
        run(args.root.resolve(),args.reviewed if args.command=='export' else args.command,args.source,args.ocr,args.pages)
    except Exception as exc:
        sys.exit('Processing stopped. Review the source and metadata. '+type(exc).__name__)
