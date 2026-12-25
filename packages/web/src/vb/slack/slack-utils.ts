import { t } from 'i18next';

import { libraryUtils } from '../library/library-utils';

export const slackUtils = {
  problemText(error: unknown): string {
    const texts: Record<string, () => string> = {
      slack_sign_in_expired: () =>
        t('This sign-in link was already used or is too old. Start again.'),
      slack_workspace_taken: () =>
        t(
          'Another team already uses this Slack workspace. Disconnect it there first.',
        ),
      slack_whole_organization: () =>
        t(
          'Pick one workspace in Slack. A whole organization can’t be connected.',
        ),
      slack_not_set_up: () =>
        t('Slack is not set up on this server. Ask the server operator.'),
      slack_unreachable: () => t('Slack did not answer. Try again.'),
    };
    return (
      texts[libraryUtils.codeOf(error)]?.() ??
      t('Slack could not be connected. Try again.')
    );
  },
};
