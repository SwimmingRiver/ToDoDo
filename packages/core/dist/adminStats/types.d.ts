export interface AdminStatsSnapshot {
    version: 1;
    date: string;
    signups: {
        total: number;
        google: number;
        apple: number;
    };
    active: {
        d1: number;
        d7: number;
        d30: number;
    };
    returning: {
        cohortSize: number;
        returned: number;
    };
    users: {
        total: number;
    };
    billing: {
        trialStarted: {
            web: number;
            apple: number;
            google: number;
        };
        trialing: {
            web: number;
            apple: number;
            google: number;
        };
        activePaid: {
            paddle: number;
            apple: number;
            google: number;
        };
        cancelScheduled: number;
    };
    todos: {
        created: number;
    };
    meta: {
        generatedAt: string;
        durationMs: number;
    };
}
