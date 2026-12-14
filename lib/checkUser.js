import { auth, currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import { getAssignedRoleForEmail } from "@/lib/roles";

const PLAN_CREDITS = {
  "free": 1,
  "starter": 5,
  "pro": 15,
}

const getCurrentPlan = async () => {
  const { has } = await auth();
  if (has({ plan: "pro" })) return "pro";
  if (has({ plan: "starter" })) return "starter";
  return "free";
}

const shouldAllocateCredits = (dbUser, currentPlan) => {
  if (dbUser.currentPlan !== currentPlan) return true;
  if (!dbUser.creditsLastAllocatedAt) return true;

  const now = new Date();
  const last = new Date(dbUser.creditsLastAllocatedAt);
  return now.getFullYear() > last.getFullYear() || now.getMonth() > last.getMonth();
}

export const checkUser = async () => {
  const user = await currentUser();
  if (!user) return null;

  try {
    const email = user.emailAddresses[0]?.emailAddress ?? "";
    const assignedRole = getAssignedRoleForEmail(email);
    const currentPlan = await getCurrentPlan();
    const credits = PLAN_CREDITS[currentPlan];
    const resolvedName =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
      email.split("@")[0] ||
      "User";

    const loggedInUser = await db.user.findUnique({
      where: { clerkUserId: user.id },
    });

    if (loggedInUser) {
      const needsCreditUpdate = shouldAllocateCredits(loggedInUser, currentPlan);
      const needsRoleSync = loggedInUser.role !== assignedRole;
      const needsNameFix =
        (!loggedInUser.name || loggedInUser.name === "null null") &&
        resolvedName !== "null null";

      if (needsCreditUpdate || needsRoleSync || needsNameFix) {
        return await db.user.update({
          where: { clerkUserId: user.id },
          data: {
            ...(needsRoleSync && { role: assignedRole }),
            ...(needsNameFix && { name: resolvedName }),
            ...(needsCreditUpdate && {
              credits,
              currentPlan,
              creditsLastAllocatedAt: new Date(),
            }),
          },
        });
      }
      return loggedInUser;
    }

    return await db.user.create({
      data: {
        clerkUserId: user.id,
        email,
        name: resolvedName,
        imageUrl: user.imageUrl,
        role: assignedRole,
        currentPlan,
        credits,
        creditsLastAllocatedAt: new Date(),
      },
    });
  } catch (err) {
    console.error("Checking User Error:", err.message);
    return null;
  }
}