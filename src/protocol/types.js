// A2A Protocol core types — based on Google's Agent-to-Agent spec

export const TaskState = {
  SUBMITTED: 'submitted',
  WORKING: 'working',
  INPUT_REQUIRED: 'input-required',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELED: 'canceled',
};

export const MessageRole = {
  USER: 'user',
  AGENT: 'agent',
};

export const PartType = {
  TEXT: 'text',
  DATA: 'data',
  FILE: 'file',
};

// Build a text part
export function textPart(text) {
  return { type: PartType.TEXT, text };
}

// Build a data part (structured JSON payload)
export function dataPart(data) {
  return { type: PartType.DATA, data };
}

// Build a user message
export function userMessage(parts) {
  return { role: MessageRole.USER, parts: Array.isArray(parts) ? parts : [parts] };
}

// Build an agent message
export function agentMessage(parts) {
  return { role: MessageRole.AGENT, parts: Array.isArray(parts) ? parts : [parts] };
}

// Build an AgentCard — the identity document every A2A agent exposes at /.well-known/agent.json
export function buildAgentCard({ name, description, url, version = '1.0.0', skills = [], capabilities = {} }) {
  return {
    name,
    description,
    url,
    version,
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: true,
      ...capabilities,
    },
    skills,
  };
}
