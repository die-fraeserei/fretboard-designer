import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import prettier from 'prettier';
import { describe, expect, it } from 'vitest';
import { DOC_END, DOC_START, strategyToMarkdown } from './camStrategyDoc';

const DOC = resolve(__dirname, '../../docs/design.md');

async function generated(): Promise<string> {
  const options = (await prettier.resolveConfig(DOC)) ?? {};
  return (
    await prettier.format(strategyToMarkdown(), { ...options, parser: 'markdown' })
  ).trimEnd();
}

describe('CAM strategy section in docs/design.md', () => {
  it('matches cam-strategy.json (run `npm run docs:cam` to update)', async () => {
    const doc = readFileSync(DOC, 'utf8');
    const start = doc.indexOf(DOC_START);
    const end = doc.indexOf(DOC_END);
    expect(start, 'start marker missing').toBeGreaterThanOrEqual(0);
    expect(end, 'end marker missing').toBeGreaterThan(start);
    const current = doc.slice(start, end + DOC_END.length);
    const expected = await generated();
    if (process.env.UPDATE_DOCS) {
      writeFileSync(DOC, doc.slice(0, start) + expected + doc.slice(end + DOC_END.length));
      return;
    }
    expect(current).toBe(expected);
  });
});
