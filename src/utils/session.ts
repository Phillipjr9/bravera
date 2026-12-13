export type AuthSession = {
  signedIn: boolean;
  pinVerified: boolean;
  hasPin: boolean;
  user: {
    first: string;
    last: string;
    email: string;
    memberSince: string;
    userId?: string;
  } | null;
};

export const EMPTY_SESSION: AuthSession = {
  signedIn: false,
  pinVerified: false,
  hasPin: false,
  user: null,
};
