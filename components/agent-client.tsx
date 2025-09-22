"use client";
import { useState } from "react";


export default function AgentClient() {
    const [result, setResult] = useState<any>(null);
    const [mode, setMode] = useState<string>("");
    const [rating, setRating] = useState<number>(4);


    async function callAgent(payload: any) {
        const res = await fetch("/api/agent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const json = await res.json();
        setMode(json.mode);
        setResult(json.data);
    }

    return (
        <div className="mx-auto max-w-2xl space-y-6 p-4">
            <h1 className="text-2xl font-semibold">Meta‑Coach</h1>


            <div className="rounded-2xl border p-4">
                <h2 className="mb-2 font-medium">Morning</h2>
                <button
                    className="rounded-xl border px-4 py-2 hover:bg-gray-50"
                    onClick={() => callAgent({ intent: "plan", window: 90 })}
                >
                    Plan my day
                </button>
            </div>


            <div className="rounded-2xl border p-4">
                <h2 className="mb-2 font-medium">Evening</h2>
                <div className="flex items-center gap-3">
                    <label>Rating:</label>
                    <input
                        type="range"
                        min={1}
                        max={5}
                        value={rating}
                        onChange={(e) => setRating(parseInt(e.target.value))}
                    />
                    <span>{rating}/5</span>
                </div>
                <button
                    className="mt-2 rounded-xl border px-4 py-2 hover:bg-gray-50"
                    onClick={() =>
                        callAgent({ intent: "reflect", rating, done: ["Shipped feature X"] })
                    }
                >
                    End of Day
                </button>
            </div>


            {mode && (
                <div className="rounded-2xl border p-4">
                    <div className="mb-2 text-sm text-gray-500">Mode: {mode}</div>
                    <pre className="whitespace-pre-wrap text-sm">{JSON.stringify(result, null, 2)}</pre>
                </div>
            )}
        </div>
    );
}