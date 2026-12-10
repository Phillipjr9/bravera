export type AuthSession = {
  signedIn: boolean;
  pinVerified: boolean;
  hasPin: boolean;
  accessToken?: string;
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

export const SEED_USER = {
  first: "Michael",
  last: "Anderson",
  email: "michael.anderson@example.com",
  memberSince: "2019",
  userId: "michael.anderson",
};
