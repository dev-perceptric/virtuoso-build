import { t } from 'i18next';

import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';

import type {
  LibraryKind,
  LibraryRefresh,
  LibraryScope,
  LibrarySource,
} from './library-api';

export const libraryUtils = {
  isBusy(source: Pick<LibrarySource, 'status'>): boolean {
    return source.status === 'waiting' || source.status === 'reading';
  },
  percent({
    kind,
    pagesFound,
    pagesRead,
  }: Pick<LibrarySource, 'kind' | 'pagesFound' | 'pagesRead'>): number {
    const goal = Math.min(pagesFound, MAX_PAGES[kind]);
    return goal === 0 ? 0 : Math.min(99, Math.round((pagesRead / goal) * 100));
  },
  statusText(source: LibrarySource): string {
    if (source.status === 'waiting') {
      return t('Starting soon');
    }
    if (source.status === 'reading') {
      const percent = libraryUtils.percent(source);
      return source.kind === 'files'
        ? t('Reading files, {percent}%', { percent })
        : t('Reading pages, {percent}%', { percent });
    }
    if (source.status === 'failed') {
      return libraryUtils.problemText(source.error);
    }
    if (source.pages === 0 && source.lastSyncedAt === null) {
      return t('Nothing read yet');
    }
    return t('Up to date, {ago}', {
      ago: libraryUtils.ago(source.lastSyncedAt),
    });
  },
  problemText(code: string | null): string {
    const texts: Record<string, () => string> = {
      unreachable: () =>
        t('The website did not answer. We try again tomorrow.'),
      private_address: () => t('This address is private, so we can’t read it.'),
      not_found: () => t('This page does not exist. Check the link.'),
      refused: () => t('The website asks for a sign-in, or keeps readers out.'),
      not_a_page: () => t('This link is not a web page.'),
      blocked_by_site: () => t('The website asks readers like us to stay out.'),
      no_text: () => t('There is no text to read. It may be a scan or images.'),
      no_file_worked: () => t('None of the files could be read.'),
      could_not_read: () =>
        t('This file could not be opened. Try saving it again as PDF or Word.'),
      interrupted: () => t('Reading stopped halfway. Read it again.'),
      library_full: () =>
        t('Knowledge is full, so some pages were left out. Remove a source.'),
      plan_full: () =>
        t(
          'Your plan has no room for more pages, so some were left out. Pick a bigger plan or remove a source.',
        ),
      ai_limit_reached: () =>
        t('The AI limit is reached, so search only matches words for now.'),
      meaning_unavailable: () =>
        t('Search only matches words for now. We try again tomorrow.'),
      bad_address: () => t('Paste a full link, like https://example.com.'),
      already_added: () => t('This website is already here.'),
      too_many_sources: () => t('This project has the most sources it can.'),
      too_many_files: () => t('One source holds up to 50 files.'),
      wrong_file_type: () =>
        t('Use PDF, Word (.docx), text or Markdown files.'),
      notion_sign_in: () =>
        t(
          'Notion no longer lets us in, so its pages were removed. Connect again.',
        ),
      notion_not_set_up: () =>
        t(
          'The Notion connection is not set up right on this server. Tell the operator.',
        ),
      notion_refused: () =>
        t('Notion did not allow this. Connect again and share the pages.'),
      notion_unreachable: () =>
        t('Notion is not answering right now. Try again in a few minutes.'),
      notion_not_connected: () =>
        t('The sign-in did not finish. Continue to Notion again.'),
      notion_other_workspace: () =>
        t('That is another Notion workspace. Add it as a new source instead.'),
      notion_no_pages: () =>
        t('The picked pages are gone or no longer shared. Pick pages again.'),
      notion_too_big: () =>
        t(
          'One source holds up to 1,000 Notion pages, so some were left out. Pick fewer.',
        ),
      github_sign_in: () =>
        t(
          'GitHub no longer lets us in, so the copy was removed. Connect again.',
        ),
      github_not_set_up: () =>
        t(
          'The GitHub connection is not set up right on this server. Tell the operator.',
        ),
      github_refused: () =>
        t(
          'GitHub did not allow this. An owner may have to approve the app’s access first.',
        ),
      github_unreachable: () =>
        t('GitHub is not answering right now. We try again soon.'),
      github_not_connected: () =>
        t('The sign-in did not finish. Sign in again.'),
      github_no_access: () =>
        t(
          'We can no longer open these repositories, so the copy was removed. Allow them on GitHub again, or pick others.',
        ),
      github_some_lost: () =>
        t(
          'We can no longer open some repositories, so their copy was removed.',
        ),
      github_no_pages: () =>
        t('There are no documents or issues in these repositories yet.'),
      github_too_big: () =>
        t(
          'One source holds up to 2,000 documents and issues, so some were left out. Pick fewer repositories.',
        ),
      confluence_sign_in: () =>
        t(
          'Confluence no longer lets us in, so the copy was removed. Connect again.',
        ),
      confluence_not_set_up: () =>
        t(
          'The Confluence connection is not set up right on this server. Tell the operator.',
        ),
      confluence_refused: () =>
        t(
          'Confluence did not allow this. Connect again with someone who can open these spaces.',
        ),
      confluence_unreachable: () =>
        t('Confluence is not answering right now. We try again soon.'),
      confluence_not_connected: () =>
        t('The sign-in did not finish. Sign in again.'),
      confluence_no_access: () =>
        t(
          'We can no longer open these spaces, so the copy was removed. Connect again.',
        ),
      confluence_some_lost: () =>
        t('We can no longer open some spaces, so their copy was removed.'),
      confluence_no_pages: () =>
        t('There are no pages here that everyone in Confluence may open.'),
      confluence_too_big: () =>
        t(
          'One source holds up to 1,000 Confluence pages, so some were left out. Pick fewer spaces.',
        ),
      nothing_chosen: () => t('We can no longer open the pages you picked.'),
      file_too_big: () => t('Files can be up to 20 MB.'),
    };
    return texts[code ?? '']?.() ?? t('Something went wrong. Try again.');
  },
  codeOf(error: unknown): string {
    if (!api.isError(error)) {
      return '';
    }
    if (error.response?.status === api.httpStatus.PayloadTooLarge) {
      return 'file_too_big';
    }
    const message = /"message":"([a-z_]+)"/.exec(
      JSON.stringify(error.response?.data ?? {}),
    );
    return message?.[1] ?? '';
  },
  scopeText({
    scope,
    projectName,
  }: {
    scope: LibraryScope;
    projectName: string;
  }): string {
    return scope === 'company'
      ? t('Everyone in the company')
      : t('Everyone in {name}', { name: projectName });
  },
  refreshText(refresh: LibraryRefresh): string {
    const texts: Record<LibraryRefresh, string> = {
      daily: t('Every day'),
      weekly: t('Every week'),
      never: t('Only when I ask'),
    };
    return texts[refresh];
  },
  ago(date: string | null): string {
    return date === null
      ? t('not yet')
      : formatUtils.formatDateToAgo(new Date(date));
  },
  fileSourceName(files: File[]): string {
    const [first] = files;
    if (first === undefined) {
      return t('Files');
    }
    return files.length === 1
      ? first.name.slice(0, MAX_NAME)
      : t('{name} and {count} more', {
          name: first.name.slice(0, MAX_NAME - 20),
          count: files.length - 1,
        });
  },
  withCitationLinks({
    text,
    numbers,
  }: {
    text: string;
    numbers: number[];
  }): string {
    return text.replace(CITATION, (_, group: string) =>
      group
        .split(',')
        .map(Number)
        .filter((number) => numbers.includes(number))
        .map((number) => ` [${number}](${CITATION_LINK}${number})`)
        .join(''),
    );
  },
  citationNumber(target: EventTarget): number | null {
    const link =
      target instanceof Element
        ? target.closest(`a[href^="${CITATION_LINK}"]`)
        : null;
    const href = link?.getAttribute('href');
    return href === null || href === undefined
      ? null
      : Number(href.slice(CITATION_LINK.length));
  },
};

const MAX_PAGES: Record<LibraryKind, number> = {
  website: 200,
  files: 200,
  notion: 1000,
  github: 2000,
  confluence: 1000,
};
const MAX_NAME = 100;
const CITATION = /\s?\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g;
const CITATION_LINK = '#source-';
