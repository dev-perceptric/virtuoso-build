import {
  FROM_QUERY_PARAM,
  INVITATION_TOKEN_QUERY_PARAM,
} from '@/lib/navigation-utils';

function nextStepSearch({
  registered,
  companySpacesEnabled,
  token,
  email,
}: NextStepSearchParams): string {
  if (registered) {
    return companySpacesEnabled
      ? new URLSearchParams({
          [FROM_QUERY_PARAM]: `/invitation?${new URLSearchParams({ token })}`,
        }).toString()
      : '';
  }
  return new URLSearchParams({
    email,
    ...(companySpacesEnabled ? { [INVITATION_TOKEN_QUERY_PARAM]: token } : {}),
  }).toString();
}

export const invitationUtils = { nextStepSearch };

type NextStepSearchParams = {
  registered: boolean;
  companySpacesEnabled: boolean;
  token: string;
  email: string;
};
