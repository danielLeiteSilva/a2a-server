import { Router } from 'express';
import { TaskState, agentMessage, textPart } from './types.js';
import { TaskStore } from './taskStore.js';

// Creates a standard A2A protocol router for any agent handler.
// agentHandler: async (task, store) => void  — mutates task via store
export function createA2ARouter(agentCard, agentHandler) {
  const router = Router();
  const store = new TaskStore();

  // Agent discovery endpoint — clients fetch this first
  router.get('/.well-known/agent.json', (_req, res) => {
    res.json(agentCard);
  });

  // tasks/send — create a new task and run the agent
  router.post('/tasks/send', async (req, res) => {
    const { sessionId, message } = req.body ?? {};
    if (!message) return res.status(400).json(jsonRpcError(-32602, 'message is required'));

    const task = store.create(sessionId, message);
    store.setState(task.id, TaskState.WORKING);

    // Run handler asynchronously so we can return task id immediately
    agentHandler(task, store).catch((err) => {
      store.setState(task.id, TaskState.FAILED, agentMessage(textPart(`Error: ${err.message}`)));
    });

    res.json(jsonRpcResult({ id: task.id, sessionId: task.sessionId, status: task.status }));
  });

  // tasks/get — poll task state and artifacts
  router.get('/tasks/:taskId', (req, res) => {
    const task = store.get(req.params.taskId);
    if (!task) return res.status(404).json(jsonRpcError(-32001, 'Task not found'));
    res.json(jsonRpcResult(task));
  });

  // tasks/cancel — cancel a running task
  router.post('/tasks/:taskId/cancel', (req, res) => {
    const task = store.get(req.params.taskId);
    if (!task) return res.status(404).json(jsonRpcError(-32001, 'Task not found'));
    if (task.status.state === TaskState.COMPLETED || task.status.state === TaskState.FAILED) {
      return res.status(400).json(jsonRpcError(-32600, 'Task already finished'));
    }
    store.setState(task.id, TaskState.CANCELED);
    res.json(jsonRpcResult({ canceled: true }));
  });

  // tasks/sendSubscribe — SSE streaming (basic implementation)
  router.post('/tasks/sendSubscribe', async (req, res) => {
    const { sessionId, message } = req.body ?? {};
    if (!message) return res.status(400).json(jsonRpcError(-32602, 'message is required'));

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    const task = store.create(sessionId, message);
    store.setState(task.id, TaskState.WORKING);
    send('status', { id: task.id, status: task.status });

    try {
      await agentHandler(task, store, send);
      send('status', { id: task.id, status: store.get(task.id).status });
    } catch (err) {
      store.setState(task.id, TaskState.FAILED);
      send('error', { message: err.message });
    }

    res.end();
  });

  return router;
}

function jsonRpcResult(result) {
  return { jsonrpc: '2.0', id: 1, result };
}

function jsonRpcError(code, message) {
  return { jsonrpc: '2.0', id: 1, error: { code, message } };
}
