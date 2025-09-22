import { createOpenAI } from "@ai-sdk/openai";

export const openai = createOpenAI({
    apiKey: process.env.OPENAI_API_KEY!,
});

export function modelName() {
    return process.env.OPENAI_MODEL || "gpt-4o-mini";
}