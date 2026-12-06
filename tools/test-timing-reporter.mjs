import path from 'node:path';

// One record per file, including its hooks, in the XML format read by tools/test-timings.mjs.
// Node 22's built-in JUnit reporter does not include file attributes.
export default async function* testTimingReporter(events) {
  yield '<testsuite name="file timings">\n';
  for await (const { type, data } of events) {
    if (type !== 'test:summary' || !data.file) continue;
    const file = path
      .relative(process.cwd(), data.file)
      .split(path.sep)
      .join('/')
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
    yield `  <testcase name="file duration" file="${file}" time="${data.duration_ms / 1000}"/>\n`;
  }
  yield '</testsuite>\n';
}
