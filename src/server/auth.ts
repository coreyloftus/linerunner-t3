import {
  getServerSession,
  type DefaultSession,
  type NextAuthOptions,
  type Profile,
} from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import DiscordProvider from "next-auth/providers/discord";

import { env } from "~/env";

const hasVerifiedEmail = (
  provider: string | undefined,
  profile?: Profile,
  email?: string | null,
) => {
  if (
    !profile?.email ||
    profile.email.includes("/") ||
    profile.email.toLowerCase() !== email?.toLowerCase()
  ) return false;
  const verification = profile as Profile & {
    email_verified?: unknown;
    verified?: unknown;
  };
  return provider === "google"
    ? verification.email_verified === true
    : provider === "discord" && verification.verified === true;
};

declare module "next-auth" {
  interface Session extends DefaultSession {
    user: { id: string } & DefaultSession["user"];
  }
}

export const authOptions: NextAuthOptions = {
  debug: false,
  callbacks: {
    signIn: ({ account, profile, user }) =>
      hasVerifiedEmail(account?.provider, profile, user.email),
    jwt: ({ token, account, profile }) => {
      if (account) {
        token.emailVerified = hasVerifiedEmail(
          account.provider,
          profile,
          token.email,
        );
        token.id = account.providerAccountId;
      }
      // Older sessions must sign in again to establish verified email ownership.
      if (token.emailVerified !== true || !token.email) {
        throw new Error("Sign in again with a verified email address.");
      }
      delete token.accessToken;
      return token;
    },
    session: ({ session, token }) => ({
      ...session,
      user: {
        ...session.user,
        id: token.id as string,
      },
    }),
  },
  providers: [
    GoogleProvider({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    }),
    DiscordProvider({
      clientId: env.DISCORD_CLIENT_ID,
      clientSecret: env.DISCORD_CLIENT_SECRET,
    }),
  ],
};

export const getServerAuthSession = () => getServerSession(authOptions);
