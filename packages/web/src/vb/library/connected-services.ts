import { t } from 'i18next';

import type {
  ConnectedKind,
  LibraryAvailability,
  LibraryPlace,
} from './library-api';

export const connectedServices: Record<ConnectedKind, ConnectedService> = {
  github: {
    name: 'GitHub',
    texts: () => ({
      about: t('Pick the repositories with your documentation'),
      addTitle: t('Add GitHub repositories'),
      reads: t(
        'We read documents, issues and pull requests, but no code. We can never change anything.',
      ),
      question: t('Which repositories should be searchable?'),
      search: t('Search repositories'),
      noMatch: t('No repository matches.'),
      missing: t('Is a repository missing? Allow it on GitHub first.'),
      nothing: t(
        'We can’t open any repositories yet. Choose them on GitHub, then come back.',
      ),
      cutOff: t('This list is too long to show in full.'),
      whoSees: t(
        'Everyone you share this source with can read them here, even people who can’t open them on GitHub.',
      ),
      connection: t('GitHub connection'),
      change: t('Change repositories'),
      removed: t(
        'Chat and agents can no longer search it. Everything we read from it is deleted. Nothing changes on GitHub.',
      ),
    }),
    signInAddress: ({ status, redirectUrl, state }) =>
      status.github === null
        ? null
        : addressWith({
            base: 'https://github.com/login/oauth/authorize',
            query: {
              client_id: status.github.clientId,
              redirect_uri: redirectUrl,
              state,
            },
          }),
    placesAddress: (status) => status?.github?.installAddress ?? null,
    isLive: (status) => status?.github?.isLive ?? false,
    noteOf: (place) => (place.isPrivate ? t('Private') : undefined),
  },
  confluence: {
    name: 'Confluence',
    texts: () => ({
      about: t('Pick the spaces to include'),
      addTitle: t('Add Confluence spaces'),
      reads: t(
        'We read the pages in the spaces you pick. We can never change anything.',
      ),
      question: t('Which spaces should be searchable?'),
      search: t('Search spaces'),
      noMatch: t('No space matches.'),
      missing: t('Personal spaces are not in this list.'),
      nothing: t('You can’t open any spaces with this sign-in.'),
      cutOff: t('This list is too long to show in full.'),
      whoSees: t(
        'Everyone you share this source with can read them here, even people who can’t open them in Confluence. Pages that only some people may open are left out.',
      ),
      connection: t('Confluence connection'),
      change: t('Change spaces'),
      removed: t(
        'Chat and agents can no longer search it. Everything we read from it is deleted. Nothing changes in Confluence.',
      ),
    }),
    signInAddress: ({ status, redirectUrl, state }) =>
      status.confluence === null
        ? null
        : addressWith({
            base: 'https://auth.atlassian.com/authorize',
            query: {
              audience: 'api.atlassian.com',
              client_id: status.confluence.clientId,
              scope: status.confluence.scope,
              redirect_uri: redirectUrl,
              state,
              response_type: 'code',
              prompt: 'consent',
            },
          }),
    placesAddress: () => null,
    isLive: () => true,
    noteOf: (place) => place.groupName,
  },
};

function addressWith({
  base,
  query,
}: {
  base: string;
  query: Record<string, string>;
}): string {
  return `${base}?${new URLSearchParams(query)
    .toString()
    .replaceAll('+', '%20')}`;
}

export type ConnectedService = {
  name: string;
  texts: () => {
    about: string;
    addTitle: string;
    reads: string;
    question: string;
    search: string;
    noMatch: string;
    missing: string;
    nothing: string;
    cutOff: string;
    whoSees: string;
    connection: string;
    change: string;
    removed: string;
  };
  signInAddress: (params: {
    status: LibraryAvailability;
    redirectUrl: string;
    state: string;
  }) => string | null;
  placesAddress: (status: LibraryAvailability | undefined) => string | null;
  isLive: (status: LibraryAvailability | undefined) => boolean;
  noteOf: (place: LibraryPlace) => string | undefined;
};
