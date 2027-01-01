import html
import os
import re
import shutil
import sys

import articles
import automation_checks
from mocks import mock
from pages import PAGES

ROOT = os.environ.get('SITE_ROOT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site')
AUTOMATION_GROUPS = {
    '/integrations/': articles.GROUPS, '/solutions/sales/': ['Sales'], '/solutions/support/': ['Support'], '/solutions/finance/': ['Payments'],
    '/solutions/operations/': ['Operations'], '/solutions/marketing/': ['Marketing'],
}
SIGN_UP = 'https://automations.virtuosobuild.com/sign-up'
CHECK = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 10.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'

LINKS = {
    'Chat': '/product/chat/',
    'MCP server': '/product/mcp/',
    'AI agents': '/product/agents/',
    'Workflows': '/product/workflows/',
    'Tables': '/product/tables/',
    'Integrations': '/integrations/',
    'Apps': '/integrations/',
    'Solutions': '/solutions/',
    'Marketing': '/solutions/marketing/',
    'Sales': '/solutions/sales/',
    'Customer support': '/solutions/support/',
    'Support': '/solutions/support/',
    'Operations': '/solutions/operations/',
    'Finance': '/solutions/finance/',
    'HR': '/solutions/hr/',
    'Engineering': '/solutions/engineering/',
    'IT': '/solutions/it/',
    'Internal tools': '/solutions/internal-tools/',
    'Enterprise': '/enterprise/',
    'Roles and access': '/enterprise/security/',
    'Connections': '/enterprise/security/',
    'Hosting': '/enterprise/hosting/',
    'Talk to sales': '/contact/',
    'Pricing': '/pricing/',
    'Docs': '/#docs',
    'See it in action': '/contact/',
}

LOGO_FILES = {
    'Excel': 'microsoft-excel-365.png', 'Microsoft Teams': 'microsoft-teams.png', 'Perplexity': 'perplexity-ai.png',
    'Telegram': 'telegram-bot.png', 'Webhook': 'webhook.svg', 'Google Sheets': 'google-sheets.png',
    'Google Drive': 'google-drive.png', 'Google Calendar': 'google-calendar.png', 'Gemini': 'google-gemini.png',
    'HTTP': 'http.png', 'monday.com': 'monday.png',
}


def logo(name, size=20):
    file = LOGO_FILES.get(name, name.lower().replace(' ', '-') + '.png')
    if not os.path.exists(os.path.join(ROOT, 'assets/img/logos', file)):
        sys.exit('missing logo ' + name)
    return f'<img src="/assets/img/logos/{file}" alt="{html.escape(name)}" width="{size}" height="{size}" loading="lazy">'


def anchor_text(inner):
    bold = re.search(r'<b>(.*?)</b>', inner)
    text = bold.group(1) if bold else re.sub(r'<[^>]+>', '', inner)
    return html.unescape(text).strip()


def relink(chunk):
    def fix(m):
        attrs, inner = m.group(1), m.group(2)
        href = re.search(r'href="(#[^"]*)"', attrs)
        if not href:
            return m.group(0)
        if 'class="skip"' in attrs:
            return m.group(0)
        if 'wordmark' in attrs:
            target = '/'
        else:
            target = LINKS.get(anchor_text(inner), '/' + href.group(1))
        return '<a' + attrs.replace(f'href="{href.group(1)}"', f'href="{target}"') + '>' + inner + '</a>'
    return re.sub(r'<a([^>]*)>(.*?)</a>', fix, chunk, flags=re.S)


def absolute_assets(chunk):
    return re.sub(r'(src|href)="assets/', r'\1="/assets/', chunk)


def split_index(src):
    head_end = src.index('<main id="main">')
    foot_start = src.index('</main>')
    return src[:head_end], src[head_end:foot_start], src[foot_start:]


def section(src, sid):
    m = re.search(r'<section[^>]*id="' + sid + r'"[^>]*>.*?</section>', src, re.S)
    if not m:
        sys.exit('missing section ' + sid)
    chunk = m.group(0)
    chunk = re.sub(r'href="#(contact|uses|pricing|docs|workspace|agents|builder|integrations|company)"',
                   lambda x: 'href="' + {'contact': '/contact/', 'uses': '/solutions/', 'pricing': '/pricing/', 'docs': '/#docs',
                                         'workspace': '/product/chat/', 'agents': '/product/agents/', 'builder': '/product/workflows/',
                                         'integrations': '/integrations/', 'company': '/enterprise/'}[x.group(1)] + '"', chunk)
    return absolute_assets(chunk)


def ticks(items):
    return '<ul class="ticks reveal d3">' + ''.join(f'<li>{CHECK}{html.escape(t)}</li>' for t in items) + '</ul>'


def hero(b):
    second = b.get('second', ('Talk to sales', '/contact/'))
    return f'''<section class="hero page-hero" aria-labelledby="hero-title">
  <canvas data-field="pan" aria-hidden="true"></canvas>
  <div class="wrap">
    <div class="hero-grid">
      <div>
        <p class="eye reveal">{b["eye"]}</p>
        <h1 id="hero-title" class="reveal d1">{b["h1"]}</h1>
      </div>
      <div class="hero-side">
        <p class="lede reveal d2">{b["lede"]}</p>
        <div class="btns reveal d3">
          <a class="btn btn-brand btn-lg" href="{b.get("cta_href", SIGN_UP)}">{b.get("cta", "Start free trial")}</a>
          <a class="btn btn-sec btn-lg" href="{second[1]}">{second[0]}</a>
        </div>
        {ticks(b.get("ticks", ["Free trial", "No credit card", "750+ apps"]))}
      </div>
    </div>
  </div>
</section>'''


def head_split(b, sid):
    return f'''<div class="split">
      <div class="rv"><h2 id="{sid}">{b["h2"]}</h2></div>
      <div class="r rv"><p class="lede">{b["lede"]}</p></div>
    </div>'''


def steps(b, n):
    sid = f's{n}-title'
    items = ''.join(
        f'<li class="rv"><span class="num">{i + 1:02d}</span><h3>{t}</h3><p>{p}</p>' +
        (f'<b class="big">{big}</b><small>{small}</small>' if big else '') + '</li>'
        for i, (t, p, big, small) in enumerate(b['items']))
    return f'''<section class="how{" sunk" if b.get("sunk") else ""}" aria-labelledby="{sid}">
  <div class="wrap">
    {head_split(b, sid)}
    <ol class="three">{items}</ol>
  </div>
</section>'''


def cards(b, n):
    sid = f's{n}-title'
    out = []
    for c in b['items']:
        title = f'<a href="{c["href"]}">{c["h3"]}</a>' if c.get('href') else c['h3']
        tri = ''
        if c.get('try') or c.get('logos'):
            logos = ''.join(logo(x) for x in c.get('logos', []))
            tri = f'<p class="try"><b>{c.get("try", "")}</b><span class="ulogos">{logos}</span></p>'
        out.append(f'<li class="use rv"><h3>{title}</h3><p>{c["p"]}</p>{tri}</li>')
    return f'''<section class="{"sunk" if b.get("sunk") else ""}" aria-labelledby="{sid}">
  <div class="wrap">
    {head_split(b, sid)}
    <ul class="depts">{"".join(out)}</ul>
  </div>
</section>'''


def faq(b, n):
    sid = f's{n}-title'
    items = ''.join(f'<details{" open" if i == 0 else ""}><summary>{q}<i aria-hidden="true"></i></summary><p>{a}</p></details>'
                    for i, (q, a) in enumerate(b['items']))
    return f'''<section aria-labelledby="{sid}">
  <div class="wrap faq">
    <div class="faq-side">
      <h2 id="{sid}" class="rv">{b.get("h2", "Good questions.")}</h2>
      <div class="hl" data-fig="query" aria-hidden="true"></div>
      <div class="contact rv">
        <h3>Talk to a person</h3>
        <p>Tell us which work you'd like to automate, and we'll show your team how it could run in a 30-minute demo.</p>
        <a class="btn btn-brand" href="/contact/">Book a demo</a>
      </div>
    </div>
    <div class="faq-list rv">{items}</div>
  </div>
</section>'''


def cta(b, n):
    sid = f's{n}-title'
    return f'''<section class="cta" aria-labelledby="{sid}">
  <canvas data-field="white" aria-hidden="true"></canvas>
  <div class="wrap cta-in">
    <div>
      <h2 id="{sid}" class="rv">{b["h2"]}</h2>
      <p class="lede rv">{b["lede"]}</p>
      <div class="btns rv">
        <a class="btn btn-brand btn-lg" href="{SIGN_UP}">Start building</a>
        <a class="btn btn-sec btn-lg" href="/contact/">Talk to sales</a>
      </div>
      {ticks(["Free trial", "No credit card", "750+ apps"]).replace("reveal d3", "rv")}
    </div>
    <div class="hl hl-white" data-fig="keyboard" data-play aria-hidden="true"></div>
  </div>
</section>'''


def contact_block(b, n):
    sid = f's{n}-title'
    return f'''<section class="sunk" aria-labelledby="{sid}">
  <div class="wrap">
    {head_split(b, sid)}
    <div class="note rv">
      <p><b>{b["note"]}</b> {b["note_more"]}</p>
      <a class="btn btn-brand" href="mailto:hello@virtuosobuild.com?subject=VirtuosoBuild%20demo">Email hello@virtuosobuild.com</a>
    </div>
  </div>
</section>'''


def show(b):
    return f'''<section class="show-sec" aria-hidden="true">
  <div class="wrap">
    <div class="show-band reveal d4">
      <canvas data-field="pan"></canvas>
      {mock(b["mock"], "show-win")}
    </div>
  </div>
</section>'''


def points(b):
    items = ''.join(f'<li class="rv"><h3>{t}</h3><p>{p}</p></li>' for t, p in b['items'])
    return f'''<section class="points-sec" aria-label="Highlights">
  <div class="wrap"><ul class="pts">{items}</ul></div>
</section>'''


def bento(b, n):
    sid = f's{n}-title'
    cards = ''.join(
        f'<article class="card rv{" wide" if c.get("wide") else ""}"><header><h3>{c["h3"]}</h3><p>{c["p"]}</p></header>'
        f'<div class="card-art">{mock(c["mock"])}</div></article>'
        for c in b['items'])
    return f'''<section class="{"sunk" if b.get("sunk") else ""}" aria-labelledby="{sid}">
  <div class="wrap">
    <h2 id="{sid}" class="rv bento-h">{b["h2"]}</h2>
    <div class="cards bento">{cards}</div>
  </div>
</section>'''


RENDER = {'show': lambda b, n, src: show(b), 'points': lambda b, n, src: points(b), 'bento': lambda b, n, src: bento(b, n), 'hero': lambda b, n, src: hero(b), 'steps': lambda b, n, src: steps(b, n), 'cards': lambda b, n, src: cards(b, n),
          'faq': lambda b, n, src: faq(b, n), 'cta': lambda b, n, src: cta(b, n), 'reuse': lambda b, n, src: section(src, b['id']),
          'contact': lambda b, n, src: contact_block(b, n)}


def page_head(head, title, desc, extras=''):
    head = re.sub(r'<title>.*?</title>', f'<title>{html.escape(title)}</title>', head)
    head = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{html.escape(desc)}">', head)
    return head.replace('</head>', extras + '</head>', 1)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'w', encoding='utf-8').write(text)


def check_automations():
    pages = [a for a in articles.load() + articles.hidden() if a['url'].startswith('/automations/')]
    found = automation_checks.problems(pages)
    if found:
        sys.exit('Automation pages need fixing:\n' + '\n'.join(found))


def main():
    check_automations()
    index_path = os.path.join(ROOT, 'index.html')
    src = open(index_path).read()
    src = re.sub(r'<link rel="canonical".*?(?=</head>)', '', src, flags=re.S)
    head, body, foot = split_index(src)
    head = absolute_assets(relink(head))
    foot = absolute_assets(relink(foot))
    home_head = page_head(head, html.unescape(re.search(r'<title>(.*?)</title>', head).group(1)),
                          html.unescape(re.search(r'<meta name="description" content="([^"]*)">', head).group(1)),
                          articles.head_extras('/', "Build the AI agent you've always wanted", 'Describe the work in plain language. Your agent works across 750+ apps and asks for approval before important actions.'))
    open(index_path, 'w').write(home_head + absolute_assets(body) + foot)
    urls = [('/', None)]
    posts = articles.load()
    for path, page in PAGES.items():
        rendered = ['\n\n' + RENDER[b['type']](b, n, src) for n, b in enumerate(page['blocks'])]
        automations = [a for a in posts if a.get('group') in AUTOMATION_GROUPS.get(path, [])]
        if automations:
            rendered.insert(-1, '\n\n' + articles.automation_links(automations))
        blocks = ''.join(rendered)
        title = page['title'] + ' | VirtuosoBuild'
        out = page_head(head, title, page['desc'], articles.head_extras(path, title, page['desc'])) + '<main id="main">' + blocks + '\n\n' + foot
        write(os.path.join(ROOT, path.strip('/'), 'index.html'), out)
        urls.append((path, None))

    for a in articles.hidden():
        shutil.rmtree(os.path.join(ROOT, a['url'].strip('/')), ignore_errors=True)
        twin = os.path.join(ROOT, a['md_url'].lstrip('/'))
        if os.path.exists(twin):
            os.remove(twin)
    hubs = {h: [a for a in posts if articles.hub_of(a['url']) == h] for h in articles.HUBS}
    known = set(PAGES) | {'/'} | {a['url'] for a in posts} | {h for h, items in hubs.items() if items}
    known |= {a['md_url'] for a in posts}
    cta_block = cta({'h2': 'Try it on your own apps.', 'lede': 'Connect a couple of apps and ask a real question. It takes a few minutes.'}, 'end')
    dropped = []
    for a in posts:
        conv = articles.Converter(known, ROOT)
        body_html = articles.render_body(a, conv)
        dropped += [(a['id'], d) for d in conv.dropped]
        hub = articles.hub_of(a['url'])
        crumbs = [('Home', '/'), (articles.HUBS[hub]['title'], hub), (a['title'], a['url'])]
        extras = articles.head_extras(a['url'], a['title'], a['description'], a['jsonld'], a['md_url'], 'article', crumbs)
        out = (page_head(head, a['title'] + ' | VirtuosoBuild', a['description'], extras) + '<main id="main">'
               + articles.article_page(a, body_html, posts) + '\n\n' + cta_block + '\n\n' + foot)
        write(os.path.join(ROOT, a['url'].strip('/'), 'index.html'), out)
        write(os.path.join(ROOT, a['md_url'].lstrip('/')), articles.markdown_twin(a))
        urls.append((a['url'], a.get('updated')))
    for hub, items in hubs.items():
        if not items:
            continue
        h = articles.HUBS[hub]
        title = h['title'] + ' | VirtuosoBuild'
        crumbs = [('Home', '/'), (h['title'], hub)]
        out = (page_head(head, title, h['desc'], articles.head_extras(hub, title, h['desc'], crumbs=crumbs))
               + '<main id="main">' + articles.hub_page(hub, items) + '\n\n' + cta_block + '\n\n' + foot)
        write(os.path.join(ROOT, hub.strip('/'), 'index.html'), out)
        urls.append((hub, max(a.get('updated', '') for a in items) or None))
    if any(articles.hub_of(a['url']) == '/mcp/' and a['url'].startswith('/mcp/guides/') for a in posts):
        write(os.path.join(ROOT, 'mcp/guides/index.html'), open(os.path.join(ROOT, 'mcp/index.html')).read().replace(
            '<link rel="canonical" href="https://virtuosobuild.com/mcp/">', '<link rel="canonical" href="https://virtuosobuild.com/mcp/">\n<meta name="robots" content="noindex, follow">'))
    nf = page_head(head, 'Page not found | VirtuosoBuild', "We couldn't find that page.", '<meta name="robots" content="noindex">\n')
    write(os.path.join(ROOT, '404.html'), nf + '<main id="main">' + articles.not_found_page([h for h, items in hubs.items() if items]) + '\n\n' + foot)
    write(os.path.join(ROOT, 'llms.txt'), articles.llms_txt(list(PAGES.items()), posts))

    sitemap = ''.join(f'<url><loc>https://virtuosobuild.com{u}</loc>' + (f'<lastmod>{d}</lastmod>' if d else '') + '</url>' for u, d in urls)
    open(os.path.join(ROOT, 'sitemap.xml'), 'w').write(
        f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{sitemap}</urlset>\n')
    open(os.path.join(ROOT, 'robots.txt'), 'w').write('User-agent: *\nAllow: /\nSitemap: https://virtuosobuild.com/sitemap.xml\n')
    for aid, d in dropped:
        print('unlinked (page not live yet):', aid, d)
    print(len(urls), 'pages,', len(posts), 'articles')
    for a in articles.scheduled():
        print('scheduled:', a['publish_date'], a['id'], a['url'])

if __name__ == '__main__':
    main()
