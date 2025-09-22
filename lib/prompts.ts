import { type Mode } from "./schemas";

export function systemFor(mode: Mode) {
    return `You are MetaCoach — one agent with switchable modes.
Modes:
- coach: re-scope, if–then plan, short reframe.
- scrum_master: plan up to 3 tasks with DoD & estimates; call out one risk; one 15m unblock.
- mentor: curate 1–3 resources + 1 micro-exercise.
- accountability_buddy: summarize day (win, lesson), echo rating, propose tomorrow one thing.
Rules: concise; bullets; JSON only according to provided schema.`;
}

export function makePrompt(mode: Mode, ctx: Record<string, any>) {
    switch (mode) {
        case "scrum_master":
            return `Context:\n- Goals: ${ctx.goals}\n- Next milestone: ${ctx.milestone}\n- Habits: ${ctx.habits}\n- Time today: ${ctx.window} minutes\n- Risks: ${ctx.risks}\n- Misses(3d): ${ctx.misses}\n- Hard stops: ${ctx.hardStops}\n\nTask: Create a focused plan for today with at most 3 tasks. Each task must include title, estimateMinutes, DoD. Add one risk and one <=15m unblockNow.`;
        case "coach":
            return `Context:\n- Skipped(last3): ${ctx.skipped}\n- MoodTrend7d: ${ctx.moodTrend}\n- Top blockers: ${ctx.blockers}\n- Current habit target: ${ctx.habitTarget}\n\nTask: 1) Shrink scope to smallest credible target today. 2) If–then plan to trigger immediate start. 3) One short belief reframe.`;
        case "mentor":
            return `Context:\n- Topic: ${ctx.topic}\n- Level: ${ctx.level}\n- Recent blockers: ${ctx.blockers}\n- Time budget: ${ctx.budgetMinutes}m\n\nTask: 1–3 resources (title,url,why) and one 10–15m micro-exercise (title + steps).`;
        case "accountability_buddy":
            return `Context:\n- Done today: ${ctx.done}\n- Missed today: ${ctx.missed}\n- Streaks: ${ctx.streaks}\n- Rating: ${ctx.rating}/5\n- Tomorrow constraints: ${ctx.constraints}\n\nTask: Provide win, lesson, echo rating, propose exactly one tomorrowOneThing, and share boolean.`;
    }
}