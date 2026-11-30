#!/usr/bin/env python3
# Erzeugt die PDF-Dateien im Ordner docs: Projektvorstellung (aus projektvorstellung.html) und die
# Benutzeranleitung auf Deutsch und Englisch (aus den Markdown-Dateien im Hauptordner).
# Braucht nur Python und Google Chrome (zum Drucken), keine Pakete. Aufruf: python3 docs/make_pdfs.py
# Der Umwandler versteht genau das Markdown, das die Anleitungen benutzen.
import html
import os
import pathlib
import re
import subprocess
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT / 'docs'
REPO = 'https://github.com/Mucnese/quick-site-design/blob/main/'
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')

STYLE = '''
@page { size: A4; margin: 17mm 16mm 18mm; @bottom-center { content: counter(page) " / " counter(pages); font: 8.5pt "Helvetica Neue", Arial; color: #8a95a1; } }
body { margin: 0; font-family: "Helvetica Neue", Arial, sans-serif; font-size: 10pt; line-height: 1.48; color: #1c2430; }
h1 { font-size: 21pt; margin: 0 0 10px; }
h2 { font-size: 14pt; color: #14557f; border-bottom: 1.5px solid #4aa3df; padding-bottom: 3px; margin: 20px 0 8px; break-after: avoid; }
h3 { font-size: 11pt; margin: 14px 0 5px; break-after: avoid; }
h4 { font-size: 10pt; margin: 10px 0 4px; break-after: avoid; }
p { margin: 0 0 8px; }
ul, ol { margin: 0 0 8px; padding-left: 18px; }
ol { padding-left: 24px; }
li { margin-bottom: 3px; }
li > ul, li > ol { margin: 3px 0 0; }
a { color: #14557f; text-decoration: none; }
code { font-family: Menlo, monospace; font-size: 8.8pt; background: #f0f3f6; padding: 0 2px; border-radius: 2px; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; margin: 4px 0 10px; font-size: 9pt; }
th, td { border: 1px solid #d5dce3; padding: 3px 6px; text-align: left; vertical-align: top; overflow-wrap: break-word; }
td:first-child, th:first-child { min-width: 62px; }
td code { overflow-wrap: normal; }
th { background: #eef3f7; }
tr { break-inside: avoid; }
hr { border: 0; margin: 4px 0; }
'''


def slug(text):
    t = re.sub(r'[`*\[\]]', '', text).strip().lower()
    t = re.sub(r'\([^)]*(\.md|http)[^)]*\)', '', t)
    t = re.sub(r'[^\w\- ]', '', t)
    return t.replace(' ', '-')


def link_target(url):
    if url.startswith('#') or re.match(r'[a-z]+:', url):
        return url
    return REPO + url


def inline(text):
    codes = []

    def keep(m):
        codes.append('<code>' + html.escape(m.group(1)) + '</code>')
        return '\x00%d\x00' % (len(codes) - 1)

    t = re.sub(r'`([^`]*)`', keep, text)
    t = html.escape(t, quote=False)
    t = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', lambda m: '<a href="%s">%s</a>' % (html.escape(link_target(m.group(2))), m.group(1)), t)
    t = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])', r'<em>\1</em>', t)
    return re.sub(r'\x00(\d+)\x00', lambda m: codes[int(m.group(1))], t)


ITEM = re.compile(r'^(\s*)([-*]|\d+\.)\s+(.*)$')


def markdown(source):
    lines = source.split('\n')
    out, i = [], 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
            continue
        head = re.match(r'^(#{1,4})\s+(.*)$', line)
        if head:
            n = len(head.group(1))
            out.append('<h%d id="%s">%s</h%d>' % (n, slug(head.group(2)), inline(head.group(2)), n))
            i += 1
        elif re.match(r'^---+\s*$', line):
            out.append('<hr>')
            i += 1
        elif line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                rows.append([c.strip() for c in re.split(r'(?<!\\)\|', lines[i].strip().strip('|'))])
                i += 1
            body = [r for r in rows[1:] if not all(re.match(r'^:?-+:?$', c) for c in r)]
            table = '<table><tr>' + ''.join('<th>%s</th>' % inline(c) for c in rows[0]) + '</tr>'
            table += ''.join('<tr>' + ''.join('<td>%s</td>' % inline(c) for c in r) + '</tr>' for r in body)
            out.append(table + '</table>')
        elif ITEM.match(line):
            items = []                                   # (Einrückung, nummeriert, Text)
            while i < len(lines):
                m = ITEM.match(lines[i])
                if m:
                    items.append([len(m.group(1)), m.group(2)[0].isdigit(), m.group(3)])
                elif lines[i].strip() and lines[i].startswith(' ') and items:
                    items[-1][2] += ' ' + lines[i].strip()
                elif not lines[i].strip() and i + 1 < len(lines) and (ITEM.match(lines[i + 1]) or lines[i + 1].startswith('  ')):
                    pass
                else:
                    break
                i += 1
            stack = []                                   # offene Listen: (Einrückung, Tag)
            for indent, numbered, text in items:
                tag = 'ol' if numbered else 'ul'
                while stack and indent < stack[-1][0]:
                    out.append('</li></%s>' % stack.pop()[1])
                if stack and indent == stack[-1][0] and stack[-1][1] != tag:
                    out.append('</li></%s>' % stack.pop()[1])
                if not stack or indent > stack[-1][0]:
                    out.append('<%s><li>%s' % (tag, inline(text)))
                    stack.append((indent, tag))
                else:
                    out.append('</li><li>%s' % inline(text))
            while stack:
                out.append('</li></%s>' % stack.pop()[1])
        else:
            para = [line.strip()]
            i += 1
            while i < len(lines) and lines[i].strip() and not re.match(r'^(#|\||---)', lines[i]) and not ITEM.match(lines[i]):
                para.append(lines[i].strip())
                i += 1
            out.append('<p>%s</p>' % inline(' '.join(para)))
    return '\n'.join(out)


def to_pdf(page, target):
    # Chrome beendet sich nach dem Drucken nicht immer selbst: warten, bis die Datei vollständig ist, dann schließen
    if target.exists():
        target.unlink()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        chrome = subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--user-data-dir=' + profile, '--no-first-run',
                                   '--disable-background-networking', '--no-pdf-header-footer', '--print-to-pdf=' + str(target),
                                   page.as_uri()], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        end = time.time() + 90
        try:
            while time.time() < end and not (target.exists() and target.read_bytes().rstrip().endswith(b'%%EOF')):
                time.sleep(0.3)
        finally:
            chrome.terminate()
            try:
                chrome.wait(timeout=15)
            except subprocess.TimeoutExpired:
                chrome.kill()
    if not target.exists():
        raise SystemExit('Chrome hat keine PDF-Datei geschrieben: ' + target.name)
    print(target.relative_to(ROOT), target.stat().st_size // 1024, 'KB')


def guide(source, target, title, lang):
    body = markdown((ROOT / source).read_text(encoding='utf-8'))
    doc = '<!DOCTYPE html><html lang="%s"><head><meta charset="utf-8"><title>%s</title><style>%s</style></head><body>%s</body></html>' % (
        lang, title, STYLE, body)
    with tempfile.TemporaryDirectory() as tmp:
        page = pathlib.Path(tmp) / 'guide.html'
        page.write_text(doc, encoding='utf-8')
        to_pdf(page, DOCS / target)


if __name__ == '__main__':
    to_pdf(DOCS / 'projektvorstellung.html', DOCS / 'Quick-Site-Design_Projektvorstellung.pdf')
    guide('BENUTZERANLEITUNG.md', 'Quick-Site-Design_Benutzeranleitung.pdf', 'Quick-Site-Design – Benutzeranleitung', 'de')
    guide('USER-GUIDE.en.md', 'Quick-Site-Design_User-Guide.pdf', 'Quick-Site-Design – User guide', 'en')
