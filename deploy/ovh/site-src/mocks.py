import html
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site')

LOGO_FILES = {
    'Excel': 'microsoft-excel-365.png', 'Microsoft Teams': 'microsoft-teams.png', 'Perplexity': 'perplexity-ai.png',
    'Telegram': 'telegram-bot.png', 'Webhook': 'webhook.svg', 'Google Sheets': 'google-sheets.png',
    'Google Drive': 'google-drive.png', 'Google Calendar': 'google-calendar.png', 'Gemini': 'google-gemini.png',
    'HTTP': 'http.png', 'monday.com': 'monday.png',
}

E = html.escape


def logo(name, size=20):
    file = LOGO_FILES.get(name, name.lower().replace(' ', '-') + '.png')
    if not os.path.exists(os.path.join(ROOT, 'assets/img/logos', file)):
        sys.exit('missing logo ' + name)
    return f'<img src="/assets/img/logos/{file}" alt="" width="{size}" height="{size}" loading="lazy">'


def icon(name, n=0):
    if name and len(name) <= 2:
        return f'<span class="av av{n % 4 + 1}">{E(name)}</span>'
    return logo(name, 24) if name else ''


def head(title, right, live=False):
    r = f'<span class="live"><i class="dot"></i>{E(right)}</span>' if live else f'<span>{E(right)}</span>'
    return f'<p class="mini-h"><b>{E(title)}</b>{r}</p>'


def rows(m):
    items = ''.join(
        f'<li>{icon(ic, i)}<span><b>{E(name)}</b>' + (f'<small>{E(sub)}</small>' if sub else '') + '</span>' +
        (f'<em>{E(right)}</em>' if right else '') + '</li>'
        for i, (ic, name, sub, right) in enumerate(m['items']))
    return head(m['title'], m.get('right', ''), m.get('live', False)) + f'<ul class="rows">{items}</ul>'


def steps(m):
    out = []
    for s in m['items']:
        if s[0] == 'mid':
            out.append(f'<li class="mid">{E(s[1])}</li>')
        else:
            out.append(f'<li>{logo(s[0], 18)}{E(s[1])}<i class="ck"></i><em>{E(s[2])}</em></li>')
    return head(m['title'], m.get('right', ''), m.get('live', False)) + f'<ul class="steps">{"".join(out)}</ul>'


def chat(m):
    out = f'<p class="chat-me">{E(m["me"])}</p>'
    if m.get('meta'):
        out += f'<p class="chat-meta">{E(m["meta"])}</p>'
    out += f'<p class="chat-ai">{E(m["ai"])}</p>'
    if m.get('built'):
        out += '<ul class="built">' + ''.join(f'<li>{logo(lg)}{E(t)}</li>' for lg, t in m['built']) + '</ul>'
    if m.get('file'):
        out += f'<p class="chat-file"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 3h7l5 5v13H7z M14 3v5h5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>{E(m["file"])}</p>'
    out += '<p class="chat-input"><span>Ask for something else</span><i></i></p>'
    return out


def code(m):
    return head(m['title'], m.get('right', ''), m.get('live', False)) + f'<pre class="code">{E(m["text"])}</pre>'


def table(m):
    items = ''.join(
        f'<li><span><b>{E(name)}</b></span><span class="st {"ok" if st in ("Active", "Done", "Paid", "Synced", "Matched", "Sent", "Live", "On") else "tr"}">{E(st)}</span><em>{E(val)}</em></li>'
        for name, st, val in m['items'])
    return head(m['title'], m.get('right', '')) + f'<ul class="rows tbl">{items}</ul>'


def ask(m):
    out = head(m['title'], m.get('right', ''))
    for i, (lg, q, meta) in enumerate(m['items']):
        btns = '<p class="ask-btns"><span class="ui-btn ui-brand ui-xs">Approve</span><span class="ui-btn ui-line ui-xs">Reject</span></p>' if i == 0 else ''
        out += f'<div class="ask{" ask-dim" if i else ""}"><p>{logo(lg, 18)}<b>{E(q)}</b></p><small>{E(meta)}</small>{btns}</div>'
    return out


def radios(m):
    out = ''
    if m.get('person'):
        ini, name, mail = m['person']
        out += f'<p class="person"><span class="av av5">{E(ini)}</span><span><b>{E(name)}</b><small>{E(mail)}</small></span></p>'
    else:
        out += head(m['title'], m.get('right', ''))
    out += '<ul class="radios">' + ''.join(
        f'<li{" class=\"on\"" if i == m.get("on", 0) else ""}><i></i><span><b>{E(a)}</b><small>{E(b)}</small></span></li>'
        for i, (a, b) in enumerate(m['items'])) + '</ul>'
    return out


def url(m):
    tools = ''.join(f'<li>{logo(lg)}<span class="mono">{E(t)}</span></li>' for lg, t in m['items'])
    return (head(m['title'], m.get('right', 'Live'), True) +
            f'<p class="url mono"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>{E(m["url"])}</p>' +
            f'<ul class="rows mono-rows">{tools}</ul>')


def bars(m):
    hs = m.get('heights', [38, 46, 42, 55, 51, 63, 60, 72, 69, 80, 77, 92])
    b = ''.join(f'<i style="--h:{h}%"></i>' for h in hs)
    rws = ''.join(f'<li><span><b>{E(a)}</b></span><em>{E(v)}</em></li>' for a, v in m.get('items', []))
    return (f'<p class="mini-h"><b>{E(m["title"])}</b><span><b class="big">{E(m["big"])}</b> <em class="up">{E(m.get("up", ""))}</em></span></p>'
            f'<div class="bars" aria-hidden="true">{b}</div><ul class="rows tight">{rws}</ul>')


def apps(m):
    cells = ''.join(f'<span class="tile">{logo(lg, 22)}</span>' for lg in m['items'])
    return head(m['title'], m.get('right', '')) + f'<div class="tiles">{cells}</div>'


def form(m):
    fields = ''.join(f'<label class="fld"><small>{E(a)}</small><span>{E(b)}</span></label>' for a, b in m['items'])
    return head(m['title'], m.get('right', '')) + fields + f'<p class="ask-btns"><span class="ui-btn ui-brand ui-xs">{E(m.get("button", "Submit"))}</span></p>'


KINDS = {'rows': rows, 'steps': steps, 'chat': chat, 'code': code, 'table': table, 'ask': ask, 'radios': radios,
         'url': url, 'bars': bars, 'apps': apps, 'form': form}


def mock(m, extra=''):
    cls = 'mini' + (' mini-code' if m['kind'] == 'code' else '') + (' mini-tall' if m['kind'] == 'chat' else '') + (' ' + extra if extra else '')
    return f'<div class="{cls}">{KINDS[m["kind"]](m)}</div>'
