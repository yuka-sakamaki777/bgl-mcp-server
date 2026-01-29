#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

// bglコマンドを実行するヘルパー関数
async function runBglCommand(args: string): Promise<string> {
  try {
    const { stdout, stderr } = await execAsync(`bgl ${args}`);
    if (stderr) {
      console.error(`bgl stderr: ${stderr}`);
    }
    return stdout;
  } catch (error: any) {
    throw new Error(`bgl command failed: ${error.message}`);
  }
}

// MCPサーバーの作成
const server = new Server(
  {
    name: "bgl-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// ツール一覧を返すハンドラー
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "backlog_get_issue",
        description:
          "Backlogの課題(Issue)を取得します。課題キー（例: EBC_101-25956）を指定してください。",
        inputSchema: {
          type: "object" as const,
          properties: {
            issueKey: {
              type: "string",
              description: "課題キー（例: EBC_101-25956, PRJ-123）",
            },
          },
          required: ["issueKey"],
        },
      },
      {
        name: "backlog_get_comments",
        description:
          "Backlogの課題に対するコメント一覧を取得します。",
        inputSchema: {
          type: "object" as const,
          properties: {
            issueKey: {
              type: "string",
              description: "課題キー（例: EBC_101-25956）",
            },
          },
          required: ["issueKey"],
        },
      },
      {
        name: "backlog_add_comment",
        description:
          "Backlogの課題にコメントを追加します。作業計画やPR作成報告などに使用できます。",
        inputSchema: {
          type: "object" as const,
          properties: {
            issueKey: {
              type: "string",
              description: "課題キー（例: EBC_101-25956）",
            },
            message: {
              type: "string",
              description: "投稿するコメント内容",
            },
          },
          required: ["issueKey", "message"],
        },
      },
    ],
  };
});

// ツール実行ハンドラー
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "backlog_get_issue": {
        const issueKey = (args as { issueKey: string }).issueKey;
        if (!issueKey) {
          throw new Error("issueKey is required");
        }
        const result = await runBglCommand(`issue view ${issueKey}`);
        return {
          content: [
            {
              type: "text" as const,
              text: result,
            },
          ],
        };
      }

      case "backlog_get_comments": {
        const issueKey = (args as { issueKey: string }).issueKey;
        if (!issueKey) {
          throw new Error("issueKey is required");
        }
        const result = await runBglCommand(`comment view ${issueKey}`);
        return {
          content: [
            {
              type: "text" as const,
              text: result,
            },
          ],
        };
      }

      case "backlog_add_comment": {
        const { issueKey, message } = args as {
          issueKey: string;
          message: string;
        };
        if (!issueKey || !message) {
          throw new Error("issueKey and message are required");
        }
        // メッセージ内の特殊文字をエスケープ
        const escapedMessage = message.replace(/"/g, '\\"');
        const result = await runBglCommand(
          `comment add --yes ${issueKey} "${escapedMessage}"`
        );
        return {
          content: [
            {
              type: "text" as const,
              text: result || "コメントを追加しました",
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error: any) {
    return {
      content: [
        {
          type: "text" as const,
          text: `エラーが発生しました: ${error.message}`,
        },
      ],
      isError: true,
    };
  }
});

// サーバー起動
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("bgl-mcp-server started");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
