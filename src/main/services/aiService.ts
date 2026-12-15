/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import {
  BUG_PRIORITIES,
  BUG_SEVERITIES,
  TEST_CASE_PRIORITIES,
  TEST_GROUPS,
  type AiFeatureId,
  type BugPriority,
  type BugSeverity,
  type TestCasePriority,
  type TestGroupId,
} from '@shared/constants';
import type {
  AiConnectionTestResult,
  AiDraftBug,
  AiDraftTestCase,
  AiPreviewPayload,
  AiRunResponse,
  WorkCompletedRow,
} from '@shared/types';
import { createSanitizer } from './exportService';

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const VALID_GROUPS = new Set<string>(TEST_GROUPS.map((g) => g.id));

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}>;

export function maskOutgoingAiText(
  feature: AiFeatureId,
  rawText: string,
  maskSensitive: boolean,
  maskTerms: string[],
): AiPreviewPayload {
  const sanitizer = createSanitizer(maskSensitive, maskTerms);
  const maskedText = sanitizer.clean(rawText);
  return {
    feature,
    rawText,
    maskedText,
    redactionsApplied: sanitizer.getRedactionCount(),
  };
}

function systemPromptForFeature(feature: AiFeatureId): string {
  const groupIds = TEST_GROUPS.map((g) => g.id).join(', ');
  const baseRule =
    'You are a careful Quality Assurance assistant inside QAizen. Return ONLY valid JSON matching the requested schema. Do not invent facts that are not in the prompt.';

  switch (feature) {
    case 'requirement_clarity':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[], "questions": string[]}
Analyze the requirement for ambiguities, contradictions, missing edge cases, and business-logic gaps. Put clear stakeholder questions in "questions".`;

    case 'generate_test_cases':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[], "draftTestCases": [{"title": string, "testGroup": one of [${groupIds}], "preconditions": string, "steps": string, "expectedResult": string, "priority": "High"|"Medium"|"Low"}]}
Generate 4 to 8 practical draft test cases covering positive, negative, and boundary scenarios.`;

    case 'suggest_more_cases':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[], "draftTestCases": [{"title": string, "testGroup": one of [${groupIds}], "preconditions": string, "steps": string, "expectedResult": string, "priority": "High"|"Medium"|"Low"}]}
Review the existing test cases and propose 3 to 6 missed edge cases or negative/security scenarios.`;

    case 'notes_to_bug':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[], "draftBug": {"title": string, "stepsToReproduce": string, "expectedResult": string, "actualResult": string, "severity": "Critical"|"High"|"Medium"|"Low", "priority": "P1"|"P2"|"P3"|"P4"}}
Turn rough QA notes into a clean structured bug report using the title format "[Module] Action: what went wrong".`;

    case 'duplicate_bug_check':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[], "similarBugs": [{"id": string, "title": string, "reason": string}]}
Compare the candidate bug against the list of existing bugs and report any likely duplicates or closely related bugs.`;

    case 'report_summary':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[]}
Write an executive QA report summary paragraph in "summary" and key risks / recommendations in "bullets".`;

    case 'weekly_summary':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[]}
Synthesize the daily logs into a concise weekly recap in "summary" and top highlights / learnings in "bullets".`;

    case 'resume_bullets':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[]}
Write 3 to 6 portfolio-safe resume bullets in "bullets" following "Action verb + what was done + number/scale + impact". Keep applications described generically.`;

    case 'intake_readiness':
      return `${baseRule}
Schema: {"summary": string, "bullets": string[], "questions": string[]}
Assess QA readiness from the intake summary, listing concrete blockers in "bullets" and follow-up clarifications in "questions".`;
  }
}

function normalizeTestCase(raw: unknown): AiDraftTestCase | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!title) return null;

  const rawGroup = typeof obj.testGroup === 'string' ? obj.testGroup.trim() : 'Functional';
  const testGroup: TestGroupId = VALID_GROUPS.has(rawGroup)
    ? (rawGroup as TestGroupId)
    : 'Functional';

  const rawPrio = typeof obj.priority === 'string' ? obj.priority.trim() : 'Medium';
  const priority: TestCasePriority = TEST_CASE_PRIORITIES.includes(rawPrio as TestCasePriority)
    ? (rawPrio as TestCasePriority)
    : 'Medium';

  return {
    title,
    testGroup,
    preconditions: typeof obj.preconditions === 'string' ? obj.preconditions.trim() : '',
    steps: typeof obj.steps === 'string' ? obj.steps.trim() : '',
    expectedResult: typeof obj.expectedResult === 'string' ? obj.expectedResult.trim() : '',
    priority,
  };
}

function normalizeBug(raw: unknown): AiDraftBug | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!title) return undefined;

  const rawSev = typeof obj.severity === 'string' ? obj.severity.trim() : 'Medium';
  const severity: BugSeverity = BUG_SEVERITIES.includes(rawSev as BugSeverity)
    ? (rawSev as BugSeverity)
    : 'Medium';

  const rawPrio = typeof obj.priority === 'string' ? obj.priority.trim() : 'P2';
  const priority: BugPriority = BUG_PRIORITIES.includes(rawPrio as BugPriority)
    ? (rawPrio as BugPriority)
    : 'P2';

  return {
    title,
    stepsToReproduce: typeof obj.stepsToReproduce === 'string' ? obj.stepsToReproduce.trim() : '',
    expectedResult: typeof obj.expectedResult === 'string' ? obj.expectedResult.trim() : '',
    actualResult: typeof obj.actualResult === 'string' ? obj.actualResult.trim() : '',
    severity,
    priority,
  };
}

function extractJsonObject(content: string): Record<string, unknown> {
  const trimmed = content.trim();
  // Strip optional markdown code fences if model includes them
  const unwrapped = trimmed.startsWith('```')
    ? trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
    : trimmed;

  const parsed = JSON.parse(unwrapped) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI response was not a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

export class GroqAiService {
  private readonly fetchFn: FetchLike;

  constructor(fetchFn?: FetchLike) {
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init));
  }

  private async callGroqJson(
    apiKey: string,
    model: string,
    systemPrompt: string,
    userPrompt: string,
  ): Promise<Record<string, unknown>> {
    let response: { ok: boolean; status: number; text: () => Promise<string> };
    try {
      response = await this.fetchFn(GROQ_CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('timeout') || msg.toLowerCase().includes('abort')) {
        throw new Error('Groq request timed out after 30 seconds. Please try again.');
      }
      throw new Error(
        'Could not reach Groq (offline or network unavailable). QAizen remains fully usable offline.',
      );
    }

    const rawBody = await response.text();
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error(
          'Groq rejected the saved API key (401 Unauthorized). Check or replace your key in Settings → AI Assistance.',
        );
      }
      if (response.status === 429) {
        throw new Error('Groq rate limit reached (429). Wait a moment and try again.');
      }
      let detail = rawBody.slice(0, 220);
      try {
        const parsedErr = JSON.parse(rawBody) as { error?: { message?: string } };
        if (parsedErr.error?.message) detail = parsedErr.error.message;
      } catch {
        // Use raw snippet
      }
      throw new Error(`Groq API error (${response.status}): ${detail}`);
    }

    let envelope: { choices?: Array<{ message?: { content?: string } }> };
    try {
      envelope = JSON.parse(rawBody) as typeof envelope;
    } catch {
      throw new Error('Groq returned a malformed HTTP response.');
    }

    const content = envelope.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      throw new Error('Groq returned an empty AI response.');
    }

    try {
      return extractJsonObject(content);
    } catch {
      throw new Error('AI response was not in the expected structured JSON format and was rejected.');
    }
  }

  async testConnection(apiKey: string, model: string): Promise<AiConnectionTestResult> {
    try {
      const parsed = await this.callGroqJson(
        apiKey,
        model,
        'Return JSON {"status":"ok"} only.',
        'Ping',
      );
      if (parsed && typeof parsed === 'object') {
        return {
          ok: true,
          model,
          message: `Connected successfully to Groq using model "${model}".`,
        };
      }
      return { ok: false, message: 'Unexpected response format from Groq.' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed.',
      };
    }
  }

  async runFeature(
    apiKey: string,
    model: string,
    feature: AiFeatureId,
    inputText: string,
    maskSensitive: boolean,
    maskTerms: string[],
  ): Promise<AiRunResponse> {
    const trimmed = inputText.trim();
    if (!trimmed) {
      throw new Error('Input text is empty. Provide context before calling AI assistance.');
    }

    const masked = maskOutgoingAiText(feature, trimmed, maskSensitive, maskTerms);
    const parsed = await this.callGroqJson(
      apiKey,
      model,
      systemPromptForFeature(feature),
      masked.maskedText,
    );

    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    const bullets = Array.isArray(parsed.bullets)
      ? parsed.bullets.map((b) => String(b).trim()).filter(Boolean)
      : [];
    const questions = Array.isArray(parsed.questions)
      ? parsed.questions.map((q) => String(q).trim()).filter(Boolean)
      : undefined;

    const draftTestCases = Array.isArray(parsed.draftTestCases)
      ? parsed.draftTestCases
          .map(normalizeTestCase)
          .filter((tc): tc is AiDraftTestCase => tc !== null)
      : undefined;

    const draftBug = normalizeBug(parsed.draftBug);

    const similarBugs = Array.isArray(parsed.similarBugs)
      ? parsed.similarBugs
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map((x) => ({
            id: String(x.id ?? '').trim(),
            title: String(x.title ?? '').trim(),
            reason: String(x.reason ?? '').trim(),
          }))
          .filter((x) => x.id || x.title)
      : undefined;

    if (
      !summary &&
      bullets.length === 0 &&
      (!draftTestCases || draftTestCases.length === 0) &&
      !draftBug &&
      (!questions || questions.length === 0) &&
      (!similarBugs || similarBugs.length === 0)
    ) {
      throw new Error('AI response did not contain usable structured fields.');
    }

    return {
      feature,
      model,
      summary,
      bullets,
      questions,
      draftTestCases,
      draftBug,
      similarBugs,
      redactionsApplied: masked.redactionsApplied,
    };
  }

  async summarizeDailyActivity(
    apiKey: string,
    model: string,
    factsPrompt: string,
    maskSensitive: boolean,
    maskTerms: string[],
  ): Promise<{
    summary: string;
    workCompleted: WorkCompletedRow[];
    learnings: string;
    todaysKaizenAction: string;
    todaysKaizenWhy: string;
    questionsGaps: string;
    planTomorrow: string;
    suggestedAchievement: {
      title: string;
      situation: string;
      task: string;
      action: string;
      result: string;
      metricsNote: string;
    } | null;
    redactionsApplied: number;
    model: string;
  }> {
    const groupIds = TEST_GROUPS.map((g) => g.id).join(', ');
    const masked = maskOutgoingAiText('weekly_summary', factsPrompt, maskSensitive, maskTerms);

    const systemPrompt = `You are a Quality Assurance assistant inside QAizen.
Summarize ONLY the real single-day QA activity provided in the prompt into a crisp Personal Accomplishment Log and STAR Daily Achievement.
Never invent test cases, bugs, numbers, or projects that are not in the prompt.
Return ONLY valid JSON matching this exact schema:
{
  "summary": string (2-3 clear sentences summarizing what was accomplished on this date),
  "workCompleted": [{"testGroup": one of [${groupIds}], "whatIDid": string, "output": string}],
  "learnings": string (concise bullet list starting with "- "),
  "todaysKaizenAction": string (1 practical QA improvement habit for tomorrow),
  "todaysKaizenWhy": string (short reason why it matters),
  "questionsGaps": string (concise bullet list from unclear requirements or empty string),
  "planTomorrow": string (concise bullet list of concrete next steps),
  "suggestedAchievement": {
    "title": string,
    "situation": string,
    "task": string,
    "action": string (start with strong past-tense verb),
    "result": string (include real numbers from the prompt),
    "metricsNote": string
  }
}`;

    const parsed = await this.callGroqJson(apiKey, model, systemPrompt, masked.maskedText);

    const workCompleted: WorkCompletedRow[] = Array.isArray(parsed.workCompleted)
      ? parsed.workCompleted
          .map((raw): WorkCompletedRow | null => {
            if (!raw || typeof raw !== 'object') return null;
            const o = raw as Record<string, unknown>;
            const whatIDid = typeof o.whatIDid === 'string' ? o.whatIDid.trim() : '';
            const output = typeof o.output === 'string' ? o.output.trim() : '';
            if (!whatIDid && !output) return null;
            const rawG = typeof o.testGroup === 'string' ? o.testGroup.trim() : 'Functional';
            const testGroup: TestGroupId = VALID_GROUPS.has(rawG)
              ? (rawG as TestGroupId)
              : 'Functional';
            return { testGroup, whatIDid, output };
          })
          .filter((x): x is WorkCompletedRow => x !== null)
      : [];

    let suggestedAchievement: {
      title: string;
      situation: string;
      task: string;
      action: string;
      result: string;
      metricsNote: string;
    } | null = null;
    if (parsed.suggestedAchievement && typeof parsed.suggestedAchievement === 'object') {
      const a = parsed.suggestedAchievement as Record<string, unknown>;
      const title = typeof a.title === 'string' ? a.title.trim() : '';
      if (title) {
        suggestedAchievement = {
          title,
          situation: typeof a.situation === 'string' ? a.situation.trim() : '',
          task: typeof a.task === 'string' ? a.task.trim() : '',
          action: typeof a.action === 'string' ? a.action.trim() : '',
          result: typeof a.result === 'string' ? a.result.trim() : '',
          metricsNote: typeof a.metricsNote === 'string' ? a.metricsNote.trim() : '',
        };
      }
    }

    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
      workCompleted,
      learnings: typeof parsed.learnings === 'string' ? parsed.learnings.trim() : '',
      todaysKaizenAction:
        typeof parsed.todaysKaizenAction === 'string' ? parsed.todaysKaizenAction.trim() : '',
      todaysKaizenWhy:
        typeof parsed.todaysKaizenWhy === 'string' ? parsed.todaysKaizenWhy.trim() : '',
      questionsGaps: typeof parsed.questionsGaps === 'string' ? parsed.questionsGaps.trim() : '',
      planTomorrow: typeof parsed.planTomorrow === 'string' ? parsed.planTomorrow.trim() : '',
      suggestedAchievement,
      redactionsApplied: masked.redactionsApplied,
      model,
    };
  }
}
