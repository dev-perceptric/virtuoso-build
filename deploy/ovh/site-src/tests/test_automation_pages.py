import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

import articles

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def page(slug, group, template='03-payment-thank-you', body='First.\n\n{{flow}}\n\nLast.'):
    url = f'/automations/{slug}/'
    return {'id': slug, 'title': slug.title(), 'description': 'About ' + slug, 'url': url, 'md_url': url.rstrip('/') + '.md',
            'updated': '2026-12-30', 'group': group, 'template': template, 'body': body}


class AutomationPagesTest(unittest.TestCase):
    def test_flow_marker_becomes_picture_and_button(self):
        out = articles.article_page(page('a', 'Sales'), articles.render_body(page('a', 'Sales'), articles.Converter(set(), '')))
        self.assertIn('class="flow-pic"', out)
        self.assertIn('sign-up?from=%2Ftemplates%2Fvbtplbf6de7aa290c7644&amp;utm_source=automation-page&amp;utm_content=a', out)
        self.assertIn('Use this flow', out)
        self.assertNotIn('{{flow}}', out)

    def test_markdown_copy_has_a_plain_link(self):
        twin = articles.markdown_twin(page('a', 'Sales'))
        self.assertIn('[Use this flow](https://automations.virtuosobuild.com/sign-up?', twin)
        self.assertNotIn('{{flow}}', twin)

    def test_hub_groups_pages(self):
        out = articles.hub_page('/automations/', [page('b', 'Support'), page('a', 'Sales')])
        self.assertLess(out.index('Sales</h2>'), out.index('/automations/a/'))
        self.assertLess(out.index('/automations/a/'), out.index('Support</h2>'))
        self.assertLess(out.index('Support</h2>'), out.index('/automations/b/'))
        self.assertNotIn('Marketing</h2>', out)

    def test_related_prefers_same_group(self):
        pages = [page('a', 'Sales'), page('b', 'Support'), page('c', 'Sales')]
        out = articles.related(pages[0], pages)
        self.assertLess(out.index('/automations/c/'), out.index('/automations/b/'))


class BuildTest(unittest.TestCase):
    def build(self, **env):
        root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, root)
        site = os.path.join(root, 'site')
        shutil.copytree(os.path.join(HERE, '..', 'site'), site)
        done = subprocess.run([sys.executable, 'build.py'], cwd=HERE, capture_output=True, text=True, env={**os.environ, 'SITE_ROOT': site, **env})
        self.assertEqual(done.returncode, 0, done.stderr)
        return site

    def test_empty_hub_is_not_published(self):
        if any(a['url'].startswith('/automations/') for a in articles.load()):
            self.skipTest('automation pages are live')
        site = self.build()
        self.assertNotIn('/automations/', open(os.path.join(site, 'sitemap.xml')).read())
        self.assertFalse(os.path.exists(os.path.join(site, 'automations')))
        self.assertNotIn('/automations/', open(os.path.join(site, '404.html')).read())
        self.assertNotIn('/automations/', open(os.path.join(site, 'integrations/index.html')).read())

    def test_build_stops_on_a_bad_page(self):
        path = os.path.join(HERE, 'content/automations/zz-test-page.md')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        self.addCleanup(os.remove, path)
        with open(path, 'w') as f:
            f.write('---\nid: ZZ\ntitle: T\ndescription: D\nurl: /automations/zz-test-page/\nstatus: draft\n---\nText')
        done = subprocess.run([sys.executable, 'build.py'], cwd=HERE, capture_output=True, text=True, env={**os.environ, 'SITE_ROOT': '/nonexistent'})
        self.assertNotEqual(done.returncode, 0)
        self.assertIn('/automations/zz-test-page/: no template', done.stderr)

    def test_drafts_can_be_previewed(self):
        if not any(a['url'].startswith('/automations/') for a in articles.hidden()):
            self.skipTest('no draft automation pages yet')
        site = self.build(SHOW_DRAFTS='1')
        self.assertIn('/automations/', open(os.path.join(site, 'sitemap.xml')).read())
        for path in ('integrations', 'solutions/sales', 'solutions/finance'):
            self.assertRegex(open(os.path.join(site, path, 'index.html')).read(), r'href="/automations/[a-z]')
        hub = open(os.path.join(site, 'automations/index.html')).read()
        for link in re.findall(r'href="(/automations/[^"]+/)"', hub):
            self.assertTrue(os.path.exists(os.path.join(site, link.strip('/'), 'index.html')), link)


if __name__ == '__main__':
    unittest.main()
