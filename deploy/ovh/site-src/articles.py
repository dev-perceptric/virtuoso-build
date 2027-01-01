import html
import json
import os
import re
import struct
from datetime import datetime
from zoneinfo import ZoneInfo

import flows

CONTENT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content')
TOOLS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tools.json')
SITE_URL = 'https://virtuosobuild.com'
PUBLISH_ZONE = ZoneInfo('America/New_York')
PUBLISH_HOUR = 9
GROUPS = ['Sales', 'Support', 'Payments', 'Operations', 'Marketing']
FLOW_MARK = '{{flow}}'
BANNER_MARK = '{{banner}}'
SIGN_UP = 'https://automations.virtuosobuild.com/sign-up'

HUBS = {
    '/how-to/': {
        'title': 'How-to guides',
        'eye': 'How-to guides',
        'h1': 'How-to guides for AI automation, Chat and workflows.',
        'lede': 'Short, tested guides for getting answers, moving automations and putting AI to work across the apps your business already uses.',
        'desc': 'Step-by-step VirtuosoBuild guides: ask questions across your apps, move automations from Zapier and put AI agents to work.',
    },
    '/best/': {
        'title': 'Best tools, compared',
        'eye': 'Comparisons',
        'h1': 'Best automation and AI agent tools, compared.',
        'lede': 'Side-by-side comparisons of automation and AI agent tools, with what each one is good at and where it falls short.',
        'desc': 'Fair, dated comparisons of automation and AI agent tools, including Zapier alternatives for AI agents.',
    },
    '/mcp/': {
        'title': 'MCP guides',
        'eye': 'MCP guides',
        'h1': 'MCP guides: connect Claude, ChatGPT and other AI assistants to your business apps.',
        'lede': 'Plain-English guides to MCP: what it is, how to connect Claude, ChatGPT and other assistants, and how to keep them safe.',
        'desc': 'Plain-English MCP guides: what an MCP server is and how to connect Claude, ChatGPT and other AI apps to your business tools safely.',
    },
    '/automations/': {
        'title': 'Automations',
        'eye': 'Automations',
        'h1': 'Ready-made automations for the tools your team relies on.',
        'lede': 'Choose a workflow and connect your accounts, then review each step before you publish. Every guide includes clear setup instructions and a flow you can use straight away.',
        'desc': 'Ready-made automations with step-by-step guides. Open a flow in VirtuosoBuild, connect your apps and test it before you publish.',
    },
}


def load():
    found = []
    for base, _, files in os.walk(CONTENT):
        for name in sorted(files):
            if name.endswith('.md'):
                found.append(read_article(os.path.join(base, name)))
    return sorted([a for a in found if is_live(a)], key=lambda a: a['id'])


def build_now():
    override = os.environ.get('BUILD_NOW')
    return datetime.fromisoformat(override) if override else datetime.now(PUBLISH_ZONE)


def is_live(a, now=None):
    if os.environ.get('SHOW_DRAFTS'):
        return True
    if a.get('status', 'published') == 'draft':
        return False
    if not a.get('publish_date'):
        return True
    now = now or build_now()
    due = datetime.fromisoformat(a['publish_date']).replace(hour=PUBLISH_HOUR, tzinfo=PUBLISH_ZONE)
    return now.astimezone(PUBLISH_ZONE) >= due


def hidden():
    found = []
    for base, _, files in os.walk(CONTENT):
        for name in sorted(files):
            if name.endswith('.md'):
                found.append(read_article(os.path.join(base, name)))
    return [a for a in found if not is_live(a)]


def scheduled():
    found = []
    for base, _, files in os.walk(CONTENT):
        for name in sorted(files):
            if name.endswith('.md'):
                found.append(read_article(os.path.join(base, name)))
    return sorted([a for a in found if a.get('status') != 'draft' and not is_live(a)], key=lambda a: a['publish_date'])


def hub_of(url):
    return '/' + url.strip('/').split('/')[0] + '/'


def render_markdown(text, known, root):
    return Converter(known, root).convert(text)


def render_body(a, converter):
    body = converter.convert(a['body']).replace(f'<p>{BANNER_MARK}</p>', trial_banner())
    return body.replace(f'<p>{FLOW_MARK}</p>', expand_flow(a) if a.get('template') else '')


def expand_flow(a):
    template = flows.load_template(a['template'])
    url = html.escape(flows.use_url(a['template'], page_slug(a)))
    return (f'<div class="flow-box">{flows.picture(template)}'
            f'<div class="flow-go"><a class="btn btn-brand btn-lg" href="{url}">Use this flow</a>'
            f'<p>Try it with a free trial. The flow stays off until you publish it, so you can test it first.</p></div></div>')


def flow_as_markdown(a):
    listed = '\n'.join(f'{n}. {s["name"]}' for n, s in enumerate(flows.steps(flows.load_template(a['template'])), 1))
    return f'{listed}\n\n[Use this flow]({flows.use_url(a["template"], page_slug(a))})'


def page_slug(a):
    return a['url'].strip('/').split('/')[-1]


def related(a, posts):
    others = [o for o in posts if o['url'] != a['url']]
    same = [o for o in others if hub_of(o['url']) == hub_of(a['url'])]
    if a.get('group'):
        same.sort(key=lambda o: o.get('group') != a['group'])
    picks = (same + [o for o in others if o not in same])[:4]
    if not picks:
        return ''
    items = ''.join(f'<li><a href="{o["url"]}">{html.escape(o["title"])}</a></li>' for o in picks)
    return f'<aside class="related" aria-labelledby="related-title"><h2 id="related-title">More guides</h2><ul>{items}</ul></aside>'


def read_minutes(body_html):
    words = len(re.sub(r'<[^>]+>', ' ', body_html).split())
    return max(1, round(words / 230))


def long_date(day):
    d = datetime.fromisoformat(day)
    return f'{d.strftime("%B")} {d.day}, {d.year}'


def subtitle(text):
    sentences = re.split(r'(?<=[.?!])\s+', text)
    two = ' '.join(sentences[:2])
    return two if len(two) <= 210 else sentences[0]


def contents(body_html):
    items = []
    for level, anchor, inner in re.findall(r'<h([23]) id="([^"]+)"[^>]*>(.*?)</h\1>', body_html):
        label = re.sub(r'<[^>]+>', '', inner)
        if level == '2':
            items.append([anchor, label, []])
        elif items and re.match(r'\d+\. ', label):
            items[-1][2].append((anchor, label))
    def sub(rows):
        return '<ol>' + ''.join(f'<li><a href="#{a}">{text}</a></li>' for a, text in rows) + '</ol>' if rows else ''
    rows = ''.join(f'<li><a href="#{a}">{text}</a>{sub(rows)}</li>' for a, text, rows in items)
    return f'<nav class="toc" aria-label="On this page"><ol>{rows}</ol></nav>'


def cover(a):
    if not a.get('cover'):
        return ''
    hub = hub_of(a['url'])
    return (f'<div class="cover cover-{hub.strip("/")}" aria-hidden="true"><div class="cover-in">'
            f'<p><b>VirtuosoBuild</b><span>{HUBS[hub]["title"]}</span></p><strong>{html.escape(a["cover"])}</strong></div></div>')


def trial_card():
    return ('<aside class="trial-card" aria-labelledby="trial-title"><h2 id="trial-title">Build your first AI agent</h2>'
            '<p>Connect your apps, describe the job and approve each step before it happens.</p>'
            f'<a class="btn btn-brand" href="{SIGN_UP}">Start free trial</a><small>No credit card required.</small></aside>')


def trial_banner():
    return ('<aside class="trial-banner" aria-label="Try VirtuosoBuild"><div><b>Build an AI agent that asks before it acts</b>'
            '<p>Describe the job, pick its tools and choose which ones need your approval.</p></div>'
            f'<a class="btn btn-sec" href="{SIGN_UP}">Start free trial</a></aside>')


def article_page(a, body_html, posts=()):
    hub = hub_of(a['url'])
    crumbs = (f'<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span>'
              f'<a href="{hub}">{HUBS[hub]["title"]}</a></nav>')
    return f"""<article class="post" aria-labelledby="post-title">
  <div class="wrap">
    <header class="post-head">
      {crumbs}
      <h1 id="post-title">{html.escape(a["title"])}</h1>
      <p class="post-sub">{html.escape(subtitle(a["description"]))}</p>
      <p class="post-meta">Updated <time datetime="{a["updated"]}">{long_date(a["updated"])}</time><span aria-hidden="true">•</span>{read_minutes(body_html)} min read</p>
      {cover(a)}
    </header>
    <div class="post-grid">
      <div class="post-left">{contents(body_html)}</div>
      <div class="post-body">
      {body_html}
      {related(a, posts)}
      </div>
      <div class="post-right">{trial_card()}</div>
    </div>
  </div>
</article>"""


def guide_cards(items):
    cards = ''.join(
        f'<li><a class="guide-card" href="{a["url"]}"><b>{html.escape(a["title"])}</b>'
        f'<span>{html.escape(a["description"])}</span><i>Read the guide</i></a></li>'
        for a in items)
    return f'<ul class="guides">{cards}</ul>'


def grouped_cards(items):
    named = [(g, [a for a in items if a.get('group') == g]) for g in GROUPS]
    return ''.join(f'<h2 class="hub-group">{g}</h2>{guide_cards(found)}' for g, found in named if found)


def automation_links(items):
    return f'''<section class="hub-list" aria-labelledby="automations-title">
  <div class="wrap"><h2 class="hub-group" id="automations-title">Ready-made automations</h2>{guide_cards(items[:6])}
  <p class="hub-more"><a href="/automations/">See all automations</a></p></div>
</section>'''


def hub_page(hub, items):
    h = HUBS[hub]
    cards = grouped_cards(items) if hub == '/automations/' else guide_cards(items)
    return f'''<section class="hero page-hero hub-hero" aria-labelledby="hero-title">
  <canvas data-field="pan" aria-hidden="true"></canvas>
  <div class="wrap">
    <p class="eye">{h["eye"]}</p>
    <h1 id="hero-title">{h["h1"]}</h1>
    <p class="lede">{h["lede"]}</p>
  </div>
</section>

<section class="hub-list" aria-label="{html.escape(h["title"])}">
  <div class="wrap">{cards}</div>
</section>'''


def head_extras(path, title, desc, jsonld=None, md_url=None, kind='website', crumbs=None):
    url = SITE_URL + path
    tags = [
        f'<link rel="canonical" href="{url}">',
        f'<meta property="og:type" content="{kind}">',
        f'<meta property="og:site_name" content="VirtuosoBuild">',
        f'<meta property="og:title" content="{html.escape(title)}">',
        f'<meta property="og:description" content="{html.escape(desc)}">',
        f'<meta property="og:url" content="{url}">',
        '<meta name="twitter:card" content="summary">',
    ]
    if md_url:
        tags.append(f'<link rel="alternate" type="text/markdown" href="{md_url}">')
    for data in [jsonld, breadcrumb_ld(crumbs) if crumbs else None]:
        if data:
            tags.append('<script type="application/ld+json">' + data.replace('</', '<\\/') + '</script>')
    return '\n'.join(tags) + '\n'


def markdown_twin(a):
    body = a["body"].replace(FLOW_MARK, flow_as_markdown(a)) if a.get('template') else a["body"]
    body = body.replace(BANNER_MARK + '\n\n', '')
    return f'''# {a["title"]}

URL: {SITE_URL}{a["url"]}
Updated: {a["updated"]}

{body.strip()}
'''


def llms_txt(pages, articles):
    product = ''.join(f'- [{p["title"]}]({SITE_URL}{path}): {p["desc"]}\n' for path, p in pages)
    guides = ''
    for hub, h in HUBS.items():
        items = [a for a in articles if hub_of(a['url']) == hub]
        if items:
            guides += f'\n## {h["title"]}\n\n' + ''.join(
                f'- [{a["title"]}]({SITE_URL}{a["md_url"]}): {a["description"]}\n' for a in items)
    return f'''# VirtuosoBuild

> VirtuosoBuild lets you build the AI agent you've always wanted. It connects the apps a business runs on to AI. Chat answers questions across connected apps, AI agents do multi-step work, flows automate repeat tasks, and a built-in MCP server lets Claude, ChatGPT, Cursor and other AI apps use the same tools.

Every guide below links to a plain Markdown copy of the page. The HTML version is at the same address without `.md`.

## Product

{product}{guides}'''


def not_found_page(hubs):
    links = ''.join(f'<li><a href="{hub}">{HUBS[hub]["title"]}</a></li>' for hub in hubs)
    return f'''<section class="hero page-hero hub-hero" aria-labelledby="hero-title">
  <canvas data-field="pan" aria-hidden="true"></canvas>
  <div class="wrap">
    <p class="eye">Page not found</p>
    <h1 id="hero-title">We couldn't find that page.</h1>
    <p class="lede">The link may be old, or the page may have moved. These are good places to start.</p>
    <ul class="nf-links"><li><a href="/">Home</a></li>{links}<li><a href="/pricing/">Pricing</a></li></ul>
  </div>
</section>'''


def read_article(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'---\n(.*?)\n---\n(.*)', raw, re.S)
    if not m:
        raise SystemExit('no frontmatter in ' + path)
    meta = {}
    for line in m.group(1).splitlines():
        k, _, v = line.partition(':')
        v = v.strip()
        if len(v) >= 2 and v[0] == v[-1] == '"':
            v = v[1:-1].replace('\\"', '"')
        meta[k.strip()] = v
    body = re.sub(r'\A\s*# [^\n]*\n', '', m.group(2))
    body = expand_homepages(re.sub(r'(?m)^\*Last updated:? [^.*]*\.?\*\n\n', '', body), path)
    jsonld_path = path[:-3] + '.jsonld'
    jsonld = None
    if os.path.exists(jsonld_path):
        jsonld = json.dumps(json.load(open(jsonld_path, encoding='utf-8')), ensure_ascii=False, separators=(',', ':'))
    url = meta['url']
    return {**meta, 'body': body, 'jsonld': jsonld, 'source': path, 'md_url': url.rstrip('/') + '.md'}


def expand_homepages(body, source):
    tools = json.load(open(TOOLS, encoding='utf-8'))

    def shot(m):
        indent, slug = m.group(1), m.group(2)
        tool = tools.get(slug)
        if not tool or not tool.get('captured'):
            raise SystemExit(f'{source}: no homepage screenshot for "{slug}". Add it to tools.json and run node shoot_homepages.js {slug}')
        alt = f'{tool["name"]} homepage' + (f' with the headline "{tool["headline"]}"' if tool.get('headline') else '')
        return f'{indent}![{alt}](/assets/img/tools/{slug}.webp)'

    return re.sub(r'(?m)^([ \t]*)\{\{homepage:\s*([a-z0-9-]+)\s*\}\}[ \t]*$', shot, body)


def breadcrumb_ld(crumbs):
    items = [{'@type': 'ListItem', 'position': i + 1, 'name': name, 'item': SITE_URL + path}
             for i, (name, path) in enumerate(crumbs)]
    return json.dumps({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': items},
                      ensure_ascii=False, separators=(',', ':'))


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', re.sub(r'<[^>]+>', '', text).lower()).strip('-')


def webp_size(path):
    data = open(path, 'rb').read(40)
    if data[:4] != b'RIFF' or data[8:12] != b'WEBP':
        return None
    chunk = data[12:16]
    if chunk == b'VP8X':
        w = int.from_bytes(data[24:27], 'little') + 1
        h = int.from_bytes(data[27:30], 'little') + 1
        return w, h
    if chunk == b'VP8 ':
        w, h = struct.unpack('<HH', data[26:30])
        return w & 0x3fff, h & 0x3fff
    if chunk == b'VP8L':
        b = int.from_bytes(data[21:25], 'little')
        return (b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1
    return None


class Converter:
    def __init__(self, known, root):
        self.known = known
        self.root = root
        self.dropped = []

    def convert(self, text):
        lines = text.split('\n')
        out = []
        i = 0
        while i < len(lines):
            line = lines[i]
            if not line.strip():
                i += 1
                continue
            fence = re.match(r'\s*```(\w*)\s*$', line)
            if fence:
                code = []
                i += 1
                while i < len(lines) and not re.match(r'\s*```\s*$', lines[i]):
                    code.append(lines[i])
                    i += 1
                i += 1
                lang = f' class="language-{fence.group(1)}"' if fence.group(1) else ''
                out.append(f'<pre><code{lang}>' + html.escape('\n'.join(code), quote=False) + '</code></pre>')
                continue
            h = re.match(r'(#{2,4}) (.*)', line)
            if h:
                level = len(h.group(1))
                inner = self.inline(h.group(2).strip())
                numbered = ' class="tool-h"' if level == 3 and re.match(r'\d+\. ', inner) else ''
                out.append(f'<h{level} id="{slug(inner)}"{numbered}>{inner}</h{level}>')
                i += 1
                continue
            img = re.fullmatch(r'!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)', line.strip())
            if img:
                out.append(self.figure(img.group(1), img.group(2)))
                i += 1
                continue
            if line.lstrip().startswith('|'):
                block = []
                while i < len(lines) and lines[i].lstrip().startswith('|'):
                    block.append(lines[i])
                    i += 1
                out.append(self.table(block))
                continue
            if re.match(r'(\s*)([-*]|\d+\.) ', line):
                block = []
                ordered = bool(re.match(r'\s*\d+\. ', line))
                while i < len(lines):
                    cur = lines[i]
                    if cur.strip() and (re.match(r'\s*([-*]|\d+\.) ', cur) or cur.startswith(' ')):
                        block.append(cur)
                        i += 1
                        continue
                    if not cur.strip():
                        j = i
                        while j < len(lines) and not lines[j].strip():
                            j += 1
                        nxt = lines[j] if j < len(lines) else ''
                        top = re.match(r'([-*]|\d+\.) ', nxt)
                        if (top and bool(re.match(r'\d+\. ', nxt)) == ordered) or (nxt.startswith('  ') and nxt.strip()):
                            block.append('')
                            i = j
                            continue
                    break
                out.append(self.list(block))
                continue
            block = []
            while i < len(lines) and lines[i].strip() and not re.match(r'(#{2,4} |\s*\||\s*([-*]|\d+\.) )', lines[i]):
                block.append(lines[i].strip())
                i += 1
            out.append('<p>' + self.inline(' '.join(block)) + '</p>')
        return '\n'.join(out)

    def figure(self, alt, src):
        size = ''
        if src.startswith('/'):
            path = os.path.join(self.root, src.lstrip('/'))
            if not os.path.exists(path):
                raise SystemExit('missing image ' + src)
            dims = webp_size(path) if src.endswith('.webp') else None
            if dims:
                size = f' width="{dims[0]}" height="{dims[1]}"'
        return (f'<figure><img src="{html.escape(src)}" alt="{html.escape(alt)}"{size} loading="lazy" decoding="async"></figure>')

    def table(self, block):
        rows = [[c.strip() for c in r.strip().strip('|').split('|')] for r in block]
        rows = [r for r in rows if not all(re.fullmatch(r':?-{2,}:?', c) for c in r)]
        head = ''.join(f'<th scope="col">{self.inline(c)}</th>' for c in rows[0])
        body = ''.join('<tr>' + ''.join(f'<td>{self.inline(c)}</td>' for c in r) + '</tr>' for r in rows[1:])
        return f'<div class="table-wrap"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'

    def list(self, block):
        items = []
        gap = False
        for line in block:
            if not line.strip():
                gap = True
                continue
            m = re.match(r'(\s*)([-*]|\d+\.) (.*)', line)
            img = re.fullmatch(r'!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)', line.strip())
            if line.strip().startswith('|') and items:
                last = items[-1]['parts'][-1]
                if last[0] == 'table' and not gap:
                    last[1].append(line)
                else:
                    items[-1]['parts'].append(['table', [line]])
            elif m and len(m.group(1)) < 2:
                items.append({'ordered': m.group(2)[0].isdigit(), 'parts': [['p', m.group(3)]]})
            elif img:
                items[-1]['parts'].append(['fig', img.group(1), img.group(2)])
            elif m:
                last = items[-1]['parts'][-1]
                if last[0] == 'sub' and not gap:
                    last[2].append(m.group(3))
                elif last[0] == 'sub' and gap and last[1] == m.group(2)[0].isdigit():
                    last[2].append(m.group(3))
                else:
                    items[-1]['parts'].append(['sub', m.group(2)[0].isdigit(), [m.group(3)]])
            else:
                last = items[-1]['parts'][-1]
                if gap or last[0] == 'fig':
                    items[-1]['parts'].append(['p', line.strip()])
                elif last[0] == 'sub':
                    last[2][-1] += ' ' + line.strip()
                else:
                    last[1] += ' ' + line.strip()
            gap = False
        tag = 'ol' if items[0]['ordered'] else 'ul'
        first = re.match(r'\s*(\d+)\.', block[0])
        start = f' start="{first.group(1)}"' if first and first.group(1) != '1' else ''
        out = []
        for it in items:
            html_parts = []
            for n, part in enumerate(it['parts']):
                if part[0] == 'p':
                    text = self.inline(part[1])
                    html_parts.append(text if n == 0 else f'<p>{text}</p>')
                elif part[0] == 'fig':
                    html_parts.append(self.figure(part[1], part[2]))
                elif part[0] == 'table':
                    html_parts.append(self.table(part[1]))
                else:
                    stag = 'ol' if part[1] else 'ul'
                    html_parts.append(f'<{stag}>' + ''.join(f'<li>{self.inline(t)}</li>' for t in part[2]) + f'</{stag}>')
            out.append('<li>' + ''.join(html_parts) + '</li>')
        return f'<{tag}{start}>' + ''.join(out) + f'</{tag}>'

    def inline(self, text):
        codes = []

        def keep_code(m):
            codes.append(f'<code>{html.escape(m.group(1))}</code>')
            return f'\x00{len(codes) - 1}\x00'

        text = re.sub(r'`([^`]+)`', keep_code, text)
        text = html.escape(text, quote=False)
        text = re.sub(r'!\[([^\]]*)\]\(([^)\s]+)\)',
                      lambda m: f'<img src="{m.group(2)}" alt="{m.group(1)}" loading="lazy">', text)
        text = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', self.link, text)
        text = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', text)
        text = re.sub(r'(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])', r'<em>\1</em>', text)
        text = re.sub(r'(?<![\w])_(?!\s)(.+?)(?<!\s)_(?![\w])', r'<em>\1</em>', text)
        return re.sub(r'\x00(\d+)\x00', lambda m: codes[int(m.group(1))], text)

    def link(self, m):
        label, href = m.group(1), html.unescape(m.group(2))
        if href.startswith('/'):
            path = href.split('#')[0]
            if path and path not in self.known and not os.path.exists(os.path.join(self.root, path.lstrip('/'))):
                self.dropped.append(href)
                return label
            return f'<a href="{html.escape(href)}">{label}</a>'
        if href.startswith('#'):
            return f'<a href="{html.escape(href)}">{label}</a>'
        return f'<a href="{html.escape(href)}" rel="noopener">{label}</a>'
