import { Navigate, useLocation } from 'react-router-dom';

import { MODE_QUERY_PARAM, SIGN_UP_MODE } from '@/lib/navigation-utils';

// VB-SEAM: the shared card opens on the sign-up form for people who came here
const SignUpPage: React.FC = () => {
  const location = useLocation();
  const search = new URLSearchParams(location.search);
  search.set(MODE_QUERY_PARAM, SIGN_UP_MODE);
  return <Navigate to={`/sign-in?${search.toString()}`} replace />;
};

SignUpPage.displayName = 'SignUpPage';

export { SignUpPage };
