// src/app/(components)/ChatClient.tsx
"use client";

import { useEffect, useState } from "react";
import { nanoid } from "nanoid";

type MetaPayload = { mode: string; data: any };
type ChatMessage = {
    id: string;
    role: "user" | "assistant";
    content: string;
    meta?: MetaPayload; // structured payload from the server
};

export default function ChatClient() {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState("");
    const [isThinking, setIsThinking] = useState(false);

    // Seed welcome once
    useEffect(() => {
        if (messages.length === 0) {
            setMessages([
                {
                    id: "welcome",
                    role: "assistant",
                    content:
                        "Hey! What do you want to accomplish? Tell me in your own words and I’ll help you make a plan.",
                },
            ]);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function sendMessage(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const text = input.trim();
        if (!text || isThinking) return;

        const userMsg: ChatMessage = { id: nanoid(), role: "user", content: text };
        const pending = [...messages, userMsg];

        // Optimistic user render + clear input + show thinking
        setMessages(pending);
        setInput("");
        setIsThinking(true);

        try {
            console.log("[client] POST /api/chat payload:", { messages: pending });

            const res = await fetch("/api/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messages: pending }),
            });

            console.log("[client] /api/chat status:", res.status, res.statusText);

            if (!res.ok) {
                const errText = await res.text();
                console.error("[client] /api/chat error body:", errText);
                throw new Error(errText || "Request failed");
            }

            const data = (await res.json()) as { messages?: ChatMessage[] };
            console.log("[client] /api/chat response body:", data);

            const assistantMsgs = data.messages ?? [];
            // ✅ Append assistant turn(s); do NOT replace previous ones
            setMessages([...pending, ...assistantMsgs]);
        } catch (err) {
            console.error("[client] sendMessage error:", err);
            setMessages((prev) => [
                ...prev,
                {
                    id: nanoid(),
                    role: "assistant",
                    content:
                        "Hmm, I couldn’t reach the planner brain. Check the server logs for /api/chat and try again.",
                },
            ]);
        } finally {
            setIsThinking(false);
        }
    }

    return (
        <div className="mx-auto max-w-2xl p-4 space-y-4">
            <Header onNewChat={() =>
                setMessages([{
                    id: "welcome",
                    role: "assistant",
                    content:
                        "Hey! What do you want to accomplish? Tell me in your own words and I’ll help you make a plan.",
                }])
            } />

            {/* Messages (each assistant turn can include a ModeCard) */}
            <div className="space-y-3">
                {messages.map((m) => {
                    const label =
                        m.role === "user"
                            ? "You"
                            : m.meta?.mode
                                ? m.meta.mode.replace("_", " ")
                                : "Coach";

                    // Hide assistant body if meta exists; details will be in the ModeCard below
                    const showBody = m.role === "user" || !m.meta;

                    return (
                        <div key={m.id} className="space-y-2">
                            <div
                                className={
                                    m.role === "user"
                                        ? "rounded-xl border p-3 bg-white"
                                        : "rounded-xl border p-3 bg-gray-50"
                                }
                            >
                                <div className="text-xs text-gray-500 mb-1">{label}</div>
                                {showBody ? (
                                    <pre className="whitespace-pre-wrap text-sm">{m.content}</pre>
                                ) : null}
                            </div>

                            {/* 👉 Render a ModeCard for THIS assistant message if it has meta */}
                            {m.role === "assistant" && m.meta ? (
                                <ModeCard mode={m.meta.mode} data={m.meta.data} />
                            ) : null}
                        </div>
                    );
                })}

                {/* Thinking bubble while waiting */}
                {isThinking && <Thinking />}
            </div>

            {/* Composer */}
            <form onSubmit={sendMessage} className="sticky bottom-4 flex gap-2">
                <input
                    className="w-full rounded-xl border px-4 py-3 disabled:opacity-60"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Describe what you want to accomplish…"
                    disabled={isThinking}
                    aria-disabled={isThinking}
                />
                <button
                    className="rounded-xl border px-4 py-3 hover:bg-gray-50 disabled:opacity-60"
                    type="submit"
                    disabled={isThinking}
                >
                    {isThinking ? "…" : "Send"}
                </button>
            </form>
        </div>
    );
}

function Header({ onNewChat }: { onNewChat: () => void }) {
    return (
        <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold">Meta-Coach</h1>
            <button
                className="rounded-xl border px-3 py-2 text-sm hover:bg-gray-50"
                onClick={onNewChat}
                type="button"
                aria-label="Start a new chat"
            >
                New chat
            </button>
        </div>
    );
}

function ModeCard({ mode, data }: { mode: string; data: any }) {
    if (mode === "scrum_master") {
        // Support text fallback if server sends { textPlan }
        if (data.textPlan) {
            return (
                <div className="rounded-2xl border p-4">
                    <pre className="whitespace-pre-wrap text-sm">{data.textPlan}</pre>
                </div>
            );
        }
        // Simple JSON plan renderer
        return (
            <div className="rounded-2xl border p-4">
                <div className="text-sm text-gray-500 mb-2">Plan for today</div>
                {Array.isArray(data.blocks) && data.blocks.length ? (
                    <div className="space-y-2">
                        {data.blocks.map((b: any, i: number) => (
                            <div key={i} className="rounded-xl border p-3">
                                <div className="font-medium">
                                    {b.title} · {b.totalMinutes}m
                                </div>
                                <ul className="list-disc pl-5 text-sm mt-1">
                                    {b.steps?.map((s: any, j: number) => (
                                        <li key={j}>
                                            <b>{s.title}</b> — {s.durationMinutes}m
                                            <div className="text-xs text-gray-600">{s.instructions}</div>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                ) : (
                    // Fallback for your older "todayPlan" shape
                    <ul className="list-disc pl-5 space-y-1">
                        {data.todayPlan?.map((t: any, i: number) => (
                            <li key={i}>
                                <b>{t.title}</b> — {t.estimateMinutes}m
                                <br />
                                <span className="text-xs text-gray-600">DoD: {t.DoD}</span>
                            </li>
                        ))}
                    </ul>
                )}
                {data.alternatives?.length ? (
                    <p className="mt-2 text-sm">
                        <b>Alternatives:</b> {data.alternatives.join(" • ")}
                    </p>
                ) : null}
                {data.risk ? <p className="mt-2 text-sm">Risk: {data.risk}</p> : null}
                {data.safetyNote ? (
                    <p className="mt-2 text-xs text-gray-600">{data.safetyNote}</p>
                ) : null}
                {data.doneDefinition ? (
                    <p className="mt-2 text-sm">
                        <b>Done when:</b> {data.doneDefinition}
                    </p>
                ) : null}
                {data.trackMetric ? (
                    <p className="mt-2 text-sm">
                        <b>Log:</b> {data.trackMetric}
                    </p>
                ) : null}
                {data.unblockNow ? (
                    <p className="mt-2 text-sm">
                        <b>Unblock now:</b> {data.unblockNow}
                    </p>
                ) : null}
            </div>
        );
    }

    if (mode === "coach") {
        // text fallback
        if (data.text) {
            return (
                <div className="rounded-2xl border p-4">
                    <pre className="whitespace-pre-wrap text-sm">{data.text}</pre>
                </div>
            );
        }
        return (
            <div className="rounded-2xl border p-4">
                <div className="text-sm text-gray-500 mb-2">Scope adjustment</div>
                <p>
                    <b>New target:</b> {data.newTarget}
                </p>
                <p className="mt-1">
                    <b>If–Then:</b> {data.ifThen}
                </p>
                <p className="mt-1 text-sm text-gray-700">{data.reframe}</p>
            </div>
        );
    }

    if (mode === "mentor") {
        if (data.text) {
            return (
                <div className="rounded-2xl border p-4">
                    <pre className="whitespace-pre-wrap text-sm">{data.text}</pre>
                </div>
            );
        }
        return (
            <div className="rounded-2xl border p-4">
                <div className="text-sm text-gray-500 mb-2">Learn pack</div>
                <ul className="list-disc pl-5 space-y-1">
                    {data.resources?.map((r: any, i: number) => (
                        <li key={i}>
                            <a className="underline" href={r.url} target="_blank" rel="noreferrer">
                                {r.title}
                            </a>
                            <div className="text-xs text-gray-600">{r.whyRelevance}</div>
                        </li>
                    ))}
                </ul>
                {data.microExercise ? (
                    <div className="mt-3">
                        <b>Micro-exercise:</b> {data.microExercise.title}
                        <ul className="list-disc pl-5 text-sm">
                            {data.microExercise.steps?.map((s: string, i: number) => (
                                <li key={i}>{s}</li>
                            ))}
                        </ul>
                    </div>
                ) : null}
            </div>
        );
    }

    // accountability_buddy
    if (data.text) {
        return (
            <div className="rounded-2xl border p-4">
                <pre className="whitespace-pre-wrap text-sm">{data.text}</pre>
            </div>
        );
    }
    return (
        <div className="rounded-2xl border p-4">
            <div className="text-sm text-gray-500 mb-2">End of Day</div>
            <p>
                <b>Win:</b> {data.win}
            </p>
            <p>
                <b>Lesson:</b> {data.lesson}
            </p>
            <p>
                <b>Rating:</b> {data.rating}/5
            </p>
            <p>
                <b>Tomorrow:</b> {data.tomorrowOneThing}
            </p>
        </div>
    );
}

function Thinking() {
    return (
        <div className="rounded-xl border p-3 bg-gray-50" aria-live="polite">
            <div className="text-xs text-gray-500 mb-1">Thinking…</div>
            <div className="flex items-center gap-1">
                <Dot delay="0s" />
                <Dot delay="0.2s" />
                <Dot delay="0.4s" />
            </div>
            <style jsx>{`
        @keyframes blink {
          0%, 80%, 100% { opacity: 0.2; transform: translateY(0); }
          40% { opacity: 1; transform: translateY(-1px); }
        }
      `}</style>
        </div>
    );
}
function Dot({ delay }: { delay: string }) {
    return (
        <span
            className="inline-block h-2 w-2 rounded-full bg-gray-400"
            style={{ animation: "blink 1.4s infinite both", animationDelay: delay }}
            aria-hidden
        />
    );
}
