// The seeder's optional product modules (v0.2.9, contract C15). Each REST path lives in one of
// them, and an app may leave any out with `exclude` in its kit.config.json, so forge lint (which
// scans every file under src) asks only for the scopes of the modules the app keeps. The types are
// spelled out here, not taken from the modules, so this file still compiles when one is left out.
import type { RequestFields } from '../types';
import type { Caller } from './http';

export interface JiraModule {
  createIssue(fields: {
    projectKey: string;
    issueType: string;
    summary: string;
    description?: string;
    labels?: string[];
    extra?: Record<string, unknown>;
  }): Promise<{ id: string; key: string }>;
  issueKeyOf(id: string): Promise<string | null>;
  deleteIssue(id: string): Promise<boolean>;
  createIssueComment(issueId: string, text: string, caller: Caller): Promise<string>;
  commentExists(issueId: string, commentId: string): Promise<boolean>;
  deleteComment(issueId: string, commentId: string): Promise<boolean>;
}

export interface JiraProjectModule {
  createProject(key: string, name: string, type: 'software' | 'service_desk', leadAccountId: string): Promise<{ id: string; key: string }>;
  projectKeyOf(id: string, fallbackKey: string): Promise<string | null>;
  deleteProject(id: string): Promise<boolean>;
}

export interface JsmModule {
  getServiceDeskId(projectKey: string): Promise<string>;
  createRequest(serviceDeskId: string, fields: RequestFields): Promise<string>;
  requestExists(issueId: string): Promise<boolean>;
  createRequestComment(requestId: string, body: string, isPublic: boolean, caller: Caller): Promise<string>;
}

export interface ConfluenceModule {
  createSpace(key: string, name: string): Promise<string>;
  spaceExists(key: string): Promise<boolean>;
  deleteSpace(key: string): Promise<boolean>;
  createPage(spaceKey: string, title: string, bodyStorage: string): Promise<string>;
  pageExists(id: string): Promise<boolean>;
  deletePage(id: string): Promise<boolean>;
}

export interface SeedModules {
  jira?: JiraModule;
  jiraProject?: JiraProjectModule;
  jsm?: JsmModule;
  confluence?: ConfluenceModule;
}

const MODULE_NAMES: Record<keyof SeedModules, string> = {
  jira: 'seed/jira',
  jiraProject: 'seed/jira-project',
  jsm: 'seed/jsm',
  confluence: 'seed/confluence',
};

/** The module, or a plain error naming it when the app's kit.config.json left it out. */
export function need<K extends keyof SeedModules>(modules: SeedModules, name: K, what: string): NonNullable<SeedModules[K]> {
  const found = modules[name];
  if (!found) {
    throw new Error(`seed: ${what} needs the kit module "${MODULE_NAMES[name]}", which this app's kit.config.json leaves out`);
  }
  return found as NonNullable<SeedModules[K]>;
}
