"""Synthetic checks. No network or real document inputs."""
from tempfile import TemporaryDirectory
from pathlib import Path
import json
import zipfile
import pymupdf
import library as lib


def fixture(root):
    lib.run(root,'init')
    path=root/'Markdown'/'Sample.md'
    path.write_text('# Training\n\n## Device\nLeft ventricular assist device. EF ≥ 40%.\n\nExcept for synthetic exclusion.',encoding='utf8')
    key=lib.extract(root,path,False)
    meta=root/'Metadata'/(key+'.json')
    info=lib.read(meta)
    info['allowProvider']=True
    lib.write(meta,lib.encode(info))
    data,_=lib.prepare(root,key)
    record=json.loads(data)['records'][0]
    assert record['printedPage'] is None and record['pdfPage'] is None
    assert record['section']==['Training','Device'] and '≥ 40%' in record['body']
    assert 'Except' in record['body']
    lib.run(root,lib.digest(data),key)
    return next((root/'Exports').glob('*.zip'))


def check():
    with TemporaryDirectory() as tmp:
        root=Path(tmp)
        out=fixture(root)
        with zipfile.ZipFile(out) as z:
            assert lib.digest(z.read('knowledge.v1'))==z.read('review.sha256').decode()
        md=next((root/'Markdown').glob('*.md'))
        draft=next((root/'Reports').glob('*.json'))
        stamp=draft.stat().st_mtime_ns
        key=lib.extract(root,md,False)
        assert stamp==draft.stat().st_mtime_ns
        before=lib.digest(lib.prepare(root,key)[0])
        md.write_text('Changed')
        lib.extract(root,md,False)
        try:
            lib.run(root,before,key)
        except ValueError:
            pass
        else:
            raise AssertionError('stale review accepted')
        pdf=root/'PDFs'/'test.pdf'
        with pymupdf.open() as doc:
            for i in range(3):
                page=doc.new_page()
                page.insert_text((40,30),'Repeated header')
                page.insert_text((340,150),'Right column after left')
                page.insert_text((40,200),'Left column dose 1.25 mg')
            doc.save(pdf)
        pdf_id=lib.extract(root,pdf,False)
        pages=lib.read(root/'Reports'/lib.read(root/'Index'/(pdf_id+'.json'))['draft'])['pages']
        assert [p['pdfPage'] for p in pages]==[1,2,3]
        assert all(p['printedPage'] is None and p['text'].startswith('Left') and '1.25 mg' in p['text']
                   and p['removedMargins']==['Repeated header'] for p in pages)
        data,_=lib.prepare(root,pdf_id,'2-3')
        selected=json.loads(data)['records']
        assert selected[0]['pdfPage']==2 and selected[1]['id'] in selected[0]['adjacent']
        report=root/'Reports'/lib.read(root/'Index'/(pdf_id+'.json'))['draft']
        info=lib.read(report)
        info['pages'][0]['printedPage']=98
        lib.write(report,lib.encode(info))
        try:
            lib.prepare(root,pdf_id)
        except ValueError:
            pass
        else:
            raise AssertionError('inferred printed page accepted')
        print('Synthetic extraction, review and export passed')


if __name__=='__main__':
    check()
