// @vitest-environment happy-dom
import '../test-support';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CheckLogResult } from '../../../../src/resolverContracts';
import { MAX_LOG_BYTES, PasteBox, sizeLabel } from './PasteBox';

afterEach(cleanup);

const hit: CheckLogResult = {
  errorLine: 'sh: 1: tsc: command not found', patternClass: 'missing_tool', signatureHash: 'a91c04e7d2b83f10',
  match: { causeId: 'c1', title: '`tsc: command not found` in 5 repos' }, aiTitle: null, note: 'This error matches a cause we already track.',
};

const type = (value: string): void => {
  fireEvent.change(screen.getByLabelText('Failed build log'), { target: { value } });
};

describe('PasteBox', () => {
  it('keeps Check disabled until there is text', () => {
    render(<PasteBox check={vi.fn()} />);
    expect((screen.getByRole('button', { name: 'Check' }) as HTMLButtonElement).disabled).toBe(true);
    type('boom');
    expect((screen.getByRole('button', { name: 'Check' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the error line, the plain kind of error, the signature and the matched cause', async () => {
    const check = vi.fn(async () => hit);
    render(<PasteBox check={check} />);
    type('sh: 1: tsc: command not found');
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    const result = await screen.findByTestId('check-result');
    expect(check).toHaveBeenCalledWith('sh: 1: tsc: command not found');
    expect(result.textContent).toContain('sh: 1: tsc: command not found');
    expect(result.textContent).toContain('Kind of error: Missing tool');
    expect(result.textContent).toContain('Matches: tsc: command not found in 5 repos');
    // The fingerprint waits behind Details, collapsed.
    expect(result.textContent).not.toContain('a91c04e7d2b83f10');
    const details = screen.getByRole('button', { name: 'Details' });
    expect(details.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(details);
    expect(details.getAttribute('aria-expanded')).toBe('true');
    expect(result.textContent).toContain('a91c04e7d2b83f10');
  });

  it('names the Jira issue a matched cause is already filed as, when the page shows it', async () => {
    const issueFor = vi.fn(() => ({ key: 'SHOP-12', url: 'https://example.atlassian.net/browse/SHOP-12' }));
    render(<PasteBox check={async () => hit} issueFor={issueFor} />);
    type('sh: 1: tsc: command not found');
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    const line = await screen.findByTestId('check-issue');
    expect(issueFor).toHaveBeenCalledWith('c1');
    expect(line.textContent).toBe('Already filed as Jira issue SHOP-12');
    expect(screen.getByRole('link', { name: 'SHOP-12' })).toBeTruthy();
  });

  it('says "New cause" and shows the AI title when the answer has one', async () => {
    const check = vi.fn(async (): Promise<CheckLogResult> => ({ ...hit, match: null, aiTitle: 'Build tool missing on the runner', note: 'New cause. Nothing was written to Jira.' }));
    render(<PasteBox check={check} />);
    type('x');
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    const result = await screen.findByTestId('check-result');
    expect(result.textContent).toContain('New cause');
    expect(result.textContent).toContain('Suggested title: Build tool missing on the runner');
    expect(result.textContent).toContain('Nothing was written to Jira.');
    // The resolver's note opens with "New cause." too; the result says it once.
    expect(result.textContent?.match(/New cause/g)).toHaveLength(1);
  });

  it('says how much of the 64 KB is used without rounding a small paste up to a full kilobyte', () => {
    expect(sizeLabel(0)).toBe('Up to 64 KB');
    expect(sizeLabel(70)).toBe('Less than 1 KB of 64 KB');
    expect(sizeLabel(1023)).toBe('Less than 1 KB of 64 KB');
    expect(sizeLabel(1024)).toBe('1.0 KB of 64 KB');
    expect(sizeLabel(1536)).toBe('1.5 KB of 64 KB');
    expect(sizeLabel(10 * 1024)).toBe('10 KB of 64 KB');
    expect(sizeLabel(MAX_LOG_BYTES - 1)).toBe('63 KB of 64 KB');
    expect(sizeLabel(MAX_LOG_BYTES)).toBe('64 KB of 64 KB');
    expect(sizeLabel(MAX_LOG_BYTES + 1)).toBe('Over 64 KB');
    render(<PasteBox check={vi.fn()} />);
    expect(screen.getByTestId('paste-size').textContent).toBe('Up to 64 KB');
    type('x'.repeat(70));
    expect(screen.getByTestId('paste-size').textContent).toBe('Less than 1 KB of 64 KB');
  });

  it('blocks a paste over 64 KB with a plain note and never calls the resolver', () => {
    const check = vi.fn();
    render(<PasteBox check={check} />);
    type('x'.repeat(MAX_LOG_BYTES + 1));
    expect((screen.getByRole('button', { name: 'Check' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('That log is over 64 KB. Paste the last part of it, where the error is.')).toBeTruthy();
    expect(check).not.toHaveBeenCalled();
  });

  it('shows a themed message, not the raw error, when the check fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<PasteBox check={async () => { throw new Error('not_ready'); }} />);
    type('x');
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('We could not check that log. Try again.'));
    expect(document.body.textContent).not.toContain('not_ready');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
