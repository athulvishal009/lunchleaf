import NextAuth, { type NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

const ALLOWED_REDIRECT_ORIGINS = new Set([
  "https://www.lunchleaf.online",
  "https://lunchleaf.online",
]);

const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    }),
  ],
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async redirect({ url, baseUrl }) {
      if (url.startsWith("/")) {
        return `${baseUrl}${url}`;
      }
      try {
        const target = new URL(url);
        const base = new URL(baseUrl);
        if (
          target.origin === base.origin ||
          ALLOWED_REDIRECT_ORIGINS.has(target.origin)
        ) {
          return target.toString();
        }
      } catch {
        // Invalid URL; fall through to safe baseUrl
      }
      return baseUrl;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.name = session.user.name || (token.name as string | undefined) || "";
        session.user.email = session.user.email || (token.email as string | undefined) || "";
      }
      return session;
    },
  },
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
