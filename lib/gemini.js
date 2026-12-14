import { GoogleGenerativeAI } from "@google/generative-ai";

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
];

const MODEL_TIMEOUT_MS = 15000;

function extractJson(rawText) {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBracket = cleaned.indexOf("[");
    const firstBrace = cleaned.indexOf("{");
    const start =
      firstBracket === -1
        ? firstBrace
        : firstBrace === -1
        ? firstBracket
        : Math.min(firstBracket, firstBrace);

    const lastBracket = cleaned.lastIndexOf("]");
    const lastBrace = cleaned.lastIndexOf("}");
    const end = Math.max(lastBracket, lastBrace);

    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }

    throw new Error("Gemini returned an invalid JSON response.");
  }
}

/**
 * Generates structured JSON from Gemini, falling back across flash models
 * if a model is temporarily unavailable (e.g. 503 high demand).
 */
export async function generateJsonWithGemini(prompt) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment variables.");
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  let lastError;

  for (const modelName of GEMINI_MODELS) {
    try {
      const model = genAI.getGenerativeModel(
        {
          model: modelName,
          generationConfig: {
            responseMimeType: "application/json",
          },
        },
        { timeout: MODEL_TIMEOUT_MS }
      );
      const result = await model.generateContent(prompt);
      return extractJson(result.response.text());
    } catch (error) {
      lastError = error;
      console.warn(`[gemini] ${modelName} failed:`, error?.message || error);
    }
  }

  throw lastError || new Error("All Gemini models failed to respond.");
}
