// Who has Ustad open. One person can have several connections (two tabs, or a phone
// and a computer), and they may end up in different processes, so they're counted
// for each process.
export class Presence {
  private open = new Map<string, Map<number, number>>();

  // True if the person wasn't there before.
  arrive(userId: string, processId = 0) {
    const counts = this.open.get(userId) ?? new Map<number, number>();
    counts.set(processId, (counts.get(processId) ?? 0) + 1);
    this.open.set(userId, counts);
    return [...counts.values()].reduce((a, b) => a + b) === 1;
  }

  // True if that was the person's last connection.
  leave(userId: string, processId = 0) {
    const counts = this.open.get(userId);
    const left = (counts?.get(processId) ?? 0) - 1;
    if (!counts || left < 0) return false;
    if (left) counts.set(processId, left);
    else counts.delete(processId);
    if (counts.size) return false;
    this.open.delete(userId);
    return true;
  }

  isOnline(userId: string) {
    return this.open.has(userId);
  }

  // A process is gone, and its connections with it.
  forget(processId: number) {
    for (const [userId, counts] of this.open) {
      counts.delete(processId);
      if (!counts.size) this.open.delete(userId);
    }
  }
}
