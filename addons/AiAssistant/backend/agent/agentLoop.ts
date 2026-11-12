/**
 * 有上限的单 Agent 循环。
 * 模型回复和工具观察都写回 messages；工具失败也写成观察；步数用尽后强制要一次不带工具的回答。
 */

export const AGENT_MAX_TOOL_STEPS = 4;
export const AGENT_OBSERVATION_MAX = 12000;

export type AgentToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type AgentToolCall = {
  id: string;
  name: string;
  arguments: string;
};

export type AgentModelMessage =
  | { role: 'system' | 'user'; content: string }
  | {
    role: 'assistant';
    content: string;
    tool_calls?: Array<{
      id: string;
      type: 'function';
      function: { name: string; arguments: string };
    }>;
  }
  | { role: 'tool'; tool_call_id: string; content: string };

export type AgentComplete = (input: {
  messages: AgentModelMessage[];
  tools: AgentToolSpec[] | null;
}) => Promise<{ content: string; toolCalls: AgentToolCall[] }>;

export type AgentToolEvent = {
  phase: 'start' | 'done';
  name: string;
  summary: string;
};

export type AgentLoopResult = {
  content: string;
  /** final：模型自己停止调用工具；forced：步数用尽后的收束回答 */
  stop: 'final' | 'forced';
  toolNames: string[];
};

function clip(text: string): string {
  const s = String(text ?? '');
  if (s.length <= AGENT_OBSERVATION_MAX) return s;
  return `${s.slice(0, AGENT_OBSERVATION_MAX)}\n…（观察已截断）`;
}

export async function runAgentLoop(input: {
  messages: AgentModelMessage[];
  tools: AgentToolSpec[];
  complete: AgentComplete;
  execute: (name: string, args: string) => Promise<{ observation: string; summary: string }>;
  maxToolSteps?: number;
  onTool?: (event: AgentToolEvent) => void;
}): Promise<AgentLoopResult> {
  const messages = input.messages.slice();
  const maxToolSteps = input.maxToolSteps ?? AGENT_MAX_TOOL_STEPS;
  const toolNames: string[] = [];

  for (let step = 0; step < maxToolSteps; step += 1) {
    const reply = await input.complete({ messages, tools: input.tools });
    const calls = Array.isArray(reply.toolCalls) ? reply.toolCalls : [];
    if (!calls.length) {
      return { content: String(reply.content || '').trim(), stop: 'final', toolNames };
    }

    messages.push({
      role: 'assistant',
      content: String(reply.content || ''),
      tool_calls: calls.map((call, index) => ({
        id: call.id || `call_${step}_${index}`,
        type: 'function' as const,
        function: {
          name: String(call.name || ''),
          arguments: String(call.arguments || '{}'),
        },
      })),
    });

    for (let index = 0; index < calls.length; index += 1) {
      const call = calls[index];
      const id = call.id || `call_${step}_${index}`;
      const name = String(call.name || '').trim();
      toolNames.push(name);
      input.onTool?.({ phase: 'start', name, summary: '正在查阅' });
      let observation = '';
      let summary = '';
      try {
        const result = await input.execute(name, String(call.arguments || '{}'));
        observation = clip(result.observation);
        summary = String(result.summary || '已查阅').slice(0, 80);
      } catch (e: any) {
        observation = `工具失败: ${e?.message || '未知错误'}`;
        summary = '失败';
      }
      input.onTool?.({ phase: 'done', name, summary });
      messages.push({ role: 'tool', tool_call_id: id, content: observation });
    }
  }

  messages.push({
    role: 'user',
    content: '已达到查阅次数上限。请根据目前已有材料直接回答，不要再调用工具。材料不够时说明还缺什么。',
  });
  const forced = await input.complete({ messages, tools: null });
  const content = String(forced.content || '').trim()
    || '达到查阅次数上限，已根据目前看到的材料停止。请把问题说得更具体一些。';
  return { content, stop: 'forced', toolNames };
}
