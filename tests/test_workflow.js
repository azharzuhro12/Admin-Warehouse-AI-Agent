/**
 * Automated verification suite for Admin Warehouse AI Agent workflow.
 * Validates JSON integrity, LLM/Telegram configuration, and all 4 embedded JS Code nodes.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const WORKFLOW_PATH = path.resolve(__dirname, '..', 'workflows', 'admin-warehouse-ai-agent.json');

class MockDateTime {
  constructor(d) {
    this.d = new Date(d);
    this.isValid = !isNaN(this.d.getTime());
  }
  static now() {
    return new MockDateTime('2026-12-02T10:30:00.000Z');
  }
  static fromObject({ year, month = 1, day = 1 }) {
    const dt = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    const valid =
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day;
    const m = new MockDateTime(valid ? dt : NaN);
    m.isValid = valid;
    return m;
  }
  static fromISO(iso) {
    return new MockDateTime(`${iso}T00:00:00.000Z`);
  }
  startOf(unit) {
    const y = this.d.getUTCFullYear();
    const m = this.d.getUTCMonth();
    const d = this.d.getUTCDate();
    if (unit === 'day') return new MockDateTime(Date.UTC(y, m, d, 0, 0, 0, 0));
    if (unit === 'month') return new MockDateTime(Date.UTC(y, m, 1, 0, 0, 0, 0));
    if (unit === 'year') return new MockDateTime(Date.UTC(y, 0, 1, 0, 0, 0, 0));
    throw new Error(`Unsupported startOf unit: ${unit}`);
  }
  endOf(unit) {
    const y = this.d.getUTCFullYear();
    const m = this.d.getUTCMonth();
    const d = this.d.getUTCDate();
    if (unit === 'day') return new MockDateTime(Date.UTC(y, m, d, 23, 59, 59, 999));
    if (unit === 'month') return new MockDateTime(Date.UTC(y, m + 1, 0, 23, 59, 59, 999));
    if (unit === 'year') return new MockDateTime(Date.UTC(y, 11, 31, 23, 59, 59, 999));
    throw new Error(`Unsupported endOf unit: ${unit}`);
  }
  minus(obj) {
    const dt = new Date(this.d);
    if (obj.days) dt.setUTCDate(dt.getUTCDate() - obj.days);
    if (obj.months) dt.setUTCMonth(dt.getUTCMonth() - obj.months);
    if (obj.years) dt.setUTCFullYear(dt.getUTCFullYear() - obj.years);
    return new MockDateTime(dt);
  }
  toISODate() {
    return this.d.toISOString().slice(0, 10);
  }
  hasSame(other, unit) {
    if (unit === 'day') return this.toISODate() === other.toISODate();
    if (unit === 'month') return this.toISODate().slice(0, 7) === other.toISODate().slice(0, 7);
    if (unit === 'year') return this.toISODate().slice(0, 4) === other.toISODate().slice(0, 4);
    return false;
  }
  toFormat(fmt) {
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    const dd = String(this.d.getUTCDate()).padStart(2, '0');
    const MMMM = months[this.d.getUTCMonth()];
    const yyyy = String(this.d.getUTCFullYear());
    return fmt.replace('dd', dd).replace('MMMM', MMMM).replace('yyyy', yyyy);
  }
}

const workflow = JSON.parse(fs.readFileSync(WORKFLOW_PATH, 'utf8'));
assert(Array.isArray(workflow.nodes) && workflow.nodes.length > 0, 'Workflow must contain nodes');

const byName = Object.fromEntries(workflow.nodes.map((n) => [n.name, n]));

function runCodeNode(name, inputItems, nodeMap) {
  const code = byName[name].parameters.jsCode;
  const $input = { first: () => inputItems[0], all: () => inputItems };
  const $ = (nodeName) => ({ first: () => nodeMap[nodeName][0], all: () => nodeMap[nodeName] });
  const fn = new Function('$input', '$', 'DateTime', code);
  return fn($input, $, MockDateTime);
}

// 1. Config & security checks
assert.strictEqual(byName['If'].parameters.conditions.options.caseSensitive, false);
assert.strictEqual(byName['Google Gemini Chat Model'].parameters.modelName, 'models/gemini-2.5-flash');
assert.strictEqual(byName['Google Gemini Chat Model1'].parameters.modelName, 'models/gemini-2.5-flash');
assert(!byName['Send a document'].parameters.additionalFields.fileName.endsWith('\n'));

for (const node of workflow.nodes) {
  if (node.type === 'n8n-nodes-base.telegram') {
    assert(
      String(node.parameters.chatId).includes('Telegram Trigger'),
      `Node ${node.name} must use dynamic chatId instead of a hardcoded ID`
    );
  }
}

// 2. Validate Date
let res = runCodeNode(
  'Validate Date',
  [{ json: { output: { date: '2026-12-02', type: 'incoming', name: 'engine produksi', quantity: '2', unit: 'buah', person: 'Pak Maman' } } }],
  { 'Telegram Trigger': [{ json: { message: { text: 'valid msg' } } }] }
);
assert.strictEqual(res[0].json.isValid, true);
assert.strictEqual(res[0].json.data.quantity, 2);

res = runCodeNode(
  'Validate Date',
  [{ json: { output: { date: 'N/A', type: 'incoming', name: 'Baut', quantity: 0, unit: 'pcs', person: 'Pak Budi' } } }],
  { 'Telegram Trigger': [{ json: { message: { text: 'bad msg' } } }] }
);
assert.strictEqual(res[0].json.isValid, false);
assert.strictEqual(res[0].json.originalMessage, 'bad msg');

// 3. Prepare Filter
const periodCases = [
  ['today', '2026-12-02', '2026-12-02'],
  ['yesterday', '2026-12-01', '2026-12-01'],
  ['20 Mei 2025', '2025-05-20', '2025-05-20'],
  ['Mei 2025', '2025-05-01', '2025-05-31'],
  ['2025-05-20', '2025-05-20', '2025-05-20'],
  ['this_month', '2026-12-01', '2026-12-31'],
  ['this_year', '2026-01-01', '2026-12-31'],
];
for (const [period, expStart, expEnd] of periodCases) {
  const pf = runCodeNode('Prepare Filter', [], {
    'LLM Report': [{ json: { output: { report_type: 'all', report_period: period } } }],
  });
  assert.strictEqual(pf[0].json.filterStartDate, expStart, `Start mismatch for ${period}`);
  assert.strictEqual(pf[0].json.filterEndDate, expEnd, `End mismatch for ${period}`);
}

// 4. Filtering & Resume
const sheetRows = [
  { json: { date: '2026-12-01', type: 'incoming', name: 'Baut M8', quantity: '10', unit: 'pcs', person: 'Budi' } },
  { json: { date: '2026-12-31', type: 'outgoing', name: 'Oli Mesin', quantity: '4', unit: 'liter', person: 'Dewi' } },
  { json: { date: '2027-01-01', type: 'incoming', name: 'Filter', quantity: '99', unit: 'pcs', person: 'Andi' } },
];
const prepFilterOut = [{ json: { filterType: 'all', filterStartDate: '2026-12-01', filterEndDate: '2026-12-31' } }];
const filtered = runCodeNode('Filtering', sheetRows, { 'Prepare Filter': prepFilterOut });
assert.strictEqual(filtered.length, 2, 'Expected 2 matching rows within December 2026');

const resume = runCodeNode('Resume', filtered, { 'Prepare Filter': prepFilterOut });
const text = resume[0].json.reportText;
assert(text.includes('pada bulan December 2026'), `Unexpected period label: ${text.split('\n')[0]}`);
assert(text.includes('Jumlah total item masuk: 10 unit.'), 'Expected numeric incoming sum = 10');
assert(text.includes('Jumlah total item keluar: 4 unit.'), 'Expected numeric outgoing sum = 4');
assert(text.includes('bertambah sejumlah 6 unit'), 'Expected net incoming = 6');

console.log('PASS: All Admin Warehouse AI Agent tests passed.');

