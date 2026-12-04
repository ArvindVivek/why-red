import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_FORMAT, DOCUMENT_TEXT_MAX, EPOCH_STEP, LINKED_WORK_ITEMS_MAX, causeIdOf, documentId, documentText, linkedKeys, toDocument,
} from '../../src/graph/documents';
import { cause, type Doc } from './graphHarness';

const base = { errorLine: 'Error: connect ECONNREFUSED 10.0.0.5:5432', workItems: ['SHOP-4', 'SHOP-2'],
  jiraBase: 'https://acme.atlassian.net/', appPageUrl: 'https://acme.atlassian.net/jira/apps/a/e',
  openProjects: new Set(['SHOP']) as ReadonlySet<string>, errorLineWorkItems: ['SHOP-4', 'SHOP-2'] as (string | null)[] };
const SHOP = base.openProjects;

describe('graph documents', () => {
  it('uses a stable id that maps back to the cause', () => {
    expect(documentId('c1')).toBe('why-red-c1');
    expect(causeIdOf('why-red-c1')).toBe('c1');
    expect(causeIdOf('other-c1')).toBeNull();
    expect(causeIdOf('why-red-')).toBeNull();
  });

  it('builds an atlassian:document with the version as the sequence number', () => {
    const d = toDocument({ ...base, cause: cause({ id: 'c1', version: 7, jiraKey: 'SHOP-9' }) });
    expect(d.id).toBe('why-red-c1');
    expect(d.updateSequenceNumber).toBe(7);
    expect(d.displayName).toBe('Title c1');
    expect(d.url).toBe('https://acme.atlassian.net/browse/SHOP-9');
    expect(d['atlassian:document'].type.category).toBe('DOCUMENT');
    expect(d.permissions).toEqual([{ accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }] }]);
  });

  it('links the app page when the cause has no Jira issue', () => {
    expect(toDocument({ ...base, cause: cause({ id: 'c1' }) }).url).toBe(base.appPageUrl);
  });

  it('associates the issue first, then work items, without repeats', () => {
    const c = cause({ id: 'c1', jiraKey: 'SHOP-2' });
    expect(linkedKeys(c, ['SHOP-4', 'SHOP-2', 'SHOP-4'], SHOP)).toEqual(['SHOP-2', 'SHOP-4']);
    const d = toDocument({ ...base, cause: c }) as unknown as { associations: { set: { values: string[] }[] } };
    expect(d.associations.set[0].values).toEqual(['SHOP-2', 'SHOP-4']);
  });

  it('links at most 50 work items and leaves out associations when there are none', () => {
    const many = Array.from({ length: 80 }, (_, i) => `SHOP-${i + 1}`);
    expect(linkedKeys(cause({ id: 'c1' }), many, SHOP)).toHaveLength(LINKED_WORK_ITEMS_MAX);
    const d = toDocument({ ...base, workItems: [], cause: cause({ id: 'c1' }) });
    expect('associations' in d).toBe(false);
  });

  it('writes a plain summary: status, kind, counts, Jira, error and next step', () => {
    const text = documentText({ ...base, cause: cause({ id: 'c1', jiraKey: 'SHOP-9' }) });
    expect(text.split('\n')[0]).toBe('Why Red: Title c1');
    expect(text).toContain('Status: Active');
    expect(text).toContain('Seen: 3 failures in 2 repos on 1 day, first 2026-03-04');
    expect(text).toContain('Jira: SHOP-9');
    expect(text).toContain('Error: Error: connect ECONNREFUSED');
    expect(text).toContain('Affected work items: SHOP-4, SHOP-2');
    expect(text).toMatch(/What to do: .+/);
  });

  it('says fixed with the short commit, and quiet with the date', () => {
    expect(documentText({ ...base, cause: cause({ id: 'c', state: 'fixed', fixedSha: 'abcdef1234' }) })).toContain('Fixed on main at commit abcdef1');
    expect(documentText({ ...base, cause: cause({ id: 'c', state: 'quiet', updatedAt: '2026-03-09T00:00:00Z' }) })).toContain('Quiet since 2026-03-09');
  });

  it('keeps the text at or under 2,000 characters for a huge cause', () => {
    const c = cause({ id: 'c1', title: 'T'.repeat(3000), kindEvidence: 'E'.repeat(3000) });
    const text = documentText({ ...base, errorLine: 'x'.repeat(5000), workItems: Array.from({ length: 200 }, (_, i) => `SHOP-${i}`), cause: c });
    expect(text.length).toBeLessThanOrEqual(DOCUMENT_TEXT_MAX);
  });

  it('cuts a long error line and lists at most 20 work items', () => {
    const text = documentText({ ...base, errorLine: 'y'.repeat(1000), workItems: Array.from({ length: 30 }, (_, i) => `SHOP-${i}`), cause: cause({ id: 'c' }) });
    const errLine = text.split('\n').find((l) => l.startsWith('Error: '))!;
    expect(errLine.length).toBeLessThanOrEqual('Error: '.length + 300);
    expect(text.split('\n').find((l) => l.startsWith('Affected'))!.split(', ')).toHaveLength(20);
  });

  it('leaves out the error line when there is none', () => {
    expect(documentText({ ...base, errorLine: '', cause: cause({ id: 'c' }) })).not.toContain('Error:');
  });

  // Every site user can read a Document (ATLASSIAN_WORKSPACE, no copied Jira permissions), so a project that is not
  // proven open to everyone must not leak its issue keys or error lines through search.
  describe('projects not open to everyone', () => {
    const closed = { ...base, workItems: ['HR-4', 'SHOP-2'], errorLine: 'Error: payroll export failed for HR-4', errorLineWorkItems: ['HR-4'] };

    it('leaves their keys out of the text, the links and the url, and the error line out of the text', () => {
      const c = cause({ id: 'c1', jiraKey: 'HR-9', title: 'Payroll export fails' });
      const d = toDocument({ ...closed, cause: c }) as unknown as Doc & { associations?: { set: { values: string[] }[] } };
      const text = d['atlassian:document'].content.text as string;
      expect(text).not.toMatch(/HR-\d/);
      expect(text).not.toContain('payroll export failed');
      expect(text).toContain('Payroll export fails');
      expect(text).toContain('Jira: Filed (open Why Red to see the issue)');
      expect(d.associations?.set[0].values).toEqual(['SHOP-2']);
      expect(d.url).toBe(base.appPageUrl);
    });

    it('treats every project as closed when nothing is known, and a cause with no project as unknown', () => {
      const none = { ...base, openProjects: new Set<string>() as ReadonlySet<string> };
      const d = toDocument({ ...none, cause: cause({ id: 'c1', jiraKey: 'SHOP-9' }) }) as unknown as Doc & { associations?: unknown };
      expect(d.associations).toBeUndefined();
      expect(d['atlassian:document'].content.text).not.toMatch(/SHOP-\d|ECONNREFUSED/);
      expect(documentText({ ...base, workItems: [], errorLineWorkItems: [], cause: cause({ id: 'c2' }) })).not.toContain('Error:');
    });

    it('shows the error line only when every failure carrying it came from a work item in an open project', () => {
      const text = (errorLineWorkItems: (string | null)[]): string => documentText({ ...base, errorLineWorkItems, cause: cause({ id: 'c' }) });
      expect(text(['SHOP-4'])).toContain('ECONNREFUSED');
      // A failure with no known project (its run has no work item, or is gone) hides it.
      expect(text(['SHOP-4', null])).not.toContain('Error:');
      expect(text([''])).not.toContain('Error:');
      // A source run in a closed project hides it, even when every listed work item is open.
      expect(text(['SHOP-4', 'HR-7'])).not.toContain('Error:');
      // A cause filed in a closed project hides it too.
      expect(documentText({ ...base, cause: cause({ id: 'c', jiraKey: 'HR-9' }) })).not.toContain('ECONNREFUSED');
    });
  });

  it('lifts the sequence number by the epoch, so a forced re-send beats the version already in the graph', () => {
    const c = cause({ id: 'c1', version: 7 });
    expect(toDocument({ ...base, cause: c, epoch: 2 }).updateSequenceNumber).toBe(2 * EPOCH_STEP + 7);
    expect(toDocument({ ...base, cause: c, epoch: 1 }).updateSequenceNumber).toBeGreaterThan(7);
    expect(DOCUMENT_FORMAT).toBeGreaterThanOrEqual(3);
  });
});
