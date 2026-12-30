"""Checks that every auto-* flow uses apps, steps and fields that the live app has. Needs the network."""
import glob
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

import flows

TRIES = 3


def problems(template, piece):
    found, warnings = [], []
    sample = None
    warned = False
    for step, _ in flows.raw_steps(template):
        where, settings = step['displayName'], step['settings']
        if 'pieceName' in settings:
            app = settings['pieceName'].replace(flows.PIECE, '')
            data = piece(settings['pieceName'], settings['pieceVersion'])
            if data is None:
                found.append(f'{where}: the live app has no {app} {settings["pieceVersion"]}')
                continue
            kind = 'trigger' if 'triggerName' in settings else 'action'
            wanted = settings[kind + 'Name']
            part = data[kind + 's'].get(wanted)
            if part is None:
                found.append(f'{where}: {app} has no {kind} "{wanted}"')
                continue
            found += [f'{where}: {app} has no input "{key}"' for key in settings['input'] if key != 'auth' and key not in part['props']]
            if kind == 'trigger':
                sample = part.get('sampleData')
        for ref in re.findall(r"\{\{(trigger(?:\['[^']+'\])+)\}\}", json.dumps(settings, ensure_ascii=False)):
            if not sample:
                if not warned:
                    warnings.append(f'{where}: no sample data, so check {ref} by hand')
                warned = True
            elif not has_path(sample, re.findall(r"\['([^']+)'\]", ref)):
                found.append(f'{where}: the sample data has no {ref}')
    return found, warnings


def has_path(value, keys):
    for key in keys:
        if isinstance(value, list):
            value = value[0] if value else {}
        if not isinstance(value, dict) or key not in value:
            return False
        value = value[key]
    return True


def fetch(name, version, cache={}):
    key = (name, version)
    if key not in cache:
        cache[key] = request(f'{flows.APP_URL}/api/v1/pieces/{name}?version={version}')
    return cache[key]


def request(url):
    for attempt in range(TRIES):
        try:
            with urllib.request.urlopen(url, timeout=20) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            if attempt == TRIES - 1:
                raise
        except OSError:
            if attempt == TRIES - 1:
                raise
        time.sleep(2 * (attempt + 1))


def main():
    total = 0
    for path in sorted(glob.glob(os.path.join(flows.TEMPLATES, 'auto-*.json'))):
        slug = os.path.basename(path)[:-5]
        found, warnings = problems(flows.load_template(slug), fetch)
        for line in found:
            print(f'PROBLEM {slug}: {line}')
        for line in warnings:
            print(f'note {slug}: {line}')
        total += len(found)
    print(f'{total} problems')
    sys.exit(1 if total else 0)


if __name__ == '__main__':
    main()
