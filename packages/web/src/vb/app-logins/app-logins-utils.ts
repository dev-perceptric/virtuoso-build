import { t } from 'i18next';

import { AppLoginService } from './app-logins-api';

export const appLoginsUtils = {
  filter({
    services,
    search,
  }: {
    services: AppLoginService[];
    search: string;
  }): AppLoginService[] {
    const wanted = search.trim().toLowerCase();
    const matching = services.filter((service) =>
      [service.name, ...service.apps.map((app) => app.displayName)].some(
        (name) => name.toLowerCase().includes(wanted),
      ),
    );
    return [...matching].sort((a, b) => rank(a) - rank(b));
  },
  appNames({ apps }: AppLoginService): string {
    const names = apps.slice(0, NAMES_SHOWN).map((app) => app.displayName);
    const more = apps.length - names.length;
    return more > 0
      ? t('{names} and {count} more', { names: names.join(', '), count: more })
      : names.join(', ');
  },
};

function rank(service: AppLoginService): number {
  if (service.clientId !== null) {
    return -1;
  }
  const position = OFTEN_USED.indexOf(service.host);
  return position === -1 ? OFTEN_USED.length : position;
}

const NAMES_SHOWN = 3;
const OFTEN_USED = [
  'oauth2.googleapis.com',
  'slack.com',
  'api.notion.com',
  'login.microsoftonline.com',
];
