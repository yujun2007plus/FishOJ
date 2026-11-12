import { PassThrough } from 'stream';
import { chatWithTools } from '../../lib/api';
import { renderMdSafe } from '../../lib/markdown';
import { isAgentEnabledFromSettings, isAssistantEnabledFromSettings } from '../../lib/assistantSettings';
import type { AssistantStreamRequest } from '../../shared/assistant-types';
import { buildAcmAssistantContext } from '../AcmAssistantContextBuilder';
import { AssistantConversationService } from '../AssistantConversationService';
import { AssistantLocalRelevanceGuard } from '../AssistantLocalRelevanceGuard';
import { sseWrite, streamFixedUnrelatedReply } from '../AssistantService';
import { buildAgentSystemPrompt, buildAgentUserContent } from './agentPrompt';
import { runAgentLoop, type AgentModelMessage, type AgentToolSpec } from './agentLoop';
import { AGENT_TOOL_SPECS, agentToolLabel, executeAgentTool } from './agentTools';
import { createAgentToolHost } from './agentToolHost';

const relevanceGuard = new AssistantLocalRelevanceGuard();

function toApiTools(tools: AgentToolSpec[]) {
  return tools.map((tool) => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

function traceLine(toolNames: string[]): string {
  const labels: string[] = [];
  for (const name of toolNames) {
    const label = agentToolLabel(name);
    if (!labels.includes(label)) labels.push(label);
  }
  if (!labels.length) return '';
  return `> 本轮查阅：${labels.join('、')}\n\n`;
}

export async function runAgentStream(input: {
  domainId: string;
  user: any;
  request: AssistantStreamRequest;
  stream: PassThrough;
  requestId: string;
  clientAbortSignal?: AbortSignal;
  onLocalUnrelatedHit?: (uid: number) => void;
}) {
  const uid = Number(input.user?._id || 0);
  if (!uid) throw Object.assign(new Error('请先登录后再使用 AI 助教'), { code: 'UNAUTHORIZED' });
  if (!(await isAssistantEnabledFromSettings())) {
    throw Object.assign(new Error('AI 助教功能暂未开放'), { code: 'DISABLED' });
  }
  if (!isAgentEnabledFromSettings()) {
    throw Object.assign(new Error('AI Agent 助教未开启'), { code: 'DISABLED' });
  }

  const scene = String(input.request.clientContext.scene || '').trim();
  if (scene !== 'acm-problem' && scene !== 'ide-problem') {
    throw Object.assign(new Error('当前页面暂未开放 AI 助教'), { code: 'SCENE_UNSUPPORTED' });
  }

  const history = await AssistantConversationService.getHistoryForModel({
    domainId: input.domainId,
    uid,
    conversationId: input.request.conversationId,
    abbreviation: input.request.clientContext.abbreviation,
    pid: input.request.clientContext.pid,
    clientHistory: input.request.history,
  });

  const local = relevanceGuard.check({
    question: input.request.question,
    hasQuote: Boolean(input.request.quote?.content),
    hasConversationHistory: history.length > 0,
  });
  if (local.decision === 'CLEARLY_UNRELATED') {
    input.onLocalUnrelatedHit?.(uid);
    await streamFixedUnrelatedReply({
      stream: input.stream,
      quotaConsumed: false,
      unrelatedSource: 'local_rule',
      requestId: input.requestId,
      persist: {
        domainId: input.domainId,
        uid,
        request: input.request,
      },
    });
    return;
  }

  const acmCtx = await buildAcmAssistantContext({
    domainId: input.domainId,
    viewerUid: uid,
    pid: input.request.clientContext.pid,
    snapshot: input.request.clientContext.acmSnapshot,
    codeLanguage: input.request.clientContext.codeLanguage,
    includeStaticProblemContext: !history.length || input.request.clientContext.includeStaticProblemContext === true,
    includeDynamicMaterials: false,
  });

  const messages: AgentModelMessage[] = [
    { role: 'system', content: buildAgentSystemPrompt(acmCtx.contextBlock) },
    ...history.map((item): AgentModelMessage => (
      item.role === 'assistant'
        ? { role: 'assistant', content: item.content }
        : { role: 'user', content: item.content }
    )),
    {
      role: 'user',
      content: buildAgentUserContent(input.request.question, input.request.quote),
    },
  ];

  const host = createAgentToolHost({
    domainId: input.domainId,
    uid,
    ctx: acmCtx,
    permissions: acmCtx.permissions,
    snapshot: input.request.clientContext.acmSnapshot,
  });

  const started = Date.now();
  const result = await runAgentLoop({
    messages,
    tools: AGENT_TOOL_SPECS,
    maxToolSteps: 4,
    onTool: (event) => {
      sseWrite(input.stream, {
        type: 'tool',
        phase: event.phase,
        name: event.name,
        summary: event.summary,
      });
    },
    execute: (name, args) => executeAgentTool(name, args, host),
    complete: async ({ messages: round, tools }) => {
      if (input.clientAbortSignal?.aborted) {
        throw Object.assign(new Error('CLIENT_ABORTED'), { code: 'CLIENT_ABORTED', name: 'AbortError' });
      }
      const reply = await chatWithTools({
        provider: 'deepseek',
        model: 'deepseek-v4-flash',
        messages: round,
        tools: tools ? toApiTools(tools) : undefined,
        temperature: 0.2,
        max_tokens: 4096,
        abortSignal: input.clientAbortSignal,
      });
      return reply;
    },
  });

  const raw = String(result.content || '').trim();
  if (!raw) throw new Error('AI 返回为空，请稍后重试');
  const markdown = `${traceLine(result.toolNames)}${raw}`;
  const contentHtml = renderMdSafe(markdown);

  let conversationId: string | undefined;
  try {
    const saved = await AssistantConversationService.appendTurn({
      domainId: input.domainId,
      uid,
      conversationId: input.request.conversationId,
      clientContext: input.request.clientContext,
      userQuestion: input.request.question,
      userQuote: input.request.quote,
      assistantContentHtml: contentHtml,
      assistantContentMarkdown: markdown,
      finishReason: 'completed',
    });
    conversationId = saved.conversationId;
  } catch (e: any) {
    console.log('[AiAgent] persist turn failed:', e?.message);
  }

  console.log(`[AiAgent] stop=${result.stop} tools=${result.toolNames.join(',') || '-'} ms=${Date.now() - started} request=${input.requestId}`);

  sseWrite(input.stream, { type: 'html', html: contentHtml });
  sseWrite(input.stream, {
    type: 'done',
    contentHtml,
    contentMarkdown: markdown,
    success: true,
    finishReason: 'completed',
    quotaConsumed: false,
    requestId: input.requestId,
    conversationId,
    aiQuota: { limited: false, remaining: 0 },
  });
  if (!input.stream.writableEnded && !input.stream.destroyed) input.stream.end();
}
