// For demo only. Replace with your DB later.

export type DayLog = {
    date: string; // YYYY-MM-DD
    done: string[];
    missed: string[];
    rating?: number;
    win?: string;
    lesson?: string;
    tomorrow?: string;
};


const store: { logs: Record<string, DayLog>; plannedToday: boolean } = {
    logs: {},
    plannedToday: false,
};


export function setPlannedToday(v: boolean) {
    store.plannedToday = v;
}
export function getPlannedToday() {
    return store.plannedToday;
}


export function upsertLog(log: DayLog) {
    store.logs[log.date] = log;
}
export function getLog(date: string) {
    return store.logs[date];
}