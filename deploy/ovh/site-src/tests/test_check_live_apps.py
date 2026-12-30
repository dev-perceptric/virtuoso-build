import copy
import unittest

import check_live_apps as live
import flows

PIECES = {
    'stripe': {'triggers': {'new_payment': {'props': {}, 'sampleData': {'data': {'object': {'receipt_email': None}}}}}, 'actions': {}},
    'gmail': {'triggers': {}, 'actions': {'send_email': {'props': {k: {'required': False} for k in ('receiver', 'subject', 'body_type', 'body', 'draft')}}}},
    'google-sheets': {'triggers': {}, 'actions': {'insert_row': {'props': {
        'includeTeamDrives': {'required': False}, 'first_row_headers': {'required': False}, 'as_string': {'required': False}}}}},
}


def lookup(name, version):
    return PIECES.get(name.replace(flows.PIECE, ''))


class LiveTest(unittest.TestCase):
    def setUp(self):
        self.template = flows.load_template('03-payment-thank-you')
        self.trigger = self.template['flows'][0]['trigger']
        self.action = self.trigger['nextAction']

    def one(self, needle):
        found, _ = live.problems(self.template, lookup)
        self.assertEqual(len(found), 1, found)
        self.assertIn(needle, found[0])

    def test_good_template(self):
        self.assertEqual(live.problems(self.template, lookup), ([], []))

    def test_unknown_app(self):
        self.trigger['settings']['pieceName'] = flows.PIECE + 'nope'
        self.one('New payment: the live app has no nope')

    def test_unknown_trigger(self):
        self.trigger['settings']['triggerName'] = 'nope'
        self.one('New payment: stripe has no trigger "nope"')

    def test_unknown_action(self):
        self.action['settings']['actionName'] = 'nope'
        self.one('Thank the customer: gmail has no action "nope"')

    def test_unknown_input(self):
        self.action['settings']['input']['nope'] = 1
        self.one('Thank the customer: gmail has no input "nope"')

    def test_sample_data(self):
        self.action['settings']['input']['subject'] = "{{trigger['nope']}}"
        self.one("sample data has no trigger['nope']")

    def test_no_sample_data_warns(self):
        pieces = copy.deepcopy(PIECES)
        pieces['stripe']['triggers']['new_payment']['sampleData'] = {}
        found, warnings = live.problems(self.template, lambda n, v: pieces.get(n.replace(flows.PIECE, '')))
        self.assertEqual(found, [])
        self.assertEqual(len(warnings), 1)


if __name__ == '__main__':
    unittest.main()
