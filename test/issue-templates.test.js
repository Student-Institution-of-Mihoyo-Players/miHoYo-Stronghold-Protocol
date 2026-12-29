import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

for (const [file, detailsId] of [
  ['BugReport.yml', 'bugs'],
  ['FeatureRequest.yml', 'features'],
]) {
  test(`${file}: require a commit SHA, enabled plugins and one free-form description`, () => {
    const src = readFileSync(new URL(`../.github/ISSUE_TEMPLATE/${file}`, import.meta.url), 'utf8');
    const { body } = parse(src);
    assert.deepEqual(
      body.map(({ id, type }) => [id, type]),
      [
        ['commit-sha', 'input'],
        ['plugins', 'textarea'],
        [detailsId, 'textarea'],
      ],
    );
    for (const field of body) {
      assert.equal(field.validations.required, true);
      assert.match(field.attributes.label, /[a-zA-Z]/);
      assert.match(field.attributes.label, /\p{Script=Han}/u);
    }
    assert.match(body[0].attributes.label, /Commit SHA/);
    assert.match(body[0].attributes.description, /git rev-parse HEAD/);
    assert.match(body[1].attributes.label, /Enabled plugins/);
    assert.doesNotMatch(src, /版本号|shields\.io|sganggs\/Stronghold-Protocol/i);
  });
}
