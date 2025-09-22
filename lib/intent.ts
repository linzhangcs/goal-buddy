import { z } from "zod";
import { generateObject } from "ai";
import { openai, modelName } from "@/lib/ai";

export const IntentSchema = z.object({
    intent: z.enum(["plan", "reflect", "learn", "stuck"]),
    confidence: z.number().min(0).max(1),
});

export async function classifyIntent(message: string) {
    const { object } = await generateObject({
        model: openai(modelName()),
        system:
            "Classify the user's last message. JSON only. Keep it short and confident.",
        prompt:
            `Message: "${message}"\nReturn {"intent":"plan|reflect|learn|stuck","confidence":0..1}`,
        schema: IntentSchema,
    });
    return object;
}
