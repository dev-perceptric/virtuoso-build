import { isNil, Permission } from '@activepieces/core-utils';
import { ApEdition, ApFlagId, PlatformRole } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';

import { authenticationApi } from '@/api/authentication-api';
import { platformApi } from '@/api/platforms-api';
import { companyHooks } from '@/hooks/company-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';

export const useAuthorization = (projectId?: string) => {
  const { data: edition } = flagsHooks.useFlag(ApFlagId.EDITION);

  const companySpacesEnabled = companyHooks.useCompanySpacesEnabled();
  // VB-SEAM: with company spaces on, projects have roles in this edition too
  const rolesApply = edition !== ApEdition.COMMUNITY || companySpacesEnabled;

  const platformId = authenticationSession.getPlatformId();
  const scopedProjectId = projectId ?? authenticationSession.getProjectId();
  const { data: projectRole, isLoading } = useQuery({
    queryKey: ['project-role', scopedProjectId],
    queryFn: async () => {
      const platform = await platformApi.getCurrentPlatform();
      if (platform.plan.projectRolesEnabled) {
        const projectRole = await authenticationApi.getCurrentProjectRole({
          projectId: scopedProjectId ?? '',
        });
        return projectRole;
      }
      return null;
    },
    retry: false,
    enabled: !isNil(edition) && rolesApply && !isNil(platformId),
  });

  const checkAccess = (permission: Permission) => {
    if (isLoading || !rolesApply) {
      return true;
    }

    return projectRole?.permissions?.includes(permission) ?? true;
  };

  return { checkAccess, isFetchingProjectRole: isLoading };
};

export const useIsPlatformAdmin = () => {
  const platformRole = userHooks.getCurrentUserPlatformRole();
  return platformRole === PlatformRole.ADMIN;
};

export const useIsPlatformPrivileged = () => {
  const platformRole = userHooks.getCurrentUserPlatformRole();
  return (
    platformRole === PlatformRole.ADMIN ||
    platformRole === PlatformRole.OPERATOR
  );
};
