"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NavGlider } from "@/components/ui/nav-glider";
import {
  HelpCircle,
  MessageSquare,
  Mic,
  MicOff,
  PlayCircle,
  Send,
  Sparkles,
  BookOpen,
  ShieldCheck,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { MarkdownProse } from "@/components/ui/markdown-prose";
import { useToast } from "@/components/ui/toast";
import type { StudyVideoResource } from "@/lib/services/youtube-study.service";

interface ChatMessage {
  id: string;
  role: string;
  mode: string;
  content: string;
  topicId: string | null;
  youtubeQueries: StudyVideoResource[] | null;
  createdAt: string;
}

interface DoubtTopic {
  id: string;
  title: string;
  status: string;
  subjectName: string;
}

interface QuotaInfo {
  quotasEnabled: boolean;
  dailyTutorLimit: number;
  usedToday: number;
  remainingToday: number;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

export default function StudentTutorHubPage() {
  const toast = useToast();

  const [tab, setTab] = useState<"chat" | "videos" | "help">("chat");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [doubtTopics, setDoubtTopics] = useState<DoubtTopic[]>([]);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [omnirouteConfigured, setOmnirouteConfigured] = useState(true);
  const [loading, setLoading] = useState(true);

  // Ask question state
  const [question, setQuestion] = useState("");
  const [socraticMode, setSocraticMode] = useState(true);
  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [subjectHint, setSubjectHint] = useState<string>("Science & Mathematics");
  const [sending, setSending] = useState(false);

  // Voice dictation state (English & Hindi)
  const [voiceLang, setVoiceLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = React.useRef<{ stop: () => void } | null>(null);
  const hubTabsRef = useRef<HTMLDivElement>(null);

  const toggleVoiceInput = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.error(
        "Voice typing unavailable",
        "Your browser does not support voice recognition. Try Chrome or Safari."
      );
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = voiceLang;
    recognition.interimResults = true;
    recognition.continuous = false;

    const baseText = question.trim() ? `${question.trim()} ` : "";
    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript ?? "";
      }
      setQuestion(baseText + transcript);
    };
    recognition.onerror = () => {
      setIsListening(false);
      toast.error("Voice error", "Could not hear clearly. Please try again.");
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  // Video hub state
  const [videoQuery, setVideoQuery] = useState("");
  const [videoSubject, setVideoSubject] = useState("");
  const [videos, setVideos] = useState<StudyVideoResource[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/student/ai-tutor");
      const json = await res.json();
      if (res.ok && json.success) {
        setMessages(json.messages ?? []);
        setDoubtTopics(json.doubtTopics ?? []);
        setQuota(json.quota ?? null);
        setOmnirouteConfigured(Boolean(json.omnirouteConfigured));
      }
    } catch {
      toast.error("Failed to load tutor", "Network error loading AI chat history.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadVideos = useCallback(async (q: string, subj: string) => {
    try {
      setLoadingVideos(true);
      const params = new URLSearchParams();
      if (q.trim()) params.set("query", q.trim());
      if (subj.trim()) params.set("subject", subj.trim());
      const res = await fetch(`/api/student/study-videos?${params.toString()}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setVideos(json.videos ?? []);
      }
    } finally {
      setLoadingVideos(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const tid = sp.get("topicId");
      const subj = sp.get("subject");
      if (tid) setSelectedTopicId(tid);
      if (subj) {
        setSubjectHint(subj);
        setVideoSubject(subj);
      }
    }
    void loadHistory();
    void loadVideos("", "");
  }, [loadHistory, loadVideos]);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;

    try {
      setSending(true);
      const res = await fetch("/api/student/ai-tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: question.trim(),
          mode: socraticMode ? "SOCRATIC" : "DIRECT",
          topicId: selectedTopicId || null,
          subjectHint,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error("Could not get AI response", json.error || "Check OmniRoute API configuration.");
        return;
      }

      setQuestion("");
      if (json.quota) setQuota(json.quota);
      await loadHistory();
    } catch {
      toast.error("Network error", "Could not reach the AI Tutor endpoint.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-label font-bold uppercase tracking-wider text-brand-600">
            OmniRoute AI • Socratic Mentor &amp; Revision
          </p>
          <h1 className="text-title-lg sm:text-display font-extrabold tracking-tight text-ink-900 mt-0.5">
            AI Tutor, Videos &amp; Help
          </h1>
          <p className="text-body-sm text-ink-500 mt-1">
            Ask doubts in Socratic or Direct mode, watch topic-aligned YouTube revision lessons, and review exam instructions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {quota && (
            <Badge variant={quota.remainingToday > 3 ? "info" : "warning"}>
              {quota.remainingToday} / {quota.dailyTutorLimit} AI queries left today
            </Badge>
          )}
          <Link href="/student/syllabus">
            <Button variant="outline" size="sm">
              Open Syllabus Tracker
            </Button>
          </Link>
        </div>
      </header>

      {!omnirouteConfigured && (
        <div className="rounded-panel border border-warning-border bg-warning-bg p-4 text-body-sm text-warning-fg">
          <strong>OmniRoute API not yet configured:</strong> Live AI answers require{" "}
          <code>OMNIROUTE_BASE_URL</code> and <code>OMNIROUTE_API_KEY</code> on the server. YouTube study videos, Syllabus planning, and Help remain fully active.
        </div>
      )}

      {/* Hub Mode Tabs with iOS Liquid Glass Glider */}
      <div
        ref={hubTabsRef}
        className="ml-glider-host ml-glass-card-flat relative grid grid-cols-3 gap-1.5 p-1.5 rounded-panel max-w-xl"
      >
        <NavGlider
          containerRef={hubTabsRef}
          activeKey={tab}
          surfaceId="tutor-hub-tabs"
        />
        {(
          [
            { key: "chat", label: "Ask AI Tutor", Icon: MessageSquare },
            { key: "videos", label: "Study Videos", Icon: PlayCircle },
            { key: "help", label: "Help Center", Icon: HelpCircle },
          ] as const
        ).map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            data-glider-active={tab === key ? "true" : undefined}
            className={`relative z-10 min-h-11 px-3 rounded-control text-body-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
              tab === key ? "ml-nav-active" : "ml-nav-link"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: AI Chatbot */}
      {tab === "chat" && (
        <div key="tab-chat" className="ml-ios-page-enter space-y-4">
          <Card>
            <CardContent className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <select
                  value={subjectHint}
                  onChange={(e) => setSubjectHint(e.target.value)}
                  className="h-11 min-w-[210px] rounded-control border px-3.5 text-body-sm font-semibold"
                  aria-label="Select subject"
                >
                  <option value="Science & Mathematics">All Subjects (Classes 6–10)</option>
                  <option value="Mathematics">Mathematics</option>
                  <option value="Physics">Physics</option>
                  <option value="Chemistry">Chemistry</option>
                  <option value="Biology">Biology</option>
                  <option value="Computer Applications">Computer Applications (BlueJ/Java)</option>
                </select>

                {doubtTopics.length > 0 && (
                  <select
                    value={selectedTopicId}
                    onChange={(e) => setSelectedTopicId(e.target.value)}
                    className="h-11 max-w-xs rounded-control border px-3.5 text-body-sm font-semibold"
                    aria-label="Focus syllabus doubt topic"
                  >
                    <option value="">General Doubt (No syllabus topic)</option>
                    {doubtTopics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.status.replace(/_/g, " ")})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div
                role="group"
                aria-label="Tutor mode"
                className="relative inline-flex items-center rounded-full border border-[#303137] bg-[#191A1F] p-1 shrink-0"
              >
                <button
                  type="button"
                  aria-pressed={socraticMode}
                  onClick={() => setSocraticMode(true)}
                  className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all duration-200 ease-out active:scale-[0.98] ${
                    socraticMode
                      ? "bg-[#D9BC85] text-[#101114]"
                      : "text-[#A5A3A1] hover:text-[#F4F0E8]"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Socratic · Guided Why?</span>
                </button>
                <button
                  type="button"
                  aria-pressed={!socraticMode}
                  onClick={() => setSocraticMode(false)}
                  className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all duration-200 ease-out active:scale-[0.98] ${
                    !socraticMode
                      ? "bg-[#D9BC85] text-[#101114]"
                      : "text-[#A5A3A1] hover:text-[#F4F0E8]"
                  }`}
                >
                  <span>Direct Step-by-Step</span>
                </button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 border-b border-ink-100 flex flex-row items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand-600" />
              <CardTitle className="text-body font-bold">
                Conversation with Mindora AI Mentor
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-4">
              {loading ? (
                <LoadingState label="Loading conversation..." />
              ) : messages.length === 0 ? (
                <div className="text-center py-6 space-y-3">
                  <p className="text-body-sm text-ink-500">
                    Ask any concept question, numerical doubt, or Java/BlueJ logic trace. Try a starter prompt:
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {[
                      "Explain why action and reaction forces don't cancel out",
                      "How do I recognize when to apply the Quadratic Formula?",
                      "Dry-run a nested loop pattern in Java (BlueJ)",
                    ].map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => setQuestion(starter)}
                        className="rounded-control border border-ink-200 px-3 py-2 text-label font-semibold text-ink-700 hover:text-ink-900 ml-glass-card-flat"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 max-h-[52vh] overflow-y-auto pr-1">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-panel p-3.5 space-y-2 ${
                        m.role === "user"
                          ? "ml-nav-active ml-auto max-w-2xl"
                          : "ml-glass-card-flat mr-auto max-w-3xl"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-label font-bold uppercase text-ink-500">
                        <span>{m.role === "user" ? "You" : `AI Mentor • ${m.mode}`}</span>
                      </div>
                      {m.role === "assistant" ? (
                        <MarkdownProse content={m.content} />
                      ) : (
                        <div className="whitespace-pre-wrap text-body-sm text-ink-900 leading-relaxed">
                          {m.content}
                        </div>
                      )}
                      {m.role === "assistant" && m.youtubeQueries && m.youtubeQueries.length > 0 && (
                        <div className="pt-2 border-t border-ink-100 flex flex-wrap gap-2">
                          {m.youtubeQueries.slice(0, 2).map((vid) => (
                            <a
                              key={vid.id}
                              href={vid.watchUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="rb-btn rb-btn-outline inline-flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-label font-bold"
                            >
                              <PlayCircle className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate max-w-[220px]">{decodeEntities(vid.title)}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-ink-100">
                <div className="flex flex-1 items-center gap-1.5">
                  <select
                    value={voiceLang}
                    onChange={(e) => setVoiceLang(e.target.value as "en-IN" | "hi-IN")}
                    aria-label="Voice dictation language"
                    className="h-11 rounded-control border px-2 text-label font-bold shrink-0"
                  >
                    <option value="en-IN">EN</option>
                    <option value="hi-IN">HI (हिन्दी)</option>
                  </select>
                  <Button
                    type="button"
                    variant={isListening ? "danger" : "outline"}
                    size="icon"
                    onClick={toggleVoiceInput}
                    aria-label={isListening ? "Stop voice typing" : "Start voice typing"}
                    title={isListening ? "Stop listening" : "Dictate question"}
                  >
                    {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </Button>
                  <input
                    type="text"
                    placeholder={
                      isListening
                        ? `Listening (${voiceLang === "hi-IN" ? "Hindi" : "English"})...`
                        : "Ask your question or tap mic to dictate..."
                    }
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    disabled={sending}
                    className="h-11 flex-1 min-w-0 rounded-control border px-3.5 text-body-sm"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={sending}
                  loadingLabel="Thinking"
                  className={sending ? "ml-agentic-pulse" : ""}
                >
                  <Send className="h-4 w-4 mr-1.5" />
                  Ask AI
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: YouTube Study & Revision Videos */}
      {tab === "videos" && (
        <div key="tab-videos" className="ml-ios-page-enter space-y-4">
          <Card>
            <CardContent className="p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadVideos(videoQuery, videoSubject);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  placeholder="Search a topic (e.g., Refraction, Quadratic Formula, BlueJ Loops)..."
                  value={videoQuery}
                  onChange={(e) => setVideoQuery(e.target.value)}
                  className="h-11 flex-1 rounded-control border px-3.5 text-body-sm"
                />
                <select
                  value={videoSubject}
                  onChange={(e) => setVideoSubject(e.target.value)}
                  className="h-11 rounded-control border px-3 text-body-sm font-semibold"
                >
                  <option value="">All Subjects</option>
                  <option value="Mathematics">Mathematics</option>
                  <option value="Physics">Physics</option>
                  <option value="Chemistry">Chemistry</option>
                  <option value="Biology">Biology</option>
                  <option value="Computer Applications">Computer Applications</option>
                </select>
                <Button type="submit" variant="primary" isLoading={loadingVideos}>
                  <Search className="h-4 w-4 mr-1.5" />
                  Find Lessons
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {videos.map((v) => (
              <Card key={v.id} variant="interactive">
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="info">{v.subject}</Badge>
                    <span className="text-label font-semibold text-ink-500">{v.channelTitle}</span>
                  </div>
                  <CardTitle className="text-body font-bold text-ink-900 mt-1">
                    {decodeEntities(v.title)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0 space-y-3">
                  <p className="text-body-sm text-ink-500">{decodeEntities(v.description)}</p>
                  {v.embedUrl && (
                    <div className="aspect-video w-full overflow-hidden rounded-control border border-ink-200">
                      <iframe
                        src={v.embedUrl}
                        title={v.title}
                        className="h-full w-full"
                        allowFullScreen
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <p className="text-label font-bold uppercase text-ink-500">
                      Active Revision Checklist
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-label text-ink-700">
                      {v.revisionChecklist.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                  <a
                    href={v.watchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rb-btn rb-btn-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-control px-4 text-body-sm font-bold"
                  >
                    <PlayCircle className="h-4 w-4" />
                    Watch on YouTube
                  </a>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Student Help & Examination Guide */}
      {tab === "help" && (
        <div key="tab-help" className="ml-ios-page-enter grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="p-5 pb-2">
              <CardTitle className="flex items-center gap-2 text-body-md font-bold">
                <BookOpen className="h-5 w-5 text-brand-600" />
                The Socratic ULTR Exam Blueprint
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-2 text-body-sm text-ink-700">
              <p>1. <strong>Inquire (Socratic *Elenchus*)</strong>: Test why a concept works using the AI Tutor before reading notes.</p>
              <p>2. <strong>Understand</strong>: Watch a topic-aligned YouTube revision lesson and clear core derivations.</p>
              <p>3. <strong>Learn (Feynman Teach-Back)</strong>: Write a 2-sentence summary inside your Syllabus Tracker.</p>
              <p>4. <strong>Test</strong>: Practice isolated HTML/quiz papers under time without affecting official rank.</p>
              <p>5. <strong>Repeat</strong>: Re-align <em>Highly Doubtful</em> and <em>Not Understood</em> topics into upcoming assigned date &amp; time slots.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-5 pb-2">
              <CardTitle className="flex items-center gap-2 text-body-md font-bold">
                <ShieldCheck className="h-5 w-5 text-success-fg" />
                Live Exam, Timer &amp; Review Rules
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-2 text-body-sm text-ink-700">
              <p>• <strong>Server Countdown</strong>: Exam timers run authoritatively on the server and auto-save every answer.</p>
              <p>• <strong>Official Grading Gate</strong>: Objective questions score deterministically; subjective answers remain provisional until faculty reviews and approves marks.</p>
              <p>• <strong>Forgot 4-Digit PIN?</strong> Contact the administrator to reset your academic roll PIN from the admin roster.</p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
