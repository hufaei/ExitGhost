// stdio MCP server. Stdout carries protocol messages only; anything else goes to stderr.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type { Result } from '../../src/sim/grid';
import { consultOracle, listScenes, runScenario } from './handlers';

const input = {
  scene: z.string().optional().describe('Scene id from list_scenes. Defaults to the first scene.'),
  n: z.union([z.literal(200), z.literal(300), z.literal(400)]).optional().describe('Number of ghosts. Defaults to the scene default.'),
  seed: z.number().int().min(0).max(4294967295).optional().describe('Seed. Defaults to 1.'),
  edits: z
    .object({
      added: z.array(z.number().int()).optional().describe('Cell indices (y * width + x) to turn into walls.'),
      removed: z.array(z.number().int()).optional().describe('Partition cell indices to erase.'),
      exitWidths: z.record(z.string(), z.number().int()).optional().describe('Exit id to width in cells (0.5 m each).'),
    })
    .optional(),
  share: z.string().optional().describe('A share string from a previous result or the app URL hash. Overrides the other fields.'),
};

const asText = (r: Result<unknown>) =>
  r.ok
    ? { content: [{ type: 'text' as const, text: JSON.stringify(r.value, null, 2) }] }
    : { isError: true, content: [{ type: 'text' as const, text: r.error }] };

const server = new McpServer({ name: 'exitghost', version: '0.1.0' });

server.registerTool(
  'list_scenes',
  { description: 'List the venues, their exits and how many erasable walls each has.' },
  async () => ({ content: [{ type: 'text' as const, text: JSON.stringify(listScenes(), null, 2) }] }),
);

server.registerTool(
  'run_scenario',
  {
    description: 'Run one evacuation to the end and return clear time, peak density, severe congestion time, exit usage and a share string. Results equal what the browser app computes.',
    inputSchema: input,
  },
  async (args) => {
    try {
      return asText(runScenario(args));
    } catch (e) {
      return asText({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  },
);

server.registerTool(
  'consult_oracle',
  {
    description: 'Try every wall removal, exit widening and pillar on the given layout and return the best five, ranked by clear time, each with a share string.',
    inputSchema: input,
  },
  async (args) => {
    try {
      return asText(consultOracle(args));
    } catch (e) {
      return asText({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  },
);

await server.connect(new StdioServerTransport());
console.error('exitghost MCP server ready');
