#### NOTE:- FIX MCP Inspector nOt working for Linux/MacOS

The "server:inspect": "set DANGEROUSLY_OMIT_AUTH=true && npx @modelcontextprotocol/inspector npm run server:dev",script doesn't work on macOS/Linux, so you'll need to run "export DANGEROUSLY_OMIT_AUTH=true" in the terminal, and the environment variable will last until you close out of that terminal session.

# Model Context Protocol (MCP) with TypeScript — Beginner’s Guide

Audience: New users learning MCP by reading and running this project.

Repo files referenced:

-  Server: [src/server.ts](src/server.ts) — entrypoints: [`main`](src/server.ts), utilities: [`createUser`](src/server.ts)
-  Client: [src/client.ts](src/client.ts) — entrypoints/handlers: [`main`](src/client.ts), [`handleQuery`](src/client.ts), [`handleTool`](src/client.ts), [`handleResource`](src/client.ts), [`handlePrompt`](src/client.ts), [`handleServerMessagePrompt`](src/client.ts)
-  Data: [src/data/users.json](src/data/users.json)
-  Scripts: [package.json](package.json)
-  VS Code integration: [.vscode/mcp.json](.vscode/mcp.json)
-  Extra docs: [docsOfficialTS-SDK.md](docsOfficialTS-SDK.md), [notes/jsonRPC.md](notes/jsonRPC.md)

---

## 1) What is MCP?

MCP (Model Context Protocol) standardizes how LLM-powered apps connect to external context and actions. It separates “how the LLM thinks” from “where data comes from and what actions it can take.”

-  Resources: Read-only data the LLM can load into context.(Mostly Used)
-  Tools: Actions the LLM can execute (like calling functions or APIs).(Mostly Used)
-  Prompts: Reusable prompt templates served by the server. (Not mUch used)
-  Sampling: The server can ask a capable client to generate model output (LLM completion) on its behalf.(Not Much Used)

MCP uses JSON-RPC under the hood. For a friendly intro, see [notes/jsonRPC.md](notes/jsonRPC.md).

---

## 2) Architecture Overview

Roles:

-  MCP Host: The runtime that hosts the LLM and integrates MCP (e.g., an IDE (`Github Copiot, Claude Chat App`), agent runtime, or CLI app ( `Wrangler`, `@inquirer/prompts`).
-  MCP Client: Connects to a server, lists/uses its tools/resources/prompts, and may provide “sampling.”
   -  In this project: [src/client.ts](src/client.ts)
-  MCP Server: Exposes resources, tools, prompts, and can request sampling from the client.
   -  In this project: [src/server.ts](src/server.ts)

Transports (how client/server talk):

-  stdio (local, simplest): Used here via Stdio transports for quick local dev.
-  Streamable HTTP (modern remote transport): For web/remote deployments (see examples in [docsOfficialTS-SDK.md](docsOfficialTS-SDK.md)).
-  SSE (legacy): Kept for backwards compatibility; new projects should prefer Streamable HTTP.

High-level flow:

-  Client connects to Server over a transport.
-  Client lists server capabilities (tools/resources/prompts).
-  Client calls tools, reads resources, or renders prompts.
-  Server can request Sampling from the client when it needs LLM output.

---

## 3) Core Concepts Mapped to This Project

-  Resources
   -  “users” — returns all users
   -  “user-details” — returns one user by id
   -  See [src/server.ts](src/server.ts)
-  Tools
   -  “create-user” — writes a user into JSON “DB”
   -  “create-random-user” — uses Sampling to generate a fake user, then saves it
   -  See [src/server.ts](src/server.ts)
-  Prompts
   -  “gene-fake-user” — returns a message asking the model to generate a fake user by name
   -  See [src/server.ts](src/server.ts)
-  Sampling
   -  The server issues “sampling/createMessage” to the client, and the client fulfills it with Gemini
   -  Server side: [src/server.ts](src/server.ts)
   -  Client side handler: [`handleServerMessagePrompt`](src/client.ts) and registration in [`main`](src/client.ts)

---

## 4) High-Level Server Walkthrough

File: [src/server.ts](src/server.ts)

Steps:

1. Create server with metadata and capabilities.
2. Register Resources (“users”, “user-details”).
3. Register Tools (“create-user”, “create-random-user”).
4. Register Prompt (“gene-fake-user”).
5. Connect over stdio.
6. Persist via [`createUser`](src/server.ts).

````ts
// ...existing code...
// 1) Server setup
const server = new McpServer(
	{ name: 'test', version: '1.0.0' },
	{ capabilities: { resources: {}, tools: {}, prompts: {} } }
);

// 2) Resources (read-only context)
server.resource(
	'users',
	'users://all',
	{
		/* metadata */
	},
	async (uri) => {
		const users = await import('./data/users.json', {
			with: { type: 'json' },
		}).then((m) => m.default);
		return {
			contents: [
				{
					uri: uri.href,
					text: JSON.stringify(users),
					mimeType: 'application/json',
				},
			],
		};
	}
);

server.resource(
	'user-details',
	new ResourceTemplate('users://{userId}/profile', { list: undefined }),
	{
		/* metadata */
	},
	async (uri, { userId }) => {
		const users = await import('./data/users.json', {
			with: { type: 'json' },
		}).then((m) => m.default);
		const user = users.find((u) => u.id === parseInt(userId as string));
		return {
			contents: [
				{
					uri: uri.href,
					text: JSON.stringify(user ?? { error: 'User not found' }),
					mimeType: 'application/json',
				},
			],
		};
	}
);

// 3) Tool (side-effectful action)
server.tool(
	'create-user',
	'Create a new user in the database',
	{
		name: z.string(),
		email: z.string(),
		address: z.string(),
		phone: z.string(),
	},
	{
		title: 'Create User',
		readOnlyHint: false,
		destructiveHint: false,
		idempotentHint: false,
		openWorldHint: true,
	},
	async (params) => {
		const id = await createUser(params);
		return {
			content: [{ type: 'text', text: `User ${id} created successfully` }],
		};
	}
);

// 4) Prompt (templated conversation)
server.prompt(
	'gene-fake-user',
	'Generate a fake user based on a given name',
	{ name: z.string() },
	({ name }) => ({
		messages: [
			{
				role: 'user',
				content: {
					type: 'text',
					text: `Generate a fake user for ${name}...`,
				},
			},
		],
	})
);

// 5) Sampling (server asks client for model completion)
server.tool(
	'create-random-user',
	'Create a random user with fake data',
	{
		title: 'Create Random User',
		readOnlyHint: false,
		destructiveHint: false,
		idempotentHint: false,
		openWorldHint: true,
	},
	async () => {
		const res = await server.server.request(
			{
				method: 'sampling/createMessage',
				params: {
					messages: [
						{
							role: 'user',
							content: {
								type: 'text',
								text: 'Generate fake user as pure JSON',
							},
						},
					],
					maxTokens: 1024,
				},
			},
			CreateMessageResultSchema
		);

		const text = res.content.type === 'text' ? res.content.text : '';
		const parsed = JSON.parse(
			text
				.replace(/^```json/, '')
				.replace(/```$/, '')
				.trim()
		);
		const id = await createUser(parsed);
		return {
			content: [{ type: 'text', text: `User ${id} created successfully` }],
		};
	}
);

// 6) Transport (stdio)
async function main() {
	const transport = new StdioServerTransport();
	await server.connect(transport);
}
main();
// ...existing code...
````

Persistence helper:

-  [`createUser`](src/server.ts) reads [src/data/users.json](src/data/users.json), pushes a new object with incremental id, and writes back.

---

## 5) High-Level Client Walkthrough

File: [src/client.ts](src/client.ts)

What it does:

-  Connects to server via Stdio.
-  Lists tools/resources/prompts for the interactive menu.
-  Implements Sampling handler so the server can request LLM output.
-  Wraps everything in a simple CLI menu.

Key functions:

-  Entrypoint: [`main`](src/client.ts)
-  Query with tool calling: [`handleQuery`](src/client.ts)
-  Run a tool: [`handleTool`](src/client.ts)
-  Read a resource: [`handleResource`](src/client.ts)
-  Get a prompt: [`handlePrompt`](src/client.ts)
-  Fulfill server sampling requests: [`handleServerMessagePrompt`](src/client.ts)

```ts
// ...existing code...
// Connect and declare sampling capability
const mcp = new Client(
	{ name: 'text-client-video', version: '1.0.0' },
	{ capabilities: { sampling: {} } }
);
const transport = new StdioClientTransport({
	command: 'node',
	args: ['build/server.js'],
	stderr: 'ignore',
});

await mcp.connect(transport);

// Sampling handler: server asks, client calls Gemini and returns text
mcp.setRequestHandler(CreateMessageRequestSchema, async (request) => {
	const texts: string[] = [];
	for (const msg of request.params.messages) {
		const t = await handleServerMessagePrompt(msg); // prints + optionally runs prompt via Gemini
		if (t) texts.push(t);
	}
	return {
		role: 'user',
		model: 'gemini-2.0-flash',
		stopReason: 'endTurn',
		content: { type: 'text', text: texts.join('\n') },
	};
});

// Interactive loop (Tools / Resources / Prompts / Query)
console.log('You are connected!');
while (true) {
	/* menu → calls handleTool / handleResource / handlePrompt / handleQuery */
}
// ...existing code...
```

---

## 6) Running This Project

Prereqs: Node.js 18+.

Install:

```sh
npm install
```

Dev server (TypeScript, tsx):

```sh
npm run server:dev
```

Dev client (interactive CLI):

```sh
npm run client:dev
```

Build (outputs to build/):

```sh
npm run server:build
```

VS Code MCP Inspector:

-  Config: [.vscode/mcp.json](.vscode/mcp.json)
-  Linux/macOS note: see [guide.md](guide.md) — export env var before running inspector.

---

## 7) Try These Scenarios

-  List all users (Resource)
   -  Menu → “Resources” → select “users” → prints contents of [src/data/users.json](src/data/users.json)
-  Get one user (Resource Template)
   -  “Resources” → “user-details” → enter userId → prints that user or error
-  Create a user (Tool)
   -  “Tools” → “create-user” → enter name/email/address/phone → saved via [`createUser`](src/server.ts)
-  Generate-and-create user (Sampling + Tool)
   -  “Tools” → “create-random-user”
   -  Server triggers Sampling; Client uses Gemini to produce JSON; server saves it
-  Use a prompt
   -  “Prompts” → “gene-fake-user” → enter a name → see the suggested prompt, optionally run it locally through Gemini

---

## 8) Transport Options (Beyond stdio)

-  Streamable HTTP (recommended for remote): See detailed, production-ready examples in [docsOfficialTS-SDK.md](docsOfficialTS-SDK.md).
-  SSE (legacy): Backwards-compat layer, also described in [docsOfficialTS-SDK.md](docsOfficialTS-SDK.md).

Tip: Keep stdio for local dev; switch to Streamable HTTP for services or browsers.

---

## 9) Troubleshooting

-  MCP Inspector on Linux/macOS:
   -  See [guide.md](guide.md) for the DANGEROUSLY_OMIT_AUTH env var note.
-  Build vs tsx:
   -  The client uses `node build/server.js` as the command for stdio. If running without build, ensure your server is compiled or point the client to tsx-based server command.
-  JSON parse errors in Sampling:
   -  The server strips ```json fences and then JSON.parse’s. If your model returns extra text, the parse will fail—try refining the prompt or add more robust JSON extraction.

---

## 10) Appendix

-  MCP SDK notes and extended examples: [docsOfficialTS-SDK.md](docsOfficialTS-SDK.md)
-  JSON-RPC essentials for MCP: [notes/jsonRPC.md](notes/jsonRPC.md)
