import { z } from "zod";

export const PlanTaskSchema = z.object({
    title: z.string().min(1),
    estimateMinutes: z.number().int().positive().max(240),
    DoD: z.string().min(3),
});

export const ScrumPlanSchema = z.object({
    todayPlan: z.array(PlanTaskSchema).min(1).max(3),
    risk: z.string().default(""),
    unblockNow: z.string().min(3),
});

export type ScrumPlan = z.infer<typeof ScrumPlanSchema>;

export const CoachSchema = z.object({
    newTarget: z.string().min(3),
    ifThen: z.string().min(3),
    reframe: z.string().min(3),
});
export type CoachOutput = z.infer<typeof CoachSchema>;

export const MentorSchema = z.object({
    resources: z
        .array(
            z.object({
                title: z.string(),
                url: z.string().url(),
                whyRelevance: z.string(),
            })
        )
        .min(1)
        .max(3),
    microExercise: z.object({
        title: z.string(),
        steps: z.array(z.string()).min(1).max(6),
    }),
});
export type MentorOutput = z.infer<typeof MentorSchema>;

export const BuddySchema = z.object({
    win: z.string().min(1),
    lesson: z.string().min(1),
    rating: z.number().int().min(1).max(5),
    tomorrowOneThing: z.string().min(1),
    share: z.boolean().default(false),
});
export type BuddyOutput = z.infer<typeof BuddySchema>;


export type Mode = "scrum_master" | "coach" | "mentor" | "accountability_buddy";


export const IntentResultSchema = z.object({
    intent: z.enum(["plan", "reflect", "learn", "stuck"]),
    confidence: z.number().min(0).max(1),
});
export type IntentResult = z.infer<typeof IntentResultSchema>;

export type AppGoal = { id: string; title: string; horizon: string };
export type AppMilestone = { id: string; goalId?: string; title: string; due?: string; status?: string };
export type AppHabit = { id: string; title: string; freq: "daily" | "weekly" | "custom"; link?: string };