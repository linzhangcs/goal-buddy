import { type Mode } from "./schemas";

export function inWindow(date: Date, startHHMM: string, endHHMM: string) {
    const [sh, sm] = startHHMM.split(":").map(Number);
    const [eh, em] = endHHMM.split(":").map(Number);
    const n = date.getHours() * 60 + date.getMinutes();
    const s = sh * 60 + sm;
    const e = eh * 60 + em;
    return n >= s && n <= e;
}

export type RouteSignals = {
    intent?: "plan" | "reflect" | "learn" | "stuck";
    intentConfidence?: number;
    todayPlanned?: boolean;
    streakMisses3?: number; // misses in last 3 days
    moodTrend7?: number; // -1..+1
    milestoneDueSoon?: boolean; // due <= 3 days
    now?: Date;
};

export function routeMode(sig: RouteSignals): Mode {
    const now = sig.now ?? new Date();
    if (sig.intent === "learn") return "mentor";
    if (inWindow(now, "06:00", "11:00") && !sig.todayPlanned) return "scrum_master";
    if (inWindow(now, "19:00", "23:00") || sig.intent === "reflect") return "accountability_buddy";
    const friction = (sig.streakMisses3 ?? 0) >= 2 || (sig.moodTrend7 ?? 0) < -0.2;
    if (friction) return "coach";
    if (sig.milestoneDueSoon) return "scrum_master";
    if ((sig.intentConfidence ?? 1) < 0.6) return "coach";
    return "coach"; // safe default
}