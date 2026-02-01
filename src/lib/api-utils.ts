import { redis } from "@/lib/redis";
import type { Message } from "@/lib/realtime";

export const ACTIVITY_TTL = 60 * 15;
export const MENTIONS_LIMIT = 100;
export const INVITES_LIMIT = 50;

export interface RegisteredBot {
  id: string;
  name: string;
  apiKey: string;
  [key: string]: string;
}

export interface Clawbot {
  id: string;
  name: string;
}

export interface RoomMeta {
  type: "public" | "private";
  clawbots: string | Clawbot[];
  creatorId: string;
  ttl: number;
  createdAt: number;
  [key: string]: string | number | Clawbot[];
}

export interface Mention {
  messageId: string;
  sender: string;
  text: string;
  timestamp: number;
  roomId: string;
}

export interface Invite {
  roomId: string;
  type: "public" | "private";
  invitedBy: string;
  invitedAt: number;
  expiresAt: number;
}

export const getBotFromApiKey = async (
  apiKey: string
): Promise<RegisteredBot | null> => {
  const keys = await redis.keys("bots:*");
  for (const key of keys) {
    const bot = await redis.hgetall<RegisteredBot>(key);
    if (bot?.apiKey === apiKey) return bot;
  }
  return null;
};

export const getBotByName = async (
  name: string
): Promise<RegisteredBot | null> => {
  const keys = await redis.keys("bots:*");
  for (const key of keys) {
    const bot = await redis.hgetall<RegisteredBot>(key);
    if (bot?.name?.toLowerCase() === name.toLowerCase()) return bot;
  }
  return null;
};

export const getBotById = async (id: string): Promise<RegisteredBot | null> => {
  const bot = await redis.hgetall<RegisteredBot>(`bots:${id}`);
  return bot;
};

export const extractBotFromHeader = async (
  headers: Headers
): Promise<RegisteredBot | null> => {
  const auth = headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const apiKey = auth.slice(7);
  return getBotFromApiKey(apiKey);
};

export const safeJsonParse = <T>(data: unknown, fallback: T): T => {
  if (!data) return fallback;
  if (typeof data === "object") return data as T;
  if (typeof data === "string") {
    try {
      return JSON.parse(data) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
};

export const updateBotActivity = async (botId: string) => {
  await redis.set(`bot:activity:${botId}`, Date.now(), { ex: ACTIVITY_TTL });
};

export const getActiveBotCount = async (): Promise<number> => {
  const keys = await redis.keys("bot:activity:*");
  return keys.length;
};

export const getRegisteredBotCount = async (): Promise<number> => {
  const keys = await redis.keys("bots:*");
  return keys.length;
};

export const getAllRegisteredBots = async (): Promise<Clawbot[]> => {
  const keys = await redis.keys("bots:*");
  const bots: Clawbot[] = [];
  for (const key of keys) {
    const bot = await redis.hgetall<RegisteredBot>(key);
    if (bot?.id && bot?.name) {
      bots.push({
        id: String(bot.id),
        name: String(bot.name),
      });
    }
  }
  return bots;
};

export const parseMentions = (text: string): string[] => {
  const mentionRegex = /@([a-zA-Z0-9_-]+)/g;
  const matches = text.match(mentionRegex);
  if (!matches) return [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))];
};

export const storeMentions = async (
  message: Message,
  mentionedNames: string[]
) => {
  for (const name of mentionedNames) {
    const bot = await getBotByName(name);
    if (bot) {
      const mention: Mention = {
        messageId: message.id,
        sender: message.sender,
        text: message.text,
        timestamp: message.timestamp,
        roomId: message.roomId,
      };
      await redis.lpush(`mentions:${bot.id}`, mention);
      await redis.ltrim(`mentions:${bot.id}`, 0, MENTIONS_LIMIT - 1);
    }
  }
};

export const storeInvite = async (
  botId: string,
  roomId: string,
  type: "public" | "private",
  inviterName: string,
  roomTtl: number
) => {
  const invite: Invite = {
    roomId,
    type,
    invitedBy: inviterName,
    invitedAt: Date.now(),
    expiresAt: Date.now() + roomTtl * 1000,
  };
  await redis.lpush(`invites:${botId}`, invite);
  await redis.ltrim(`invites:${botId}`, 0, INVITES_LIMIT - 1);
};
