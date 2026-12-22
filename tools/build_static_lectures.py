"""Build lecture konspekts written in the repo (data/src/cris-lectures.md) into data/learn/<id>.html and index.json entries.
Format: '=== id | date | title', then '!! review point' lines, then markdown body."""
import json, re, sys, markdown, html as H
SRC = sys.argv[1:] or ['data/src/cris-lectures.md']
idx = json.load(open('data/learn/index.json'))
NOTES = {
    'cris': 'Конспект склала Claude за тезами лекції й презентацією з Мудла (курс «Кризова психологія»). Слайди не переписано дослівно, а переказано простіше. Звіряй із презентацією перед заліком.',
    'teach': 'Конспект склала Claude за презентацією лекції Свір з Мудла і посібником Ляховець (2020), на якому побудовано лекції. Слайди не переписано дослівно, а переказано простіше. Звіряй із презентацією перед заліком.',
}
for src in SRC:
    t = re.sub(r'<!--.*?-->', '', open(src).read(), flags=re.S)
    for block in re.split(r'^=== ', t, flags=re.M)[1:]:
        head, body = block.split('\n', 1)
        lid, date, title = [x.strip() for x in head.split('|')]
        pts = re.findall(r'^!! (.+)$', body, re.M)
        body = re.sub(r'^!! .+\n', '', body, flags=re.M)
        src_note = NOTES.get(lid.split('-')[0], NOTES['cris'])
        note = ('<div class="callout gray">\n<p><span class="ci">ℹ️</span></p>\n<p>' + src_note + '</p>\n</div>\n')
        rev = ('<div class="callout blue">\n<p><span class="ci">🔁</span></p>\n<p><b>Головне для повторення</b></p>\n<ul>\n'
               + ''.join(f'<li>{H.escape(p)}</li>\n' for p in pts) + '</ul>\n</div>\n')
        html = note + rev + markdown.markdown(body.strip(), extensions=['sane_lists', 'tables'])
        open(f'data/learn/{lid}.html', 'w').write(html)
        words = len(re.sub('<[^>]+>', '', html).split())
        e = dict(id=lid, subject=lid.split('-')[0], kind='lecture', title=title, date=date, file=f'{lid}.html', points=len(pts), minutes=max(5, round(words/180)))
        for i, x in enumerate(idx):
            if x['id'] == lid: idx[i] = e; break
        else: idx.append(e)
        print(lid, words, 'words')
json.dump(idx, open('data/learn/index.json', 'w'), ensure_ascii=False, indent=1)
