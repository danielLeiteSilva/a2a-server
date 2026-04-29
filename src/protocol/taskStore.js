import { randomUUID } from 'crypto';
import { TaskState } from './types.js';

// In-memory task store — swap for Redis/DB in production
export class TaskStore {
  #tasks = new Map();

  create(sessionId, initialMessage) {
    const task = {
      id: randomUUID(),
      sessionId: sessionId ?? randomUUID(),
      status: { state: TaskState.SUBMITTED, timestamp: new Date().toISOString() },
      history: [initialMessage],
      artifacts: [],
    };
    this.#tasks.set(task.id, task);
    return task;
  }

  get(taskId) {
    return this.#tasks.get(taskId) ?? null;
  }

  update(taskId, patch) {
    const task = this.#tasks.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    Object.assign(task, patch);
    task.status.timestamp = new Date().toISOString();
    return task;
  }

  setState(taskId, state, message) {
    const task = this.#tasks.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    task.status = { state, timestamp: new Date().toISOString(), message };
    if (message) task.history.push(message);
    return task;
  }

  addArtifact(taskId, artifact) {
    const task = this.#tasks.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    task.artifacts.push({ ...artifact, index: task.artifacts.length });
    return task;
  }

  all() {
    return [...this.#tasks.values()];
  }
}
