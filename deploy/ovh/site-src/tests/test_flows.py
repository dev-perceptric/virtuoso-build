import unittest

import flows


class FlowsTest(unittest.TestCase):
    def test_id_matches_the_app(self):
        self.assertEqual(flows.template_id('03-payment-thank-you'), 'vbtplbf6de7aa290c7644')

    def test_steps_keep_order(self):
        s = flows.steps(flows.load_template('03-payment-thank-you'))
        self.assertEqual([(x['app'], x['kind']) for x in s],
                         [('stripe', 'trigger'), ('gmail', 'action'), ('google-sheets', 'action')])

    def test_steps_inside_a_branch_carry_its_name(self):
        s = flows.steps(flows.load_template('08-form-reply-approval'))
        self.assertIn('Approved', [x['branch'] for x in s])

    def test_use_url(self):
        self.assertEqual(
            flows.use_url('03-payment-thank-you', 'stripe-page'),
            'https://automations.virtuosobuild.com/sign-up?from=%2Ftemplates%2Fvbtplbf6de7aa290c7644'
            '&utm_source=automation-page&utm_content=stripe-page')

    def test_missing_template_names_the_slug(self):
        with self.assertRaisesRegex(SystemExit, 'nope'):
            flows.load_template('nope')

    def test_picture_escapes_names_and_describes_steps(self):
        t = flows.load_template('03-payment-thank-you')
        t['flows'][0]['trigger']['displayName'] = '<b>'
        self.assertNotIn('<b>', flows.picture(t))
        self.assertIn('Add a row to the sheet', flows.picture(t))


if __name__ == '__main__':
    unittest.main()
