"use client";

import { useEffect, useCallback, useState, useRef } from "react";

// Stream Video
import {
  StreamTheme,
  SpeakerLayout,
  useCallStateHooks,
  useCall,
  CallingState,
  CallControls,
} from "@stream-io/video-react-sdk";
import "@stream-io/video-react-sdk/dist/css/styles.css";

// Stream Chat
import {
  Chat,
  Channel,
  MessageList,
  MessageInput,
  Window,
  useCreateChatClient,
} from "stream-chat-react";
import "stream-chat-react/dist/css/v2/index.css";

import { Badge } from "@/components/ui/badge";
import { MessageSquare, Sparkles, Loader2 } from "lucide-react";
import AIQuestionsPanel from "./AIQuestions";
import { syncBookingFeedback } from "@/actions/call";

// ─── Call UI (inside StreamCall context) ─────────────────────────────────────

export default function CallUI({
  callId,
  isInterviewer,
  booking,
  onLeave,
  apiKey,
  token,
  currentUser,
}) {
  const { useCallCallingState } = useCallStateHooks();
  const call = useCall();
  const callingState = useCallCallingState();

  const [activeTab, setActiveTab] = useState("chat");
  const [chatChannel, setChatChannel] = useState(null);
  const captionsRef = useRef([]);

  useEffect(() => {
    if (!call) return;

    const unsubscribe = call.on("call.closed_caption", (event) => {
      const caption = event?.closed_caption;
      if (!caption?.text) return;

      const speakerName =
        caption.user?.name ||
        (caption.speaker_id === booking.interviewer.clerkUserId
          ? booking.interviewer.name
          : booking.interviewee.name) ||
        "Participant";

      captionsRef.current.push(`${speakerName}: ${caption.text}`);
    });

    return () => {
      unsubscribe?.();
    };
  }, [call, booking]);

  // Auto-stop recording/transcription and generate post-call AI feedback on leave
  const handleLeave = useCallback(async () => {
    try {
      if (call) {
        if (call.state?.recording) {
          await call.stopRecording().catch(() => {});
        }
        if (call.state?.transcribing) {
          await call.stopTranscription().catch(() => {});
        }
        await call.leave().catch(() => {});
      }

      const chatLines = (chatChannel?.state?.messages ?? [])
        .filter((m) => m?.text?.trim())
        .map(
          (m) =>
            `${m.user?.name || m.user?.id || "Participant"}: ${m.text.trim()}`
        );

      const fallbackTranscript = [...captionsRef.current, ...chatLines].join(
        "\n"
      );

      await syncBookingFeedback({
        bookingId: booking.id,
        fallbackTranscript,
      }).catch(() => {});
    } finally {
      onLeave();
    }
  }, [booking.id, call, chatChannel, onLeave]);

  // ── Chat client — same token works for both Video + Chat SDKs ──
  const chatClient = useCreateChatClient({
    apiKey,
    tokenOrProvider: token,
    userData: {
      id: currentUser.id,
      name: currentUser.name,
      image: currentUser.imageUrl,
    },
  });

  useEffect(() => {
    if (!chatClient) return;

    const channel = chatClient.channel("messaging", callId, {
      name: "Interview Chat",
      members: [
        booking.interviewer.clerkUserId,
        booking.interviewee.clerkUserId,
      ],
    });

    channel
      .watch()
      .then(() => setChatChannel(channel))
      .catch(console.error);

    return () => {
      channel.stopWatching().catch(() => { });
    };
  }, [chatClient, callId, booking]);

  if (callingState === CallingState.LEFT) {
    return (
      <div className="min-h-screen bg-[#0a0a0b] flex flex-col items-center justify-center gap-3">
        <p className="text-stone-400 text-sm">Leaving call…</p>
      </div>
    );
  }

  return (
    <div className="h-[calc(100dvh-4rem)] bg-[#0a0a0b] flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-2.5 border-b border-white/8 shrink-0">
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="border-white/10 text-stone-500 text-xs"
          >
            {booking.interviewer.name}
            <span className="text-stone-700 mx-1.5">×</span>
            {booking.interviewee.name}
          </Badge>
          {isInterviewer && (
            <Badge
              variant="outline"
              className="border-amber-400/20 bg-amber-400/5 text-amber-400 text-xs"
            >
              Interviewer
            </Badge>
          )}
        </div>
      </div>

      {/* Body: video + side panel */}
      <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-hidden">
        {/* ── LEFT: Video ── */}
        <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
          <StreamTheme className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-0 overflow-hidden p-2 sm:p-3 [&_.str-video__speaker-layout]:h-full [&_.str-video__speaker-layout]:max-h-full [&_.str-video__speaker-layout__wrapper]:h-full">
              <SpeakerLayout participantBarPosition="bottom" />
            </div>
            <div className="shrink-0 py-2.5 px-4 border-t border-white/8 bg-[#0a0a0b] flex justify-center">
              <CallControls onLeave={handleLeave} />
            </div>
          </StreamTheme>
        </div>

        {/* ── RIGHT: Chat / AI panel ── */}
        <div className="w-full lg:w-88 xl:w-96 h-72 lg:h-auto shrink-0 flex flex-col border-t lg:border-t-0 lg:border-l border-white/8 bg-[#0a0a0b] min-h-0">
          {/* Tab switcher */}
          <div className="flex border-b border-white/8 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs font-medium transition-colors ${activeTab === "chat"
                ? "text-amber-400 border-b-2 border-amber-400"
                : "text-stone-500 hover:text-stone-300"
                }`}
            >
              <MessageSquare size={13} />
              Chat
            </button>

            {/* AI Questions tab */}
            <button
              type="button"
              onClick={() => setActiveTab("ai")}
              className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs font-medium transition-colors ${activeTab === "ai"
                ? "text-amber-400 border-b-2 border-amber-400"
                : "text-stone-500 hover:text-stone-300"
                }`}
            >
              <Sparkles size={13} />
              AI Questions
            </button>
          </div>

          {/* Panel content */}
          <div className="flex-1 min-h-0 overflow-hidden [&_.str-chat]:h-full [&_.str-chat__container]:h-full">
            {activeTab === "chat" ? (
              chatClient && chatChannel ? (
                <Chat client={chatClient} theme="str-chat__theme-dark">
                  <Channel channel={chatChannel}>
                    <Window>
                      <MessageList />
                      <MessageInput focus />
                    </Window>
                  </Channel>
                </Chat>
              ) : (
                <div className="flex items-center justify-center h-full">
                  <Loader2 size={18} className="text-stone-600 animate-spin" />
                </div>
              )
            ) : (
              <div className="p-4 h-full overflow-hidden">
                <AIQuestionsPanel categories={booking.categories} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}