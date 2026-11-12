const AGENT_MODE_KEY = 'fishoj.assistant.agentMode';

declare const UiContext: {
  aiAssistant?: {
    agentEnabled?: boolean;
  };
};

export function isAgentAssistantEnabled(): boolean {
  try {
    return UiContext.aiAssistant?.agentEnabled === true;
  } catch {
    return false;
  }
}

export function isAssistantAgentModeSelected(): boolean {
  try {
    return window.localStorage.getItem(AGENT_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAssistantAgentModeSelected(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.setItem(AGENT_MODE_KEY, '1');
    else window.localStorage.removeItem(AGENT_MODE_KEY);
  } catch {
    /* ignore */
  }
}
