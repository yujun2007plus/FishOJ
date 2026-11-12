import { ObjectId, RecordModel } from 'hydrooj';
import { formatAcmStatusLabel } from '../../shared/acm/acm-status-label';
import type { ACMAssistantClientSnapshot } from '../../shared/acm/acm-assistant.types';
import type { ACMAssistantPermissionContext } from '../../shared/acm/acm-assistant.types';
import type { BuiltAcmAssistantContext } from '../AcmAssistantContextBuilder';
import type { AgentToolHost } from './agentTools';

function judgeText(rdoc: any): string {
  const judge = Array.isArray(rdoc?.judgeTexts) ? rdoc.judgeTexts : [];
  return judge.map((item: unknown) => String(item ?? '')).filter(Boolean).join('\n');
}

function submittedAt(rdoc: any): string {
  try {
    return rdoc?._id?.getTimestamp?.()?.toISOString?.() || '';
  } catch {
    return '';
  }
}

export function createAgentToolHost(input: {
  domainId: string;
  uid: number;
  ctx: BuiltAcmAssistantContext;
  permissions: ACMAssistantPermissionContext;
  snapshot?: ACMAssistantClientSnapshot;
}): AgentToolHost {
  const { permissions, ctx, snapshot } = input;
  const runtime = snapshot?.runtime;
  return {
    ide: {
      canReadCode: permissions.capabilities.canReadCode,
      language: ctx.codeLanguage,
      codeStatus: ctx.ideCodeStatus,
      code: ctx.currentCode,
      canReadCustomTest: permissions.capabilities.canReadCustomTest,
      customTestInput: ctx.customTestInput,
      canReadRun: permissions.capabilities.canReadOwnRunResult,
      canReadConsole: permissions.capabilities.canReadOwnConsoleOutput,
      runtime: runtime ? {
        runKind: runtime.runKind,
        status: runtime.status,
        statusLabel: runtime.statusLabel || (runtime.status != null ? formatAcmStatusLabel(runtime.status) : undefined),
        score: runtime.score,
        compilerOutput: runtime.compilerOutput,
        stdout: runtime.stdout,
        stderr: runtime.stderr,
        timeUsed: runtime.timeUsed,
        memoryUsed: runtime.memoryUsed,
      } : undefined,
    },
    submissions: {
      canList: permissions.capabilities.canReadOwnSubmissions,
      canReadCode: permissions.capabilities.canReadOwnSubmissionCode,
      canReadResult: permissions.capabilities.canReadOwnRunResult,
      canReadConsole: permissions.capabilities.canReadOwnConsoleOutput,
      list: async (limit) => {
        const rdocs = await RecordModel.getMulti(input.domainId, {
          uid: input.uid,
          pid: ctx.docId,
          type: { $ne: 'pretest' },
        }).sort({ _id: -1 }).limit(limit).toArray();
        return rdocs.map((rdoc: any) => ({
          id: String(rdoc._id),
          language: String(rdoc.lang || ''),
          statusLabel: formatAcmStatusLabel(rdoc.status),
          score: typeof rdoc.score === 'number' ? rdoc.score : undefined,
          timeMs: rdoc.time != null ? Number(rdoc.time) : undefined,
          memoryKb: rdoc.memory != null ? Number(rdoc.memory) : undefined,
          submittedAt: submittedAt(rdoc),
        }));
      },
      get: async (id) => {
        let rdoc: any;
        try {
          rdoc = await RecordModel.get(new ObjectId(id));
        } catch {
          return null;
        }
        if (!rdoc) return null;
        if (Number(rdoc.uid) !== input.uid) return null;
        if (Number(rdoc.pid) !== Number(ctx.docId)) return null;
        if (String(rdoc.type || '') === 'pretest') return null;
        return {
          id: String(rdoc._id),
          language: String(rdoc.lang || ''),
          statusLabel: formatAcmStatusLabel(rdoc.status),
          score: typeof rdoc.score === 'number' ? rdoc.score : undefined,
          timeMs: rdoc.time != null ? Number(rdoc.time) : undefined,
          memoryKb: rdoc.memory != null ? Number(rdoc.memory) : undefined,
          submittedAt: submittedAt(rdoc),
          compilerOutput: judgeText(rdoc),
          stdout: rdoc.output != null ? String(rdoc.output) : undefined,
          stderr: rdoc.error != null ? String(rdoc.error) : undefined,
          code: rdoc.code != null ? String(rdoc.code) : undefined,
        };
      },
    },
  };
}
