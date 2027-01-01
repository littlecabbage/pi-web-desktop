function makeInner(sessionId, overrides) {
  return {
    sessionId,
    sessionFile: undefined,
    isStreaming: false,
    isCompacting: false,
    isBashRunning: false,
    autoCompactionEnabled: true,
    autoRetryEnabled: true,
    model: undefined,
    modelRuntime: {
      getModel: () => undefined,
      refresh: async () => {},
    },
    sessionManager: { getCwd: () => process.cwd(), getEntries: () => [] },
    settingsManager: { setProjectTrusted: () => {}, getDefaultTools: () => undefined },
    agent: { state: {} },
    extensionRunner: {
      getRegisteredCommands: () => [],
      setUIContext: () => {},
      emit: async () => {},
    },
    promptTemplates: [],
    resourceLoader: { getSkills: () => ({ skills: [] }) },
    subscribe: () => () => {},
    getContextUsage: () => null,
    getSteeringMessages: () => [],
    getFollowUpMessages: () => [],
    getActiveToolNames: () => ["read", "bash", "edit", "write"],
    getAllTools: () => [],
    setActiveToolsByName: () => {},
    pendingMessageCount: 0,
    dispose: () => {},
    reload: async () => {},
    ...overrides,
  };
}

export function createExtensionContext(AgentSessionWrapper, sessionId, overrides = {}) {
  const events = [];
  const wrapper = new AgentSessionWrapper(makeInner(sessionId, overrides));
  wrapper.onEvent((event) => events.push(event));
  const context = wrapper.ui.createExtensionUiContext();
  return { context, events, wrapper };
}
