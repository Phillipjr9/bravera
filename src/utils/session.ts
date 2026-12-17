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
    phone?: string;
    address?: string;
  } | null;
};

export const EMPTY_SESSION: AuthSession = {
  signedIn: false,
  pinVerified: false,
  hasPin: false,
  user: null,
};

export const SEED_USER = {
  first: "Justine",
  last: "Carrillo",
  email: "zjxiera10@example.com",
  memberSince: "2019",
  userId: "justine.carrillo",
  phone: "",
  address: "",
};

export const PREVIEW_SESSION: AuthSession = {
  signedIn: true,
  pinVerified: true,
  hasPin: true,
  user: SEED_USER,
};
