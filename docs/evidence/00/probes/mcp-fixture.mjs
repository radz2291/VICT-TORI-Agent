import { MCPServer } from '@mastra/mcp';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

const echo = createTool({
  id: 'echo',
  description: 'Return a synthetic test marker.',
  inputSchema: z.object({ marker: z.string() }),
  execute: async ({ marker }) => ({ marker }),
});

await new MCPServer({
  name: 'Tori Stage 00 MCP fixture',
  version: '1.0.0',
  tools: { echo },
}).startStdio();
