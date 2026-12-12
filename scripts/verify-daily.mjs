import { assert, bundle, games } from './verify-lib.mjs';

const code = await bundle("export * from './src/core/daily.ts'");
const { localDay, dailyProgress, dailyGoal, creditDaily } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const values = new Map();
globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
assert.equal(localDay(new Date(2026, 2, 9)) - localDay(new Date(2026, 2, 8, 23, 59)), 1);
assert.equal(localDay(new Date(2027, 0, 1)) - localDay(new Date(2026, 11, 31)), 1);
const today = localDay();
for (const id of games) {
  const key = 'aeroplay:daily-v1:' + id;
  const active = dailyGoal(id, today), next = dailyGoal(id, today + 1);
  assert.notEqual(active.event, next.event);
  values.set(key, '{"count":-9,"completed":"bad"}');
  assert.equal(dailyProgress(id).count, 0);
  assert.equal(creditDaily(id, next.event).count, 0);
  assert.equal(creditDaily(id, active.event, -1).count, 0);
  assert.equal(creditDaily(id, active.event, 1, 'same').count, 1);
  assert.equal(creditDaily(id, active.event, 1, 'same').count, 1);
  assert.equal(creditDaily(id, active.event, active.target).count, active.target);
  assert.equal(creditDaily(id, active.event).done, true);
  assert.deepEqual(dailyProgress(id).completed, [today]);
  assert.equal(dailyProgress(id, today + 1).count, 0);
  assert.deepEqual(dailyProgress(id, today + 6).completed, [today]);
  assert.deepEqual(dailyProgress(id, today + 7).completed, []);
  values.set(key, JSON.stringify({ day: today, count: 0, completed: [today - 7, today, today, null, today + 1] }));
  assert.equal(dailyProgress(id).done, true);
  assert.deepEqual(dailyProgress(id).completed, [today], 'Only one completion per game and date');
}
assert.equal(values.size, games.length);
console.log('PASS local calendar, rotating goals, deduplication, independent daily progress and seven-day expiry');
