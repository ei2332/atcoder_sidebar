// Estimate uncapped algorithm performance from the Rated field at this instant.
// Only displayed users need predictions, but every eligible opponent affects them.
export function predictPerformances(field: readonly {rank: number; ability: number}[], wanted: ReadonlySet<number>) {
    const counts = new Map<number, number>();
    const strengths = field.map(({rank, ability}) => {
        counts.set(rank, (counts.get(rank) ?? 0) + 1);
        return 6 ** (ability / 400);
    });
    const predictions = new Map<number, number>();
    const expectations = new Map<number, number>();
    let ahead = 0;
    for (const rank of [...counts.keys()].sort((a, b) => a - b)) {
        const tied = counts.get(rank)!;
        const target = ahead + (tied + 1) / 2;
        ahead += tied;
        if (!wanted.has(rank)) continue;
        let low = -10000, high = 10000;
        while (high - low > 0.01) {
            const mid = (low + high) / 2;
            let expected = expectations.get(mid);
            if (expected === undefined) {
                const strength = 6 ** (mid / 400);
                expected = strengths.reduce((sum, other) => sum + other / (other + strength), 0.5);
                expectations.set(mid, expected);
            }
            if (expected > target) low = mid;
            else high = mid;
        }
        predictions.set(rank, Math.round((low + high) / 2));
    }
    return predictions;
}
