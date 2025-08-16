// ----APPROACH-1

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import z from 'zod';
// Create the server
const server = new Server(
	{
		name: 'cocktail-api-server',
		version: '1.0.0',
	},
	{
		capabilities: {
			tools: {},
		},
	}
);

// Register tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
	return {
		tools: [
			{
				name: 'get_cocktail',
				description: 'Search for cocktail recipes by name',
				inputSchema: {
					type: 'object',
					properties: {
						name: {
							type: 'string',
							description: 'Cocktail name to search for',
						},
					},
					required: ['name'],
				},
			},
		],
	};
});

//--APPROACH-2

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
		try {
			const id = await createUser(params);

			return {
				content: [
					{ type: 'text', text: `User ${id} created successfully` },
				],
			};
		} catch {
			return {
				content: [{ type: 'text', text: 'Failed to save user' }],
			};
		}
	}
);

// APPROACH-3
// Simple tool with parameters
server.registerTool(
	'calculate-bmi',
	{
		title: 'BMI Calculator',
		description: 'Calculate Body Mass Index',
		inputSchema: {
			weightKg: z.number(),
			heightM: z.number(),
		},
	},
	async ({ weightKg, heightM }) => ({
		content: [
			{
				type: 'text',
				text: String(weightKg / (heightM * heightM)),
			},
		],
	})
);

// Async tool with external API call
server.registerTool(
	'fetch-weather',
	{
		title: 'Weather Fetcher',
		description: 'Get weather data for a city',
		inputSchema: { city: z.string() },
	},
	async ({ city }) => {
		const response = await fetch(`https://api.weather.com/${city}`);
		const data = await response.text();
		return {
			content: [{ type: 'text', text: data }],
		};
	}
);
