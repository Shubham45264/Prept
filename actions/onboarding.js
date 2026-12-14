"use server"

import { currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import { getAssignedRoleForEmail, isInterviewerEmail } from "@/lib/roles";

export const completeOnboarding = async (data) => {
  const user = await currentUser();

  if (!user) {
    throw new Error("Unauthorized");

  }

  const email = user.emailAddresses[0]?.emailAddress ?? "";
  const assignedRole = getAssignedRoleForEmail(email);
  const { role, title, company, yearsExp, bio, categories } = data;

  if (!role || !["INTERVIEWEE", "INTERVIEWER"].includes(role)) {
    throw new Error("Invalid role");
  }

  if (role === "INTERVIEWER" && !isInterviewerEmail(email)) {
    throw new Error("Only the designated interviewer account can be an interviewer.");
  }

  const finalRole = assignedRole;

  if (finalRole === "INTERVIEWER") {
    if (!title || !company || !yearsExp || !bio || !categories?.length
    ) {
      throw new Error("Please fill in all required Fields");
    }
  }

  try {
    const existingUser = await db.user.findUnique({
      where: { clerkUserId: user.id },
      select: {
        id: true,
        availabilities: { select: { id: true }, take: 1 },
      },
    });

    if (!existingUser) {
      throw new Error("User record not found");
    }

    const shouldCreateAvailability =
      finalRole === "INTERVIEWER" && existingUser.availabilities.length === 0;

    await db.user.update({
      where: { clerkUserId: user.id },
      data: {
        role: finalRole,
        ...(finalRole === "INTERVIEWER" && {
          title,
          company,
          yearsExp: yearsExp?.toString(),
          bio,
          categories,
          ...(shouldCreateAvailability && {
            availabilities: {
              create: {
                startTime: new Date(new Date().setHours(9, 0, 0, 0)),
                endTime: new Date(new Date().setHours(17, 0, 0, 0)),
                status: "AVAILABLE",
              },
            },
          }),
        }),
      },
    });

    return { success: true };
  } catch (error) {
    console.error("Onboarding error", error);
    throw new Error("Something went wrong.Please try again");
  }
};

export const switchRole = async () => {
  throw new Error(
    "Role switching is disabled. Only the designated interviewer account has the interviewer role."
  );
};
