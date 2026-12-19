const DOCS_BASE_URL = 'https://docs.virtuosobuild.com/automations';

export const adminDocs = {
  url: (path: string): string => `${DOCS_BASE_URL}/${path}`,
};
