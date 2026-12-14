"use server";

import { currentUser } from "@clerk/nextjs/server";
import { generateJsonWithGemini } from "@/lib/gemini";

const CATEGORY_PROMPTS = {
  FRONTEND: "React, JavaScript, CSS, performance, accessibility, browser APIs",
  BACKEND:
    "Node.js, REST APIs, databases, authentication, caching, scalability",
  FULLSTACK:
    "full-stack architecture, API design, state management, deployment",
  DSA: "data structures, algorithms, time complexity, problem solving",
  SYSTEM_DESIGN:
    "distributed systems, scalability, databases, microservices, caching",
  BEHAVIORAL:
    "leadership, teamwork, conflict resolution, career growth, STAR method",
  PRODUCT_DESIGN:
    "product sense, user research, metrics, prioritization, UX trade-offs",
  DEVOPS: "CI/CD, Docker, Kubernetes, cloud infrastructure, monitoring",
  MOBILE:
    "React Native, iOS/Android, performance, offline support, app lifecycle",
};

export const generateInterviewQuestions = async ({ category }) => {
  try {
    const user = await currentUser();
    if (!user) throw new Error("Unauthorized");

    if (!category || !CATEGORY_PROMPTS[category])
      throw new Error("Invalid category");

    const prompt = `You are an expert technical interviewer. Generate 6 interview questions for a ${category} role covering: ${CATEGORY_PROMPTS[category]}.

Do NOT include answers or explanations—only provide the questions.

Respond ONLY with a valid JSON array. No markdown, no backticks, no explanation. Example format:
[{"question": "..."}, {"question": "..."}]`;

    const questions = await generateJsonWithGemini(prompt);
    if (!Array.isArray(questions)) {
      throw new Error("Invalid question list format returned by Gemini.");
    }

    return { questions };
  } catch (error) {
    console.error("generateInterviewQuestions error:", error);
    return {
      error: error.message || "Failed to generate interview questions. Please verify your GEMINI_API_KEY configuration."
    };
  }
};