import { describe, expect, it } from 'vitest';
import { feedbackHref, feedbackMail } from './feedback';

describe('feedbackHref', () => {
  it('addresses hello@kinemat.app with an encoded subject and body', () => {
    const href = feedbackHref('Kinemat feedback (0.3.3, testing)', 'What happened?\n\nBrowser: A & B=1');
    expect(href.startsWith('mailto:hello@kinemat.app?subject=')).toBe(true);
    const url = new URL(href);
    expect(url.searchParams.get('subject')).toBe('Kinemat feedback (0.3.3, testing)');
    expect(url.searchParams.get('body')).toBe('What happened?\r\n\r\nBrowser: A & B=1');
    // No raw spaces or line breaks, which some mail apps cut the link at.
    expect(href).not.toMatch(/[ \n\r]/);
  });
});

describe('feedbackMail', () => {
  it('names the version, a testing build and the browser, and asks for no student videos or names', () => {
    const url = new URL(feedbackMail('0.3.3', true, 'TestBrowser/1'));
    expect(url.searchParams.get('subject')).toBe('Kinemat feedback (0.3.3, testing version)');
    const body = url.searchParams.get('body')!;
    expect(body).toContain('Kinemat 0.3.3, testing version');
    expect(body).toContain('Browser: TestBrowser/1');
    expect(body).toMatch(/student videos/);
    // Plain ASCII apart from the browser's name: some Windows mail apps garble a curly apostrophe.
    expect(body.replace('TestBrowser/1', '')).toMatch(/^[\x00-\x7f]*$/);
    expect(new URL(feedbackMail('0.3.3', false, 'B')).searchParams.get('subject')).toBe('Kinemat feedback (0.3.3)');
  });
});
