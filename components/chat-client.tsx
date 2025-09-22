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

    // Seed welcome message once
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

    // Safely extract meta from latest assistant message
    const last = messages[messages.length - 1];
    const meta: MetaPayload | undefined =
        last && "meta" in (last as any) ? (last as any).meta : undefined;

    async function sendMessage(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const text = input.trim();
        if (!text) return;

        const userMsg: ChatMessage = { id: nanoid(), role: "user", content: text };
        const pending = [...messages, userMsg];

        // Optimistically render user message
        setMessages(pending);
        setInput("");

        // Call your chat API
        try {
            console.log("[client] POST /api/chat payload:", {
                messages: pending,
            });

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
            setMessages([...pending, ...assistantMsgs]);
        } catch (err) {
            console.error("[client] sendMessage error:", err);
            // Show a friendly error assistant message
            setMessages([
                ...pending,
                {
                    id: nanoid(),
                    role: "assistant",
                    content:
                        "Hmm, I couldn’t reach the planner brain. Check the server logs for /api/chat and try again.",
                },
            ]);
        }
    }

    return (
        <div className="mx-auto max-w-2xl p-4 space-y-4">
            <h1 className="text-2xl font-semibold">Meta-Coach</h1>

            {/* Messages */}
            <div className="space-y-3">
                {messages.map((m) => (
                    <div
                        key={m.id}
                        className={
                            m.role === "user"
                                ? "rounded-xl border p-3 bg-white"
                                : "rounded-xl border p-3 bg-gray-50"
                        }
                    >
                        <div className="text-xs text-gray-500 mb-1">
                            {m.role === "user" ? "You" : (m as any).meta?.mode?.replace("_", " ") ?? "Coach"}
                        </div>
                        <pre className="whitespace-pre-wrap text-sm">{m.content}</pre>
                    </div>
                ))}
            </div>

            {/* Structured output card */}
            {meta ? <ModeCard mode={meta.mode} data={meta.data} /> : null}

            {/* Composer */}
            <form onSubmit={sendMessage} className="sticky bottom-4 flex gap-2">
                <input
                    className="w-full rounded-xl border px-4 py-3"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Describe what you want to accomplish…"
                />
                <button className="rounded-xl border px-4 py-3 hover:bg-gray-50" type="submit">
                    Send
                </button>
            </form>
        </div>
    );
}

function ModeCard({ mode, data }: { mode: string; data: any }) {
    if (mode === "scrum_master") {
        return (
            <div className="rounded-2xl border p-4">
                <div className="text-sm text-gray-500 mb-2">Plan for today</div>
                <ul className="list-disc pl-5 space-y-1">
                    {data.todayPlan?.map((t: any, i: number) => (
                        <li key={i}>
                            <b>{t.title}</b> — {t.estimateMinutes}m
                            <br />
                            <span className="text-xs text-gray-600">DoD: {t.DoD}</span>
                        </li>
                    ))}
                </ul>
                {data.risk ? <p className="mt-2 text-sm">Risk: {data.risk}</p> : null}
                {data.unblockNow ? (
                    <p className="mt-2 text-sm">Unblock now: {data.unblockNow}</p>
                ) : null}
            </div>
        );
    }

    if (mode === "coach") {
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
