# Shop Lab — Contexto do Projeto

> Documento de referência para todos os chats deste projeto. Descreve o objetivo, a stack, a estrutura, as convenções e as decisões já tomadas. **Antes de sugerir qualquer mudança, siga o que está aqui.**

---

## 1. Objetivo

Projeto **de estudo**, roda **apenas localmente**, para aprender na prática três conceitos:

| Conceito              | Ferramenta                          | Onde aparece                                                          |
| --------------------- | ----------------------------------- | --------------------------------------------------------------------- |
| **Cache**             | Redis                               | Leitura de produtos (cache-aside com TTL + invalidação)               |
| **Fila / mensageria** | RabbitMQ                            | Processamento assíncrono de pedidos (API publica, worker consome)     |
| **Observabilidade**   | OpenTelemetry + Grafana (otel-lgtm) | Traces, métricas e logs de web → api → redis/postgres → fila → worker |

Domínio: **mini e-commerce** com produtos, pedidos e usuários.

O foco é **didático**: código claro, fácil de ler e de alterar. Não é um sistema de produção.

---

## 2. Princípios (importantes)

- **Simplicidade acima de tudo.** Nada de Clean Architecture, DDD, hexagonal, repositories, use cases, adapters ou injeção de dependência.
- **Organização por feature**, não por camada técnica.
- **Sem autenticação.** O "usuário atual" é escolhido num seletor no frontend e enviado no header `x-user-id`.
- **Sem abstrações prematuras.** Se algo é usado em um lugar só, fica nesse lugar.
- Todo código novo deve ser **observável** (aparecer no trace) quando fizer sentido.
- Ao sugerir código, **explique o conceito** de cache, fila ou observabilidade envolvido, porque o objetivo é aprender.

---

## 3. Stack

| Camada          | Tecnologia                                                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo        | **pnpm workspaces + Turborepo**                                                                                                   |
| Linguagem       | TypeScript em tudo                                                                                                                |
| Frontend        | **Next.js** (App Router, `src/`, Tailwind, Server Components + Server Actions)                                                    |
| Backend HTTP    | **Node.js + Fastify**                                                                                                             |
| Worker          | Node.js (processo separado, consumidor do RabbitMQ)                                                                               |
| Banco           | **PostgreSQL 17**                                                                                                                 |
| ORM             | **Drizzle ORM** com driver `pg` (escolhido porque a auto-instrumentação do OTel captura as queries do `pg`)                       |
| Cache           | **Redis 7** via `ioredis`                                                                                                         |
| Fila            | **RabbitMQ 4** (imagem `management`) via `amqplib`                                                                                |
| Validação       | **Zod** (schemas compartilhados)                                                                                                  |
| Observabilidade | **OpenTelemetry** NodeSDK + auto-instrumentations → **grafana/otel-lgtm** (Collector + Tempo + Prometheus/Mimir + Loki + Grafana) |
| OTel no Next    | `instrumentation.ts` com `@vercel/otel`                                                                                           |
| Dev runner      | `tsx watch`                                                                                                                       |

---

## 4. Estrutura do monorepo

```
shop-lab/
├── apps/
│   ├── web/                 # Next.js
│   ├── api/                 # Fastify (HTTP)
│   └── worker/              # Consumidor RabbitMQ
├── packages/
│   ├── shared/              # @shop/shared — schemas Zod, tipos, enums, nomes de filas
│   ├── db/                  # @shop/db — schema Drizzle, client, migrations, seed
│   ├── telemetry/           # @shop/telemetry — startTelemetry(serviceName)
│   └── tsconfig/            # @shop/tsconfig — tsconfig base
├── docker-compose.yml
├── turbo.json
├── pnpm-workspace.yaml
└── package.json
```

### Pacotes internos

- Nomes no escopo `@shop/*`, referenciados com `"workspace:*"`.
- O `exports` dos pacotes aponta direto para `./src/index.ts`, **sem etapa de build** em dev. O `tsx` e o Next (`transpilePackages`) compilam na hora.

### `@shop/shared`

- Schemas Zod (`productSchema`, `createProductSchema`, `createOrderSchema`, …) e os tipos inferidos (`z.infer`).
- Enums: `Role = 'customer' | 'admin'`, `OrderStatus = 'pending' | 'processing' | 'completed' | 'failed'`.
- Constantes de mensageria: `QUEUES = { ORDER_CREATED: 'order.created' }` (e DLQ correspondente).
- É usado pelo front, pela API e pelo worker. **Não pode depender de nada de Node** (precisa rodar no browser).

### `@shop/db`

- `schema.ts` (Drizzle), `client.ts` (pool `pg` + `drizzle()`), `migrations/`, `seed.ts`.
- Scripts: `db:generate`, `db:migrate`, `db:seed`.

### `@shop/telemetry`

- Exporta `startTelemetry(serviceName: string)`, que configura o NodeSDK com:
  - auto-instrumentations: `http`, `fastify`, `pg`, `ioredis`, `amqplib`
  - exportador OTLP para `OTEL_EXPORTER_OTLP_ENDPOINT`
- Usado por `apps/api` e `apps/worker` através de `src/instrumentation.ts`.

---

## 5. Backend: `apps/api`

```
apps/api/src/
├── instrumentation.ts       # startTelemetry('api'); carregado ANTES de tudo
├── server.ts                # cria Fastify, registra plugins e rotas, listen
├── lib/
│   ├── redis.ts             # client ioredis + helper getOrSet(key, ttl, fn)
│   └── rabbit.ts            # conexão, canal, assertQueue, publish()
├── plugins/
│   └── current-user.ts      # lê x-user-id → request.user (ou 401/403 quando exigido)
└── modules/
    ├── products/
    │   ├── products.routes.ts
    │   └── products.service.ts
    ├── orders/
    │   ├── orders.routes.ts
    │   └── orders.service.ts
    └── users/
        └── users.routes.ts
```

### Regras

- **`*.routes.ts`**: define as rotas, valida a entrada com o Zod do `@shop/shared`, chama o service e devolve a resposta. Não contém regra de negócio.
- **`*.service.ts`**: regra de negócio. Usa o **Drizzle direto**, o Redis (`lib/redis`) e o RabbitMQ (`lib/rabbit`). Sem camada de repository.
- Permissões: rotas de admin checam `request.user.role === 'admin'`.
- Script de dev (o OTel **precisa** carregar antes do Fastify):
  ```json
  "dev": "tsx watch --import ./src/instrumentation.ts src/server.ts"
  ```

### Endpoints (planejados)

| Método | Rota            | Quem                                    | Observação                                               |
| ------ | --------------- | --------------------------------------- | -------------------------------------------------------- |
| GET    | `/users`        | todos                                   | lista para o seletor do front                            |
| GET    | `/products`     | todos                                   |                                                          |
| GET    | `/products/:id` | todos                                   | **cache-aside** no Redis                                 |
| POST   | `/products`     | admin                                   |                                                          |
| PUT    | `/products/:id` | admin                                   | **invalida** o cache do produto                          |
| DELETE | `/products/:id` | admin                                   | **invalida** o cache                                     |
| POST   | `/orders`       | customer                                | salva com status `pending` + **publica** `order.created` |
| GET    | `/orders`       | customer: só os próprios / admin: todos |                                                          |
| GET    | `/orders/:id`   | dono ou admin                           |                                                          |

---

## 6. Worker: `apps/worker`

```
apps/worker/src/
├── instrumentation.ts       # startTelemetry('worker')
├── index.ts                 # conecta no RabbitMQ, registra consumers
└── handlers/
    └── process-order.ts     # pending → processing → completed | failed
```

- Consome `order.created`.
- Simula trabalho (delay) e **falhas aleatórias**, para estudar retry e dead-letter.
- `ack` no sucesso; `nack` / reenvio com contador de tentativas; após N tentativas vai para a **DLQ**.
- O contexto do trace chega pelos headers da mensagem (a instrumentação do `amqplib` cuida disso), então o processamento aparece **no mesmo trace** da requisição `POST /orders`.

---

## 7. Frontend: `apps/web`

```
apps/web/src/
├── instrumentation.ts       # @vercel/otel, serviceName 'web'
├── app/
│   ├── layout.tsx           # header com seletor "Usar como: <usuário>"
│   ├── page.tsx             # lista de produtos
│   ├── products/[id]/page.tsx
│   ├── orders/page.tsx      # meus pedidos (polling para ver o status mudar)
│   └── admin/
│       ├── products/page.tsx
│       └── orders/page.tsx
├── components/
└── lib/
    └── api.ts               # wrapper de fetch; injeta x-user-id a partir do cookie
```

### Regras

- **Server Components** para buscar dados e **Server Actions** para formulários e mutações.
- Sem React Query, Redux, Zustand etc.
- O usuário selecionado fica num **cookie** (`userId`); `lib/api.ts` lê o cookie e envia o `x-user-id`.
- `next.config` com `transpilePackages: ['@shop/shared']`.

---

## 8. Modelo de dados

```
users
  id            serial pk
  name          text
  email         text unique
  role          enum('customer','admin')

products
  id            serial pk
  name          text
  description   text
  price_cents   integer
  stock         integer
  updated_at    timestamp

orders
  id            serial pk
  user_id       fk → users.id
  status        enum('pending','processing','completed','failed')
  total_cents   integer
  created_at    timestamp

order_items
  id                serial pk
  order_id          fk → orders.id
  product_id        fk → products.id
  quantity          integer
  unit_price_cents  integer
```

- Valores monetários sempre em **centavos (integer)**.
- **Seed:** `Ana` (customer), `Carlos` (admin) e alguns produtos.

---

## 9. Infraestrutura (docker-compose)

| Serviço   | Imagem                  | Portas no host                                              |
| --------- | ----------------------- | ----------------------------------------------------------- |
| postgres  | `postgres:17`           | 5432                                                        |
| redis     | `redis:7`               | 6379                                                        |
| rabbitmq  | `rabbitmq:4-management` | 5672 (AMQP), 15672 (painel)                                 |
| otel-lgtm | `grafana/otel-lgtm`     | **3001→3000** (Grafana), 4317 (OTLP gRPC), 4318 (OTLP HTTP) |

O docker-compose sobe **só a infraestrutura**. Os apps rodam no host via `pnpm dev`.

### Portas dos apps

| App         | URL                                  |
| ----------- | ------------------------------------ |
| web         | http://localhost:3000                |
| api         | http://localhost:8080                |
| Grafana     | http://localhost:3001                |
| RabbitMQ UI | http://localhost:15672 (guest/guest) |

### Variáveis de ambiente (dev local)

```
DATABASE_URL=postgres://app:app@localhost:5432/shop
REDIS_URL=redis://localhost:6379
RABBITMQ_URL=amqp://guest:guest@localhost:5672
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
OTEL_SERVICE_NAME=api | worker | web
API_URL=http://localhost:8080        # usado pelo web
```

---

## 10. Scripts

### Raiz

```bash
pnpm infra:up      # docker compose up -d
pnpm db:migrate
pnpm db:seed
pnpm dev           # turbo dev → web, api e worker em paralelo
pnpm build
```

### `turbo.json` (tasks)

`build` (dependsOn `^build`), `dev` (persistent, sem cache), `lint`, `typecheck`, `db:migrate` e `db:seed` (sem cache).

---

## 11. Conceitos a praticar (roteiro)

1. **Base**: CRUD de produtos e criação/listagem de pedidos funcionando com Postgres.
2. **Cache (Redis)**
   - cache-aside em `GET /products/:id` com TTL
   - invalidação em `PUT`/`DELETE`
   - comparar a latência com e sem cache no trace
   - métrica de cache hit/miss
3. **Fila (RabbitMQ)**
   - publicar `order.created` no `POST /orders`
   - worker processa e atualiza o status
   - retry com limite de tentativas, dead-letter queue
   - concorrência / `prefetch`
4. **Observabilidade (OpenTelemetry)**
   - trace ponta a ponta: web → api → redis/pg → rabbitmq → worker
   - spans manuais em trechos de negócio (ex.: `calculate-order-total`)
   - métricas próprias: cache hit rate, pedidos processados/falhos, tempo de processamento
   - logs correlacionados com `trace_id`
   - dashboards no Grafana
5. **Bônus**: teste de carga com `k6` olhando os dashboards.

---

## 12. Como o Claude deve ajudar neste projeto

- Respeitar a estrutura e as convenções acima. **Não propor** camadas extras, padrões corporativos nem bibliotecas novas sem necessidade clara. Se sugerir uma lib, justificar.
- Código em **TypeScript**, compatível com a stack listada.
- Novos endpoints: rota em `*.routes.ts`, lógica em `*.service.ts`, schema em `@shop/shared`.
- Novas tabelas: em `@shop/db/schema.ts`, com migration gerada pelo drizzle-kit.
- Novas filas ou nomes de eventos: em `QUEUES` do `@shop/shared`.
- Sempre considerar o impacto em **cache** (precisa invalidar?) e em **observabilidade** (vai aparecer no trace? precisa de span ou métrica?).
- Explicar o "porquê" dos conceitos, já que o objetivo é aprendizado.
- Se o código real do repositório divergir deste documento, **o código vence**: pergunte ou atualize o documento.
