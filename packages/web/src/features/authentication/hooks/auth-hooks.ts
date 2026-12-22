import {
  AuthenticationResponse,
  CompleteSignUpRequest,
  CreateOtpRequestBody,
  OtpType,
  RequestEmailCodeRequest,
  ResetPasswordRequestBody,
  SignInRequest,
  SignUpRequest,
  UserIdentity,
  VerifyEmailRequestBody,
  VerifyEmailCodeRequest,
} from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';

import { authenticationApi } from '@/api/authentication-api';
import { HttpError } from '@/lib/api';
import {
  betterAuthApi,
  useBetterAuthEnabled,
} from '@/vb/auth/better-auth/better-auth-api';

export const authMutations = {
  useSignIn: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (data: AuthenticationResponse) => void;
    onError: (error: HttpError) => void;
  }) => {
    return useMutation<AuthenticationResponse, HttpError, SignInRequest>({
      mutationFn: authenticationApi.signIn,
      onSuccess,
      onError,
    });
  },
  useSignUp: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (data: AuthenticationResponse) => void;
    onError: (error: HttpError) => void;
  }) => {
    return useMutation<AuthenticationResponse, HttpError, SignUpRequest>({
      mutationFn: authenticationApi.signUp,
      onSuccess,
      onError,
    });
  },
  useRequestEmailCode: ({
    onSuccess,
    onError,
  }: {
    onSuccess: () => void;
    onError: (error: HttpError) => void;
  }) => {
    return useMutation<void, HttpError, RequestEmailCodeRequest>({
      mutationFn: authenticationApi.requestEmailCode,
      onSuccess,
      onError,
    });
  },
  useCompleteSignUp: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (data: AuthenticationResponse) => void;
    onError: (error: HttpError) => void;
  }) => {
    return useMutation<
      AuthenticationResponse,
      HttpError,
      CompleteSignUpRequest
    >({
      mutationFn: authenticationApi.completeSignUp,
      onSuccess,
      onError,
    });
  },
  useVerifyEmailCode: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (data: AuthenticationResponse) => void;
    onError: (error: HttpError) => void;
  }) => {
    return useMutation<
      AuthenticationResponse,
      HttpError,
      VerifyEmailCodeRequest
    >({
      mutationFn: authenticationApi.verifyEmailCode,
      onSuccess,
      onError,
    });
  },
  useSendOtpEmail: ({
    onSuccess,
    onError,
  }: {
    onSuccess?: () => void;
    onError?: (error: HttpError) => void;
  }) => {
    const betterAuthEnabled = useBetterAuthEnabled();
    return useMutation<void, HttpError, CreateOtpRequestBody>({
      // VB-SEAM: Better Auth owns the password reset links
      mutationFn: async (request) => {
        if (betterAuthEnabled && request.type === OtpType.PASSWORD_RESET) {
          await betterAuthApi.requestPasswordReset({
            email: request.email,
            captchaToken: request.captchaToken,
          });
          return;
        }
        await authenticationApi.sendOtpEmail(request);
      },
      onSuccess,
      onError,
    });
  },
  useResetPassword: ({
    onSuccess,
    onError,
  }: {
    onSuccess: () => void;
    onError: (error: HttpError) => void;
  }) => {
    const betterAuthEnabled = useBetterAuthEnabled();
    return useMutation<void, HttpError, ResetPasswordRequestBody>({
      mutationFn: async (request) => {
        if (betterAuthEnabled) {
          await betterAuthApi.resetPassword({
            token: request.otp,
            newPassword: request.newPassword,
            captchaToken: request.captchaToken,
          });
          return;
        }
        await authenticationApi.resetPassword(request);
      },
      onSuccess,
      onError,
    });
  },
  useVerifyEmail: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (data: UserIdentity) => void;
    onError: (error: unknown) => void;
  }) => {
    return useMutation({
      mutationFn: (request: VerifyEmailRequestBody) =>
        authenticationApi.verifyEmail(request),
      onSuccess,
      onError,
    });
  },
};
