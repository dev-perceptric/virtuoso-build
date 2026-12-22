import { ApFlagId } from '@activepieces/shared';

import { flagsHooks } from './flags-hooks';
import { platformHooks } from './platform-hooks';

export const companyHooks = {
  useCompanySpacesEnabled: (): boolean => {
    const { data } = flagsHooks.useFlag<boolean>(ApFlagId.VB_COMPANY_SPACES);
    return data === true;
  },
  useIsServerOperator: (): boolean => {
    const companySpacesEnabled = companyHooks.useCompanySpacesEnabled();
    const { platform } = platformHooks.useCurrentPlatform();
    return !companySpacesEnabled || platform.plan.customPiecesEnabled;
  },
};
