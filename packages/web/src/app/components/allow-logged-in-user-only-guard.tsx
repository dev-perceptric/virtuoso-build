import { Navigate, useLocation } from 'react-router-dom';

import { AutomaticTrialActivation } from '@/features/billing';
import { projectCollectionUtils } from '@/features/projects';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

import { authenticationSession } from '../../lib/authentication-session';

type AllowOnlyLoggedInUserOnlyGuardProps = {
  children: React.ReactNode;
};
export const AllowOnlyLoggedInUserOnlyGuard = ({
  children,
}: AllowOnlyLoggedInUserOnlyGuardProps) => {
  const location = useLocation();
  if (!authenticationSession.isLoggedIn()) {
    const searchParams = new URLSearchParams();
    searchParams.set('from', location.pathname + location.search);
    const signInPath = `/sign-in?${searchParams.toString()}`;
    // VB-SEAM: links from Slack and email open the right page after sign-in
    authenticationSession.logOut({ signInPath });
    return <Navigate to={signInPath} replace />;
  }
  if (authenticationSession.isOnboarding()) {
    return <Navigate to="/create-platform" replace />;
  }
  return <LoggedInSession>{children}</LoggedInSession>;
};

function LoggedInSession({ children }: { children: React.ReactNode }) {
  platformHooks.useCurrentPlatform();
  flagsHooks.useFlags();
  projectCollectionUtils.useCurrentProject();
  return (
    <>
      <AutomaticTrialActivation />
      {children}
    </>
  );
}
