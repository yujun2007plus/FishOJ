import type { AgentToolSpec } from './agentLoop';

/** 只读工具，互不重叠：代码、最近一次运行、提交列表、单次提交。 */
export const AGENT_TOOL_SPECS: AgentToolSpec[] = [
  {
    name: 'read_current_code',
    description: '读取学生编辑器里此刻的语言和代码。讨论代码、语法、复杂度或报错前，若本轮还没读过就必须先调用。编辑器可能为空。',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'read_latest_run',
    description: '读取本题最近一次自测或提交在编辑器里记下的状态、输出和报错。没有记录时会明确说明。不要用它代替提交列表。',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_my_submissions',
    description: '列出当前用户在本题的正式提交（不含自测），只含状态、语言、得分和时间。需要某次的代码或评测详情时，再用 read_submission。',
    parameters: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 8,
          description: '条数，默认 5',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'read_submission',
    description: '读取当前用户在本题的某一次正式提交：状态、评测反馈、输出，以及有权限时的代码。submissionId 必须来自 list_my_submissions。',
    parameters: {
      type: 'object',
      properties: {
        submissionId: {
          type: 'string',
          description: '提交 ID',
        },
      },
      required: ['submissionId'],
      additionalProperties: false,
    },
  },
];

const TOOL_LABELS: Record<string, string> = {
  read_current_code: '当前代码',
  read_latest_run: '最近运行',
  list_my_submissions: '本人提交',
  read_submission: '某次提交',
};

export function agentToolLabel(name: string): string {
  return TOOL_LABELS[name] || name;
}

export type AgentRuntimeView = {
  runKind?: 'pretest' | 'submission';
  status?: string;
  statusLabel?: string;
  score?: number;
  compilerOutput?: string;
  stdout?: string;
  stderr?: string;
  timeUsed?: number;
  memoryUsed?: number;
};

export type AgentSubmissionListItem = {
  id: string;
  language: string;
  statusLabel: string;
  score?: number;
  timeMs?: number;
  memoryKb?: number;
  submittedAt?: string;
};

export type AgentSubmissionDetail = AgentSubmissionListItem & {
  compilerOutput?: string;
  stdout?: string;
  stderr?: string;
  code?: string;
};

export type AgentToolHost = {
  ide: {
    canReadCode: boolean;
    language?: string;
    /** present=有代码；empty=编辑器为空；unavailable=没挂上或无权限 */
    codeStatus: 'present' | 'empty' | 'unavailable';
    code?: string;
    canReadCustomTest: boolean;
    customTestInput?: string;
    canReadRun: boolean;
    canReadConsole: boolean;
    runtime?: AgentRuntimeView;
  };
  submissions: {
    canList: boolean;
    canReadCode: boolean;
    canReadResult: boolean;
    canReadConsole: boolean;
    list: (limit: number) => Promise<AgentSubmissionListItem[]>;
    get: (id: string) => Promise<AgentSubmissionDetail | null>;
  };
};

function cut(text: string | undefined, max: number): string {
  const s = String(text || '').trim();
  if (!s) return '';
  if (s.length <= max) return s;
  return `${s.slice(0, max)}…`;
}

function parseArgs(raw: string): Record<string, unknown> | { error: string } {
  const text = String(raw || '').trim();
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { error: '参数必须是 JSON 对象' };
    }
    return value as Record<string, unknown>;
  } catch {
    return { error: '参数不是合法 JSON' };
  }
}

function fence(body: string): string {
  return ['```', body, '```'].join('\n');
}

export async function executeAgentTool(
  name: string,
  argsJson: string,
  host: AgentToolHost,
): Promise<{ observation: string; summary: string }> {
  const known = AGENT_TOOL_SPECS.some((tool) => tool.name === name);
  if (!known) {
    return { observation: `未知工具: ${name}`, summary: '未知工具' };
  }
  const args = parseArgs(argsJson);
  if ('error' in args) {
    return { observation: `工具失败: ${args.error}`, summary: '参数无效' };
  }

  if (name === 'read_current_code') {
    if (!host.ide.canReadCode || host.ide.codeStatus === 'unavailable') {
      return {
        observation: '未能读取编辑器（无权限或 IDE 未就绪）。不要臆造代码。',
        summary: '读不到代码',
      };
    }
    if (host.ide.codeStatus === 'empty' || !String(host.ide.code || '').trim()) {
      return {
        observation: '当前编辑器没有任何代码。不要使用历史对话里的旧代码。',
        summary: '编辑器为空',
      };
    }
    const lang = host.ide.language || '未知';
    const lines = [
      `语言：${lang}`,
      '代码：',
      fence(cut(host.ide.code, 8000)),
    ];
    if (host.ide.canReadCustomTest && String(host.ide.customTestInput || '').trim()) {
      lines.push('自测输入：', fence(cut(host.ide.customTestInput, 2000)));
    }
    return { observation: lines.join('\n'), summary: `已读取 ${lang} 代码` };
  }

  if (name === 'read_latest_run') {
    if (!host.ide.canReadRun && !host.ide.canReadConsole) {
      return { observation: '无权查看运行结果。', summary: '无权查看运行' };
    }
    const runtime = host.ide.runtime;
    const hasSignal = Boolean(
      runtime
      && (runtime.status || runtime.statusLabel || runtime.compilerOutput || runtime.stdout || runtime.stderr),
    );
    if (!hasSignal) {
      return { observation: '当前没有自测或提交结果。请先在 IDE 里运行，或改查提交列表。', summary: '暂无运行' };
    }
    const lines = ['最近一次运行（编辑器快照，仅本人）：'];
    if (runtime?.runKind) lines.push(`- 类型：${runtime.runKind === 'pretest' ? '自测' : '正式提交'}`);
    if (runtime?.statusLabel || runtime?.status) {
      lines.push(`- 状态：${runtime.statusLabel || runtime.status}`);
    }
    if (host.ide.canReadRun && runtime?.score != null) lines.push(`- 得分：${runtime.score}`);
    if (host.ide.canReadRun && runtime?.timeUsed != null) lines.push(`- 耗时：${runtime.timeUsed}ms`);
    if (host.ide.canReadRun && runtime?.memoryUsed != null) lines.push(`- 内存：${runtime.memoryUsed}KB`);
    if (host.ide.canReadRun && runtime?.compilerOutput) {
      lines.push('- 评测反馈：', fence(cut(runtime.compilerOutput, 3000)));
    }
    if (host.ide.canReadConsole && runtime?.stderr) {
      lines.push('- stderr：', fence(cut(runtime.stderr, 2000)));
    }
    if (host.ide.canReadConsole && runtime?.stdout) {
      lines.push('- stdout：', fence(cut(runtime.stdout, 2000)));
    }
    return { observation: lines.join('\n'), summary: runtime?.statusLabel || '已读取运行' };
  }

  if (name === 'list_my_submissions') {
    if (!host.submissions.canList) {
      return { observation: '无权查看提交列表。', summary: '无权查看提交' };
    }
    const requested = Number(args.limit);
    const limit = Number.isFinite(requested) ? Math.min(8, Math.max(1, Math.floor(requested))) : 5;
    const items = await host.submissions.list(limit);
    if (!items.length) {
      return { observation: '本题还没有你的正式提交。', summary: '暂无提交' };
    }
    const lines = items.map((item) => {
      const bits = [
        item.id,
        item.statusLabel || '未知',
        item.language || '-',
        `得分 ${item.score ?? '-'}`,
      ];
      if (item.submittedAt) bits.push(item.submittedAt);
      return `- ${bits.join('；')}`;
    });
    return {
      observation: `最近 ${items.length} 条正式提交（仅本人）：\n${lines.join('\n')}`,
      summary: `${items.length} 条提交`,
    };
  }

  if (name === 'read_submission') {
    if (!host.submissions.canList) {
      return { observation: '无权查看提交。', summary: '无权查看提交' };
    }
    const id = String(args.submissionId || '').trim();
    if (!/^[a-f0-9]{24}$/i.test(id)) {
      return { observation: '提交 ID 无效。请先调用 list_my_submissions，使用返回的 ID。', summary: 'ID 无效' };
    }
    const detail = await host.submissions.get(id);
    if (!detail) {
      return { observation: '提交不存在或无权访问。', summary: '无权或不存在' };
    }
    const lines = [
      `提交 ${detail.id}`,
      `- 状态：${detail.statusLabel || '未知'}`,
      `- 语言：${detail.language || '-'}`,
      `- 得分：${detail.score ?? '-'}`,
    ];
    if (detail.timeMs != null) lines.push(`- 耗时：${detail.timeMs}ms`);
    if (detail.memoryKb != null) lines.push(`- 内存：${detail.memoryKb}KB`);
    if (host.submissions.canReadResult && detail.compilerOutput) {
      lines.push('- 评测反馈：', fence(cut(detail.compilerOutput, 3000)));
    }
    if (host.submissions.canReadConsole && detail.stderr) {
      lines.push('- stderr：', fence(cut(detail.stderr, 2000)));
    }
    if (host.submissions.canReadConsole && detail.stdout) {
      lines.push('- stdout：', fence(cut(detail.stdout, 2000)));
    }
    if (host.submissions.canReadCode && detail.code) {
      lines.push('- 提交时代码：', fence(cut(detail.code, 6000)));
    } else if (!host.submissions.canReadCode) {
      lines.push('- 无提交代码读取权限，未包含源码。');
    }
    return { observation: lines.join('\n'), summary: detail.statusLabel || '已读取提交' };
  }

  return { observation: `未知工具: ${name}`, summary: '未知工具' };
}
