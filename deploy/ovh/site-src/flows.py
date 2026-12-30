import hashlib
import html
import json
import os
from urllib.parse import urlencode

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATES = os.path.join(HERE, '..', '..', '..', 'vb', 'templates')
LOGOS = os.path.join(HERE, '..', 'site', 'assets', 'img', 'logos')
APP_URL = 'https://automations.virtuosobuild.com'
PIECE = '@activepieces/piece-'
LOGO_NAMES = {'jira-cloud': 'jira'}


def template_id(slug):
    # The app makes the same id in packages/server/api/src/app/vb/templates/official-templates.ts
    return 'vbtpl' + hashlib.sha256(slug.encode()).hexdigest()[:16]


def load_template(slug):
    path = os.path.join(TEMPLATES, slug + '.json')
    if not os.path.exists(path):
        raise SystemExit(f'no flow template named "{slug}" in vb/templates')
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def raw_steps(template):
    """Every step in the order it runs, with the name of the branch it sits in."""
    def walk(step, branch):
        while step:
            yield step, branch
            if step['type'] == 'ROUTER':
                for info, child in zip(step['settings']['branches'], step.get('children', [])):
                    yield from walk(child, info['branchName'])
            step = step.get('nextAction')
    for flow in template['flows']:
        yield from walk(flow['trigger'], None)


def steps(template):
    found = []
    for step, branch in raw_steps(template):
        kind = 'branch' if step['type'] == 'ROUTER' else 'trigger' if step['type'].endswith('TRIGGER') else 'action'
        name = step['settings'].get('pieceName', '')
        found.append({'app': name.replace(PIECE, '') or None, 'name': step['displayName'], 'kind': kind, 'branch': branch})
    return found


def use_url(slug, page_slug):
    query = urlencode({'from': f'/templates/{template_id(slug)}', 'utm_source': 'automation-page', 'utm_content': page_slug})
    return f'{APP_URL}/sign-up?{query}'


def logo_file(app):
    name = LOGO_NAMES.get(app, app) + '.png'
    return name if os.path.exists(os.path.join(LOGOS, name)) else None


def picture(template):
    items = ''
    for s in steps(template):
        file = logo_file(s['app']) if s['app'] else None
        icon = (f'<img src="/assets/img/logos/{file}" alt="" width="24" height="24" loading="lazy">' if file
                else '<i class="flow-dot" aria-hidden="true"></i>')
        label = {'trigger': 'Starts when', 'branch': 'Checks', 'action': 'Then'}[s['kind']]
        if s['branch']:
            label = f'If {s["branch"][0].lower()}{s["branch"][1:]}'
        items += f'<li class="flow-{s["kind"]}">{icon}<span><small>{html.escape(label)}</small>{html.escape(s["name"])}</span></li>'
    return f'<ol class="flow-pic" aria-label="Steps in this flow">{items}</ol>'
