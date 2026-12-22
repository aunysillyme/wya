const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const code = html.split('<script>').find(s => s.includes('root.ICS =')).split('</script>')[0];
const context = { Date };
vm.runInNewContext(code, context);
const { parse, applyTo } = context.ICS;
const dec = (day, hour = 0) => new Date(2026, 11, day, hour, 30).getTime();

function project(start, rule, from = dec(20), to = dec(31)) {
  const text = ['BEGIN:VEVENT', 'DTSTART:' + start, 'RRULE:' + rule, 'END:VEVENT'].join('\r\n');
  return parse(text, from, to);
}

test('one Monday meeting stays on Monday and flags only its own slot', () => {
  const times = project('20261221T183000', 'FREQ=WEEKLY;BYDAY=WE,MO;COUNT=1');
  assert.deepEqual(Array.from(times, t => t.start), [dec(21,18)]);
  const slots = [21,23].map(id => ({ id, startsAt: dec(id,18), endsAt: dec(id,20) }));
  assert.deepEqual({...applyTo(slots, times)}, {21: 'busy'});
});

test('a partial first week and inclusive UNTIL keep the next Monday', () => {
  const times = project('20261223T183000', 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261228T183000');
  assert.deepEqual(Array.from(times, t => t.start), [dec(23,18), dec(28,18)]);
});

test('UTC weekdays do not change with the browser time zone', () => {
  const times = project('20261221T003000Z', 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=3');
  assert.deepEqual(Array.from(times, t => t.start), [21,23,28].map(d => Date.UTC(2026,11,d,0,30)));
});

test('old daily rules still reach the board, respecting filters and exhausted counts', () => {
  const daily = 'FREQ=DAILY;BYDAY=MO,WE';
  const times = project('20181217T183000', daily);
  assert.deepEqual(Array.from(times, t => t.start), [21,23,28,30].map(d => dec(d,18)));
  assert.equal(project('20181217T183000', daily + ';COUNT=4').length, 0);
});

test('local weekly meetings keep the clock time across daylight saving', () => {
  const march = day => new Date(2026, 2, day, 18, 30).getTime();
  const times = project('20260302T183000', 'FREQ=WEEKLY;COUNT=2', march(1), march(11));
  assert.deepEqual(Array.from(times, t => t.start), [march(2), march(9)]);
});

test('two-week intervals keep Sunday with its Monday and count skipped weeks correctly', () => {
  const rule = 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;COUNT=4';
  const times = project('20261207T183000', rule);
  assert.deepEqual(Array.from(times, t => t.start), [dec(21,18), dec(27,18)]);
});

test('all-day recurrences soften a slot and never mark it busy', () => {
  const times = project('20261221', 'FREQ=WEEKLY;BYDAY=MO;COUNT=2');
  const slot = { id: 'evening', startsAt: dec(28,18), endsAt: dec(28,20) };
  assert.equal(applyTo([slot], times).evening, 'maybe');
});
