import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import prisma from "@/prisma/client";
import { NextAuthOptions } from "next-auth";
import bcrypt from "bcryptjs";
import { CLIENT_IP_HEADER } from "@/app/lib/clientIp";
import limiter from "@/app/lib/rateLimit";

const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    CredentialsProvider({
      name: "Email & Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        if (!credentials?.email || !credentials.password) return null;

        const email = credentials.email.toLowerCase().trim();
        const address = String(request.headers?.[CLIENT_IP_HEADER] ?? "unknown");
        const limits = [
          ["signInHere", `${email} ${address}`],
          ["signInEmail", email],
          ["signInAddress", address],
        ] as const;
        if (limits.some(([name, who]) => limiter.wait(name, who)))
          throw new Error("TooManySignIns"); // read by SignInForm
        // Counted now and taken back if the password is right: guesses sent all
        // at once would otherwise pass before the first of them has failed.
        limits.forEach(([name, who]) => limiter.count(name, who));

        const user = await prisma.user.findUnique({ where: { email } });
        // Users created through Google have no password; they must keep
        // using Google (or we'd silently merge accounts).
        if (!user?.hashedPassword) return null;

        const isValid = await bcrypt.compare(
          credentials.password,
          user.hashedPassword
        );
        if (!isValid) return null;
        limiter.clear("signInHere", `${email} ${address}`);
        limiter.giveBack("signInEmail", email);
        limiter.giveBack("signInAddress", address);

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        };
      },
    }),
  ],
  pages: {
    signIn: "/auth/signin",
  },
  callbacks: {
    jwt({ token, account, user, trigger, session }) {
      if (account) {
        token.accessToken = account.access_token;
        token.id = user?.id;
      }
      // Called from useSession().update() after profile completion so the
      // navbar name/avatar refresh without re-login.
      if (trigger === "update" && session) {
        if (session.name !== undefined) token.name = session.name;
        if (session.image !== undefined) token.picture = session.image;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id;
      return session;
    },
  },
  session: {
    strategy: "jwt",
  },
};

export default authOptions;
