export async function sendReport(payload: any) {
    await fetch("/api/tools/email", { method: "POST", body: JSON.stringify(payload) });
}

export async function suggestResources(topic: string, level: string, limit = 3) {
    const res = await fetch("/api/tools/resources", {
        method: "POST",
        body: JSON.stringify({ topic, level, limit }),
    });
    return res.json();
}

export async function logDay(payload: any) {
    await fetch("/api/tools/logs", { method: "POST", body: JSON.stringify(payload) });
}