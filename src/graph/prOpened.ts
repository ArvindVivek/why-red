// WP-00 stub for the optional graph read (design 6.7). WP-F9 replaces the body only if the lead says go on Dec 3.
// Until then Same Cause writes to the Teamwork Graph and never reads from it, and this always returns null,
// which leaves every verdict exactly as the stored rows make it.
export async function prOpenedFromGraph(issueKey: string, branch: string, prNumber: number): Promise<string | null> {
  void issueKey; void branch; void prNumber;
  return null;
}
