import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useSearchParams } from 'react-router-dom';

import { templatesHooks } from '@/features/templates/hooks/templates-hook';
import { FROM_QUERY_PARAM, templateIdFromPath } from '@/lib/navigation-utils';

// VB-SEAM: people arrive here from an automation page, so the card says which
// flow is waiting for them after they sign up.
export function ChosenFlow() {
  const [searchParams] = useSearchParams();
  const templateId = templateIdFromPath(searchParams.get(FROM_QUERY_PARAM));
  const { data: template } = templatesHooks.useTemplate(
    templateId ?? undefined,
  );
  if (isNil(template)) {
    return null;
  }
  return (
    <p className="-mt-4 mb-6 text-center text-sm text-gray-11">
      {t('You picked: {name}', { name: template.name })}
    </p>
  );
}
