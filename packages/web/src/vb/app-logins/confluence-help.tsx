import { t } from 'i18next';

export function ConfluenceHelp() {
  return (
    <section className="flex flex-col gap-3 border-t pt-4 text-sm">
      <h3 className="font-medium">{t('In the Atlassian developer console')}</h3>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-gray-11">
        <li>{t('Create an OAuth 2.0 integration.')}</li>
        <li>
          {t('Under Permissions, add the Confluence API with these rights:')}{' '}
          <span className="text-gray-12">{SCOPES.join(', ')}</span>
        </li>
        <li>
          {t('Under Authorization, paste the return address from above.')}
        </li>
        <li>
          {t(
            'Under Distribution, switch on sharing, so your customers can use it too.',
          )}
        </li>
      </ol>
    </section>
  );
}

const SCOPES = [
  'read:space:confluence',
  'read:page:confluence',
  'read:folder:confluence',
  'read:content.restriction:confluence',
];
