import unittest

import automation_checks as checks

WORDS = 'one two three four five six seven eight nine ten eleven twelve'
OTHER = 'red orange yellow green blue indigo violet black white grey pink brown'


def page(slug, body=WORDS, **changes):
    return {'id': slug, 'url': f'/automations/{slug}/', 'group': 'Sales', 'template': '03-payment-thank-you',
            'title': slug, 'description': 'd', 'body': body + '\n\n{{flow}}\n\n| Field | Value |\n|---|---|\n| a | b |', **changes}


class SharedTextTest(unittest.TestCase):
    def test_equal_and_unrelated(self):
        self.assertEqual(checks.shared_text(WORDS, WORDS), 1.0)
        self.assertEqual(checks.shared_text(WORDS, OTHER), 0.0)

    def test_ignores_case_and_punctuation(self):
        self.assertEqual(checks.shared_text(WORDS, WORDS.upper().replace(' ', ', ')), 1.0)

    def test_short_text_is_safe(self):
        self.assertEqual(checks.shared_text('one', WORDS), 0.0)


class ProblemsTest(unittest.TestCase):
    def only(self, needle, *pages):
        found = checks.problems(list(pages))
        self.assertTrue(any(needle in p for p in found), found)

    def test_good_page(self):
        self.assertEqual(checks.problems([page('a')]), [])

    def test_near_copy(self):
        self.only('share 100%', page('a'), page('b', template='02-email-to-sheet'))

    def test_different_pages_pass(self):
        self.assertEqual(checks.problems([page('a'), page('b', body=OTHER, template='02-email-to-sheet')]), [])

    def test_missing_template(self):
        self.only('no flow template named "nope"', page('a', template='nope'))
        self.only('no template', page('a', template=''))

    def test_unknown_group(self):
        self.only('group', page('a', group='Fun'))

    def test_missing_parts(self):
        self.only('{{flow}}', page('a', body=WORDS) | {'body': '| a |\n|---|\n| b |'})
        self.only('table', page('a') | {'body': '{{flow}}'})

    def test_template_used_twice(self):
        self.only('also used by', page('a'), page('b', body=OTHER))

    def test_missing_logo(self):
        # Typeform has a logo, the approval step has none
        self.only('no logo for approval', page('a', template='08-form-reply-approval'))


if __name__ == '__main__':
    unittest.main()
