"""Checks every automation page, drafts included, without using the network."""
import itertools
import re

import articles
import flows

SHARED_LIMIT = 0.40
RUN = 5


def runs(text):
    text = re.sub(r'\]\([^)]*\)', '] ', text.replace(articles.FLOW_MARK, ' '))
    words = re.findall(r"[a-z0-9]+(?:['’][a-z]+)?", text.lower())
    return {tuple(words[i:i + RUN]) for i in range(len(words) - RUN + 1)}


def share(a, b):
    return len(a & b) / min(len(a), len(b)) if a and b else 0.0


def shared_text(a, b):
    return share(runs(a), runs(b))


def problems(pages):
    found = []
    used = {}
    for p in pages:
        name = p['url']
        if p.get('group') not in articles.GROUPS:
            found.append(f'{name}: group must be one of {", ".join(articles.GROUPS)}')
        if articles.FLOW_MARK not in p['body'].split('\n'):
            found.append(f'{name}: needs {articles.FLOW_MARK} on its own line')
        if not re.search(r'(?m)^\|[ :|-]+\|\s*$', p['body']):
            found.append(f'{name}: needs a table of details')
        slug = p.get('template')
        if not slug:
            found.append(f'{name}: no template')
            continue
        if slug in used:
            found.append(f'{name}: template {slug} is also used by {used[slug]}')
        used[slug] = name
        try:
            template = flows.load_template(slug)
        except SystemExit as error:
            found.append(f'{name}: {error}')
            continue
        apps = {s['app'] for s in flows.steps(template) if s['app']}
        found += [f'{name}: no logo for {app}' for app in sorted(apps) if not flows.logo_file(app)]
    texts = [(p['url'], runs(p['body'])) for p in pages]
    for (a, one), (b, two) in itertools.combinations(texts, 2):
        shared = share(one, two)
        if shared > SHARED_LIMIT:
            found.append(f'{a} and {b} share {shared:.0%} of their text (limit {SHARED_LIMIT:.0%})')
    return found
