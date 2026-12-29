// Keep the reporter's version separate from the main branch badge (upstream #693).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const repo = 'Student-Institution-of-Mihoyo-Players/miHoYo-Stronghold-Protocol';
const forms = {
  'BugReport.yml': ['version', 'plugins', 'reproduce-steps', 'what-happened', 'expected'],
  'FeatureRequest.yml': ['version', 'problem', 'requested-feature', 'expected-effect'],
};

function readForm(file) {
  return parse(readFileSync(new URL(`../.github/ISSUE_TEMPLATE/${file}`, import.meta.url), 'utf8'));
}

test('bug reports support Currency Protocol and optional diagnostics', () => {
  const { body } = readForm('BugReport.yml');
  const context = body.find((item) => item.id === 'plugins');
  assert.equal(context.type, 'dropdown');
  assert.ok(context.attributes.options.includes('Currency Protocol / 货币协议'));
  const diagnostics = body.find((item) => item.id === 'diagnostics');
  assert.equal(diagnostics.type, 'textarea');
  assert.match(diagnostics.attributes.description, /content:/);
});

for (const [file, required] of Object.entries(forms)) {
  const { body } = readForm(file);
  const fields = body.filter((item) => item.type !== 'markdown');

  test(`${file}: unique field IDs and required answers`, () => {
    assert.equal(new Set(fields.map((field) => field.id)).size, fields.length);
    for (const field of fields) {
      assert.match(field.id, /^[a-zA-Z0-9_-]+$/);
      assert.match(field.attributes.label, /[a-zA-Z]/);
      assert.match(field.attributes.label, /\p{Script=Han}/u);
    }
    assert.deepEqual(
      fields
        .filter((field) => field.validations?.required === true)
        .map((field) => field.id)
        .sort(),
      [...required].sort(),
    );
  });

  test(`${file}: ask for the reporter's version and show this repository's main version separately`, () => {
    const version = fields.find((field) => field.id === 'version');
    assert.equal(version.type, 'input');
    assert.match(version.attributes.label, /版本号/);
    assert.match(version.attributes.description, /标题画面角落/);
    assert.match(version.attributes.description, /发布压缩包的文件名/);
    assert.match(version.attributes.description, /git rev-parse --short HEAD/);
    assert.doesNotMatch(JSON.stringify(version), /shields\.io/);
    const intro = body.find((item) => item.type === 'markdown').attributes.value;
    assert.match(intro, /只作对照/);
    assert.ok(intro.includes(`https://img.shields.io/github/package-json/v/${repo}/main`));
    assert.ok(intro.includes(`https://github.com/${repo}/issues`));
    assert.doesNotMatch(JSON.stringify(body), /sganggs\/Stronghold-Protocol/i);
  });
}
