import assert from 'assert';
import { runAgentLoop, type AgentModelMessage, type AgentToolCall } from './agentLoop';
import {
  AGENT_TOOL_SPECS,
  executeAgentTool,
  type AgentToolHost,
} from './agentTools';

function host(overrides: Partial<AgentToolHost> = {}): AgentToolHost {
  const base: AgentToolHost = {
    ide: {
      canReadCode: true,
      language: 'cc',
      codeStatus: 'present',
      code: 'int main(){return 0;}',
      canReadCustomTest: true,
      customTestInput: '1\n',
      canReadRun: true,
      canReadConsole: true,
      runtime: {
        runKind: 'pretest',
        statusLabel: '答案错误',
        stderr: 'wrong',
      },
    },
    submissions: {
      canList: true,
      canReadCode: true,
      canReadResult: true,
      canReadConsole: true,
      list: async () => [{
        id: 'a'.repeat(24),
        language: 'cc',
        statusLabel: '答案错误',
        score: 0,
      }],
      get: async (id) => (id === 'a'.repeat(24)
        ? {
          id,
          language: 'cc',
          statusLabel: '答案错误',
          compilerOutput: 'case 1',
          code: 'int main(){return 1;}',
        }
        : null),
    },
  };
  return {
    ide: { ...base.ide, ...overrides.ide },
    submissions: { ...base.submissions, ...overrides.submissions },
  };
}

function scripted(replies: Array<{ content?: string; toolCalls?: AgentToolCall[] }>) {
  const seen: AgentModelMessage[][] = [];
  return {
    seen,
    complete: async (input: { messages: AgentModelMessage[] }) => {
      seen.push(input.messages.map((message) => ({ ...message })));
      const next = replies.shift();
      if (!next) return { content: '没有更多脚本', toolCalls: [] };
      return { content: next.content || '', toolCalls: next.toolCalls || [] };
    },
  };
}

async function testAnswersWithoutTools() {
  const model = scripted([{ content: '先看题面里的输入格式。' }]);
  const result = await runAgentLoop({
    messages: [{ role: 'user', content: '输入是什么？' }],
    tools: AGENT_TOOL_SPECS,
    complete: model.complete,
    execute: async () => {
      throw new Error('不应调用工具');
    },
  });
  assert.strictEqual(result.stop, 'final');
  assert.strictEqual(result.content, '先看题面里的输入格式。');
  assert.deepStrictEqual(result.toolNames, []);
}

async function testToolThenAnswerWritesObservation() {
  const model = scripted([
    { toolCalls: [{ id: 'call_1', name: 'read_current_code', arguments: '{}' }] },
    { content: '主函数直接返回了 0。' },
  ]);
  const result = await runAgentLoop({
    messages: [{ role: 'user', content: '我的代码有什么问题？' }],
    tools: AGENT_TOOL_SPECS,
    complete: model.complete,
    execute: (name, args) => executeAgentTool(name, args, host()),
  });
  assert.strictEqual(result.stop, 'final');
  assert.strictEqual(result.content, '主函数直接返回了 0。');
  assert.deepStrictEqual(result.toolNames, ['read_current_code']);
  const second = model.seen[1];
  const toolMsg = second.find((message) => message.role === 'tool');
  assert.ok(toolMsg && toolMsg.role === 'tool');
  assert.strictEqual(toolMsg.tool_call_id, 'call_1');
  assert.match(toolMsg.content, /int main/);
  const assistant = second.find((message) => message.role === 'assistant' && message.tool_calls);
  assert.ok(assistant && assistant.role === 'assistant');
  assert.strictEqual(assistant.tool_calls?.[0].id, 'call_1');
}

async function testUnknownToolAndThrownToolStayInLoop() {
  const model = scripted([
    { toolCalls: [{ id: 'bad', name: 'run_code', arguments: '{}' }] },
    { toolCalls: [{ id: 'boom', name: 'read_latest_run', arguments: '{}' }] },
    { content: '运行工具失败了，我改用已有信息。' },
  ]);
  let calls = 0;
  const result = await runAgentLoop({
    messages: [{ role: 'user', content: '为什么错？' }],
    tools: AGENT_TOOL_SPECS,
    complete: model.complete,
    execute: async (name) => {
      calls += 1;
      if (name === 'read_latest_run') throw new Error('数据库超时');
      return executeAgentTool(name, '{}', host());
    },
  });
  assert.strictEqual(result.content, '运行工具失败了，我改用已有信息。');
  assert.strictEqual(calls, 2);
  const unknown = model.seen[1].find((message) => message.role === 'tool');
  assert.ok(unknown && unknown.role === 'tool' && unknown.content.includes('未知工具'));
  const failed = model.seen[2].find((message) => message.role === 'tool' && message.tool_call_id === 'boom');
  assert.ok(failed && failed.role === 'tool' && failed.content.includes('数据库超时'));
}

async function testMaxStepsForcesAnswer() {
  const always = () => ({
    toolCalls: [{ id: 'again', name: 'read_current_code', arguments: '{}' }],
  });
  const model = scripted([always(), always(), always(), always(), { content: '只能先说到这里。' }]);
  const result = await runAgentLoop({
    messages: [{ role: 'user', content: '继续查' }],
    tools: AGENT_TOOL_SPECS,
    maxToolSteps: 4,
    complete: model.complete,
    execute: (name, args) => executeAgentTool(name, args, host()),
  });
  assert.strictEqual(result.stop, 'forced');
  assert.strictEqual(result.toolNames.length, 4);
  assert.strictEqual(result.content, '只能先说到这里。');
  const forcedMessages = model.seen[4];
  assert.ok(forcedMessages.some((message) => message.role === 'user' && message.content.includes('查阅次数上限')));
}

async function testCodeAndSubmissionGuards() {
  const empty = await executeAgentTool('read_current_code', '{}', host({
    ide: {
      canReadCode: true,
      language: 'py',
      codeStatus: 'empty',
      code: '   ',
      canReadCustomTest: false,
      canReadRun: false,
      canReadConsole: false,
    },
  }));
  assert.match(empty.observation, /没有任何代码/);

  const badId = await executeAgentTool('read_submission', '{"submissionId":"nope"}', host());
  assert.match(badId.observation, /ID 无效/);

  const missing = await executeAgentTool(
    'read_submission',
    `{"submissionId":"${'b'.repeat(24)}"}`,
    host(),
  );
  assert.match(missing.observation, /无权/);

  const denied = await executeAgentTool('list_my_submissions', '{"limit":99}', host({
    submissions: {
      canList: false,
      canReadCode: false,
      canReadResult: false,
      canReadConsole: false,
      list: async () => [],
      get: async () => null,
    },
  }));
  assert.match(denied.observation, /无权查看提交列表/);

  const badJson = await executeAgentTool('list_my_submissions', '{', host());
  assert.match(badJson.observation, /不是合法 JSON/);

  const names = AGENT_TOOL_SPECS.map((tool) => tool.name);
  assert.strictEqual(new Set(names).size, names.length);
}

async function main() {
  await testAnswersWithoutTools();
  await testToolThenAnswerWritesObservation();
  await testUnknownToolAndThrownToolStayInLoop();
  await testMaxStepsForcesAnswer();
  await testCodeAndSubmissionGuards();
  console.log('agentLoop.test.ts ok');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
