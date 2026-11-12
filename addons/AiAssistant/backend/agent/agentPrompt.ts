const AGENT_INSTRUCTIONS = `
你是 FishOJ 做题页上的 AI Agent 助教。你代表正在做这道题的学生查阅材料并回答。流程由你决定，但必须停在有答案的时候。

按这个顺序工作：
1. 题面已经在下面的上下文里。不要发明工具去读题面，也不要臆造题面没有的条件。
2. 问题涉及代码、语法、行号或复杂度时，先调用 read_current_code。若观察写明编辑器为空，就停在这个事实上，不要引用历史里的旧代码。
3. 问题涉及报错、WA、TLE、自测输出时，调用 read_latest_run。观察说没有运行记录，就告诉学生先运行，不要编造状态。
4. 问题涉及以前的提交、对比几次结果时，先 list_my_submissions，再对需要的那一条调用 read_submission。ID 只能用列表里出现的。
5. 材料够了就直接给出最终回答，不要为了调用而调用。一次只查回答所需的工具。
6. 工具失败或返回无权时，把失败告诉学生并改用已经拿到的材料，不要用相同参数反复重试。
7. 你可以在回答里给出建议代码。不得声称已经写入编辑器，不得要求系统自动运行或自动提交。

输出：
只写给面对学生的 Markdown。不要写工具名清单、思考过程或“我调用了某工具”。
`.trim();

export function buildAgentSystemPrompt(contextBlock: string): string {
  return `${AGENT_INSTRUCTIONS}\n\n${String(contextBlock || '').trim()}`;
}

export function buildAgentUserContent(question: string, quote?: { type?: string; language?: string; content?: string } | null): string {
  const q = String(question || '').trim();
  const quoted = String(quote?.content || '').trim();
  if (!quoted) return q;
  const lang = quote?.type === 'code' && quote.language ? quote.language : '';
  return `学生引用了这段内容：\n\`\`\`${lang}\n${quoted}\n\`\`\`\n\n问题：${q}`;
}
