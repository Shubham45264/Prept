"use server"

import { currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";

export const getCurrentUser = async () => {
  const user = await currentUser();
  if (!user) return null;

  const dbUser = await db.user.findUnique({
    where: { clerkUserId: user.id },
    select: {
      email: true,
      role: true,
      name: true,
      title: true,
      company: true,
      yearsExp: true,
      bio: true,
      categories: true,
      imageUrl: true,
      credits: true,
      creditBalance: true,
    },
  });

  return dbUser;
};