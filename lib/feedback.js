import { StreamClient } from "@stream-io/node-sdk";
import { db } from "@/lib/prisma";
import { generateJsonWithGemini } from "@/lib/gemini";

const VALID_RATINGS = ["POOR", "AVERAGE", "GOOD", "EXCELLENT"];

function buildSpeakerMap(booking) {
  return {
    [booking.interviewer.clerkUserId]:
      booking.interviewer.name ?? "Interviewer",
    [booking.interviewee.clerkUserId]:
      booking.interviewee.name ?? "Interviewee",
  };
}

/**
 * Parses Stream's JSONL transcription format into a speaker-labeled transcript.
 */
export function parseStreamJsonlTranscript(jsonlText, booking) {
  const speakerMap = buildSpeakerMap(booking);

  const lines = jsonlText
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter((entry) => entry?.type === "speech" && entry?.text);

  if (lines.length === 0) return "";

  return lines
    .map((l) => `${speakerMap[l.speaker_id] ?? l.speaker_id}: ${l.text}`)
    .join("\n");
}

/**
 * Evaluates an interview transcript with Gemini and saves the Feedback record.
 */
export async function generateAndSaveFeedback({ booking, transcript }) {
  if (booking.feedback) {
    return { ok: true, alreadyExists: true };
  }

  if (!transcript?.trim()) {
    return { ok: false, reason: "empty_transcript" };
  }

  const categories = booking.interviewer.categories?.join(", ") ?? "General";

  const prompt = `You are an expert technical interviewer evaluating a mock interview.

Interview categories: ${categories}
Interviewer: ${booking.interviewer.name}
Candidate: ${booking.interviewee.name}

TRANSCRIPT:
${transcript}

Analyze the candidate's performance. Respond ONLY with a valid JSON object, no markdown, no backticks, no explanation:
{
  "summary": "2-3 sentence overall summary of the session",
  "technical": "Assessment of technical knowledge and accuracy",
  "communication": "Assessment of clarity, structure, and communication style",
  "problemSolving": "Assessment of problem-solving approach and thought process",
  "recommendation": "HIRE / CONSIDER / NO_HIRE with a one-sentence reason",
  "strengths": ["strength 1", "strength 2", "strength 3"],
  "improvements": ["improvement 1", "improvement 2", "improvement 3"],
  "overallRating": "POOR or AVERAGE or GOOD or EXCELLENT"
}`;

  const feedbackData = await generateJsonWithGemini(prompt);
  const overallRating = VALID_RATINGS.includes(feedbackData.overallRating)
    ? feedbackData.overallRating
    : "AVERAGE";

  await db.$transaction([
    db.feedback.upsert({
      where: { bookingId: booking.id },
      create: {
        bookingId: booking.id,
        summary: feedbackData.summary || "Session completed.",
        technical: feedbackData.technical || "N/A",
        communication: feedbackData.communication || "N/A",
        problemSolving: feedbackData.problemSolving || "N/A",
        recommendation: feedbackData.recommendation || "CONSIDER",
        strengths: Array.isArray(feedbackData.strengths)
          ? feedbackData.strengths
          : [],
        improvements: Array.isArray(feedbackData.improvements)
          ? feedbackData.improvements
          : [],
        overallRating,
      },
      update: {},
    }),
    db.booking.update({
      where: { id: booking.id },
      data: { status: "COMPLETED" },
    }),
  ]);

  const earnExists = await db.creditTransaction.findFirst({
    where: { bookingId: booking.id, type: "BOOKING_EARNING" },
  });

  if (!earnExists) {
    await db.creditTransaction.create({
      data: {
        userId: booking.interviewer.id,
        amount: booking.creditsCharged,
        type: "BOOKING_EARNING",
        bookingId: booking.id,
      },
    });
  }

  return { ok: true };
}

/**
 * Fetches recordings and transcriptions directly from Stream (works even in
 * localhost dev where Stream webhooks cannot reach the app) and saves AI feedback.
 */
export async function syncBookingFeedbackFromStream({
  booking,
  fallbackTranscript = "",
}) {
  if (!booking.streamCallId) {
    return { ok: false, reason: "missing_call_id" };
  }

  const streamClient = new StreamClient(
    process.env.NEXT_PUBLIC_STREAM_API_KEY,
    process.env.STREAM_SECRET_KEY
  );
  const call = streamClient.video.call("default", booking.streamCallId);

  // Sync recording URL if available and not yet saved
  if (!booking.recordingUrl) {
    try {
      const recRes = await call.listRecordings();
      const latestRec = recRes?.recordings?.at(-1);
      if (latestRec?.url) {
        await db.booking.update({
          where: { id: booking.id },
          data: { recordingUrl: latestRec.url },
        });
      }
    } catch (err) {
      console.warn("[syncBookingFeedback] listRecordings failed:", err?.message);
    }
  }

  if (booking.feedback) {
    return { ok: true, alreadyExists: true };
  }

  let transcript = "";
  try {
    const transRes = await call.listTranscriptions();
    const latestTrans = transRes?.transcriptions?.at(-1);
    if (latestTrans?.url) {
      const res = await fetch(latestTrans.url);
      const jsonlText = await res.text();
      transcript = parseStreamJsonlTranscript(jsonlText, booking);
    }
  } catch (err) {
    console.warn("[syncBookingFeedback] listTranscriptions failed:", err?.message);
  }

  if (!transcript && fallbackTranscript?.trim()) {
    transcript = fallbackTranscript.trim();
  }

  if (!transcript) {
    return { ok: false, reason: "transcript_not_ready" };
  }

  return generateAndSaveFeedback({ booking, transcript });
}
