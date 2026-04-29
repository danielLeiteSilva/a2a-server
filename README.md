# A2A Server — Agent-to-Agent Protocol em Node.js

Implementação do protocolo **A2A (Agent-to-Agent)** da Google, com um servidor orquestrador e dois agentes especializados de exemplo.

---

## O que é A2A?

A2A é um protocolo aberto proposto pela Google que define como agentes de IA se **descobrem**, se **comunicam** e **delegam tarefas** entre si — independentemente de linguagem, framework ou provedor de IA.

A ideia central: cada agente é um servidor HTTP autônomo. Qualquer outro agente pode chamar esse servidor seguindo o contrato do protocolo.

---

## Arquitetura

```
Cliente (demo.js)
      │  POST /tasks/send  {"message": ...}
      ▼
┌─────────────────────────┐
│  Orchestrator Agent      │  :3000
│  (server.js)            │
│  - descobre sub-agentes │
│  - detecta intenção     │
│  - delega tarefa        │
└────────┬────────────────┘
         │ delega via POST /tasks/send
    ┌────┴──────┐
    │           │
    ▼           ▼
┌────────┐  ┌─────────┐
│Calc    │  │Weather  │
│Agent   │  │Agent    │
│:3001   │  │:3002    │
└────────┘  └─────────┘
```

---

## Conceitos do Protocolo

### AgentCard
Todo agente publica sua identidade em `GET /.well-known/agent.json`. É o "cartão de visita" que outros agentes lêem para descobrir capacidades antes de chamar.

```json
{
  "name": "Calculator Agent",
  "description": "Evaluates arithmetic expressions safely.",
  "url": "http://localhost:3001",
  "version": "1.0.0",
  "capabilities": { "streaming": false },
  "skills": [{ "id": "calculate", "name": "Calculate" }]
}
```

### Task (Tarefa)
Unidade de trabalho assíncrona. Criada com `POST /tasks/send` e consultada com `GET /tasks/:id`.

**Ciclo de vida de uma Task:**

```
submitted → working → completed
                    ↘ failed
                    ↘ input-required   (agente precisa de mais info)
                    ↘ canceled
```

### Message e Parts
Toda comunicação é estruturada em mensagens com partes tipadas:

```js
{
  role: 'user' | 'agent',
  parts: [
    { type: 'text', text: '...' },          // texto livre
    { type: 'data', data: { ... } },        // JSON estruturado
    { type: 'file', file: { ... } }         // arquivo binário
  ]
}
```

### Artifacts
Resultados produzidos por um agente (além da mensagem de resposta). Útil para retornar dados estruturados que o chamador pode processar programaticamente.

---

## Endpoints do Protocolo

| Método | Caminho | Descrição |
|--------|---------|-----------|
| `GET`  | `/.well-known/agent.json` | Retorna o AgentCard (descoberta) |
| `POST` | `/tasks/send` | Cria e executa uma tarefa (async) |
| `GET`  | `/tasks/:taskId` | Consulta estado e artefatos de uma tarefa |
| `POST` | `/tasks/:taskId/cancel` | Cancela uma tarefa em execução |
| `POST` | `/tasks/sendSubscribe` | Cria tarefa com resposta em SSE (streaming) |

---

## Estrutura do Projeto

```
a2a-server/
├── src/
│   ├── server.js                  # Agente Orquestrador (:3000)
│   ├── protocol/
│   │   ├── types.js               # Tipos e builders do protocolo A2A
│   │   ├── taskStore.js           # Store de tarefas em memória
│   │   └── router.js              # Roteador HTTP A2A reutilizável
│   ├── agents/
│   │   ├── calculatorAgent.js     # Agente calculadora (:3001)
│   │   └── weatherAgent.js        # Agente clima (:3002)
│   └── client/
│       └── demo.js                # Cliente de demonstração
├── .env.example
├── package.json
└── README.md
```

---

## Como rodar

### 1. Instalar dependências

```bash
npm install
```

### 2. Configurar variáveis de ambiente

```bash
cp .env.example .env
```

### 3. Iniciar os agentes (em terminais separados)

```bash
# Terminal 1 — Agente Calculadora
npm run agent:calculator

# Terminal 2 — Agente Clima
npm run agent:weather

# Terminal 3 — Orquestrador
npm start
```

### 4. Rodar o cliente de demonstração

```bash
npm run client:demo
```

**Saída esperada:**

```
Connected to: Orchestrator Agent — Routes requests to the right specialized sub-agent

>>> Sending: "12 * 7 + 3"
    Task created: abc-123 (state: submitted)
    State: completed
    Reply: 12 * 7 + 3 = 87

>>> Sending: "What is the weather in Tokyo?"
    State: completed
    Reply: Weather in Tokyo: Clear, 18°C, humidity 55%.
```

---

## Fluxo detalhado de uma requisição

```
1. Cliente → POST /tasks/send  ao Orquestrador
2. Orquestrador cria Task (state: submitted)
3. Orquestrador detecta intenção (calc ou weather)
4. Orquestrador → GET /.well-known/agent.json  no sub-agente (descoberta)
5. Orquestrador → POST /tasks/send  ao sub-agente
6. Sub-agente cria Task interna e processa
7. Sub-agente atualiza Task para completed + adiciona Artifact
8. Orquestrador faz polling: GET /tasks/:id  no sub-agente
9. Orquestrador espelha resultado na sua própria Task
10. Cliente faz polling: GET /tasks/:id  no Orquestrador → recebe resposta final
```

---

## Criando seu próprio agente

Use `createA2ARouter` para expor qualquer lógica como um agente A2A:

```js
import express from 'express';
import { createA2ARouter } from './src/protocol/router.js';
import { buildAgentCard, agentMessage, textPart, TaskState } from './src/protocol/types.js';

const agentCard = buildAgentCard({
  name: 'Meu Agente',
  description: 'Faz algo útil.',
  url: 'http://localhost:3099',
  skills: [{ id: 'skill1', name: 'Minha Skill' }],
});

async function handler(task, store) {
  // leia a mensagem do usuário
  const text = task.history.at(-1).parts[0].text;

  // processe e responda
  store.setState(task.id, TaskState.COMPLETED,
    agentMessage(textPart(`Você disse: ${text}`)));
}

const app = express();
app.use(express.json());
app.use(createA2ARouter(agentCard, handler));
app.listen(3099);
```

---

## Próximos passos

- **LLM routing**: substituir a detecção de intenção por uma chamada ao Claude/GPT para roteamento inteligente
- **Streaming real**: implementar `sendSubscribe` com SSE nos sub-agentes
- **Autenticação**: adicionar JWT entre agentes para comunicação segura
- **Registry**: criar um serviço de descoberta central de AgentCards
- **Persistência**: trocar o `TaskStore` em memória por Redis ou banco de dados
