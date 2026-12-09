import { t } from '../i18n';
import { FEEDBACK_EMAIL } from './links';

/**
 * A mailto: link for feedback, with the version in the subject and a starter message, so the
 * reply says which build and browser it came from. Nothing is sent until the person sends it from
 * their own mail app, where they can read and change every word (NFR-OFF-02).
 */
export function feedbackHref(subject: string, body: string): string {
  // RFC 6068: percent-encode everything, and line breaks as CRLF.
  const enc = (s: string) => encodeURIComponent(s.replace(/\r?\n/g, '\r\n'));
  return `mailto:${FEEDBACK_EMAIL}?subject=${enc(subject)}&body=${enc(body)}`;
}

/** The feedback link for this build: its version, whether it is a testing build, and the browser. */
export function feedbackMail(version: string, beta: boolean, browser: string): string {
  const v = beta ? t('feedback.testing', { v: version }) : version;
  return feedbackHref(t('feedback.subject', { v }), t('feedback.body', { v, browser }));
}
